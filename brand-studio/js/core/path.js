/* 品牌设计生成器 · SVG 路径数据（纯逻辑）
 * 解析 path 的 d → 统一成绝对坐标的 M / L / C / Z（圆弧、二次曲线都转成三次贝塞尔），
 * 这样任意仿射变换都是精确的，包围盒也能用三次曲线极值精确求出。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else (root.BrandStudio = root.BrandStudio || {}).Path = factory(root.BrandStudio.Util);
})(typeof self !== 'undefined' ? self : this, function (Util) {
  'use strict';

  const { clamp, fmt } = Util;
  const PARAMS = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  const CMD_RE = /[MmLlHhVvCcSsQqTtAaZz]/;
  const NUM_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

  /**
   * 解析 d 字符串为原始命令列表（保留相对 / 绝对）。
   * @param {string} d
   * @returns {{cmd:string,args:number[]}[]}
   * @throws {Error} 语法错误时抛出，消息里带位置
   */
  function parse(d) {
    const s = String(d);
    const n = s.length;
    let i = 0;
    const out = [];
    const isSep = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === ',';
    const skip = () => {
      while (i < n && isSep(s[i])) i++;
    };
    const fail = (msg) => {
      throw new Error('路径数据错误（位置 ' + i + '）：' + msg);
    };
    const readNumber = () => {
      skip();
      NUM_RE.lastIndex = i;
      const m = NUM_RE.exec(s);
      if (!m) fail('需要数字');
      i = NUM_RE.lastIndex;
      const v = parseFloat(m[0]);
      if (!isFinite(v)) fail('数字无效');
      return v;
    };
    const readFlag = () => {
      skip();
      const c = s[i];
      if (c !== '0' && c !== '1') fail('圆弧标志只能是 0 或 1');
      i++;
      return c === '1' ? 1 : 0;
    };
    let cmd = null;
    for (;;) {
      skip();
      if (i >= n) break;
      const c = s[i];
      if (CMD_RE.test(c)) {
        cmd = c;
        i++;
      } else if (!/[0-9+\-.]/.test(c)) {
        fail('无法识别的字符 ' + JSON.stringify(c));
      } else if (cmd === null) {
        fail('必须以 M 开头');
      } else if (cmd === 'Z' || cmd === 'z') {
        fail('Z 后面不能直接跟数字');
      }
      const up = cmd.toUpperCase();
      if (!out.length && up !== 'M') fail('必须以 M 开头');
      if (up === 'Z') {
        out.push({ cmd, args: [] });
        continue;
      }
      const args = [];
      for (let k = 0; k < PARAMS[up]; k++) args.push(up === 'A' && (k === 3 || k === 4) ? readFlag() : readNumber());
      out.push({ cmd, args });
      // M 之后省略命令字母的坐标对按 L 处理
      if (cmd === 'M') cmd = 'L';
      else if (cmd === 'm') cmd = 'l';
    }
    return out;
  }

  /** 椭圆弧 → 若干段三次贝塞尔（SVG 1.1 实现说明 F.6.5 的圆心参数化，每段 ≤ 90°） */
  function arcToCubics(x1, y1, rx, ry, phiDeg, fa, fs, x2, y2) {
    if (x1 === x2 && y1 === y2) return [];
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (rx === 0 || ry === 0) return [{ c: 'L', p: [x2, y2] }];
    const phi = (phiDeg * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (x1 - x2) / 2;
    const dy = (y1 - y2) / 2;
    const x1p = cos * dx + sin * dy;
    const y1p = -sin * dx + cos * dy;
    const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lambda > 1) {
      const k = Math.sqrt(lambda);
      rx *= k;
      ry *= k;
    }
    const rx2 = rx * rx;
    const ry2 = ry * ry;
    const num = Math.max(0, rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p);
    const den = rx2 * y1p * y1p + ry2 * x1p * x1p;
    let coef = den === 0 ? 0 : Math.sqrt(num / den);
    if (fa === fs) coef = -coef;
    const cxp = (coef * rx * y1p) / ry;
    const cyp = (-coef * ry * x1p) / rx;
    const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
    const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
    const angle = (ux, uy, vx, vy) => {
      const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      let a = Math.acos(clamp((ux * vx + uy * vy) / len, -1, 1));
      if (ux * vy - uy * vx < 0) a = -a;
      return a;
    };
    const ux = (x1p - cxp) / rx;
    const uy = (y1p - cyp) / ry;
    const vx = (-x1p - cxp) / rx;
    const vy = (-y1p - cyp) / ry;
    const theta1 = angle(1, 0, ux, uy);
    let dtheta = angle(ux, uy, vx, vy);
    if (!fs && dtheta > 0) dtheta -= 2 * Math.PI;
    else if (fs && dtheta < 0) dtheta += 2 * Math.PI;
    const segs = Math.max(1, Math.ceil(Math.abs(dtheta) / (Math.PI / 2) - 1e-9));
    const delta = dtheta / segs;
    const t = (4 / 3) * Math.tan(delta / 4);
    const map = (px, py) => [cx + rx * px * cos - ry * py * sin, cy + rx * px * sin + ry * py * cos];
    const out = [];
    let th = theta1;
    for (let k = 0; k < segs; k++) {
      const c1 = Math.cos(th);
      const s1 = Math.sin(th);
      const th2 = th + delta;
      const c2 = Math.cos(th2);
      const s2 = Math.sin(th2);
      const a = map(c1 - t * s1, s1 + t * c1);
      const b = map(c2 + t * s2, s2 - t * c2);
      const e = map(c2, s2);
      out.push({ c: 'C', p: [a[0], a[1], b[0], b[1], e[0], e[1]] });
      th = th2;
    }
    const last = out[out.length - 1].p;
    last[4] = x2;
    last[5] = y2;
    return out;
  }

  /**
   * 统一成绝对坐标的 M / L / C / Z。
   * @param {{cmd:string,args:number[]}[]} segs parse() 的结果
   * @returns {{c:string,p:number[]}[]}
   */
  function normalize(segs) {
    const out = [];
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    let last = null; // 上一段的控制点（用于 S / T 的反射）
    for (const { cmd, args } of segs) {
      const up = cmd.toUpperCase();
      const rel = cmd !== up;
      const ox = rel ? cx : 0;
      const oy = rel ? cy : 0;
      let next = null;
      switch (up) {
        case 'M':
          cx = args[0] + ox;
          cy = args[1] + oy;
          sx = cx;
          sy = cy;
          out.push({ c: 'M', p: [cx, cy] });
          break;
        case 'L':
          cx = args[0] + ox;
          cy = args[1] + oy;
          out.push({ c: 'L', p: [cx, cy] });
          break;
        case 'H':
          cx = args[0] + ox;
          out.push({ c: 'L', p: [cx, cy] });
          break;
        case 'V':
          cy = args[0] + oy;
          out.push({ c: 'L', p: [cx, cy] });
          break;
        case 'C': {
          const p = [args[0] + ox, args[1] + oy, args[2] + ox, args[3] + oy, args[4] + ox, args[5] + oy];
          out.push({ c: 'C', p });
          next = { t: 'C', x: p[2], y: p[3] };
          cx = p[4];
          cy = p[5];
          break;
        }
        case 'S': {
          const r = last && last.t === 'C' ? [2 * cx - last.x, 2 * cy - last.y] : [cx, cy];
          const p = [r[0], r[1], args[0] + ox, args[1] + oy, args[2] + ox, args[3] + oy];
          out.push({ c: 'C', p });
          next = { t: 'C', x: p[2], y: p[3] };
          cx = p[4];
          cy = p[5];
          break;
        }
        case 'Q':
        case 'T': {
          let qx;
          let qy;
          let x;
          let y;
          if (up === 'Q') {
            qx = args[0] + ox;
            qy = args[1] + oy;
            x = args[2] + ox;
            y = args[3] + oy;
          } else {
            if (last && last.t === 'Q') {
              qx = 2 * cx - last.x;
              qy = 2 * cy - last.y;
            } else {
              qx = cx;
              qy = cy;
            }
            x = args[0] + ox;
            y = args[1] + oy;
          }
          // 二次 → 三次：控制点 = 端点 + 2/3 (Q - 端点)
          out.push({
            c: 'C',
            p: [
              cx + (2 / 3) * (qx - cx),
              cy + (2 / 3) * (qy - cy),
              x + (2 / 3) * (qx - x),
              y + (2 / 3) * (qy - y),
              x,
              y
            ]
          });
          next = { t: 'Q', x: qx, y: qy };
          cx = x;
          cy = y;
          break;
        }
        case 'A': {
          const x = args[5] + ox;
          const y = args[6] + oy;
          for (const seg of arcToCubics(cx, cy, args[0], args[1], args[2], args[3], args[4], x, y)) out.push(seg);
          cx = x;
          cy = y;
          break;
        }
        case 'Z':
          out.push({ c: 'Z', p: [] });
          cx = sx;
          cy = sy;
          break;
      }
      last = next;
    }
    return out;
  }

  /** 解析并规范化；带缓存，画布拖动时每帧都要重算图标路径 */
  const cache = new Map();
  function toCommands(d) {
    const key = String(d);
    let v = cache.get(key);
    if (!v) {
      v = normalize(parse(key));
      if (cache.size > 400) cache.clear();
      cache.set(key, v);
    }
    return v;
  }

  function isValid(d) {
    try {
      return toCommands(d).length > 0;
    } catch (e) {
      return false;
    }
  }

  /** 三次贝塞尔在某一轴上的极值参数 t ∈ (0,1) */
  function cubicExtrema(p0, p1, p2, p3) {
    const A = p1 - p0;
    const B = p2 - p1;
    const C = p3 - p2;
    const a = A - 2 * B + C;
    const b = 2 * (B - A);
    const c = A;
    const ts = [];
    if (Math.abs(a) < 1e-12) {
      if (Math.abs(b) > 1e-12) ts.push(-c / b);
    } else {
      const disc = b * b - 4 * a * c;
      if (disc >= 0) {
        const sq = Math.sqrt(disc);
        ts.push((-b + sq) / (2 * a), (-b - sq) / (2 * a));
      }
    }
    return ts.filter((t) => t > 0 && t < 1);
  }

  function cubicAt(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  }

  /**
   * 精确包围盒（几何，不含描边宽度）
   * @returns {{x:number,y:number,w:number,h:number}|null}
   */
  function bbox(cmds) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const add = (x, y) => {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    };
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    for (const s of cmds) {
      if (s.c === 'M') {
        cx = s.p[0];
        cy = s.p[1];
        sx = cx;
        sy = cy;
        add(cx, cy);
      } else if (s.c === 'L') {
        cx = s.p[0];
        cy = s.p[1];
        add(cx, cy);
      } else if (s.c === 'C') {
        const [x1, y1, x2, y2, x, y] = s.p;
        add(x, y);
        for (const t of cubicExtrema(cx, x1, x2, x)) add(cubicAt(cx, x1, x2, x, t), cubicAt(cy, y1, y2, y, t));
        for (const t of cubicExtrema(cy, y1, y2, y)) add(cubicAt(cx, x1, x2, x, t), cubicAt(cy, y1, y2, y, t));
        cx = x;
        cy = y;
      } else if (s.c === 'Z') {
        cx = sx;
        cy = sy;
      }
    }
    if (minX === Infinity) return null;
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }

  /** 仿射变换 m = [a, b, c, d, e, f]：x' = a·x + c·y + e，y' = b·x + d·y + f */
  function transform(cmds, m) {
    return cmds.map((s) => {
      const p = [];
      for (let i = 0; i < s.p.length; i += 2) {
        const x = s.p[i];
        const y = s.p[i + 1];
        p.push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
      }
      return { c: s.c, p };
    });
  }

  /** 把 src 矩形映射到 dst 矩形的变换（非等比缩放 + 平移） */
  function fitMatrix(src, dst) {
    const sx = src.w ? dst.w / src.w : 1;
    const sy = src.h ? dst.h / src.h : 1;
    return [sx, 0, 0, sy, dst.x - src.x * sx, dst.y - src.y * sy];
  }

  /** 输出紧凑的 d 字符串 */
  function serialize(cmds, digits) {
    const dg = digits === undefined ? 2 : digits;
    return cmds
      .map((s) => s.c + (s.p.length ? s.p.map((v) => fmt(v, dg)).join(' ') : ''))
      .join(' ')
      .replace(/ Z/g, 'Z');
  }

  return { parse, normalize, toCommands, isValid, arcToCubics, bbox, transform, fitMatrix, serialize };
});
