/**
 * 知识库通用工具（纯函数，不碰 DOM）。
 * 浏览器里挂到全局 KBUtil，Node 里 require 使用。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KBUtil = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  /**
   * 转义 HTML 文本与属性值（& < > " ' 全部转义，可同时用于文本节点和带引号的属性）。
   * @param {*} s
   * @returns {string}
   */
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => HTML_ESC[c]);
  }

  /**
   * 逐字符小写，但保证长度不变（个别字符小写后会变长，这类字符保持原样），
   * 这样在折叠后的字符串里找到的位置可以直接对应回原文。
   * @param {string} s
   * @returns {string}
   */
  function foldCase(s) {
    const str = String(s || '');
    let out = '';
    for (let i = 0; i < str.length; i++) {
      const c = str[i];
      const l = c.toLowerCase();
      out += l.length === 1 ? l : c;
    }
    return out;
  }

  /**
   * 标题归一化键：用于同名判断与链接解析（NFC、去首尾空白、合并空白、大小写不敏感）。
   * @param {string} title
   * @returns {string}
   */
  function titleKey(title) {
    return String(title || '')
      .normalize('NFC')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();
  }

  /** 生成随机 ID：前缀 + 时间 + 随机串（有 crypto 时用 crypto）。 */
  function uid(prefix) {
    let rand = '';
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
    if (c && typeof c.getRandomValues === 'function') {
      const buf = new Uint8Array(6);
      c.getRandomValues(buf);
      for (const b of buf) rand += (b % 36).toString(36);
    } else {
      rand = Math.random().toString(36).slice(2, 8);
    }
    return (prefix || 'id') + '_' + Date.now().toString(36) + rand;
  }

  function pad(n, w) {
    return String(n).padStart(w || 2, '0');
  }

  /**
   * 按模式格式化时间。支持 YYYY、MM、DD、HH、mm、ss、ddd（星期，需传 weekdays）。
   * @param {number|Date} ts
   * @param {string} pattern
   * @param {string[]} [weekdays] 周日开始的 7 个名称
   * @returns {string}
   */
  function formatDate(ts, pattern, weekdays) {
    const d = ts instanceof Date ? ts : new Date(ts);
    if (isNaN(d.getTime())) return '';
    const wd = weekdays || ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const map = {
      YYYY: String(d.getFullYear()),
      MM: pad(d.getMonth() + 1),
      DD: pad(d.getDate()),
      HH: pad(d.getHours()),
      mm: pad(d.getMinutes()),
      ss: pad(d.getSeconds()),
      ddd: wd[d.getDay()]
    };
    return String(pattern || 'YYYY-MM-DD').replace(/YYYY|MM|DD|HH|mm|ss|ddd/g, (k) => map[k]);
  }

  /** ISO 风格的本地时间字符串：2026-12-30T10:05:00 */
  function localIso(ts) {
    return formatDate(ts, 'YYYY-MM-DDTHH:mm:ss');
  }

  /**
   * 解析常见日期写法为时间戳（毫秒）。无时区的按本地时间。
   * 支持 2026-12-30、2026/12/30、2026-12-30 10:00、2026-12-30T10:00:00+08:00、纯数字时间戳。
   * @param {*} v
   * @returns {number|null}
   */
  function parseDate(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v).trim();
    if (/^\d{10,13}$/.test(s)) {
      const n = Number(s);
      return s.length === 10 ? n * 1000 : n;
    }
    const m =
      /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(
        s
      );
    if (!m) return null;
    const [, y, mo, da, hh, mi, ss, tz] = m;
    if (Number(mo) < 1 || Number(mo) > 12 || Number(da) < 1 || Number(da) > 31) return null;
    if (tz) {
      const iso =
        `${y}-${pad(mo)}-${pad(da)}T${pad(hh || 0)}:${pad(mi || 0)}:${pad(ss || 0)}` +
        (tz === 'Z' ? 'Z' : tz.length === 5 ? tz.slice(0, 3) + ':' + tz.slice(3) : tz);
      const t = Date.parse(iso);
      return isNaN(t) ? null : t;
    }
    const d = new Date(Number(y), Number(mo) - 1, Number(da), Number(hh || 0), Number(mi || 0), Number(ss || 0));
    return isNaN(d.getTime()) ? null : d.getTime();
  }

  const CJK_CHAR =
    /[\u2e80-\u2fdf\u3040-\u30ff\u3100-\u312f\u3190-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

  /** 是否为中日韩文字（汉字、假名、谚文）。 */
  function isCjk(ch) {
    return CJK_CHAR.test(ch);
  }

  /**
   * 字数统计：中日韩文字每字算 1，其他按空白分隔的单词计。
   * @param {string} text
   * @returns {{words: number, chars: number}}
   */
  function countWords(text) {
    const s = String(text || '');
    let cjk = 0;
    const rest = s.replace(new RegExp(CJK_CHAR.source, 'g'), () => {
      cjk++;
      return ' ';
    });
    const latin = rest.split(/[\s\p{P}\p{S}]+/u).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    return { words: cjk + latin, chars: s.replace(/\s/g, '').length };
  }

  const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

  /**
   * 把任意文字变成跨平台安全的文件名（不含扩展名）。
   * @param {string} name
   * @param {string} [fallback]
   * @returns {string}
   */
  function sanitizeFileName(name, fallback) {
    let s = String(name || '')
      .normalize('NFC')
      // eslint-disable-next-line no-control-regex -- 去掉控制字符
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/[\\/:*?"<>|]/g, '-')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[. ]+$/, '');
    if (s.length > 120) s = s.slice(0, 120).trim();
    if (!s || /^\.+$/.test(s)) s = fallback || 'untitled';
    if (WIN_RESERVED.test(s)) s += '_';
    return s;
  }

  /** 规范化文件夹路径：去掉首尾斜杠、合并重复斜杠、每段去空白；空串表示根目录。 */
  function normalizeFolder(path) {
    return String(path || '')
      .replace(/\\/g, '/')
      .split('/')
      .map((p) => p.trim())
      .filter((p) => p && p !== '.' && p !== '..')
      .join('/');
  }

  /** 路径的上级文件夹（根目录返回空串）。 */
  function parentFolder(path) {
    const p = normalizeFolder(path);
    const i = p.lastIndexOf('/');
    return i < 0 ? '' : p.slice(0, i);
  }

  /** 路径的最后一段。 */
  function baseName(path) {
    const p = String(path || '').replace(/\\/g, '/');
    const i = p.lastIndexOf('/');
    return i < 0 ? p : p.slice(i + 1);
  }

  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  /**
   * Uint8Array → base64（不依赖 btoa / Buffer，Node 与浏览器一致）。
   * @param {Uint8Array} bytes
   * @returns {string}
   */
  function bytesToBase64(bytes) {
    let out = '';
    const n = bytes.length;
    let i = 0;
    for (; i + 2 < n; i += 3) {
      const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      out += B64[(v >> 18) & 63] + B64[(v >> 12) & 63] + B64[(v >> 6) & 63] + B64[v & 63];
    }
    if (i < n) {
      const v = (bytes[i] << 16) | ((i + 1 < n ? bytes[i + 1] : 0) << 8);
      out += B64[(v >> 18) & 63] + B64[(v >> 12) & 63];
      out += i + 1 < n ? B64[(v >> 6) & 63] + '=' : '==';
    }
    return out;
  }

  const B64_LOOKUP = (() => {
    const t = new Int16Array(128).fill(-1);
    for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
    t['-'.charCodeAt(0)] = 62; // 兼容 base64url
    t['_'.charCodeAt(0)] = 63;
    return t;
  })();

  /**
   * base64 → Uint8Array。非法字符抛错。
   * @param {string} str
   * @returns {Uint8Array}
   */
  function base64ToBytes(str) {
    const s = String(str || '').replace(/[\s=]+/g, '');
    if (s.length % 4 === 1) throw new Error('base64 长度不正确');
    const out = new Uint8Array(Math.floor((s.length * 3) / 4));
    let o = 0;
    let buf = 0;
    let bits = 0;
    for (let i = 0; i < s.length; i++) {
      const code = s.charCodeAt(i);
      const v = code < 128 ? B64_LOOKUP[code] : -1;
      if (v < 0) throw new Error('base64 含非法字符');
      buf = (buf << 6) | v;
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out[o++] = (buf >> bits) & 0xff;
      }
    }
    return out.subarray(0, o);
  }

  /** UTF-8 编码（TextEncoder 可用时直接用）。 */
  function utf8Encode(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(str));
    const s = unescape(encodeURIComponent(String(str)));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  /** UTF-8 解码。 */
  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }

  /** FNV-1a 32 位哈希（用于判断内容是否变化，不用于安全场景）。 */
  function hash(str) {
    let h = 0x811c9dc5;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  /** 正则特殊字符转义。 */
  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** 人类可读的文件大小。 */
  function formatBytes(n) {
    const v = Number(n) || 0;
    if (v < 1024) return v + ' B';
    if (v < 1024 * 1024) return (v / 1024).toFixed(1) + ' KB';
    if (v < 1024 * 1024 * 1024) return (v / 1024 / 1024).toFixed(1) + ' MB';
    return (v / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }

  return {
    escapeHtml,
    foldCase,
    titleKey,
    uid,
    pad,
    formatDate,
    localIso,
    parseDate,
    isCjk,
    CJK_CHAR,
    countWords,
    sanitizeFileName,
    normalizeFolder,
    parentFolder,
    baseName,
    bytesToBase64,
    base64ToBytes,
    utf8Encode,
    utf8Decode,
    hash,
    clamp,
    escapeRegExp,
    formatBytes
  };
});
