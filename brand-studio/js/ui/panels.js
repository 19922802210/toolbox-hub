/* 品牌设计生成器 · 左右面板：图层（拖动排序、重命名、锁定、显隐）、属性（数值与画布双向同步）、插入（图形与图标库）、模板 */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { Doc, Color, Fonts, Icons, Templates, Svg, Util } = BS;
  const { $, $$, html, raw, icon, setHtml, debounce, svgDataUrl } = UI.dom;

  let App;
  let t;
  const expanded = new Set();
  let layersSig = '';
  let propsSig = '';
  let iconQuery = '';
  let iconCat = 'all';
  const tplState = { brand: '', slogan: '', useCurrent: false, sig: '' };
  let layerDrag = null;

  const TYPE_ICON = {
    rect: 'rect',
    ellipse: 'ellipse',
    polygon: 'polygon',
    star: 'star',
    line: 'line',
    path: 'shapes',
    text: 'text',
    arctext: 'arctext',
    group: 'group'
  };

  function init(app) {
    App = app;
    t = app.t;
    const layers = $('#layersPanel');
    const props = $('#propsPanel');
    props.addEventListener('input', (e) => onField(e, true));
    props.addEventListener('change', (e) => onField(e, false));
    props.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('input.input')) e.target.blur();
    });
    layers.addEventListener('dblclick', (e) => {
      const row = e.target.closest('.layer-main');
      if (row) startRename(row.dataset.id);
    });
    layers.addEventListener('keydown', onLayerKey);
    layers.addEventListener('pointerdown', onLayerPointerDown);
    $('#insertPanel').addEventListener('input', (e) => {
      if (e.target.id === 'iconSearch') {
        iconQuery = e.target.value;
        renderIconGrid();
      }
    });
    const tplPanel = $('#templatesPanel');
    const refreshTpl = debounce(() => renderTemplateGrid(), 250);
    tplPanel.addEventListener('input', (e) => {
      if (e.target.id === 'tplBrand') {
        tplState.brand = e.target.value;
        refreshTpl();
      } else if (e.target.id === 'tplSlogan') {
        tplState.slogan = e.target.value;
        refreshTpl();
      }
    });
    tplPanel.addEventListener('change', (e) => {
      if (e.target.id === 'tplUseCurrent') {
        tplState.useCurrent = e.target.checked;
        renderTemplateGrid();
      }
    });

    App.registerActions({
      'layer-select': (el, e) => {
        const id = el.dataset.id;
        const parent = Doc.parentIdOf(App.doc(), id);
        App.state.scope = parent;
        if (e.shiftKey || e.metaKey || e.ctrlKey) {
          const cur = App.state.selection.filter((x) => Doc.parentIdOf(App.doc(), x) === parent);
          App.setSelection(cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat(id));
        } else App.setSelection([id]);
      },
      'layer-toggle': (el) => {
        const id = el.dataset.id;
        if (expanded.has(id)) expanded.delete(id);
        else expanded.add(id);
        layersSig = '';
        renderLayers();
      },
      'layer-hide': (el) => {
        const x = Doc.get(App.doc(), el.dataset.id);
        if (!x) return;
        x.hidden = !x.hidden;
        if (x.hidden) App.state.selection = App.state.selection.filter((s) => s !== x.id);
        App.commit(x.hidden ? 'hide' : 'show');
      },
      'layer-lock': (el) => {
        const x = Doc.get(App.doc(), el.dataset.id);
        if (!x) return;
        x.locked = !x.locked;
        App.commit(x.locked ? 'lock' : 'unlock');
      },
      'layer-rename': (el) => startRename(el.dataset.id),
      'prop-set': (el) => applyField(el.dataset.f, el.dataset.value, false),
      'swatch-apply': (el) => applyField(el.dataset.f, el.dataset.hex, false),
      'shadow-toggle': () => {
        const sel = App.selectedElements();
        const on = !(sel[0] && sel[0].shadow.enabled);
        sel.forEach((x) => (x.shadow.enabled = on));
        App.commit('shadow');
      },
      'ratio-lock': () => {
        App.state.lockRatio = !App.state.lockRatio;
        propsSig = '';
        renderProps();
      },
      'replace-icon': () => openIconPicker(),
      'pick-icon': (el) => {
        const sel = App.selectedElements();
        if (sel.length === 1 && Doc.swapIcon(sel[0], el.dataset.icon)) {
          UI.dialogs.close('iconPicker');
          App.commit('replaceIcon');
        }
      },
      'edit-text': () => {
        const sel = App.selectedElements();
        if (sel.length === 1) UI.Canvas.openTextEditor(sel[0].id);
      },
      'enter-group': () => {
        const sel = App.selectedElements();
        if (sel.length === 1 && sel[0].type === 'group') {
          App.state.scope = sel[0].id;
          App.setSelection(sel[0].children.length ? [sel[0].children[sel[0].children.length - 1].id] : []);
        }
      },
      'insert-shape': (el) => App.insertShape(el.dataset.type),
      'insert-icon': (el) => App.insertIcon(el.dataset.icon),
      'icon-cat': (el) => {
        iconCat = el.dataset.cat;
        renderInsert();
      },
      'apply-template': (el) =>
        App.applyTemplate(el.dataset.template, {
          brand: tplState.brand,
          slogan: tplState.slogan || undefined,
          useCurrentPalette: tplState.useCurrent
        }),
      'replace-brand-text': () => App.replaceBrandText(tplState.brand, tplState.slogan)
    });
  }

  function onLanguage() {
    layersSig = '';
    propsSig = '';
    tplState.sig = '';
    renderAll();
  }

  function renderAll() {
    renderLayers();
    renderProps();
    renderInsert();
    renderTemplates();
  }

  // ---------- 图层 ----------

  function rowsFor(list, depth, out) {
    for (let i = list.length - 1; i >= 0; i--) {
      const el = list[i];
      out.push({ el, depth });
      if (el.type === 'group' && expanded.has(el.id)) rowsFor(el.children, depth + 1, out);
    }
    return out;
  }

  function renderLayers() {
    const host = $('#layersPanel');
    if (!host || !App.state.project) return;
    const d = App.doc();
    const rows = rowsFor(d.elements, 0, []);
    const sel = new Set(App.state.selection);
    const sig = JSON.stringify([
      rows.map((r) => [r.el.id, r.el.name, r.el.hidden, r.el.locked, r.depth, r.el.type]),
      Array.from(sel),
      App.state.scope,
      App.state.lang
    ]);
    if (sig === layersSig) return;
    layersSig = sig;
    if (!rows.length) {
      setHtml(
        host,
        html`<div class="state">
          <div class="state-icon">${icon('layers')}</div>
          <h3>${t('layers.emptyTitle')}</h3>
          <p class="m0">${t('layers.emptyBody')}</p>
        </div>`
      );
      return;
    }
    setHtml(
      host,
      html`<ul class="layer-list" role="tree" aria-label="${t('layers.title')}" aria-multiselectable="true">
        ${rows.map(({ el, depth }) => {
          const isSel = sel.has(el.id);
          const cls = [
            'layer-row',
            isSel ? 'is-selected' : '',
            el.hidden ? 'is-hidden' : '',
            el.hidden || el.locked ? 'has-state' : ''
          ].join(' ');
          return html`<li
            class="${cls}"
            role="treeitem"
            aria-selected="${isSel}"
            ${el.type === 'group' ? html`aria-expanded="${expanded.has(el.id)}"` : ''}
            data-layer="${el.id}"
            data-depth="${depth}"
          >
            <span class="layer-grip" data-id="${el.id}" title="${t('layers.drag')}" aria-hidden="true"
              >${icon('grip', 'sm')}</span
            >
            ${
              el.type === 'group'
                ? html`<button
                    type="button"
                    class="layer-expander"
                    data-action="layer-toggle"
                    data-id="${el.id}"
                    aria-label="${expanded.has(el.id) ? t('layers.collapse') : t('layers.expand')}"
                  >
                    ${icon(expanded.has(el.id) ? 'chevron-down' : 'chevron-right', 'sm')}
                  </button>`
                : html`<span class="layer-spacer"></span>`
            }
            <button
              type="button"
              class="layer-main"
              data-action="layer-select"
              data-id="${el.id}"
              title="${t('layers.renameHint')}"
            >
              ${icon(TYPE_ICON[el.type], 'sm')}<span class="name"
                >${el.name || Doc.typeName(el.type, App.state.lang)}</span
              >
            </button>
            <span class="layer-tools">
              <button
                type="button"
                class="icon-btn sm"
                data-action="layer-hide"
                data-id="${el.id}"
                aria-pressed="${el.hidden}"
                aria-label="${el.hidden ? t('layers.show') : t('layers.hide')}"
                title="${el.hidden ? t('layers.show') : t('layers.hide')}"
              >
                ${icon(el.hidden ? 'eye-off' : 'eye', 'sm')}
              </button>
              <button
                type="button"
                class="icon-btn sm"
                data-action="layer-lock"
                data-id="${el.id}"
                aria-pressed="${el.locked}"
                aria-label="${el.locked ? t('layers.unlock') : t('layers.lock')}"
                title="${el.locked ? t('layers.unlock') : t('layers.lock')}"
              >
                ${icon(el.locked ? 'lock' : 'unlock', 'sm')}
              </button>
            </span>
          </li>`;
        })}
      </ul>`
    );
    $$('.layer-row', host).forEach((li) => li.style.setProperty('--depth', li.dataset.depth));
  }

  function startRename(id) {
    const host = $('#layersPanel');
    const btn = host.querySelector('.layer-main[data-id="' + CSS.escape(id) + '"]');
    const el = Doc.get(App.doc(), id);
    if (!btn || !el) return;
    const input = document.createElement('input');
    input.className = 'input layer-rename';
    input.value = el.name;
    input.maxLength = Doc.LIMITS.maxName;
    input.setAttribute('aria-label', t('layers.rename'));
    btn.replaceWith(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (keep) => {
      if (done) return;
      done = true;
      const v = input.value.trim();
      if (keep && v && v !== el.name) {
        el.name = v.slice(0, Doc.LIMITS.maxName);
        layersSig = '';
        App.commit('rename');
      } else {
        layersSig = '';
        renderLayers();
      }
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
  }

  function onLayerKey(e) {
    const btn = e.target.closest('.layer-main');
    if (!btn) return;
    if (e.key === 'F2') {
      e.preventDefault();
      startRename(btn.dataset.id);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const all = $$('.layer-main', $('#layersPanel'));
      const i = all.indexOf(btn);
      const next = all[i + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) {
        next.focus();
        next.click();
      }
    }
  }

  /** 图层拖动排序：只在同一父级内移动；用指针事件实现，触屏也能用 */
  function onLayerPointerDown(e) {
    const grip = e.target.closest('.layer-grip');
    if (!grip) return;
    e.preventDefault();
    const id = grip.dataset.id;
    const d = App.doc();
    const f = Doc.find(d, id);
    if (!f) return;
    const row = grip.closest('.layer-row');
    row.classList.add('is-dragging');
    layerDrag = { id, parent: f.parent ? f.parent.id : null, row, target: null, before: true };
    grip.setPointerCapture(e.pointerId);
    const move = (ev) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      const over = el && el.closest('.layer-row');
      $$('.layer-row', $('#layersPanel')).forEach((r) => r.classList.remove('drop-before', 'drop-after'));
      layerDrag.target = null;
      if (!over || over === row) return;
      const oid = over.dataset.layer;
      if (Doc.parentIdOf(d, oid) !== layerDrag.parent) return;
      const r = over.getBoundingClientRect();
      layerDrag.before = ev.clientY < r.top + r.height / 2;
      layerDrag.target = oid;
      over.classList.add(layerDrag.before ? 'drop-before' : 'drop-after');
    };
    const up = () => {
      grip.removeEventListener('pointermove', move);
      grip.removeEventListener('pointerup', up);
      grip.removeEventListener('pointercancel', up);
      const st = layerDrag;
      layerDrag = null;
      row.classList.remove('is-dragging');
      if (!st || !st.target) {
        layersSig = '';
        renderLayers();
        return;
      }
      // 图层列表是倒序显示的：显示在「上方」= 数组里更靠后
      const list = Doc.listOf(d, st.parent);
      const from = list.findIndex((x) => x.id === st.id);
      let to = list.findIndex((x) => x.id === st.target);
      if (st.before) to += 1;
      if (from < to) to -= 1;
      Doc.moveWithin(d, st.id, to);
      layersSig = '';
      App.commit('reorder');
    };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', up);
  }

  // ---------- 属性 ----------

  function numField(f, label, opts) {
    const o = opts || {};
    // 有前缀（X / Y / W / H / °）时标题只给读屏软件，界面更紧凑
    return html`<label class="field"
      ><span class="${o.prefix ? 'sr-only' : ''}">${label}</span
      ><span class="num-wrap"
        >${o.prefix ? html`<b aria-hidden="true">${o.prefixIcon ? icon(o.prefixIcon) : o.prefix}</b>` : ''}<input
          class="input ${o.prefix ? 'num' : 'num plain'}"
          type="number"
          inputmode="decimal"
          data-f="${f}"
          step="${o.step || 1}"
          ${o.min !== undefined ? html`min="${o.min}"` : ''}
          ${o.max !== undefined ? html`max="${o.max}"` : ''}
          ${o.disabled ? 'disabled' : ''}
          aria-label="${label}"
          title="${label}" /></span
    ></label>`;
  }

  function swatches(f) {
    const p = App.state.project.palette;
    const list = p.colors
      .map((c) => ({ hex: c.hex, name: c.name }))
      .concat([
        { hex: '#FFFFFF', name: t('color.white') },
        { hex: '#111827', name: t('color.black') }
      ]);
    return html`<div class="swatch-row" role="group" aria-label="${t('props.brandColors')}">
      ${list.map(
        (c) =>
          html`<button
            type="button"
            class="swatch-btn"
            data-action="swatch-apply"
            data-f="${f}"
            data-hex="${c.hex}"
            data-bg="${c.hex}"
            title="${c.name} ${c.hex}"
            aria-label="${c.name} ${c.hex}"
          ></button>`
      )}
    </div>`;
  }

  function colorField(f, label) {
    return html`<div class="field">
      <span>${label}</span>
      <div class="color-field">
        <input type="color" data-f="${f}" aria-label="${label}" /><input
          class="input"
          data-f="${f}"
          data-hex
          maxlength="24"
          spellcheck="false"
          aria-label="${label} HEX"
        />
      </div>
      ${swatches(f)}
    </div>`;
  }

  function seg(f, options, current, extraAction) {
    return html`<div class="seg block" role="group">
      ${options.map(
        ([v, label, ic]) =>
          html`<button
            type="button"
            data-action="${extraAction || 'prop-set'}"
            data-f="${f}"
            data-value="${v}"
            aria-pressed="${String(current) === String(v)}"
            title="${label}"
          >
            ${ic ? icon(ic, 'sm') : label}
          </button>`
      )}
    </div>`;
  }

  function selectField(f, label, options) {
    return html`<label class="field"
      ><span>${label}</span
      ><select class="select" data-f="${f}" aria-label="${label}">
        ${options.map(([v, l]) => html`<option value="${v}">${l}</option>`)}
      </select></label
    >`;
  }

  function rangeField(f, label, min, max, step) {
    return html`<div class="field">
      <span>${label}</span>
      <div class="range-row">
        <input type="range" data-f="${f}" min="${min}" max="${max}" step="${step || 1}" aria-label="${label}" /><input
          class="input num"
          type="number"
          data-f="${f}"
          min="${min}"
          max="${max}"
          step="${step || 1}"
          aria-label="${label}"
        />
      </div>
    </div>`;
  }

  function arrangeButtons(sel) {
    const one = sel.length === 1;
    const canGroup = sel.length > 1;
    const isGroup = one && sel[0].type === 'group';
    return html`<div class="icon-row">
      <button
        type="button"
        class="icon-btn"
        data-action="arrange"
        data-op="top"
        title="${t('arrange.top')}"
        aria-label="${t('arrange.top')}"
      >
        ${icon('to-front')}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="arrange"
        data-op="up"
        title="${t('arrange.up')}"
        aria-label="${t('arrange.up')}"
      >
        ${icon('forward')}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="arrange"
        data-op="down"
        title="${t('arrange.down')}"
        aria-label="${t('arrange.down')}"
      >
        ${icon('backward')}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="arrange"
        data-op="bottom"
        title="${t('arrange.bottom')}"
        aria-label="${t('arrange.bottom')}"
      >
        ${icon('to-back')}
      </button>
      ${canGroup ? html`<button type="button" class="icon-btn" data-action="group" title="${t('arrange.group')}" aria-label="${t('arrange.group')}">${icon('group')}</button>` : ''}
      ${isGroup ? html`<button type="button" class="icon-btn" data-action="ungroup" title="${t('arrange.ungroup')}" aria-label="${t('arrange.ungroup')}">${icon('ungroup')}</button>` : ''}
      <button
        type="button"
        class="icon-btn"
        data-action="duplicate"
        title="${t('arrange.duplicate')}"
        aria-label="${t('arrange.duplicate')}"
      >
        ${icon('duplicate')}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="toggle-lock"
        title="${t('layers.lock')}"
        aria-label="${t('layers.lock')}"
        aria-pressed="${sel.every((x) => x.locked)}"
      >
        ${icon('lock')}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="toggle-hide"
        title="${t('layers.hide')}"
        aria-label="${t('layers.hide')}"
        aria-pressed="${sel.every((x) => x.hidden)}"
      >
        ${icon('eye-off')}
      </button>
      <button
        type="button"
        class="icon-btn"
        data-action="delete"
        title="${t('arrange.delete')}"
        aria-label="${t('arrange.delete')}"
      >
        ${icon('trash')}
      </button>
    </div>`;
  }

  function alignButtons(multi) {
    const items = [
      ['left', 'align-left'],
      ['hcenter', 'align-hcenter'],
      ['right', 'align-right'],
      ['top', 'align-top'],
      ['vcenter', 'align-vcenter'],
      ['bottom', 'align-bottom']
    ];
    return html`<div class="icon-row">
        ${items.map(([m, ic]) => html`<button type="button" class="icon-btn" data-action="align" data-mode="${m}" title="${t('align.' + m)}" aria-label="${t('align.' + m)}">${icon(ic)}</button>`)}
        ${
          multi
            ? html`<button
                  type="button"
                  class="icon-btn"
                  data-action="distribute"
                  data-axis="h"
                  title="${t('align.distH')}"
                  aria-label="${t('align.distH')}"
                >
                  ${icon('dist-h')}
                </button>
                <button
                  type="button"
                  class="icon-btn"
                  data-action="distribute"
                  data-axis="v"
                  title="${t('align.distV')}"
                  aria-label="${t('align.distV')}"
                >
                  ${icon('dist-v')}
                </button>`
            : ''
        }
      </div>
      <p class="muted m0">${multi ? t('align.hintMulti') : t('align.hintSingle')}</p>`;
  }

  function fillSection(el) {
    const ft = el.fill.type;
    return html`<section class="panel-section">
      <h3>${t('props.fill')}</h3>
      <div class="stack">
        ${seg(
          'fill.type',
          [
            ['none', t('fill.none')],
            ['solid', t('fill.solid')],
            ['linear', t('fill.linear')]
          ],
          ft
        )}
        ${ft !== 'none' ? colorField('fill.color', ft === 'linear' ? t('fill.from') : t('fill.color')) : ''}
        ${ft === 'linear' ? html`${colorField('fill.color2', t('fill.to'))}${rangeField('fill.angle', t('fill.angle'), 0, 359)}` : ''}
      </div>
    </section>`;
  }

  function strokeSection(el) {
    return html`<section class="panel-section">
      <h3>${t('props.stroke')}</h3>
      <div class="stack">
        <div class="grid-2">
          ${numField('stroke.width', t('stroke.width'), { min: 0, max: 500, step: 0.5 })}${selectField(
            'stroke.dash',
            t('stroke.dash'),
            [
              ['solid', t('stroke.solid')],
              ['dashed', t('stroke.dashed')],
              ['dotted', t('stroke.dotted')]
            ]
          )}
        </div>
        ${el.stroke.width > 0 || el.type === 'line' ? colorField('stroke.color', t('stroke.color')) : html`<p class="muted m0">${t('stroke.hint')}</p>`}
      </div>
    </section>`;
  }

  function effectSection(el) {
    const sh = el.shadow;
    return html`<section class="panel-section">
      <h3>${t('props.effects')}</h3>
      <div class="stack">
        ${rangeField('opacity', t('props.opacity'), 0, 100)}
        ${
          el.type === 'group'
            ? ''
            : html`<button
                  type="button"
                  class="switch"
                  role="switch"
                  aria-checked="${sh.enabled}"
                  data-action="shadow-toggle"
                >
                  ${t('shadow.enable')}
                </button>
                ${
                  sh.enabled
                    ? html`${colorField('shadow.color', t('shadow.color'))}
                        ${rangeField('shadow.opacity', t('shadow.opacity'), 0, 100)}
                        <div class="grid-3">
                          ${numField('shadow.blur', t('shadow.blur'), { min: 0, max: 200 })}${numField('shadow.dx', t('shadow.dx'), { min: -500, max: 500 })}${numField('shadow.dy', t('shadow.dy'), { min: -500, max: 500 })}
                        </div>`
                    : ''
                }`
        }
      </div>
    </section>`;
  }

  function typeSection(el) {
    switch (el.type) {
      case 'text':
      case 'arctext': {
        const tx = el.text;
        return html`<section class="panel-section">
          <h3>${el.type === 'arctext' ? t('props.arcText') : t('props.text')}</h3>
          <div class="stack">
            <label class="field"
              ><span>${t('text.content')}</span
              ><textarea
                class="textarea"
                data-f="text.content"
                rows="2"
                maxlength="${Doc.LIMITS.maxText}"
                aria-label="${t('text.content')}"
              ></textarea>
            </label>
            ${selectField(
              'text.family',
              t('text.family'),
              Fonts.FAMILIES.map((f) => [f.id, App.state.lang === 'en' ? f.en : f.zh])
            )}
            <div class="grid-2">
              ${numField('text.size', t('text.size'), { min: 1, max: 2000, step: 1 })}${selectField(
                'text.weight',
                t('text.weight'),
                Fonts.WEIGHTS.map((w) => [w, t('weight.' + w)])
              )}
            </div>
            <div class="grid-2">
              ${numField('text.letterSpacing', t('text.letterSpacing'), { min: -200, max: 1000, step: 0.5 })}${el.type === 'text' ? numField('text.lineHeight', t('text.lineHeight'), { min: 0.6, max: 3, step: 0.05 }) : ''}
            </div>
            ${
              el.type === 'text'
                ? seg(
                    'text.align',
                    [
                      ['left', t('text.alignLeft'), 'align-left'],
                      ['center', t('text.alignCenter'), 'align-hcenter'],
                      ['right', t('text.alignRight'), 'align-right']
                    ],
                    tx.align
                  )
                : seg(
                    'arc.position',
                    [
                      ['top', t('arc.top')],
                      ['bottom', t('arc.bottom')]
                    ],
                    el.arc.position
                  )
            }
            ${el.role ? html`<p class="muted m0">${t('text.roleHint', { role: t('role.' + el.role) })}</p>` : ''}
            <button type="button" class="btn sm" data-action="edit-text">
              ${icon('edit', 'sm')}${t('text.editOnCanvas')}
            </button>
          </div>
        </section>`;
      }
      case 'rect':
        return html`<section class="panel-section">
          <h3>${t('props.shape')}</h3>
          <div class="stack">${numField('radius', t('shape.radius'), { min: 0, max: 10000 })}</div>
        </section>`;
      case 'polygon':
        return html`<section class="panel-section">
          <h3>${t('props.shape')}</h3>
          <div class="stack">${rangeField('sides', t('shape.sides'), 3, 12)}</div>
        </section>`;
      case 'star':
        return html`<section class="panel-section">
          <h3>${t('props.shape')}</h3>
          <div class="stack">
            ${rangeField('points', t('shape.points'), 3, 24)}${rangeField('innerRatio', t('shape.innerRatio'), 10, 95)}
          </div>
        </section>`;
      case 'path': {
        const ic = Icons.get(el.iconId);
        return html`<section class="panel-section">
          <h3>${t('props.icon')}</h3>
          <div class="stack">
            <p class="muted m0">${ic ? (App.state.lang === 'en' ? ic.en : ic.zh) : t('props.customPath')}</p>
            <button type="button" class="btn sm" data-action="replace-icon">
              ${icon('replace', 'sm')}${t('props.replaceIcon')}
            </button>
          </div>
        </section>`;
      }
      default:
        return '';
    }
  }

  function geometrySection(el, single) {
    const isText = el && el.type === 'text';
    const isLine = el && el.type === 'line';
    const isArc = el && el.type === 'arctext';
    return html`<section class="panel-section">
      <h3>
        ${t('props.geometry')}
        ${
          single && !isText && !isArc && !isLine
            ? html`<button
                type="button"
                class="icon-btn sm"
                data-action="ratio-lock"
                aria-pressed="${!!App.state.lockRatio}"
                title="${t('props.lockRatio')}"
                aria-label="${t('props.lockRatio')}"
              >
                ${icon(App.state.lockRatio ? 'lock' : 'unlock', 'sm')}
              </button>`
            : ''
        }
      </h3>
      <div class="stack">
        <div class="grid-2">
          ${numField('x', 'X', { prefix: 'X', step: 1 })}${numField('y', 'Y', { prefix: 'Y', step: 1 })}
        </div>
        <div class="grid-2">
          ${numField('w', t('props.width'), { prefix: 'W', min: 1, disabled: isText })}${numField('h', t('props.height'), { prefix: 'H', min: 1, disabled: isText || isLine || isArc })}
        </div>
        ${single ? html`<div class="grid-2">${numField('rotation', t('props.rotation'), { prefix: '↻', prefixIcon: 'rotate', step: 1, min: -360, max: 360 })}<span></span></div>` : ''}
        ${isText ? html`<p class="muted m0">${t('props.textSizeHint')}</p>` : ''}
      </div>
    </section>`;
  }

  function docSection() {
    const d = App.doc();
    const meta = App.state.project.meta;
    const s = App.state.settings;
    return html` <div class="prop-head">
        <span class="type-chip">${icon('image')}</span>
        <div>
          <b>${t('props.canvas')}</b>
          <div class="muted">${d.width} × ${d.height}px</div>
        </div>
      </div>
      <section class="panel-section">
        <h3>${t('props.canvasSize')}</h3>
        <div class="stack">
          ${selectField('doc.preset', t('props.preset'), Doc.PRESETS.map((p) => [p.id, t('preset.' + p.id) + ' · ' + p.w + '×' + p.h]).concat([['custom', t('preset.custom')]]))}
          <div class="grid-2">
            ${numField('doc.width', t('props.width'), { prefix: 'W', min: Doc.LIMITS.minCanvas, max: Doc.LIMITS.maxCanvas })}${numField('doc.height', t('props.height'), { prefix: 'H', min: Doc.LIMITS.minCanvas, max: Doc.LIMITS.maxCanvas })}
          </div>
          <button
            type="button"
            class="switch"
            role="switch"
            aria-checked="${!!d.background}"
            data-action="doc-bg-toggle"
          >
            ${t('props.background')}
          </button>
          ${d.background ? colorField('doc.background', t('props.backgroundColor')) : html`<p class="muted m0">${t('props.transparentHint')}</p>`}
          <button
            type="button"
            class="switch"
            role="switch"
            aria-checked="${!!meta.cropPreview}"
            data-action="toggle-crop"
          >
            ${t('props.cropPreview')}
          </button>
        </div>
      </section>
      <section class="panel-section">
        <h3>${t('props.guides')}</h3>
        <div class="stack">
          <button
            type="button"
            class="switch"
            role="switch"
            aria-checked="${s.showGrid}"
            data-action="toggle-setting"
            data-key="showGrid"
          >
            ${t('props.showGrid')}
          </button>
          <button
            type="button"
            class="switch"
            role="switch"
            aria-checked="${s.snapGrid}"
            data-action="toggle-setting"
            data-key="snapGrid"
          >
            ${t('props.snapGrid')}
          </button>
          ${selectField(
            'settings.gridSize',
            t('props.gridSize'),
            [4, 8, 10, 16, 20, 32, 50].map((g) => [g, g + ' px'])
          )}
          <button
            type="button"
            class="switch"
            role="switch"
            aria-checked="${s.snapObjects}"
            data-action="toggle-setting"
            data-key="snapObjects"
          >
            ${t('props.snapObjects')}
          </button>
          <button
            type="button"
            class="switch"
            role="switch"
            aria-checked="${s.showSafeArea}"
            data-action="toggle-setting"
            data-key="showSafeArea"
          >
            ${t('props.safeArea')}
          </button>
          ${s.showSafeArea ? rangeField('settings.safeMargin', t('props.safeMargin'), 0, 30) : ''}
        </div>
      </section>
      <section class="panel-section">
        <h3>${t('props.tips')}</h3>
        <p class="muted m0">${t('props.tipsBody')}</p>
      </section>`;
  }

  function renderProps() {
    const host = $('#propsPanel');
    if (!host || !App.state.project) return;
    const sel = App.selectedElements();
    const el = sel[0];
    const sig = JSON.stringify([
      sel.map((x) => [
        x.id,
        x.type,
        x.fill.type,
        x.shadow.enabled,
        x.stroke.width > 0,
        x.locked,
        x.hidden,
        x.role,
        x.iconId,
        x.type === 'text' ? x.text.align : '',
        x.arc ? x.arc.position : ''
      ]),
      App.state.lang,
      App.state.lockRatio,
      sel.length
        ? ''
        : [
            App.doc().background ? 1 : 0,
            App.state.project.meta.cropPreview,
            App.state.settings,
            App.doc().width,
            App.doc().height
          ],
      App.state.project.palette.colors.map((c) => c.hex)
    ]);
    if (sig !== propsSig) {
      propsSig = sig;
      let body;
      if (!sel.length) body = docSection();
      else if (sel.length === 1) {
        body = html` <div class="prop-head">
            <span class="type-chip">${icon(TYPE_ICON[el.type])}</span
            ><input class="input" data-f="name" maxlength="${Doc.LIMITS.maxName}" aria-label="${t('props.name')}" />
          </div>
          ${
            el.locked
              ? html`<div class="panel-section">
                  <div class="notice">${icon('lock', 'sm')}<span>${t('props.lockedHint')}</span></div>
                </div>`
              : ''
          }
          ${geometrySection(el, el.type !== 'group')} ${typeSection(el)}
          ${
            el.type === 'group'
              ? html`<section class="panel-section">
                  <h3>${t('props.group')}</h3>
                  <div class="stack">
                    <p class="muted m0">${t('props.groupHint', { n: el.children.length })}</p>
                    <div class="btn-row">
                      <button type="button" class="btn sm" data-action="enter-group">
                        ${icon('enter', 'sm')}${t('props.enterGroup')}</button
                      ><button type="button" class="btn sm" data-action="ungroup">
                        ${icon('ungroup', 'sm')}${t('arrange.ungroup')}
                      </button>
                    </div>
                  </div>
                </section>`
              : html`${fillSection(el)}${strokeSection(el)}`
          }
          ${effectSection(el)}
          <section class="panel-section">
            <h3>${t('props.alignCanvas')}</h3>
            ${alignButtons(false)}
          </section>
          <section class="panel-section">
            <h3>${t('props.arrange')}</h3>
            ${arrangeButtons(sel)}
          </section>`;
      } else {
        const anyFill = sel.some((x) => x.type !== 'group' && x.fill.type !== 'none');
        body = html` <div class="prop-head">
            <span class="type-chip">${icon('group')}</span>
            <div>
              <b>${t('props.multi', { n: sel.length })}</b>
              <div class="muted">${t('props.multiHint')}</div>
            </div>
          </div>
          ${geometrySection(null, false)}
          <section class="panel-section">
            <h3>${t('props.alignDistribute')}</h3>
            ${alignButtons(true)}
          </section>
          <section class="panel-section">
            <h3>${t('props.batchStyle')}</h3>
            <div class="stack">
              ${anyFill ? colorField('fill.color', t('fill.color')) : ''}
              ${rangeField('opacity', t('props.opacity'), 0, 100)}
            </div>
          </section>
          <section class="panel-section">
            <h3>${t('props.arrange')}</h3>
            ${arrangeButtons(sel)}
          </section>`;
      }
      setHtml(host, body);
    }
    syncValues(host, sel);
  }

  /** 把当前值写进输入框（跳过正在输入的那个），实现画布 → 面板同步 */
  function syncValues(host, sel) {
    const el = sel[0];
    const d = App.doc();
    const box = sel.length === 1 && el.type !== 'group' ? el : sel.length ? Doc.boundsOf(sel) : null;
    const get = (f) => {
      if (f.startsWith('doc.')) {
        if (f === 'doc.width') return d.width;
        if (f === 'doc.height') return d.height;
        if (f === 'doc.background') return d.background || '#FFFFFF';
        if (f === 'doc.preset') return App.state.project.meta.preset || 'custom';
      }
      if (f.startsWith('settings.')) {
        const k = f.slice(9);
        return k === 'safeMargin' ? Math.round(App.state.settings.safeMargin * 100) : App.state.settings[k];
      }
      if (!el) return '';
      switch (f) {
        case 'x':
          return Util.round(box.x, 1);
        case 'y':
          return Util.round(box.y, 1);
        case 'w':
          return Util.round(box.w, 1);
        case 'h':
          return Util.round(box.h, 1);
        case 'rotation':
          return Util.round(el.rotation || 0, 1);
        case 'opacity':
          return Math.round(el.opacity * 100);
        case 'name':
          return el.name;
        case 'innerRatio':
          return Math.round(el.innerRatio * 100);
        case 'shadow.opacity':
          return Math.round(el.shadow.opacity * 100);
        default: {
          const parts = f.split('.');
          let v = el;
          for (const p of parts) v = v && v[p];
          if (f === 'fill.angle') return Math.round(v || 0);
          return v === undefined || v === null ? '' : v;
        }
      }
    };
    for (const input of host.querySelectorAll('[data-f]')) {
      if (input.tagName === 'BUTTON') continue;
      if (input === document.activeElement) continue;
      let v = get(input.dataset.f);
      if (input.type === 'color' || input.hasAttribute('data-hex')) v = Color.normalizeHex(String(v)) || '#000000';
      if (input.type === 'color') v = v.toLowerCase();
      if (String(input.value) !== String(v)) input.value = v;
      input.classList.remove('is-invalid');
    }
  }

  function onField(e, live) {
    const input = e.target;
    const f = input.dataset && input.dataset.f;
    if (!f || input.tagName === 'BUTTON') return;
    let value = input.value;
    if (input.hasAttribute('data-hex')) {
      const hex = Color.parseAny(value);
      input.classList.toggle('is-invalid', !hex && value.trim() !== '');
      if (!hex) return;
      value = hex;
    }
    if (input.type === 'number' && (value === '' || !isFinite(Number(value)))) return;
    if (live && (input.tagName === 'SELECT' || f === 'doc.preset')) return;
    // 同一字段的另一个输入（滑块 ↔ 数字框、取色器 ↔ HEX）一起更新
    $$('[data-f="' + f + '"]', input.closest('.panel-section') || $('#propsPanel')).forEach((other) => {
      if (other !== input && other.tagName !== 'BUTTON') {
        if (other.type === 'color') other.value = String(value).toLowerCase();
        else if (other.hasAttribute('data-hex')) other.value = value;
        else other.value = value;
      }
    });
    applyField(f, value, live);
  }

  function num(v) {
    return Number(v);
  }

  /**
   * 写入一个字段并刷新。live = true 时只刷新画面（不进撤销栈），change 事件时再提交。
   */
  function applyField(f, value, live) {
    const d = App.doc();
    if (f.startsWith('doc.') || f.startsWith('settings.')) return App.applyDocField(f, value, live);
    const sel = App.selectedElements();
    if (!sel.length) return;
    const n = num(value);
    if (f === 'x' || f === 'y' || f === 'w' || f === 'h') {
      if (!isFinite(n)) return;
      if (sel.length === 1 && sel[0].type !== 'group') {
        const el = sel[0];
        if (f === 'x') el.x = n;
        else if (f === 'y') el.y = n;
        else {
          let w = el.w;
          let h = el.h;
          const v = Math.max(1, n);
          if (f === 'w') {
            if (App.state.lockRatio && el.w) h = (el.h * v) / el.w;
            w = v;
          } else {
            if (App.state.lockRatio && el.h) w = (el.w * v) / el.h;
            h = v;
          }
          if (el.type === 'arctext') {
            const s = w / el.w;
            el.text.size = Util.round(el.text.size * s, 1);
            h = w;
          }
          if (el.type === 'line') h = el.h;
          Doc.resizeKeepingAnchor(el, w, h, -1, -1);
        }
      } else {
        const b = Doc.boundsOf(sel);
        if (f === 'x' || f === 'y') {
          const dx = f === 'x' ? n - b.x : 0;
          const dy = f === 'y' ? n - b.y : 0;
          sel.forEach((el) => Doc.translate(el, dx, dy));
        } else {
          const v = Math.max(1, n);
          const sx = f === 'w' ? v / b.w : 1;
          const sy = f === 'h' ? v / b.h : 1;
          sel.forEach((el) => Doc.scaleAbout(el, { x: b.x, y: b.y }, sx, sy, { measure: App.measure }));
        }
      }
    } else {
      for (const el of sel) setField(el, f, value, n);
    }
    Doc.refreshGroups(d);
    if (live) App.live();
    else App.commit('edit', { key: 'field:' + f + ':' + App.state.selection.join(',') });
  }

  function setField(el, f, value, n) {
    const fin = isFinite(n);
    switch (f) {
      case 'name':
        el.name = String(value).slice(0, Doc.LIMITS.maxName);
        return;
      case 'rotation':
        if (fin) el.rotation = BS.Geom.normalizeAngle(n);
        return;
      case 'opacity':
        if (fin) el.opacity = Util.clamp(n / 100, 0, 1);
        return;
      case 'radius':
        if (fin && el.type === 'rect') el.radius = Util.clamp(n, 0, 10000);
        return;
      case 'sides':
        if (fin && el.type === 'polygon') el.sides = Util.clamp(Math.round(n), 3, 12);
        return;
      case 'points':
        if (fin && el.type === 'star') el.points = Util.clamp(Math.round(n), 3, 24);
        return;
      case 'innerRatio':
        if (fin && el.type === 'star') el.innerRatio = Util.clamp(n / 100, 0.1, 0.95);
        return;
      case 'fill.type':
        if (el.type === 'group') return;
        el.fill.type = Doc.FILL_TYPES.includes(value) ? value : 'solid';
        return;
      case 'fill.color':
      case 'fill.color2': {
        if (el.type === 'group') return;
        const hex = Color.normalizeHex(value);
        if (!hex) return;
        if (el.fill.type === 'none') {
          // 线性图标没有填充时，「颜色」改的是描边色
          if (el.type === 'path' || el.type === 'line') el.stroke.color = hex;
          else el.fill.type = 'solid';
        }
        el.fill[f.slice(5)] = hex;
        return;
      }
      case 'fill.angle':
        if (fin) el.fill.angle = ((n % 360) + 360) % 360;
        return;
      case 'stroke.width':
        if (!fin) return;
        el.stroke.width = Util.clamp(n, 0, 500);
        if (el.type === 'line') {
          const c = BS.Geom.center(el);
          el.h = Math.max(1, el.stroke.width);
          el.y = c.y - el.h / 2;
        }
        return;
      case 'stroke.color': {
        const hex = Color.normalizeHex(value);
        if (hex) el.stroke.color = hex;
        return;
      }
      case 'stroke.dash':
        el.stroke.dash = Doc.DASHES.includes(value) ? value : 'solid';
        return;
      case 'shadow.color': {
        const hex = Color.normalizeHex(value);
        if (hex) el.shadow.color = hex;
        return;
      }
      case 'shadow.opacity':
        if (fin) el.shadow.opacity = Util.clamp(n / 100, 0, 1);
        return;
      case 'shadow.blur':
        if (fin) el.shadow.blur = Util.clamp(n, 0, 200);
        return;
      case 'shadow.dx':
      case 'shadow.dy':
        if (fin) el.shadow[f.slice(7)] = Util.clamp(n, -500, 500);
        return;
      case 'arc.position':
        if (el.arc) el.arc.position = value === 'bottom' ? 'bottom' : 'top';
        return;
    }
    if (f.startsWith('text.') && el.text) {
      const k = f.slice(5);
      if (k === 'content') el.text.content = String(value).slice(0, Doc.LIMITS.maxText);
      else if (k === 'family') el.text.family = Fonts.FAMILIES.some((x) => x.id === value) ? value : 'hei';
      else if (k === 'weight') el.text.weight = Fonts.WEIGHTS.includes(Number(value)) ? Number(value) : 400;
      else if (k === 'align') el.text.align = Doc.ALIGNS.includes(value) ? value : 'center';
      else if (k === 'size' && fin) el.text.size = Util.clamp(n, 1, 2000);
      else if (k === 'letterSpacing' && fin) el.text.letterSpacing = Util.clamp(n, -200, 1000);
      else if (k === 'lineHeight' && fin) el.text.lineHeight = Util.clamp(n, 0.6, 3);
      if (el.type === 'text') Doc.fitText(el, App.measure, k === 'align' ? 'center' : 'align');
    }
  }

  // ---------- 插入：基本图形 + 图标库 ----------

  function iconSvg(ic) {
    return raw(
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="' +
        (ic.style === 'line' ? 'ln' : 'sd') +
        '" d="' +
        BS.Util.escapeXml(ic.d) +
        '"/></svg>'
    );
  }

  function renderInsert() {
    const host = $('#insertPanel');
    if (!host) return;
    const shapes = [
      ['text', 'text'],
      ['rect', 'rect'],
      ['ellipse', 'ellipse'],
      ['polygon', 'polygon'],
      ['star', 'star'],
      ['line', 'line'],
      ['arctext', 'arctext']
    ];
    const focusSearch = document.activeElement && document.activeElement.id === 'iconSearch';
    setHtml(
      host,
      html`<section class="panel-section">
          <h3>${t('insert.shapes')}</h3>
          <div class="shape-grid">
            ${shapes.map(([type, ic]) => html`<button type="button" class="shape-btn" data-action="insert-shape" data-type="${type}">${icon(ic)}<span>${Doc.typeName(type, App.state.lang)}</span></button>`)}
          </div>
        </section>
        <section class="panel-section">
          <h3>${t('insert.icons')} <span class="badge neutral">${Icons.LIST.length}</span></h3>
          <div class="stack">
            <label class="search"
              >${icon('select', 'sm')}<span class="sr-only">${t('insert.search')}</span
              ><input
                id="iconSearch"
                class="input"
                type="search"
                placeholder="${t('insert.search')}"
                value="${iconQuery}"
                autocomplete="off"
            /></label>
            <div class="chips" role="group" aria-label="${t('insert.category')}">
              ${['all'].concat(Icons.CATEGORIES).map((c) => html`<button type="button" class="chip" data-action="icon-cat" data-cat="${c}" aria-pressed="${iconCat === c}">${t('iconCat.' + c)}</button>`)}
            </div>
            <div id="iconGrid"></div>
            <p class="muted m0">${t('insert.iconHint')}</p>
          </div>
        </section>`
    );
    renderIconGrid();
    if (focusSearch) {
      const s = $('#iconSearch');
      s.focus();
      s.setSelectionRange(s.value.length, s.value.length);
    }
  }

  function renderIconGrid(target, action) {
    const host = target || $('#iconGrid');
    if (!host) return;
    const list = Icons.search(target ? '' : iconQuery, target ? 'all' : iconCat);
    if (!list.length) {
      setHtml(
        host,
        html`<div class="state">
          <div class="state-icon">${icon('shapes')}</div>
          <p class="m0">${t('insert.noIcons')}</p>
        </div>`
      );
      return;
    }
    const lang = App.state.lang;
    setHtml(
      host,
      html`<div class="icon-grid">
        ${list.map(
          (ic) =>
            html`<button
              type="button"
              class="icon-cell"
              data-action="${action || 'insert-icon'}"
              data-icon="${ic.id}"
              title="${lang === 'en' ? ic.en : ic.zh}"
              aria-label="${lang === 'en' ? ic.en : ic.zh}"
            >
              ${iconSvg(ic)}
            </button>`
        )}
      </div>`
    );
  }

  function openIconPicker() {
    const dlg = UI.dialogs.open({
      id: 'iconPicker',
      title: t('props.replaceIcon'),
      size: 'lg',
      body: html`<div id="iconPickerGrid"></div>`
    });
    renderIconGrid(dlg.el.querySelector('#iconPickerGrid'), 'pick-icon');
  }

  // ---------- 模板 ----------

  function templateThumb(tpl) {
    const lang = App.state.lang;
    const r = Templates.instantiate(tpl.id, {
      lang,
      measure: App.measure,
      brand: tplState.brand.trim() || undefined,
      slogan: tplState.slogan.trim() ? tplState.slogan.trim() : undefined,
      palette: tplState.useCurrent ? App.state.project.palette : undefined
    });
    return svgDataUrl(Svg.toSvg(r.doc, { measure: App.measure, xmlDecl: false }));
  }

  function renderTemplates() {
    const host = $('#templatesPanel');
    if (!host || !App.state.project) return;
    if (!tplState.brand) tplState.brand = Doc.brandName(App.doc()) || App.state.project.name || '';
    if (host.dataset.built !== App.state.lang) {
      host.dataset.built = App.state.lang;
      setHtml(
        host,
        html`<section class="panel-section">
            <h3>${t('tpl.replaceTitle')}</h3>
            <div class="stack">
              <label class="field"
                ><span>${t('tpl.brand')}</span
                ><input
                  id="tplBrand"
                  class="input"
                  maxlength="${Doc.LIMITS.maxText}"
                  value="${tplState.brand}"
                  placeholder="${t('tpl.brandPh')}"
              /></label>
              <label class="field"
                ><span>${t('tpl.slogan')}</span
                ><input
                  id="tplSlogan"
                  class="input"
                  maxlength="${Doc.LIMITS.maxText}"
                  value="${tplState.slogan}"
                  placeholder="${t('tpl.sloganPh')}"
              /></label>
              <button type="button" class="btn sm" data-action="replace-brand-text">
                ${icon('replace', 'sm')}${t('tpl.replaceNow')}
              </button>
              <label class="check"
                ><input
                  type="checkbox"
                  id="tplUseCurrent"
                  ${tplState.useCurrent ? 'checked' : ''}
                />${t('tpl.useCurrent')}</label
              >
            </div>
          </section>
          <section class="panel-section">
            <h3>${t('tpl.title')} <span class="badge neutral">${Templates.TEMPLATES.length}</span></h3>
            <div id="tplGrid"></div>
          </section>`
      );
      tplState.sig = '';
    }
    renderTemplateGrid();
  }

  function renderTemplateGrid() {
    const host = $('#tplGrid');
    if (!host) return;
    const sig = JSON.stringify([
      tplState.brand,
      tplState.slogan,
      tplState.useCurrent,
      App.state.lang,
      tplState.useCurrent ? App.state.project.palette.colors.map((c) => c.hex) : 0
    ]);
    if (sig === tplState.sig) return;
    tplState.sig = sig;
    const lang = App.state.lang;
    setHtml(
      host,
      html`<div class="tpl-grid">
        ${Templates.TEMPLATES.map(
          (tpl) =>
            html`<button
              type="button"
              class="tpl-card"
              data-action="apply-template"
              data-template="${tpl.id}"
              title="${tpl[lang].title}"
            >
              <span class="thumb"><img alt="" src="${templateThumb(tpl)}" /></span><span>${tpl[lang].title}</span>
            </button>`
        )}
      </div>`
    );
  }

  function setTemplateBrand(brand) {
    tplState.brand = brand || '';
    const host = $('#templatesPanel');
    if (host) host.dataset.built = '';
    renderTemplates();
  }

  UI.Panels = {
    init,
    onLanguage,
    renderAll,
    renderLayers,
    renderProps,
    renderInsert,
    renderTemplates,
    renderIconGrid,
    templateThumb,
    setTemplateBrand,
    applyField
  };
})(typeof self !== 'undefined' ? self : this);
