// YouTube Music（非官方）接口类型：供 preload 与渲染进程共用。
import type { PlatformPlaylist, PlatformTrack } from './platform-accounts.js';
export interface YtMusicStatus { loggedIn: boolean; name?: string }
export interface YtMusicApi {
  status(): Promise<YtMusicStatus>;
  login(): Promise<YtMusicStatus>;
  loginCookie(cookie: string): Promise<YtMusicStatus>;
  logout(): Promise<void>;
  playlists(): Promise<PlatformPlaylist[]>;
  tracks(id: string): Promise<PlatformTrack[]>;
  search(query: string): Promise<PlatformTrack[]>;
  playbackError(id: string): Promise<string>;
  lyrics(id: string, title?: string, artist?: string): Promise<import('./collection.js').Lyrics>;
}
