import type { CollectionApi } from '../../shared/collection.js';
import type { NeteaseTrack } from '../../shared/netease.js';
import { sameSongTitle } from '../../shared/song-aliases.js';
import { normalize, releases } from '../catalog/catalog-data.js';
import { releaseCover } from '../catalog/catalog-artwork.js';

const known = new Map<string, NeteaseTrack>();
const pending = new Map<string, Promise<string>>();

/** 记住当前在线队列中的曲目元信息（含专辑名），供播放页与封面匹配即时复用。 */
export function rememberOnlineTracks(tracks: NeteaseTrack[], platform: 'netease' | 'qq' | 'kugou' | 'ytmusic' = 'netease') {
  for (const track of tracks) known.set(`${platform}:${track.id}`, track);
  while (known.size > 400) known.delete(known.keys().next().value!);
}

/** 获取在线曲目封面：网易云优先读缓存/单曲封面，QQ/酷狗与兜底路径自动匹配本地夜鹿专辑封面。 */
export function onlineCover(
  api: CollectionApi,
  id: string,
  name: string,
  platform: 'netease' | 'qq' | 'kugou' | 'ytmusic' = 'netease'
): Promise<string> {
  const pendingKey = `${platform}:${id}`;
  const existing = pending.get(pendingKey);
  if (existing) return existing;
  const task = (async () => {
    const key = `${platform}-track-${id}`;
    const saved = await window.catalogCoverCache.get(key).catch(() => '');
    if (saved) return saved;
    const parts = name.split(' - ');
    let track = known.get(pendingKey) ?? { id, artist: parts.shift() ?? '', title: parts.join(' - ') };
    {
      if (!track.cover) {
        const results = await (platform === 'ytmusic' ? window.ytmusic.search([track.title, track.artist].filter(Boolean).join(' ')) : platform === 'netease' ? api.searchPlatformLyrics('netease', track.title, track.artist) : window.platformAccounts.search(platform, [track.title, track.artist].filter(Boolean).join(' '))).catch(() => []);
        const exact = results.find(item => item.id === id);
        if (exact) track = exact;
      }
      if (track.cover) {
        try {
          const url = new URL(platform === 'ytmusic' ? track.cover.replace(/=w\d+-h\d+/, '=w544-h544') : track.cover);
          if (platform === 'ytmusic') {
            // 缓存失败（例如 YouTube 转址）时直接使用原图地址，CSP 已允许这些图片网域
            return await window.catalogCoverCache.save(key, url.href).catch(() => url.href);
          }
          if (['p1.music.126.net', 'p2.music.126.net', 'p3.music.126.net', 'p4.music.126.net', 'y.gtimg.cn', 'i.ytimg.com', 'lh3.googleusercontent.com', 'yt3.ggpht.com'].includes(url.hostname)) {
            url.protocol = 'https:';
            return await window.catalogCoverCache.save(key, url.href);
          }
        } catch {
          // 回落至内置专辑封面匹配
        }
      }
    }
    const isBand = track.artist
      .split(/\s*[\/／、&,，×]\s*/u)
      .some(artist => ['ヨルシカ', 'yorushika', '夜鹿'].includes(normalize(artist)));
    if (isBand) {
      const matches = releases.filter(
        release => release.category === 'band' && release.tracks.some(title => sameSongTitle(title, track.title))
      );
      const byAlbum = matches.find(
        release => track.album && normalize(release.album ?? release.name) === normalize(track.album)
      );
      const release = byAlbum ?? (matches.length === 1 ? matches[0] : matches[0]);
      if (release) return releaseCover(api, release);
    }
    return '';
  })().catch(() => '');
  pending.set(pendingKey, task);
  void task.then(() => pending.delete(pendingKey));
  return task;
}
