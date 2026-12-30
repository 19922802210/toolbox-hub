/**
 * 照片压缩参数：长边不超过 1280 像素、JPEG 质量 0.75。
 * 这里只算尺寸和参数，真正的解码 / 绘制 / 编码在 js/ui/photos.js（需要 canvas）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatrolImageMath = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = Object.freeze({ maxSide: 1280, quality: 0.75, mime: 'image/jpeg', maxInputBytes: 40 * 1024 * 1024 });

  /**
   * 等比缩放到长边不超过 maxSide，不放大。
   * @param {number} width 原始宽
   * @param {number} height 原始高
   * @param {number} [maxSide=1280]
   * @returns {{width:number, height:number, scale:number, resized:boolean}}
   * @throws {Error} 宽高不是正数
   */
  function fitWithin(width, height, maxSide) {
    const w = Number(width);
    const h = Number(height);
    const limit = Number(maxSide) || DEFAULTS.maxSide;
    if (!(w > 0) || !(h > 0) || !isFinite(w) || !isFinite(h)) throw new Error('图片尺寸无效');
    const long = Math.max(w, h);
    if (long <= limit) return { width: Math.round(w), height: Math.round(h), scale: 1, resized: false };
    const scale = limit / long;
    // 长边精确等于上限，短边四舍五入且至少 1 像素
    const out =
      w >= h
        ? { width: limit, height: Math.max(1, Math.round(h * scale)) }
        : { width: Math.max(1, Math.round(w * scale)), height: limit };
    return Object.assign(out, { scale, resized: true });
  }

  /**
   * 把外部传入的压缩参数收拢到安全范围。
   * @param {{maxSide?:number, quality?:number}} [opts]
   */
  function normalizeOptions(opts) {
    const o = opts || {};
    const maxSide = Math.round(Number(o.maxSide) || DEFAULTS.maxSide);
    const quality = Number(o.quality);
    return {
      maxSide: Math.min(4096, Math.max(320, maxSide)),
      quality: isFinite(quality) && quality > 0 ? Math.min(0.95, Math.max(0.4, quality)) : DEFAULTS.quality,
      mime: DEFAULTS.mime
    };
  }

  /** 是否像是图片文件（看 MIME，部分安卓相册给空 MIME 时看扩展名） */
  function isImageFile(type, name) {
    if (type) return /^image\//i.test(type);
    return /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif)$/i.test(String(name || ''));
  }

  /**
   * 压缩后的文件名：原名去扩展名 + .jpg。
   */
  function outputName(name, index) {
    const base = String(name || '')
      .replace(/\.[^.]*$/, '')
      .replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
      .slice(0, 40);
    return (base || 'photo-' + (index || 1)) + '.jpg';
  }

  return { DEFAULTS, fitWithin, normalizeOptions, isImageFile, outputName };
});
