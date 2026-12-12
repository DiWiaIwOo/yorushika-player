const { app, BrowserWindow, Menu, protocol, net, ipcMain, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { mediaResponse } = require('./library/media-response.cjs');

// 防止偶发的网络流取消异常触发未处理 Promise Rejection 导致主进程闪退（仅记录脱敏后的错误类型与摘要）
process.on('unhandledRejection', reason => {
  const summary = reason instanceof Error ? `${reason.name}: ${reason.message}` : typeof reason;
  console.error('主进程捕获未处理的异步异常：', summary);
});

const fs = require('node:fs');
const { LibraryStore } = require('../../dist/main/library/library-store.js');
const { LibraryService } = require('../../dist/main/library/library-service.js');
const { registerLibraryIpc } = require('../../dist/main/library/library-ipc.js');
const dataRoot = process.env.YORUSHIKA_DATA_DIR || (app.isPackaged ? app.getPath('userData') : path.resolve(__dirname, '../../.runtime'));
for (const name of ['userData', 'sessionData', 'temp', 'logs', 'crashDumps']) {
  const directory = path.join(dataRoot, name);
  fs.mkdirSync(directory, { recursive: true });
  app.setPath(name, directory);
}
const hasInstanceLock = app.requestSingleInstanceLock();
if (!hasInstanceLock) {
  app.quit();
} else {
app.on('second-instance', () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
});
app.commandLine.appendSwitch('disk-cache-dir', path.join(dataRoot, 'cache'));
protocol.registerSchemesAsPrivileged([{ scheme: 'local-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true } }]);
const { CollectionStore } = require('../../dist/main/collection/collection-store.js');
const { registerCollectionIpc } = require('../../dist/main/collection/collection-ipc.js');
const { OnlineSourceStore, registerOnlineSourcesIpc } = require('../../dist/main/online/online-sources-ipc.js');
const {PlayerTray}=require('./window/tray.cjs');
const {CloseBehavior}=require('./window/close-behavior.cjs');
const closeBehavior=new CloseBehavior(app,path.join(dataRoot,'window-preferences.json'));
let playerTray;
const windowColors=new WeakMap();
const introWindows=new WeakSet();
const dialogBackdrops=new WeakMap();
const { appIconPath } = require('../../dist/main/platform.js');
const {captionColors,defaults:captionDefaults}=require('./window/titlebar-colors.cjs');
function updateCaption(window){
  if (typeof window.setTitleBarOverlay !== 'function') return;
  if(introWindows.has(window)){
    // 开场动画期间让原生标题栏按钮与当前主题底色融合，避免固定深色色块穿帮
    const introBg=(windowColors.get(window)??captionDefaults).color;
    window.setTitleBarOverlay({color:introBg,symbolColor:introBg});
    return;
  }
  window.setTitleBarOverlay(captionColors(windowColors.get(window)??captionDefaults,dialogBackdrops.get(window)??[]));
}
let sourceStore;
let bilibiliVideo;
let collectionStore;
let store;
const entryPath = path.join(__dirname, '..', 'desktop', 'index.html');
const entryUrl = pathToFileURL(entryPath).href;

function createWindow() {
  Menu.setApplicationMenu(null);
  const windowIcon = appIconPath();
  const window = new BrowserWindow({
    icon: windowIcon,
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 650,
    backgroundColor: '#f5f5f1',
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#f5f5f1', symbolColor: '#202c35', height: 58 },
    webPreferences: {
      preload: path.resolve(__dirname, '../../dist/main/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== entryUrl) event.preventDefault();
  });
  require('./window/auxiliary-windows.cjs').registerAuxiliaryWindows(window);
  closeBehavior.attach(window);
  window.once('ready-to-show', () => window.show());
  window.loadFile(entryPath);
  try {
    playerTray=new PlayerTray(windowIcon,window,()=>app.quit(),()=>{app.relaunch();app.quit();});
  } catch (error) {
    console.warn('系统托盘初始化失败，已降级为无托盘运行：', error instanceof Error ? error.message : String(error));
  }
}

app.whenReady().then(() => {
  require('./catalog/catalog-cover-cache.cjs').registerCatalogCoverCache(dataRoot,entryUrl);
  require('./home/home-gallery.cjs').registerHomeGallery(dataRoot,entryUrl);
  ipcMain.handle('story:source',(event,url)=>{if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl||!['https://www.lawson.co.jp/lab/tsuushin/art/1464247_4659.html','https://yorushika.com/news/detail/11644','https://yorushika.com/feature/exhibition_sun','https://yorushika.com/news/detail/11312','https://yorushika.com/news/detail/11499','https://yorushika.com/news/detail/11519','https://tablet.wacom.co.jp/article/drawing-with-wacom124','https://www.universal-music.co.jp/yorushika/products/upzz-1852/','https://store-annex.universal-music.co.jp/product/dued1266/','https://www.universal-music.co.jp/yorushika/news/2019-08-27/','https://yorushika.com/news/detail/11127','https://sp.universal-music.co.jp/yorushika/sousaku/','https://music.fanplus.co.jp/news/20190413321e430f7','https://sp.universal-music.co.jp/yorushika/elma/'].includes(url))throw new Error('无效的资料来源');return shell.openExternal(url);});
  require('./story/story-details.cjs').registerStoryDetails(dataRoot,entryUrl,app.isPackaged);
  ipcMain.handle('catalog:official-videos',event=>{if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl)throw new Error('不允许的调用来源');return shell.openExternal('https://yorushika.com/news/9/');});
  ipcMain.handle('catalog:open-search',(event,title,artist)=>{if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl||typeof title!=='string'||title.length>200||typeof artist!=='string'||artist.length>200)throw new Error('无效的搜索');return shell.openExternal('https://music.163.com/#/search/m/?s='+encodeURIComponent([title,artist].filter(Boolean).join(' '))+'&type=1');});
  ipcMain.handle('window:close-response',(event,mode,remember)=>{if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl)throw new Error('不允许的调用来源');closeBehavior.respond(BrowserWindow.fromWebContents(event.sender),mode,remember);});
  ipcMain.handle('window:close-behavior:get',event=>{if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl)throw new Error('不允许的调用来源');return closeBehavior.get();});
  ipcMain.handle('window:close-behavior:set',(event,mode)=>{if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl)throw new Error('不允许的调用来源');closeBehavior.set(mode);});
  ipcMain.handle('appearance:visible',event=>{
    if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl)throw new Error('不允许的调用来源');
    const window=BrowserWindow.fromWebContents(event.sender);
    if(window.isVisible())return;
    return new Promise(resolve=>window.once('show',()=>resolve()));
  });
  ipcMain.handle('appearance:intro',(event,active)=>{
    if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl||typeof active!=='boolean')throw new Error('不允许的调用');
    const window=BrowserWindow.fromWebContents(event.sender);
    if(active)introWindows.add(window);else introWindows.delete(window);
    updateCaption(window);
    window.setClosable(!active);window.setMinimizable(!active);window.setMaximizable(!active);
  });
  ipcMain.handle('appearance:colors',(event,background,foreground)=>{
    if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl)throw new Error('不允许的调用来源');
    if(![background,foreground].every(value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)))throw new Error('无效的颜色');
    const window=BrowserWindow.fromWebContents(event.sender);window.setBackgroundColor(background);const colors={color:background,symbolColor:foreground};windowColors.set(window,colors);updateCaption(window);
  });
  ipcMain.handle('appearance:dialog-backdrops',(event,layers)=>{
    if(event.senderFrame!==event.sender.mainFrame||event.senderFrame.url!==entryUrl||!Array.isArray(layers)||layers.length>32||!layers.every(layer=>layer&&['r','g','b','a'].every(key=>Number.isFinite(layer[key])&&layer[key]>=0&&layer[key]<=(key==='a'?1:255))))throw new Error('无效的弹窗遮罩');
    const window=BrowserWindow.fromWebContents(event.sender);dialogBackdrops.set(window,layers);bilibiliVideo?.setObscured(window,layers.length>0);updateCaption(window);
  });
  store = new LibraryStore(path.join(dataRoot, 'library.sqlite'));
  collectionStore = new CollectionStore(path.join(dataRoot, 'library.sqlite'));
  registerCollectionIpc(collectionStore, entryUrl);
  require('./sharing/sharing-ipc.cjs').registerSharing(entryUrl);
  sourceStore = new OnlineSourceStore(path.join(dataRoot, 'library.sqlite'));
  registerOnlineSourcesIpc(sourceStore, collectionStore, entryUrl);
  require('./online/bilibili-login.cjs').registerBilibiliLogin(entryUrl);
  bilibiliVideo=require('./online/bilibili-video.cjs').registerBilibiliVideo(entryUrl,sourceStore);
  registerLibraryIpc(new LibraryService(store), entryUrl);
  const subtitleOverlay=require('./subtitles/subtitle-overlay.cjs').registerSubtitleOverlay(dataRoot,entryUrl,store);
  const platformAccounts=require('./online/platform-accounts.cjs').registerAccounts(dataRoot,entryUrl);
  const netease=require('./online/netease-account.cjs').createNetease(dataRoot,entryUrl);
  const ytmusic=require('./online/ytmusic.cjs').registerYtMusic(dataRoot,entryUrl);
  require('./listen-together/ipc.cjs').registerListenTogether(entryUrl, netease.togetherAccount);
  protocol.handle('local-media', async request => {
    const url = new URL(request.url);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
    try {
      if(url.host==='ytmusic')return await ytmusic.stream(url.pathname.slice(1),request);
      if(url.host==='qq'||url.host==='kugou')return await platformAccounts.stream(url.host,url.pathname.slice(1),request);
      if(url.host==='netease-mv' && /^\/\d{1,20}$/.test(url.pathname))return await netease.mvStream(url.pathname.slice(1),request);
      if(url.host==='netease' && /^\/\d{1,20}$/.test(url.pathname))return await netease.stream(url.pathname.slice(1),request);
      if(url.host==='subtitle')return await mediaResponse(subtitleOverlay.filePath(url.pathname.slice(1)),request);
      if (url.host !== 'library' || !/^\/[0-9a-f-]{36}$/.test(url.pathname)) return new Response('Invalid media ID', { status: 400 });
      const media = store.get(url.pathname.slice(1));
      return await mediaResponse(media.path,request);
    } catch (error) {
      console.error('媒体读取失败', error);
      return new Response('Media unavailable', { status: 404 });
    }
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => { playerTray?.destroy(); sourceStore?.close(); collectionStore?.close(); store?.close(); });

}
