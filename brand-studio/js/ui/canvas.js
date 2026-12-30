/* 品牌设计生成器 · 画布：渲染、选择、拖动、缩放手柄、旋转、框选、平移缩放、绘制新图形、文字编辑
 * 文档层用 Svg.renderContent（编辑器模式）生成，与导出共用一套序列化；选择框和手柄画在屏幕坐标的覆盖层里，
 * 线宽和手柄大小不随缩放变化。
 */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { Doc, Geom, Svg, Util, Fonts } = BS;
  const { $, html } = UI.dom;

  const CREATE_TOOLS = ['rect', 'ellipse', 'polygon', 'star', 'line', 'text', 'arctext'];
  const DRAG_START = 3;
  const SNAP_PX = 6;
  const ROT_OFFSET = 26;

  let App;
  let wrap;
  let viewport;
  let docLayer;
  let overlay;
  let gridRect;
  let gridPath;
  let gridPattern;
  let artBg;
  let artFill;
  let artFrame;
  let clipRect;
  let safeRect;
  let cropMask;
  let cropRing;
  let emptyHint;
  let tip;
  let te;
  let ta;

  let lastDocHtml = '';
  let session = null;
  let hoverId = null;
  let guides = [];
  let marquee = null;
  let spaceDown = false;
  let textEditing = null;
  const pointers = new Map();
  let pinch = null;
  const coarse = root.matchMedia ? root.matchMedia('(pointer: coarse)').matches : false;
  const HANDLE = coarse ? 14 : 9;

  const doc = () => App.state.project.doc;
  const view = () => App.state.view;

  function rect() {
    return wrap.getBoundingClientRect();
  }

  /** 屏幕（客户区）坐标 → 文档坐标 */
  function toDoc(clientX, clientY) {
    const r = rect();
    const v = view();
    return { x: (clientX - r.left - v.panX) / v.zoom, y: (clientY - r.top - v.panY) / v.zoom };
  }

  /** 文档坐标 → 画布容器内坐标 */
  function toScreen(p) {
    const v = view();
    return { x: p.x * v.zoom + v.panX, y: p.y * v.zoom + v.panY };
  }

  function fmt(v) {
    return Util.fmt(v, 2);
  }

  // ---------- 初始化 ----------

  function init(app) {
    App = app;
    wrap = $('#canvasWrap');
    wrap.innerHTML = String(html`
      <svg id="stage" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <pattern id="bs-checker" width="16" height="16" patternUnits="userSpaceOnUse">
            <rect class="checker-a" width="16" height="16"></rect>
            <rect class="checker-b" width="8" height="8"></rect>
            <rect class="checker-b" x="8" y="8" width="8" height="8"></rect>
          </pattern>
          <pattern id="bs-grid" width="16" height="16" patternUnits="userSpaceOnUse">
            <path id="gridPath" class="grid-line" d="M16 0H0V16"></path>
          </pattern>
          <clipPath id="bs-artclip"><rect id="artClipRect" x="0" y="0" width="1" height="1"></rect></clipPath>
        </defs>
        <g id="viewport">
          <rect id="artBg" x="0" y="0" fill="url(#bs-checker)"></rect>
          <rect id="artFill" x="0" y="0"></rect>
          <g id="docLayer" clip-path="url(#bs-artclip)"></g>
          <rect id="gridRect" x="0" y="0" fill="url(#bs-grid)" pointer-events="none"></rect>
          <rect id="safeRect" class="safe-area" vector-effect="non-scaling-stroke" pointer-events="none"></rect>
          <path id="cropMask" class="crop-mask" pointer-events="none"></path>
          <circle id="cropRing" class="crop-ring" vector-effect="non-scaling-stroke" pointer-events="none"></circle>
          <rect
            id="artFrame"
            class="artboard-frame"
            x="0"
            y="0"
            vector-effect="non-scaling-stroke"
            pointer-events="none"
          ></rect>
        </g>
        <g id="overlay"></g>
      </svg>
      <div class="canvas-empty" id="canvasEmpty" hidden></div>
      <div class="measure-tip" id="measureTip" hidden></div>
      <div class="text-editor" id="textEditor" role="dialog" hidden>
        <label class="sr-only" for="textEditorInput" id="textEditorLabel"></label>
        <textarea id="textEditorInput" class="textarea" maxlength="${Doc.LIMITS.maxText}"></textarea>
        <div class="row">
          <span id="textEditorHint"></span
          ><button type="button" class="btn sm primary" data-action="text-editor-done" id="textEditorDone"></button>
        </div>
      </div>
    `);
    // #stage 的尺寸由 CSS 铺满容器，脚本里不需要引用它
    viewport = $('#viewport');
    docLayer = $('#docLayer');
    overlay = $('#overlay');
    gridRect = $('#gridRect');
    gridPath = $('#gridPath');
    gridPattern = $('#bs-grid');
    artBg = $('#artBg');
    artFill = $('#artFill');
    artFrame = $('#artFrame');
    clipRect = $('#artClipRect');
    safeRect = $('#safeRect');
    cropMask = $('#cropMask');
    cropRing = $('#cropRing');
    emptyHint = $('#canvasEmpty');
    tip = $('#measureTip');
    te = $('#textEditor');
    ta = $('#textEditorInput');

    wrap.addEventListener('pointerdown', onPointerDown);
    wrap.addEventListener('pointermove', onPointerMove);
    wrap.addEventListener('pointerup', onPointerUp);
    wrap.addEventListener('pointercancel', onPointerCancel);
    wrap.addEventListener('lostpointercapture', (e) => {
      if (session && session.pointerId === e.pointerId) onPointerUp(e);
    });
    wrap.addEventListener('pointerleave', () => {
      if (!session && hoverId) {
        hoverId = null;
        renderOverlay();
      }
    });
    wrap.addEventListener('wheel', onWheel, { passive: false });
    wrap.addEventListener('dblclick', onDblClick);
    wrap.addEventListener('contextmenu', (e) => {
      if (e.target.closest('#textEditor')) return;
      e.preventDefault();
    });
    ta.addEventListener('input', onTextInput);
    ta.addEventListener('keydown', onTextKey);
    ta.addEventListener('blur', () => {
      setTimeout(() => {
        if (textEditing && !te.contains(document.activeElement)) finishTextEdit(true);
      }, 0);
    });
    te.addEventListener('pointerdown', (e) => e.stopPropagation());
    if (root.ResizeObserver) {
      new root.ResizeObserver(() => {
        if (view().autoFit) fit();
        else render();
      }).observe(wrap);
    }
    App.registerActions({ 'text-editor-done': () => finishTextEdit(true) });
  }

  function applyLanguage() {
    $('#textEditorLabel').textContent = App.t('canvas.editText');
    te.setAttribute('aria-label', App.t('canvas.editText'));
    $('#textEditorHint').textContent = App.t('canvas.editTextHint');
    $('#textEditorDone').textContent = App.t('common.done');
    wrap.setAttribute('aria-label', App.t('canvas.label'));
  }

  // ---------- 视图 ----------

  /** 让画板完整显示在可视区中央 */
  function fit() {
    if (!App || !App.state.project) return;
    const r = rect();
    if (!r.width || !r.height) return;
    const d = doc();
    const pad = r.width < 600 ? 20 : 56;
    const z = Util.clamp(Math.min((r.width - pad * 2) / d.width, (r.height - pad * 2) / d.height), 0.05, 8);
    const v = view();
    v.zoom = z;
    v.panX = (r.width - d.width * z) / 2;
    v.panY = (r.height - d.height * z) / 2;
    v.autoFit = true;
    render();
    App.updateZoom();
  }

  /** 以容器内某点为锚缩放（缺省为中心） */
  function setZoom(z, anchor) {
    const r = rect();
    const v = view();
    const nz = Util.clamp(z, 0.05, 16);
    const ax = anchor ? anchor.x : r.width / 2;
    const ay = anchor ? anchor.y : r.height / 2;
    const dx = (ax - v.panX) / v.zoom;
    const dy = (ay - v.panY) / v.zoom;
    v.zoom = nz;
    v.panX = ax - dx * nz;
    v.panY = ay - dy * nz;
    v.autoFit = false;
    render();
    App.updateZoom();
  }

  function zoomBy(f) {
    setZoom(view().zoom * f);
  }

  function zoomTo(z) {
    setZoom(z);
  }

  // ---------- 渲染 ----------

  function render() {
    if (!App || !App.state.project) return;
    renderDoc();
    renderOverlay();
    if (textEditing) positionTextEditor();
  }

  function renderDoc() {
    const d = doc();
    const v = view();
    const s = App.state.settings;
    viewport.setAttribute(
      'transform',
      'translate(' + fmt(v.panX) + ' ' + fmt(v.panY) + ') scale(' + Util.round(v.zoom, 5) + ')'
    );
    for (const r of [artBg, artFill, artFrame, clipRect, gridRect]) {
      r.setAttribute('width', d.width);
      r.setAttribute('height', d.height);
    }
    artFill.setAttribute('fill', d.background || 'none');
    artBg.style.display = d.background ? 'none' : '';
    const { defs, body } = Svg.renderContent(d, { mode: 'editor', prefix: 'ed', measure: App.measure, zoom: v.zoom });
    const markup = defs + body;
    if (markup !== lastDocHtml) {
      docLayer.innerHTML = markup;
      lastDocHtml = markup;
    }
    // 网格
    gridRect.style.display = s.showGrid ? '' : 'none';
    if (s.showGrid) {
      const g = s.gridSize;
      gridPattern.setAttribute('width', g);
      gridPattern.setAttribute('height', g);
      gridPath.setAttribute('d', 'M' + g + ' 0H0V' + g);
      gridPath.setAttribute('stroke-width', fmt(1 / v.zoom));
    }
    // 安全边距
    safeRect.style.display = s.showSafeArea ? '' : 'none';
    if (s.showSafeArea) {
      const m = s.safeMargin * Math.min(d.width, d.height);
      safeRect.setAttribute('x', fmt(m));
      safeRect.setAttribute('y', fmt(m));
      safeRect.setAttribute('width', fmt(Math.max(0, d.width - 2 * m)));
      safeRect.setAttribute('height', fmt(Math.max(0, d.height - 2 * m)));
    }
    // 头像圆形裁切预览
    const crop = !!App.state.project.meta.cropPreview;
    cropMask.style.display = crop ? '' : 'none';
    cropRing.style.display = crop ? '' : 'none';
    if (crop) {
      const r = Math.min(d.width, d.height) / 2;
      const cx = d.width / 2;
      const cy = d.height / 2;
      cropMask.setAttribute(
        'd',
        'M0 0H' +
          d.width +
          'V' +
          d.height +
          'H0Z' +
          'M' +
          fmt(cx - r) +
          ' ' +
          fmt(cy) +
          'a' +
          fmt(r) +
          ' ' +
          fmt(r) +
          ' 0 1 0 ' +
          fmt(2 * r) +
          ' 0a' +
          fmt(r) +
          ' ' +
          fmt(r) +
          ' 0 1 0 ' +
          fmt(-2 * r) +
          ' 0Z'
      );
      cropRing.setAttribute('cx', fmt(cx));
      cropRing.setAttribute('cy', fmt(cy));
      cropRing.setAttribute('r', fmt(r));
    }
    const empty = !d.elements.length;
    emptyHint.hidden = !empty;
    if (empty) emptyHint.textContent = App.t('canvas.empty');
    wrap.classList.toggle('tool-create', CREATE_TOOLS.includes(App.state.tool));
  }

  function poly(points, cls) {
    return (
      '<polygon class="' +
      cls +
      '" pointer-events="none" points="' +
      points.map((p) => fmt(p.x) + ',' + fmt(p.y)).join(' ') +
      '"/>'
    );
  }

  function outlineFor(el, cls) {
    if (el.type === 'group' || !el.rotation) {
      const b = Doc.aabb(el);
      if (!b) return '';
      return poly(
        [
          { x: b.x, y: b.y },
          { x: b.x + b.w, y: b.y },
          { x: b.x + b.w, y: b.y + b.h },
          { x: b.x, y: b.y + b.h }
        ].map(toScreen),
        cls
      );
    }
    return poly(Geom.corners(el, el.rotation).map(toScreen), cls);
  }

  function cursorClass(handle, rot) {
    const base = { e: 0, w: 0, se: 45, nw: 45, s: 90, n: 90, sw: 135, ne: 135 }[handle];
    let a = (((base + rot) % 180) + 180) % 180;
    const opts = [0, 45, 90, 135, 180];
    a = opts.reduce((best, o) => (Math.abs(o - a) < Math.abs(best - a) ? o : best), 0);
    return { 0: 'cur-ew', 45: 'cur-nwse', 90: 'cur-ns', 135: 'cur-nesw', 180: 'cur-ew' }[a];
  }

  /** 当前选区用于手柄的框：单个非组合元素用自身框 + 旋转，其他情况用并集框 */
  function selectionFrame() {
    const sel = App.selectedElements();
    if (!sel.length) return null;
    if (sel.length === 1 && sel[0].type !== 'group') return { box: sel[0], rot: sel[0].rotation || 0, single: sel[0] };
    return { box: Doc.boundsOf(sel), rot: 0, single: null };
  }

  function handleList(frame) {
    const el = frame.single;
    if (el && el.type === 'line') return ['e', 'w'];
    if (el && (el.type === 'text' || el.type === 'arctext')) return ['nw', 'ne', 'se', 'sw'];
    return Geom.HANDLES;
  }

  function renderOverlay() {
    if (!App || !App.state.project) return;
    const parts = [];
    const d = doc();
    const sel = App.selectedElements();
    if (App.state.scope) {
      const g = Doc.get(d, App.state.scope);
      if (g) parts.push(outlineFor(g, 'scope-outline'));
    }
    if (hoverId && !App.state.selection.includes(hoverId) && !session) {
      const h = Doc.get(d, hoverId);
      if (h) parts.push(outlineFor(h, 'hover-outline'));
    }
    const frame = selectionFrame();
    const hideHandles = session && (session.type === 'move' || session.type === 'rotate') && session.moved;
    if (frame && frame.box) {
      const anyLocked = sel.some((e) => e.locked);
      if (!frame.single) sel.forEach((e) => parts.push(outlineFor(e, 'sel-outline thin')));
      parts.push(poly(Geom.corners(frame.box, frame.rot).map(toScreen), 'sel-outline' + (anyLocked ? ' locked' : '')));
      if (!anyLocked && !hideHandles) {
        const hs = HANDLE;
        for (const h of handleList(frame)) {
          const p = toScreen(Geom.handlePoint(frame.box, frame.rot, h));
          parts.push(
            '<rect class="handle ' +
              cursorClass(h, frame.rot) +
              '" data-handle="' +
              h +
              '" x="' +
              fmt(p.x - hs / 2) +
              '" y="' +
              fmt(p.y - hs / 2) +
              '" width="' +
              hs +
              '" height="' +
              hs +
              '" rx="2" transform="rotate(' +
              fmt(frame.rot) +
              ' ' +
              fmt(p.x) +
              ' ' +
              fmt(p.y) +
              ')"/>'
          );
        }
        // 旋转手柄：在框顶边中点外侧
        const c = Geom.center(frame.box);
        const v = view();
        const topLocal = { x: c.x, y: c.y - frame.box.h / 2 };
        const knobLocal = { x: c.x, y: c.y - frame.box.h / 2 - ROT_OFFSET / v.zoom };
        const top = toScreen(Geom.rotatePoint(topLocal, c, frame.rot));
        const knob = toScreen(Geom.rotatePoint(knobLocal, c, frame.rot));
        parts.push(
          '<line class="rot-stem" pointer-events="none" x1="' +
            fmt(top.x) +
            '" y1="' +
            fmt(top.y) +
            '" x2="' +
            fmt(knob.x) +
            '" y2="' +
            fmt(knob.y) +
            '"/>'
        );
        parts.push(
          '<circle class="rot-handle" data-handle="rot" cx="' +
            fmt(knob.x) +
            '" cy="' +
            fmt(knob.y) +
            '" r="' +
            (HANDLE / 2 + 1) +
            '"/>'
        );
      }
    }
    if (marquee) {
      const a = toScreen({ x: marquee.x, y: marquee.y });
      parts.push(
        '<rect class="marquee" pointer-events="none" x="' +
          fmt(a.x) +
          '" y="' +
          fmt(a.y) +
          '" width="' +
          fmt(marquee.w * view().zoom) +
          '" height="' +
          fmt(marquee.h * view().zoom) +
          '"/>'
      );
    }
    const r = rect();
    for (const g of guides) {
      if (g.axis === 'x') {
        const x = toScreen({ x: g.pos, y: 0 }).x;
        parts.push(
          '<line class="snap-guide" pointer-events="none" x1="' +
            fmt(x) +
            '" y1="0" x2="' +
            fmt(x) +
            '" y2="' +
            fmt(r.height) +
            '"/>'
        );
      } else {
        const y = toScreen({ x: 0, y: g.pos }).y;
        parts.push(
          '<line class="snap-guide" pointer-events="none" x1="0" y1="' +
            fmt(y) +
            '" x2="' +
            fmt(r.width) +
            '" y2="' +
            fmt(y) +
            '"/>'
        );
      }
    }
    overlay.innerHTML = parts.join('');
  }

  // ---------- 吸附 ----------

  function snapTargets(excludeIds) {
    const d = doc();
    const s = App.state.settings;
    const xs = [];
    const ys = [];
    if (s.snapObjects) {
      xs.push(0, d.width / 2, d.width);
      ys.push(0, d.height / 2, d.height);
      if (s.showSafeArea) {
        const m = s.safeMargin * Math.min(d.width, d.height);
        xs.push(m, d.width - m);
        ys.push(m, d.height - m);
      }
      const ex = new Set(excludeIds);
      const list = Doc.listOf(d, App.state.scope) || d.elements;
      for (const el of list) {
        if (ex.has(el.id) || el.hidden) continue;
        const b = Doc.aabb(el);
        if (!b) continue;
        xs.push(b.x, b.x + b.w / 2, b.x + b.w);
        ys.push(b.y, b.y + b.h / 2, b.y + b.h);
      }
    }
    return { xs, ys };
  }

  function snapEnabled(e) {
    return !e.altKey;
  }

  // ---------- 指针 ----------

  function targetId(e) {
    const node = e.target.closest && e.target.closest('[data-id]');
    if (!node || !docLayer.contains(node)) return null;
    return node.dataset.id;
  }

  /**
   * 指针下面的文档元素。按下时画布会捕获指针（setPointerCapture），Chromium 随后把 click / dblclick
   * 都派发给画布容器本身，e.target 不再是被点中的图形，所以双击时按坐标再查一次。
   */
  function idAtPointer(e) {
    const direct = targetId(e);
    if (direct) return direct;
    const node = document.elementFromPoint(e.clientX, e.clientY);
    const g = node && node.closest ? node.closest('[data-id]') : null;
    return g && docLayer.contains(g) ? g.dataset.id : null;
  }

  function snapshot(ids) {
    return ids.map((id) => Util.deepClone(Doc.get(doc(), id)));
  }

  /** 把会话开始时保存的元素放回原处（每次指针移动都从初始状态重新计算，避免误差累积） */
  function restore(originals) {
    const d = doc();
    for (const o of originals) {
      if (!o) continue;
      const f = Doc.find(d, o.id);
      if (f) f.list[f.index] = Util.deepClone(o);
    }
  }

  function onPointerDown(e) {
    if (e.target.closest('#textEditor')) return;
    if (textEditing) finishTextEdit(true);
    if (e.button === 2) return;
    wrap.focus({ preventScroll: true });
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      // 双指捏合缩放
      if (session) cancelSession();
      const [a, b] = Array.from(pointers.values());
      const r = rect();
      pinch = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        zoom: view().zoom,
        mid: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top },
        pan: { x: view().panX, y: view().panY }
      };
      return;
    }
    if (pointers.size > 2) return;
    const p = toDoc(e.clientX, e.clientY);
    const base = { pointerId: e.pointerId, startClient: { x: e.clientX, y: e.clientY }, start: p, moved: false };

    if (e.button === 1 || spaceDown || App.state.tool === 'hand') {
      startSession(e, Object.assign(base, { type: 'pan', pan: { x: view().panX, y: view().panY } }));
      return;
    }
    const handleEl = e.target.closest('[data-handle]');
    if (handleEl) {
      const frame = selectionFrame();
      if (!frame) return;
      const ids = App.state.selection.slice();
      if (handleEl.dataset.handle === 'rot') {
        const c = Geom.center(frame.box);
        startSession(
          e,
          Object.assign(base, {
            type: 'rotate',
            ids,
            orig: snapshot(ids),
            center: c,
            startAngle: Geom.angleOf(c, p),
            rot0: frame.single ? frame.single.rotation : 0,
            single: !!frame.single
          })
        );
      } else {
        startSession(
          e,
          Object.assign(base, {
            type: 'resize',
            handle: handleEl.dataset.handle,
            ids,
            orig: snapshot(ids),
            box: { x: frame.box.x, y: frame.box.y, w: frame.box.w, h: frame.box.h },
            rot: frame.rot,
            single: frame.single ? frame.single.id : null,
            targets: snapTargets(ids)
          })
        );
      }
      return;
    }
    if (CREATE_TOOLS.includes(App.state.tool)) {
      startSession(e, Object.assign(base, { type: 'create', tool: App.state.tool, el: null }));
      return;
    }
    const hit = targetId(e);
    if (hit) {
      let id = Doc.selectableAncestor(doc(), hit, App.state.scope);
      if (id === null && App.state.scope) {
        // 点到了当前组合外面：退出组合
        App.state.scope = null;
        id = Doc.selectableAncestor(doc(), hit, null);
      }
      const multi = e.shiftKey || e.metaKey || e.ctrlKey;
      const already = App.state.selection.includes(id);
      if (multi) {
        App.setSelection(already ? App.state.selection.filter((x) => x !== id) : App.state.selection.concat(id));
        if (already) return;
      } else if (!already) {
        App.setSelection([id]);
      }
      const ids = App.state.selection.filter((x) => {
        const el = Doc.get(doc(), x);
        return el && !el.locked;
      });
      if (!ids.length) return;
      startSession(
        e,
        Object.assign(base, {
          type: 'move',
          ids,
          clickedId: id,
          wasSelected: already && !multi,
          dup: e.altKey,
          orig: snapshot(ids),
          box: Doc.boundsOf(ids.map((x) => Doc.get(doc(), x))),
          targets: snapTargets(ids)
        })
      );
      return;
    }
    // 空白处
    if (e.pointerType === 'touch') {
      startSession(e, Object.assign(base, { type: 'pan', pan: { x: view().panX, y: view().panY }, tapClear: true }));
      return;
    }
    if (App.state.scope) App.state.scope = null;
    const additive = e.shiftKey || e.metaKey || e.ctrlKey;
    if (!additive && App.state.selection.length) App.setSelection([]);
    startSession(e, Object.assign(base, { type: 'marquee', additive, baseSel: App.state.selection.slice() }));
  }

  function startSession(e, s) {
    session = s;
    try {
      wrap.setPointerCapture(e.pointerId);
    } catch (err) {
      /* 某些合成事件不支持捕获 */
    }
    if (s.type === 'pan') wrap.classList.add('is-panning');
  }

  function screenDist(e) {
    return Math.hypot(e.clientX - session.startClient.x, e.clientY - session.startClient.y);
  }

  function onPointerMove(e) {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const r = rect();
      const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
      const v = view();
      const z = Util.clamp((pinch.zoom * dist) / Math.max(1, pinch.dist), 0.05, 16);
      const dx = (pinch.mid.x - pinch.pan.x) / pinch.zoom;
      const dy = (pinch.mid.y - pinch.pan.y) / pinch.zoom;
      v.zoom = z;
      v.panX = mid.x - dx * z;
      v.panY = mid.y - dy * z;
      v.autoFit = false;
      render();
      App.updateZoom();
      return;
    }
    if (!session) {
      updateHover(e);
      return;
    }
    if (e.pointerId !== session.pointerId) return;
    const p = toDoc(e.clientX, e.clientY);
    switch (session.type) {
      case 'pan': {
        const v = view();
        v.panX = session.pan.x + (e.clientX - session.startClient.x);
        v.panY = session.pan.y + (e.clientY - session.startClient.y);
        v.autoFit = false;
        if (screenDist(e) > DRAG_START) session.moved = true;
        render();
        break;
      }
      case 'move':
        moveSession(e, p);
        break;
      case 'resize':
        resizeSession(e, p);
        break;
      case 'rotate':
        rotateSession(e, p);
        break;
      case 'marquee':
        marqueeSession(e, p);
        break;
      case 'create':
        createSession(e, p);
        break;
    }
  }

  function moveSession(e, p) {
    if (!session.moved) {
      if (screenDist(e) < DRAG_START) return;
      session.moved = true;
      if (session.dup) {
        // Alt + 拖动：复制一份再拖
        const ids = Doc.duplicate(doc(), session.ids, 0, 0);
        session.ids = ids;
        session.orig = snapshot(ids);
        App.state.selection = ids;
      }
    }
    let dx = p.x - session.start.x;
    let dy = p.y - session.start.y;
    if (e.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    guides = [];
    if (snapEnabled(e) && session.box) {
      const s = App.state.settings;
      const r = Geom.snapMove(session.box, dx, dy, session.targets, SNAP_PX / view().zoom, s.snapGrid ? s.gridSize : 0);
      dx = e.shiftKey && dx === 0 ? 0 : r.dx;
      dy = e.shiftKey && dy === 0 ? 0 : r.dy;
      guides = r.guides;
    }
    restore(session.orig);
    for (const id of session.ids) Doc.translate(Doc.get(doc(), id), dx, dy);
    Doc.refreshGroups(doc());
    showTip(e, Math.round(session.box.x + dx) + ', ' + Math.round(session.box.y + dy));
    App.live();
  }

  function resizeSession(e, p) {
    session.moved = true;
    const d = doc();
    let pointer = p;
    guides = [];
    if (snapEnabled(e) && !session.rot) {
      const thr = SNAP_PX / view().zoom;
      const s = App.state.settings;
      const sx = Geom.snapValue(p.x, session.targets.xs, thr);
      const sy = Geom.snapValue(p.y, session.targets.ys, thr);
      pointer = {
        x: sx !== null ? sx : s.snapGrid ? Math.round(p.x / s.gridSize) * s.gridSize : p.x,
        y: sy !== null ? sy : s.snapGrid ? Math.round(p.y / s.gridSize) * s.gridSize : p.y
      };
      if (sx !== null) guides.push({ axis: 'x', pos: sx });
      if (sy !== null) guides.push({ axis: 'y', pos: sy });
    }
    restore(session.orig);
    const single = session.single ? Doc.get(d, session.single) : null;
    const forceRatio = single && (single.type === 'text' || single.type === 'arctext');
    const nb = Geom.resizeBox(session.box, session.rot, session.handle, pointer, {
      keepRatio: e.shiftKey || forceRatio,
      fromCenter: e.altKey,
      minSize: 2
    });
    if (single) {
      if (single.type === 'text') {
        const s = nb.w / session.box.w;
        single.text.size = Util.clamp(Util.round(session.orig[0].text.size * s, 1), 1, 2000);
        single.text.letterSpacing = Util.round(session.orig[0].text.letterSpacing * s, 2);
        const lay = Fonts.layoutText(single.text, App.measure);
        const c = Geom.center(nb);
        single.w = lay.w;
        single.h = lay.h;
        single.x = c.x - lay.w / 2;
        single.y = c.y - lay.h / 2;
      } else if (single.type === 'arctext') {
        const s = nb.w / session.box.w;
        single.text.size = Util.clamp(Util.round(session.orig[0].text.size * s, 1), 1, 2000);
        single.text.letterSpacing = Util.round(session.orig[0].text.letterSpacing * s, 2);
        Doc.setBox(single, nb);
      } else if (single.type === 'line') {
        const c = Geom.center(nb);
        single.w = nb.w;
        single.x = c.x - nb.w / 2;
        single.y = c.y - single.h / 2;
      } else {
        Doc.setBox(single, nb);
      }
    } else {
      const sx = session.box.w ? nb.w / session.box.w : 1;
      const sy = session.box.h ? nb.h / session.box.h : 1;
      const anchorHandle = Geom.oppositeHandle(session.handle);
      const anchor = e.altKey ? Geom.center(session.box) : Geom.handlePoint(session.box, 0, anchorHandle);
      const nAnchor = e.altKey ? Geom.center(nb) : Geom.handlePoint(nb, 0, anchorHandle);
      for (const id of session.ids) {
        const el = Doc.get(d, id);
        Doc.scaleAbout(el, anchor, sx, sy, { measure: App.measure });
        Doc.translate(el, nAnchor.x - anchor.x, nAnchor.y - anchor.y);
      }
    }
    Doc.refreshGroups(d);
    showTip(e, Math.round(nb.w) + ' × ' + Math.round(nb.h));
    App.live();
  }

  function rotateSession(e, p) {
    session.moved = true;
    let delta = Geom.angleOf(session.center, p) - session.startAngle;
    if (e.shiftKey) delta = Geom.snapAngle(session.rot0 + delta, 15) - session.rot0;
    restore(session.orig);
    const d = doc();
    if (session.single) {
      const el = Doc.get(d, session.ids[0]);
      el.rotation = Geom.normalizeAngle(session.rot0 + delta);
      showTip(e, Math.round(el.rotation) + '°');
    } else {
      for (const id of session.ids) Doc.rotateAbout(Doc.get(d, id), session.center, delta);
      showTip(e, Math.round(Geom.normalizeAngle(delta)) + '°');
    }
    Doc.refreshGroups(d);
    App.live();
  }

  function marqueeSession(e, p) {
    if (!session.moved && screenDist(e) < DRAG_START) return;
    session.moved = true;
    marquee = Geom.rectFromPoints(session.start, p);
    const list = Doc.listOf(doc(), App.state.scope) || doc().elements;
    const hits = list
      .filter((el) => !el.hidden && !el.locked && Geom.intersects(marquee, Doc.aabb(el) || { x: 0, y: 0, w: 0, h: 0 }))
      .map((el) => el.id);
    const next = session.additive ? Array.from(new Set(session.baseSel.concat(hits))) : hits;
    App.state.selection = next;
    App.render({ canvas: false });
    renderOverlay();
  }

  function createSession(e, p) {
    if (!session.moved && screenDist(e) < DRAG_START) return;
    session.moved = true;
    const s = App.state.settings;
    const snapP = (q) =>
      s.snapGrid && snapEnabled(e)
        ? { x: Math.round(q.x / s.gridSize) * s.gridSize, y: Math.round(q.y / s.gridSize) * s.gridSize }
        : q;
    const a = snapP(session.start);
    let b = snapP(p);
    if (session.tool === 'text' || session.tool === 'arctext') return;
    if (!session.el) {
      session.el = App.makeElement(session.tool, {});
      Doc.insert(doc(), [session.el], App.state.scope);
      App.state.selection = [session.el.id];
    }
    const el = Doc.get(doc(), session.el.id);
    if (session.tool === 'line') {
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let ang = Math.atan2(dy, dx) * (180 / Math.PI);
      if (e.shiftKey) ang = Geom.snapAngle(ang, 45);
      const len = Math.max(2, Math.hypot(dx, dy));
      const rad = (ang * Math.PI) / 180;
      dx = Math.cos(rad) * len;
      dy = Math.sin(rad) * len;
      el.w = len;
      el.x = a.x + dx / 2 - len / 2;
      el.y = a.y + dy / 2 - el.h / 2;
      el.rotation = Geom.normalizeAngle(ang);
      showTip(e, Math.round(len) + 'px · ' + Math.round(ang) + '°');
    } else {
      if (e.shiftKey) {
        const side = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
        b = { x: a.x + Math.sign(b.x - a.x || 1) * side, y: a.y + Math.sign(b.y - a.y || 1) * side };
      }
      const r = Geom.rectFromPoints(a, b);
      el.x = r.x;
      el.y = r.y;
      el.w = Math.max(2, r.w);
      el.h = Math.max(2, r.h);
      showTip(e, Math.round(r.w) + ' × ' + Math.round(r.h));
    }
    Doc.refreshGroups(doc());
    App.live();
  }

  function onPointerUp(e) {
    pointers.delete(e.pointerId);
    if (pinch) {
      if (pointers.size < 2) pinch = null;
      return;
    }
    if (!session || e.pointerId !== session.pointerId) return;
    const s = session;
    session = null;
    wrap.classList.remove('is-panning');
    hideTip();
    guides = [];
    marquee = null;
    switch (s.type) {
      case 'pan':
        if (s.tapClear && !s.moved) {
          App.state.scope = null;
          App.setSelection([]);
        }
        break;
      case 'move':
        if (s.moved) App.commit(s.dup ? 'duplicate' : 'move');
        else if (s.wasSelected && App.state.selection.length > 1) App.setSelection([s.clickedId]);
        break;
      case 'resize':
        if (s.moved) App.commit('resize');
        break;
      case 'rotate':
        if (s.moved) App.commit('rotate');
        break;
      case 'marquee':
        App.render();
        break;
      case 'create': {
        if (!s.el) {
          const el = App.makeElement(s.tool, { cx: s.start.x, cy: s.start.y });
          Doc.insert(doc(), [el], App.state.scope);
          App.state.selection = [el.id];
          App.setTool('select');
          App.commit('add');
          if (el.type === 'text' || el.type === 'arctext') openTextEditor(el.id);
        } else {
          App.setTool('select');
          App.commit('add');
        }
        break;
      }
    }
    renderOverlay();
  }

  function onPointerCancel(e) {
    pointers.delete(e.pointerId);
    pinch = null;
    if (session && e.pointerId === session.pointerId) cancelSession();
  }

  /** 取消当前拖动（Esc）：恢复到拖动前 */
  function cancelSession() {
    if (!session) return false;
    const s = session;
    session = null;
    if (s.orig && s.moved) restore(s.orig);
    if (s.type === 'create' && s.el) Doc.remove(doc(), [s.el.id]);
    if (s.type === 'move' && s.dup && s.moved) {
      Doc.remove(doc(), s.ids);
      App.state.selection = [];
    }
    if (s.type === 'pan') {
      view().panX = s.pan.x;
      view().panY = s.pan.y;
    }
    wrap.classList.remove('is-panning');
    guides = [];
    marquee = null;
    hideTip();
    Doc.refreshGroups(doc());
    App.render();
    return true;
  }

  function updateHover(e) {
    const hit = targetId(e);
    const id = hit ? Doc.selectableAncestor(doc(), hit, App.state.scope) : null;
    if (id !== hoverId) {
      hoverId = id;
      renderOverlay();
    }
  }

  function onWheel(e) {
    if (e.target.closest('#textEditor')) return;
    e.preventDefault();
    const r = rect();
    if (e.ctrlKey || e.metaKey) {
      // 触控板捏合也会产生带 ctrlKey 的 wheel 事件
      const f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025));
      setZoom(view().zoom * f, { x: e.clientX - r.left, y: e.clientY - r.top });
    } else {
      const k = e.deltaMode === 1 ? 16 : 1;
      const v = view();
      v.panX -= (e.shiftKey ? e.deltaY : e.deltaX) * k;
      v.panY -= (e.shiftKey ? 0 : e.deltaY) * k;
      v.autoFit = false;
      render();
    }
  }

  function onDblClick(e) {
    if (e.target.closest('#textEditor')) return;
    const hit = idAtPointer(e);
    if (!hit) {
      if (App.state.scope) {
        App.state.scope = null;
        App.render();
      }
      return;
    }
    const d = doc();
    const id = Doc.selectableAncestor(d, hit, App.state.scope);
    const el = id && Doc.get(d, id);
    if (!el) return;
    if (el.type === 'group') {
      // 进入组合，选中点到的子元素
      App.state.scope = el.id;
      const child = Doc.selectableAncestor(d, hit, el.id);
      App.setSelection(child ? [child] : []);
      App.toast(App.t('canvas.enteredGroup'));
      return;
    }
    if (el.type === 'text' || el.type === 'arctext') openTextEditor(el.id);
  }

  function showTip(e, text) {
    const r = rect();
    tip.hidden = false;
    tip.textContent = text;
    tip.style.left = Math.min(r.width - 80, e.clientX - r.left + 14) + 'px';
    tip.style.top = Math.max(4, e.clientY - r.top - 30) + 'px';
  }

  function hideTip() {
    tip.hidden = true;
  }

  // ---------- 文字编辑浮层 ----------

  function openTextEditor(id) {
    const el = Doc.get(doc(), id);
    if (!el || (el.type !== 'text' && el.type !== 'arctext') || el.locked) return;
    textEditing = { id, original: el.text.content, changed: false };
    te.hidden = false;
    ta.value = el.text.content;
    positionTextEditor();
    ta.focus();
    ta.select();
  }

  function positionTextEditor() {
    const el = Doc.get(doc(), textEditing.id);
    if (!el) return finishTextEdit(false);
    const b = Doc.aabb(el);
    const r = rect();
    const a = toScreen({ x: b.x, y: b.y + b.h });
    const w = te.offsetWidth || 280;
    const h = te.offsetHeight || 140;
    const left = Util.clamp(a.x + (b.w * view().zoom) / 2 - w / 2, 8, Math.max(8, r.width - w - 8));
    let top = a.y + 10;
    if (top + h > r.height - 8) top = Math.max(8, toScreen({ x: 0, y: b.y }).y - h - 10);
    te.style.left = left + 'px';
    te.style.top = top + 'px';
  }

  function onTextInput() {
    if (!textEditing) return;
    const el = Doc.get(doc(), textEditing.id);
    if (!el) return;
    el.text.content = ta.value.slice(0, Doc.LIMITS.maxText);
    textEditing.changed = el.text.content !== textEditing.original;
    if (el.type === 'text') Doc.fitText(el, App.measure, 'align');
    Doc.refreshGroups(doc());
    App.live();
  }

  function onTextKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finishTextEdit(false);
    } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      finishTextEdit(true);
    }
    e.stopPropagation();
  }

  /** 结束文字编辑：keep=false 时还原 */
  function finishTextEdit(keep) {
    if (!textEditing) return;
    const st = textEditing;
    textEditing = null;
    te.hidden = true;
    const el = Doc.get(doc(), st.id);
    if (el && !keep) {
      el.text.content = st.original;
      if (el.type === 'text') Doc.fitText(el, App.measure, 'align');
      Doc.refreshGroups(doc());
      App.live();
    } else if (el && st.changed) {
      App.commit('editText');
    }
    wrap.focus({ preventScroll: true });
  }

  function isEditingText() {
    return !!textEditing;
  }

  function isBusy() {
    return !!session;
  }

  function setSpace(down) {
    spaceDown = down;
    wrap.classList.toggle('space-pan', down);
  }

  /** 当前可视区中心对应的文档坐标（新元素放这里，如果它在画板内） */
  function viewCenter() {
    const r = rect();
    const d = doc();
    const c = toDoc(r.left + r.width / 2, r.top + r.height / 2);
    if (c.x < 0 || c.y < 0 || c.x > d.width || c.y > d.height) return { x: d.width / 2, y: d.height / 2 };
    return c;
  }

  function resetDocCache() {
    lastDocHtml = '';
  }

  UI.Canvas = {
    init,
    applyLanguage,
    render,
    renderOverlay,
    fit,
    setZoom,
    zoomBy,
    zoomTo,
    toDoc,
    cancelSession,
    openTextEditor,
    finishTextEdit,
    isEditingText,
    isBusy,
    setSpace,
    viewCenter,
    resetDocCache,
    CREATE_TOOLS
  };
})(typeof self !== 'undefined' ? self : this);
