/* rich-text 的链接与图片地址白名单（审查 U-06、U-11），浏览器和 Node 单测共用同一份代码。
 *
 * 不自己用正则匹配协议：浏览器解析 URL 时会删掉中间的制表符、换行和开头的控制字符，
 * "java\tscript:" 这类写法正则拦不住。这里交给 URL 解析器（和浏览器同一套规则）算出真正的协议，再按白名单放行：
 *   - http: / https:（相对地址按 base 解析后也是 http:）
 *   - 只有 src 可以是 png / jpeg / gif / webp 的 data URL；data:image/svg+xml 不放行，SVG 里可以带脚本
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.__wxSafeUrl = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const IMAGE_DATA = /^data:image\/(?:png|jpe?g|gif|webp)[;,]/i;

  /**
   * @param {string} value 属性值
   * @param {'href'|'src'} attr 属性名
   * @param {string} base 相对地址的基准，浏览器里传 location.href
   * @returns {boolean} 能否保留这个属性
   */
  return function safeUrl(value, attr, base) {
    let u;
    try {
      u = new URL(String(value), base);
    } catch (e) {
      return false;
    }
    if (u.protocol === 'http:' || u.protocol === 'https:') return true;
    return attr === 'src' && u.protocol === 'data:' && IMAGE_DATA.test(u.href);
  };
});
