/**
 * 数字格式化（纯逻辑，界面与文档生成共用）：金额、百分比、带符号的变化量。
 * 中文金额超过 1 万用「万」，英文用千分位；负数用真正的减号 −。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MallFormat = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MINUS = '\u2212';

  function group(n) {
    const s = String(Math.round(Math.abs(n)));
    return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function trimZeros(s) {
    return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s;
  }

  /**
   * @param {'zh'|'en'} lang
   */
  function create(lang) {
    const zh = lang !== 'en';
    const sign = (n) => (n < 0 ? MINUS : '');

    /** 完整金额：¥1,234,567 */
    function money(n) {
      const v = Number(n) || 0;
      return sign(v) + '¥' + group(v);
    }

    /** 紧凑金额：中文 ¥123.4万 / 英文 ¥1.23M、¥45.6k */
    function moneyShort(n) {
      const v = Number(n) || 0;
      const a = Math.abs(v);
      if (zh) {
        if (a >= 1e8) return sign(v) + '¥' + trimZeros((a / 1e8).toFixed(2)) + '亿';
        if (a >= 1e4) return sign(v) + '¥' + trimZeros((a / 1e4).toFixed(a >= 1e6 ? 0 : 1)) + '万';
        return money(v);
      }
      if (a >= 1e6) return sign(v) + '¥' + trimZeros((a / 1e6).toFixed(2)) + 'M';
      if (a >= 1e4) return sign(v) + '¥' + trimZeros((a / 1e3).toFixed(1)) + 'k';
      return money(v);
    }

    /** 带符号金额：+¥1,000 / −¥1,000 */
    function moneySigned(n) {
      const v = Number(n) || 0;
      return (v > 0 ? '+' : '') + money(v);
    }

    /** 整数千分位 */
    function int(n) {
      const v = Number(n) || 0;
      return sign(v) + group(v);
    }

    /** 0.123 → 12.3%（d 位小数，去掉末尾的 0） */
    function pct(x, d) {
      const v = (Number(x) || 0) * 100;
      const digits = d === undefined ? 1 : d;
      return sign(v) + trimZeros(Math.abs(v).toFixed(digits)) + '%';
    }

    /** 带符号百分比：+12% / −5% */
    function pctSigned(x, d) {
      const v = Number(x) || 0;
      return (v > 0 ? '+' : '') + pct(v, d);
    }

    /** 带符号数值：+3 / −2.5 */
    function signed(x, d) {
      const v = Number(x) || 0;
      const digits = d === undefined ? 1 : d;
      return (v > 0 ? '+' : v < 0 ? MINUS : '') + trimZeros(Math.abs(v).toFixed(digits));
    }

    /** 普通小数 */
    function num(x, d) {
      const v = Number(x) || 0;
      const digits = d === undefined ? 2 : d;
      return sign(v) + trimZeros(Math.abs(v).toFixed(digits));
    }

    return { money, moneyShort, moneySigned, int, pct, pctSigned, signed, num, lang: zh ? 'zh' : 'en' };
  }

  return { create, MINUS };
});
