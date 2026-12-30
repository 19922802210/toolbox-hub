/**
 * 界面多语言：语言包是 key → 文案 的扁平对象，文案里用 {name} 占位。
 * 语言包放在 js/i18n/zh.js、js/i18n/en.js，单测保证两边 key 一一对应、没有空值、占位符一致。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatrolI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANGS = ['zh', 'en'];
  const DEFAULT_LANG = 'zh';

  /** 用 params 填充 {name} 占位；缺少的参数保持原样，方便发现漏传 */
  function format(str, params) {
    return String(str).replace(/\{(\w+)\}/g, (m, k) => (params && params[k] != null ? String(params[k]) : m));
  }

  /** 文案里的占位符名（排序去重） */
  function placeholders(str) {
    const out = new Set();
    String(str).replace(/\{(\w+)\}/g, (m, k) => out.add(k));
    return Array.from(out).sort();
  }

  /**
   * 创建翻译函数。找不到的 key 先回退到默认语言，再找不到返回 key 本身。
   * @param {object} packs { zh: {...}, en: {...} }
   * @param {string} lang
   * @returns {function(string, object=):string} 带 lang 属性
   */
  function createTranslator(packs, lang) {
    const code = LANGS.includes(lang) && packs[lang] ? lang : DEFAULT_LANG;
    const primary = packs[code] || {};
    const fallback = packs[DEFAULT_LANG] || {};
    const t = (key, params) => {
      const s = Object.prototype.hasOwnProperty.call(primary, key) ? primary[key] : fallback[key];
      return s == null ? key : format(s, params);
    };
    t.lang = code;
    t.has = (key) => Object.prototype.hasOwnProperty.call(primary, key);
    return t;
  }

  /**
   * 比较两个语言包。
   * @returns {{onlyA:string[], onlyB:string[], emptyA:string[], emptyB:string[], placeholderMismatch:string[]}}
   */
  function compare(a, b) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    const sb = new Set(kb);
    const sa = new Set(ka);
    const isEmpty = (v) => typeof v !== 'string' || !v.trim();
    return {
      onlyA: ka.filter((k) => !sb.has(k)),
      onlyB: kb.filter((k) => !sa.has(k)),
      emptyA: ka.filter((k) => isEmpty(a[k])),
      emptyB: kb.filter((k) => isEmpty(b[k])),
      placeholderMismatch: ka.filter((k) => sb.has(k) && placeholders(a[k]).join() !== placeholders(b[k]).join())
    };
  }

  /**
   * 选初始语言：用户保存过的优先，否则一律中文（按项目约定默认中文，不跟随浏览器语言）。
   * @param {string} saved 已保存的语言
   */
  function pickLang(saved) {
    return LANGS.includes(saved) ? saved : DEFAULT_LANG;
  }

  return { LANGS, DEFAULT_LANG, format, placeholders, createTranslator, compare, pickLang };
});
