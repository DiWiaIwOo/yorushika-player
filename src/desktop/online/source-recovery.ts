import {sourceNames,routingReason} from './routing-status.js';
import type {MediaRecord} from '../../shared/library.js';
import type {NeteaseTrack} from '../../shared/netease.js';
import type {SourceId} from './source-routing.js';
import {trackIdentity,recoveryTrackCandidates} from './track-identity.js';
export interface RecoverySources {
 onFallback?:(message:string)=>void;
 /** 只能返回数据库中明确关联的替代文件ID，不能按同名猜本地缓存。 */
 relatedIds?:(item:MediaRecord)=>Promise<string[]>;
 records:()=>MediaRecord[];order:()=>SourceId[];connected:(p:SourceId)=>Promise<boolean>;
 search:(p:SourceId,title:string,artist:string)=>Promise<NeteaseTrack[]>;
 mv:(p:SourceId,track:NeteaseTrack)=>Promise<string|null>;
 prefetch:(p:SourceId,track:NeteaseTrack)=>void;
}
/** 所有入口共用源选择：每次故障排除已尝试 ID；仅使用已登录平台和同歌手曲目。 */
export async function recoverSource(item:MediaRecord,deps:RecoverySources,excluded=new Set<string>()):Promise<MediaRecord|null>{
 // 双重防线：有效的用户选择不查登录、不搜索、不替换；失败调用必须明确排除原ID。
 if(!item.missing&&!excluded.has(item.id))return item;
 const identity=item.routing??trackIdentity(item.name);if(!identity)return null;
 const {title,artist}=identity;
 let related:string[]=[];
 try{related=await deps.relatedIds?.(item)??[];}catch{/* 关联不可读取时不猜同名缓存。 */}
 const local=deps.records().filter(row=>!row.missing&&!excluded.has(row.id)&&row.kind===item.kind&&(row.id===item.id||related.includes(row.id)));
 if(local.length===1)return local[0];
 const candidates:{platform:SourceId;track:NeteaseTrack}[]=[],reasons:string[]=[];
 const prefetch=(p:SourceId,track:NeteaseTrack)=>{try{deps.prefetch(p,track);}catch{/* 歌词预取失败不能否决可播放音源。 */}};
 const selected=(p:SourceId,track:NeteaseTrack,media:MediaRecord)=>{
  media.routing=item.routing??{title,artist};
  prefetch(p,track);
  if(reasons.length)deps.onFallback?.(`${reasons.join('；')}，正在尝试${sourceNames[p]}。`);
  return media;
 };
 const audio=(platform:SourceId,track:NeteaseTrack):MediaRecord|null=>{
  const valid=platform==='netease'?/^\d{1,20}$/.test(track.id):platform==='qq'?/^[a-z0-9]{1,80}$/i.test(track.id):platform==='ytmusic'?/^[A-Za-z0-9_-]{11}$/.test(track.id):/^[a-f0-9]{32}$/i.test(track.id);
  const id=platform+':'+track.id;if(!valid||excluded.has(id))return null;
  return {id,name:`${track.artist} - ${track.title}`,kind:'audio',url:`local-media://${platform}/${track.id}`,missing:false};
 };
 // 每轮重新读取用户顺位；音频找到候选即返回，不等待低优先平台的状态/搜索。
 for(const platform of [...new Set(deps.order())]){
  try{
   if(!await deps.connected(platform)){reasons.push(`${sourceNames[platform]}未登录或会话失效`);continue;}
   const tracks=recoveryTrackCandidates(await deps.search(platform,title,artist),title,artist,item.routing?.album);
   let usable=false;
   for(const track of tracks){
    candidates.push({platform,track});
    const media=audio(platform,track);if(!media)continue;usable=true;
    if(item.kind==='audio')return selected(platform,track,media);
   }
   if(!usable)reasons.push(tracks.length?`${sourceNames[platform]}匹配曲目已尝试或编号无效`:`${sourceNames[platform]}搜索未匹配到同曲同歌手`);
  }catch(error){reasons.push(`${sourceNames[platform]}${routingReason(error)}`);}
 }
 if(item.kind==='mv')for(const {platform,track} of candidates){
  if(platform!=='netease')continue;
  try{const id=await deps.mv(platform,track);if(id&&/^\d{1,20}$/.test(id)&&!excluded.has('netease-mv:'+id))return selected(platform,track,{id:'netease-mv:'+id,name:`${artist} - ${title}`,kind:'mv',url:'local-media://netease-mv/'+id,missing:false});}catch{}
 }
 for(const {platform,track} of candidates){
  const media=audio(platform,track);if(media)return selected(platform,track,media);
 }
 if(reasons.length)deps.onFallback?.(reasons.join('；')+'。');
 return null;
}

/** 播放准备只处理已标记缺失项；平台凭证/版权由真实取流端验证。 */
export async function prepareSelectedSource(item:MediaRecord,deps:RecoverySources,excluded=new Set<string>()){
 if(!item.missing)return item;
 return recoverSource(item,deps,excluded);
}
