/**
 * 点位二维码标签：按区域 / 勾选点位批量生成 A4 排版，浏览器打印（可另存为 PDF）。
 * 二维码由 lib/qrcode.js（qrcode-generator，MIT）生成，内容是点位编码本身，扫码打卡时按编码匹配。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const U = root.PatrolUtil;
  const { html, icon } = UI;
  const t = (k, p) => App.t(k, p);

  const LAYOUTS = {
    l: { cols: 2, rows: 3 },
    m: { cols: 3, rows: 4 },
    s: { cols: 4, rows: 6 }
  };
  const state = { areaId: 'all', layout: 'm', copies: 1, excluded: new Set(), chooseOpen: false };

  /**
   * 生成二维码 SVG（每行连续的深色模块合并成一段路径，打印清晰、体积小）。
   * @param {string} text
   * @returns {string}
   */
  function qrSvg(text, label) {
    const qr = root.qrcode(0, 'M');
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (!qr.isDark(r, c)) {
          c++;
          continue;
        }
        let len = 1;
        while (c + len < n && qr.isDark(r, c + len)) len++;
        d += 'M' + c + ' ' + r + 'h' + len + 'v1h-' + len + 'z';
        c += len;
      }
    }
    const q = 4;
    return (
      '<svg class="qr" xmlns="http://www.w3.org/2000/svg" viewBox="' +
      -q +
      ' ' +
      -q +
      ' ' +
      (n + q * 2) +
      ' ' +
      (n + q * 2) +
      '" role="img" aria-label="' +
      U.escapeHtml(label) +
      '"><rect x="' +
      -q +
      '" y="' +
      -q +
      '" width="' +
      (n + q * 2) +
      '" height="' +
      (n + q * 2) +
      '" fill="#fff"/><path d="' +
      d +
      '" fill="#000" shape-rendering="crispEdges"/></svg>'
    );
  }

  function label(p, area) {
    const org = App.settings.orgName;
    const hint = App.settings.labelHint || t('labels.defaultHint');
    return html`<div class="label">
      <div class="label-head">${icon('shield')}<span>${org ? org + ' · ' : ''}${t('labels.patrolPoint')}</span></div>
      <div class="label-qr">${UI.raw(qrSvg(p.code, t('labels.qrOf', { code: p.code })))}</div>
      <div class="label-text">
        <strong class="label-name">${p.name}</strong><span class="label-code">${p.code}</span
        ><span class="label-area">${[area ? area.name : '', p.location].filter(Boolean).join(' · ')}</span
        ><span class="label-hint">${hint}</span>
      </div>
    </div>`;
  }

  App.view('labels', {
    title: () => t('labels.title'),
    async render() {
      const m = await App.svc.baseMaps();
      if (!m.points.length)
        return UI.empty(
          'qr',
          t('labels.emptyTitle'),
          t('labels.emptyDesc'),
          html`<a class="btn btn-primary" href="#/setup/points">${t('point.add')}</a>`
        );
      await UI.loadScript('lib/qrcode.js', 'qrcode');
      const inArea = U.sortBy(m.points, (p) => p.code).filter(
        (p) => state.areaId === 'all' || p.areaId === state.areaId
      );
      const chosen = inArea.filter((p) => !state.excluded.has(p.id));
      const copies = [];
      for (const p of chosen) for (let i = 0; i < state.copies; i++) copies.push(p);
      const lay = LAYOUTS[state.layout];
      const per = lay.cols * lay.rows;
      const pages = [];
      for (let i = 0; i < copies.length; i += per) pages.push(copies.slice(i, i + per));
      const sel = (v, cur) => UI.raw(String(v) === String(cur) ? 'selected' : '');
      return html`<div class="no-print">
          <div class="page-actions">
            <a class="btn btn-ghost btn-sm" href="#/setup/points">${icon('chevron-left')}${t('common.back')}</a>
          </div>
          <div class="toolbar">
            <label class="field-inline"
              ><span>${t('labels.area')}</span
              ><select data-change="labels:area">
                <option value="all">${t('ticket.allAreas')}</option>
                ${m.areas.map((a) => html`<option value="${a.id}" ${sel(a.id, state.areaId)}>${a.name}</option>`)}
              </select></label
            >
            <label class="field-inline"
              ><span>${t('labels.layout')}</span
              ><select data-change="labels:layout">
                ${Object.keys(LAYOUTS).map(
                  (k) =>
                    html`<option value="${k}" ${sel(k, state.layout)}>
                      ${t('labels.layout.' + k, { n: LAYOUTS[k].cols * LAYOUTS[k].rows })}
                    </option>`
                )}
              </select></label
            >
            <label class="field-inline"
              ><span>${t('labels.copies')}</span
              ><select data-change="labels:copies">
                ${[1, 2, 3, 4].map((n) => html`<option value="${n}" ${sel(n, state.copies)}>${n}</option>`)}
              </select></label
            >
            <button
              type="button"
              class="btn btn-primary"
              data-action="labels:print"
              ${UI.raw(copies.length ? '' : 'disabled')}
            >
              ${icon('print')}${t('labels.print')}
            </button>
          </div>
          <details class="card details" ${UI.raw(state.chooseOpen ? 'open' : '')}>
            <summary>${t('labels.choose', { n: chosen.length, total: inArea.length })}</summary>
            <div class="check-grid">
              ${inArea.map(
                (p) =>
                  html`<label class="check"
                    ><input
                      type="checkbox"
                      data-change="labels:toggle"
                      value="${p.id}"
                      ${UI.raw(state.excluded.has(p.id) ? '' : 'checked')}
                    /><span><code>${p.code}</code> ${p.name}</span></label
                  >`
              )}
            </div>
            <div class="row-actions">
              <button type="button" class="btn btn-ghost btn-sm" data-action="labels:all">
                ${t('labels.selectAll')}</button
              ><button type="button" class="btn btn-ghost btn-sm" data-action="labels:none">
                ${t('labels.selectNone')}
              </button>
            </div>
          </details>
          <p class="muted small">
            ${t('labels.summary', { labels: copies.length, pages: pages.length })} ${t('labels.printHint')}
          </p>
        </div>
        <div class="sheets layout-${state.layout}" aria-label="${t('labels.preview')}">
          ${pages.map(
            (pg, i) =>
              html`<section class="sheet" aria-label="${t('labels.page', { n: i + 1, total: pages.length })}">
                <div class="sheet-grid">${pg.map((p) => label(p, m.areasById.get(p.areaId)))}</div>
              </section>`
          )}
        </div>`;
    }
  });

  App.on({
    'labels:area': (el) => {
      state.areaId = el.value;
      App.refresh();
    },
    'labels:layout': (el) => {
      state.layout = LAYOUTS[el.value] ? el.value : 'm';
      App.refresh();
    },
    'labels:copies': (el) => {
      state.copies = Math.min(4, Math.max(1, Number(el.value) || 1));
      App.refresh();
    },
    'labels:toggle': (el) => {
      state.chooseOpen = true;
      if (el.checked) state.excluded.delete(el.value);
      else state.excluded.add(el.value);
      App.refresh();
    },
    'labels:all': () => {
      state.chooseOpen = true;
      state.excluded.clear();
      App.refresh();
    },
    'labels:none': async () => {
      const m = await App.svc.baseMaps();
      state.chooseOpen = true;
      for (const p of m.points) state.excluded.add(p.id);
      App.refresh();
    },
    'labels:print': () => window.print()
  });

  root.PatrolLabels = { qrSvg };
})(typeof self !== 'undefined' ? self : this);
