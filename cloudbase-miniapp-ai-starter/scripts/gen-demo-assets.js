// 生成演示模式用的占位图（assets/demo/demo-1..4.png）。
// 纯 Node（只用内置 zlib），图案由代码计算得出，没有任何第三方素材，无版权问题。
// 用法：node scripts/gen-demo-assets.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const SIZE = 384;
// 每张图：背景渐变两端颜色 + 三个圆形的颜色
const PALETTES = [
  {
    a: [255, 214, 170],
    b: [255, 122, 26],
    dots: [
      [255, 255, 255],
      [255, 233, 211],
      [232, 101, 11]
    ]
  },
  {
    a: [186, 230, 253],
    b: [37, 99, 235],
    dots: [
      [255, 255, 255],
      [191, 219, 254],
      [30, 64, 175]
    ]
  },
  {
    a: [187, 247, 208],
    b: [22, 163, 74],
    dots: [
      [255, 255, 255],
      [220, 252, 231],
      [21, 128, 61]
    ]
  },
  {
    a: [233, 213, 255],
    b: [147, 51, 234],
    dots: [
      [255, 255, 255],
      [243, 232, 255],
      [107, 33, 168]
    ]
  }
];

// 简单伪随机，固定种子，保证每次生成结果一致
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function crc32(buf) {
  let c;
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function render(index) {
  const p = PALETTES[index];
  const rand = rng(index * 7919 + 13);
  const circles = [0, 1, 2].map((i) => ({
    x: rand() * SIZE,
    y: rand() * SIZE,
    r: SIZE * (0.18 + rand() * 0.2),
    color: p.dots[i]
  }));
  const raw = Buffer.alloc((SIZE * 3 + 1) * SIZE);
  for (let y = 0; y < SIZE; y++) {
    raw[y * (SIZE * 3 + 1)] = 0; // 过滤类型 None
    for (let x = 0; x < SIZE; x++) {
      const t = (x + y) / (2 * SIZE);
      let rgb = p.a.map((v, i) => v + (p.b[i] - v) * t);
      for (const c of circles) {
        const d = Math.hypot(x - c.x, y - c.y);
        if (d < c.r) {
          // 圆内与底色按 40% 混合，边缘 4 像素羽化
          const k = Math.min(1, (c.r - d) / 4) * 0.4;
          rgb = rgb.map((v, i) => v + (c.color[i] - v) * k);
        }
      }
      const o = y * (SIZE * 3 + 1) + 1 + x * 3;
      raw[o] = Math.round(rgb[0]);
      raw[o + 1] = Math.round(rgb[1]);
      raw[o + 2] = Math.round(rgb[2]);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SIZE, 0);
  head.writeUInt32BE(SIZE, 4);
  head[8] = 8; // 位深
  head[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function main() {
  const dir = path.join(__dirname, '..', 'assets', 'demo');
  fs.mkdirSync(dir, { recursive: true });
  PALETTES.forEach((_, i) => {
    const file = path.join(dir, `demo-${i + 1}.png`);
    fs.writeFileSync(file, render(i));
    console.log('已生成', path.relative(process.cwd(), file));
  });
}

if (require.main === module) main();

module.exports = { render, SIZE };
