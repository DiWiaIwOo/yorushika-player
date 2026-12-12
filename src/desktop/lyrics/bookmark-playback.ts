import {sourceNames,routingReason} from '../online/routing-status.js';
import {trackIdentity,recoveryTrackCandidates} from '../online/track-identity.js';
import type {MediaRecord} from '../../shared/library.js';
import type {Bookmark} from './bookmarks.js';
import type {SourceId} from '../online/source-routing.js';
import type {NeteaseTrack} from '../../shared/netease.js';
import {matchOnlineTrack} from '../online/playback-fallback.js';

/** 只兼容可明确还原平台的旧写法，不把裸数字或 MV 编号猜成歌曲编号。 */
export function bookmarkOnlineMedia(raw:string,name:string):MediaRecord|null {
 if(typeof raw!=='string')return null;
 let value=raw.trim();
 if(value.startsWith('online:'))value=value.slice(7);
 const uri=/^local-media:\/\/(netease|netease-mv|qq|kugou)\/([^/?#]+)$/.exec(value);
 if(uri)value=`${uri[1]}:${uri[2]}`;
 const match=/^(netease|netease-mv|qq|kugou):([^:]+)(?::1)?$/.exec(value);
 if(!match)return null;
 const [,platform,id]=match;
 // 与主进程取流接口保持相同字符集；不支持的旧编号交给元数据找回，不能绕过校验。
 const valid=platform==='qq'?/^[A-Za-z0-9]{1,80}$/.test(id):platform==='kugou'?/^[a-f0-9]{32}$/i.test(id):platform==='ytmusic'?/^[A-Za-z0-9_-]{11}$/.test(id):/^\d{1,20}$/.test(id);
 return valid?{id:`${platform}:${id}`,name,kind:platform==='netease-mv'?'mv':'audio',url:`local-media://${platform}/${id}`,missing:false}:null;
}

/** 新 MV 书签同时保存关联音频；旧 MV 没有关联信息时仍能播放原 MV。 */
export function bookmarkMedia(item:Bookmark,records:MediaRecord[]):MediaRecord|null {
 const local=records.find(row=>row.id===item.id&&!row.missing);
 if(local)return local;
 if(item.audioId){
  const audio=records.find(row=>row.id===item.audioId&&row.kind==='audio'&&!row.missing)??bookmarkOnlineMedia(item.audioId,item.title);
  if(audio?.kind==='audio')return audio;
 }
 return bookmarkOnlineMedia(item.id,item.title);
}

export interface BookmarkRecovery {
 preferOrder?:boolean;
 onFallback?:(message:string)=>void;
 order:SourceId[];
 connected:(platform:SourceId)=>Promise<boolean>;
 search:(platform:SourceId,title:string,artist:string)=>Promise<NeteaseTrack[]>;
 linkedAudio:(id:string)=>Promise<string|null>;
}

/** 缺失本地文件或不可直连的旧编号：仅从已登录平台找回唯一的歌名+歌手匹配。 */
export async function resolveBookmarkMedia(item:Bookmark,records:MediaRecord[],deps:BookmarkRecovery):Promise<MediaRecord|null>{
 const direct=bookmarkMedia(item,records);
 // 已明确保存的平台ID先交给真实音源接口，登录探测失败不等于无法播放。
 const platform=direct?.id.match(/^(netease|qq|kugou|ytmusic):/)?.[1];
 // 用户偏好只用于可按身份重找的历史在线音频；本地文件/明确MV不擅自替换。
 const preferred=deps.preferOrder&&platform?deps.order.slice(0,deps.order.indexOf(platform as SourceId)):[];
 if(direct&&(!preferred.length||!trackIdentity(item.title)))return direct;
 if(!direct)try{
  const linked=await deps.linkedAudio(item.id);
  if(linked){const media=bookmarkMedia({...item,audioId:linked},records);if(media)return media;}
 }catch{/* 已删除的本地条目可能没有关联，继续尝试严格元数据匹配。 */}
 const identity=[item.title,records.find(row=>row.id===item.id)?.name??''].map(trackIdentity).find(Boolean);
 if(!identity)return direct;
 const {title,artist}=identity;const name=`${artist} - ${title}`;
 const reasons:string[]=[];
 for(const platform of [...new Set(direct?preferred:deps.order)]){
  try{
   if(!await deps.connected(platform))continue;
   for(const candidate of recoveryTrackCandidates(await deps.search(platform,title,artist),title,artist)){
    const media=bookmarkOnlineMedia(`${platform}:${candidate.id}`,name);if(media){if(reasons.length)deps.onFallback?.(`${reasons.join('；')}，正在尝试${sourceNames[platform]}。`);return media;}
   }
   reasons.push(`${sourceNames[platform]}未找到匹配曲目`);
  }catch(error){reasons.push(`${sourceNames[platform]}${routingReason(error)}`);}
 }
 if(direct&&reasons.length)deps.onFallback?.(`${reasons.join('；')}，保留书签原音源。`);
 return direct;
}
