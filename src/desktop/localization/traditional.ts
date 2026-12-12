// 繁体中文（台湾用语）界面：沿用简体文案，运行时经 OpenCC（cn → twp）转换，避免维护第二套中文字串。
type Convert=(text:string)=>string;
let convert:Convert|null=null;
const cache=new Map<string,string>();
/** OpenCC 未覆盖的台湾常用写法。 */
const FIXUPS:[RegExp,string][]=[[/賬號/g,'帳號'],[/賬戶/g,'帳戶'],[/視訊/g,'影片']];
const ATTRS=['aria-label','title','placeholder','alt'];
/** 歌词、用户输入等区域保持原文，避免日文歌词或用户数据被改写。 */
const SKIP='script,style,textarea,input,[contenteditable],[lang]:not(html),.lyric-group,[data-keep-script]';

export function isTraditional(){return typeof localStorage!=='undefined'&&localStorage.getItem('desktop-language')==='zh-TW';}

/** 只在选择繁体时加载约 1 MB 的转换字典；加载失败则退回原文。 */
export async function loadTraditional(){
 if(!isTraditional()||convert)return;
 try{
  const spec='../../vendor/opencc-cn2t.js';
  const mod=await import(spec) as {Converter:(o:{from:string,to:string})=>Convert};
  convert=mod.Converter({from:'cn',to:'twp'});
 }catch{convert=null;}
}

export function toTraditional(text:string){
 if(!convert||!text||!/[㐀-鿿]/.test(text))return text;
 let out=cache.get(text);if(out===undefined){out=FIXUPS.reduce((v,[re,r])=>v.replace(re,r),convert(text));if(cache.size>20000)cache.clear();cache.set(text,out);}
 return out;
}

function skipped(node:Node){const el=node instanceof Element?node:node.parentElement;return !!el?.closest(SKIP);}
function convertNode(node:Node){
 if(node.nodeType===Node.TEXT_NODE){if(skipped(node))return;const v=node.textContent??'';const c=toTraditional(v);if(c!==v)node.textContent=c;return;}
 if(!(node instanceof Element)||node.matches(SKIP))return;
 for(const a of ATTRS){const v=node.getAttribute(a);if(v){const c=toTraditional(v);if(c!==v)node.setAttribute(a,c);}}
 node.childNodes.forEach(convertNode);
}

/** 观察整个界面，把未经 t() 的动态文案也转换为繁体。 */
export function watchTraditional(root:Node=document.documentElement){
 if(!convert)return;
 convertNode(root);document.title=toTraditional(document.title);
 new MutationObserver(records=>{for(const r of records){
  if(r.type==='childList')r.addedNodes.forEach(convertNode);
  else convertNode(r.target);
 }}).observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});
}
