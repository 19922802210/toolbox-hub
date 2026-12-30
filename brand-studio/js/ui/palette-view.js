/* 品牌设计生成器 · 品牌色卡页：主色与配色方案、锁定后重新生成、50~900 梯度、WCAG 对比度检查与建议、导出 */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { Color, Palette, Doc, Util } = BS;
  const { $, html, icon, setHtml, download } = UI.dom;

  let App;
  let t;
  const TARGETS = [
    ['aaNormal', 4.5],
    ['aaLarge', 3],
    ['aaaNormal', 7],
    ['aaaLarge', 4.5],
    ['ui', 3]
  ];

  function pal() {
    return App.state.project.palette;
  }

  function contrastState() {
    if (!App.state.contrast) App.state.contrast = { fg: 'neutral-800', bg: 'primary-50', target: 'aaNormal' };
    return App.state.contrast;
  }

  function resolve(ref) {
    if (ref === 'white') return '#FFFFFF';
    if (ref === 'black') return '#000000';
    return Palette.resolveColor(pal(), ref) || '#000000';
  }

  function init(app) {
    App = app;
    t = app.t;
    const host = $('#paletteView');
    host.addEventListener('input', onInput);
    host.addEventListener('change', onChange);
    host.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input.input')) e.target.blur();
    });
    App.registerActions({
      'palette-scheme': (el) => App.setPalette(Palette.regenerate(pal(), { scheme: el.dataset.scheme }), 'scheme'),
      'palette-regenerate': () =>
        App.setPalette(Palette.regenerate(pal(), { seed: (pal().seed || 0) + 1 }), 'regenerate'),
      'palette-random': () => {
        if (pal().colors[0].locked) return App.toast(t('palette.primaryLocked'));
        const seed = Date.now() % 100000;
        App.setPalette(Palette.regenerate(pal(), { base: Palette.randomBase(seed) }), 'randomBase');
      },
      'palette-add': () => {
        if (pal().colors.length >= Palette.MAX_COLORS)
          return App.toast(t('palette.maxColors', { n: Palette.MAX_COLORS }));
        const n = pal().colors.filter((c) => c.role === 'custom').length + 1;
        App.setPalette(
          Palette.addCustomColor(
            pal(),
            Palette.deriveColors(pal().base, 'triadic', n + 7).accent,
            t('palette.customName', { n })
          ),
          'addColor'
        );
      },
      'palette-remove': async (el) => {
        const c = pal().colors.find((x) => x.id === el.dataset.id);
        if (!c) return;
        const ok = await UI.dialogs.confirm({
          title: t('palette.removeTitle'),
          message: t('palette.removeBody', { name: c.name }),
          ok: t('common.delete'),
          danger: true
        });
        if (ok) App.setPalette(Palette.removeColor(pal(), c.id), 'removeColor');
      },
      'palette-lock': (el) => {
        const p = Util.deepClone(pal());
        const c = p.colors.find((x) => x.id === el.dataset.id);
        if (!c) return;
        c.locked = !c.locked;
        App.setPalette(p, c.locked ? 'lockColor' : 'unlockColor');
      },
      'palette-sync-toggle': () => {
        App.state.syncLogoColors = !App.state.syncLogoColors;
        render();
      },
      'copy-value': async (el) => {
        const ok = await UI.dom.copyText(el.dataset.value);
        App.toast(ok ? t('common.copied', { v: el.dataset.value }) : t('common.copyFailed'), ok ? 'success' : 'error');
      },
      'contrast-swap': () => {
        const c = contrastState();
        [c.fg, c.bg] = [c.bg, c.fg];
        render();
      },
      'contrast-use': (el) => {
        const c = contrastState();
        c[el.dataset.which] = el.dataset.hex;
        render();
      },
      'contrast-add': (el) => {
        if (pal().colors.length >= Palette.MAX_COLORS)
          return App.toast(t('palette.maxColors', { n: Palette.MAX_COLORS }));
        const n = pal().colors.filter((c) => c.role === 'custom').length + 1;
        App.setPalette(Palette.addCustomColor(pal(), el.dataset.hex, t('palette.customName', { n })), 'addColor');
      },
      'palette-export-menu': (el) =>
        UI.dialogs.menu(el, [
          { heading: t('palette.exportImage') },
          { label: t('palette.exportPng'), action: 'palette-export', data: { kind: 'png' }, icon: 'image' },
          { label: t('palette.exportSvg'), action: 'palette-export', data: { kind: 'svg' }, icon: 'file' },
          '-',
          { heading: t('palette.exportCode') },
          { label: t('palette.exportCss'), action: 'palette-export', data: { kind: 'css' }, icon: 'code' },
          { label: t('palette.exportJson'), action: 'palette-export', data: { kind: 'json' }, icon: 'code' },
          { label: t('palette.exportTw4'), action: 'palette-export', data: { kind: 'tw4' }, icon: 'code' },
          { label: t('palette.exportTw3'), action: 'palette-export', data: { kind: 'tw3' }, icon: 'code' }
        ]),
      'palette-export': (el) => exportPalette(el.dataset.kind)
    });
  }

  function onInput(e) {
    const el = e.target;
    if (el.id === 'pBase' || el.id === 'pBaseHex') {
      const hex = Color.parseAny(el.value);
      if (el.id === 'pBaseHex') el.classList.toggle('is-invalid', !hex);
      if (!hex) return;
      if (pal().colors[0].locked) return;
      App.setPalette(Palette.setColor(pal(), 'primary', hex), 'baseColor', { live: true });
    } else if (el.dataset.colorId) {
      App.setPalette(Palette.setColor(pal(), el.dataset.colorId, el.value), 'editColor', { live: true });
    } else if (el.id === 'cFgHex' || el.id === 'cBgHex') {
      const hex = Color.parseAny(el.value);
      el.classList.toggle('is-invalid', !hex);
      if (hex) {
        contrastState()[el.id === 'cFgHex' ? 'fg' : 'bg'] = hex;
        renderContrast();
      }
    }
  }

  function onChange(e) {
    const el = e.target;
    if (el.id === 'pBase' || el.id === 'pBaseHex' || el.dataset.colorId) {
      App.commit('palette', { key: 'palette-edit' });
      render();
    } else if (el.dataset.nameId) {
      const p = Util.deepClone(pal());
      const c = p.colors.find((x) => x.id === el.dataset.nameId);
      const v = el.value.trim().slice(0, 30);
      if (c && v && v !== c.name) {
        c.name = v;
        App.setPalette(p, 'renameColor');
      }
    } else if (el.id === 'cFg' || el.id === 'cBg') {
      contrastState()[el.id === 'cFg' ? 'fg' : 'bg'] = el.value;
      render();
    } else if (el.id === 'cTarget') {
      contrastState().target = el.value;
      renderContrast();
    }
  }

  function roleLabel(c) {
    return c.role === 'custom' ? t('palette.roleCustom') : t('palette.role.' + c.role);
  }

  function swatchCard(c) {
    const on = Color.bestTextColor(c.hex);
    const ratio = Color.contrastRatio(on, c.hex);
    const ramp = Palette.ramp(c.hex);
    return html`<article class="card swatch-card">
      <div class="swatch-top" data-bg="${c.hex}" data-fg="${on}">
        <input
          type="color"
          value="${c.hex.toLowerCase()}"
          data-color-id="${c.id}"
          aria-label="${t('palette.editColor', { name: c.name })}"
          title="${t('palette.editColor', { name: c.name })}"
        />
        <div class="tools">
          <button
            type="button"
            class="icon-btn sm bordered"
            data-action="palette-lock"
            data-id="${c.id}"
            aria-pressed="${c.locked}"
            aria-label="${c.locked ? t('palette.unlock') : t('palette.lock')}"
            title="${c.locked ? t('palette.unlock') : t('palette.lock')}"
          >
            ${icon(c.locked ? 'lock' : 'unlock', 'sm')}
          </button>
          ${c.role === 'custom' ? html`<button type="button" class="icon-btn sm bordered" data-action="palette-remove" data-id="${c.id}" aria-label="${t('common.delete')}" title="${t('common.delete')}">${icon('trash', 'sm')}</button>` : ''}
        </div>
        <span class="aa">Aa</span>
        <div class="meta">
          <span>${roleLabel(c)}${c.locked ? ' · ' + t('palette.locked') : ''}</span
          ><span>${Color.formatRatio(ratio)}</span>
        </div>
      </div>
      <div class="swatch-body">
        <input
          class="input name-input"
          data-name-id="${c.id}"
          value="${c.name}"
          maxlength="30"
          aria-label="${t('palette.colorName')}"
        />
        <button
          type="button"
          class="value-row"
          data-action="copy-value"
          data-value="${c.hex}"
          title="${t('common.copy')}"
        >
          <span class="k">HEX</span><span>${c.hex}</span>
        </button>
        <button
          type="button"
          class="value-row"
          data-action="copy-value"
          data-value="${Color.formatRgb(c.hex)}"
          title="${t('common.copy')}"
        >
          <span class="k">RGB</span><span>${Color.formatRgb(c.hex)}</span>
        </button>
        <button
          type="button"
          class="value-row"
          data-action="copy-value"
          data-value="${Color.formatHsl(c.hex)}"
          title="${t('common.copy')}"
        >
          <span class="k">HSL</span><span>${Color.formatHsl(c.hex)}</span>
        </button>
        <div class="ramp" role="group" aria-label="${t('palette.ramp')}">
          ${ramp.map(
            (r) =>
              html`<button
                type="button"
                class="${r.anchor ? 'is-anchor' : ''}"
                data-action="copy-value"
                data-value="${r.hex}"
                data-bg="${r.hex}"
                data-fg="${Color.bestTextColor(r.hex)}"
                title="${r.step} · ${r.hex}"
                aria-label="${r.step} ${r.hex}"
              >
                ${r.step}
              </button>`
          )}
        </div>
      </div>
    </article>`;
  }

  function colorOptions(current) {
    const p = pal();
    const opts = [];
    let matched = false;
    const opt = (v, label) => {
      const sel = v === current;
      if (sel) matched = true;
      return html`<option value="${v}" ${sel ? 'selected' : ''}>${label}</option>`;
    };
    for (const c of p.colors) {
      opts.push(
        html`<optgroup label="${c.name}">
          ${opt(c.id, c.name + ' · ' + c.hex)}${Palette.ramp(c.hex).map((r) => opt(c.id + '-' + r.step, c.name + ' ' + r.step + ' · ' + r.hex))}
        </optgroup>`
      );
    }
    opts.push(
      html`<optgroup label="${t('palette.basics')}">
        ${opt('white', t('color.white') + ' · #FFFFFF')}${opt('black', t('color.black') + ' · #000000')}
      </optgroup>`
    );
    if (!matched)
      opts.unshift(html`<option value="${current}" selected>${t('palette.custom')} · ${resolve(current)}</option>`);
    return opts;
  }

  function suggestionBlock(which, s, fgHex, bgHex, target) {
    if (!s.changed) return '';
    const hex = s.hex;
    const ratio = which === 'fg' ? Color.contrastRatio(hex, bgHex) : Color.contrastRatio(fgHex, hex);
    return html`<div class="suggest">
      <span class="sw" data-bg="${hex}"></span>
      <div class="info">
        <b>${which === 'fg' ? t('contrast.suggestFg') : t('contrast.suggestBg')}</b><br />
        <span class="mono">${hex}</span> · ${Color.formatRatio(ratio)} · ΔE ${Util.round(s.deltaE, 1)}
        ${s.reachable ? '' : html`<br /><span class="badge no">${t('contrast.unreachable', { target })}</span>`}
      </div>
      <div class="btn-row">
        <button type="button" class="btn sm" data-action="contrast-use" data-which="${which}" data-hex="${hex}">
          ${t('contrast.apply')}
        </button>
        <button type="button" class="btn sm ghost" data-action="copy-value" data-value="${hex}">
          ${t('common.copy')}
        </button>
        <button type="button" class="btn sm ghost" data-action="contrast-add" data-hex="${hex}">
          ${t('contrast.addToPalette')}
        </button>
      </div>
    </div>`;
  }

  function contrastBody() {
    const c = contrastState();
    const fg = resolve(c.fg);
    const bg = resolve(c.bg);
    const ratio = Color.contrastRatio(fg, bg);
    const checks = Color.wcagChecks(ratio);
    const target = (TARGETS.find(([k]) => k === c.target) || TARGETS[0])[1];
    const sFg = Color.suggestContrast(fg, bg, target);
    const sBg = Color.suggestContrast(bg, fg, target);
    const brand = Doc.brandName(App.doc()) || App.state.project.name;
    return html`<div class="contrast-layout">
      <div class="form-stack">
        <div class="grid-2">
          <label class="field"
            ><span>${t('contrast.fg')}</span
            ><select id="cFg" class="select">
              ${colorOptions(c.fg)}
            </select></label
          >
          <label class="field"
            ><span>${t('contrast.bg')}</span
            ><select id="cBg" class="select">
              ${colorOptions(c.bg)}
            </select></label
          >
        </div>
        <div class="grid-2">
          <label class="field"
            ><span>${t('contrast.fgHex')}</span
            ><input id="cFgHex" class="input mono" value="${fg}" maxlength="24" spellcheck="false"
          /></label>
          <label class="field"
            ><span>${t('contrast.bgHex')}</span
            ><input id="cBgHex" class="input mono" value="${bg}" maxlength="24" spellcheck="false"
          /></label>
        </div>
        <div>
          <button type="button" class="btn sm" data-action="contrast-swap">
            ${icon('swap', 'sm')}${t('contrast.swap')}
          </button>
        </div>
        <div class="contrast-preview" data-bg="${bg}" data-fg="${fg}">
          <div class="big">${brand} · ${t('contrast.sampleLarge')}</div>
          <div class="small">${t('contrast.sampleBody')}</div>
        </div>
      </div>
      <div>
        <div class="ratio" aria-live="polite">${Color.formatRatio(ratio)}</div>
        <div class="check-list">
          ${TARGETS.map(
            ([k, v]) =>
              html`<div class="check-item">
                <span>${t('contrast.' + k)} <span class="muted">≥ ${v}</span></span
                ><span class="badge ${checks[k] ? 'ok' : 'no'}"
                  >${checks[k] ? t('contrast.pass') : t('contrast.fail')}</span
                >
              </div>`
          )}
        </div>
        <label class="field"
          ><span>${t('contrast.target')}</span
          ><select id="cTarget" class="select">
            ${TARGETS.map(([k, v]) => html`<option value="${k}" ${k === c.target ? 'selected' : ''}>${t('contrast.' + k)} · ${v}:1</option>`)}
          </select></label
        >
        <div class="form-stack">
          ${!sFg.changed ? html`<div class="notice">${icon('check', 'sm')}<span>${t('contrast.alreadyPass')}</span></div>` : ''}
          ${suggestionBlock('fg', sFg, fg, bg, target)} ${suggestionBlock('bg', sBg, fg, bg, target)}
        </div>
        <p class="muted">${t('contrast.note')}</p>
      </div>
    </div>`;
  }

  function textTable() {
    const rows = Palette.textOnColors(pal());
    const cell = (ratio) => {
      const ch = Color.wcagChecks(ratio);
      return html`<td>
        <b>${Color.formatRatio(ratio)}</b> <span class="badge ${ch.aaNormal ? 'ok' : 'no'}">AA</span>
        <span class="badge ${ch.aaaNormal ? 'ok' : 'no'}">AAA</span>
        <span class="badge ${ch.aaLarge ? 'ok' : 'no'}">${t('contrast.largeShort')}</span>
      </td>`;
    };
    return html`<div class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th>${t('palette.color')}</th>
            <th>${t('palette.whiteText')}</th>
            <th>${t('palette.darkText')}</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => {
            const c = pal().colors.find((x) => x.id === r.id);
            return html`<tr>
              <td>
                <span class="color-dot" data-bg="${c.hex}"></span>${c.name} <span class="muted mono">${c.hex}</span>
              </td>
              ${cell(r.white)}${cell(r.dark)}
            </tr>`;
          })}
        </tbody>
      </table>
    </div>`;
  }

  function render() {
    const host = $('#paletteView');
    if (!host || !App.state.project) return;
    const p = pal();
    const keep =
      document.activeElement && host.contains(document.activeElement)
        ? document.activeElement.id || document.activeElement.dataset.nameId
        : null;
    const sync = App.state.syncLogoColors !== false;
    setHtml(
      host,
      html`<div class="page">
        <div class="page-inner">
          <div class="page-head">
            <div>
              <h1>${t('palette.title')}</h1>
              <p>${t('palette.subtitle')}</p>
            </div>
            <div class="btn-row">
              <button
                type="button"
                class="btn primary"
                data-action="palette-export-menu"
                aria-haspopup="menu"
                aria-expanded="false"
              >
                ${icon('download', 'sm')}${t('palette.export')}${icon('chevron-down', 'sm')}
              </button>
            </div>
          </div>
          <section class="card card-pad">
            <div class="palette-controls">
              <div class="field">
                <span>${t('palette.base')}</span>
                <div class="color-field">
                  <input
                    type="color"
                    id="pBase"
                    value="${p.base.toLowerCase()}"
                    aria-label="${t('palette.base')}"
                    ${p.colors[0].locked ? 'disabled' : ''}
                  /><input
                    id="pBaseHex"
                    class="input"
                    value="${p.base}"
                    maxlength="24"
                    spellcheck="false"
                    aria-label="${t('palette.base')} HEX"
                    ${p.colors[0].locked ? 'disabled' : ''}
                  />
                </div>
              </div>
              <div class="field">
                <span>${t('palette.scheme')}</span>
                <div class="seg" role="group" aria-label="${t('palette.scheme')}">
                  ${Palette.SCHEMES.map((s) => html`<button type="button" data-action="palette-scheme" data-scheme="${s}" aria-pressed="${p.scheme === s}" title="${t('scheme.' + s + '.desc')}">${t('scheme.' + s)}</button>`)}
                </div>
              </div>
              <div class="btn-row">
                <button type="button" class="btn" data-action="palette-regenerate">
                  ${icon('refresh', 'sm')}${t('palette.regenerate')}
                </button>
                <button type="button" class="btn" data-action="palette-random">
                  ${icon('dice', 'sm')}${t('palette.random')}
                </button>
                <button
                  type="button"
                  class="btn"
                  data-action="palette-add"
                  ${p.colors.length >= Palette.MAX_COLORS ? 'disabled' : ''}
                >
                  ${icon('plus', 'sm')}${t('palette.add')}
                </button>
              </div>
            </div>
            <div class="palette-foot">
              <p class="muted">${t('scheme.' + p.scheme + '.desc')} ${t('palette.lockHint')}</p>
              <button
                type="button"
                class="switch"
                role="switch"
                aria-checked="${sync}"
                data-action="palette-sync-toggle"
              >
                ${t('palette.syncLogo')}
              </button>
            </div>
          </section>
          <div class="swatch-grid">${p.colors.map(swatchCard)}</div>
          <section class="card card-pad section-gap">
            <div class="section-title">
              <h2>${t('contrast.title')}</h2>
              <span class="badge neutral">WCAG 2.2</span>
            </div>
            <div id="contrastBody">${contrastBody()}</div>
          </section>
          <section class="card card-pad section-gap">
            <div class="section-title"><h2>${t('palette.textOnColor')}</h2></div>
            ${textTable()}
          </section>
          <section class="card card-pad section-gap">
            <div class="section-title"><h2>${t('palette.howTitle')}</h2></div>
            <p class="muted m0">${t('palette.howBody')}</p>
          </section>
        </div>
      </div>`
    );
    if (keep) {
      const el =
        host.querySelector('#' + CSS.escape(keep)) || host.querySelector('[data-name-id="' + CSS.escape(keep) + '"]');
      if (el) el.focus();
    }
  }

  function renderContrast() {
    const host = $('#contrastBody');
    if (!host) return render();
    const active = document.activeElement && document.activeElement.id;
    setHtml(host, contrastBody());
    if (active) {
      const el = host.querySelector('#' + CSS.escape(active));
      if (el) {
        el.focus();
        if (el.setSelectionRange && el.type !== 'color') el.setSelectionRange(el.value.length, el.value.length);
      }
    }
  }

  function brandTitle() {
    return Doc.brandName(App.doc()) || App.state.project.name;
  }

  function fonts() {
    const f = Doc.fontsUsed(App.doc());
    return f.length ? f.slice(0, 2) : ['hei'];
  }

  /** 色卡卡片的 SVG（PNG 也从它栅格化） */
  function cardSvg() {
    const name = brandTitle();
    return Palette.cardSvg(pal(), {
      title: name,
      subtitle: t('palette.cardSubtitle', { scheme: t('scheme.' + pal().scheme) }),
      footer: t('palette.cardFooter', { date: UI.dom.today() })
    });
  }

  function files() {
    const base = Util.safeFileName(brandTitle(), 'brand');
    const title = t('palette.fileTitle', { name: brandTitle() });
    return {
      base,
      css: () => Palette.exportCss(pal(), { title, fonts: fonts() }),
      json: () => JSON.stringify(Palette.exportTokens(pal(), { title, fonts: fonts() }), null, 2) + '\n',
      tw4: () => Palette.exportTailwind(pal(), { version: 4, title, fonts: fonts() }),
      tw3: () => Palette.exportTailwind(pal(), { version: 3, title, fonts: fonts() })
    };
  }

  async function exportPalette(kind) {
    const f = files();
    try {
      if (kind === 'png') {
        const c = cardSvg();
        const blob = await UI.platform.svgToPngBlob(
          c.svg.replace(
            'width="' + c.width + '" height="' + c.height + '"',
            'width="' + c.width * 2 + '" height="' + c.height * 2 + '"'
          ),
          c.width * 2,
          c.height * 2,
          '#FFFFFF'
        );
        download(blob, f.base + '-palette.png');
      } else if (kind === 'svg') {
        download(new Blob([cardSvg().svg], { type: 'image/svg+xml' }), f.base + '-palette.svg');
      } else if (kind === 'css') {
        download(new Blob([f.css()], { type: 'text/css' }), f.base + '-colors.css');
      } else if (kind === 'json') {
        download(new Blob([f.json()], { type: 'application/json' }), f.base + '-tokens.json');
      } else if (kind === 'tw4') {
        download(new Blob([f.tw4()], { type: 'text/css' }), f.base + '-tailwind-theme.css');
      } else if (kind === 'tw3') {
        download(new Blob([f.tw3()], { type: 'text/javascript' }), f.base + '-tailwind.config.js');
      }
      App.toast(t('export.done'), 'success');
    } catch (e) {
      App.toast(t('export.failed', { reason: App.errorText(e) }), 'error');
    }
  }

  UI.PaletteView = { init, render, cardSvg, files, fonts, brandTitle };
})(typeof self !== 'undefined' ? self : this);
