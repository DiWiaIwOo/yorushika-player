import {initialSeek} from './initial-seek.js';
import type {PlaybackController} from './playback-interface.js';
import type { MediaRecord } from '../../shared/library.js';
export type PlaybackMode='sequence'|'list'|'single'|'shuffle';
export const playbackModes:ReadonlyArray<readonly [PlaybackMode,string]>=[['sequence','顺序播放'],['list','列表循环'],['single','单曲循环'],['shuffle','随机播放']];
export class Player extends EventTarget implements PlaybackController {
  readonly audio = new Audio();
  readonly video = document.createElement('video');
  queue: MediaRecord[] = [];
  current: MediaRecord | null = null;
  private generation = 0;
  private preparingGeneration=0;
  restoring = false;
  startPosition=0;
  prepare?: (item:MediaRecord)=>Promise<MediaRecord|null>;
  private cancelInitialSeek:()=>void=()=>{};
  private async reportMediaError(media:HTMLMediaElement){
    if(media!==this.media||this.preparingGeneration===this.generation)return;
    const id=this.current?.id,generation=this.generation;
    if(!id)return;
    const platform=id.match(/^(qq|kugou):(.+)$/);
    let detail='文件无法播放，请检查路径或媒体格式。';
    try{
      if(id.startsWith('ytmusic:'))detail=await window.ytmusic.playbackError(id.slice(8));
      else if(platform)detail=await window.platformAccounts.playbackError(platform[1] as 'qq'|'kugou',platform[2]);
      else if(id.startsWith('netease:')||id.startsWith('netease-mv:'))detail=await window.netease.playbackError(id.startsWith('netease-mv:')?'mv:'+id.slice(11):id.slice(8));
    }catch{detail='在线音源播放失败，请检查登录状态、歌曲权限或网络。';}
    if(generation===this.generation&&this.current?.id===id)this.dispatchEvent(new CustomEvent('failure',{detail}));
  }
  mode:PlaybackMode='list';
  constructor(){super();const saved=localStorage.getItem('desktop-play-mode');this.mode=playbackModes.some(([id])=>id===saved)?saved as PlaybackMode:localStorage.getItem('desktop-repeat')==='true'?'single':'list';for(const media of [this.audio,this.video]){media.crossOrigin='anonymous';media.volume=.75;media.loop=this.mode==='single';for(const name of ['timeupdate','loadedmetadata','play','pause'])media.addEventListener(name,()=>this.dispatchEvent(new Event('change')));media.addEventListener('ended',()=>{if(media===this.media)this.next(1,true)});media.addEventListener('error',()=>void this.reportMediaError(media));}}
  get media(){return this.current?.kind==='mv'?this.video:this.audio}
  async play(item:MediaRecord,queue:MediaRecord[],position=0){
    this.restoring=false;const generation=++this.generation;
    this.startPosition=Number.isFinite(position)?Math.max(0,position):0;
    // 所有请求先通知恢复链重置尝试记录；有效条目绝不交给 prepare 改源。
    this.dispatchEvent(new CustomEvent('play-request',{detail:item}));
    if(item.missing&&this.prepare){
      this.preparingGeneration=generation;
      let resolved:MediaRecord|null;
      try{resolved=await this.prepare(item);}finally{if(this.preparingGeneration===generation)this.preparingGeneration=0;}
      if(generation!==this.generation||!resolved)return;
      queue=queue.map(row=>row.id===item.id?resolved:row);item=resolved;
    }
    if(!queue.length)queue=[item];
    this.cancelInitialSeek();this.audio.pause();this.video.pause();this.current=item;this.queue=queue;
    this.dispatchEvent(new Event('play-session'));
    // 先绑定定位，再设置 src，避免热缓存的元数据事件抢先到达；切歌时撤销旧监听。
    const target=this.media;this.cancelInitialSeek=initialSeek(target,position);target.src=item.url;
    this.dispatchEvent(new Event('change'));
    try{await target.play()}catch(error){if(generation!==this.generation)return;this.reportPlayRejection(error as Error);}
  }
  restore(item:MediaRecord,queue:MediaRecord[],position:number){
    const generation=++this.generation;this.cancelInitialSeek();this.restoring=true;this.current=item;this.queue=queue;
    const target=this.media;this.cancelInitialSeek=initialSeek(target,position);target.src=item.url;
    target.addEventListener('loadedmetadata',()=>{if(generation!==this.generation)return;this.restoring=false;this.dispatchEvent(new Event('change'));},{once:true});
    this.dispatchEvent(new Event('change'));
  }
  private reportPlayRejection(error:Error){
    if(['NotSupportedError','AbortError'].includes(error.name))return;
    // 自动播放被浏览器拦截不是音源失效，不能触发跨平台/本地替换。
    this.dispatchEvent(new CustomEvent(error.name==='NotAllowedError'?'playback-blocked':'failure',{detail:error.message}));
  }
  toggle(){if(!this.current)return;if(this.media.paused)this.media.play().catch(error=>this.reportPlayRejection(error));else this.media.pause()}
  setMode(mode:PlaybackMode){this.mode=mode;this.audio.loop=this.video.loop=mode==='single';localStorage.setItem('desktop-play-mode',mode);this.dispatchEvent(new Event('modechange'));}
  next(direction:number,automatic=false){if(!this.current||!this.queue.length)return;const index=this.queue.findIndex(item=>item.id===this.current!.id);let target=index+direction;if(this.mode==='shuffle'&&this.queue.length>1){const offset=1+Math.floor(Math.random()*(this.queue.length-1));target=(index+offset)%this.queue.length;}else if(this.mode==='sequence'&&(target<0||target>=this.queue.length)){if(automatic)this.dispatchEvent(new Event('change'));return;}else target=(target+this.queue.length)%this.queue.length;void this.play(this.queue[target],this.queue)}
  volume(value:number){this.audio.volume=this.video.volume=value}
  seek(fraction:number){if(Number.isFinite(this.media.duration))this.media.currentTime=this.media.duration*fraction}
}
