/**
 * 纯工具函数：数值、对象路径、深拷贝 / 合并。不碰 DOM。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MallUtil = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function clamp(x, lo, hi) {
    return x < lo ? lo : x > hi ? hi : x;
  }

  function clamp01(x) {
    return clamp(x, 0, 1);
  }

  function sigmoid(z) {
    return 1 / (1 + Math.exp(-z));
  }

  /** 四舍五入到 d 位小数 */
  function round(x, d = 0) {
    const f = Math.pow(10, d);
    return Math.round(x * f) / f;
  }

  function sum(arr, fn) {
    let s = 0;
    for (const x of arr) s += fn ? fn(x) : x;
    return s;
  }

  function mean(arr, fn) {
    return arr.length ? sum(arr, fn) / arr.length : 0;
  }

  function isNum(x) {
    return typeof x === 'number' && Number.isFinite(x);
  }

  function isPlainObject(x) {
    return x !== null && typeof x === 'object' && !Array.isArray(x);
  }

  /** JSON 深拷贝（状态里只有 JSON 能表示的数据） */
  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  /** 按 'a.b.c' 读取 */
  function getPath(obj, path) {
    let cur = obj;
    for (const k of String(path).split('.')) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[k];
    }
    return cur;
  }

  /** 按 'a.b.c' 写入（中间对象不存在时创建） */
  function setPath(obj, path, value) {
    const keys = String(path).split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      if (!isPlainObject(cur[keys[i]])) cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
    return obj;
  }

  /** 深合并，返回新对象；数组整体替换 */
  function deepMerge(base, over) {
    if (!isPlainObject(over)) return over === undefined ? clone(base) : clone(over);
    const out = isPlainObject(base) ? clone(base) : {};
    for (const k of Object.keys(over)) {
      out[k] = isPlainObject(over[k]) && isPlainObject(out[k]) ? deepMerge(out[k], over[k]) : clone(over[k]);
    }
    return out;
  }

  function deepFreeze(obj) {
    if (obj && typeof obj === 'object' && !Object.isFrozen(obj)) {
      Object.freeze(obj);
      for (const k of Object.keys(obj)) deepFreeze(obj[k]);
    }
    return obj;
  }

  /** 分位数（p ∈ [0,1]），线性插值 */
  function quantile(values, p) {
    if (!values.length) return 0;
    const a = values.slice().sort((x, y) => x - y);
    const pos = (a.length - 1) * p;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return a[lo] + (a[hi] - a[lo]) * (pos - lo);
  }

  return {
    clamp,
    clamp01,
    sigmoid,
    round,
    sum,
    mean,
    isNum,
    isPlainObject,
    clone,
    getPath,
    setPath,
    deepMerge,
    deepFreeze,
    quantile
  };
});
