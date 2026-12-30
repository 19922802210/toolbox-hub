/* 品牌设计生成器 · 应用主控：状态、操作注册表（所有按钮都走 data-action）、撤销 / 重做、自动保存、快捷键、项目生命周期 */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { Doc, Geom, History, Palette, Templates, Project, StoreCore, I18n, Util, Color, Svg } = BS;
  const { $, $$, html, icon, setHtml, debounce, download, rafThrottle } = UI.dom;

  const VERSION = '0.1.0';
  const actions = {};
  const i18n = I18n.create(BS.i18nPacks, 'zh');
  const t = i18n.t;

  const state = {
    project: null,
    selection: [],
    scope: null,
    tool: 'select',
    view: { zoom: 1, panX: 0, panY: 0, autoFit: true },
    page: 'editor',
    leftTab: 'layers',
    mobilePanel: 'layers',
    settings: Object.assign({}, StoreCore.DEFAULT_SETTINGS),
    lang: 'zh',
    lockRatio: false,
    syncLogoColors: true,
    contrast: null,
    save: { state: 'saved', at: 0, error: null },
    clipboard: null,
    pasteCount: 0,
    meta: null
  };
  let history = null;
  let store = null;
  const banners = [];
  let ready = false;

  // ---------- 基础 ----------

  function registerActions(map) {
    Object.assign(actions, map);
  }

  function doc() {
    return state.project.doc;
  }

  function selectedElements() {
    if (!state.project) return [];
    return state.selection.map((id) => Doc.get(doc(), id)).filter(Boolean);
  }

  function toast(msg, kind) {
    UI.dialogs.toast(msg, kind);
  }

  /** 把错误变成给人看的话 */
  function errorText(e) {
    if (!e) return '';
    const code = e.code || (e.message && /^[a-zA-Z]+$/.test(e.message) ? e.message : '');
    if (code && i18n.has('error.' + code)) return t('error.' + code, e.params || {});
    return String(e.message || e);
  }

  function snapshot() {
    const p = state.project;
    return { doc: p.doc, palette: p.palette, meta: p.meta, selection: state.selection };
  }

  function restoreSnapshot(s) {
    const p = state.project;
    p.doc = s.doc;
    p.palette = s.palette;
    p.meta = s.meta;
    state.selection = (s.selection || []).filter((id) => Doc.get(p.doc, id));
    if (state.scope && !Doc.get(p.doc, state.scope)) state.scope = null;
    UI.Canvas.resetDocCache();
  }

  /** 去掉已经不存在或被隐藏的选中项；选中项必须同属当前作用域 */
  function sanitizeSelection() {
    const d = doc();
    if (state.scope && !Doc.get(d, state.scope)) state.scope = null;
    state.selection = Array.from(new Set(state.selection)).filter((id) => {
      const el = Doc.get(d, id);
      return el && !el.hidden && Doc.parentIdOf(d, id) === state.scope;
    });
  }

  /**
   * 提交一次修改：进撤销栈、标记未保存、重画。
   * @param {string} label 操作名（撤销按钮提示用）
   * @param {{key?:string}} [opts] key 相同的连续提交合并成一步
   */
  function commit(label, opts) {
    if (!state.project) return;
    Doc.refreshGroups(doc());
    sanitizeSelection();
    const pushed = History.push(history, snapshot(), { label: label || '', key: opts && opts.key });
    if (pushed) markDirty();
    render();
    if (state.page === 'palette') UI.PaletteView.render();
  }

  /** 拖动过程中的实时刷新（不进撤销栈） */
  const live = rafThrottle(() => {
    if (!state.project) return;
    UI.Canvas.render();
    UI.Panels.renderProps();
    UI.Panels.renderLayers();
  });

  const renderNow = () => {
    if (!state.project) return;
    if (state.page === 'editor') {
      UI.Canvas.render();
      UI.Panels.renderLayers();
      UI.Panels.renderProps();
    }
    updateChrome();
  };
  const renderQueued = rafThrottle(renderNow);

  function render() {
    renderQueued();
  }

  function setSelection(ids) {
    state.selection = ids.slice();
    sanitizeSelection();
    History.seal(history);
    render();
  }

  function undo() {
    if (UI.Canvas.isBusy()) return;
    const s = History.undo(history);
    if (!s) return;
    restoreSnapshot(s);
    markDirty();
    render();
    if (state.page === 'palette') UI.PaletteView.render();
  }

  function redo() {
    if (UI.Canvas.isBusy()) return;
    const s = History.redo(history);
    if (!s) return;
    restoreSnapshot(s);
    markDirty();
    render();
    if (state.page === 'palette') UI.PaletteView.render();
  }

  // ---------- 保存 ----------

  function setSaveState(s, err) {
    state.save.state = s;
    state.save.error = err || null;
    updateSaveStatus();
  }

  const saveDebounced = debounce(() => saveNow(false), 700);
  const thumbDebounced = debounce(() => saveThumb(), 2000);

  function markDirty() {
    state.project.updatedAt = new Date().toISOString();
    setSaveState('dirty');
    saveDebounced();
    thumbDebounced();
  }

  async function saveNow(manual) {
    saveDebounced.cancel();
    if (!state.project || !store) return;
    setSaveState('saving');
    try {
      await store.save(state.project);
      state.save.at = Date.now();
      setSaveState(store.persistent ? 'saved' : 'memory');
      removeBanner('save-error');
      if (manual) toast(store.persistent ? t('save.saved') : t('save.memory'), store.persistent ? 'success' : '');
    } catch (e) {
      setSaveState('error', e);
      addBanner({
        id: 'save-error',
        kind: 'error',
        text: t('save.failed', { reason: errorText(e) }),
        actions: [
          { label: t('common.retry'), action: 'save-now' },
          { label: t('projects.exportJson'), action: 'export-current-json' }
        ]
      });
    }
  }

  async function flushSave() {
    if (saveDebounced.pending() || state.save.state === 'dirty') await saveNow(false);
  }

  /** 项目缩略图：长边 240px 的 PNG data URL */
  async function makeThumb(p) {
    const d = p.doc;
    const k = 240 / Math.max(d.width, d.height);
    const w = Math.max(1, Math.round(d.width * k));
    const h = Math.max(1, Math.round(d.height * k));
    const svg = Svg.toSvg(d, { measure, width: w, height: h });
    return UI.platform.svgToPngDataUrl(svg, w, h, null);
  }

  async function saveThumb() {
    if (!state.project) return;
    const p = state.project;
    try {
      await store.saveThumb(p.id, await makeThumb(p));
    } catch (e) {
      /* 缩略图失败不影响使用，项目页会在需要时重新生成 */
    }
  }

  /**
   * 给还没有缩略图的项目补一张（「载入示例项目」、导入的备份、旧数据都没有）。
   * @returns {Promise<string>} data URL；项目读不出来或栅格化失败时返回空字符串
   */
  async function ensureThumb(id) {
    if (!store) return '';
    const r = await store.load(id, state.lang);
    if (!r.ok) return '';
    try {
      const url = await makeThumb(r.project);
      await store.saveThumb(id, url);
      return url;
    } catch (e) {
      return '';
    }
  }

  function updateSaveStatus() {
    const el = $('#saveStatus');
    if (!el) return;
    const s = state.save.state;
    el.dataset.state = s;
    let text;
    if (s === 'saved')
      text = state.save.at ? t('save.savedAt', { time: UI.dom.formatClock(state.save.at) }) : t('save.savedShort');
    else if (s === 'dirty') text = t('save.dirty');
    else if (s === 'saving') text = t('save.saving');
    else if (s === 'memory') text = t('save.memoryShort');
    else text = t('save.error');
    el.querySelector('.text').textContent = text;
    el.title = s === 'memory' ? t('storage.memoryMode') : text;
  }

  // ---------- 提示条 ----------

  function addBanner(b) {
    removeBanner(b.id, true);
    banners.push(b);
    renderBanners();
  }

  function removeBanner(id, silent) {
    const i = banners.findIndex((x) => x.id === id);
    if (i >= 0) banners.splice(i, 1);
    if (!silent) renderBanners();
  }

  function renderBanners() {
    const host = $('#banner');
    setHtml(
      host,
      html`${banners.map(
        (b) =>
          html`<div
            class="banner ${b.kind === 'error' ? 'error' : ''}"
            role="${b.kind === 'error' ? 'alert' : 'status'}"
          >
            ${icon(b.kind === 'error' ? 'warning' : 'info', 'sm')}<span class="grow">${b.text}</span>
            ${(b.actions || []).map((a) => html`<button type="button" class="btn sm" data-action="${a.action}" data-banner="${b.id}">${a.label}</button>`)}
            ${b.dismissible === false ? '' : html`<button type="button" class="icon-btn sm" data-action="banner-dismiss" data-banner="${b.id}" aria-label="${t('common.close')}" title="${t('common.close')}">${icon('close', 'sm')}</button>`}
          </div>`
      )}`
    );
  }

  // ---------- 外观：主题与语言 ----------

  const media = root.matchMedia ? root.matchMedia('(prefers-color-scheme: dark)') : null;

  function applyTheme() {
    const pref = state.settings.theme;
    if (pref === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', pref);
    const btn = $('#themeBtn');
    if (btn) {
      const label = t('theme.current', { mode: t('theme.' + pref) });
      btn.innerHTML = String(icon(pref === 'system' ? 'monitor' : pref === 'light' ? 'sun' : 'moon'));
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
  }

  function applyStaticI18n() {
    $$('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
    $$('[data-i18n-title]').forEach((el) => (el.title = t(el.dataset.i18nTitle)));
    $$('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
    $$('[data-i18n-tip]').forEach((el) => {
      const label = t(el.dataset.i18nTip);
      el.setAttribute('aria-label', label);
      el.title = el.dataset.kbd ? label + ' (' + el.dataset.kbd + ')' : label;
    });
    const lb = $('#langBtn');
    if (lb) lb.textContent = state.lang === 'en' ? '中' : 'EN';
    document.documentElement.lang = state.lang === 'en' ? 'en' : 'zh-CN';
    document.title = t('app.title');
    const preset = $('#presetSelect');
    if (preset) {
      setHtml(
        preset,
        html`${Doc.PRESETS.map((p) => html`<option value="${p.id}">${t('preset.' + p.id)} · ${p.w}×${p.h}</option>`)}
          <option value="custom">${t('preset.custom')}</option>`
      );
      preset.setAttribute('aria-label', t('props.preset'));
    }
  }

  function setLang(l) {
    state.lang = i18n.setLang(l);
    state.settings.lang = state.lang;
    if (store) store.setMeta({ settings: { lang: state.lang } });
    applyStaticI18n();
    applyTheme();
    UI.Canvas.applyLanguage();
    UI.Panels.onLanguage();
    updateSaveStatus();
    renderBanners();
    renderPage();
    render();
  }

  function setSetting(k, v) {
    state.settings[k] = v;
    if (store) store.setMeta({ settings: { [k]: v } });
    if (k === 'theme') applyTheme();
    render();
  }

  // ---------- 页面 ----------

  function switchPage(page) {
    if (!['editor', 'palette', 'projects'].includes(page)) return;
    if (UI.Canvas.isEditingText()) UI.Canvas.finishTextEdit(true);
    state.page = page;
    $('#viewEditor').hidden = page !== 'editor';
    $('#paletteView').hidden = page !== 'palette';
    $('#projectsView').hidden = page !== 'projects';
    $$('.tabs [data-action="view"]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === page)));
    renderPage();
    if (page === 'editor') {
      requestAnimationFrame(() => {
        if (state.view.autoFit) UI.Canvas.fit();
        else UI.Canvas.render();
      });
    }
  }

  function renderPage() {
    if (state.page === 'palette') UI.PaletteView.render();
    else if (state.page === 'projects') UI.ProjectsView.refresh();
    else if (state.project) {
      UI.Panels.renderInsert();
      UI.Panels.renderTemplates();
    }
  }

  function showLeftTab(tab) {
    state.leftTab = tab;
    for (const id of ['layers', 'insert', 'templates']) {
      const panel = $('#' + id + 'Panel');
      if (panel) panel.hidden = id !== tab;
    }
    $$('.side.left [data-action="left-tab"]').forEach((b) =>
      b.setAttribute('aria-selected', String(b.dataset.tab === tab))
    );
    if (state.mobilePanel !== 'props') setMobilePanel(tab);
    if (tab === 'templates') UI.Panels.renderTemplates();
  }

  function setMobilePanel(p) {
    state.mobilePanel = p;
    $('#viewEditor').dataset.mobilePanel = p;
    $$('.mobile-panel-tabs [data-action="mobile-panel"]').forEach((b) =>
      b.setAttribute('aria-selected', String(b.dataset.panel === p))
    );
    if (p !== 'props' && state.leftTab !== p) showLeftTab(p);
  }

  /** 顶栏、工具栏的状态（撤销是否可用、开关是否按下等） */
  function updateChrome() {
    const p = state.project;
    if (!p) return;
    const name = $('#projectName');
    if (name && document.activeElement !== name && name.value !== p.name) name.value = p.name;
    const ub = $('#undoBtn');
    const rb = $('#redoBtn');
    if (ub) {
      ub.disabled = !History.canUndo(history);
      const l = History.undoLabel(history);
      ub.title = t('tool.undo') + (l ? ' · ' + t('op.' + l) : '') + ' (Ctrl+Z)';
    }
    if (rb) {
      rb.disabled = !History.canRedo(history);
      const l = History.redoLabel(history);
      rb.title = t('tool.redo') + (l ? ' · ' + t('op.' + l) : '') + ' (Ctrl+Shift+Z)';
    }
    const hasSel = state.selection.length > 0;
    for (const id of ['#dupBtn', '#delBtn']) {
      const b = $(id);
      if (b) b.disabled = !hasSel;
    }
    $$('[data-action="tool"]').forEach((b) => b.setAttribute('aria-pressed', String(state.tool === b.dataset.tool)));
    const s = state.settings;
    const pressed = {
      gridBtn: s.showGrid,
      snapBtn: s.snapObjects,
      safeBtn: s.showSafeArea,
      cropBtn: !!p.meta.cropPreview
    };
    for (const [id, v] of Object.entries(pressed)) {
      const b = $('#' + id);
      if (b) b.setAttribute('aria-pressed', String(v));
    }
    const preset = $('#presetSelect');
    if (preset && document.activeElement !== preset) preset.value = presetOf(p.doc, p.meta);
    updateZoom();
  }

  function updateZoom() {
    const z = $('#zoomLabel');
    if (z) z.textContent = Math.round(state.view.zoom * 100) + '%';
  }

  function presetOf(d, meta) {
    const m = Doc.PRESETS.find(
      (p) => p.w === d.width && p.h === d.height && (meta.preset ? p.id === meta.preset : true)
    );
    if (m) return m.id;
    const any = Doc.PRESETS.find((p) => p.w === d.width && p.h === d.height);
    return any ? any.id : 'custom';
  }

  // ---------- 编辑操作 ----------

  function setTool(tool) {
    state.tool = tool;
    if (tool !== 'select') UI.Canvas.finishTextEdit(true);
    updateChrome();
    UI.Canvas.render();
  }

  /** 新建元素的默认样式：颜色取自当前色卡 */
  function makeElement(type, at) {
    const d = doc();
    const p = state.project.palette;
    const primary = p.colors[0].hex;
    const ink = Templates.rolesFrom(p).ink;
    const c = at && at.cx !== undefined ? { x: at.cx, y: at.cy } : UI.Canvas.viewCenter();
    const s = Math.max(40, Math.round(Math.min(d.width, d.height) * 0.3));
    const ctx = { lang: state.lang, measure };
    let el;
    switch (type) {
      case 'text':
        el = Doc.createElement(
          d,
          'text',
          { text: { size: Math.max(24, Math.round(s / 2.6)) }, fill: { type: 'solid', color: ink } },
          ctx
        );
        break;
      case 'arctext':
        el = Doc.createElement(
          d,
          'arctext',
          {
            w: s * 1.6,
            h: s * 1.6,
            text: { size: Math.max(16, Math.round(s / 6)) },
            fill: { type: 'solid', color: ink }
          },
          ctx
        );
        break;
      case 'line':
        el = Doc.createElement(
          d,
          'line',
          { w: s, stroke: { color: ink, width: Math.max(2, Math.round(s / 30)), dash: 'solid' } },
          ctx
        );
        break;
      case 'rect':
        el = Doc.createElement(
          d,
          'rect',
          { w: s, h: s * 0.75, radius: Math.round(s / 10), fill: { type: 'solid', color: primary } },
          ctx
        );
        break;
      default:
        el = Doc.createElement(d, type, { w: s, h: s, fill: { type: 'solid', color: primary } }, ctx);
    }
    el.x = c.x - el.w / 2;
    el.y = c.y - el.h / 2;
    return el;
  }

  function insertShape(type) {
    if (!state.project) return;
    const el = makeElement(type);
    Doc.insert(doc(), [el], state.scope);
    state.selection = [el.id];
    commit('add');
    if (type === 'text' || type === 'arctext') setTimeout(() => UI.Canvas.openTextEditor(el.id), 30);
  }

  function insertIcon(iconId) {
    if (!state.project) return;
    const d = doc();
    const c = UI.Canvas.viewCenter();
    const el = Doc.createIcon(
      d,
      iconId,
      {
        cx: c.x,
        cy: c.y,
        size: Math.round(Math.min(d.width, d.height) * 0.3),
        color: state.project.palette.colors[0].hex
      },
      { lang: state.lang }
    );
    Doc.insert(d, [el], state.scope);
    state.selection = [el.id];
    commit('add');
    if (root.matchMedia && root.matchMedia('(max-width: 960px)').matches) toast(t('insert.added'));
  }

  function selectedIds() {
    return state.selection.filter((id) => Doc.get(doc(), id));
  }

  function deleteSelection() {
    const ids = selectedIds();
    if (!ids.length) return;
    Doc.remove(doc(), ids);
    state.selection = [];
    commit('delete');
  }

  function duplicateSelection(dx, dy) {
    const ids = selectedIds();
    if (!ids.length) return;
    const out = Doc.duplicate(doc(), ids, dx === undefined ? 16 : dx, dy === undefined ? 16 : dy);
    state.selection = out;
    commit('duplicate');
  }

  function copySelection(cut) {
    const ids = selectedIds();
    if (!ids.length) return false;
    state.clipboard = Doc.extract(doc(), ids);
    state.pasteCount = 0;
    if (cut) deleteSelection();
    toast(t(cut ? 'clip.cut' : 'clip.copied', { n: ids.length }));
    return true;
  }

  function paste() {
    if (!state.clipboard || !state.clipboard.length) return toast(t('clip.empty'));
    state.pasteCount += 1;
    const off = 16 * state.pasteCount;
    state.selection = Doc.paste(doc(), state.clipboard, state.scope, off, off);
    commit('paste');
  }

  function selectAll() {
    const list = Doc.listOf(doc(), state.scope) || doc().elements;
    setSelection(list.filter((e) => !e.hidden && !e.locked).map((e) => e.id));
  }

  function nudge(dx, dy) {
    const els = selectedElements().filter((e) => !e.locked);
    if (!els.length) return;
    els.forEach((e) => Doc.translate(e, dx, dy));
    commit('nudge', { key: 'nudge:' + state.selection.join(',') });
  }

  function align(mode) {
    const els = selectedElements().filter((e) => !e.locked);
    if (!els.length) return;
    const boxes = els.map((e) => Doc.aabb(e));
    const ref = els.length > 1 ? Geom.union(boxes) : { x: 0, y: 0, w: doc().width, h: doc().height };
    Geom.align(boxes, mode, ref).forEach((d, i) => Doc.translate(els[i], d.dx, d.dy));
    commit('align');
  }

  function distribute(axis) {
    const els = selectedElements().filter((e) => !e.locked);
    if (els.length < 3) return toast(t('align.needThree'));
    const boxes = els.map((e) => Doc.aabb(e));
    Geom.distribute(boxes, axis).forEach((d, i) => Doc.translate(els[i], d.dx, d.dy));
    commit('distribute');
  }

  function arrange(op) {
    const ids = selectedIds();
    if (!ids.length) return;
    Doc.reorder(doc(), ids, op);
    commit('arrange');
  }

  function groupSelection() {
    const ids = selectedIds();
    if (ids.length < 2) return toast(t('arrange.needTwo'));
    const gid = Doc.group(doc(), ids, { lang: state.lang });
    if (gid) {
      state.selection = [gid];
      commit('group');
    }
  }

  function ungroupSelection() {
    const sel = selectedElements();
    const groups = sel.filter((e) => e.type === 'group');
    if (!groups.length) return;
    let out = [];
    groups.forEach((g) => (out = out.concat(Doc.ungroup(doc(), g.id))));
    state.selection = out;
    commit('ungroup');
  }

  function toggleFlag(flag) {
    const sel = selectedElements();
    if (!sel.length) return;
    const on = !sel.every((e) => e[flag]);
    sel.forEach((e) => (e[flag] = on));
    if (flag === 'hidden' && on) state.selection = [];
    commit(flag === 'locked' ? (on ? 'lock' : 'unlock') : on ? 'hide' : 'show');
  }

  /** Tab / Shift+Tab 在当前作用域内依次选择（键盘用户也能逐个操作元素） */
  function cycleSelection(back) {
    const list = (Doc.listOf(doc(), state.scope) || doc().elements).filter((e) => !e.hidden);
    if (!list.length) return;
    const cur = state.selection.length
      ? list.findIndex((e) => e.id === state.selection[state.selection.length - 1])
      : -1;
    const next = back ? (cur <= 0 ? list.length - 1 : cur - 1) : (cur + 1) % list.length;
    setSelection([list[next].id]);
    toast(t('canvas.selected', { name: list[next].name }));
  }

  function applyDocField(f, value, isLive) {
    const p = state.project;
    const d = p.doc;
    if (f === 'settings.gridSize') return setSetting('gridSize', Number(value));
    if (f === 'settings.safeMargin') {
      state.settings.safeMargin = Util.clamp(Number(value) / 100, 0, 0.3);
      if (!isLive && store) store.setMeta({ settings: { safeMargin: state.settings.safeMargin } });
      return isLive ? UI.Canvas.render() : render();
    }
    if (f === 'doc.background') {
      const hex = Color.normalizeHex(value);
      if (!hex) return;
      d.background = hex;
      return isLive ? live() : commit('background', { key: 'doc-bg' });
    }
    if (f === 'doc.preset') return applyPreset(value);
    if (f === 'doc.width' || f === 'doc.height') {
      if (isLive) return;
      const n = Math.round(Number(value));
      if (!isFinite(n)) return;
      Doc.resizeCanvas(d, f === 'doc.width' ? n : d.width, f === 'doc.height' ? n : d.height, 'center', measure);
      p.meta.preset = presetOf(d, {});
      p.meta.cropPreview = p.meta.preset === 'avatar' ? p.meta.cropPreview : p.meta.cropPreview;
      state.view.autoFit = true;
      commit('canvasSize');
      UI.Canvas.fit();
    }
  }

  function applyPreset(id) {
    const p = state.project;
    const pr = Doc.PRESETS.find((x) => x.id === id);
    if (!pr) {
      p.meta.preset = 'custom';
      return render();
    }
    Doc.resizeCanvas(p.doc, pr.w, pr.h, 'fit', measure);
    p.meta.preset = pr.id;
    p.meta.cropPreview = !!pr.circle;
    state.view.autoFit = true;
    commit('canvasSize');
    UI.Canvas.fit();
  }

  /** 色卡变更：可选「Logo 跟随色卡」，把文档里对应的旧颜色换成新颜色 */
  function setPalette(next, label, opts) {
    const p = state.project;
    const before = p.palette;
    p.palette = next;
    if (state.syncLogoColors !== false) Doc.replaceColors(p.doc, Palette.colorMap(before, next));
    if (opts && opts.live) {
      live();
      return;
    }
    commit(label || 'palette');
  }

  function replaceBrandText(brand, slogan) {
    const b = String(brand || '').trim();
    if (!b) return toast(t('tpl.needBrand'), 'error');
    const before = Doc.brandName(doc());
    const values = { brand: b };
    if (slogan !== undefined && String(slogan).trim()) values.slogan = String(slogan).trim();
    const n = Doc.replaceBrandText(doc(), values, measure);
    if (!n) return toast(t('tpl.noRoles'));
    if (state.project.name === before || !state.project.name) state.project.name = b.slice(0, Project.MAX_NAME);
    commit('replaceText');
    toast(t('tpl.replaced', { n }), 'success');
  }

  // ---------- 项目 ----------

  function setProject(p) {
    state.project = p;
    state.selection = [];
    state.scope = null;
    state.tool = 'select';
    state.clipboard = state.clipboard || null;
    history = History.create(snapshot());
    state.view.autoFit = true;
    UI.Canvas.resetDocCache();
    if (store) store.setMeta({ lastProjectId: p.id });
    UI.Panels.setTemplateBrand(Doc.brandName(p.doc) || p.name);
    UI.Panels.renderInsert();
    requestAnimationFrame(() => UI.Canvas.fit());
    render();
  }

  async function openProject(id) {
    if (state.project && state.project.id === id) return switchPage('editor');
    await flushSave();
    const r = await store.load(id, state.lang);
    if (!r.ok) return showDamaged(id, r);
    setProject(r.project);
    setSaveState('saved');
    if (r.warnings.length) toast(t('import.fixed', { n: r.warnings.length }));
    switchPage('editor');
  }

  function showDamaged(id, r) {
    const entry = store.entry(id);
    UI.dialogs.open({
      id: 'damaged',
      size: 'sm',
      title: t('damaged.title'),
      body: html`<p class="m0">
        ${t('damaged.body', { name: entry ? entry.name : id, reason: t('error.' + r.code) })}
      </p>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="damaged">
          ${t('common.cancel')}
        </button>
        ${r.raw ? html`<button type="button" class="btn" data-action="damaged-export" data-id="${id}">${t('damaged.exportRaw')}</button>` : ''}
        <button type="button" class="btn danger" data-action="damaged-delete" data-id="${id}">
          ${t('damaged.delete')}
        </button>`
    });
    registerActions({
      'damaged-export': () =>
        download(new Blob([r.raw || ''], { type: 'application/json' }), 'brand-studio-damaged-' + id + '.json'),
      'damaged-delete': async () => {
        const ok = await UI.dialogs.confirm({
          title: t('damaged.delete'),
          message: t('projects.deleteBody', { name: entry ? entry.name : id }),
          ok: t('common.delete'),
          danger: true
        });
        if (!ok) return;
        UI.dialogs.close('damaged');
        await deleteProject(id);
      }
    });
  }

  function newProjectObject(o) {
    return Project.createProject({ name: o.name, doc: o.doc, palette: o.palette, meta: o.meta, lang: state.lang });
  }

  /**
   * 新建项目
   * @param {{name?:string, preset?:string, template?:string|null}} o
   */
  async function createProject(o) {
    await flushSave();
    let docObj;
    let palette;
    let name = (o.name || '').trim();
    const meta = { preset: o.preset || 'square', cropPreview: o.preset === 'avatar' };
    if (o.template) {
      const r = Templates.instantiate(o.template, { lang: state.lang, measure, brand: name || undefined });
      docObj = r.doc;
      palette = r.palette;
      if (!name) name = r.brand;
      meta.preset = presetOf(docObj, {});
      meta.cropPreview = false;
    } else {
      const pr = Doc.PRESETS.find((x) => x.id === o.preset) || Doc.PRESETS[0];
      docObj = Doc.createDoc({ width: pr.w, height: pr.h });
      palette = Palette.createPalette({ base: Palette.randomBase(Date.now() % 1000), lang: state.lang });
      if (!name) name = t('project.untitled');
    }
    const p = newProjectObject({ name, doc: docObj, palette, meta });
    setProject(p);
    await saveNow(false);
    thumbDebounced();
    switchPage('editor');
    toast(t('project.created', { name: p.name }), 'success');
  }

  /** 用一键生成的方案：当前项目是空的就直接替换（可撤销），否则新建项目，避免覆盖已有设计 */
  async function useDesign(o) {
    if (state.project && Doc.count(doc()) === 0) {
      state.project.doc = o.doc;
      state.project.palette = o.palette;
      state.project.meta.preset = presetOf(o.doc, {});
      if (o.name) state.project.name = o.name.slice(0, Project.MAX_NAME);
      state.selection = [];
      UI.Canvas.resetDocCache();
      commit('applyDesign');
      UI.Panels.setTemplateBrand(o.name);
      switchPage('editor');
      UI.Canvas.fit();
    } else {
      await flushSave();
      const p = newProjectObject({
        name: o.name || t('project.untitled'),
        doc: o.doc,
        palette: o.palette,
        meta: { preset: presetOf(o.doc, {}), cropPreview: false }
      });
      setProject(p);
      await saveNow(false);
      thumbDebounced();
      switchPage('editor');
    }
    toast(t('gen.applied'), 'success');
  }

  async function applyTemplate(id, o) {
    const opts = o || {};
    const brand = (opts.brand || '').trim() || Doc.brandName(doc()) || undefined;
    const r = Templates.instantiate(id, {
      lang: state.lang,
      measure,
      brand,
      slogan: opts.slogan,
      palette: opts.useCurrentPalette ? state.project.palette : undefined
    });
    if (Doc.count(doc()) > 0) {
      const choice = await UI.dialogs.choice({
        title: t('tpl.applyTitle'),
        message: t('tpl.applyBody'),
        options: [
          { id: 'new', label: t('tpl.asNew') },
          { id: 'replace', label: t('tpl.replace'), primary: true }
        ]
      });
      if (!choice) return;
      if (choice === 'new') {
        await flushSave();
        const p = newProjectObject({
          name: r.brand,
          doc: r.doc,
          palette: r.palette,
          meta: { preset: presetOf(r.doc, {}), cropPreview: false }
        });
        setProject(p);
        await saveNow(false);
        thumbDebounced();
        toast(t('project.created', { name: p.name }), 'success');
        return;
      }
    }
    state.project.doc = r.doc;
    state.project.palette = r.palette;
    state.project.meta.preset = presetOf(r.doc, {});
    state.project.meta.cropPreview = false;
    state.selection = [];
    state.scope = null;
    UI.Canvas.resetDocCache();
    commit('applyTemplate');
    UI.Canvas.fit();
    toast(t('tpl.applied'), 'success');
  }

  async function renameProject(id, name) {
    const v = String(name).trim().slice(0, Project.MAX_NAME);
    if (!v) return;
    if (state.project && state.project.id === id) {
      state.project.name = v;
      markDirty();
      await saveNow(false);
    } else {
      const r = await store.load(id, state.lang);
      if (!r.ok) return showDamaged(id, r);
      r.project.name = v;
      r.project.updatedAt = new Date().toISOString();
      await store.save(r.project);
    }
    updateChrome();
    UI.ProjectsView.refresh();
  }

  async function duplicateProject(id) {
    await flushSave();
    const r =
      state.project && state.project.id === id
        ? { ok: true, project: Util.deepClone(state.project) }
        : await store.load(id, state.lang);
    if (!r.ok) return showDamaged(id, r);
    const copy = Project.duplicate(r.project, t('project.copySuffix'));
    try {
      await store.save(copy);
      const thumb = await store.loadThumb(id);
      if (thumb) await store.saveThumb(copy.id, thumb);
      toast(t('project.duplicated', { name: copy.name }), 'success');
    } catch (e) {
      toast(t('save.failed', { reason: errorText(e) }), 'error');
    }
    UI.ProjectsView.refresh();
  }

  async function deleteProject(id) {
    const wasCurrent = state.project && state.project.id === id;
    try {
      await store.remove(id);
    } catch (e) {
      toast(errorText(e), 'error');
    }
    if (wasCurrent) {
      saveDebounced.cancel();
      thumbDebounced.cancel();
      const next = store.list()[0];
      if (next) {
        const r = await store.load(next.id, state.lang);
        if (r.ok) setProject(r.project);
        else await createWelcome();
      } else await createWelcome(true);
    }
    toast(t('project.deleted'), 'success');
    UI.ProjectsView.refresh();
  }

  function downloadText(text, name, type) {
    download(new Blob([text], { type: type || 'application/json' }), name);
  }

  async function exportProjectJson(id) {
    let p;
    if (!id || (state.project && state.project.id === id)) p = state.project;
    else {
      const r = await store.load(id, state.lang);
      if (!r.ok) return showDamaged(id, r);
      p = r.project;
    }
    downloadText(Project.serialize(p), Util.safeFileName(p.name, 'project') + '.brand.json');
    toast(t('export.saved', { name: Util.safeFileName(p.name, 'project') + '.brand.json' }), 'success');
  }

  async function exportBackup() {
    await flushSave();
    const list = [];
    for (const item of store.list()) {
      const r = await store.load(item.id, state.lang);
      if (r.ok) list.push(r.project);
    }
    const name = 'brand-studio-backup-' + UI.dom.today() + '.json';
    downloadText(Project.serializeBackup(list), name);
    toast(t('projects.backupDone', { n: list.length }), 'success');
  }

  function importErrorText(err) {
    const key = 'import.err.' + err.code;
    return i18n.has(key) ? t(key, err.params || {}) : t('import.err.unknown', { msg: err.message || err.code });
  }

  async function importJson() {
    const file = await UI.dom.pickFile('.json,application/json');
    if (!file) return;
    let text;
    try {
      text = await file.text();
    } catch (e) {
      return UI.dialogs.open({
        id: 'importError',
        size: 'sm',
        title: t('import.failedTitle'),
        body: html`<p class="m0">${t('import.readFailed')}</p>`
      });
    }
    const r = Project.parseImport(text, { lang: state.lang });
    if (!r.ok) {
      UI.dialogs.open({
        id: 'importError',
        size: 'sm',
        title: t('import.failedTitle'),
        body: html`<p class="m0">${importErrorText(r.error)}</p>
          <p class="muted">${t('import.untouched')}</p>`
      });
      return;
    }
    await flushSave();
    let imported = 0;
    let lastId = null;
    if (r.kind === 'project') {
      const p = r.projects[0];
      if (store.entry(p.id)) {
        const choice = await UI.dialogs.choice({
          title: t('import.existsTitle'),
          message: t('import.existsBody', { name: store.entry(p.id).name }),
          options: [
            { id: 'copy', label: t('import.asCopy') },
            { id: 'overwrite', label: t('import.overwrite'), danger: true }
          ]
        });
        if (!choice) return;
        if (choice === 'copy') p.id = Util.uid('p');
      }
      await store.save(p);
      imported = 1;
      lastId = p.id;
    } else {
      const ok = await UI.dialogs.confirm({
        title: t('import.backupTitle'),
        message: t('import.backupBody', { n: r.projects.length }),
        ok: t('import.importAll')
      });
      if (!ok) return;
      for (const p of r.projects) {
        if (store.entry(p.id)) p.id = Util.uid('p');
        await store.save(p);
        imported++;
        lastId = p.id;
      }
    }
    toast(
      t('import.done', { n: imported }) +
        (r.warnings.length ? ' ' + t('import.fixed', { n: r.warnings.length }) : '') +
        (r.migratedFrom.some((v) => v < Project.VERSION) ? ' ' + t('import.migrated') : ''),
      'success'
    );
    if (r.kind === 'project' && lastId) {
      const loaded = await store.load(lastId, state.lang);
      if (loaded.ok) {
        setProject(loaded.project);
        setSaveState('saved');
        switchPage('editor');
        return;
      }
    }
    UI.ProjectsView.refresh();
  }

  async function loadSamples() {
    await flushSave();
    const ids = ['cafe-badge', 'property-horizontal', 'studio-seal'];
    let n = 0;
    for (const id of ids) {
      const r = Templates.instantiate(id, { lang: state.lang, measure });
      const p = newProjectObject({
        name: r.brand,
        doc: r.doc,
        palette: r.palette,
        meta: { preset: presetOf(r.doc, {}), cropPreview: false }
      });
      try {
        await store.save(p);
        n++;
      } catch (e) {
        toast(t('save.failed', { reason: errorText(e) }), 'error');
        break;
      }
    }
    toast(t('projects.samplesDone', { n }), 'success');
    UI.ProjectsView.refresh();
  }

  async function clearAllData() {
    const ok = await UI.dialogs.confirm({
      title: t('projects.clearTitle'),
      message: t('projects.clearBody', { n: store.list().length }),
      ok: t('projects.clearAll'),
      danger: true
    });
    if (!ok) return;
    saveDebounced.cancel();
    thumbDebounced.cancel();
    await store.clearAll();
    state.settings = Object.assign({}, StoreCore.DEFAULT_SETTINGS, { lang: state.lang, theme: state.settings.theme });
    store.setMeta({ settings: state.settings, tourDone: true });
    await createWelcome(true);
    toast(t('projects.cleared'), 'success');
    UI.ProjectsView.refresh();
  }

  /** 第一次打开或清空后：放一个示例项目，所有页面立刻有内容可看 */
  async function createWelcome(blank) {
    let p;
    if (blank) {
      p = newProjectObject({
        name: t('project.untitled'),
        doc: Doc.createDoc({ width: 512, height: 512 }),
        palette: Palette.createPalette({ base: '#4F46E5', lang: state.lang }),
        meta: { preset: 'square', cropPreview: false }
      });
    } else {
      const r = Templates.instantiate('cafe-badge', { lang: state.lang, measure });
      p = newProjectObject({
        name: r.brand,
        doc: r.doc,
        palette: r.palette,
        meta: { preset: 'square', cropPreview: false }
      });
    }
    setProject(p);
    await saveNow(false);
    thumbDebounced();
  }

  /** 按钮执行异步操作时禁用并显示转圈，防止重复点击 */
  async function runBusy(el, fn) {
    if (el.disabled || el.classList.contains('is-busy')) return;
    el.disabled = true;
    el.classList.add('is-busy');
    el.setAttribute('aria-busy', 'true');
    try {
      await fn();
    } catch (e) {
      toast(t('export.failed', { reason: errorText(e) }), 'error');
    } finally {
      el.disabled = false;
      el.classList.remove('is-busy');
      el.removeAttribute('aria-busy');
    }
  }

  function markTourDone() {
    if (store) store.setMeta({ tourDone: true });
  }

  // ---------- 快捷键 ----------

  function onKeyDown(e) {
    if (!ready || !state.project) return;
    if (UI.Tour.isActive()) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;
    const lower = key.length === 1 ? key.toLowerCase() : key;
    if (mod && lower === 's') {
      e.preventDefault();
      saveNow(true);
      return;
    }
    if (UI.dialogs.isOpen()) return;
    if (UI.dom.isTyping()) return;
    if (UI.Canvas.isEditingText()) return;
    if (key === '?' || (e.shiftKey && e.code === 'Slash')) {
      e.preventDefault();
      UI.Tour.openShortcuts();
      return;
    }
    if (mod && lower === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && lower === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if (mod && lower === 'e') {
      e.preventDefault();
      UI.Export.open();
      return;
    }
    if (state.page !== 'editor') return;
    if (key === ' ') {
      e.preventDefault();
      if (!e.repeat) UI.Canvas.setSpace(true);
      return;
    }
    if (key === 'Escape') {
      if (UI.Canvas.cancelSession()) return;
      if (state.tool !== 'select') return setTool('select');
      if (state.selection.length) return setSelection([]);
      if (state.scope) {
        state.scope = null;
        return render();
      }
      return;
    }
    if (mod) {
      if (lower === 'c') return void (copySelection(false) && e.preventDefault());
      if (lower === 'x') {
        e.preventDefault();
        return void copySelection(true);
      }
      if (lower === 'v') {
        e.preventDefault();
        return paste();
      }
      if (lower === 'd') {
        e.preventDefault();
        return duplicateSelection();
      }
      if (lower === 'a') {
        e.preventDefault();
        return selectAll();
      }
      if (lower === 'g') {
        e.preventDefault();
        return e.shiftKey ? ungroupSelection() : groupSelection();
      }
      if (e.code === 'BracketRight') {
        e.preventDefault();
        return arrange(e.shiftKey ? 'top' : 'up');
      }
      if (e.code === 'BracketLeft') {
        e.preventDefault();
        return arrange(e.shiftKey ? 'bottom' : 'down');
      }
      if (e.shiftKey && lower === 'l') {
        e.preventDefault();
        return toggleFlag('locked');
      }
      if (e.shiftKey && lower === 'h') {
        e.preventDefault();
        return toggleFlag('hidden');
      }
      return;
    }
    if (key === 'Delete' || key === 'Backspace') {
      e.preventDefault();
      return deleteSelection();
    }
    if (key.startsWith('Arrow')) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
      const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
      return nudge(dx, dy);
    }
    if (key === 'Tab' && document.activeElement === $('#canvasWrap')) {
      e.preventDefault();
      return cycleSelection(e.shiftKey);
    }
    if (key === 'Enter') {
      const sel = selectedElements();
      if (sel.length === 1 && (sel[0].type === 'text' || sel[0].type === 'arctext')) {
        e.preventDefault();
        return UI.Canvas.openTextEditor(sel[0].id);
      }
      if (sel.length === 1 && sel[0].type === 'group') {
        e.preventDefault();
        return actions['enter-group']();
      }
      return;
    }
    if (e.shiftKey && e.code === 'Digit1') {
      e.preventDefault();
      return UI.Canvas.fit();
    }
    if (e.shiftKey && e.code === 'Digit0') {
      e.preventDefault();
      return UI.Canvas.zoomTo(1);
    }
    if (key === '+' || key === '=') return UI.Canvas.zoomBy(1.25);
    if (key === '-' || key === '_') return UI.Canvas.zoomBy(0.8);
    const tools = { v: 'select', t: 'text', r: 'rect', o: 'ellipse', p: 'polygon', s: 'star', l: 'line', h: 'hand' };
    if (!e.shiftKey && !e.altKey && tools[lower]) return setTool(tools[lower]);
  }

  function onKeyUp(e) {
    if (e.key === ' ') UI.Canvas.setSpace(false);
  }

  // ---------- 操作注册 ----------

  function registerCoreActions() {
    registerActions({
      view: (el) => switchPage(el.dataset.view),
      tool: (el) => setTool(el.dataset.tool),
      undo,
      redo,
      align: (el) => align(el.dataset.mode),
      distribute: (el) => distribute(el.dataset.axis),
      arrange: (el) => arrange(el.dataset.op),
      group: groupSelection,
      ungroup: ungroupSelection,
      duplicate: () => duplicateSelection(),
      delete: deleteSelection,
      'toggle-lock': () => toggleFlag('locked'),
      'toggle-hide': () => toggleFlag('hidden'),
      'align-menu': (el) =>
        UI.dialogs.menu(el, [
          { heading: state.selection.length > 1 ? t('align.toSelection') : t('align.toCanvas') },
          { label: t('align.left'), action: 'align', data: { mode: 'left' }, icon: 'align-left' },
          { label: t('align.hcenter'), action: 'align', data: { mode: 'hcenter' }, icon: 'align-hcenter' },
          { label: t('align.right'), action: 'align', data: { mode: 'right' }, icon: 'align-right' },
          { label: t('align.top'), action: 'align', data: { mode: 'top' }, icon: 'align-top' },
          { label: t('align.vcenter'), action: 'align', data: { mode: 'vcenter' }, icon: 'align-vcenter' },
          { label: t('align.bottom'), action: 'align', data: { mode: 'bottom' }, icon: 'align-bottom' },
          '-',
          {
            label: t('align.distH'),
            action: 'distribute',
            data: { axis: 'h' },
            icon: 'dist-h',
            disabled: state.selection.length < 3
          },
          {
            label: t('align.distV'),
            action: 'distribute',
            data: { axis: 'v' },
            icon: 'dist-v',
            disabled: state.selection.length < 3
          }
        ]),
      'zoom-in': () => UI.Canvas.zoomBy(1.25),
      'zoom-out': () => UI.Canvas.zoomBy(0.8),
      'zoom-fit': () => UI.Canvas.fit(),
      'zoom-set': (el) => UI.Canvas.zoomTo(Number(el.dataset.zoom)),
      'zoom-menu': (el) =>
        UI.dialogs.menu(el, [
          { label: t('tool.zoomFit'), action: 'zoom-fit', icon: 'fit', kbd: 'Shift+1' },
          '-',
          { label: '50%', action: 'zoom-set', data: { zoom: 0.5 } },
          { label: '100%', action: 'zoom-set', data: { zoom: 1 }, kbd: 'Shift+0' },
          { label: '200%', action: 'zoom-set', data: { zoom: 2 } },
          { label: '400%', action: 'zoom-set', data: { zoom: 4 } }
        ]),
      'toggle-setting': (el) => setSetting(el.dataset.key, !state.settings[el.dataset.key]),
      'toggle-crop': () => {
        state.project.meta.cropPreview = !state.project.meta.cropPreview;
        commit('cropPreview');
      },
      'doc-bg-toggle': () => {
        const d = doc();
        d.background = d.background ? null : '#FFFFFF';
        commit('background');
      },
      'left-tab': (el) => showLeftTab(el.dataset.tab),
      'mobile-panel': (el) => setMobilePanel(el.dataset.panel),
      'toggle-lang': () => setLang(state.lang === 'en' ? 'zh' : 'en'),
      'cycle-theme': () => {
        const order = ['system', 'light', 'dark'];
        const next = order[(order.indexOf(state.settings.theme) + 1) % order.length];
        setSetting('theme', next);
        toast(t('theme.current', { mode: t('theme.' + next) }));
      },
      'save-now': () => saveNow(true),
      'export-current-json': () => exportProjectJson(),
      'banner-dismiss': (el) => removeBanner(el.dataset.banner),
      'banner-export-raw': () =>
        downloadText(JSON.stringify(store.rawDump(), null, 2), 'brand-studio-raw-' + UI.dom.today() + '.json')
    });
  }

  /** 全局点击分发：任何带 data-action 的元素都在这里找到处理函数 */
  function onClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    const fn = actions[el.dataset.action];
    if (!fn) {
      console.warn('[brand-studio] 未注册的操作：' + el.dataset.action);
      return;
    }
    if (el.tagName === 'A' || el.tagName === 'BUTTON') e.preventDefault();
    const r = fn(el, e);
    if (r && typeof r.then === 'function') r.catch((err) => toast(errorText(err), 'error'));
  }

  // ---------- 启动 ----------

  const measure = UI.platform.measure;

  async function boot() {
    document.querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = String(icon(el.dataset.icon));
    });
    UI.dialogs.init(App);
    UI.Canvas.init(App);
    UI.Panels.init(App);
    UI.PaletteView.init(App);
    UI.ProjectsView.init(App);
    UI.Export.init(App);
    UI.Generate.init(App);
    UI.Tour.init(App);
    registerCoreActions();
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => UI.Canvas.setSpace(false));

    const nameInput = $('#projectName');
    nameInput.addEventListener('change', () => {
      const v = nameInput.value.trim().slice(0, Project.MAX_NAME);
      if (!v) {
        nameInput.value = state.project.name;
        return;
      }
      if (v !== state.project.name) {
        state.project.name = v;
        markDirty();
      }
    });
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') nameInput.blur();
    });
    $('#presetSelect').addEventListener('change', (e) => applyPreset(e.target.value));

    const blobs = await UI.platform.openIdb();
    let kv;
    try {
      // 某些浏览器在禁用存储时读取 localStorage 本身就会抛错
      kv = root.localStorage;
    } catch (e) {
      kv = null;
    }
    store = StoreCore.createStore({ kv, blobs });
    App.store = store;
    const st = await store.init();
    const meta = store.getMeta();
    state.meta = meta;
    state.settings = Object.assign({}, StoreCore.DEFAULT_SETTINGS, meta.settings);
    state.lang = i18n.setLang(state.settings.lang);
    applyStaticI18n();
    applyTheme();
    UI.Canvas.applyLanguage();
    if (media && media.addEventListener) media.addEventListener('change', () => applyTheme());

    for (const p of st.problems) {
      if (p.code === 'memoryMode') {
        addBanner({
          id: 'memory',
          kind: 'error',
          text: t('storage.memoryMode'),
          dismissible: false,
          actions: [{ label: t('projects.exportJson'), action: 'export-current-json' }]
        });
      } else if (p.code === 'indexRebuilt') {
        addBanner({
          id: 'index',
          kind: 'warn',
          text: t('storage.indexRebuilt', { n: p.count, key: p.backupKey || '-' }),
          actions: [{ label: t('storage.downloadRaw'), action: 'banner-export-raw' }]
        });
      } else if (p.code === 'metaCorrupt') {
        addBanner({
          id: 'meta',
          kind: 'warn',
          text: t('storage.metaCorrupt', { key: p.backupKey || '-' }),
          actions: [{ label: t('storage.downloadRaw'), action: 'banner-export-raw' }]
        });
      }
    }
    if (!blobs && store.persistent) {
      addBanner({ id: 'noidb', kind: 'warn', text: t('storage.noIdb') });
    }

    // 打开上次的项目；没有项目时放一个示例项目
    const list = store.list();
    let opened = false;
    const lastId = meta.lastProjectId && store.entry(meta.lastProjectId) ? meta.lastProjectId : list[0] && list[0].id;
    if (lastId) {
      const r = await store.load(lastId, state.lang);
      if (r.ok) {
        setProject(r.project);
        setSaveState(store.persistent ? 'saved' : 'memory');
        opened = true;
      } else {
        showDamaged(lastId, r);
      }
    }
    if (!opened) await createWelcome(false);

    switchPage('editor');
    showLeftTab('layers');
    ready = true;
    BS.ready = true;
    if (!meta.tourDone) setTimeout(() => UI.Tour.start(), 300);

    window.addEventListener('beforeunload', (e) => {
      const unsaved =
        ['dirty', 'saving', 'error'].includes(state.save.state) ||
        (store && !store.persistent && state.project && Doc.count(doc()) > 0);
      if (state.save.state === 'dirty') saveNow(false);
      if (unsaved && state.save.state !== 'saved') {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.save.state === 'dirty') saveNow(false);
    });
  }

  const App = {
    VERSION,
    state,
    t,
    get store() {
      return store;
    },
    set store(v) {
      store = v;
    },
    measure,
    registerActions,
    doc,
    selectedElements,
    setSelection,
    commit,
    live,
    render,
    renderNow,
    undo,
    redo,
    toast,
    errorText,
    updateZoom,
    setTool,
    makeElement,
    insertShape,
    insertIcon,
    applyTemplate,
    replaceBrandText,
    applyDocField,
    setPalette,
    openProject,
    createProject,
    useDesign,
    renameProject,
    duplicateProject,
    deleteProject,
    exportProjectJson,
    ensureThumb,
    exportBackup,
    importJson,
    loadSamples,
    clearAllData,
    runBusy,
    showLeftTab,
    markTourDone,
    setSetting,
    setLang,
    saveNow,
    actions,
    get history() {
      return history;
    }
  };
  BS.app = App;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof self !== 'undefined' ? self : this);
