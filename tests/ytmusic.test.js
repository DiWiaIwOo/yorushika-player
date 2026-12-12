import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { mapItem } = require('../src/main/online/ytmusic.cjs');

test('YouTube Music 曲目映射：保留编号、歌名、歌手与 https 封面', () => {
  const row = mapItem({ id: 'dQw4w9WgXcQ', title: 'ただ君に晴れ', artists: [{ name: 'ヨルシカ' }], album: { name: '負け犬にアンコールはいらない' }, thumbnail: { contents: [{ url: 'http://x' }, { url: 'https://i.ytimg.com/a.jpg' }] } });
  assert.deepEqual(row, { id: 'dQw4w9WgXcQ', title: 'ただ君に晴れ', artist: 'ヨルシカ', album: '負け犬にアンコールはいらない', cover: 'https://i.ytimg.com/a.jpg' });
});
test('YouTube Music 曲目映射：拒绝无效编号', () => {
  assert.equal(mapItem({ id: '../etc', title: 'x' }), null);
  assert.equal(mapItem({ id: 'dQw4w9WgXcQ' }), null);
});
const { normalizeCookie } = require('../src/main/online/ytmusic.cjs');
test('YouTube Music Cookie：接受 cookie: 前綴並要求 SAPISID', () => {
  assert.equal(normalizeCookie('cookie: SID=a; SAPISID=b\n'), 'SID=a; SAPISID=b');
  assert.equal(normalizeCookie('SID=a; HSID=c'), '');
  assert.equal(normalizeCookie('SAPISID=中文'), '');
});
const { extractPlaylists } = require('../src/main/online/ytmusic.cjs');
test('YouTube Music 歌單抽取：只取 VL 開頭的歌單並去重', () => {
  const item = (id, title) => ({ musicTwoRowItemRenderer: { title: { runs: [{ text: title }] }, navigationEndpoint: { browseEndpoint: { browseId: id } } } });
  const data = { contents: { a: [item('VLPLabc123', '通勤'), item('VLPLabc123', '通勤'), item('VLLM', '喜歡'), item('UCartist', '歌手')] } };
  assert.deepEqual(extractPlaylists(data), [{ id: 'PLabc123', name: '通勤', count: 0 }]);
});
const { cleanTitle, artistCandidates } = require('../src/main/online/ytmusic.cjs');
test('YouTube Music 曲名清理與歌手別名', () => {
  assert.equal(cleanTitle('雲を抜け風下へ私だけ - Beyond the Clouds, Only Me Downwind'), '雲を抜け風下へ私だけ');
  assert.equal(cleanTitle('ただ君に晴れ (Music Video)'), 'ただ君に晴れ');
  assert.equal(cleanTitle('Replicant'), 'Replicant');
  assert.deepEqual(artistCandidates('Yorushika'), ['ヨルシカ', 'Yorushika']);
  assert.deepEqual(artistCandidates('ヨルシカ / suis'), ['ヨルシカ']);
});
