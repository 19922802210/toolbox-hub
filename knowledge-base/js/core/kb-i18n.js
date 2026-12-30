/**
 * 极简多语言：语言包是「key → 文案」的扁平对象，文案里用 {name} 占位。
 * 缺失的 key 依次回落到默认语言、key 本身（开发时一眼能看出漏翻）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KBI18n = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const packs = {};

  /** 注册语言包（语言包文件里调用）。 */
  function register(lang, dict) {
    packs[lang] = Object.assign(packs[lang] || {}, dict);
  }

  function format(str, params) {
    if (!params) return str;
    return String(str).replace(/\{(\w+)\}/g, (m, k) => (params[k] == null ? m : String(params[k])));
  }

  /**
   * 创建翻译函数。
   * @param {string} lang
   * @param {string} [fallback]
   * @returns {(key: string, params?: object) => string}
   */
  function create(lang, fallback) {
    const fb = fallback || 'zh-CN';
    return function t(key, params) {
      const p = packs[lang] || {};
      const f = packs[fb] || {};
      const s = p[key] != null ? p[key] : f[key] != null ? f[key] : key;
      return format(s, params);
    };
  }

  /** 占位符名称列表（测试用：两种语言的占位符必须一致）。 */
  function placeholders(str) {
    return (String(str).match(/\{(\w+)\}/g) || []).sort();
  }

  return { packs, register, create, format, placeholders };
});
