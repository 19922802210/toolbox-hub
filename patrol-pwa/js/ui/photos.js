/**
 * 照片：压缩（长边 1280、JPEG 0.75）、缩略图显示、大图查看、演示照片绘制。
 * 重新编码会去掉原图的 EXIF 信息（包括拍摄地点），这也是有意为之。
 */
(function (root) {
  'use strict';

  const IM = root.PatrolImageMath;
  const U = root.PatrolUtil;
  const UI = root.PatrolUI;
  const App = root.PatrolApp;

  /** 解码图片：优先 createImageBitmap（按 EXIF 方向摆正），不支持时用 <img> */
  async function decode(file) {
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close && bmp.close() };
      } catch (e) {
        // 部分浏览器不支持参数或格式，退回 <img>
      }
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = 'async';
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(U.makeError('photo_decode_failed'));
        img.src = url;
      });
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }

  /**
   * 压缩一张图片。
   * @param {File|Blob} file
   * @returns {Promise<{blob:Blob, width:number, height:number, mime:string}>}
   * @throws {Error} code：photo_not_image / photo_too_large / photo_decode_failed
   */
  async function compress(file, opts) {
    const o = IM.normalizeOptions(opts);
    if (!IM.isImageFile(file.type, file.name)) throw U.makeError('photo_not_image');
    if (file.size > IM.DEFAULTS.maxInputBytes)
      throw U.makeError('photo_too_large', { max: U.formatBytes(IM.DEFAULTS.maxInputBytes) });
    let img;
    try {
      img = await decode(file);
    } catch (e) {
      throw U.makeError('photo_decode_failed');
    }
    try {
      const size = IM.fitWithin(img.width, img.height, o.maxSide);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d');
      // JPEG 没有透明通道，先铺白底，避免透明 PNG 变黑
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.drawImage(img.source, 0, 0, size.width, size.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, o.mime, o.quality));
      if (!blob) throw U.makeError('photo_decode_failed');
      return { blob, width: size.width, height: size.height, mime: o.mime };
    } finally {
      img.close();
    }
  }

  /** 依次压缩多张，返回成功的结果和失败的条数 */
  async function compressAll(files) {
    const ok = [];
    let failed = 0;
    let lastError = null;
    for (const f of Array.from(files || [])) {
      try {
        ok.push(await compress(f));
      } catch (e) {
        failed++;
        lastError = e;
      }
    }
    return { photos: ok, failed, lastError };
  }

  // ---------- 显示 ----------

  const urls = new Map();

  /** 页面切换时释放上一页的对象 URL */
  function releaseAll() {
    for (const u of urls.values()) URL.revokeObjectURL(u);
    urls.clear();
  }

  /** 给 root 里所有 img[data-photo] 填上图片；照片不存在（已清理或未随备份导入）时显示占位 */
  async function hydrate(rootEl) {
    const imgs = UI.$$('img[data-photo]', rootEl);
    for (const img of imgs) {
      const id = img.dataset.photo;
      try {
        let url = urls.get(id);
        if (!url) {
          const rec = await App.svc.getPhoto(id);
          if (!rec) {
            img.closest('.thumb') && img.closest('.thumb').classList.add('thumb-missing');
            img.alt = App.t('photo.missing');
            continue;
          }
          const blob = rec.blob instanceof Blob ? rec.blob : new Blob([rec.blob], { type: rec.mime });
          url = URL.createObjectURL(blob);
          urls.set(id, url);
        }
        img.src = url;
      } catch (e) {
        img.alt = App.t('photo.missing');
      }
    }
  }

  /** 缩略图列表 HTML。removable 时带删除按钮（data-action 由调用方指定） */
  function thumbs(ids, opts) {
    const o = opts || {};
    const t = App.t;
    if (!ids || !ids.length) return '';
    return UI.html`<ul class="thumbs" role="list">${ids.map(
      (id, i) =>
        UI.html`<li class="thumb"><button type="button" class="thumb-open" data-action="photo:view" data-ids="${ids.join(',')}" data-index="${i}" aria-label="${t(
          'photo.view',
          { n: i + 1 }
        )}"><img data-photo="${id}" alt="${t('photo.alt', { n: i + 1 })}"></button>${
          o.removeAction
            ? UI.html`<button type="button" class="thumb-del" data-action="${o.removeAction}" data-photo-id="${id}" ${UI.raw(
                o.removeAttrs || ''
              )} aria-label="${t('photo.remove')}">${UI.icon('x')}</button>`
            : ''
        }</li>`
    )}</ul>`;
  }

  /** 大图查看（左右切换） */
  function viewer(ids, index) {
    let i = index || 0;
    const t = App.t;
    const d = UI.openDialog({
      title: t('photo.viewerTitle', { n: i + 1, total: ids.length }),
      size: 'lg',
      body: UI.html`<figure class="viewer"><img class="viewer-img" data-photo="${ids[i]}" alt="${t('photo.alt', { n: i + 1 })}"></figure>`,
      actions:
        ids.length > 1
          ? UI.html`<button type="button" class="btn btn-ghost" data-action="photo:prev">${UI.icon('chevron-left')}${t(
              'photo.prev'
            )}</button><button type="button" class="btn btn-ghost" data-action="photo:next">${t('photo.next')}${UI.icon('chevron-right')}</button>`
          : UI.html`<button type="button" class="btn btn-primary" data-dialog="close">${t('common.close')}</button>`
    });
    const show = async () => {
      const img = UI.$('.viewer-img', d.el);
      img.dataset.photo = ids[i];
      img.alt = t('photo.alt', { n: i + 1 });
      UI.$('h2', d.el).textContent = t('photo.viewerTitle', { n: i + 1, total: ids.length });
      await hydrate(d.el);
    };
    d.el.photoStep = (delta) => {
      i = (i + delta + ids.length) % ids.length;
      show();
    };
    show();
  }

  App.on({
    'photo:view': (el) => viewer(el.dataset.ids.split(','), Number(el.dataset.index) || 0),
    'photo:prev': (el) => {
      const dlg = el.closest('dialog');
      if (dlg && dlg.photoStep) dlg.photoStep(-1);
    },
    'photo:next': (el) => {
      const dlg = el.closest('dialog');
      if (dlg && dlg.photoStep) dlg.photoStep(1);
    }
  });

  // ---------- 演示照片 ----------

  /**
   * 画一张演示用的「现场照片」：渐变底 + 图标 + 文字，编码成 JPEG。
   * @param {{label:string, sub?:string, tone:'warn'|'ok', width:number, height:number}} spec
   * @returns {Promise<Blob>}
   */
  function demoPhoto(spec) {
    const w = spec.width || 640;
    const h = spec.height || 480;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    const warn = spec.tone !== 'ok';
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, warn ? '#5b6470' : '#3f6f64');
    g.addColorStop(1, warn ? '#2b3138' : '#1f3d36');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 斜纹，模拟地面
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 18;
    for (let x = -h; x < w; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h, 0);
      ctx.stroke();
    }
    // 图标：警示三角或对勾
    ctx.save();
    ctx.translate(w / 2, h * 0.38);
    ctx.fillStyle = warn ? '#f59e0b' : '#34d399';
    ctx.beginPath();
    if (warn) {
      ctx.moveTo(0, -64);
      ctx.lineTo(70, 56);
      ctx.lineTo(-70, 56);
    } else {
      ctx.arc(0, 0, 62, 0, Math.PI * 2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 12;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (warn) {
      ctx.moveTo(0, -22);
      ctx.lineTo(0, 16);
      ctx.moveTo(0, 38);
      ctx.lineTo(0, 39);
    } else {
      ctx.moveTo(-28, 2);
      ctx.lineTo(-6, 24);
      ctx.lineTo(30, -18);
    }
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px ' + root.PatrolCharts.FONT;
    ctx.fillText(String(spec.label || '').slice(0, 18), w / 2, h * 0.7);
    ctx.font = '20px ' + root.PatrolCharts.FONT;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText(String(spec.sub || '').slice(0, 26), w / 2, h * 0.7 + 36);
    ctx.font = '16px ' + root.PatrolCharts.FONT;
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(App.t('photo.demoWatermark'), w / 2, h - 24);
    return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72));
  }

  root.PatrolPhotos = { compress, compressAll, hydrate, releaseAll, thumbs, viewer, demoPhoto };
})(typeof self !== 'undefined' ? self : this);
