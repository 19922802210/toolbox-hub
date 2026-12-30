'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/core/kb-diff.js');
const H = require('../js/core/kb-history.js');

test('diffLines：随机文本的差异可以还原新旧两版', () => {
  let seed = 5;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let i = 0; i < 500; i++) {
    const mk = () => Array.from({ length: Math.floor(rnd() * 15) }, () => '行' + Math.floor(rnd() * 5)).join('\n');
    const a = mk();
    const b = mk();
    const ops = D.diffLines(a, b);
    assert.equal(D.applyOps(ops), b);
    assert.equal(
      ops
        .filter((o) => o.t !== 'add')
        .map((o) => o.v)
        .join('\n'),
      a
    );
  }
});

test('diffLines：最少改动、统计、空文本、CRLF', () => {
  const ops = D.diffLines('a\nb\nc', 'a\nB\nc\nd');
  assert.deepEqual(ops, [
    { t: 'eq', v: 'a' },
    { t: 'del', v: 'b' },
    { t: 'add', v: 'B' },
    { t: 'eq', v: 'c' },
    { t: 'add', v: 'd' }
  ]);
  assert.deepEqual(D.stats(ops), { added: 2, removed: 1 });
  assert.deepEqual(D.diffLines('', 'x'), [{ t: 'add', v: 'x' }]);
  assert.deepEqual(D.diffLines('x', ''), [{ t: 'del', v: 'x' }]);
  assert.deepEqual(D.diffLines('', ''), []);
  assert.deepEqual(D.stats(D.diffLines('a\r\nb', 'a\nb')), { added: 0, removed: 0 });
});

test('hunks：只保留改动附近的上下文，行号正确', () => {
  const a = Array.from({ length: 20 }, (_, i) => 'L' + i).join('\n');
  const b = a.replace('L10', 'X');
  const h = D.hunks(D.diffLines(a, b), 2);
  assert.deepEqual(h[0], { t: 'skip', count: 8 });
  assert.deepEqual(h[1], { t: 'eq', v: 'L8', a: 9, b: 9 });
  assert.deepEqual(h[3], { t: 'del', v: 'L10', a: 11 });
  assert.deepEqual(h[4], { t: 'add', v: 'X', b: 11 });
  assert.deepEqual(h[h.length - 1], { t: 'skip', count: 7 });
});

test('大文本：改动少时很快；完全不同时也能在上限内给出结果', () => {
  const big = Array.from({ length: 20000 }, (_, i) => 'line ' + i).join('\n');
  const t0 = Date.now();
  assert.deepEqual(D.stats(D.diffLines(big, big.replace('line 9999', 'changed'))), { added: 1, removed: 1 });
  assert.ok(Date.now() - t0 < 2000);
  const x = Array.from({ length: 3000 }, (_, i) => 'x' + i).join('\n');
  const y = Array.from({ length: 3000 }, (_, i) => 'y' + i).join('\n');
  assert.deepEqual(D.stats(D.diffLines(x, y)), { added: 3000, removed: 3000 });
});

test('快照策略：间隔、去重、首次编辑、空内容', () => {
  const now = 10 * 60 * 1000;
  assert.equal(H.shouldSnapshot({ lastSnapshot: null, prevBody: '旧', newBody: '新', now }), true);
  assert.equal(H.shouldSnapshot({ lastSnapshot: null, prevBody: '', newBody: '新', now }), false);
  assert.equal(H.shouldSnapshot({ lastSnapshot: null, prevBody: '同', newBody: '同', now }), false);
  assert.equal(
    H.shouldSnapshot({ lastSnapshot: { time: now - 1000, body: 'x' }, prevBody: '旧', newBody: '新', now }),
    false
  );
  assert.equal(
    H.shouldSnapshot({ lastSnapshot: { time: now - H.MIN_INTERVAL, body: 'x' }, prevBody: '旧', newBody: '新', now }),
    true
  );
  assert.equal(H.shouldSnapshot({ lastSnapshot: { time: 0, body: '旧' }, prevBody: '旧', newBody: '新', now }), false);
  assert.equal(
    H.shouldSnapshot({ lastSnapshot: { time: now - 10, body: 'x' }, prevBody: '旧', newBody: '新', now, interval: 5 }),
    true
  );
});

test('快照记录与裁剪：每篇最多 20 个，删最旧的', () => {
  const s = H.makeSnapshot({ id: 'n1', title: 't', body: 'abc' }, 'rename', 123);
  assert.equal(s.noteId, 'n1');
  assert.equal(s.reason, 'rename');
  assert.equal(s.size, 3);
  assert.equal(H.makeSnapshot({ id: 'n1', title: 't', body: '' }, 'bogus').reason, 'edit');
  const list = Array.from({ length: 25 }, (_, i) => ({ id: 'h' + i, time: i }));
  const { keep, remove } = H.prune(list);
  assert.equal(keep.length, 20);
  assert.equal(keep[0].id, 'h24');
  assert.deepEqual(
    remove.map((r) => r.id),
    ['h4', 'h3', 'h2', 'h1', 'h0']
  );
  assert.equal(H.prune(list.slice(0, 3)).remove.length, 0);
});
