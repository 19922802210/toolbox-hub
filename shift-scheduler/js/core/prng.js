/* 可设种子的伪随机数发生器（纯逻辑，UMD）
 * 为什么不用 Math.random：同一份项目 + 同一个种子必须得到同一份排班，方便复现问题和自动化测试。
 * 算法：mulberry32（32 位状态，速度快、分布足够均匀，用于启发式打散和模拟退火，不用于安全场景）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShiftPrng = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /**
   * 把数字或字符串种子变成 32 位无符号整数。
   * 字符串用 FNV-1a 哈希，数字取整后截成 32 位，这样「42」和 42 得到同一个序列。
   * @param {number|string} seed
   * @returns {number}
   */
  function hashSeed(seed) {
    const s = String(seed === undefined || seed === null ? '' : seed).trim();
    if (/^-?\d+$/.test(s)) {
      const n = Number(s);
      if (Number.isSafeInteger(n)) return n >>> 0;
    }
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  /**
   * 创建随机数发生器。
   * @param {number|string} seed 种子
   * @returns {{next: function(): number, int: function(number): number, pick: function(Array): *, shuffle: function(Array): Array, fork: function(number|string): object, seed: number}}
   */
  function createRng(seed) {
    const seed32 = hashSeed(seed);
    // 种子为 0 时 mulberry32 也能工作，这里再混一次常数，避免相近种子的前几个数太像
    let a = (seed32 ^ 0x9e3779b9) >>> 0;

    function next() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }

    // 先空转几次，让相邻种子的序列尽快分开
    for (let i = 0; i < 4; i++) next();

    return {
      seed: seed32,
      next,
      /** 0 到 n-1 的整数 */
      int(n) {
        return Math.floor(next() * n);
      },
      pick(arr) {
        return arr.length ? arr[Math.floor(next() * arr.length)] : undefined;
      },
      /** 原地打乱（Fisher-Yates），返回同一个数组 */
      shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const tmp = arr[i];
          arr[i] = arr[j];
          arr[j] = tmp;
        }
        return arr;
      },
      /** 派生一个独立的子序列（例如诊断阶段每次可行性检查用自己的序列，互不干扰） */
      fork(salt) {
        return createRng(String(seed32) + ':' + String(salt));
      }
    };
  }

  /** 生成一个新的随机种子（界面上的「换一个种子」按钮用），范围 1~999999，方便人记 */
  function randomSeed() {
    return 1 + Math.floor(Math.random() * 999999);
  }

  return { createRng, hashSeed, randomSeed };
});
