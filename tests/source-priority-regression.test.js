import test from 'node:test';import assert from 'node:assert/strict';
import {loadSourceOrder} from '../dist/browser/desktop/online/source-routing.js';
import {canTryPlatform} from '../dist/browser/desktop/online/routing-status.js';
import {recoverSource,prepareSelectedSource} from '../dist/browser/desktop/online/source-recovery.js';
import {GalleryPlayback,galleryTrack} from '../dist/browser/desktop/gallery/gallery-playback.js';
import {officialGallery} from '../dist/browser/desktop/gallery/official-gallery.js';
import {resolveBookmarkMedia} from '../dist/browser/desktop/lyrics/bookmark-playback.js';
import {searchOnlineByPriority} from '../dist/browser/desktop/shell/unified-search.js';
import {Player} from '../dist/browser/desktop/playback/player.js';
import {readFileSync} from 'node:fs';
const order=['qq','netease','kugou'];
const title='雲を抜け風下へ私だけ';
test('真实app起播使用本机会话IPC而非网络status；专辑提示不再被丢弃',()=>{
 const app=readFileSync(new URL('../src/desktop/app.ts',import.meta.url),'utf8');
 const catalog=app.slice(app.indexOf('async function playCatalogOnline'),app.indexOf('async function playCatalogMv'));
 assert.match(catalog,/routing:\{title,artist,album:albumHint\}/);assert.doesNotMatch(catalog,/void albumHint/);
 const start=app.slice(app.indexOf('const recoverySources:'),app.indexOf('const galleryPlayback='));
 assert.match(start,/netease.hasSession/);assert.match(start,/platformAccounts.hasSession/);assert.doesNotMatch(start,/\.status\(/);
});

