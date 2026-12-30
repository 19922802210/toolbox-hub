/* 品牌设计生成器 · 通用工具（纯逻辑，不碰 DOM；浏览器挂到 BrandStudio.Util，Node 用 require） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.BrandStudio = root.BrandStudio || {}).Util = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** 把数值限制在 [min, max] */
  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  /** 四舍五入到指定小数位 */
  function round(v, digits) {
    const p = Math.pow(10, digits === undefined ? 2 : digits);
    return Math.round(v * p) / p;
  }

  /**
   * 数字转紧凑字符串：去掉多余的 0，把 -0 写成 0。SVG 输出全部走这里，保证文件干净、稳定。
   * @param {number} v
   * @param {number} [digits=2]
   * @returns {string}
   */
  function fmt(v, digits) {
    const r = round(Number(v) || 0, digits === undefined ? 2 : digits);
    return String(r === 0 ? 0 : r);
  }

  /** 深拷贝纯 JSON 数据（文档、色卡都是纯数据） */
  function deepClone(o) {
    return o === undefined ? undefined : JSON.parse(JSON.stringify(o));
  }

  /**
   * 去掉 XML 1.0 不允许的字符（控制字符、落单的代理项）。
   * 不这样做的话，用户粘贴进来的特殊字符会让导出的 SVG 无法被解析。
   */
  function stripInvalidXmlChars(s) {
    let out = '';
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      if (
        c === 0x9 ||
        c === 0xa ||
        c === 0xd ||
        (c >= 0x20 && c <= 0xd7ff) ||
        (c >= 0xe000 && c <= 0xfffd) ||
        (c >= 0x10000 && c <= 0x10ffff)
      ) {
        out += ch;
      }
    }
    return out;
  }

  const XML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  /** 转义 XML 文本与属性值（SVG 导出用） */
  function escapeXml(s) {
    return stripInvalidXmlChars(s).replace(/[&<>"']/g, (c) => XML_ESC[c]);
  }

  /** 转义 HTML 文本与属性值（界面渲染、brand-guide.html 用） */
  function escapeHtml(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => HTML_ESC[c]);
  }

  /**
   * 字符串哈希（cyrb53 的 32 位变体），用来把「品牌名 + 行业 + 关键词 + 种子」变成随机数种子。
   * @param {string} str
   * @returns {number} 无符号 32 位整数
   */
  function hashString(str) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      const ch = s.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h1 ^ h2) >>> 0;
  }

  /**
   * 可复现的伪随机数发生器（mulberry32）。同一个种子永远得到同一串数，「一键生成」的确定性靠它。
   * @param {number|string} seed
   */
  function createRng(seed) {
    let a = (typeof seed === 'number' ? seed : hashString(seed)) >>> 0;
    function next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    return {
      next,
      /** [min, max) 浮点 */
      range: (min, max) => min + (max - min) * next(),
      /** [min, max] 整数 */
      int: (min, max) => min + Math.floor(next() * (max - min + 1)),
      pick: (arr) => arr[Math.floor(next() * arr.length)],
      chance: (p) => next() < p,
      /** 按权重选 key：weights = { a: 2, b: 1 } */
      weighted(weights) {
        const keys = Object.keys(weights).filter((k) => weights[k] > 0);
        const total = keys.reduce((s, k) => s + weights[k], 0);
        let r = next() * total;
        for (const k of keys) {
          r -= weights[k];
          if (r < 0) return k;
        }
        return keys[keys.length - 1];
      },
      /** 返回打乱后的新数组（Fisher–Yates） */
      shuffle(arr) {
        const out = arr.slice();
        for (let i = out.length - 1; i > 0; i--) {
          const j = Math.floor(next() * (i + 1));
          const tmp = out[i];
          out[i] = out[j];
          out[j] = tmp;
        }
        return out;
      }
    };
  }

  /** 生成项目 ID：时间 + 随机，足够在本机唯一 */
  function uid(prefix) {
    return (prefix || 'p') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /** 是否含中日韩字符（决定首字母取法、文字宽度估算） */
  function isCjk(ch) {
    const c = ch.codePointAt(0);
    return (
      (c >= 0x2e80 && c <= 0x9fff) ||
      (c >= 0xac00 && c <= 0xd7af) ||
      (c >= 0xf900 && c <= 0xfaff) ||
      (c >= 0xff00 && c <= 0xffef) ||
      (c >= 0x20000 && c <= 0x2fa1f)
    );
  }

  /**
   * 文件名清理：去掉各系统不允许的字符，保留中文。
   * @param {string} name
   * @param {string} fallback
   */
  function safeFileName(name, fallback) {
    const s = String(name || '')
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, '-')
      .replace(/^[.-]+|[.-]+$/g, '')
      .slice(0, 60);
    let ok = '';
    for (const ch of s) if (ch.codePointAt(0) >= 0x20) ok += ch;
    return ok || fallback || 'brand';
  }

  /** 字节数转可读文本 */
  function formatBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }

  /** UTF-8 编码（浏览器和 Node 都有 TextEncoder） */
  function utf8(str) {
    return new TextEncoder().encode(String(str));
  }

  return {
    clamp,
    round,
    fmt,
    deepClone,
    stripInvalidXmlChars,
    escapeXml,
    escapeHtml,
    hashString,
    createRng,
    uid,
    isCjk,
    safeFileName,
    formatBytes,
    utf8
  };
});
