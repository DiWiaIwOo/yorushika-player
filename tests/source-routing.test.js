// 多音源优先级排序与用户自定义顺位（source-routing）单元测试
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(new URL('../src/desktop/online/source-routing.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const exportsObj = {};
vm.runInNewContext(js, { exports: exportsObj });
const { rankSources, normalizeSourceOrder, moveSourceOrder } = exportsObj;

test('会员优先、不可用平台过滤、未知会员不视作会员', () => {
  const states = [
    { id: 'netease', connected: true, member: 'unknown', available: true },
    { id: 'qq', connected: true, member: 'yes', available: true },
    { id: 'kugou', connected: true, member: 'yes', available: false },
  ];
  assert.equal(Array.from(rankSources(states), x => x.id).join(','), 'qq,netease');
});

test('已连接非会员与未知会员均优先于未连接，同档位遵循偏好顺序', () => {
  const states = [
    { id: 'kugou', connected: false, member: 'unknown', available: true },
    { id: 'netease', connected: true, member: 'unknown', available: true },
    { id: 'qq', connected: true, member: 'no', available: true },
  ];
  assert.equal(Array.from(rankSources(states), x => x.id).join(','), 'qq,netease,kugou');
  assert.equal(
    Array.from(
      rankSources(
        [
          { id: 'netease', connected: true, member: 'yes', available: true },
          { id: 'qq', connected: true, member: 'yes', available: true },
        ],
        ['qq', 'netease', 'kugou']
      ),
      x => x.id
    ).join(','),
    'qq,netease'
  );
  assert.deepEqual(Array.from(rankSources([{ id: 'netease', connected: true, member: 'yes', available: false }])), []);
});

test('用户手动切换优先级顺序、规范化与严格遵循顺位', () => {
  assert.deepEqual(Array.from(normalizeSourceOrder(['kugou', 'bad', 'kugou'])), ['kugou', 'netease', 'qq', 'ytmusic']);
  assert.deepEqual(Array.from(moveSourceOrder(['netease', 'qq', 'kugou'], 'qq', -1)), ['qq', 'netease', 'kugou', 'ytmusic']);
  assert.deepEqual(Array.from(moveSourceOrder(['netease', 'qq', 'kugou'], 'netease', -1)), ['netease', 'qq', 'kugou', 'ytmusic']);
  assert.deepEqual(Array.from(moveSourceOrder(['netease', 'qq', 'kugou'], 'kugou', 1)), ['netease', 'qq', 'ytmusic', 'kugou']);

  const states = [
    { id: 'netease', connected: true, member: 'yes', available: true },
    { id: 'qq', connected: true, member: 'no', available: true },
  ];
  // respectUserOrder=true 时尊重用户手动排在第一位的可用音源
  assert.equal(
    Array.from(rankSources(states, ['qq', 'netease', 'kugou'], true), x => x.id).join(','),
    'qq,netease'
  );
});
