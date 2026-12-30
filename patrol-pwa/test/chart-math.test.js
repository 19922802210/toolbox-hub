'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/chart-math.js');

const close = (a, b, eps) => Math.abs(a - b) < (eps || 1e-6);

test('niceTicks：步长取 1/2/5 × 10^n，范围扩展到整数倍', () => {
  assert.deepEqual(M.niceTicks(0, 1, 5).ticks, [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.deepEqual(M.niceTicks(0, 37, 5).ticks, [0, 10, 20, 30, 40]);
  assert.deepEqual(M.niceTicks(3, 97, 4).ticks, [0, 50, 100]);
  const t = M.niceTicks(0, 0, 5);
  assert.deepEqual([t.min, t.max], [0, 1], '全是 0 时给出 0~1，避免除以 0');
  assert.deepEqual(M.niceTicks(5, 5, 5).ticks[0], 0, '正的常数从 0 开始');
  assert.deepEqual(M.niceTicks(10, 0, 2).ticks, [0, 5, 10], '反向输入自动交换');
  assert.deepEqual(M.niceTicks(NaN, Infinity).ticks, [0, 0.2, 0.4, 0.6, 0.8, 1]);
  assert.equal(M.niceStep(0, 5), 1);
});

test('linear：正反映射、反向值域、退化定义域', () => {
  const y = M.linear([0, 100], [200, 0]);
  assert.equal(y(0), 200);
  assert.equal(y(100), 0);
  assert.equal(y(25), 150);
  assert.equal(y.invert(150), 25);
  const flat = M.linear([5, 5], [0, 10]);
  assert.equal(flat(5), 5, '定义域退化时落在值域中点');
  assert.equal(flat.invert(3), 5);
});

test('band：柱宽、位置、中心，未知键为 NaN', () => {
  const b = M.band(['a', 'b', 'c', 'd'], [0, 100], { paddingInner: 0.2, paddingOuter: 0.1 });
  // step = 100 / (4 - 0.2 + 0.2) = 25
  assert.ok(close(b.step, 25));
  assert.ok(close(b.bandwidth, 20));
  assert.ok(close(b.x('a'), 2.5));
  assert.ok(close(b.x('d'), 77.5));
  assert.ok(close(b.center('b'), 37.5));
  assert.ok(Number.isNaN(b.x('z')));
  // 最后一根柱子右边留出外边距：x(d) + 宽 + 外边距 = 100
  assert.ok(close(b.x('d') + b.bandwidth + b.step * 0.1, 100));
  assert.equal(M.band([], [0, 100]).bandwidth, 0);
});

test('linePath：空值断开', () => {
  const d = M.linePath([
    { x: 0, y: 10 },
    { x: 10, y: 20 },
    { x: 20, y: null },
    { x: 30, y: 5.555 }
  ]);
  assert.equal(d, 'M0 10L10 20M30 5.56');
  assert.equal(M.linePath([]), '');
});

test('polar：0 弧度在 12 点方向、顺时针', () => {
  const p = M.polar(50, 50, 10, 0);
  assert.ok(close(p.x, 50) && close(p.y, 40));
  const q = M.polar(50, 50, 10, Math.PI / 2);
  assert.ok(close(q.x, 60) && close(q.y, 50));
});

test('pieAngles：比例与角度累加，负数和非数字按 0', () => {
  const a = M.pieAngles([1, 3, -2, NaN]);
  assert.ok(close(a[0].fraction, 0.25));
  assert.ok(close(a[1].end, Math.PI * 2));
  assert.equal(a[2].fraction, 0);
  assert.equal(a[3].value, 0);
  assert.ok(M.pieAngles([0, 0]).every((x) => x.fraction === 0));
});

test('arcPath：环形片段、大弧标记、整圈拆成两段', () => {
  const quarter = M.arcPath(50, 50, 40, 20, 0, Math.PI / 2);
  assert.match(quarter, /^M50 10A40 40 0 0 1 90 50L70 50A20 20 0 0 0 50 30Z$/);
  const big = M.arcPath(50, 50, 40, 0, 0, Math.PI * 1.5);
  assert.match(big, /A40 40 0 1 1/);
  assert.match(big, /L50 50Z$/, '实心饼回到圆心');
  const full = M.arcPath(50, 50, 40, 20, 0, Math.PI * 2);
  assert.equal(full.split('M').length - 1, 2);
  assert.equal(M.arcPath(0, 0, 10, 0, 1, 1), '');
});

test('颜色：mix 插值、heatColor 零值用底色', () => {
  assert.equal(M.mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(M.mix('#ff0000', '#0000ff', 0), '#ff0000');
  assert.equal(M.mix('#ff0000', '#0000ff', 2), '#0000ff');
  assert.equal(M.mix('bad', '#0000ff', 0.5), '#0000ff');
  assert.deepEqual(M.parseHex('#0a0b0c'), [10, 11, 12]);
  assert.equal(M.heatColor(0, 10, '#ffffff', '#000000', '#eeeeee'), '#eeeeee');
  assert.equal(M.heatColor(10, 10, '#ffffff', '#000000'), '#000000');
  const light = M.heatColor(1, 100, '#ffffff', '#000000');
  assert.notEqual(light, '#ffffff', '少量异常也有颜色');
});

test('文字宽度估算与截断（中文按全角）', () => {
  assert.equal(M.textWidth('ab', 10), 12);
  assert.equal(M.textWidth('巡检', 10), 20);
  assert.equal(M.truncate('短', 100, 12), '短');
  const t = M.truncate('地下车库排水泵坑', 50, 12);
  assert.ok(t.endsWith('…'));
  assert.ok(M.textWidth(t, 12) <= 50);
});

test('labelEvery：标签太密时隔几个显示一个', () => {
  assert.equal(M.labelEvery(7, 700, 40), 1);
  assert.equal(M.labelEvery(30, 300, 36), 5);
  assert.equal(M.labelEvery(0, 300, 36), 1);
});
