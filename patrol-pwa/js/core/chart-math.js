/**
 * 图表的数学部分：比例尺、刻度、坐标、扇形路径、颜色插值、标签截断。
 * 只算数字和字符串，不碰 DOM；SVG 由 js/charts.js 拼出来。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatrolChartMath = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 保留 2 位小数，减小 SVG 体积 */
  function r2(n) {
    return Math.round(n * 100) / 100;
  }

  /**
   * 「好看」的步长：1、2、5 × 10^n。
   * @param {number} span 数据跨度
   * @param {number} count 期望的刻度数
   */
  function niceStep(span, count) {
    if (!(span > 0)) return 1;
    const raw = span / Math.max(1, count);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    let step;
    if (norm <= 1) step = 1;
    else if (norm <= 2) step = 2;
    else if (norm <= 5) step = 5;
    else step = 10;
    return step * mag;
  }

  /**
   * 刻度：把 [min, max] 扩展到步长的整数倍。
   * @returns {{min:number, max:number, step:number, ticks:number[]}}
   */
  function niceTicks(min, max, count) {
    let lo = Number(min);
    let hi = Number(max);
    if (!isFinite(lo) || !isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    if (lo > hi) [lo, hi] = [hi, lo];
    if (lo === hi) {
      if (lo === 0) hi = 1;
      else if (lo > 0) lo = 0;
      else hi = 0;
    }
    const step = niceStep(hi - lo, count || 5);
    const nmin = Math.floor(lo / step + 1e-9) * step;
    const nmax = Math.ceil(hi / step - 1e-9) * step;
    const ticks = [];
    // 用整数计数避免浮点累加误差
    const n = Math.round((nmax - nmin) / step);
    for (let i = 0; i <= n; i++) ticks.push(Number((nmin + i * step).toPrecision(12)));
    return { min: nmin, max: nmax, step, ticks };
  }

  /**
   * 线性比例尺。
   * @param {[number,number]} domain
   * @param {[number,number]} range
   * @returns {function(number):number} 带 invert 方法
   */
  function linear(domain, range) {
    const [d0, d1] = domain;
    const [r0, r1] = range;
    const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
    const scale = (v) => (d1 === d0 ? (r0 + r1) / 2 : r0 + (v - d0) * k);
    scale.invert = (px) => (k === 0 ? d0 : d0 + (px - r0) / k);
    scale.domain = domain;
    scale.range = range;
    return scale;
  }

  /**
   * 分类比例尺（柱状图）。
   * @param {string[]} keys
   * @param {[number,number]} range
   * @param {{paddingInner?:number, paddingOuter?:number}} [opts] 0~1
   * @returns {{x:function(string):number, center:function(string):number, bandwidth:number, step:number}}
   */
  function band(keys, range, opts) {
    const o = opts || {};
    const pi = o.paddingInner == null ? 0.2 : o.paddingInner;
    const po = o.paddingOuter == null ? 0.1 : o.paddingOuter;
    const n = keys.length;
    const [r0, r1] = range;
    const step = n ? (r1 - r0) / Math.max(1, n - pi + po * 2) : 0;
    const bandwidth = step * (1 - pi);
    const index = new Map(keys.map((k, i) => [k, i]));
    const x = (k) => {
      const i = index.get(k);
      return i == null ? NaN : r0 + step * po + step * i;
    };
    return { x, center: (k) => x(k) + bandwidth / 2, bandwidth, step };
  }

  /**
   * 折线路径。值为 null 的点断开（不连线）。
   * @param {{x:number, y:number|null}[]} points
   * @returns {string} SVG path d
   */
  function linePath(points) {
    let d = '';
    let pen = false;
    for (const p of points) {
      if (p.y == null || !isFinite(p.y)) {
        pen = false;
        continue;
      }
      d += (pen ? 'L' : 'M') + r2(p.x) + ' ' + r2(p.y);
      pen = true;
    }
    return d;
  }

  /** 极坐标 → 直角坐标；角度 0 在 12 点方向，顺时针 */
  function polar(cx, cy, r, angle) {
    return { x: cx + r * Math.sin(angle), y: cy - r * Math.cos(angle) };
  }

  /**
   * 扇形 / 环形片段路径。整圈（≥ 2π）拆成两段半圆，避免起点终点重合画不出来。
   * @param {number} cx
   * @param {number} cy
   * @param {number} rOuter
   * @param {number} rInner 0 为实心饼
   * @param {number} a0 起始角（弧度）
   * @param {number} a1 结束角
   */
  function arcPath(cx, cy, rOuter, rInner, a0, a1) {
    const span = a1 - a0;
    if (span <= 0) return '';
    if (span >= Math.PI * 2 - 1e-9) {
      const mid = a0 + Math.PI;
      return arcPath(cx, cy, rOuter, rInner, a0, mid) + arcPath(cx, cy, rOuter, rInner, mid, a0 + Math.PI * 2);
    }
    const large = span > Math.PI ? 1 : 0;
    const p0 = polar(cx, cy, rOuter, a0);
    const p1 = polar(cx, cy, rOuter, a1);
    let d = 'M' + r2(p0.x) + ' ' + r2(p0.y) + 'A' + r2(rOuter) + ' ' + r2(rOuter) + ' 0 ' + large + ' 1 ';
    d += r2(p1.x) + ' ' + r2(p1.y);
    if (rInner > 0) {
      const q1 = polar(cx, cy, rInner, a1);
      const q0 = polar(cx, cy, rInner, a0);
      d += 'L' + r2(q1.x) + ' ' + r2(q1.y) + 'A' + r2(rInner) + ' ' + r2(rInner) + ' 0 ' + large + ' 0 ';
      d += r2(q0.x) + ' ' + r2(q0.y) + 'Z';
    } else {
      d += 'L' + r2(cx) + ' ' + r2(cy) + 'Z';
    }
    return d;
  }

  /**
   * 饼图角度分配。负数和非数字按 0 处理。
   * @param {number[]} values
   * @returns {{start:number, end:number, fraction:number, value:number}[]}
   */
  function pieAngles(values) {
    const vals = values.map((v) => (isFinite(v) && v > 0 ? Number(v) : 0));
    const sum = vals.reduce((s, v) => s + v, 0);
    let a = 0;
    return vals.map((v) => {
      const fraction = sum ? v / sum : 0;
      const start = a;
      a += fraction * Math.PI * 2;
      return { start, end: a, fraction, value: v };
    });
  }

  function parseHex(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function toHex(rgb) {
    return (
      '#' +
      rgb
        .map((v) =>
          Math.round(Math.min(255, Math.max(0, v)))
            .toString(16)
            .padStart(2, '0')
        )
        .join('')
    );
  }

  /**
   * 两个颜色之间按 t（0~1）插值。
   * @returns {string} '#rrggbb'
   */
  function mix(c0, c1, t) {
    const a = parseHex(c0);
    const b = parseHex(c1);
    if (!a || !b) return c1;
    const k = Math.min(1, Math.max(0, t));
    return toHex(a.map((v, i) => v + (b[i] - v) * k));
  }

  /**
   * 热力图配色：0 用底色，其余按开方后的强度插值（让少量异常也看得出来）。
   */
  function heatColor(value, max, low, high, zero) {
    if (!(value > 0) || !(max > 0)) return zero || low;
    const t = 0.15 + 0.85 * Math.sqrt(value / max);
    return mix(low, high, t);
  }

  /** 字符的大致显示宽度（em）：中日韩全角 1，其余 0.6 */
  function charWidth(ch) {
    return /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch)
      ? 1
      : 0.6;
  }

  /** 文本的大致宽度（px） */
  function textWidth(text, fontSize) {
    let w = 0;
    for (const ch of String(text)) w += charWidth(ch);
    return w * (fontSize || 12);
  }

  /**
   * 按像素宽度截断，超出部分用「…」。
   */
  function truncate(text, maxPx, fontSize) {
    const s = String(text == null ? '' : text);
    if (textWidth(s, fontSize) <= maxPx) return s;
    const ell = textWidth('…', fontSize);
    let w = 0;
    let out = '';
    for (const ch of s) {
      const cw = charWidth(ch) * (fontSize || 12);
      if (w + cw + ell > maxPx) break;
      out += ch;
      w += cw;
    }
    return out + '…';
  }

  /**
   * 横轴标签太密时隔几个显示一个。
   * @returns {number} 显示间隔（1 表示每个都显示）
   */
  function labelEvery(count, plotWidth, labelPx) {
    if (count <= 0) return 1;
    const per = plotWidth / count;
    return Math.max(1, Math.ceil((labelPx + 6) / Math.max(1, per)));
  }

  return {
    r2,
    niceStep,
    niceTicks,
    linear,
    band,
    linePath,
    polar,
    arcPath,
    pieAngles,
    parseHex,
    mix,
    heatColor,
    charWidth,
    textWidth,
    truncate,
    labelEvery
  };
});
