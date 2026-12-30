/* 多语言：按 key 取文案、插值、日期与列表格式化（UMD）
 * 语言包在 zh-CN.js / en.js，两边 key 一一对应（有单测保证）。
 * 插值语法：{name} 取参数；{n:单数|复数} 按 n 是否为 1 选词（英文用）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShiftI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANGS = ['zh-CN', 'en'];
  const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function parts(date) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    return { y, m: mo, d, w: new Date(Date.UTC(y, mo - 1, d)).getUTCDay() };
  }

  /**
   * 创建翻译器。
   * @param {object} packs {'zh-CN': {...}, en: {...}}
   * @param {string} lang
   */
  function create(packs, lang) {
    const code = LANGS.includes(lang) ? lang : 'zh-CN';
    const pack = packs[code] || {};
    const base = packs['zh-CN'] || {};

    function t(key, params) {
      let s = pack[key];
      if (s === undefined) s = base[key];
      if (s === undefined) return key;
      return s.replace(/\{(\w+)(?::([^}|]*)\|([^}]*))?\}/g, (m, name, one, other) => {
        const v = params ? params[name] : undefined;
        if (one !== undefined) return Number(v) === 1 ? one : other;
        return v === undefined || v === null ? '' : String(v);
      });
    }

    function weekday(w) {
      return t('week.' + w);
    }

    /**
     * 日期格式化。
     * @param {string} date YYYY-MM-DD
     * @param {'short'|'week'|'long'|'md'|'day'} [style]
     */
    function fmtDate(date, style) {
      const p = parts(date);
      if (!p) return String(date || '');
      const st = style || 'short';
      if (st === 'md') return String(p.m).padStart(2, '0') + '-' + String(p.d).padStart(2, '0');
      if (st === 'day') return String(p.d);
      if (code === 'en') {
        const s = MONTHS_EN[p.m - 1] + ' ' + p.d;
        if (st === 'week') return weekday(p.w) + ', ' + s;
        if (st === 'long') return s + ', ' + p.y;
        return s;
      }
      const s = p.m + ' 月 ' + p.d + ' 日';
      if (st === 'week') return s + '（' + weekday(p.w) + '）';
      if (st === 'long') return p.y + ' 年 ' + s;
      return s;
    }

    /** 日期区间：同月时省略后一个月份 */
    function fmtRange(a, b) {
      if (a === b) return fmtDate(a);
      const pa = parts(a);
      const pb = parts(b);
      if (pa && pb && pa.y === pb.y && pa.m === pb.m) {
        return code === 'en' ? fmtDate(a) + '–' + pb.d : fmtDate(a) + '~' + pb.d + ' 日';
      }
      return fmtDate(a) + (code === 'en' ? '–' : '~') + fmtDate(b);
    }

    function list(arr) {
      return arr.filter((x) => x !== '' && x !== null && x !== undefined).join(code === 'en' ? ', ' : '、');
    }

    function num(n, digits) {
      const v = typeof n === 'number' ? n : Number(n);
      if (!Number.isFinite(v)) return String(n);
      const d = digits === undefined ? 1 : digits;
      const r = Math.round(v * 10 ** d) / 10 ** d;
      return String(r);
    }

    return { lang: code, t, fmtDate, fmtRange, weekday, list, num };
  }

  /** 浏览器语言 → 支持的语言代码 */
  function detect(navLang) {
    const s = String(navLang || '').toLowerCase();
    if (s.startsWith('zh')) return 'zh-CN';
    if (s.startsWith('en')) return 'en';
    return 'zh-CN';
  }

  return { LANGS, create, detect };
});
