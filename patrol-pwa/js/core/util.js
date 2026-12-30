/**
 * 通用工具：本地日期 / 时间换算、格式化、转义、编号。
 * 纯函数，不碰 DOM；浏览器里挂在全局 PatrolUtil，Node 里 require。
 *
 * 约定：所有「日期键」都是设备本地时区的 'YYYY-MM-DD'，所有时间戳都是毫秒。
 * 不用 UTC 换算，跨时区、夏令时由 Date 的本地构造函数处理。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatrolUtil = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;

  const pad2 = (n) => String(n).padStart(2, '0');

  /** 把 Date 或时间戳转成 Date */
  function toDate(v) {
    return v instanceof Date ? v : new Date(v);
  }

  /**
   * 本地日期键。
   * @param {Date|number} v
   * @returns {string} 'YYYY-MM-DD'
   */
  function dateKey(v) {
    const d = toDate(v);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /**
   * 解析日期键为本地零点的 Date。
   * @param {string} key 'YYYY-MM-DD'
   * @returns {Date}
   * @throws {Error} 格式不对或日期不存在（例如 2026-02-30）
   */
  function parseDateKey(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key));
    if (!m) throw new Error('无效日期：' + key);
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const date = new Date(y, mo - 1, d);
    if (date.getFullYear() !== y || date.getMonth() !== mo - 1 || date.getDate() !== d) {
      throw new Error('无效日期：' + key);
    }
    return date;
  }

  function isDateKey(key) {
    try {
      parseDateKey(key);
      return true;
    } catch (e) {
      return false;
    }
  }

  /** 日期键加减天数（按日历天，不按 24 小时，夏令时日也正确） */
  function addDays(key, n) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }

  /** 本地零点的时间戳 */
  function startOfDay(key) {
    return parseDateKey(key).getTime();
  }

  /** 次日本地零点（当天的结束，开区间） */
  function endOfDay(key) {
    return startOfDay(addDays(key, 1));
  }

  /** 两个日期键相差的日历天数 b - a */
  function diffDays(a, b) {
    const da = parseDateKey(a);
    const db = parseDateKey(b);
    // 用 UTC 构造抵消夏令时造成的 23/25 小时
    const ua = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
    const ub = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
    return Math.round((ub - ua) / DAY_MS);
  }

  /** 列出 [from, to] 之间（含两端）的所有日期键 */
  function dateRange(from, to) {
    const out = [];
    const n = diffDays(from, to);
    for (let i = 0; i <= n; i++) out.push(addDays(from, i));
    return out;
  }

  /**
   * 解析 'HH:MM'。
   * @returns {number|null} 当天第几分钟；格式不对返回 null
   */
  function parseTime(t) {
    const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t));
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function formatTimeOfDay(minutes) {
    return pad2(Math.floor(minutes / 60)) + ':' + pad2(minutes % 60);
  }

  /**
   * 某天某个本地时刻的时间戳。夏令时跳过的时刻（例如 02:30 不存在）按浏览器规则顺延。
   * @param {string} key 日期键
   * @param {string} time 'HH:MM'
   */
  function atTime(key, time) {
    const mins = parseTime(time);
    if (mins == null) throw new Error('无效时间：' + time);
    const d = parseDateKey(key);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(mins / 60), mins % 60).getTime();
  }

  /** ISO 星期：周一 = 1 … 周日 = 7 */
  function weekday(key) {
    const w = parseDateKey(key).getDay();
    return w === 0 ? 7 : w;
  }

  /** 所在周的周一 */
  function weekStart(key) {
    return addDays(key, 1 - weekday(key));
  }

  /** 所在月的 1 号 */
  function monthStart(key) {
    return key.slice(0, 8) + '01';
  }

  /** 所在月的最后一天 */
  function monthEnd(key) {
    const d = parseDateKey(monthStart(key));
    d.setMonth(d.getMonth() + 1);
    d.setDate(0);
    return dateKey(d);
  }

  /** 本地时间的 'YYYY-MM-DD HH:MM' */
  function formatDateTime(ts) {
    if (ts == null || !isFinite(ts)) return '';
    const d = toDate(ts);
    return dateKey(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /** 本地时间的 'HH:MM' */
  function formatClock(ts) {
    if (ts == null || !isFinite(ts)) return '';
    const d = toDate(ts);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /** 时间戳 → <input type="datetime-local"> 的值 'YYYY-MM-DDTHH:MM'（本地时间） */
  function toLocalInput(ts) {
    if (ts == null || !isFinite(ts)) return '';
    const d = toDate(ts);
    return dateKey(d) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /**
   * <input type="datetime-local"> 的值 → 时间戳（本地时间）；空值返回 null，格式不对返回 NaN。
   */
  function fromLocalInput(s) {
    const v = String(s == null ? '' : s).trim();
    if (!v) return null;
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(v);
    if (!m || !isDateKey(m[1]) || parseTime(m[2]) == null) return NaN;
    return atTime(m[1], m[2]);
  }

  /** 'MM-DD' */
  function formatMonthDay(key) {
    return String(key).slice(5);
  }

  /**
   * 时长拆成小时、分钟（向下取整到分钟）。
   * @param {number} ms
   * @returns {{days:number,hours:number,minutes:number,totalMinutes:number}}
   */
  function splitDuration(ms) {
    const totalMinutes = Math.max(0, Math.floor((Number(ms) || 0) / 60000));
    return {
      days: Math.floor(totalMinutes / 1440),
      hours: Math.floor((totalMinutes % 1440) / 60),
      minutes: totalMinutes % 60,
      totalMinutes
    };
  }

  /**
   * 时长文字。lang 为 'zh' 或 'en'。
   * 例：zh → '1 小时 5 分钟'，en → '1 h 5 min'；不足 1 分钟显示 '< 1 分钟'。
   */
  function formatDuration(ms, lang) {
    const en = lang === 'en';
    const { days, hours, minutes, totalMinutes } = splitDuration(ms);
    if (totalMinutes < 1) return en ? '< 1 min' : '< 1 分钟';
    const parts = [];
    if (days) parts.push(days + (en ? ' d' : ' 天'));
    if (hours) parts.push(hours + (en ? ' h' : ' 小时'));
    if (minutes && days === 0) parts.push(minutes + (en ? ' min' : ' 分钟'));
    return parts.join(' ');
  }

  const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  /** 转义 HTML 特殊字符；null/undefined 变成空串 */
  function escapeHtml(v) {
    if (v == null) return '';
    return String(v).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
  }

  /**
   * 生成随机 ID。优先用 crypto.getRandomValues，不可用时退回 Math.random（只用于本地主键，不涉及安全）。
   * @param {string} [prefix]
   */
  function uid(prefix) {
    const bytes = new Uint8Array(8);
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    let rand = '';
    for (const b of bytes) rand += b.toString(16).padStart(2, '0');
    return (prefix ? prefix + '_' : '') + Date.now().toString(36) + rand.slice(0, 10);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  /** 四舍五入到指定小数位 */
  function round(n, digits) {
    const f = Math.pow(10, digits || 0);
    return Math.round(n * f) / f;
  }

  /** 比例（0~1）转百分比文字；分母为 0 返回 '—' */
  function formatPercent(ratio, digits) {
    if (ratio == null || !isFinite(ratio)) return '—';
    return round(ratio * 100, digits == null ? 1 : digits) + '%';
  }

  // 点位编码：字母数字和 . _ -，1~32 位；比较时忽略大小写
  const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/;

  function normalizeCode(code) {
    return String(code == null ? '' : code)
      .trim()
      .toUpperCase();
  }

  function isValidCode(code) {
    return CODE_RE.test(String(code == null ? '' : code).trim());
  }

  /**
   * 从扫码结果里取出点位编码。
   * 支持：纯编码 'B1-01'，以及带前缀的 'PATROL:B1-01'（兼容其他系统打印的标签）。
   * @returns {string} 规范化后的编码；无法识别返回 ''
   */
  function parseScanText(text) {
    let s = String(text == null ? '' : text).trim();
    const m = /^patrol:(.+)$/i.exec(s);
    if (m) s = m[1].trim();
    return isValidCode(s) ? normalizeCode(s) : '';
  }

  /** 稳定排序：返回新数组 */
  function sortBy(arr, keyFn, dir) {
    const sign = dir === 'desc' ? -1 : 1;
    return arr
      .map((v, i) => ({ v, i, k: keyFn(v) }))
      .sort((a, b) => {
        if (a.k < b.k) return -sign;
        if (a.k > b.k) return sign;
        return a.i - b.i;
      })
      .map((x) => x.v);
  }

  /** 数组转 id → 对象的 Map */
  function indexById(arr) {
    const map = new Map();
    for (const x of arr || []) map.set(x.id, x);
    return map;
  }

  /** 去掉首尾空白并截断，用于名称、标题等单行输入 */
  function cleanText(v, maxLen) {
    const s = String(v == null ? '' : v)
      .replace(/[\r\n\t]+/g, ' ')
      .trim();
    return maxLen ? s.slice(0, maxLen) : s;
  }

  /** 多行文本：统一换行符、去掉首尾空白并截断 */
  function cleanMultiline(v, maxLen) {
    const s = String(v == null ? '' : v)
      .replace(/\r\n?/g, '\n')
      .trim();
    return maxLen ? s.slice(0, maxLen) : s;
  }

  /**
   * 业务错误：code 对应语言包里的 error.<code>，params 用于填充文案。
   * @param {string} code
   * @param {object} [params]
   * @returns {Error}
   */
  function makeError(code, params) {
    const e = new Error(code);
    e.code = code;
    e.params = params || {};
    return e;
  }

  /** 字节数转可读文字 */
  function formatBytes(n) {
    const v = Number(n) || 0;
    if (v < 1024) return v + ' B';
    if (v < 1024 * 1024) return round(v / 1024, 1) + ' KB';
    if (v < 1024 * 1024 * 1024) return round(v / 1024 / 1024, 1) + ' MB';
    return round(v / 1024 / 1024 / 1024, 2) + ' GB';
  }

  return {
    DAY_MS,
    pad2,
    dateKey,
    parseDateKey,
    isDateKey,
    addDays,
    startOfDay,
    endOfDay,
    diffDays,
    dateRange,
    parseTime,
    formatTimeOfDay,
    atTime,
    weekday,
    weekStart,
    monthStart,
    monthEnd,
    formatDateTime,
    formatClock,
    toLocalInput,
    fromLocalInput,
    formatMonthDay,
    splitDuration,
    formatDuration,
    escapeHtml,
    uid,
    clamp,
    round,
    formatPercent,
    normalizeCode,
    isValidCode,
    parseScanText,
    sortBy,
    indexById,
    cleanText,
    cleanMultiline,
    makeError,
    formatBytes
  };
});
