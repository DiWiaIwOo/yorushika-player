// YouTube Music（非官方）：通过 youtubei.js 读取账号歌单、搜索并解析音频流。
// 注意：YouTube 未提供第三方播放 API，此功能属非官方用法，可能违反 YouTube 服务条款，
// 且 YouTube 更新后可能失效（届时更新 youtubei.js 依赖即可）。
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFile } = require('node:child_process');
const { ipcMain, safeStorage, BrowserWindow, session, net } = require('electron');

const URL_TTL_MS = 5 * 60 * 1000;
/** 输出到启动播放器的 PowerShell 视窗，方便回报问题。 */
const log = msg => console.log(`[ytmusic] ${msg}`);
const validVideoId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{11}$/.test(id);
const validPlaylistId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{2,80}$/.test(id);

let libPromise = null;
/** youtubei.js 为 ESM，按需加载；并提供解密播放器签名所需的 JS 求值器（在隔离 vm 中运行）。 */
function lib() {
  if (!libPromise) libPromise = import('youtubei.js').then(mod => {
    mod.Platform.shim.eval = async (data, env) => {
      const props = [];
      if (env.n) props.push(`n: exportedVars.nFunction(${JSON.stringify(env.n)})`);
      if (env.sig) props.push(`sig: exportedVars.sigFunction(${JSON.stringify(env.sig)})`);
      const code = `(function(){${data.output}\nreturn { ${props.join(', ')} };})()`;
      return vm.runInNewContext(code, {}, { timeout: 5000 });
    };
    return mod;
  });
  return libPromise;
}

const text = v => (typeof v === 'string' ? v : v?.text ?? v?.toString?.() ?? '').trim();

/** 将 youtubei.js 的歌曲条目转换为播放器通用曲目结构。 */
function mapItem(item) {
  const id = item?.id ?? item?.video_id ?? item?.endpoint?.payload?.videoId;
  if (!validVideoId(id)) return null;
  const title = text(item.title) || text(item.name);
  if (!title) return null;
  const artist = (item.artists ?? item.authors ?? []).map(a => text(a.name)).filter(Boolean).join(' / ') || text(item.author?.name ?? item.author);
  const album = text(item.album?.name);
  const thumbs = item.thumbnail?.contents ?? item.thumbnails ?? [];
  const cover = Array.isArray(thumbs) && thumbs.length ? String(thumbs[thumbs.length - 1].url || '') : '';
  return { id, title, artist, ...(album ? { album } : {}), ...(/^https:\/\//.test(cover) ? { cover } : {}) };
}

/** 从 YouTube Music 原始 browse 回应中找出歌单（musicTwoRowItemRenderer / musicResponsiveListItemRenderer）。 */
function extractPlaylists(data) {
  const out = [];
  const runs = t => (t?.runs ?? []).map(r => r.text).join('') || t?.simpleText || '';
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > 40) return;
    if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
    const item = node.musicTwoRowItemRenderer ?? node.musicResponsiveListItemRenderer;
    if (item) {
      const browseId = item.navigationEndpoint?.browseEndpoint?.browseId ?? item.title?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? '';
      const id = String(browseId).replace(/^VL/, '');
      const name = runs(item.title) || runs(item.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
      if (/^VL/.test(browseId) && validPlaylistId(id) && id !== 'LM' && name && !out.some(p => p.id === id)) out.push({ id, name, count: 0 });
    }
    for (const v of Object.values(node)) walk(v, depth + 1);
  };
  walk(data, 0);
  return out;
}

/** 整理貼上的 Cookie：接受「cookie: ...」整行或純值，去掉換行，並確認含登入用的 SAPISID。 */
function normalizeCookie(raw) {
  if (typeof raw !== 'string' || raw.length > 20000) return '';
  const value = raw.trim().replace(/^cookie\s*:\s*/i, '').replace(/[\r\n]+/g, ' ').trim();
  if (!/^[\x20-\x7e]+$/.test(value)) return '';
  const names = new Set(value.split(';').map(p => p.split('=')[0].trim()));
  return names.has('SAPISID') || names.has('__Secure-3PAPISID') ? value : '';
}

function registerYtMusic(root, entry) {
  const file = path.join(root, 'ytmusic-account.enc');
  let cookie = '';
  let client = null;
  let clientKey = '';
  const urlCache = new Map();

  if (safeStorage.isEncryptionAvailable() && fs.existsSync(file)) {
    try { cookie = String(JSON.parse(safeStorage.decryptString(fs.readFileSync(file))).cookie || ''); } catch { cookie = ''; }
  }
  function save() {
    if (!safeStorage.isEncryptionAvailable()) throw Error('系统加密不可用，无法安全保存登录状态');
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify({ cookie })));
  }
  function auth(e) {
    if (e.senderFrame !== e.sender.mainFrame || e.senderFrame.url !== entry) throw Error('无效请求');
  }
  async function yt() {
    if (client && clientKey === cookie) return client;
    const { Innertube } = await lib();
    client = await Innertube.create({
      retrieve_player: true,
      ...(cookie ? { cookie } : {}),
      // youtubei.js 常传入 Request 对象（POST + body）；拆成 url 与完整选项交给 Electron net.fetch，避免丢失请求方式
      fetch: async (input, init) => {
        if (!(input instanceof Request)) return net.fetch(input instanceof URL ? input.href : String(input), init);
        const method = (init?.method ?? input.method).toUpperCase();
        const body = init?.body ?? (method === 'GET' || method === 'HEAD' ? undefined : await input.arrayBuffer());
        return net.fetch(input.url, { ...init, method, headers: init?.headers ?? input.headers, body });
      },
    });
    clientKey = cookie;
    urlCache.clear();
    return client;
  }
  async function call(fn) {
    try { return await fn(await yt()); }
    catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw Error(`YouTube Music 请求失败：${msg.slice(0, 160)}`);
    }
  }

  /** 在独立会话中打开 Google 官方登录页，登录成功后取出 youtube.com Cookie。 */
  function openLogin() {
    const loginSession = session.fromPartition('ytmusic-login-' + require('node:crypto').randomUUID());
    // Google 会拒绝带 Electron 标识的浏览器登录，使用普通桌面 Chrome UA。
    loginSession.setUserAgent(loginSession.getUserAgent().replace(/\s*(Electron|yorushika-player)\/\S+/gi, ''));
    const win = new BrowserWindow({ title: 'YouTube Music 登录', width: 900, height: 780, autoHideMenuBar: true, webPreferences: { session: loginSession, contextIsolation: true, nodeIntegration: false, sandbox: true } });
    win.on('page-title-updated', ev => ev.preventDefault());
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    let done = false, timer;
    return new Promise(resolve => {
      const finish = async result => {
        if (done) return; done = true; clearInterval(timer);
        if (!win.isDestroyed()) win.close();
        try { await loginSession.clearStorageData(); } catch {}
        resolve(result);
      };
      win.on('closed', () => void finish(''));
      timer = setInterval(async () => {
        try {
          const url = win.webContents.getURL();
          if (!/^https:\/\/music\.youtube\.com\//.test(url)) return;
          const cookies = await loginSession.cookies.get({ domain: '.youtube.com' });
          if (!cookies.some(c => c.name === 'SAPISID' && c.value)) return;
          await finish(cookies.map(c => `${c.name}=${c.value}`).join('; '));
        } catch {}
      }, 1500);
      win.loadURL('https://accounts.google.com/ServiceLogin?service=youtube&continue=' + encodeURIComponent('https://music.youtube.com/')).catch(() => void finish(''));
    });
  }

  /** 歌词：先到网易云公开接口找有时间轴的 LRC（含翻译），找不到再用 YouTube Music 自带的纯文字歌词。 */
  ipcMain.handle('ytmusic:lyrics', async (e, id, title = '', artist = '') => {
    auth(e);
    const empty = { offset: 0, tracks: { original: [], translation: [], romaji: [] } };
    if (!validVideoId(id)) return empty;
    const parse = require('../../../dist/shared/collection.js').parseLyrics;
    const { fetchNeteasePublicLyrics } = require('./cross-platform-lyrics.cjs');
    const song = cleanTitle(title);
    for (const name of artistCandidates(artist)) {
      try {
        const tracks = await fetchNeteasePublicLyrics({ fetchFn: (u, o) => net.fetch(u, o), parseLyrics: parse, title: song, artist: name });
        if (tracks.original.length) { log(`${id} 歌词：网易云（${song} / ${name}）`); return { offset: 0, tracks }; }
      } catch {}
    }
    try {
      const shelf = await (await yt()).music.getLyrics(id);
      const text = String(shelf?.description?.text ?? shelf?.description ?? '').trim();
      if (text) { log(`${id} 歌词：YouTube Music 纯文字`); return { offset: 0, tracks: { original: parse(text), translation: [], romaji: [] } }; }
    } catch {}
    log(`${id} 找不到歌词（${song} / ${artist}）`);
    return empty;
  });

  ipcMain.handle('ytmusic:playback-error', (e, id) => { auth(e); return errors.get(String(id)) || 'YouTube Music 播放失败，请检查网络或登录状态。'; });

  /** 有已保存的 Cookie 即视为已登录；网络或解析偶发失败时不把使用者踢回未登录状态。 */
  async function status() {
    if (!cookie) return { loggedIn: false };
    try {
      return await call(async c => {
        let name = '';
        try { const info = await c.account.getInfo(); name = text(info?.contents?.contents?.[0]?.account_name) || ''; } catch {}
        return { loggedIn: true, verified: Boolean(c.session.logged_in), ...(name ? { name } : {}) };
      });
    } catch (error) {
      return { loggedIn: true, statusError: error.message };
    }
  }

  ipcMain.handle('ytmusic:status', async e => { auth(e); return status(); });
  ipcMain.handle('ytmusic:login', async e => {
    auth(e);
    const value = await openLogin();
    if (!value) return { loggedIn: false };
    cookie = value; client = null; save();
    return status();
  });
  /** 使用者從自己瀏覽器複製的 Cookie 標頭登入（Google 會擋內嵌瀏覽器登入）。 */
  ipcMain.handle('ytmusic:login-cookie', async (e, raw) => {
    auth(e);
    const value = normalizeCookie(raw);
    if (!value) throw Error('Cookie 格式不正確：需包含 SAPISID 或 __Secure-3PAPISID，請確認是在已登入的 music.youtube.com 複製的。');
    const previous = cookie;
    cookie = value; client = null;
    const result = await status().catch(error => { cookie = previous; client = null; throw error; });
    if (result.statusError || result.verified === false) { cookie = previous; client = null; throw Error(result.statusError || 'YouTube 不接受這組 Cookie，可能已過期，請重新複製。'); }
    save();
    return result;
  });
  ipcMain.handle('ytmusic:logout', e => { auth(e); cookie = ''; client = null; urlCache.clear(); try { fs.rmSync(file, { force: true }); } catch {} });
  ipcMain.handle('ytmusic:playlists', async e => {
    auth(e);
    if (!cookie) throw Error('YouTube Music 尚未登录');
    return call(async c => {
      // youtubei.js 的 Library 解析器会随 YouTube 改版失效，这里直接请求原始资料并自行抽取歌单
      const res = await c.actions.execute('/browse', { browseId: 'FEmusic_liked_playlists', client: 'YTMUSIC' });
      const out = [{ id: 'LM', name: '喜欢的音乐', count: 0 }];
      for (const p of extractPlaylists(res?.data ?? res)) if (!out.some(o => o.id === p.id)) out.push(p);
      return out;
    });
  });
  ipcMain.handle('ytmusic:tracks', async (e, id) => {
    auth(e);
    if (!validPlaylistId(id)) throw Error('无效的歌单编号');
    return call(async c => {
      let pl = await c.music.getPlaylist(id);
      const tracks = [];
      for (let page = 0; page < 10; page++) {
        for (const it of pl.items ?? []) { const t = mapItem(it); if (t) tracks.push(t); }
        if (!pl.has_continuation) break;
        pl = await pl.getContinuation();
      }
      return tracks;
    });
  });
  ipcMain.handle('ytmusic:search', async (e, query) => {
    auth(e);
    if (typeof query !== 'string' || !query.trim() || query.length > 200) return [];
    return call(async c => {
      const flatten = res => (res.contents ?? []).flatMap(shelf => shelf?.contents ?? []);
      let rows = flatten(await c.music.search(query.trim(), { type: 'song' })).map(mapItem).filter(Boolean);
      // 部分地区或未登录时“歌曲”筛选会返回空结果，退回综合搜索中的歌曲与视频条目
      if (!rows.length) rows = flatten(await c.music.search(query.trim())).filter(i => i?.item_type === 'song' || i?.item_type === 'video').map(mapItem).filter(Boolean);
      return rows.slice(0, 30);
    });
  });

  const errors = new Map();
  let ytDlpAvailable; // undefined = 尚未检测
  /** 播放中途被 YouTube 拒绝过的取得方式，本次执行期间不再使用。 */
  const strikes = new Map(); // 方式 → { n, until }
  const badSources = { has: name => { const v = strikes.get(name); return !!v && v.n >= 2 && v.until > Date.now(); },
    add: name => { const v = strikes.get(name); const n = v && v.until > Date.now() ? v.n + 1 : 1; strikes.set(name, { n, until: Date.now() + 10 * 60 * 1000 }); } };
  /** 全部方式都失败时，60 秒内直接回报同一错误，避免播放器重试造成洗版。 */
  const failedUntil = new Map();
  const tmpCookieFile = path.join(root, 'ytmusic-cookies.txt');

  /** 以 1 字节 Range 请求确认 googlevideo 真的肯给音频（YouTube 常对部分客户端类型回 403）。 */
  async function probe(url) {
    if (!/^https:\/\/[^/]*\.googlevideo\.com\//.test(url)) return false;
    try {
      // YouTube 对缺少验证权杖的请求只放行开头几 KB，所以同时测试较后面的位置
      for (const range of ['bytes=0-1', 'bytes=262144-262145', 'bytes=1048576-1048577']) {
        const res = await net.fetch(url, { headers: { Range: range } });
        res.body?.cancel().catch(() => {});
        if (res.status === 416) return true; // 文件比测试位置短
        if (res.status !== 200 && res.status !== 206) return false;
      }
      return true;
    } catch { return false; }
  }

  /** 把 Cookie 标头写成 yt-dlp 可读的 Netscape 格式（仅在调用 yt-dlp 期间存在）。 */
  function writeCookieFile() {
    const exp = Math.floor(Date.now() / 1000) + 86400 * 30;
    const lines = ['# Netscape HTTP Cookie File'];
    for (const part of cookie.split(';')) {
      const i = part.indexOf('='); if (i < 1) continue;
      const name = part.slice(0, i).trim(), value = part.slice(i + 1).trim();
      lines.push(['.youtube.com', 'TRUE', '/', 'TRUE', exp, name, value].join('\t'));
    }
    fs.writeFileSync(tmpCookieFile, lines.join('\n') + '\n', { mode: 0o600 });
  }

  /** 备援：使用者电脑上若装了 yt-dlp（会持续跟进 YouTube 的防护），用它取得音频直链。 */
  function ytDlpUrl(id) {
    const exe = process.env.YORUSHIKA_YTDLP || 'yt-dlp';
    const args = ['-f', '140/bestaudio[ext=m4a]/bestaudio/best', '-g', '--no-playlist', '--no-warnings', '--js-runtimes', 'node', `https://music.youtube.com/watch?v=${id}`];
    if (cookie) { writeCookieFile(); args.unshift('--cookies', tmpCookieFile); }
    return new Promise((resolve, reject) => {
      execFile(exe, args, { timeout: 60000, windowsHide: true, maxBuffer: 1 << 20 }, (error, stdout, stderr) => {
        if (cookie) fs.rm(tmpCookieFile, { force: true }, () => {});
        if (error) {
          if (error.code === 'ENOENT') return reject(Error('未安装 yt-dlp'));
          return reject(Error('yt-dlp：' + String(stderr || error.message).trim().split(/\r?\n/).pop().slice(0, 200)));
        }
        const url = String(stdout).trim().split(/\r?\n/)[0];
        resolve(url);
      });
    });
  }

  async function resolveUrl(id, force) {
    const hit = urlCache.get(id);
    if (!force && hit && hit.expires > Date.now() && !badSources.has(hit.source)) return hit.url;
    const failed = failedUntil.get(id);
    if (failed && failed.until > Date.now()) throw Error(failed.msg);
    const c = await yt();
    const tried = [];
    // 所有方式固定使用同一个音频格式（itag 140：AAC 128k），中途换方式时字节位置仍对得上同一个档案
    const pick = info => { try { return info.chooseFormat({ itag: 140 }); } catch { return info.chooseFormat({ type: 'audio', quality: 'best', format: 'mp4' }); } };
    let url = '';
    let source = '';
    // yt-dlp 能处理 YouTube 的验证，是唯一能完整读取的方式，装了就优先使用
    if (ytDlpAvailable !== false && !badSources.has('yt-dlp')) {
      try {
        const candidate = await ytDlpUrl(id);
        ytDlpAvailable = true;
        if (await probe(candidate)) { url = candidate; source = 'yt-dlp'; log(`${id} yt-dlp 成功`); } else tried.push('yt-dlp: 403');
      } catch (error) { if (error.message === '未安装 yt-dlp') ytDlpAvailable = false; tried.push(error.message); log(`${id} ${error.message}`); }
    }
    const attempts = [
      ['YTMUSIC', async () => pick(await c.music.getInfo(id))],
      ...['IOS', 'TV', 'ANDROID_VR', 'WEB_EMBEDDED', 'MWEB'].map(client => [client, async () => pick(await c.getBasicInfo(id, { client }))]),
    ];
    const limit = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Error('逾时')), ms))]);
    for (const [name, get] of attempts) {
      if (url) break;
      if (badSources.has(name)) continue;
      const started = Date.now();
      try {
        const candidate = await limit((async () => (await get()).decipher(c.session.player))(), 20000);
        if (await limit(probe(candidate), 15000)) { url = candidate; source = name; log(`${id} ${name} 成功 (${Date.now() - started}ms)`); break; }
        tried.push(`${name}: 403`);
      } catch (error) { tried.push(`${name}: ${String(error?.message || error).slice(0, 60)}`); }
      log(`${id} ${tried[tried.length - 1]} (${Date.now() - started}ms)`);
    }
    if (!url) log(`${id} 全部失败：${tried.join('；')}`);
    if (!url) {
      const msg = 'YouTube 拒绝提供音频。' + (tried.some(t => t === '未安装 yt-dlp') ? '可以安装 yt-dlp 作为备援（PowerShell 执行 winget install yt-dlp）后重试。' : '') + '（' + tried.join('；') + '）';
      failedUntil.set(id, { msg, until: Date.now() + 60000 });
      throw Error(msg);
    }
    failedUntil.delete(id);
    urlCache.set(id, { url, source, expires: Date.now() + URL_TTL_MS });
    if (urlCache.size > 100) urlCache.delete(urlCache.keys().next().value);
    return url;
  }

  /** 供 local-media://ytmusic/<videoId> 使用：转发 Range 请求到 googlevideo。 */
  async function stream(id, request) {
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'Accept-Ranges,Content-Range,Content-Length' };
    const fail = (status, msg) => { errors.set(id, `YouTube Music：${msg}`); return new Response(msg, { status, headers: cors }); };
    if (!validVideoId(id)) return fail(400, '无效的歌曲编号');
    const headers = {};
    const range = request.headers.get('range');
    // 每次最多向 googlevideo 要 10 MB（与 yt-dlp 相同），开放式范围较容易被限速或拒绝
    const CHUNK = 10 * 1024 * 1024;
    const m = /^bytes=(\d+)-(\d*)$/.exec(range || 'bytes=0-');
    const start = m ? Number(m[1]) : 0;
    const end = m && m[2] ? Math.min(Number(m[2]), start + CHUNK - 1) : start + CHUNK - 1;
    headers.Range = `bytes=${start}-${end}`;
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        let url;
        try { url = await resolveUrl(id, attempt > 0); }
        catch (error) { return fail(403, error.message); }
        const res = await net.fetch(url, { method: request.method, headers, signal: request.signal });
        log(`${id} 串流 ${headers.Range} → ${res.status} ${res.headers.get('content-type') || ''}`);
        if ((res.status === 403 || res.status === 410) && attempt === 0) {
          res.body?.cancel().catch(() => {});
          const bad = urlCache.get(id)?.source;
          if (bad) { badSources.add(bad); log(`${id} ${bad} 播放中途被拒，重新取得音訊（連續兩次才停用此方式）`); }
          urlCache.delete(id);
          continue;
        }
        if (res.status >= 400) { res.body?.cancel().catch(() => {}); const bad = urlCache.get(id)?.source; if (res.status === 403 && bad) { badSources.add(bad); urlCache.delete(id); } return fail(res.status, `音频服务器回应 ${res.status}（${bad || '未知方式'}）`); }
        errors.delete(id);
        const out = new Headers(cors);
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) { const v = res.headers.get(h); if (v) out.set(h, v); }
        if (!out.has('accept-ranges')) out.set('accept-ranges', 'bytes');
        if (!range && res.status === 206) {
          // 客户端未要求范围：若这一段已是整个文件就回 200，否则照样回 206 让播放器续读
          const total = /\/(\d+)$/.exec(res.headers.get('content-range') || '')?.[1];
          if (total && Number(total) <= CHUNK) { out.delete('content-range'); return new Response(res.body, { status: 200, headers: out }); }
        }
        return new Response(res.body, { status: res.status, headers: out });
      }
      return fail(403, '音频链接已失效，重试后仍被拒绝');
    } catch (error) {
      if (request.signal?.aborted) return new Response(null, { status: 499, headers: cors });
      log(`${id} 串流错误：${error?.message || error}`);
      return fail(502, `读取音频失败：${String(error?.message || error).slice(0, 160)}`);
    }
  }

  return { stream };
}

/** YouTube 上的英文/罗马字艺人名对应网易云常用名称。 */
const ARTIST_ALIASES = { yorushika: 'ヨルシカ', 'n-buna': 'n-buna', suis: 'suis' };
/** 清理 YouTube 曲名：去掉「 - 英文译名」、括号注记，方便到网易云比对。 */
function cleanTitle(title) {
  let t = String(title || '').replace(/[（(【\[][^）)】\]]*[）)】\]]/g, ' ').trim();
  const parts = t.split(/\s+-\s+/);
  if (parts.length > 1 && /[\u3040-\u30ff\u3400-\u9fff]/.test(parts[0])) t = parts[0];
  return t.replace(/\s+/g, ' ').trim();
}
function artistCandidates(artist) {
  const first = String(artist || '').split(/\s*[\/／、&,，×]\s*/u)[0].trim();
  const alias = ARTIST_ALIASES[first.toLowerCase()];
  return [...new Set([alias, first].filter(Boolean))];
}

module.exports = { cleanTitle, artistCandidates, registerYtMusic, mapItem, normalizeCookie, extractPlaylists };
