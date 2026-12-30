/**
 * 界面文案运行时：t(key, params) 取当前语言的文案，apply(root) 翻译静态 HTML。
 * 语言包在 js/i18n/*.js，两边 key 一一对应（有单测保证）。
 *
 * 静态 HTML 写法：
 *   <span data-i18n="chat.send"></span>
 *   <input data-i18n-attr="placeholder:chat.placeholder;aria-label:chat.inputAria">
 */
(function (root) {
  'use strict';
  const AIWB = (root.AIWB = root.AIWB || {});
  const packs = root.AIWB_I18N || {};
  const FALLBACK = 'zh-CN';
  let lang = FALLBACK;

  function setLang(l) {
    lang = packs[l] ? l : FALLBACK;
    document.documentElement.setAttribute('lang', lang);
  }

  function getLang() {
    return lang;
  }

  function has(key) {
    return Object.prototype.hasOwnProperty.call(packs[lang] || {}, key);
  }

  /**
   * 取文案；{name} 占位符用 params 替换。找不到时退回中文，再找不到返回 key 本身。
   * @param {string} key
   * @param {Object<string, *>} [params]
   * @returns {string}
   */
  function t(key, params) {
    let s = (packs[lang] || {})[key];
    if (s === undefined) s = (packs[FALLBACK] || {})[key];
    if (s === undefined) return key;
    if (params)
      s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined && params[k] !== null ? String(params[k]) : m));
    return s;
  }

  /** 翻译某个区域里带 data-i18n / data-i18n-attr 的元素 */
  function apply(rootEl) {
    const scope = rootEl || document;
    scope.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    scope.querySelectorAll('[data-i18n-attr]').forEach((el) => {
      el.getAttribute('data-i18n-attr')
        .split(';')
        .forEach((pair) => {
          const idx = pair.indexOf(':');
          if (idx > 0) el.setAttribute(pair.slice(0, idx).trim(), t(pair.slice(idx + 1).trim()));
        });
    });
  }

  AIWB.i18n = { t, apply, setLang, getLang, has, langs: () => Object.keys(packs) };
})(typeof self !== 'undefined' ? self : this);
