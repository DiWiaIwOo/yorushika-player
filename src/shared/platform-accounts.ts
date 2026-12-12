// 多平台在线账号与歌单接口的共享类型定义（供主进程 preload 与渲染进程共同引用）
import type { Lyrics } from './collection.js';

export type PlatformId = 'qq' | 'kugou' | 'ytmusic';

/** 会员状态采用保守三态：无法确认时一律使用 unknown，避免误判。 */
export type MemberStatus = 'yes' | 'no' | 'unknown';

export interface PlatformAccountStatus {
  loggedIn: boolean;
  /** 状态探测异常时保留本机会话存在性，不代表已验证会员/音源权限。 */
  hasSession?: boolean;
  statusError?: string;
  name?: string;
  member?: MemberStatus;
}

export interface PlatformPlaylist {
  id: string;
  name: string;
  count: number;
}

export interface PlatformTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  cover?: string;
}

export interface PlatformAccountsApi {
  hasSession(platform:PlatformId):Promise<boolean>;
  qr(platform: PlatformId): Promise<string>;
  poll(platform: PlatformId): Promise<number>;
  status(platform: PlatformId, force?: boolean): Promise<PlatformAccountStatus>;
  playlists(platform: PlatformId, force?: boolean): Promise<PlatformPlaylist[]>;
  tracks(platform: PlatformId, id: string): Promise<PlatformTrack[]>;
  logout(platform: PlatformId): Promise<void>;
  /** 多平台在线搜索接口（QQ/酷狗按用户顺位调用）。 */
  search(platform: PlatformId, query: string): Promise<PlatformTrack[]>;
  /** 多平台在线歌词读取接口（带主进程磁盘轻缓存）。 */
  lyrics(platform: PlatformId, id: string, title?: string, artist?: string): Promise<Lyrics>;
  playbackError(platform: PlatformId, id: string): Promise<string>;
}
