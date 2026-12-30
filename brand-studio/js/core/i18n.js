/* 品牌设计生成器 · 多语言（纯逻辑）
 * 语言包在 js/i18n/zh.js、js/i18n/en.js，扁平 key，占位符写作 {name}。缺词时回退到中文，再回退到 key 本身。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.BrandStudio = root.BrandStudio || {}).I18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANGS = ['zh', 'en'];

  function format(str, params) {
    if (!params) return str;
    return String(str).replace(/\{(\w+)\}/g, (m, k) =>
      params[k] !== undefined && params[k] !== null ? String(params[k]) : m
    );
  }

  /** 字符串里的占位符名（排序去重），测试用来检查两种语言一致 */
  function placeholders(str) {
    const out = new Set();
    String(str).replace(/\{(\w+)\}/g, (m, k) => out.add(k));
    return Array.from(out).sort();
  }

  /**
   * @param {{zh:object, en:object}} packs
   * @param {string} lang
   */
  function create(packs, lang) {
    let cur = LANGS.includes(lang) && packs[lang] ? lang : 'zh';
    function t(key, params) {
      const p = packs[cur] || {};
      let s = p[key];
      if (s === undefined && packs.zh) s = packs.zh[key];
      if (s === undefined) s = key;
      return format(s, params);
    }
    return {
      t,
      has: (key) => !!(packs[cur] && packs[cur][key] !== undefined),
      get lang() {
        return cur;
      },
      setLang(l) {
        if (LANGS.includes(l) && packs[l]) cur = l;
        return cur;
      }
    };
  }

  return { LANGS, format, placeholders, create };
});
