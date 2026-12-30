'use strict';
/**
 * 测试专用的二维码解码器：按 ISO/IEC 18004 从「模块矩阵」读回内容，用来验证生成的二维码确实合规可读。
 * 不处理图像（不需要定位、透视校正），输入是 true/false 的二维数组。
 *
 * 校验内容：
 *  - 格式信息两份都能按 BCH(15,5) 精确匹配，读出纠错等级和掩码；
 *  - 按规范的「之」字形顺序读出码字，按块结构解交织；
 *  - 每个 Reed–Solomon 块的伴随式全为 0（纠错码字正确）；
 *  - 解析数字 / 字母数字 / 字节模式的数据段，返回文本（字节按 UTF-8 解码）。
 * 支持版本 1 ~ 10（点位编码最长 32 位，实际只会用到 1 ~ 3）。
 */

const EC_BITS = { L: 1, M: 0, Q: 3, H: 2 };
const EC_NAMES = { 1: 'L', 0: 'M', 3: 'Q', 2: 'H' };

// 每个版本、每个纠错等级的块结构：[[块数, 每块总码字数, 每块数据码字数], ...]（ISO/IEC 18004 表 9）
const BLOCKS = {
  1: { L: [[1, 26, 19]], M: [[1, 26, 16]], Q: [[1, 26, 13]], H: [[1, 26, 9]] },
  2: { L: [[1, 44, 34]], M: [[1, 44, 28]], Q: [[1, 44, 22]], H: [[1, 44, 16]] },
  3: { L: [[1, 70, 55]], M: [[1, 70, 44]], Q: [[2, 35, 17]], H: [[2, 35, 13]] },
  4: { L: [[1, 100, 80]], M: [[2, 50, 32]], Q: [[2, 50, 24]], H: [[4, 25, 9]] },
  5: {
    L: [[1, 134, 108]],
    M: [[2, 67, 43]],
    Q: [
      [2, 33, 15],
      [2, 34, 16]
    ],
    H: [
      [2, 33, 11],
      [2, 34, 12]
    ]
  },
  6: { L: [[2, 86, 68]], M: [[4, 43, 27]], Q: [[4, 43, 19]], H: [[4, 43, 15]] },
  7: {
    L: [[2, 98, 78]],
    M: [[4, 49, 31]],
    Q: [
      [2, 32, 14],
      [4, 33, 15]
    ],
    H: [
      [4, 39, 13],
      [1, 40, 14]
    ]
  },
  8: {
    L: [[2, 121, 97]],
    M: [
      [2, 60, 38],
      [2, 61, 39]
    ],
    Q: [
      [4, 40, 18],
      [2, 41, 19]
    ],
    H: [
      [4, 40, 14],
      [2, 41, 15]
    ]
  },
  9: {
    L: [[2, 146, 116]],
    M: [
      [3, 58, 36],
      [2, 59, 37]
    ],
    Q: [
      [4, 36, 16],
      [4, 37, 17]
    ],
    H: [
      [4, 36, 12],
      [4, 37, 13]
    ]
  },
  10: {
    L: [
      [2, 86, 68],
      [2, 87, 69]
    ],
    M: [
      [4, 69, 43],
      [1, 70, 44]
    ],
    Q: [
      [6, 43, 19],
      [2, 44, 20]
    ],
    H: [
      [6, 43, 15],
      [2, 44, 16]
    ]
  }
};

const ALIGN = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

const MASKS = [
  (i, j) => (i + j) % 2 === 0,
  (i) => i % 2 === 0,
  (i, j) => j % 3 === 0,
  (i, j) => (i + j) % 3 === 0,
  (i, j) => (Math.floor(i / 2) + Math.floor(j / 3)) % 2 === 0,
  (i, j) => ((i * j) % 2) + ((i * j) % 3) === 0,
  (i, j) => (((i * j) % 2) + ((i * j) % 3)) % 2 === 0,
  (i, j) => (((i + j) % 2) + ((i * j) % 3)) % 2 === 0
];

/** 格式信息：5 位数据 + 10 位 BCH 余数，再与 0x5412 异或 */
function formatCodeword(data) {
  let v = data << 10;
  for (let bit = 14; bit >= 10; bit--) if (v & (1 << bit)) v ^= 0x537 << (bit - 10);
  return ((data << 10) | v) ^ 0x5412;
}

// GF(256)，本原多项式 x^8 + x^4 + x^3 + x^2 + 1（0x11d）
const EXP = new Array(512);
const LOG = new Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

/** 码字多项式在 α^k 处的值（首个码字是最高次项） */
function evalAt(codewords, k) {
  let y = 0;
  const x = EXP[k % 255];
  for (const c of codewords) y = gfMul(y, x) ^ c;
  return y;
}

function functionMask(n, version) {
  const f = Array.from({ length: n }, () => new Array(n).fill(false));
  const fill = (r0, c0, r1, c1) => {
    for (let r = Math.max(0, r0); r <= Math.min(n - 1, r1); r++)
      for (let c = Math.max(0, c0); c <= Math.min(n - 1, c1); c++) f[r][c] = true;
  };
  // 定位图形 + 分隔符 + 格式信息区（含暗模块）
  fill(0, 0, 8, 8);
  fill(0, n - 8, 8, n - 1);
  fill(n - 8, 0, n - 1, 8);
  // 定时图形
  fill(6, 0, 6, n - 1);
  fill(0, 6, n - 1, 6);
  // 校正图形
  const pos = ALIGN[version];
  for (const r of pos) {
    for (const c of pos) {
      const nearFinder =
        (r === 6 && c === 6) || (r === 6 && c === pos[pos.length - 1]) || (r === pos[pos.length - 1] && c === 6);
      if (!nearFinder) fill(r - 2, c - 2, r + 2, c + 2);
    }
  }
  // 版本信息（版本 7 起）
  if (version >= 7) {
    fill(0, n - 11, 5, n - 9);
    fill(n - 11, 0, n - 9, 5);
  }
  return f;
}

function readFormat(m) {
  const n = m.length;
  const bit = (r, c) => (m[r][c] ? 1 : 0);
  // 第一份：行 8 的 0~5 列放 bit14~9，列 7 放 bit8，(8,8) 放 bit7，(7,8) 放 bit6，列 8 的 5~0 行放 bit5~0
  let a = 0;
  for (let c = 0; c <= 5; c++) a = (a << 1) | bit(8, c);
  a = (a << 1) | bit(8, 7);
  a = (a << 1) | bit(8, 8);
  a = (a << 1) | bit(7, 8);
  for (let r = 5; r >= 0; r--) a = (a << 1) | bit(r, 8);
  // 第二份：列 8 的 n-1 ~ n-7 行放 bit14~8，行 8 的 n-8 ~ n-1 列放 bit7~0
  let b = 0;
  for (let r = n - 1; r >= n - 7; r--) b = (b << 1) | bit(r, 8);
  for (let c = n - 8; c <= n - 1; c++) b = (b << 1) | bit(8, c);
  const decode = (v) => {
    for (let d = 0; d < 32; d++) if (formatCodeword(d) === v) return d;
    return -1;
  };
  const da = decode(a);
  const db = decode(b);
  if (da < 0 || db < 0 || da !== db) throw new Error('格式信息无效：' + a.toString(2) + ' / ' + b.toString(2));
  return { ec: EC_NAMES[da >> 3], mask: da & 7, dark: m[n - 8][8] };
}

function readCodewords(m, version, mask) {
  const n = m.length;
  const f = functionMask(n, version);
  const bits = [];
  let upward = true;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) {
      const r = upward ? n - 1 - k : k;
      for (const c of [right, right - 1]) {
        if (f[r][c]) continue;
        bits.push((m[r][c] ? 1 : 0) ^ (MASKS[mask](r, c) ? 1 : 0));
      }
    }
    upward = !upward;
  }
  const words = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let w = 0;
    for (let k = 0; k < 8; k++) w = (w << 1) | bits[i + k];
    words.push(w);
  }
  return words;
}

function deinterleave(words, version, ec) {
  const groups = BLOCKS[version][ec];
  const blocks = [];
  for (const [count, total, data] of groups) for (let i = 0; i < count; i++) blocks.push({ total, data, cw: [] });
  const maxData = Math.max(...blocks.map((b) => b.data));
  let p = 0;
  for (let i = 0; i < maxData; i++) for (const b of blocks) if (i < b.data) b.cw.push(words[p++]);
  const ecLen = blocks[0].total - blocks[0].data;
  for (let i = 0; i < ecLen; i++) for (const b of blocks) b.cw.push(words[p++]);
  return { blocks, ecLen };
}

function parseData(bytes, version) {
  const bits = [];
  for (const b of bytes) for (let k = 7; k >= 0; k--) bits.push((b >> k) & 1);
  let pos = 0;
  const take = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v = (v << 1) | (bits[pos++] || 0);
    return v;
  };
  const out = [];
  const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  const segments = [];
  while (pos + 4 <= bits.length) {
    const mode = take(4);
    if (mode === 0) break;
    if (mode === 4) {
      const len = take(version < 10 ? 8 : 16);
      for (let i = 0; i < len; i++) out.push(take(8));
      segments.push('byte');
    } else if (mode === 2) {
      let len = take(version < 10 ? 9 : 11);
      let s = '';
      while (len >= 2) {
        const v = take(11);
        s += ALNUM[Math.floor(v / 45)] + ALNUM[v % 45];
        len -= 2;
      }
      if (len) s += ALNUM[take(6)];
      for (const ch of s) out.push(ch.charCodeAt(0));
      segments.push('alnum');
    } else if (mode === 1) {
      let len = take(version < 10 ? 10 : 12);
      let s = '';
      while (len >= 3) {
        s += String(take(10)).padStart(3, '0');
        len -= 3;
      }
      if (len === 2) s += String(take(7)).padStart(2, '0');
      else if (len === 1) s += String(take(4));
      for (const ch of s) out.push(ch.charCodeAt(0));
      segments.push('numeric');
    } else throw new Error('不支持的模式：' + mode);
  }
  return { text: new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(out)), segments };
}

/**
 * 解码模块矩阵。
 * @param {boolean[][]} m
 * @returns {{text:string, version:number, ec:string, mask:number, segments:string[]}}
 */
function decodeMatrix(m) {
  const n = m.length;
  const version = (n - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 10) throw new Error('不支持的尺寸：' + n);
  const fmt = readFormat(m);
  if (!fmt.dark) throw new Error('缺少暗模块');
  const words = readCodewords(m, version, fmt.mask);
  const { blocks, ecLen } = deinterleave(words, version, fmt.ec);
  for (const b of blocks) {
    for (let k = 0; k < ecLen; k++) if (evalAt(b.cw, k) !== 0) throw new Error('Reed–Solomon 校验失败');
  }
  const data = [];
  for (const b of blocks) data.push(...b.cw.slice(0, b.data));
  const parsed = parseData(data, version);
  return { text: parsed.text, segments: parsed.segments, version, ec: fmt.ec, mask: fmt.mask };
}

/** 把「每行连续暗模块合成一段」的 SVG 路径还原成矩阵（用来验证标签页的 SVG 渲染） */
function matrixFromSvgPath(d, n) {
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  for (const seg of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g)) {
    const c = Number(seg[1]);
    const r = Number(seg[2]);
    const len = Number(seg[3]);
    if (Number(seg[4]) !== len) throw new Error('路径格式不对');
    for (let k = 0; k < len; k++) m[r][c + k] = true;
  }
  return m;
}

module.exports = { decodeMatrix, matrixFromSvgPath, formatCodeword, evalAt, EC_BITS };
