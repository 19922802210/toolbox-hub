/**
 * 极简语言包引擎：t(key, params) 取词并替换 {name} 占位符。
 * 语言包放在 i18n/zh-CN.js、i18n/en.js（经典脚本，注册到全局 PMI18nPacks），两边 key 一一对应，由单测保证。
 * 当前语言缺词时回退到中文，再缺就显示 key 本身（测试会扫描页面文字，发现漏词）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PMI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FALLBACK = 'zh-CN';

  function format(text, params) {
    if (!params) return text;
    return text.replace(/\{(\w+)\}/g, function (m, k) {
      return Object.prototype.hasOwnProperty.call(params, k) && params[k] !== undefined && params[k] !== null
        ? String(params[k])
        : m;
    });
  }

  /**
   * @param {Object<string, Object<string, string>>} packs { 'zh-CN': {...}, en: {...} }
   * @param {string} lang
   */
  function createI18n(packs, lang) {
    let cur = packs[lang] ? lang : FALLBACK;

    function has(key) {
      return !!(packs[cur] && Object.prototype.hasOwnProperty.call(packs[cur], key));
    }

    function t(key, params) {
      const pack = packs[cur] || {};
      let s = Object.prototype.hasOwnProperty.call(pack, key) ? pack[key] : undefined;
      if (s === undefined && packs[FALLBACK]) s = packs[FALLBACK][key];
      if (s === undefined) return key;
      return format(s, params);
    }
    // 取词函数自带当前语言：导出 Excel 等纯逻辑只拿到 t，也能知道该用哪种语言的默认表头
    t.lang = function () {
      return cur;
    };

    /**
     * 翻译错误对象 {key, params}：params.field 是字段代码时换成字段名称；fields 数组同理。
     */
    function te(e) {
      if (!e) return '';
      if (typeof e === 'string') return t(e);
      const p = Object.assign({}, e.params || {});
      if (p.field && has('field.' + p.field)) p.field = t('field.' + p.field);
      if (Array.isArray(p.fields))
        p.fields = p.fields
          .map(function (f) {
            return has('field.' + f) ? t('field.' + f) : f;
          })
          .join(t('list.sep'));
      return t(e.key, p);
    }

    return {
      t: t,
      te: te,
      has: has,
      lang: function () {
        return cur;
      },
      setLang: function (l) {
        if (packs[l]) cur = l;
        return cur;
      },
      langs: function () {
        return Object.keys(packs);
      }
    };
  }

  return { createI18n: createI18n, format: format, FALLBACK: FALLBACK };
});
