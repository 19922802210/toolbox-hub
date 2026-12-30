'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const History = require('../js/core/history.js');

test('撤销 / 重做基本流程', () => {
  const h = History.create({ v: 0 });
  assert.equal(History.canUndo(h), false);
  History.push(h, { v: 1 }, { label: 'a' });
  History.push(h, { v: 2 }, { label: 'b' });
  assert.equal(History.undoLabel(h), 'b');
  assert.deepEqual(History.undo(h), { v: 1 });
  assert.deepEqual(History.undo(h), { v: 0 });
  assert.equal(History.undo(h), null);
  assert.equal(History.redoLabel(h), 'a');
  assert.deepEqual(History.redo(h), { v: 1 });
  assert.deepEqual(History.redo(h), { v: 2 });
  assert.equal(History.redo(h), null);
});

test('撤销后再做新操作，重做分支被丢弃', () => {
  const h = History.create({ v: 0 });
  History.push(h, { v: 1 });
  History.push(h, { v: 2 });
  History.undo(h);
  History.push(h, { v: 9 });
  assert.equal(History.canRedo(h), false);
  assert.deepEqual(History.current(h), { v: 9 });
  assert.deepEqual(History.undo(h), { v: 1 });
});

test('至少 100 步可撤销；超过上限时丢弃最早的', () => {
  const h = History.create({ v: 0 });
  for (let i = 1; i <= 250; i++) History.push(h, { v: i });
  assert.equal(History.depth(h), History.DEFAULT_LIMIT - 1);
  assert.ok(History.DEFAULT_LIMIT >= 100);
  let last;
  let n = 0;
  while (History.canUndo(h)) {
    last = History.undo(h);
    n++;
  }
  assert.ok(n >= 100);
  assert.deepEqual(last, { v: 250 - History.DEFAULT_LIMIT + 1 });
  const small = History.create({ v: 0 }, { limit: 3 });
  for (let i = 1; i <= 5; i++) History.push(small, { v: i });
  assert.equal(small.stack.length, 3);
});

test('与当前相同的快照不记录', () => {
  const h = History.create({ v: 0 });
  assert.equal(History.push(h, { v: 0 }), false);
  assert.equal(History.canUndo(h), false);
});

test('同类连续操作合并（方向键、滑块），超时或换 key 不合并', () => {
  const h = History.create({ v: 0 });
  History.push(h, { v: 1 }, { key: 'nudge', now: 1000 });
  History.push(h, { v: 2 }, { key: 'nudge', now: 1300 });
  History.push(h, { v: 3 }, { key: 'nudge', now: 1600 });
  assert.equal(History.depth(h), 1);
  assert.deepEqual(History.current(h), { v: 3 });
  History.push(h, { v: 4 }, { key: 'nudge', now: 5000 });
  assert.equal(History.depth(h), 2);
  History.push(h, { v: 5 }, { key: 'opacity', now: 5100 });
  assert.equal(History.depth(h), 3);
  History.seal(h);
  History.push(h, { v: 6 }, { key: 'opacity', now: 5200 });
  assert.equal(History.depth(h), 4);
  // 撤销之后不再和撤销前的步骤合并
  History.undo(h);
  History.push(h, { v: 7 }, { key: 'opacity', now: 5300 });
  assert.equal(History.depth(h), 4);
  assert.deepEqual(History.undo(h), { v: 5 });
});

test('reset 清空历史', () => {
  const h = History.create({ v: 0 });
  History.push(h, { v: 1 });
  History.reset(h, { v: 'x' });
  assert.equal(History.canUndo(h), false);
  assert.deepEqual(History.current(h), { v: 'x' });
});
