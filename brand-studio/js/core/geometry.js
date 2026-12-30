/* 品牌设计生成器 · 几何（纯逻辑）
 * 约定：元素用「未旋转的包围框 {x,y,w,h} + 绕框中心的旋转角（度，顺时针）」描述，坐标单位为画布像素，原点在左上角。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else (root.BrandStudio = root.BrandStudio || {}).Geom = factory(root.BrandStudio.Util);
})(typeof self !== 'undefined' ? self : this, function (Util) {
  'use strict';

  const { clamp } = Util;
  const RAD = Math.PI / 180;
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const HANDLE_DIR = {
    nw: [-1, -1],
    n: [0, -1],
    ne: [1, -1],
    e: [1, 0],
    se: [1, 1],
    s: [0, 1],
    sw: [-1, 1],
    w: [-1, 0]
  };

  function center(b) {
    return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  }

  function rotatePoint(p, c, deg) {
    if (!deg) return { x: p.x, y: p.y };
    const r = deg * RAD;
    const cos = Math.cos(r);
    const sin = Math.sin(r);
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
  }

  /** 旋转后的四个角（顺序：左上、右上、右下、左下） */
  function corners(b, deg) {
    const c = center(b);
    return [
      { x: b.x, y: b.y },
      { x: b.x + b.w, y: b.y },
      { x: b.x + b.w, y: b.y + b.h },
      { x: b.x, y: b.y + b.h }
    ].map((p) => rotatePoint(p, c, deg));
  }

  function boundsOfPoints(pts) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  /** 旋转后的轴对齐包围盒（对齐、分布、框选都用它） */
  function rotatedAABB(b, deg) {
    return deg ? boundsOfPoints(corners(b, deg)) : { x: b.x, y: b.y, w: b.w, h: b.h };
  }

  function union(boxes) {
    const list = boxes.filter(Boolean);
    if (!list.length) return null;
    const pts = [];
    for (const b of list) pts.push({ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h });
    return boundsOfPoints(pts);
  }

  function intersects(a, b) {
    return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
  }

  function contains(outer, inner) {
    return (
      inner.x >= outer.x &&
      inner.y >= outer.y &&
      inner.x + inner.w <= outer.x + outer.w &&
      inner.y + inner.h <= outer.y + outer.h
    );
  }

  /** 两点构成的矩形（拖拽框选、拖拽新建） */
  function rectFromPoints(a, b) {
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }

  /**
   * 拖动缩放手柄后的新框。在元素自身（未旋转）坐标系里计算，再换回画布坐标，保证对角固定不动。
   * @param {{x,y,w,h}} box 起始框
   * @param {number} deg 旋转角
   * @param {string} handle nw/n/ne/e/se/s/sw/w
   * @param {{x,y}} pointer 指针的画布坐标
   * @param {{keepRatio?:boolean, fromCenter?:boolean, minSize?:number}} [opts]
   * @returns {{x,y,w,h}}
   */
  function resizeBox(box, deg, handle, pointer, opts) {
    const o = opts || {};
    const min = o.minSize === undefined ? 1 : o.minSize;
    const dir = HANDLE_DIR[handle];
    if (!dir) throw new Error('未知的手柄：' + handle);
    const [hx, hy] = dir;
    const c = center(box);
    // 指针换到局部坐标（以框中心为原点、不旋转）
    const lp = rotatePoint(pointer, c, -deg);
    const lx = lp.x - c.x;
    const ly = lp.y - c.y;
    const ax = o.fromCenter ? 0 : (-hx * box.w) / 2;
    const ay = o.fromCenter ? 0 : (-hy * box.h) / 2;
    let w = box.w;
    let h = box.h;
    if (hx) w = o.fromCenter ? 2 * Math.abs(lx) : (lx - ax) * hx;
    if (hy) h = o.fromCenter ? 2 * Math.abs(ly) : (ly - ay) * hy;
    w = Math.max(min, w);
    h = Math.max(min, h);
    if (o.keepRatio && box.w > 0 && box.h > 0) {
      const ratio = box.w / box.h;
      if (hx && hy) {
        const s = Math.max(w / box.w, h / box.h);
        w = Math.max(min, box.w * s);
        h = Math.max(min, box.h * s);
      } else if (hx) {
        h = Math.max(min, w / ratio);
      } else {
        w = Math.max(min, h * ratio);
      }
    }
    // 新中心（局部）：锚点 + 半个新尺寸；边手柄在另一轴上保持居中
    let ncx = 0;
    let ncy = 0;
    if (!o.fromCenter) {
      ncx = hx ? ax + (hx * w) / 2 : 0;
      ncy = hy ? ay + (hy * h) / 2 : 0;
    }
    const wc = rotatePoint({ x: c.x + ncx, y: c.y + ncy }, c, deg);
    return { x: wc.x - w / 2, y: wc.y - h / 2, w, h };
  }

  /** 手柄在画布上的位置（用于绘制与锚点检查） */
  function handlePoint(box, deg, handle) {
    const [hx, hy] = HANDLE_DIR[handle];
    const c = center(box);
    return rotatePoint({ x: c.x + (hx * box.w) / 2, y: c.y + (hy * box.h) / 2 }, c, deg);
  }

  function oppositeHandle(handle) {
    const [hx, hy] = HANDLE_DIR[handle];
    return HANDLES.find((h) => HANDLE_DIR[h][0] === -hx && HANDLE_DIR[h][1] === -hy);
  }

  /** 指针相对中心的角度（度，0 = 正右方，顺时针为正） */
  function angleOf(c, p) {
    return Math.atan2(p.y - c.y, p.x - c.x) / RAD;
  }

  function normalizeAngle(deg) {
    let a = deg % 360;
    if (a > 180) a -= 360;
    if (a <= -180) a += 360;
    return Math.abs(a) < 1e-9 ? 0 : a;
  }

  function snapAngle(deg, step) {
    return normalizeAngle(Math.round(deg / step) * step);
  }

  /**
   * 对齐：返回每个框需要的位移。ref 为参考框（多选时是选区、单选时是画布）。
   * @param {{x,y,w,h}[]} boxes
   * @param {'left'|'hcenter'|'right'|'top'|'vcenter'|'bottom'} mode
   * @param {{x,y,w,h}} ref
   * @returns {{dx:number,dy:number}[]}
   */
  function align(boxes, mode, ref) {
    return boxes.map((b) => {
      switch (mode) {
        case 'left':
          return { dx: ref.x - b.x, dy: 0 };
        case 'hcenter':
          return { dx: ref.x + ref.w / 2 - (b.x + b.w / 2), dy: 0 };
        case 'right':
          return { dx: ref.x + ref.w - (b.x + b.w), dy: 0 };
        case 'top':
          return { dx: 0, dy: ref.y - b.y };
        case 'vcenter':
          return { dx: 0, dy: ref.y + ref.h / 2 - (b.y + b.h / 2) };
        case 'bottom':
          return { dx: 0, dy: ref.y + ref.h - (b.y + b.h) };
        default:
          throw new Error('未知的对齐方式：' + mode);
      }
    });
  }

  /**
   * 等距分布：首尾两个不动，中间的按相等间距排开（间距 = (跨度 - 各自尺寸之和) / (n-1)）。少于 3 个时不动。
   * @param {{x,y,w,h}[]} boxes
   * @param {'h'|'v'} axis
   * @returns {{dx:number,dy:number}[]} 与输入同序
   */
  function distribute(boxes, axis) {
    const out = boxes.map(() => ({ dx: 0, dy: 0 }));
    if (boxes.length < 3) return out;
    const pos = axis === 'h' ? 'x' : 'y';
    const size = axis === 'h' ? 'w' : 'h';
    const order = boxes
      .map((b, i) => i)
      .sort((a, b) => boxes[a][pos] + boxes[a][size] / 2 - (boxes[b][pos] + boxes[b][size] / 2));
    const first = boxes[order[0]];
    const last = boxes[order[order.length - 1]];
    const span = last[pos] + last[size] - first[pos];
    const total = order.reduce((s, i) => s + boxes[i][size], 0);
    const gap = (span - total) / (order.length - 1);
    let cursor = first[pos];
    for (const i of order) {
      const d = cursor - boxes[i][pos];
      if (axis === 'h') out[i].dx = d;
      else out[i].dy = d;
      cursor += boxes[i][size] + gap;
    }
    out[order[0]] = { dx: 0, dy: 0 };
    out[order[order.length - 1]] = { dx: 0, dy: 0 };
    return out;
  }

  /** 单值吸附：在阈值内找最近的目标线 */
  function snapValue(v, targets, threshold) {
    let best = null;
    for (const t of targets) {
      const d = Math.abs(t - v);
      if (d <= threshold && (best === null || d < Math.abs(best - v))) best = t;
    }
    return best;
  }

  /**
   * 移动吸附：选区的左 / 中 / 右（上 / 中 / 下）三条线去找最近的目标线；找不到时按网格吸附左上角。
   * @param {{x,y,w,h}} box 移动前的选区
   * @param {number} dx 原始位移
   * @param {number} dy
   * @param {{xs:number[], ys:number[]}} targets 目标线（画布边缘与中线、其他元素的边与中线、安全边距）
   * @param {number} threshold 吸附距离（画布单位）
   * @param {number} [grid] 网格大小，0 表示不吸附网格
   * @returns {{dx:number, dy:number, guides:{axis:string,pos:number}[]}}
   */
  function snapMove(box, dx, dy, targets, threshold, grid) {
    const guides = [];
    const solve = (start, size, delta, list, axis) => {
      const cands = [start + delta, start + delta + size / 2, start + delta + size];
      let bestShift = null;
      let bestPos = null;
      for (const c of cands) {
        const t = snapValue(c, list, threshold);
        if (t !== null && (bestShift === null || Math.abs(t - c) < Math.abs(bestShift))) {
          bestShift = t - c;
          bestPos = t;
        }
      }
      if (bestShift !== null) {
        guides.push({ axis, pos: bestPos });
        return delta + bestShift;
      }
      if (grid > 0) return Math.round((start + delta) / grid) * grid - start;
      return delta;
    };
    const ndx = solve(box.x, box.w, dx, targets.xs || [], 'x');
    const ndy = solve(box.y, box.h, dy, targets.ys || [], 'y');
    return { dx: ndx, dy: ndy, guides };
  }

  /** 按比例缩放框，保持在 [min,max] 内 */
  function clampSize(v, min, max) {
    return clamp(v, min, max);
  }

  return {
    HANDLES,
    HANDLE_DIR,
    center,
    rotatePoint,
    corners,
    boundsOfPoints,
    rotatedAABB,
    union,
    intersects,
    contains,
    rectFromPoints,
    resizeBox,
    handlePoint,
    oppositeHandle,
    angleOf,
    normalizeAngle,
    snapAngle,
    align,
    distribute,
    snapValue,
    snapMove,
    clampSize
  };
});
