// 我的主页中的 YouTube Music（非官方）面板：登录、歌单、搜索与播放。
import type { PlatformTrack } from '../../shared/platform-accounts.js';
import { rememberOnlineTracks } from './online-cover.js';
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
 const lists=document.createElement('div');lists.className='ytmusic-playlists';
 const tracks=document.createElement('div');tracks.className='source-list';
 // Google 会挡内嵌浏览器登录，改为从使用者自己的浏览器复制 Cookie。
 const cookieForm=document.createElement('form');cookieForm.className='source-form ytmusic-cookie';cookieForm.hidden=true;
 const steps=document.createElement('ol');
 for(const step of ['用 Chrome 或 Edge 打开 music.youtube.com 并登录。','按 F12 打开开发者工具，切换到「Network（网络）」分页，然后按 F5 重新整理页面。','在列表中点任意一个 music.youtube.com 的请求（例如 browse），在「Request Headers（请求标头）」找到 cookie，复制它的整段值。','贴到下面的框里，按「登录」。Cookie 等同登录凭证，只会加密保存在本机，请勿分享给他人。'])
  {const li=document.createElement('li');li.textContent=step;steps.append(li);}
 const cookieInput=document.createElement('textarea');cookieInput.rows=3;cookieInput.placeholder='贴上 cookie 值';cookieInput.setAttribute('aria-label','YouTube Music Cookie');
 const cookieGo=document.createElement('button');cookieGo.className='secondary';cookieGo.textContent='登录';
 cookieForm.append(steps,cookieInput,cookieGo);
 box.append(head,note,cookieForm,search,status,lists,tracks);host.append(box);
 cookieForm.onsubmit=ev=>{ev.preventDefault();const v=cookieInput.value;if(!v.trim())return;cookieGo.disabled=true;void task(async()=>{await window.ytmusic.loginCookie(v);cookieInput.value='';cookieForm.hidden=true;await refresh();}).finally(()=>cookieGo.disabled=false);};

 const showTracks=(rows:PlatformTrack[])=>{
  tracks.replaceChildren();if(!rows.length){tracks.textContent='没有歌曲。';return;}
  const queue=rows.map(ytItem);rememberOnlineTracks(rows,'ytmusic');
  rows.forEach((row,i)=>{const b=document.createElement('button');b.type='button';b.className='source-row';b.textContent=`${row.title} · ${row.artist}`;b.onclick=()=>play(queue,i);tracks.append(b);});
 };
 const task=async(fn:()=>Promise<void>)=>{status.textContent='加载中…';try{await fn();status.textContent='';}catch(e){console.error('[ytmusic]',e);status.textContent=(e as Error).message;}};
 search.onsubmit=ev=>{ev.preventDefault();const q=input.value.trim();if(q)void task(async()=>showTracks(await window.ytmusic.search(q)));};
 const refresh=async()=>{
  const s=await window.ytmusic.status().catch(()=>({loggedIn:false}));
  lists.replaceChildren();
  if(s.loggedIn){
   action.textContent=`${'name' in s&&s.name?s.name+' · ':''}退出登录`;
   action.onclick=()=>void window.ytmusic.logout().then(refresh);
   cookieForm.hidden=true;
   status.textContent='已登录，正在读取歌单…';
   try{
    const playlists=await window.ytmusic.playlists();
    for(const p of playlists){const b=document.createElement('button');b.type='button';b.className='quiet';b.textContent=p.name;b.onclick=()=>void task(async()=>showTracks(await window.ytmusic.tracks(p.id)));lists.append(b);}
    status.textContent=playlists.length?'点歌单查看歌曲，或用上方搜索。':'没有找到歌单，可以先用上方搜索。';
   }catch(e){console.error('[ytmusic] playlists',e);status.textContent='读取歌单失败：'+(e as Error).message;}
  }else{
   action.textContent='登录 YouTube Music';
   action.onclick=()=>{cookieForm.hidden=!cookieForm.hidden;};
  }
 };
 void refresh();
}
