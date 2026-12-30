'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Geom = require('../js/core/geometry.js');

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= (eps || 1e-6), (msg || '') + ' ' + a + ' vs ' + b);
const nearPt = (p, q, eps, msg) => {
  near(p.x, q.x, eps, (msg || '') + ' x');
  near(p.y, q.y, eps, (msg || '') + ' y');
};

test('旋转后的包围盒', () => {
  const b = { x: 0, y: 0, w: 100, h: 50 };
  assert.deepEqual(Geom.rotatedAABB(b, 0), b);
  const r90 = Geom.rotatedAABB(b, 90);
  near(r90.w, 50);
  near(r90.h, 100);
  near(r90.x, 25);
  near(r90.y, -25);
  const r45 = Geom.rotatedAABB({ x: 0, y: 0, w: 100, h: 100 }, 45);
  near(r45.w, Math.SQRT2 * 100, 1e-9);
});

test('并集、相交、包含、两点矩形', () => {
  const u = Geom.union([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: -5, w: 5, h: 5 }, null]);
  assert.deepEqual(u, { x: 0, y: -5, w: 25, h: 15 });
  assert.equal(Geom.union([]), null);
  assert.ok(Geom.intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }));
  assert.ok(!Geom.intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 11, y: 0, w: 1, h: 1 }));
  assert.ok(Geom.contains({ x: 0, y: 0, w: 10, h: 10 }, { x: 1, y: 1, w: 2, h: 2 }));
  assert.deepEqual(Geom.rectFromPoints({ x: 10, y: 0 }, { x: 0, y: 5 }), { x: 0, y: 0, w: 10, h: 5 });
});

test('缩放手柄：8 个方向、多个旋转角，对边 / 对角的锚点保持不动', () => {
  const box = { x: 100, y: 80, w: 120, h: 60 };
  for (const deg of [0, 30, 90, -135, 200]) {
    for (const h of Geom.HANDLES) {
      const opposite = Geom.oppositeHandle(h);
      const anchorBefore = Geom.handlePoint(box, deg, opposite);
      const start = Geom.handlePoint(box, deg, h);
      const pointer = { x: start.x + 23, y: start.y - 17 };
      const nb = Geom.resizeBox(box, deg, h, pointer, { minSize: 1 });
      const anchorAfter = Geom.handlePoint(nb, deg, opposite);
      nearPt(anchorAfter, anchorBefore, 1e-6, deg + '° ' + h);
    }
  }
});

test('缩放手柄：指针落在手柄上时尺寸不变；拖过头时不翻转、保持最小尺寸', () => {
  const box = { x: 0, y: 0, w: 100, h: 50 };
  const same = Geom.resizeBox(box, 30, 'se', Geom.handlePoint(box, 30, 'se'));
  near(same.w, 100, 1e-9);
  near(same.h, 50, 1e-9);
  const flipped = Geom.resizeBox(box, 0, 'e', { x: -500, y: 25 }, { minSize: 4 });
  near(flipped.w, 4);
  near(flipped.x, 0);
});

test('缩放手柄：Shift 等比（角手柄与边手柄）、Alt 从中心', () => {
  const box = { x: 0, y: 0, w: 100, h: 50 };
  const c = Geom.resizeBox(box, 0, 'se', { x: 300, y: 60 }, { keepRatio: true });
  near(c.w / c.h, 2, 1e-9);
  near(c.w, 300);
  const e = Geom.resizeBox(box, 0, 'e', { x: 200, y: 25 }, { keepRatio: true });
  near(e.w, 200);
  near(e.h, 100);
  near(e.y + e.h / 2, 25, 1e-9, '边手柄等比时另一轴居中');
  const fc = Geom.resizeBox(box, 0, 'e', { x: 150, y: 25 }, { fromCenter: true });
  near(fc.w, 200);
  near(fc.x + fc.w / 2, 50, 1e-9);
});

test('角度工具', () => {
  near(Geom.angleOf({ x: 0, y: 0 }, { x: 0, y: 10 }), 90);
  assert.equal(Geom.normalizeAngle(370), 10);
  assert.equal(Geom.normalizeAngle(-190), 170);
  assert.equal(Geom.normalizeAngle(180), 180);
  assert.equal(Geom.snapAngle(52, 15), 45);
  assert.equal(Geom.snapAngle(-8, 15), -15);
});

test('对齐：左 / 水平居中 / 右 / 上 / 垂直居中 / 下', () => {
  const boxes = [
    { x: 10, y: 10, w: 20, h: 20 },
    { x: 50, y: 40, w: 40, h: 10 }
  ];
  const ref = Geom.union(boxes);
  const apply = (mode) =>
    Geom.align(boxes, mode, ref).map((d, i) => ({
      x: boxes[i].x + d.dx,
      y: boxes[i].y + d.dy,
      w: boxes[i].w,
      h: boxes[i].h
    }));
  assert.deepEqual(
    apply('left').map((b) => b.x),
    [10, 10]
  );
  assert.deepEqual(
    apply('right').map((b) => b.x + b.w),
    [90, 90]
  );
  assert.deepEqual(
    apply('hcenter').map((b) => b.x + b.w / 2),
    [50, 50]
  );
  assert.deepEqual(
    apply('top').map((b) => b.y),
    [10, 10]
  );
  assert.deepEqual(
    apply('bottom').map((b) => b.y + b.h),
    [50, 50]
  );
  assert.deepEqual(
    apply('vcenter').map((b) => b.y + b.h / 2),
    [30, 30]
  );
  assert.throws(() => Geom.align(boxes, 'diagonal', ref));
});

test('等距分布：首尾不动，间距相等，输入顺序无关', () => {
  const boxes = [
    { x: 100, y: 0, w: 10, h: 10 },
    { x: 0, y: 0, w: 20, h: 10 },
    { x: 30, y: 0, w: 30, h: 10 },
    { x: 200, y: 0, w: 40, h: 10 }
  ];
  const d = Geom.distribute(boxes, 'h');
  const moved = boxes.map((b, i) => ({ ...b, x: b.x + d[i].dx })).sort((a, b) => a.x - b.x);
  assert.equal(moved[0].x, 0);
  assert.equal(moved[3].x, 200);
  const gaps = [];
  for (let i = 1; i < moved.length; i++) gaps.push(moved[i].x - (moved[i - 1].x + moved[i - 1].w));
  gaps.forEach((g) => near(g, gaps[0], 1e-9));
  near(gaps[0], (240 - 100) / 3, 1e-9);
  assert.ok(d.every((x) => x.dy === 0));
  assert.deepEqual(Geom.distribute(boxes.slice(0, 2), 'h'), [
    { dx: 0, dy: 0 },
    { dx: 0, dy: 0 }
  ]);
  const v = Geom.distribute(
    [
      { x: 0, y: 0, w: 5, h: 10 },
      { x: 0, y: 12, w: 5, h: 10 },
      { x: 0, y: 100, w: 5, h: 10 }
    ],
    'v'
  );
  near(v[1].dy, 55 - 17);
});

test('移动吸附：吸到最近的目标线并给出参考线；没有目标时按网格吸附', () => {
  const box = { x: 0, y: 0, w: 100, h: 40 };
  const r = Geom.snapMove(box, 197, 3, { xs: [300, 500], ys: [] }, 6, 0);
  near(r.dx, 200, 1e-9, '右边缘吸到 300');
  assert.equal(r.dy, 3);
  assert.deepEqual(r.guides, [{ axis: 'x', pos: 300 }]);
  const c = Geom.snapMove(box, 246, 0, { xs: [300], ys: [] }, 6, 0);
  near(c.dx, 250, 1e-9, '中线吸到 300');
  const g = Geom.snapMove(box, 13, 21, { xs: [], ys: [] }, 6, 8);
  assert.equal(g.dx, 16);
  assert.equal(g.dy, 24);
  assert.deepEqual(g.guides, []);
  assert.equal(Geom.snapValue(10, [3, 12, 9], 2), 9);
  assert.equal(Geom.snapValue(10, [20], 2), null);
});
