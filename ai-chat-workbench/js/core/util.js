/**
 * 通用工具：HTML 转义、ID、时间与数字格式化、Key 掩码、地址判断等。
 * 纯函数，不碰 DOM；浏览器里挂在 AIWBCore.util，Node 里用 require。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.AIWBCore = root.AIWBCore || {}).util = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };

  /**
   * 转义 HTML 特殊字符。所有要拼进 innerHTML 的文本都必须先经过这里。
   * @param {*} value 任意值，null / undefined 视为空串
   * @returns {string}
   */
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"'`]/g, (c) => HTML_ESC[c]);
  }

  /**
   * 生成短 ID：时间戳 + 随机数。优先用 crypto.getRandomValues，避免同毫秒内重复。
   * @param {string} [prefix] 前缀，例如 'c'（会话）、'm'（消息）
   * @returns {string}
   */
  function uid(prefix) {
    let rand;
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (c && typeof c.getRandomValues === 'function') {
      const buf = new Uint32Array(2);
      c.getRandomValues(buf);
      rand = buf[0].toString(36) + buf[1].toString(36);
    } else {
      rand = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    }
    return (prefix ? prefix + '_' : '') + Date.now().toString(36) + rand.slice(0, 10);
  }

  /**
   * Key 掩码：只露出头尾少量字符，用于界面显示、日志和错误信息。
   * 8 位及以下的值整体遮住，避免短 Key 被看全。
   * @param {string} key
   * @returns {string}
   */
  function maskKey(key) {
    const s = String(key == null ? '' : key);
    if (!s) return '';
    if (s.length <= 8) return '••••';
    const keep = s.length >= 20 ? 4 : 2;
    return s.slice(0, keep) + '••••' + s.slice(-keep);
  }

  /**
   * 把文本里出现的密钥替换成掩码：已知的 Key 原文、Bearer 令牌、sk- 形态的字符串。
   * 用于服务器返回的错误信息（有的服务商会把收到的 Key 原样写回错误里）。
   * @param {string} text
   * @param {string[]} [secrets] 已知的密钥原文（例如当前接口的 Key、敏感请求头的值）
   * @returns {string}
   */
  function maskSecrets(text, secrets) {
    let out = String(text == null ? '' : text);
    (secrets || [])
      .filter((s) => typeof s === 'string' && s.length >= 6)
      .sort((a, b) => b.length - a.length)
      .forEach((s) => {
        out = out.split(s).join(maskKey(s));
      });
    out = out.replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 ••••');
    out = out.replace(/\bsk-[A-Za-z0-9_-]{8,}/g, (m) => maskKey(m));
    return out;
  }

  const pad2 = (n) => String(n).padStart(2, '0');

  /**
   * 本地时间格式化为 YYYY-MM-DD HH:mm（导出和列表用，不依赖 Intl，结果可预期）。
   * @param {number} ts 毫秒时间戳
   * @param {boolean} [withSeconds]
   * @returns {string}
   */
  function formatDateTime(ts, withSeconds) {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    const base =
      d.getFullYear() +
      '-' +
      pad2(d.getMonth() + 1) +
      '-' +
      pad2(d.getDate()) +
      ' ' +
      pad2(d.getHours()) +
      ':' +
      pad2(d.getMinutes());
    return withSeconds ? base + ':' + pad2(d.getSeconds()) : base;
  }

  /**
   * 耗时格式化：小于 1 秒显示毫秒，小于 1 分钟显示 1 位小数的秒，否则显示 分:秒。
   * @param {number} ms
   * @returns {string}
   */
  function formatDuration(ms) {
    if (typeof ms !== 'number' || !isFinite(ms) || ms < 0) return '—';
    if (ms < 1000) return Math.round(ms) + ' ms';
    if (ms < 60000) return (ms / 1000).toFixed(1) + ' s';
    const total = Math.round(ms / 1000);
    return Math.floor(total / 60) + 'm ' + pad2(total % 60) + 's';
  }

  /**
   * 千分位数字。
   * @param {number} n
   * @returns {string}
   */
  function formatNumber(n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  /**
   * 字节数格式化（存储用量显示）。
   * @param {number} bytes
   * @returns {string}
   */
  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  /** 把值限制在 [min, max] */
  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  /** 深拷贝（只用于 JSON 安全的数据） */
  function clone(value) {
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  function isPlainObject(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  /**
   * 安全解析 JSON，不抛异常。
   * @param {string} text
   * @returns {{ok: true, value: *} | {ok: false, error: string}}
   */
  function safeJsonParse(text) {
    try {
      return { ok: true, value: JSON.parse(text) };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  }

  /**
   * 是否本机地址（localhost、127.x、::1、*.localhost）。
   * @param {string} url
   * @returns {boolean}
   */
  function isLocalUrl(url) {
    let u;
    try {
      u = new URL(url);
    } catch (e) {
      return false;
    }
    const host = u.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      /^127(?:\.\d{1,3}){3}$/.test(host) ||
      host === '[::1]' ||
      host === '::1'
    );
  }

  /**
   * 页面 CSP 是否允许请求这个地址：https 任意地址，http 只允许本机。
   * 与 index.html 里 connect-src 的写法保持一致。
   * @param {string} url
   * @returns {boolean}
   */
  function isAllowedByCsp(url) {
    let u;
    try {
      u = new URL(url);
    } catch (e) {
      return false;
    }
    if (u.protocol === 'https:') return true;
    if (u.protocol !== 'http:') return false;
    // CSP 的来源语法不支持 IPv6 字面量，所以 http://[::1] 不在放行范围内
    const host = u.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1';
  }

  /**
   * FNV-1a 32 位哈希，用于演示回复的确定性选择和渲染缓存的键。
   * @param {string} s
   * @returns {number}
   */
  function hashString(s) {
    let h = 0x811c9dc5;
    const str = String(s);
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  // 全角字符（中日韩文字、全角标点）按 2 个宽度单位计，其他按 1 个
  const WIDE_RE =
    /[\u1100-\u115f\u2e80-\u303e\u3040-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/;

  /**
   * 截取适合当标题的一段文字：去掉 Markdown 符号和换行。
   * 长度按显示宽度算：max 个中文字（全角）≈ 2×max 个英文字母，英文标题不会只剩半句。
   * @param {string} text
   * @param {number} [max] 最多几个全角字的宽度，默认 24
   * @returns {string}
   */
  function titleFromText(text, max) {
    const budget = (max || 24) * 2;
    const s = String(text || '')
      .replace(/```[\s\S]*?(```|$)/g, ' ')
      .replace(/[#>*_`~[\]()|-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!s) return '';
    const chars = Array.from(s);
    let width = 0;
    for (let i = 0; i < chars.length; i++) {
      width += WIDE_RE.test(chars[i]) ? 2 : 1;
      if (width > budget) return chars.slice(0, i).join('').trimEnd() + '…';
    }
    return s;
  }

  /**
   * 统计可见字符数（按 Unicode 码点，忽略空白），用于「输出字数」。
   * @param {string} text
   * @returns {number}
   */
  function countChars(text) {
    return Array.from(String(text || '').replace(/\s+/g, '')).length;
  }

  return {
    escapeHtml,
    uid,
    maskKey,
    maskSecrets,
    formatDateTime,
    formatDuration,
    formatNumber,
    formatBytes,
    clamp,
    clone,
    isPlainObject,
    safeJsonParse,
    isLocalUrl,
    isAllowedByCsp,
    hashString,
    titleFromText,
    countChars
  };
});
