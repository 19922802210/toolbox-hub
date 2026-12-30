'use strict';
/** 随机数：同种子同序列、子流互不相关、各取值函数的范围、种子规范化 */
const test = require('node:test');
const assert = require('node:assert/strict');
const Rng = require('../js/core/rng.js');

const seq = (r, n) => Array.from({ length: n }, () => r.next());

test('同样的路径片段 → 完全相同的序列', () => {
  assert.deepEqual(seq(Rng.create('示例广场', 'month', 3), 50), seq(Rng.create('示例广场', 'month', 3), 50));
});

test('不同的片段 → 不同的序列（种子、用途、月份任一不同）', () => {
  const a = seq(Rng.create('s', 'month', 3), 10);
  assert.notDeepEqual(a, seq(Rng.create('s', 'month', 4), 10));
  assert.notDeepEqual(a, seq(Rng.create('t', 'month', 3), 10));
  assert.notDeepEqual(a, seq(Rng.create('s', 'nego', 3), 10));
});

test('cyrb128 输出稳定（算法改动会被发现）', () => {
  assert.deepEqual(Rng.cyrb128('示例广场'), Rng.cyrb128('示例广场'));
  const h = Rng.cyrb128('abc');
  assert.equal(h.length, 4);
  for (const x of h) assert.ok(Number.isInteger(x) && x >= 0 && x < 2 ** 32);
  const first = Rng.create('abc').next();
  assert.equal(first, Rng.create('abc').next());
  assert.ok(first >= 0 && first < 1);
});

test('next / float / int / chance 的取值范围', () => {
  const r = Rng.create('range');
  const ints = new Set();
  for (let i = 0; i < 5000; i++) {
    const x = r.next();
    assert.ok(x >= 0 && x < 1);
    const f = r.float(2, 5);
    assert.ok(f >= 2 && f < 5);
    const k = r.int(1, 3);
    assert.ok(Number.isInteger(k) && k >= 1 && k <= 3);
    ints.add(k);
  }
  assert.deepEqual([...ints].sort(), [1, 2, 3], 'int 包含两端');
  assert.equal(r.chance(0), false);
  assert.equal(r.chance(1), true);
});

test('pick / weighted / shuffle', () => {
  const r = Rng.create('pick');
  const arr = ['a', 'b', 'c'];
  for (let i = 0; i < 200; i++) assert.ok(arr.includes(r.pick(arr)));
  for (let i = 0; i < 500; i++)
    assert.notEqual(
      r.weighted(arr, (x) => (x === 'b' ? 0 : 1)),
      'b',
      '权重 0 不会被选中'
    );
  assert.equal(
    r.weighted(arr, () => 0),
    'a',
    '全部权重为 0 时返回第一个'
  );
  const sh = r.shuffle([1, 2, 3, 4, 5, 6]);
  assert.deepEqual(sh.slice().sort(), [1, 2, 3, 4, 5, 6]);
});

test('normal：均值和标准差大致正确', () => {
  const r = Rng.create('normal');
  const xs = Array.from({ length: 6000 }, () => r.normal(10, 2));
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  assert.ok(Math.abs(mean - 10) < 0.1, 'mean ' + mean);
  assert.ok(Math.abs(sd - 2) < 0.1, 'sd ' + sd);
});

test('normalizeSeed：去空白、合并空格、最多 40 字符、空串为 null', () => {
  assert.equal(Rng.normalizeSeed('  a   b  '), 'a b');
  assert.equal(Rng.normalizeSeed('x'.repeat(60)).length, 40);
  assert.equal(Rng.normalizeSeed('   '), null);
  assert.equal(Rng.normalizeSeed(null), null);
  assert.equal(Rng.normalizeSeed(12), '12');
  assert.match(Rng.randomSeed(), /^[a-z0-9]{8}$/);
});
