'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Path = require('../js/core/path.js');

const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= (eps || 1e-6), (msg || '') + ' ' + a + ' vs ' + b);

test('解析：命令、隐式重复、紧凑数字写法、圆弧标志', () => {
  const segs = Path.parse('M10-20l5.5.5.5.5 1e1,2E-1zm0 0h1v1 a1 1 0 0010 0');
  assert.deepEqual(
    segs.map((s) => s.cmd),
    ['M', 'l', 'l', 'l', 'z', 'm', 'h', 'v', 'a']
  );
  assert.deepEqual(segs[0].args, [10, -20]);
  assert.deepEqual(segs[1].args, [5.5, 0.5]);
  assert.deepEqual(segs[2].args, [0.5, 0.5]);
  assert.deepEqual(segs[3].args, [10, 0.2]);
  assert.deepEqual(segs[8].args, [1, 1, 0, 0, 0, 10, 0]); // 「0010」= 两个标志 0、0，再接 x=10
});

test('解析错误会抛出并带位置', () => {
  for (const bad of ['L 1 2', 'M 1', 'M1 2 Q 1', 'M0 0 A1 1 0 2 0 1 1', 'M0 0z 1 2', 'M0 0 X 1', 'M 1 2 L e']) {
    assert.throws(() => Path.parse(bad), /路径数据错误/, bad);
  }
  assert.equal(Path.isValid(''), false);
  assert.equal(Path.isValid('M0 0L1 1'), true);
});

test('规范化：相对 → 绝对，H/V → L，S/T 反射控制点，Q → C', () => {
  const c = Path.normalize(Path.parse('M1 1h2v3H0V1zm5 5c1 1 2 1 3 0s2-1 3 0q1 1 2 0t2 0'));
  assert.deepEqual(
    c.map((s) => s.c),
    ['M', 'L', 'L', 'L', 'L', 'Z', 'M', 'C', 'C', 'C', 'C']
  );
  assert.deepEqual(c[1].p, [3, 1]);
  assert.deepEqual(c[2].p, [3, 4]);
  assert.deepEqual(c[6].p, [6, 6]); // z 后的 m 相对于子路径起点 (1,1)
  // s 的第一个控制点 = 上一个第二控制点 (8,7) 关于终点 (9,6) 的反射 (10,5)
  assert.deepEqual(c[8].p.slice(0, 2), [10, 5]);
  // q (1,1)→(2,0) 相对起点 (12,6)：控制点 (13,7)，终点 (14,6)
  close(c[9].p[0], 12 + (2 / 3) * 1);
  close(c[9].p[1], 6 + (2 / 3) * 1);
  assert.deepEqual(c[9].p.slice(4), [14, 6]);
  // t 反射 Q 控制点：(15,5)
  close(c[10].p[0], 14 + (2 / 3) * 1);
  close(c[10].p[1], 6 - (2 / 3) * 1);
});

test('圆弧转三次贝塞尔：中点落在圆上，误差 < 0.1%', () => {
  const r = 10;
  const c = Path.toCommands('M0 10A10 10 0 1 1 20 10A10 10 0 1 1 0 10Z');
  const curves = c.filter((s) => s.c === 'C');
  assert.ok(curves.length >= 4);
  let prev = [0, 10];
  for (const s of curves) {
    const [x1, y1, x2, y2, x, y] = s.p;
    const t = 0.5;
    const u = 1 - t;
    const px = u * u * u * prev[0] + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x;
    const py = u * u * u * prev[1] + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y;
    close(Math.hypot(px - 10, py - 10), r, r * 0.001, 'radius');
    prev = [x, y];
  }
  const b = Path.bbox(c);
  close(b.x, 0, 1e-3);
  close(b.y, 0, 1e-3);
  close(b.w, 20, 1e-3);
  close(b.h, 20, 1e-3);
});

test('圆弧：半径过小时按规范放大；半径为 0 时退化为直线', () => {
  const c = Path.toCommands('M0 0A1 1 0 0 1 10 0');
  const b = Path.bbox(c);
  close(b.w, 10, 1e-6);
  close(b.h, 5, 1e-3); // 放大成半径 5 的半圆
  const l = Path.toCommands('M0 0A0 5 0 0 1 10 0');
  assert.deepEqual(
    l.map((s) => s.c),
    ['M', 'L']
  );
});

test('包围盒：三次曲线的极值', () => {
  // 对称拱形：最高点 y = 0.75 * -40 = -30
  const b = Path.bbox(Path.toCommands('M0 0C0 -40 100 -40 100 0'));
  close(b.y, -30, 1e-9);
  close(b.h, 30, 1e-9);
  close(b.w, 100, 1e-9);
});

test('仿射变换与 fitMatrix', () => {
  const c = Path.toCommands('M0 0L10 0L10 10Z');
  const m = Path.fitMatrix({ x: 0, y: 0, w: 10, h: 10 }, { x: 100, y: 50, w: 20, h: 40 });
  const t = Path.transform(c, m);
  assert.deepEqual(t[1].p, [120, 50]);
  assert.deepEqual(t[2].p, [120, 90]);
  const b = Path.bbox(t);
  assert.deepEqual([b.x, b.y, b.w, b.h], [100, 50, 20, 40]);
});

test('序列化后再解析，几何不变', () => {
  const d = 'M12 3l7.5 3v5.5c0 4.6-3.1 8.4-7.5 9.5c-4.4-1.1-7.5-4.9-7.5-9.5V6L12 3z';
  const a = Path.toCommands(d);
  const s = Path.serialize(a, 4);
  const b = Path.toCommands(s);
  assert.equal(a.length, b.length);
  a.forEach((seg, i) => seg.p.forEach((v, j) => close(v, b[i].p[j], 1e-4)));
  assert.match(s, /^M12 3 L19\.5 6/);
  assert.match(s, /Z$/);
});
