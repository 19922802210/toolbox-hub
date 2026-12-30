/* 品牌设计生成器 · 浏览器能力封装：IndexedDB、文字测量、SVG 栅格化为 PNG */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;

  // ---------- IndexedDB（项目大文件、缩略图） ----------
  const DB_NAME = 'brand-studio';
  const DB_VERSION = 1;
  const STORES = ['projects', 'thumbs'];

  /**
   * 打开数据库；不可用（隐私模式、被禁用）时返回 null，调用方降级为只用 localStorage。
   * @returns {Promise<object|null>} 与 StoreCore 的 blobs 接口一致
   */
  function openIdb() {
    return new Promise((resolve) => {
      let req;
      try {
        if (!root.indexedDB) return resolve(null);
        req = root.indexedDB.open(DB_NAME, DB_VERSION);
      } catch (e) {
        return resolve(null);
      }
      const timer = setTimeout(() => resolve(null), 4000);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      };
      req.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      req.onblocked = () => {
        clearTimeout(timer);
        resolve(null);
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        const db = req.result;
        const run = (store, mode, fn) =>
          new Promise((res, rej) => {
            const tx = db.transaction(store, mode);
            const os = tx.objectStore(store);
            const r = fn(os);
            tx.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
            tx.onerror = () => rej(tx.error || new Error('idb'));
            tx.onabort = () => rej(tx.error || new Error('idb abort'));
          });
        resolve({
          get: (store, key) => run(store, 'readonly', (os) => os.get(key)).then((v) => (v === undefined ? null : v)),
          put: (store, key, value) => run(store, 'readwrite', (os) => os.put(value, key)).then(() => undefined),
          del: (store, key) => run(store, 'readwrite', (os) => os.delete(key)).then(() => undefined),
          clear: (store) => run(store, 'readwrite', (os) => os.clear()).then(() => undefined)
        });
      };
    });
  }

  // ---------- 文字测量（canvas，按 100px 测一次后线性缩放并缓存） ----------
  const mctx = document.createElement('canvas').getContext('2d');
  const mcache = new Map();
  function measure(text, style) {
    const key = style.family + '|' + style.weight + '|' + text;
    let w = mcache.get(key);
    if (w === undefined) {
      mctx.font = BS.Fonts.cssFont({ family: style.family, size: 100, weight: style.weight });
      w = mctx.measureText(text).width / 100;
      if (mcache.size > 8000) mcache.clear();
      mcache.set(key, w);
    }
    return w * style.size;
  }

  // ---------- SVG → PNG ----------
  const MAX_SIDE = 8192;
  const MAX_PIXELS = 40 * 1000 * 1000;

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => reject(Object.assign(new Error('svg-load'), { code: 'svgLoad' }));
      img.src = src;
    });
  }

  /**
   * 把 SVG 字符串画到画布上。SVG 的 width/height 应等于输出像素，浏览器按矢量直接栅格化，边缘清晰。
   * @param {string} svg
   * @param {number} width
   * @param {number} height
   * @param {string|null} background 透明时传 null
   * @returns {Promise<HTMLCanvasElement>}
   */
  async function svgToCanvas(svg, width, height, background) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) {
      throw Object.assign(new Error('too-large'), { code: 'tooLarge' });
    }
    const img = await loadImage(UI.dom.svgDataUrl(svg));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Object.assign(new Error('no-canvas'), { code: 'noCanvas' });
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      try {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(Object.assign(new Error('toBlob'), { code: 'encode' }))),
          'image/png'
        );
      } catch (e) {
        reject(Object.assign(e, { code: 'encode' }));
      }
    });
  }

  async function svgToPngBlob(svg, width, height, background) {
    return canvasToBlob(await svgToCanvas(svg, width, height, background));
  }

  async function svgToPngDataUrl(svg, width, height, background) {
    return (await svgToCanvas(svg, width, height, background)).toDataURL('image/png');
  }

  async function blobToBytes(blob) {
    return new Uint8Array(await blob.arrayBuffer());
  }

  UI.platform = { openIdb, measure, MAX_SIDE, MAX_PIXELS, svgToCanvas, svgToPngBlob, svgToPngDataUrl, blobToBytes };
})(typeof self !== 'undefined' ? self : this);
