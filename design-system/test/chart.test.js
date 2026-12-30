'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const chart = require('../miniprogram/utils/dl-chart');

test('points：最大值在顶部留白处，最小值在底部留白处', () => {
  const pts = chart.points([0, 10], 100, 40, 4);
  assert.deepEqual(pts, [
    { x: 0, y: 36 },
    { x: 100, y: 4 }
  ]);
});

test('points：数值相同画在中线；少于两个点、非数字被过滤', () => {
  assert.deepEqual(
    chart.points([5, 5, 5], 10, 20, 2).map((p) => p.y),
    [10, 10, 10]
  );
  assert.deepEqual(chart.points([7], 10, 20, 2), []);
  assert.equal(chart.points([1, 'x', 3], 10, 20, 0).length, 2);
});

test('smoothPath：每段一个三次贝塞尔，控制点在水平中点', () => {
  const d = chart.smoothPath([
    { x: 0, y: 10 },
    { x: 10, y: 0 }
  ]);
  assert.equal(d, 'M0,10 C5,10 5,0 10,0');
  assert.equal(chart.smoothPath([]), '');
});

test('base64 与 Node 的 Buffer 结果一致（含中文和 emoji）', () => {
  for (const s of ['', 'a', 'ab', 'abc', '<svg/>', '工具箱', '😀 ok']) {
    assert.equal(chart.base64(s), Buffer.from(s, 'utf8').toString('base64'), s);
  }
});

test('颜色只接受色值，其他字符串回落到默认色', () => {
  assert.equal(chart.safeColor('#fff', '#000'), '#fff');
  assert.equal(chart.safeColor('rgba(1, 2, 3, 0.5)', '#000'), 'rgba(1, 2, 3, 0.5)');
  assert.equal(chart.safeColor('red"/><script>', '#000'), '#000');
  assert.doesNotMatch(chart.sparklineSvg([1, 2, 3], { color: '"><x' }), /"><x/);
});

test('sparklineUri 是可解码的 SVG，空数据也是合法的空图', () => {
  const uri = chart.sparklineUri([3, 8, 5, 12], { color: '#FFFFFF' });
  assert.match(uri, /^data:image\/svg\+xml;base64,/);
  const svg = Buffer.from(uri.split(',')[1], 'base64').toString('utf8');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(svg, /stroke="#FFFFFF"/);
  assert.match(chart.sparklineSvg([]), /<svg [^>]*><\/svg>/);
});

test('stretch：横向拉伸铺满、线宽不变，默认不画会被压扁的圆点', () => {
  const svg = chart.sparklineSvg([1, 4, 2, 6], { stretch: true });
  assert.match(svg, /preserveAspectRatio="none"/);
  assert.match(svg, /vector-effect="non-scaling-stroke"/);
  assert.doesNotMatch(svg, /<circle/);
  assert.match(chart.sparklineSvg([1, 4, 2, 6], { stretch: true, dot: true }), /<circle/);
  const fixed = chart.sparklineSvg([1, 4, 2, 6]);
  assert.doesNotMatch(fixed, /preserveAspectRatio|vector-effect/);
  assert.match(fixed, /<circle/);
});

test('尺寸只收正数，其他值回落到默认，不会把字符串拼进 SVG', () => {
  const svg = chart.sparklineSvg([1, 2], { width: '"><x', height: -5, strokeWidth: 'abc' });
  assert.match(svg, /width="120" height="36" viewBox="0 0 120 36"/);
  assert.match(svg, /stroke-width="2"/);
  assert.doesNotMatch(svg, /"><x/);
});

test('网页 DlUI.sparkPath 与小程序 dl-chart.js（stretch）画出同一条线', () => {
  const UI = require('../web/dl-ui.js');
  for (const values of [
    [6120, 6880, 6540, 7310, 7020, 7690, 8642],
    [5, 5, 5],
    [1, 2]
  ]) {
    const svg = chart.sparklineSvg(values, { width: 120, height: 36, stretch: true });
    const line = svg.match(/<path d="([^"]+)" fill="none"/)[1];
    assert.equal(UI.sparkPath(values, 120, 36, 2), line, values.join(','));
  }
  assert.equal(UI.sparkPath([1], 120, 36, 2), '');
  assert.equal(UI.sparkline(null, [1, 2]), null, '没有 DOM 时不抛错');
});
