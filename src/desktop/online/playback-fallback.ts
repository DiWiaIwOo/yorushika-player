import type { Player } from '../playback/player.js';
import type { MediaRecord } from '../../shared/library.js';
import type { NeteaseTrack } from '../../shared/netease.js';
import { loadSourceOrder, type SourceId } from './source-routing.js';
import {recoveryTrackCandidates} from './track-identity.js';

const names: Record<SourceId, string> = { netease: '网易云音乐', qq: 'QQ 音乐', kugou: '酷狗音乐', ytmusic: 'YouTube Music' };
const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
const artistKey = (value: string) => (['yorushika', '夜鹿', 'ヨルシカ'].includes(normalize(value)) ? 'ヨルシカ' : normalize(value));
const isLiveText = (value?: string) => Boolean(value && /\blive\b|ライブ|现场|現場/i.test(value));

const splitArtists = (value: string) => value.split(/\s*[\/／、&,，×]\s*/u).map(artistKey).filter(Boolean);

/**
 * 严格匹配同曲同歌手版本：
 * - 拒绝错歌手、标题带现场/翻唱等差异的版本；
 * - 兼容曲名中带 `feat. 合作歌手` 而平台把合作歌手拆进歌手栏的写法（如 `Silence feat. Sarah Furukawa` ↔ `Silence` + `n-buna / Sarah Furukawa`）；
 * - 若目标非现场版，自动排除来自 LIVE 演唱会专辑的同名条目（避免 QQ 同时返回录音室版与 LIVE「月光」版导致判歧义）；
 * - 若提供专辑名提示且仍有多个候选，优先精确匹配对应专辑。
 */
export function matchOnlineTrack<T extends NeteaseTrack>(
  tracks: T[],
  title: string,
  artist: string,
  albumHint?: string
): T | null {
  if (!artist.trim()) return null;
  const wantedTitle = normalize(title);
  const wantedArtist = artistKey(artist);
  let matches = tracks.filter(
    track => normalize(track.title) === wantedTitle && splitArtists(track.artist).includes(wantedArtist)
  );
  // 若目录标题写着 `曲名 feat. 合作歌手`，而平台把合作歌手放进歌手栏，则要求基础曲名 + 主歌手 + 合作歌手全部命中
  if (!matches.length) {
    const featMatch = title.match(/^(.+?)\s*[\(\[（]?(?:feat\.?|ft\.?)\s+([^)\）\]]+)[\)\]）]?$/i);
    if (featMatch) {
      const baseTitle = normalize(featMatch[1]);
      const featArtists = splitArtists(featMatch[2]);
      if (baseTitle && featArtists.length) {
        matches = tracks.filter(track => {
          const credits = splitArtists(track.artist);
          return (
            normalize(track.title) === baseTitle &&
            credits.includes(wantedArtist) &&
            featArtists.every(fa => credits.includes(fa))
          );
        });
      }
    }
  }
  if (matches.length > 1 && !isLiveText(title)) {
    const studio = matches.filter(track => !isLiveText(track.album));
    if (studio.length) matches = studio;
  }
  if (matches.length > 1 && albumHint?.trim()) {
    const wantedAlbum = normalize(albumHint);
    const sameAlbum = matches.filter(track => track.album && normalize(track.album) === wantedAlbum);
    if (sameAlbum.length === 1) return sameAlbum[0];
  }
  return matches.length === 1 ? matches[0] : null;
}

/**
 * 负责单次在线播放失败后的按顺位回退：
 * - 遵循用户设定的完整顺位（尝试除当前失败平台之外的其他平台，不会跳过排在前面的高优先级平台）；
 * - 遇到未登录平台安静跳过，不向用户展示无关未登录平台的报错；
 * - 用户切歌后自动取消旧搜索链，且同一会话不循环重试。
 */
export class OnlinePlaybackFallback {
  private generation = 0;
  private switching = false;
  private running = false;
  private state: {
    title: string;
    artist: string;
    remaining: SourceId[];
    currentId: string;
    failures: string[];
  } | null = null;

  constructor(
    private player: Player,
    private search: (p: SourceId, title: string, artist: string) => Promise<NeteaseTrack[]>,
    private notify: (message: string) => void,
    private order = loadSourceOrder,
    private isConnected?: (p: SourceId) => Promise<boolean>
  ) {
    player.addEventListener('play-session', () => {
      if (!this.switching) {
        this.generation++;
        this.state = null;
        this.running = false;
      }
    });
  }

  handleFailure(detail: string): boolean {
    const item = this.player.current;
    const match = item?.id.match(/^(netease|qq|kugou|ytmusic):(.+)$/);
    if (!item || !match) return false;
    if (this.running) return true;
    if (!this.state) {
      const separator = item.name.indexOf(' - ');
      if (separator < 1) return false;
      const platform = match[1] as SourceId;
      const order = this.order();
      // 按用户设定的顺位遍历除当前失败平台之外的其他平台，不再跳过排在前面的高优平台
      this.state = {
        title: item.name.slice(separator + 3),
        artist: item.name.slice(0, separator),
        remaining: order.filter(id => id !== platform),
        currentId: item.id,
        failures: [],
      };
    }
    if (this.state.currentId !== item.id) return false;
    this.state.failures.push(detail);
    this.running = true;
    void this.advance(this.generation);
    return true;
  }

  private async advance(ticket: number) {
    const state = this.state!;
    const current = () => ticket === this.generation && this.state === state && this.player.current?.id === state.currentId;
    while (state.remaining.length && current()) {
      const platform = state.remaining.shift()!;
      // 若提供了连接检查器：明确未登录时安静跳过；网络/接口异常时记录可读原因
      if (this.isConnected) {
        let connected = false;
        let checkFailed = false;
        try {
          connected = await this.isConnected(platform);
        } catch {
          checkFailed = true;
        }
        if (!current()) return;
        if (checkFailed) {
          state.failures.push(`${names[platform]}登录状态检查失败。`);
          continue;
        }
        if (!connected) continue;
      }

      let tracks: NeteaseTrack[];
      try {
        tracks = await this.search(platform, state.title, state.artist);
      } catch (error) {
        const msg = error instanceof Error ? error.message : '';
        // 未登录错误安静跳过，不污染错误提示
        if (/请先登录|尚未登录/.test(msg)) continue;
        state.failures.push(`${names[platform]}查找失败。`);
        continue;
      }
      if (!current()) return;

      const track = recoveryTrackCandidates(tracks, state.title, state.artist).find(track=>`${platform}:${track.id}`!==state.currentId);
      if (!track) {
        state.failures.push(`${names[platform]}没有唯一匹配的同版本歌曲。`);
        continue;
      }
      const valid =
        platform === 'netease'
          ? /^\d{1,20}$/.test(track.id)
          : platform === 'qq'
            ? /^[A-Za-z0-9]{1,80}$/.test(track.id)
            : platform === 'ytmusic'
              ? /^[A-Za-z0-9_-]{11}$/.test(track.id)
              : /^[a-f0-9]{32}$/i.test(track.id);
      if (!valid) continue;

      const previousId = state.currentId;
      const item: MediaRecord = {
        id: `${platform}:${track.id}`,
        name: `${track.artist} - ${track.title}`,
        kind: 'audio',
        url: `local-media://${platform}/${track.id}`,
        missing: false,
      };
      const queue = this.player.queue.map(row => (row.id === previousId ? item : row));
      state.currentId = item.id;
      this.running = false;
      const reason = state.failures.at(-1);
      this.notify(`${reason ? reason + ' ' : '当前音源不可用，'}正在尝试${names[platform]}。`);
      // 顺位切换平台播放的同时并行预缓存歌词，避免切源后出现无歌词空窗
      if (platform === 'netease') {
        void (globalThis as { window?: { netease?: { lyrics?: (id: string) => Promise<unknown> } } }).window?.netease
          ?.lyrics?.(track.id)
          ?.catch(() => {});
      } else {
        void (
          globalThis as {
            window?: { platformAccounts?: { lyrics?: (p: SourceId, id: string, title?: string, artist?: string) => Promise<unknown> } };
          }
        ).window?.platformAccounts
          ?.lyrics?.(platform, track.id, track.title, track.artist)
          ?.catch(() => {});
      }
      this.switching = true;
      try {
        void this.player.play(item, queue.length ? queue : [item]);
      } finally {
        this.switching = false;
      }
      return;
    }
    if (current()) {
      this.running = false;
      this.notify('没有可播放的完整音源。' + state.failures.join(' '));
    }
  }
}
