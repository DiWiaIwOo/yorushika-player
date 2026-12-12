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


test('音源顺序只剩 YouTube Music（网易云 / QQ / 酷狗已移除）', () => {
  assert.deepEqual(Array.from(normalizeSourceOrder(['netease', 'qq', 'kugou', 'bad'])), ['ytmusic']);
  assert.deepEqual(Array.from(normalizeSourceOrder(['ytmusic', 'ytmusic'])), ['ytmusic']);
});
