#!/usr/bin/env node
'use strict';
/**
 * 用脚本生成 PWA 图标（不用外部素材）：青绿渐变底 + 白色盾牌 + 对勾。
 * 只用 Node 内置的 zlib 编码 PNG；4×4 超采样抗锯齿。
 *   npm run icons
 * 输出到 icons/：icon-192.png、icon-512.png（圆角，透明边）、icon-maskable-512.png（满版，图形在安全区内）、
 * apple-touch-icon.png（180，满版）、favicon-32.png。
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT = path.join(__dirname, '..', 'icons');

// ---------- PNG 编码 ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** RGBA 像素（Uint8Array，长度 w*h*4）→ PNG Buffer */
function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 位深
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // 不使用行过滤
    Buffer.from(rgba.buffer, y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

// ---------- 图形（单位坐标 0~1） ----------

function quad(p0, p1, p2, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]]);
  }
  return out;
}

/** 盾牌多边形：顶边中间略高，两侧竖直，下方收成尖角 */
function shieldPolygon() {
  const right = [].concat(
    quad([0.5, 0.15], [0.66, 0.15], [0.79, 0.24], 12),
    [[0.79, 0.5]],
    quad([0.79, 0.5], [0.78, 0.76], [0.5, 0.88], 20)
  );
  const left = right
    .slice(0, -1)
    .reverse()
    .map(([x, y]) => [1 - x, y]);
  return right.concat(left.slice(0, -1));
}

function insidePolygon(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function insideRoundRect(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return Math.hypot(x - cx, y - cy) <= r;
}

const SHIELD = shieldPolygon();
const CHECK = [
  [0.36, 0.52],
  [0.465, 0.625],
  [0.665, 0.41]
];
const TOP = [255, 149, 72]; // #ff9548（设计系统品牌渐变 / design-system brand gradient）
const BOTTOM = [229, 86, 10]; // #e5560a
const CHECK_COLOR = [229, 86, 10];

/**
 * 渲染一张图标。
 * @param {number} size 像素
 * @param {{rounded:boolean, scale:number}} opts rounded：圆角透明边；scale：图形相对画布的缩放（maskable 用较小值）
 */
function render(size, opts) {
  const ss = 4;
  const px = new Uint8Array(size * size * 4);
  const radius = opts.rounded ? 0.22 : 0;
  const s = opts.scale;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          if (radius && !insideRoundRect(u, v, radius)) continue;
          // 背景：左上到右下的线性渐变
          const t = Math.min(1, Math.max(0, (u + v) / 2));
          let c = [
            TOP[0] + (BOTTOM[0] - TOP[0]) * t,
            TOP[1] + (BOTTOM[1] - TOP[1]) * t,
            TOP[2] + (BOTTOM[2] - TOP[2]) * t
          ];
          // 图形坐标：以中心缩放
          const gu = (u - 0.5) / s + 0.5;
          const gv = (v - 0.5) / s + 0.5;
          if (insidePolygon(SHIELD, gu, gv)) {
            c = [255, 255, 255];
            const d = Math.min(
              distToSegment(gu, gv, CHECK[0][0], CHECK[0][1], CHECK[1][0], CHECK[1][1]),
              distToSegment(gu, gv, CHECK[1][0], CHECK[1][1], CHECK[2][0], CHECK[2][1])
            );
            if (d <= 0.042) c = CHECK_COLOR;
          }
          r += c[0];
          g += c[1];
          b += c[2];
          a += 255;
        }
      }
      const n = ss * ss;
      const i = (y * size + x) * 4;
      // 预乘后还原：只在有覆盖的子像素上平均颜色，透明度按覆盖率
      const cover = a / 255;
      px[i] = cover ? Math.round(r / cover) : 0;
      px[i + 1] = cover ? Math.round(g / cover) : 0;
      px[i + 2] = cover ? Math.round(b / cover) : 0;
      px[i + 3] = Math.round(a / n);
    }
  }
  return encodePng(size, size, px);
}

const ICONS = [
  { file: 'icon-192.png', size: 192, rounded: true, scale: 1 },
  { file: 'icon-512.png', size: 512, rounded: true, scale: 1 },
  { file: 'icon-maskable-512.png', size: 512, rounded: false, scale: 0.78 },
  { file: 'apple-touch-icon.png', size: 180, rounded: false, scale: 0.9 },
  { file: 'favicon-32.png', size: 32, rounded: true, scale: 1.08 }
];

function main() {
  fs.mkdirSync(OUT, { recursive: true });
  for (const ic of ICONS) {
    const png = render(ic.size, ic);
    fs.writeFileSync(path.join(OUT, ic.file), png);
    console.log(ic.file, ic.size + '×' + ic.size, png.length + ' B');
  }
}

if (require.main === module) main();

module.exports = { encodePng, crc32, render, ICONS };
