'use strict';
// 回归：防抖的 flush() 不带参数时要用最后一次调用的参数（之前会丢掉，离开页面时未保存的文字丢失）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadUI() {
  const root = { PatrolUtil: {}, setTimeout, clearTimeout };
  root.self = root;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../js/ui/ui.js'), 'utf8'), root, { filename: 'ui.js' });
  return root.PatrolUI;
}

test('debounce：flush() 立刻执行最后一次调用，且只执行一次', () => {
  const UI = loadUI();
  const calls = [];
  const d = UI.debounce((f) => calls.push(f()), 400);
  d(() => 'first');
  d(() => 'last');
  d.flush();
  assert.deepStrictEqual(calls, ['last']);
  d.flush();
  assert.deepStrictEqual(calls, ['last'], '没有待执行的调用时 flush 什么都不做');
});

test('debounce：没有 flush 时按时执行最后一次调用', async () => {
  const UI = loadUI();
  const calls = [];
  const d = UI.debounce((v) => calls.push(v), 10);
  d(1);
  d(2);
  await new Promise((r) => setTimeout(r, 40));
  assert.deepStrictEqual(calls, [2]);
});
