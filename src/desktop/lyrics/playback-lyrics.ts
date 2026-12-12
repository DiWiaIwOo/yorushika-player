import type { CollectionApi, Lyrics } from '../../shared/collection.js';
import { lyricOffset } from '../../shared/lyric-timing.js';
import { matchRecoveryTrack, trackIdentity } from '../online/track-identity.js';
import { readCachedPlaybackLyrics, writeCachedPlaybackLyrics } from './lyrics-cache.js';
import { isTraditional, toTraditional } from '../localization/traditional.js';

type LyricServices = {
  netease: (id: string) => Promise<Lyrics>;
  platform: (platform: 'qq' | 'kugou', id: string, title: string, artist: string) => Promise<Lyrics>;
};

const hasTracks = (lyrics: Lyrics) => Object.values(lyrics.tracks).some(lines => lines.length > 0);

/**
 * 统一加载播放歌词：
 * 1. 用户手工保存的本地歌词优先级最高；MV 优先使用关联歌曲歌词（不探测/提取内嵌字幕）；
 * 2. 首次听歌拿到有效歌词即持久化写入双键缓存（精确 ID + 规范化歌手/歌名），后续无论通过书签、在线 MV 还是跨平台播放都可直接命中；
 * 3. 若旧在线 MV 书签既无 audioId 也尚未命中缓存，按歌名+歌手做严格唯一匹配补查一次歌词并写入缓存。
 */
export async function loadPlaybackLyrics(
  api: CollectionApi,
  id: string,
  title: string,
  songId?: string,
  isVideo = false,
  services: LyricServices = {
    netease: song => window.netease.lyrics(song),
    platform: (platform, song, name, artist) => window.platformAccounts.lyrics(platform, song, name, artist),
  },
): Promise<{ lyrics: Lyrics; audioId?: string }> {
  let audioId = songId;
  if (isVideo && !audioId && !id.startsWith('netease-mv:')) {
    try {
      audioId = (await api.audioForVideo(id)) ?? undefined;
    } catch {
      /* 没有关联时仍可显示用户手工保存的视频歌词。 */
    }
  }

  const local = await api.lyrics(id);
  const target = audioId ?? id;
  let lyrics = target === id ? local : await api.lyrics(target);

  // 本地无手工保存歌词时，优先命中首次听歌留下的持久化歌词缓存（支持在线 MV 书签跨 ID 复用）
  if (!hasTracks(lyrics)) {
    const cached = readCachedPlaybackLyrics([target, id], title);
    if (cached) {
      lyrics = { ...cached, offset: lyricOffset(lyrics, cached) };
    }
  }

  // 仍无歌词时按平台 ID 拉取在线歌词
  if (!hasTracks(lyrics)) {
    const yt = /^ytmusic:(.+)$/.exec(target);
    const source = /^(netease|qq|kugou):(.+)$/.exec(target);
    if (yt) {
      const split = title.indexOf(' - ');
      const remote = await window.ytmusic.lyrics(yt[1], split > 0 ? title.slice(split + 3) : title, split > 0 ? title.slice(0, split) : '').catch(() => null);
      if (remote) lyrics = { ...remote, offset: lyricOffset(lyrics, remote) };
    } else if (source) {
      const split = title.indexOf(' - ');
      const artist = split > 0 ? title.slice(0, split) : '';
      const song = split > 0 ? title.slice(split + 3) : title;
      const remote =
        source[1] === 'netease'
          ? await services.netease(source[2])
          : await services.platform(source[1] as 'qq' | 'kugou', source[2], song, artist);
      lyrics = { ...remote, offset: lyricOffset(lyrics, remote) };
    } else if (id.startsWith('netease-mv:') && typeof api.searchPlatformLyrics === 'function') {
      // 旧在线 MV 书签无 audioId 且冷缓存时，严格按歌名+歌手唯一匹配网易云原曲补抓歌词
      const identity = trackIdentity(title);
      if (identity) {
        try {
          const candidates = await api.searchPlatformLyrics('netease', identity.title, identity.artist);
          const matched = matchRecoveryTrack(candidates, identity.title, identity.artist);
          if (matched?.id) {
            const remote = await services.netease(matched.id);
            if (hasTracks(remote)) {
              audioId = `netease:${matched.id}`;
              lyrics = { ...remote, offset: lyricOffset(lyrics, remote) };
            }
          }
        } catch {
          // 补查失败安静回退为空，不阻断 MV 播放
        }
      }
    }
  }

  // MV 已明确校准的偏移可覆盖歌曲偏移；未校准时沿用歌曲，不能用默认 0 抹掉它。
  if (target !== id) lyrics = { ...lyrics, offset: lyricOffset(local, lyrics) };

  // 只要拿到有效歌词就立刻写入持久化双键缓存，保证后续无论何种入口再听都稳有歌词
  if (hasTracks(lyrics)) {
    writeCachedPlaybackLyrics([id, target, ...(audioId ? [audioId] : [])], title, lyrics);
  }

  // 繁体中文介面：只把翻译行转成繁体（台湾用语），日文原文与罗马音保持不动；缓存仍存原始资料
  if (isTraditional() && lyrics.tracks?.translation?.length) {
    lyrics = { ...lyrics, tracks: { ...lyrics.tracks, translation: lyrics.tracks.translation.map(line => ({ ...line, text: toTraditional(line.text) })) } };
  }

  return { lyrics, audioId };
}
