// 我的主页中的 YouTube Music（非官方）面板：登录、歌单、搜索与播放。
import type { PlatformTrack } from '../../shared/platform-accounts.js';
import type { MediaRecord } from '../../shared/library.js';

export const ytItem=(t:PlatformTrack):MediaRecord=>({id:`ytmusic:${t.id}`,name:`${t.artist} - ${t.title}`,kind:'audio',url:`local-media://ytmusic/${t.id}`,missing:false});

export function mountYtMusic(host:HTMLElement,play:(queue:MediaRecord[],index:number)=>void){
 const box=document.createElement('section');box.className='ytmusic-account profile-routing';
 const head=document.createElement('div');head.className='profile-routing-head';
 const title=document.createElement('h3');title.textContent='YouTube Music（非官方）';
 const action=document.createElement('button');action.type='button';action.className='quiet';
 head.append(title,action);
 const note=document.createElement('small');note.textContent='非官方接入，可能违反 YouTube 服务条款，YouTube 更新后也可能暂时失效。';
 const search=document.createElement('form');search.className='source-form';
 const input=document.createElement('input');input.placeholder='搜索 YouTube Music 歌曲';input.maxLength=200;
 const go=document.createElement('button');go.className='secondary';go.textContent='搜索';search.append(input,go);
 const status=document.createElement('p');status.className='source-status';status.setAttribute('role','status');
 const lists=document.createElement('div');lists.className='profile-routing-list';
 const tracks=document.createElement('div');tracks.className='source-list';
 box.append(head,note,search,status,lists,tracks);host.append(box);

 const showTracks=(rows:PlatformTrack[])=>{
  tracks.replaceChildren();if(!rows.length){tracks.textContent='没有歌曲。';return;}
  const queue=rows.map(ytItem);
  rows.forEach((row,i)=>{const b=document.createElement('button');b.type='button';b.className='source-row';b.textContent=`${row.title} · ${row.artist}`;b.onclick=()=>play(queue,i);tracks.append(b);});
 };
 const task=async(fn:()=>Promise<void>)=>{status.textContent='加载中…';try{await fn();status.textContent='';}catch(e){status.textContent=(e as Error).message;}};
 search.onsubmit=ev=>{ev.preventDefault();const q=input.value.trim();if(q)void task(async()=>showTracks(await window.ytmusic.search(q)));};
 const refresh=async()=>{
  const s=await window.ytmusic.status().catch(()=>({loggedIn:false}));
  lists.replaceChildren();
  if(s.loggedIn){
   action.textContent=`${'name' in s&&s.name?s.name+' · ':''}退出登录`;
   action.onclick=()=>void window.ytmusic.logout().then(refresh);
   await task(async()=>{for(const p of await window.ytmusic.playlists()){const b=document.createElement('button');b.type='button';b.className='quiet';b.textContent=p.name;b.onclick=()=>void task(async()=>showTracks(await window.ytmusic.tracks(p.id)));lists.append(b);}});
  }else{
   action.textContent='登录 YouTube Music';
   action.onclick=()=>{action.disabled=true;void task(async()=>{await window.ytmusic.login();await refresh();}).finally(()=>action.disabled=false);};
  }
 };
 void refresh();
}
