import { contextBridge, ipcRenderer } from 'electron';
import type { LibraryApi } from '../shared/library';

const library: LibraryApi = {
  audioInfo:id=>ipcRenderer.invoke('library:audio-info',id),
  list: () => ipcRenderer.invoke('library:list'),
  rename:(id,name)=>ipcRenderer.invoke('library:rename',id,name),
  removeVideo:id=>ipcRenderer.invoke('library:remove-video',id),
  removeMedia:id=>ipcRenderer.invoke('library:remove-media',id),
  subtitleTracks:id=>ipcRenderer.invoke('library:subtitle-tracks',id),
  subtitleText:(id,index)=>ipcRenderer.invoke('library:subtitle-text',id,index),
  subtitleOverlay:(id,index,jobId)=>ipcRenderer.invoke('subtitle-overlay:prepare',id,index,jobId),
  cancelSubtitleOverlay:()=>ipcRenderer.invoke('subtitle-overlay:cancel'),
  onSubtitleProgress:handler=>{const listener:Parameters<typeof ipcRenderer.on>[1]=(_event,progress)=>handler(progress);ipcRenderer.on('subtitle-overlay:progress',listener);return ()=>ipcRenderer.removeListener('subtitle-overlay:progress',listener);},
  setVideoCategory:(id,category)=>ipcRenderer.invoke('library:video-category',id,category),
  importFiles: (kind,prefix) => ipcRenderer.invoke('library:import', kind,prefix),
  importAudioFolder:prefix=>ipcRenderer.invoke('library:import-audio-folder',prefix),
  relink: id => ipcRenderer.invoke('library:relink', id),
};
contextBridge.exposeInMainWorld('library', library);

import type { CollectionApi } from '../shared/collection';
const collection: CollectionApi = {
 chorus:id=>ipcRenderer.invoke('collection:chorus',id).catch(()=>[]),
 autoMetadata:id=>ipcRenderer.invoke('collection:auto-metadata',id),
 catalogVideos:()=>ipcRenderer.invoke('catalog:videos'),addCatalogVideo:(release,track,video)=>ipcRenderer.invoke('catalog:video-add',release,track,video),removeCatalogVideo:(release,track,video)=>ipcRenderer.invoke('catalog:video-remove',release,track,video),
 catalogAssignments:()=>ipcRenderer.invoke('catalog:assignments'),assignCatalog:(media,release,track)=>ipcRenderer.invoke('catalog:assign',media,release,track),unassignCatalog:media=>ipcRenderer.invoke('catalog:unassign',media),
 audioForVideo:id=>ipcRenderer.invoke('video-links:audio-for-video',id),
 videos:id=>ipcRenderer.invoke('video-links:list',id),linkVideo:(a,v)=>ipcRenderer.invoke('video-links:add',a,v),unlinkVideo:(a,v)=>ipcRenderer.invoke('video-links:remove',a,v),
 cover:id=>ipcRenderer.invoke('cover:get',id),setCover:(id,url)=>ipcRenderer.invoke('cover:set',id,url),
 searchPlatformLyrics:(provider,title,artist)=>ipcRenderer.invoke('lyrics:platform-search',provider,title,artist),
 applyPlatformLyrics:(provider,id,remote)=>ipcRenderer.invoke('lyrics:platform-apply',provider,id,remote),
 searchLyrics:(title,artist)=>ipcRenderer.invoke('lyrics:search',title,artist),
 applyOnlineLyrics:(id,candidate)=>ipcRenderer.invoke('lyrics:apply-online',id,candidate),
 renamePlaylist:(id,name)=>ipcRenderer.invoke('collection:rename',id,name),setPlaylistCover:(id,cover)=>ipcRenderer.invoke('collection:cover',id,cover),reorderPlaylist:(id,mediaIds)=>ipcRenderer.invoke('collection:reorder',id,mediaIds),
 setPlaylistDescription:(id,description)=>ipcRenderer.invoke('collection:description',id,description),
 playlists:()=>ipcRenderer.invoke('collection:list'),createPlaylist:name=>ipcRenderer.invoke('collection:create',name),
 addToPlaylist:(id,items)=>ipcRenderer.invoke('collection:add',id,items),removeFromPlaylist:(id,items)=>ipcRenderer.invoke('collection:remove',id,items),
 lyrics:id=>ipcRenderer.invoke('lyrics:get',id),importLyrics:(id,language)=>ipcRenderer.invoke('lyrics:import',id,language),setOffset:(id,offset)=>ipcRenderer.invoke('lyrics:offset',id,offset),
};
contextBridge.exposeInMainWorld('collection',collection);

import type { OnlineSourcesApi } from '../shared/online-sources';
const sources:OnlineSourcesApi={
 bilibiliVideoOpen:(key,bounds)=>ipcRenderer.invoke('sources:bilibili-video-open',key,bounds),
 bilibiliVideoBounds:bounds=>ipcRenderer.invoke('sources:bilibili-video-bounds',bounds),
 bilibiliVideoControl:(action,value)=>ipcRenderer.invoke('sources:bilibili-video-control',action,value),
 bilibiliVideoStop:()=>ipcRenderer.invoke('sources:bilibili-video-stop'),
 onBilibiliVideoState:callback=>{const listener:Parameters<typeof ipcRenderer.on>[1]=(_event,state)=>callback(state);ipcRenderer.on('sources:bilibili-video-state',listener);return ()=>ipcRenderer.removeListener('sources:bilibili-video-state',listener);},bilibiliStatus:()=>ipcRenderer.invoke('sources:bilibili-status'),bilibiliLogin:()=>ipcRenderer.invoke('sources:bilibili-login'),bilibiliLogout:()=>ipcRenderer.invoke('sources:bilibili-logout'),list:()=>ipcRenderer.invoke('sources:list'),add:(input,title)=>ipcRenderer.invoke('sources:add',input,title),remove:key=>ipcRenderer.invoke('sources:remove',key),open:key=>ipcRenderer.invoke('sources:open',key),lyrics:(key,mediaId)=>ipcRenderer.invoke('sources:lyrics',key,mediaId)};
contextBridge.exposeInMainWorld('sources',sources);

contextBridge.exposeInMainWorld('appearance',{setDialogBackdrops:(layers:{r:number;g:number;b:number;a:number}[])=>ipcRenderer.invoke('appearance:dialog-backdrops',layers),setIntro:(active:boolean)=>ipcRenderer.invoke('appearance:intro',active),whenVisible:()=>ipcRenderer.invoke('appearance:visible'),setColors:(background:string,foreground:string)=>ipcRenderer.invoke('appearance:colors',background,foreground)});

contextBridge.exposeInMainWorld('windowSettings',{getCloseBehavior:()=>ipcRenderer.invoke('window:close-behavior:get'),setCloseBehavior:(mode:string)=>ipcRenderer.invoke('window:close-behavior:set',mode)});

contextBridge.exposeInMainWorld('closeDialog',{onRequest:(callback:()=>void)=>ipcRenderer.on('window:close-request',()=>callback()),respond:(mode:string,remember:boolean)=>ipcRenderer.invoke('window:close-response',mode,remember)});

contextBridge.exposeInMainWorld('catalogSearch',{official:()=>ipcRenderer.invoke('catalog:official-videos'),open:(title:string,artist:string)=>ipcRenderer.invoke('catalog:open-search',title,artist)});

contextBridge.exposeInMainWorld('auxWindows',{unlockLyrics:()=>ipcRenderer.invoke('aux:unlock-lyrics'),open:(kind:string)=>ipcRenderer.invoke('aux:open',kind),close:(kind:string)=>ipcRenderer.invoke('aux:close',kind),publish:(state:unknown)=>ipcRenderer.send('aux:publish',state),onAction:(callback:(action:string)=>void)=>ipcRenderer.on('aux:action',(_event,action)=>callback(action)),onRequest:(callback:()=>void)=>ipcRenderer.on('aux:request-state',()=>callback()),onClosed:(callback:(kind:string)=>void)=>ipcRenderer.on('aux:closed',(_event,kind)=>callback(kind))});

contextBridge.exposeInMainWorld('catalogCoverCache',{get:(id:string)=>ipcRenderer.invoke('catalog-cover:get',id),save:(id:string,url:string)=>ipcRenderer.invoke('catalog-cover:save',id,url)});

contextBridge.exposeInMainWorld('homeGallery',{get:()=>ipcRenderer.invoke('home-gallery:get'),set:(state:unknown)=>ipcRenderer.invoke('home-gallery:set',state)});

contextBridge.exposeInMainWorld('storySources',{open:(url:string)=>ipcRenderer.invoke('story:source',url),details:()=>ipcRenderer.invoke('story:details')});
import type {NeteaseApi} from '../shared/netease';
const netease:NeteaseApi={hasSession:()=>ipcRenderer.invoke('netease:has-session'),songMv:id=>ipcRenderer.invoke('netease:song-mv',id),lyrics:id=>ipcRenderer.invoke('netease:lyrics',id),status:()=>ipcRenderer.invoke('netease:status'),qr:()=>ipcRenderer.invoke('netease:qr'),poll:()=>ipcRenderer.invoke('netease:poll'),loginWeb:()=>ipcRenderer.invoke('netease:login-web'),sendCaptcha:phone=>ipcRenderer.invoke('netease:send-captcha',phone),loginCaptcha:(phone,captcha)=>ipcRenderer.invoke('netease:login-captcha',phone,captcha),playbackError:id=>ipcRenderer.invoke('netease:playback-error',id),logout:()=>ipcRenderer.invoke('netease:logout'),playlists:force=>ipcRenderer.invoke('netease:playlists',force),tracks:id=>ipcRenderer.invoke('netease:tracks',id)};
contextBridge.exposeInMainWorld('netease',netease);

import type {PlatformAccountsApi} from '../shared/platform-accounts';
// YouTube Music 走自己的 IPC；在这里转接，让音源顺位、线上收听等既有流程直接支持它
const ytStatus=async()=>{const s=await ipcRenderer.invoke('ytmusic:status');return {loggedIn:!!s.loggedIn,hasSession:!!s.loggedIn,member:'unknown' as const,...(s.name?{name:s.name}:{}),...(s.statusError?{statusError:s.statusError}:{})};};
const ytLogin=async()=>{throw Error('请在「我的主页」最下方的 YouTube Music 区块用 Cookie 登录');};
const platformAccounts:PlatformAccountsApi={
 hasSession:p=>p==='ytmusic'?ytStatus().then(s=>s.loggedIn):ipcRenderer.invoke('platform:has-session',p),
 search:(p,query)=>p==='ytmusic'?ipcRenderer.invoke('ytmusic:search',query):ipcRenderer.invoke('platform:search',p,query),
 lyrics:(p,id,title,artist)=>p==='ytmusic'?ipcRenderer.invoke('ytmusic:lyrics',id,title,artist):ipcRenderer.invoke('platform:lyrics',p,id,title,artist),
 playbackError:(p,id)=>p==='ytmusic'?ipcRenderer.invoke('ytmusic:playback-error',id):ipcRenderer.invoke('platform:playback-error',p,id),
 qr:p=>p==='ytmusic'?ytLogin():ipcRenderer.invoke('platform:qr',p),
 poll:p=>p==='ytmusic'?ytLogin():ipcRenderer.invoke('platform:poll',p),
 status:(p,force)=>p==='ytmusic'?ytStatus():ipcRenderer.invoke('platform:status',p,force),
 playlists:(p,force)=>p==='ytmusic'?ipcRenderer.invoke('ytmusic:playlists'):ipcRenderer.invoke('platform:playlists',p,force),
 tracks:(p,id)=>p==='ytmusic'?ipcRenderer.invoke('ytmusic:tracks',id):ipcRenderer.invoke('platform:tracks',p,id),
 logout:p=>p==='ytmusic'?ipcRenderer.invoke('ytmusic:logout'):ipcRenderer.invoke('platform:logout',p)};
contextBridge.exposeInMainWorld('platformAccounts',platformAccounts);
import type {YtMusicApi} from '../shared/ytmusic';
const ytmusic:YtMusicApi={status:()=>ipcRenderer.invoke('ytmusic:status'),login:()=>ipcRenderer.invoke('ytmusic:login'),loginCookie:c=>ipcRenderer.invoke('ytmusic:login-cookie',c),logout:()=>ipcRenderer.invoke('ytmusic:logout'),playlists:()=>ipcRenderer.invoke('ytmusic:playlists'),tracks:id=>ipcRenderer.invoke('ytmusic:tracks',id),search:q=>ipcRenderer.invoke('ytmusic:search',q),playbackError:id=>ipcRenderer.invoke('ytmusic:playback-error',id),lyrics:(id,title,artist)=>ipcRenderer.invoke('ytmusic:lyrics',id,title,artist)};
contextBridge.exposeInMainWorld('ytmusic',ytmusic);

import type {ListenTogetherApi} from '../shared/listen-together';
const listenTogether:ListenTogetherApi={
 createRoom:options=>ipcRenderer.invoke('listen-together:create',options),
 checkStatus:()=>ipcRenderer.invoke('listen-together:status'),
 attachCurrentRoom:()=>ipcRenderer.invoke('listen-together:attach'),
 reportCommand:command=>ipcRenderer.invoke('listen-together:command',command),
 syncPlaylist:ids=>ipcRenderer.invoke('listen-together:playlist',ids),
 joinRoom:(invite,name)=>ipcRenderer.invoke('listen-together:join',invite,name),
 leaveRoom:()=>ipcRenderer.invoke('listen-together:leave'),getState:()=>ipcRenderer.invoke('listen-together:state'),
 samplePlayback:value=>ipcRenderer.invoke('listen-together:sample',value),
 syncPlayback:state=>ipcRenderer.invoke('listen-together:sync',state),setReady:(revision,ready)=>ipcRenderer.invoke('listen-together:ready',revision,ready),
 sendReaction:(kind,seed)=>ipcRenderer.invoke('listen-together:reaction',kind,seed),
 getSyncAdvice:(position,ready)=>ipcRenderer.invoke('listen-together:advice',position,ready),
 onRoomEvent:callback=>{const listener=(_event:unknown,value:Parameters<typeof callback>[0])=>callback(value);ipcRenderer.on('listen-together:event',listener);return()=>ipcRenderer.removeListener('listen-together:event',listener);}
};
contextBridge.exposeInMainWorld('listenTogether',listenTogether);

import type { ProjectLinksApi, LyricCardAssetsApi } from '../shared/sharing';
const projectLinks: ProjectLinksApi = {
  list: () => ipcRenderer.invoke('project-links:list'),
  open: key => ipcRenderer.invoke('project-links:open', key),
};
const lyricCardAssets: LyricCardAssetsApi = {
  readCover: source => ipcRenderer.invoke('lyric-card:read-cover', source),
  savePng: (bytes, name) => ipcRenderer.invoke('lyric-card:save-png', bytes, name),
};
contextBridge.exposeInMainWorld('projectLinks', projectLinks);
contextBridge.exposeInMainWorld('lyricCardAssets', lyricCardAssets);
