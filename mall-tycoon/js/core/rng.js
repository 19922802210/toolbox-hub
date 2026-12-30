/**
 * 可设种子的伪随机数生成器（PRNG）。
 *
 * 算法：cyrb128 把任意字符串哈希成 128 位种子，sfc32 生成序列（周期约 2^128，统计质量好、速度快）。
 * 关键设计：存档里不保存「随机数游标」，而是按（种子, 用途, 月份, …）派生互相独立的子流。
 * 这样「同种子 + 同决策 → 同结果」，并且玩家点按钮的先后顺序不会改变其他环节的随机结果。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MallRng = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * cyrb128：字符串 → 4 个 32 位无符号整数。
   * @param {string} str
   * @returns {number[]}
   */
  function cyrb128(str) {
    let h1 = 1779033703;
    let h2 = 3144134277;
    let h3 = 1013904242;
    let h4 = 2773480762;
    for (let i = 0; i < str.length; i++) {
      const k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    h1 ^= h2 ^ h3 ^ h4;
    h2 ^= h1;
    h3 ^= h1;
    h4 ^= h1;
    return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
  }

  /**
   * sfc32：返回一个函数，每次调用得到 [0, 1) 的浮点数。
   * @returns {() => number}
   */
  function sfc32(a, b, c, d) {
    return function () {
      a |= 0;
      b |= 0;
      c |= 0;
      d |= 0;
      const t = (((a + b) | 0) + d) | 0;
      d = (d + 1) | 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) | 0;
      c = (c << 21) | (c >>> 11);
      c = (c + t) | 0;
      return (t >>> 0) / 4294967296;
    };
  }

  /**
   * 按若干「路径片段」派生一个随机数流。
   * 例：create('示例广场', 'month', 3) 与 create('示例广场', 'month', 4) 互不相关。
   * @param {...(string|number)} parts
   */
  function create(...parts) {
    const key = parts.map((p) => String(p)).join('\u241f');
    const s = cyrb128(key);
    const next = sfc32(s[0], s[1], s[2], s[3]);
    // 丢弃前几个输出，让相近的种子尽快「分开」
    for (let i = 0; i < 12; i++) next();
    let spare = null;
    const api = {
      /** [0, 1) */
      next,
      /** [min, max) 的浮点数 */
      float(min, max) {
        return min + (max - min) * next();
      },
      /** [min, max] 的整数（含两端） */
      int(min, max) {
        return min + Math.floor(next() * (max - min + 1));
      },
      /** 以概率 p 返回 true */
      chance(p) {
        return next() < p;
      },
      /** 从数组里等概率取一个 */
      pick(arr) {
        return arr[Math.floor(next() * arr.length)];
      },
      /**
       * 按权重取一个元素。
       * @param {Array} arr
       * @param {(x:any)=>number} weightOf
       */
      weighted(arr, weightOf) {
        let total = 0;
        for (const x of arr) total += Math.max(0, weightOf(x));
        if (total <= 0) return arr[0];
        let r = next() * total;
        for (const x of arr) {
          r -= Math.max(0, weightOf(x));
          if (r < 0) return x;
        }
        return arr[arr.length - 1];
      },
      /** 正态分布（Box–Muller） */
      normal(mean = 0, sd = 1) {
        if (spare !== null) {
          const v = spare;
          spare = null;
          return mean + sd * v;
        }
        let u = 0;
        while (u === 0) u = next();
        const v = next();
        const r = Math.sqrt(-2 * Math.log(u));
        spare = r * Math.sin(2 * Math.PI * v);
        return mean + sd * r * Math.cos(2 * Math.PI * v);
      },
      /** 原地打乱（Fisher–Yates），返回同一个数组 */
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const t = arr[i];
          arr[i] = arr[j];
          arr[j] = t;
        }
        return arr;
      }
    };
    return api;
  }

  /**
   * 生成一个新的随机种子（8 位小写字母数字），只在开新局时用，不影响可复现性。
   * @returns {string}
   */
  function randomSeed() {
    const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789';
    const bytes = new Uint8Array(8);
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    let out = '';
    for (const b of bytes) out += alphabet[b % alphabet.length];
    return out;
  }

  /**
   * 规范化玩家输入的种子：去首尾空白，限制 40 个字符；空串返回 null。
   * @param {unknown} input
   * @returns {string|null}
   */
  function normalizeSeed(input) {
    if (input === null || input === undefined) return null;
    const s = String(input).trim().replace(/\s+/g, ' ').slice(0, 40);
    return s ? s : null;
  }

  return { create, cyrb128, sfc32, randomSeed, normalizeSeed };
});
