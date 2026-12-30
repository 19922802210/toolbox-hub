/* 品牌设计生成器 · 导出：SVG、PNG（1× / 2× / 4×）、方形图标 ZIP、品牌包 ZIP（Logo + 图标 + 色卡 + tokens + brand-guide.html） */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { Doc, Svg, Zip, Util, BrandGuide, Fonts } = BS;
  const { $, html, icon, setHtml, download, svgDataUrl } = UI.dom;

  const ICON_SIZES = [16, 32, 48, 180, 192, 512];
  let App;
  let t;
  const st = {
    tab: 'svg',
    scope: 'canvas',
    svgBg: true,
    scale: 2,
    pngBg: 'transparent',
    pngColor: '#FFFFFF',
    sizes: ICON_SIZES.slice(),
    padding: 8,
    iconBg: 'transparent',
    iconColor: '#FFFFFF',
    busy: false,
    progress: 0
  };

  function init(app) {
    App = app;
    t = app.t;
    App.registerActions({
      'open-export': () => open(),
      'export-tab': (el) => {
        st.tab = el.dataset.tab;
        renderBody();
      },
      'export-scope': (el) => {
        st.scope = el.dataset.scope;
        renderBody();
      },
      'export-scale': (el) => {
        st.scale = Number(el.dataset.scale);
        renderBody();
      },
      'export-pngbg': (el) => {
        st.pngBg = el.dataset.value;
        renderBody();
      },
      'export-iconbg': (el) => {
        st.iconBg = el.dataset.value;
        renderBody();
      },
      'export-svg-bg': () => {
        st.svgBg = !st.svgBg;
        renderBody();
      },
      'export-size': (el) => {
        const s = Number(el.dataset.size);
        st.sizes = st.sizes.includes(s) ? st.sizes.filter((x) => x !== s) : st.sizes.concat(s).sort((a, b) => a - b);
        renderBody();
      },
      'export-copy-svg': async () => {
        const ok = await UI.dom.copyText(buildSvg(st.scope, st.svgBg));
        App.toast(ok ? t('export.svgCopied') : t('common.copyFailed'), ok ? 'success' : 'error');
      },
      'export-download-svg': (el) => App.runBusy(el, () => downloadSvg()),
      'export-download-png': (el) => App.runBusy(el, () => downloadPng()),
      'export-download-icons': (el) => App.runBusy(el, () => downloadIcons()),
      'export-download-pack': (el) => App.runBusy(el, () => downloadPack())
    });
  }

  function brand() {
    return Doc.brandName(App.doc()) || App.state.project.name;
  }

  function base() {
    return Util.safeFileName(brand(), 'brand');
  }

  /** 导出范围的框：整个画布 / 选中元素 / 内容边界（向外留一点边，包住描边） */
  function scopeBox(scope) {
    const d = App.doc();
    const pad = (els, b) => {
      let sw = 0;
      Doc.walk(els, (e) => {
        if (e.stroke && e.stroke.width > sw) sw = e.stroke.width;
        if (e.shadow && e.shadow.enabled)
          sw = Math.max(sw, e.shadow.blur + Math.max(Math.abs(e.shadow.dx), Math.abs(e.shadow.dy)));
      });
      const p = sw / 2 + Math.max(b.w, b.h) * 0.02;
      return { x: b.x - p, y: b.y - p, w: b.w + 2 * p, h: b.h + 2 * p };
    };
    if (scope === 'selection') {
      const sel = App.selectedElements();
      if (sel.length) return { box: pad(sel, Doc.boundsOf(sel)), ids: App.state.selection.slice() };
    }
    if (scope === 'content') {
      const vis = d.elements.filter((e) => !e.hidden);
      const b = Doc.boundsOf(vis);
      if (b && b.w > 0 && b.h > 0) return { box: pad(vis, b), ids: null };
    }
    return { box: { x: 0, y: 0, w: d.width, h: d.height }, ids: null };
  }

  function buildSvg(scope, background, size, extra) {
    const d = App.doc();
    const { box, ids } = scopeBox(scope);
    const vb = [box.x, box.y, box.w, box.h];
    const o = Object.assign(
      { title: brand(), measure: App.measure, background, onlyIds: ids, viewBox: scope === 'canvas' ? null : vb },
      extra || {}
    );
    if (size) {
      o.width = size.w;
      o.height = size.h;
    }
    return Svg.toSvg(d, o);
  }

  function maxScale(w, h) {
    return [1, 2, 4].filter(
      (s) => w * s <= UI.platform.MAX_SIDE && h * s <= UI.platform.MAX_SIDE && w * h * s * s <= UI.platform.MAX_PIXELS
    );
  }

  function pngBackground() {
    if (st.pngBg === 'doc') return App.doc().background || null;
    if (st.pngBg === 'custom') return st.pngColor;
    return null;
  }

  async function downloadSvg() {
    const svg = buildSvg(st.scope, st.svgBg);
    download(new Blob([svg], { type: 'image/svg+xml' }), base() + '-logo.svg');
    App.toast(t('export.saved', { name: base() + '-logo.svg' }), 'success');
  }

  async function pngBlob(scope, scale, background) {
    const { box } = scopeBox(scope);
    const w = Math.round(box.w * scale);
    const h = Math.round(box.h * scale);
    const svg = buildSvg(scope, background || false, { w, h });
    return { blob: await UI.platform.svgToPngBlob(svg, w, h, null), w, h };
  }

  async function downloadPng() {
    const { box } = scopeBox(st.scope);
    const allowed = maxScale(box.w, box.h);
    const scale = allowed.includes(st.scale) ? st.scale : allowed[allowed.length - 1] || 1;
    const { blob, w, h } = await pngBlob(st.scope, scale, pngBackground());
    const name = base() + '-logo@' + scale + 'x.png';
    download(blob, name);
    App.toast(t('export.savedSize', { name, w, h, size: Util.formatBytes(blob.size) }), 'success');
  }

  /** 方形图标：把范围内容等比放进正方形，四周留 padding */
  async function iconFiles(sizes, scope, paddingPct, background, onStep) {
    const { box } = scopeBox(scope);
    const vb = Svg.squareViewBox(box, paddingPct / 100);
    const { ids } = scopeBox(scope);
    const files = [];
    for (const s of sizes) {
      const svg = Svg.toSvg(App.doc(), {
        title: brand(),
        measure: App.measure,
        background: background || false,
        onlyIds: ids,
        viewBox: vb,
        width: s,
        height: s
      });
      const blob = await UI.platform.svgToPngBlob(svg, s, s, null);
      files.push({ name: 'icon-' + s + '.png', data: await UI.platform.blobToBytes(blob) });
      if (onStep) onStep();
    }
    const svg = Svg.toSvg(App.doc(), {
      title: brand(),
      measure: App.measure,
      background: background || false,
      onlyIds: ids,
      viewBox: vb,
      width: 512,
      height: 512
    });
    files.push({ name: 'icon.svg', data: svg });
    return files;
  }

  function iconBackground() {
    return st.iconBg === 'custom' ? st.iconColor : st.iconBg === 'doc' ? App.doc().background || null : null;
  }

  async function downloadIcons() {
    if (!st.sizes.length) {
      App.toast(t('export.pickSize'), 'error');
      return;
    }
    const files = await iconFiles(st.sizes, st.scope, st.padding, iconBackground());
    files.push({ name: 'README.txt', data: t('export.iconReadme', { sizes: st.sizes.join(', ') }) + '\n' });
    const zip = Zip.createZip(files);
    const name = base() + '-icons.zip';
    download(new Blob([zip], { type: 'application/zip' }), name);
    App.toast(
      t('export.savedSize', { name, w: st.sizes.length, h: t('export.files'), size: Util.formatBytes(zip.length) }),
      'success'
    );
  }

  function setProgress(p) {
    st.progress = p;
    const bar = $('#exportProgress');
    if (bar) bar.style.width = Math.round(p * 100) + '%';
  }

  /** 品牌包：一个 ZIP 里放齐常用文件，外加一页 brand-guide.html */
  async function downloadPack() {
    const d = App.doc();
    const root = base() + '-brand-kit/';
    const files = [];
    const scales = maxScale(d.width, d.height);
    const total = scales.length + ICON_SIZES.length + 3;
    let done = 0;
    const step = () => setProgress(++done / total);
    setProgress(0);
    const logoSvg = buildSvg('canvas', false);
    files.push({ name: root + 'logo/' + base() + '-logo.svg', data: logoSvg });
    for (const s of scales) {
      const { blob } = await pngBlob('canvas', s, null);
      files.push({ name: root + 'logo/' + base() + '-logo@' + s + 'x.png', data: await UI.platform.blobToBytes(blob) });
      step();
    }
    const icons = await iconFiles(ICON_SIZES, 'content', 8, null, step);
    icons.forEach((f) => files.push({ name: root + 'icons/' + f.name, data: f.data }));
    const card = UI.PaletteView.cardSvg();
    const cardPng = await UI.platform.svgToPngBlob(
      card.svg.replace(
        'width="' + card.width + '" height="' + card.height + '"',
        'width="' + card.width * 2 + '" height="' + card.height * 2 + '"'
      ),
      card.width * 2,
      card.height * 2,
      '#FFFFFF'
    );
    step();
    const pf = UI.PaletteView.files();
    files.push({ name: root + 'colors/palette.png', data: await UI.platform.blobToBytes(cardPng) });
    files.push({ name: root + 'colors/palette.svg', data: card.svg });
    files.push({ name: root + 'colors/tokens.json', data: pf.json() });
    files.push({ name: root + 'colors/colors.css', data: pf.css() });
    files.push({ name: root + 'colors/tailwind-theme.css', data: pf.tw4() });
    files.push({ name: root + 'colors/tailwind.config.js', data: pf.tw3() });
    const list = files.map((f) => f.name.slice(root.length)).concat(['brand-guide.html', 'README.txt']);
    const guide = BrandGuide.build({
      name: brand(),
      lang: App.state.lang,
      t: App.t,
      logoSvg,
      palette: App.state.project.palette,
      fonts: UI.PaletteView.fonts(),
      files: list,
      date: UI.dom.today(),
      minWidth: Math.max(24, Math.round(Math.min(d.width, 240) / 2))
    });
    step();
    files.push({ name: root + 'brand-guide.html', data: guide });
    files.push({
      name: root + 'README.txt',
      data:
        t('pack.readme', {
          name: brand(),
          date: UI.dom.today(),
          fonts: UI.PaletteView.fonts()
            .map((f) => Fonts.stackCss(f))
            .join(' / ')
        }) + '\n'
    });
    const zip = Zip.createZip(files);
    step();
    const name = base() + '-brand-kit.zip';
    download(new Blob([zip], { type: 'application/zip' }), name);
    App.toast(
      t('export.savedSize', { name, w: files.length, h: t('export.files'), size: Util.formatBytes(zip.length) }),
      'success'
    );
    setTimeout(() => setProgress(0), 800);
  }

  // ---------- 弹窗 ----------

  function open(tab) {
    if (tab) st.tab = tab;
    if (st.scope === 'selection' && !App.state.selection.length) st.scope = 'canvas';
    UI.dialogs.open({
      id: 'export',
      size: 'lg',
      title: t('export.title'),
      subtitle: t('export.subtitle'),
      body: html`<div id="exportBody"></div>`
    });
    renderBody();
  }

  function scopeSeg() {
    const n = App.state.selection.length;
    return html`<div class="field">
      <span>${t('export.scope')}</span>
      <div class="seg block" role="group">
        <button type="button" data-action="export-scope" data-scope="canvas" aria-pressed="${st.scope === 'canvas'}">
          ${t('export.scopeCanvas')}
        </button>
        <button type="button" data-action="export-scope" data-scope="content" aria-pressed="${st.scope === 'content'}">
          ${t('export.scopeContent')}
        </button>
        <button
          type="button"
          data-action="export-scope"
          data-scope="selection"
          aria-pressed="${st.scope === 'selection'}"
          ${n ? '' : 'disabled'}
        >
          ${t('export.scopeSelection', { n })}
        </button>
      </div>
    </div>`;
  }

  function bgSeg(action, current, colorId, colorValue) {
    return html`<div class="field">
      <span>${t('export.background')}</span>
      <div class="seg block" role="group">
        <button
          type="button"
          data-action="${action}"
          data-value="transparent"
          aria-pressed="${current === 'transparent'}"
        >
          ${t('export.bgTransparent')}
        </button>
        <button
          type="button"
          data-action="${action}"
          data-value="doc"
          aria-pressed="${current === 'doc'}"
          ${App.doc().background ? '' : 'disabled'}
        >
          ${t('export.bgDoc')}
        </button>
        <button type="button" data-action="${action}" data-value="custom" aria-pressed="${current === 'custom'}">
          ${t('export.bgCustom')}
        </button>
      </div>
      ${current === 'custom' ? html`<div class="color-field"><input type="color" id="${colorId}" value="${colorValue.toLowerCase()}" aria-label="${t('export.bgCustom')}" /><span class="mono muted">${colorValue}</span></div>` : ''}
    </div>`;
  }

  function fontNotice() {
    return html`<div class="notice warn">
      ${icon('info', 'sm')}
      <div>
        <b>${t('export.fontTitle')}</b><br />${t('export.fontBody')}
        <ul>
          <li>${t('export.fontAlt1')}</li>
          <li>${t('export.fontAlt2')}</li>
          <li>${t('export.fontAlt3')}</li>
        </ul>
      </div>
    </div>`;
  }

  function preview(svg) {
    return html`<div class="export-preview"><img alt="${t('export.preview')}" src="${svgDataUrl(svg)}" /></div>`;
  }

  function renderBody() {
    const host = $('#exportBody');
    if (!host) return;
    const tabs = [
      ['svg', 'SVG'],
      ['png', 'PNG'],
      ['icons', t('export.tabIcons')],
      ['pack', t('export.tabPack')]
    ];
    const d = App.doc();
    const { box } = scopeBox(st.scope);
    let main;
    let side;
    const hasText = Doc.fontsUsed(d).length > 0;
    if (st.tab === 'svg') {
      main = html`<div class="form-stack">
        ${scopeSeg()}
        <button
          type="button"
          class="switch"
          role="switch"
          aria-checked="${st.svgBg && !!d.background}"
          data-action="export-svg-bg"
          ${d.background ? '' : 'disabled'}
        >
          ${t('export.includeBg')}
        </button>
        ${hasText ? fontNotice() : ''}
        <p class="muted m0">${t('export.svgNote')}</p>
        <div class="btn-row">
          <button type="button" class="btn primary" data-action="export-download-svg">
            ${icon('download', 'sm')}${t('export.downloadSvg')}</button
          ><button type="button" class="btn" data-action="export-copy-svg">
            ${icon('code', 'sm')}${t('export.copySvg')}
          </button>
        </div>
      </div>`;
      side = preview(buildSvg(st.scope, st.svgBg));
    } else if (st.tab === 'png') {
      const allowed = maxScale(box.w, box.h);
      main = html`<div class="form-stack">
        ${scopeSeg()}
        <div class="field">
          <span>${t('export.scale')}</span>
          <div class="seg block" role="group">
            ${[1, 2, 4].map((s) => html`<button type="button" data-action="export-scale" data-scale="${s}" aria-pressed="${st.scale === s}" ${allowed.includes(s) ? '' : 'disabled'}>${s}× · ${Math.round(box.w * s)}×${Math.round(box.h * s)}</button>`)}
          </div>
        </div>
        ${bgSeg('export-pngbg', st.pngBg, 'pngColor', st.pngColor)}
        <p class="muted m0">${t('export.pngNote')}</p>
        <div class="btn-row">
          <button type="button" class="btn primary" data-action="export-download-png">
            ${icon('download', 'sm')}${t('export.downloadPng')}
          </button>
        </div>
      </div>`;
      side = preview(buildSvg(st.scope, pngBackground() || false));
    } else if (st.tab === 'icons') {
      const vb = Svg.squareViewBox(box, st.padding / 100);
      main = html`<div class="form-stack">
        ${scopeSeg()}
        <div class="field">
          <span>${t('export.sizes')}</span>
          <div class="chips" role="group">
            ${ICON_SIZES.map((s) => html`<button type="button" class="chip" data-action="export-size" data-size="${s}" aria-pressed="${st.sizes.includes(s)}">${s}×${s}</button>`)}
          </div>
        </div>
        <div class="field">
          <span>${t('export.padding')} · ${st.padding}%</span
          ><input
            type="range"
            id="iconPadding"
            min="0"
            max="25"
            value="${st.padding}"
            aria-label="${t('export.padding')}"
          />
        </div>
        ${bgSeg('export-iconbg', st.iconBg, 'iconColor', st.iconColor)}
        <ul class="file-list">
          ${st.sizes.map((s) => html`<li>icon-${s}.png · ${t('export.iconUse' + s)}</li>`)}
          <li>icon.svg · ${t('export.iconSvg')}</li>
        </ul>
        <div class="btn-row">
          <button type="button" class="btn primary" data-action="export-download-icons">
            ${icon('package', 'sm')}${t('export.downloadZip')}
          </button>
        </div>
      </div>`;
      side = preview(
        Svg.toSvg(d, {
          measure: App.measure,
          background: iconBackground() || false,
          onlyIds: scopeBox(st.scope).ids,
          viewBox: vb,
          width: 256,
          height: 256
        })
      );
    } else {
      const b = base() + '-brand-kit/';
      main = html`<div class="form-stack">
        <p class="m0">${t('export.packIntro')}</p>
        <ul class="file-list">
          <li>${b}logo/${base()}-logo.svg</li>
          ${maxScale(d.width, d.height).map((s) => html`<li>${b}logo/${base()}-logo@${s}x.png</li>`)}
          ${ICON_SIZES.map((s) => html`<li>${b}icons/icon-${s}.png</li>`)}
          <li>${b}icons/icon.svg</li>
          <li>${b}colors/palette.png · palette.svg</li>
          <li>${b}colors/tokens.json · colors.css</li>
          <li>${b}colors/tailwind-theme.css · tailwind.config.js</li>
          <li>${b}brand-guide.html</li>
          <li>${b}README.txt</li>
        </ul>
        ${hasText ? fontNotice() : ''}
        <div class="progress" aria-hidden="true"><i id="exportProgress"></i></div>
        <div class="btn-row">
          <button type="button" class="btn primary" data-action="export-download-pack">
            ${icon('package', 'sm')}${t('export.downloadPack')}
          </button>
        </div>
      </div>`;
      side = preview(buildSvg('canvas', true));
    }
    setHtml(
      host,
      html`<div class="tab-strip" role="tablist">
          ${tabs.map(([id, label]) => html`<button type="button" role="tab" data-action="export-tab" data-tab="${id}" aria-selected="${st.tab === id}">${label}</button>`)}
        </div>
        <div class="export-layout">
          <div>${main}</div>
          <div>${side}</div>
        </div>`
    );
    const pad = $('#iconPadding');
    if (pad) {
      pad.addEventListener('change', () => {
        st.padding = Number(pad.value);
        renderBody();
      });
    }
    for (const [id, key] of [
      ['pngColor', 'pngColor'],
      ['iconColor', 'iconColor']
    ]) {
      const c = $('#' + id);
      if (c) {
        c.addEventListener('change', () => {
          st[key] = c.value.toUpperCase();
          renderBody();
        });
      }
    }
    setProgress(st.progress);
  }

  UI.Export = { init, open, buildSvg, scopeBox, ICON_SIZES };
})(typeof self !== 'undefined' ? self : this);
