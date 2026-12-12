import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require=createRequire(import.meta.url),ts=require('typescript');
function environment(){
  const created=[];
  class Element {
    children=[];hidden=false;isConnected=true;classList={add(){}};attributes={};events={};dataset={};
    append(...items){this.children.push(...items);}replaceChildren(...items){this.children=items;}
    setAttribute(k,v){this.attributes[k]=v;}addEventListener(k,v){this.events[k]=v;}
    before(){}after(){}contains(node){return this===node||this.children.includes(node);}querySelectorAll(){return [];}
  }
  const avatar=new Element();
  const document={createElement:tag=>{const node=new Element();node.tag=tag;created.push(node);return node;},
    querySelector:()=>avatar,addEventListener(){}};
  let calls=0;
  const status=()=>{calls++;throw Error('unexpected login check');};
  const context={document,localStorage:{getItem:()=>null},window:{netease:{status,playlists:status},platformAccounts:{status,playlists:status}}};
  const modules=new Map();
  function load(name){
    if(modules.has(name))return modules.get(name);
    if(name.endsWith('profile-avatar-crop'))return {cropProfileAvatar(){}};
    if(name.endsWith('i18n'))return {t:s=>s};
    if(name.endsWith('netease-phone-login'))return {};
    if(name.endsWith('source-routing'))return {loadSourceOrder:()=>['netease','qq','kugou'],rankSources:()=>[]};
    const exports={};modules.set(name,exports);
    const code=ts.transpileModule(readFileSync(new URL(`../src/desktop/${name}.ts`,import.meta.url),'utf8'),
      {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    vm.runInNewContext(code,{...context,exports,require:specifier=>{
      const file=specifier.replace(/\.js$/,'');
      if(file.startsWith('./'))return load(name.slice(0,name.lastIndexOf('/')+1)+file.slice(2));
      return load(file.replace(/^\.\.\//,''));
    }});return exports;
  }
  return {load,created,Element,calls:()=>calls};
}
test('头像左键直接进主页，右键和键盘菜单仍可管理头像，均不检查登录',()=>{
  const x=environment();let opened=0;
  x.load('shell/profile-menu').mountProfileMenu(()=>opened++);
  const button=x.created.find(node=>node.className==='profile-avatar-button');
  button.onclick();assert.equal(opened,1);assert.equal(x.calls(),0);
  button.oncontextmenu({preventDefault(){}});
  assert.equal(button.attributes['aria-expanded'],'true');
  assert.ok(x.created.some(node=>node.textContent==='更换头像'));
  button.events.keydown({key:'F10',shiftKey:true,preventDefault(){}});assert.equal(x.calls(),0);
});
test('主页只挂载头像与标题，不发起任何平台状态或歌单网络请求',async()=>{
  const x=environment(),host=new x.Element();
  x.load('shell/profile-view').mountProfileView(host,()=>{});
  await Promise.resolve();assert.equal(x.calls(),0);
  assert.ok(x.created.some(node=>node.textContent==='我的主页'));
  assert.equal(x.created.filter(node=>node.textContent==='管理账号').length,0);
});
