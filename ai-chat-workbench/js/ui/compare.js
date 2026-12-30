/**
 * 并排对比视图：新建对比（选 2~4 个模型）、分栏实时流式显示、每栏统计 / 评分 / 最佳、
 * 发给全部或只追问某一栏、栏宽拖动调整、小屏改为标签页切换、导出。
 */
(function (root) {
  'use strict';
  const AIWB = root.AIWB;
  const core = root.AIWBCore;
  const { util, compare: C, exporter: X } = core;
  const { $, $$, esc, toast } = AIWB.dom;
  const icon = AIWB.icon;
  const t = (k, p) => AIWB.i18n.t(k, p);
  const app = () => AIWB.app;
  const act = AIWB.act;
  const parts = () => AIWB.chatParts;

  const MIN_COL_PX = 240;
  const ui = { target: new Map(), tab: new Map(), stick: new Map() };
  const paintQueue = new Map();
  let paintPending = false;

  function runKey(cmp, col) {
    return 'cmp:' + cmp.id + ':' + col.id;
  }
  function anyRunning(cmp) {
    return AIWB.runner.anyRunning('cmp:' + cmp.id + ':');
  }
  function cmpById(id) {
    return app().state.compares.get(id) || null;
  }
  function isShown(cmp) {
    const s = app().state;
    return s.view === 'compare' && s.activeCmpId === cmp.id;
  }
  function colSel(id) {
    return '[data-col-id="' + (root.CSS && root.CSS.escape ? root.CSS.escape(id) : id) + '"]';
  }
  function colIndex(cmp, col) {
    return cmp.columns.indexOf(col) + 1;
  }

  /* ---------- 新建对比 ---------- */

  /**
   * 新建对比时默认勾选的模型：演示模式勾 3 个演示模型；
   * 有真实接口时先从不同接口各取第一个模型（对比不同服务商是最常见的用法），不够 2 个再按顺序补齐。
   * 默认只勾 2 个真实模型：每多一栏就多一次计费请求。
   */
  function defaultPicks(groups, demo) {
    if (demo) return groups.filter((g) => g.demo).flatMap((g) => g.items.map((it) => it.key));
    const real = groups.filter((g) => !g.demo);
    const picks = [];
    real.forEach((g) => {
      if (g.items.length && picks.length < C.MIN_COLUMNS) picks.push(g.items[0].key);
    });
    real.forEach((g) =>
      g.items.forEach((it) => {
        if (picks.length < C.MIN_COLUMNS && !picks.includes(it.key)) picks.push(it.key);
      })
    );
    return picks;
  }

  function newFormHtml() {
    const groups = app().modelGroups();
    const chosen = new Set(defaultPicks(groups, app().isDemoMode()));
    const picks = groups
      .map((g) => {
        const items = g.items
          .map((it) => {
            const checked = chosen.has(it.key);
            return (
              '<label class="pick"><input type="checkbox" name="pick" value="' +
              esc(it.key) +
              '" data-change="cmp-pick"' +
              (checked ? ' checked' : '') +
              '><span class="pick-box" aria-hidden="true">' +
              icon('check') +
              '</span><span class="pick-label">' +
              esc(it.label) +
              '</span></label>'
            );
          })
          .join('');
        return (
          '<div class="pick-group"><h3 class="pick-title">' +
          esc(g.label) +
          '</h3><div class="pick-grid">' +
          items +
          '</div></div>'
        );
      })
      .join('');
    return (
      '<section class="view view-compare-new" aria-labelledby="cmp-new-title"><div class="new-cmp card">' +
      '<div class="new-cmp-head"><span class="new-cmp-icon" aria-hidden="true">' +
      icon('columns') +
      '</span><div><h1 id="cmp-new-title">' +
      esc(t('compare.newTitle')) +
      '</h1><p class="muted">' +
      esc(t('compare.newDesc')) +
      '</p></div></div>' +
      (groups.length
        ? '<fieldset class="picks"><legend id="pick-legend"></legend>' + picks + '</fieldset>'
        : '<p class="empty-note">' + esc(t('compare.noModels')) + '</p>') +
      '<label class="field"><span class="field-label">' +
      esc(t('compare.preset')) +
      '</span><select class="input" id="cmp-new-preset">' +
      app().presetOptionsHtml(app().state.settings.defaults.presetId, false) +
      '</select></label><div class="new-cmp-foot"><button type="button" class="btn btn-primary btn-lg" id="cmp-create" data-action="cmp-create">' +
      icon('columns') +
      '<span>' +
      esc(t('compare.start')) +
      '</span></button></div></div></section>'
    );
  }

  function updatePicks() {
    const boxes = $$('input[name="pick"]');
    const n = boxes.filter((b) => b.checked).length;
    boxes.forEach((b) => {
      b.disabled = !b.checked && n >= C.MAX_COLUMNS;
      const pick = b.closest('.pick');
      pick.classList.toggle('is-disabled', b.disabled);
      pick.classList.toggle('is-checked', b.checked);
    });
    const legend = $('#pick-legend');
    if (legend) legend.textContent = t('compare.pickModels', { n });
    const btn = $('#cmp-create');
    if (btn) btn.disabled = n < C.MIN_COLUMNS || n > C.MAX_COLUMNS;
  }

  /* ---------- 对比视图 ---------- */

  function shellHtml(cmp) {
    return (
      '<section class="view view-compare" data-cmp="' +
      esc(cmp.id) +
      '" data-lang="' +
      esc(AIWB.i18n.getLang()) +
      '" aria-labelledby="cmp-title"><div class="view-head"><div class="head-title"><h1 id="cmp-title" class="title-text"></h1>' +
      '<button type="button" class="icon-btn icon-btn-sm" data-action="cmp-rename-current" aria-label="' +
      esc(t('chat.rename')) +
      '" title="' +
      esc(t('chat.rename')) +
      '">' +
      icon('edit') +
      '</button></div><div class="head-tools">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="cmp-add" data-action="cmp-add-col">' +
      icon('plus') +
      '<span>' +
      esc(t('compare.addColumn')) +
      '</span></button><button type="button" class="chip" data-action="cmp-settings" aria-label="' +
      esc(t('compare.settings')) +
      '">' +
      icon('sliders') +
      '<span class="chip-text" id="cmp-preset-chip"></span></button>' +
      '<button type="button" class="icon-btn" data-action="cmp-export-md-current" aria-label="' +
      esc(t('chat.exportMd')) +
      '" title="' +
      esc(t('chat.exportMd')) +
      '">' +
      icon('download') +
      '</button><button type="button" class="icon-btn" data-action="cmp-menu-current" aria-haspopup="menu" aria-expanded="false" aria-label="' +
      esc(t('compare.more')) +
      '" title="' +
      esc(t('compare.more')) +
      '">' +
      icon('more') +
      '</button></div></div>' +
      '<div class="cmp-tabs" id="cmp-tabs" role="tablist" aria-label="' +
      esc(t('compare.tabs')) +
      '"></div><div class="cmp-grid" id="cmp-grid"></div>' +
      '<div class="composer cmp-composer"><div class="composer-box"><label class="target-chip"><span class="target-label">' +
      esc(t('compare.target')) +
      '</span><select id="cmp-target" data-change="cmp-target"></select>' +
      icon('chevronDown', 'chev') +
      '</label><label class="sr-only" for="cmp-input">' +
      esc(t('compare.inputAria')) +
      '</label><textarea id="cmp-input" class="composer-input" rows="1"></textarea>' +
      '<button type="button" class="send-btn" id="cmp-send" data-action="cmp-send" aria-label="' +
      esc(t('chat.send')) +
      '" title="' +
      esc(t('chat.send')) +
      '">' +
      icon('send') +
      '</button><button type="button" class="send-btn is-stop" id="cmp-stop" data-action="cmp-stop-all" hidden aria-label="' +
      esc(t('compare.stopAll')) +
      '" title="' +
      esc(t('compare.stopAll')) +
      '">' +
      icon('stop') +
      '</button></div><div class="composer-foot"><span class="ctx-info" id="cmp-info"></span><span class="composer-hint">' +
      esc(t('compare.hint')) +
      '</span></div></div></section>'
    );
  }

  function starsHtml(col) {
    let html = '<div class="stars" role="group" aria-label="' + esc(t('compare.rating')) + '">';
    for (let i = 1; i <= 5; i++) {
      const on = col.rating >= i;
      html +=
        '<button type="button" class="star' +
        (on ? ' is-on' : '') +
        '" data-action="cmp-rate" data-col="' +
        esc(col.id) +
        '" data-value="' +
        i +
        '" aria-pressed="' +
        (col.rating === i) +
        '" aria-label="' +
        esc(t('compare.rate', { n: i })) +
        '">' +
        icon(on ? 'starFill' : 'star') +
        '</button>';
    }
    return html + '</div>';
  }

  function colHeadHtml(cmp, col, leaders) {
    const running = AIWB.runner.isRunning(runKey(cmp, col));
    const s = C.columnStats(col);
    const idx = colIndex(cmp, col);
    const statBits = [];
    if (s) {
      if (s.ttftMs != null) statBits.push(t('chat.statTtft', { v: util.formatDuration(s.ttftMs) }));
      if (s.totalMs != null && s.status !== 'streaming')
        statBits.push(t('chat.statTotal', { v: util.formatDuration(s.totalMs) }));
      statBits.push(t('chat.statChars', { n: util.formatNumber(s.chars) }));
      if (s.usage && s.status !== 'streaming')
        statBits.push(
          t(s.usageEstimated ? 'compare.statUsageEst' : 'chat.statUsage', {
            in: s.usage.input != null ? util.formatNumber(s.usage.input) : '?',
            out: s.usage.output != null ? util.formatNumber(s.usage.output) : '?'
          })
        );
      if (s.charsPerSec && s.status === 'done') statBits.push(t('chat.statSpeed', { v: Math.round(s.charsPerSec) }));
    }
    const leadTtft = leaders.ttft === col.id;
    const leadTotal = leaders.total === col.id;
    // 两项都领先时合成一个标记，避免栏头换行
    const leadHtml =
      leadTtft || leadTotal
        ? '<span class="lead" title="' +
          esc(
            [leadTtft ? t('compare.fastestTtft') : '', leadTotal ? t('compare.fastestTotal') : '']
              .filter(Boolean)
              .join(' · ')
          ) +
          '">' +
          icon('sparkle') +
          esc(
            leadTtft && leadTotal
              ? t('compare.fastestBoth')
              : leadTtft
                ? t('compare.fastestTtft')
                : t('compare.fastestTotal')
          ) +
          '</span>'
        : '';
    const last = C.latestAssistant(col);
    return (
      '<header class="cmp-col-head"><div class="col-row"><span class="col-index" aria-hidden="true">' +
      idx +
      '</span><label class="select-chip select-chip-sm"><span class="sr-only">' +
      esc(t('compare.changeModel')) +
      '</span><select data-change="cmp-col-model" data-col="' +
      esc(col.id) +
      '"' +
      (running ? ' disabled' : '') +
      '>' +
      app().modelOptionsHtml(col.modelKey) +
      '</select>' +
      icon('chevronDown', 'chev') +
      '</label><button type="button" class="icon-btn icon-btn-sm" data-action="cmp-col-menu" data-col="' +
      esc(col.id) +
      '" aria-haspopup="menu" aria-expanded="false" aria-label="' +
      esc(t('compare.colMenu', { n: idx })) +
      '">' +
      icon('more') +
      '</button></div><div class="col-stats">' +
      (statBits.length
        ? statBits.map((b) => '<span class="stat">' + esc(b) + '</span>').join('')
        : '<span class="stat muted">' + esc(t(running ? 'chat.waiting' : 'compare.colEmpty')) + '</span>') +
      '</div><div class="col-row col-actions">' +
      starsHtml(col) +
      '<button type="button" class="chip chip-sm best-btn' +
      (col.best ? ' is-on' : '') +
      '" data-action="cmp-best" data-col="' +
      esc(col.id) +
      '" aria-pressed="' +
      col.best +
      '" title="' +
      esc(t(col.best ? 'compare.unmarkBest' : 'compare.markBest')) +
      '">' +
      icon('trophy') +
      '<span>' +
      esc(t('compare.best')) +
      '</span></button>' +
      leadHtml +
      '<span class="spacer"></span>' +
      (running
        ? '<button type="button" class="icon-btn icon-btn-sm" data-action="cmp-stop-col" data-col="' +
          esc(col.id) +
          '" aria-label="' +
          esc(t('compare.stopCol')) +
          '" title="' +
          esc(t('compare.stopCol')) +
          '">' +
          icon('stop') +
          '</button>'
        : last
          ? '<button type="button" class="icon-btn icon-btn-sm" data-action="cmp-retry-col" data-col="' +
            esc(col.id) +
            '" aria-label="' +
            esc(t('compare.retryCol')) +
            '" title="' +
            esc(t('compare.retryCol')) +
            '">' +
            icon('refresh') +
            '</button>'
          : '') +
      '</div></header>'
    );
  }

  function colMsgHtml(cmp, col, m) {
    if (m.role === 'user')
      return (
        '<div class="cmsg cmsg-user" data-msg="' +
        esc(m.id) +
        '"><div class="bubble">' +
        esc(m.content) +
        '</div></div>'
      );
    const streaming = m.status === 'streaming';
    return (
      '<div class="cmsg cmsg-assistant" data-msg="' +
      esc(m.id) +
      '"' +
      (streaming ? ' aria-busy="true"' : '') +
      '><div class="cmsg-body">' +
      parts().assistantBodyHtml(m, { showModel: false }) +
      '</div>' +
      (!streaming && m.content
        ? '<div class="msg-meta"><span class="stats">' +
          parts()
            .statsParts(m)
            .map((s) => '<span class="stat">' + esc(s) + '</span>')
            .join('') +
          '</span><span class="msg-actions"><button type="button" class="icon-btn icon-btn-sm" data-action="cmp-copy-msg" data-col="' +
          esc(col.id) +
          '" data-id="' +
          esc(m.id) +
          '" aria-label="' +
          esc(t('chat.copy')) +
          '" title="' +
          esc(t('chat.copy')) +
          '">' +
          icon('copy') +
          '</button></span></div>'
        : '') +
      '</div>'
    );
  }

  function colBodyHtml(cmp, col) {
    if (!col.messages.length)
      return '<div class="col-empty">' + icon('chat') + '<p>' + esc(t('compare.colWaiting')) + '</p></div>';
    return col.messages.map((m) => colMsgHtml(cmp, col, m)).join('');
  }

  function colHtml(cmp, col, leaders, active) {
    return (
      '<section class="cmp-col' +
      (col.best ? ' is-best' : '') +
      (active ? ' is-tab-active' : '') +
      '" data-col-id="' +
      esc(col.id) +
      '" id="cmp-col-' +
      esc(col.id) +
      '" role="tabpanel" aria-label="' +
      esc(t('compare.columnLabel', { n: colIndex(cmp, col), model: app().modelLabel(col.modelKey) })) +
      '">' +
      colHeadHtml(cmp, col, leaders) +
      '<div class="cmp-col-body">' +
      colBodyHtml(cmp, col) +
      '</div></section>'
    );
  }

  function gridTemplate(cmp) {
    return cmp.columns.map((c) => 'minmax(0, ' + (c.width || 1) + 'fr)').join(' var(--resizer-w) ');
  }

  function renderGrid(cmp) {
    const grid = $('#cmp-grid');
    if (!grid) return;
    const scrolls = {};
    $$('.cmp-col', grid).forEach((el) => {
      const body = el.querySelector('.cmp-col-body');
      if (body) scrolls[el.getAttribute('data-col-id')] = body.scrollTop;
    });
    const leaders = C.leaders(cmp);
    const tab = Math.min(ui.tab.get(cmp.id) || 0, cmp.columns.length - 1);
    let html = '';
    cmp.columns.forEach((col, i) => {
      if (i > 0)
        html +=
          '<div class="cmp-resizer" role="separator" aria-orientation="vertical" tabindex="0" data-index="' +
          (i - 1) +
          '" aria-label="' +
          esc(t('compare.resize')) +
          '" title="' +
          esc(t('compare.resize')) +
          '"></div>';
      html += colHtml(cmp, col, leaders, i === tab);
    });
    grid.innerHTML = html;
    grid.style.setProperty('--cmp-cols', gridTemplate(cmp));
    grid.setAttribute('data-count', String(cmp.columns.length));
    $$('.cmp-col', grid).forEach((el) => {
      const id = el.getAttribute('data-col-id');
      const body = el.querySelector('.cmp-col-body');
      if (!body) return;
      if (ui.stick.get(id) !== false) body.scrollTop = body.scrollHeight;
      else if (scrolls[id] !== undefined) body.scrollTop = scrolls[id];
      body.addEventListener(
        'scroll',
        () => ui.stick.set(id, body.scrollHeight - body.scrollTop - body.clientHeight < 60),
        { passive: true }
      );
    });
    renderTabs(cmp);
  }

  function renderTabs(cmp) {
    const tabs = $('#cmp-tabs');
    if (!tabs) return;
    const tab = Math.min(ui.tab.get(cmp.id) || 0, cmp.columns.length - 1);
    tabs.innerHTML = cmp.columns
      .map(
        (col, i) =>
          '<button type="button" role="tab" class="cmp-tab' +
          (i === tab ? ' is-active' : '') +
          '" data-action="cmp-tab" data-index="' +
          i +
          '" aria-selected="' +
          (i === tab) +
          '" aria-controls="cmp-col-' +
          esc(col.id) +
          '"><span class="col-index">' +
          (i + 1) +
          '</span><span class="cmp-tab-label">' +
          esc(app().modelLabel(col.modelKey)) +
          '</span>' +
          (AIWB.runner.isRunning(runKey(cmp, col)) ? '<span class="dot-live" aria-hidden="true"></span>' : '') +
          '</button>'
      )
      .join('');
  }

  function renderHead(cmp) {
    const title = $('#cmp-title');
    if (title) title.textContent = app().cmpTitle(cmp);
    const add = $('#cmp-add');
    if (add) add.disabled = cmp.columns.length >= C.MAX_COLUMNS || anyRunning(cmp);
    const chip = $('#cmp-preset-chip');
    if (chip) chip.textContent = app().presetLabelOf(cmp);
  }

  function renderComposer(cmp) {
    const sel = $('#cmp-target');
    if (!sel) return;
    let target = ui.target.get(cmp.id) || 'all';
    if (target !== 'all' && !C.findColumn(cmp, target)) target = 'all';
    ui.target.set(cmp.id, target);
    sel.innerHTML =
      '<option value="all"' +
      (target === 'all' ? ' selected' : '') +
      '>' +
      esc(t('compare.targetAll')) +
      '</option>' +
      cmp.columns
        .map(
          (col, i) =>
            '<option value="' +
            esc(col.id) +
            '"' +
            (target === col.id ? ' selected' : '') +
            '>' +
            esc(t('compare.targetOne', { n: i + 1, model: app().modelLabel(col.modelKey) })) +
            '</option>'
        )
        .join('');
    const input = $('#cmp-input');
    const col = target === 'all' ? null : C.findColumn(cmp, target);
    // 小屏输入框很窄，用短提示，避免占位文字折行被截断
    if (app().isMobile()) input.placeholder = t(col ? 'compare.placeholderOneShort' : 'compare.placeholderShort');
    else
      input.placeholder = col
        ? t('compare.placeholderOne', { model: app().modelLabel(col.modelKey) })
        : t('compare.placeholder', { n: cmp.columns.length });
    const running = anyRunning(cmp);
    $('#cmp-send').hidden = running;
    $('#cmp-stop').hidden = !running;
    const info = $('#cmp-info');
    if (info) {
      const q = C.firstQuestion(cmp);
      info.textContent = q
        ? t('compare.info', { n: cmp.columns.length })
        : t('compare.infoEmpty', { n: cmp.columns.length });
    }
  }

  function autosize(box) {
    box.style.height = 'auto';
    const max = Math.max(100, Math.round(root.innerHeight * 0.3));
    box.style.height = Math.min(box.scrollHeight, max) + 'px';
    box.style.overflowY = box.scrollHeight > max ? 'auto' : 'hidden';
  }

  const coarse = root.matchMedia ? root.matchMedia('(pointer: coarse)') : null;

  function bindShell(section, cmp) {
    const box = $('#cmp-input', section);
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
      if (coarse && coarse.matches && !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      send(cmp);
    });
    box.addEventListener('input', () => autosize(box));
    const grid = $('#cmp-grid', section);
    // 拖动分隔条调整栏宽（Pointer Events，鼠标、触控笔都可以）
    grid.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest('.cmp-resizer');
      if (!handle) return;
      e.preventDefault();
      const index = Number(handle.getAttribute('data-index'));
      const startX = e.clientX;
      const start = cmp.columns.map((c) => c.width || 1);
      const total = colsWidth(grid);
      handle.setPointerCapture(e.pointerId);
      handle.classList.add('is-dragging');
      const move = (ev) => {
        const widths = C.resizePair(start, index, ev.clientX - startX, total, MIN_COL_PX);
        widths.forEach((w, i) => (cmp.columns[i].width = w));
        grid.style.setProperty('--cmp-cols', gridTemplate(cmp));
      };
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        handle.classList.remove('is-dragging');
        app().saveCmp(cmp, false);
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
    grid.addEventListener('keydown', (e) => {
      const handle = e.target.closest('.cmp-resizer');
      if (!handle || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home')) return;
      e.preventDefault();
      if (e.key === 'Home') resetWidths(cmp);
      else {
        const index = Number(handle.getAttribute('data-index'));
        const widths = C.resizePair(
          cmp.columns.map((c) => c.width || 1),
          index,
          e.key === 'ArrowLeft' ? -32 : 32,
          colsWidth(grid),
          MIN_COL_PX
        );
        widths.forEach((w, i) => (cmp.columns[i].width = w));
        grid.style.setProperty('--cmp-cols', gridTemplate(cmp));
        app().saveCmp(cmp, false);
      }
    });
    grid.addEventListener('dblclick', (e) => {
      if (e.target.closest('.cmp-resizer')) resetWidths(cmp);
    });
  }

  function colsWidth(grid) {
    const handles = $$('.cmp-resizer', grid).reduce((sum, h) => sum + h.getBoundingClientRect().width, 0);
    return Math.max(1, grid.getBoundingClientRect().width - handles);
  }

  function resetWidths(cmp) {
    C.equalWidths(cmp.columns.length).forEach((w, i) => (cmp.columns[i].width = w));
    const grid = $('#cmp-grid');
    if (grid) grid.style.setProperty('--cmp-cols', gridTemplate(cmp));
    app().saveCmp(cmp, false);
  }

  function render(main) {
    const s = app().state;
    const cmp = s.activeCmpId ? cmpById(s.activeCmpId) : null;
    if (!cmp) {
      s.activeCmpId = null;
      main.innerHTML = newFormHtml();
      updatePicks();
      return;
    }
    let section = main.querySelector('.view-compare');
    if (
      !section ||
      section.getAttribute('data-cmp') !== cmp.id ||
      section.getAttribute('data-lang') !== AIWB.i18n.getLang()
    ) {
      main.innerHTML = shellHtml(cmp);
      section = main.querySelector('.view-compare');
      bindShell(section, cmp);
    }
    renderHead(cmp);
    renderGrid(cmp);
    renderComposer(cmp);
  }

  function refresh(cmp) {
    if (!isShown(cmp)) return;
    renderHead(cmp);
    renderGrid(cmp);
    renderComposer(cmp);
  }

  /** 流式刷新某一栏正在生成的消息（按帧合并） */
  function paint(cmp, col, msg) {
    if (!isShown(cmp)) return;
    paintQueue.set(col.id, { col, msg });
    if (paintPending) return;
    paintPending = true;
    const raf = root.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
    raf(() => {
      paintPending = false;
      paintQueue.forEach(({ col: c, msg: m }) => {
        if (m.status !== 'streaming') return;
        const colEl = document.querySelector(colSel(c.id));
        if (!colEl) return;
        const el = colEl.querySelector(
          '[data-msg="' + (root.CSS && root.CSS.escape ? root.CSS.escape(m.id) : m.id) + '"] .cmsg-body'
        );
        if (el) el.innerHTML = parts().assistantBodyHtml(m, { showModel: false });
        const stats = colEl.querySelector('.col-stats');
        const s = C.columnStats(c);
        if (stats && s && s.ttftMs != null && !stats.getAttribute('data-ttft')) {
          stats.setAttribute('data-ttft', '1');
          stats.innerHTML =
            '<span class="stat">' +
            esc(t('chat.statTtft', { v: util.formatDuration(s.ttftMs) })) +
            '</span><span class="stat muted">' +
            esc(t('chat.generating')) +
            '</span>';
        }
        const body = colEl.querySelector('.cmp-col-body');
        if (body && ui.stick.get(c.id) !== false) body.scrollTop = body.scrollHeight;
      });
      paintQueue.clear();
    });
  }

  /* ---------- 发送 ---------- */

  async function runColumn(cmp, col, opts) {
    const msg = { id: util.uid('m'), role: 'assistant', content: '', createdAt: Date.now(), status: 'streaming' };
    const history = col.messages.slice();
    col.messages.push(msg);
    ui.stick.set(col.id, true);
    refresh(cmp);
    const t0 = Date.now();
    await AIWB.runner.generate({
      key: runKey(cmp, col),
      modelKey: col.modelKey,
      history,
      msg,
      entity: cmp,
      params: col.params,
      variant: opts && opts.variant,
      onStart: () => refresh(cmp),
      onUpdate: () => {
        // 首字时间实时显示在栏头
        if (!msg.stats) msg.stats = { ttftMs: Date.now() - t0, totalMs: null, chars: null, usage: null };
        paint(cmp, col, msg);
        app().saveCmp(cmp, false);
      }
    });
    delete msg.warnings;
    app().saveCmp(cmp);
    refresh(cmp);
    app().renderSidebar();
  }

  async function send(cmp) {
    const input = $('#cmp-input');
    const text = input ? input.value.trim() : '';
    if (!text) {
      toast(t('chat.empty'));
      if (input) input.focus();
      return;
    }
    const target = ui.target.get(cmp.id) || 'all';
    const ids = C.targetColumns(cmp, target);
    const cols = ids.map((id) => C.findColumn(cmp, id));
    if (cols.some((c) => AIWB.runner.isRunning(runKey(cmp, c)))) {
      toast(t('compare.busy'));
      return;
    }
    const bad = cols.find((c) => !app().resolveModel(c.modelKey));
    if (bad) {
      toast(t('compare.modelUnavailable', { n: colIndex(cmp, bad) }), 'error');
      return;
    }
    const now = Date.now();
    cols.forEach((c) => c.messages.push({ id: util.uid('m'), role: 'user', content: text, createdAt: now }));
    if (!cmp.title) cmp.title = util.titleFromText(text, 30);
    input.value = '';
    autosize(input);
    app().saveCmp(cmp);
    app().renderSidebar();
    await Promise.all(cols.map((c) => runColumn(cmp, c)));
  }

  function retryColumn(cmp, col) {
    if (AIWB.runner.isRunning(runKey(cmp, col))) return;
    const last = col.messages[col.messages.length - 1];
    if (last && last.role === 'assistant') col.messages.pop();
    if (!col.messages.length || col.messages[col.messages.length - 1].role !== 'user') {
      refresh(cmp);
      return;
    }
    col.regenCount = (col.regenCount || 0) + 1;
    runColumn(cmp, col, { variant: col.regenCount });
  }

  /* ---------- 菜单与导出 ---------- */

  function exportCmp(cmp, kind) {
    if (!C.firstQuestion(cmp)) {
      toast(t('chat.nothingToExport'));
      return;
    }
    const ctx = parts().exportCtx(cmp);
    const file = X.safeFileName(app().cmpTitle(cmp), kind === 'html' ? 'html' : 'md');
    if (kind === 'html') AIWB.dom.download(file, X.compareToHtml(cmp, ctx), 'text/html');
    else AIWB.dom.download(file, X.compareToMarkdown(cmp, ctx), 'text/markdown');
    toast(t('chat.exported', { file }), 'success');
  }

  function openCmpMenu(anchor, cmp) {
    AIWB.dom.openMenu(anchor, [
      { action: 'cmp-rename', label: t('chat.rename'), icon: 'edit', data: { id: cmp.id } },
      { action: 'cmp-pin', label: t(cmp.pinned ? 'chat.unpin' : 'chat.pin'), icon: 'pin', data: { id: cmp.id } },
      { action: 'cmp-export-md', label: t('chat.exportMd'), icon: 'download', data: { id: cmp.id } },
      { action: 'cmp-export-html', label: t('chat.exportHtml'), icon: 'file', data: { id: cmp.id } },
      { action: 'cmp-delete', label: t('chat.delete'), icon: 'trash', danger: true, data: { id: cmp.id } }
    ]);
  }

  async function renameCmp(cmp) {
    const v = await AIWB.dom.promptDialog({
      title: t('compare.renameTitle'),
      label: t('chat.renameLabel'),
      value: cmp.title || '',
      maxLength: 120
    });
    if (v === null) return;
    cmp.title = v;
    app().saveCmp(cmp, false);
    app().renderSidebar();
    if (isShown(cmp)) renderHead(cmp);
  }

  async function deleteCmp(cmp) {
    const ok = await AIWB.dom.confirmDialog({
      title: t('compare.deleteConfirmTitle'),
      message: t('compare.deleteConfirm', { title: app().cmpTitle(cmp) }),
      okText: t('chat.delete'),
      danger: true
    });
    if (!ok) return;
    AIWB.runner.stopPrefix('cmp:' + cmp.id + ':');
    const s = app().state;
    s.compares.delete(cmp.id);
    AIWB.persist.deleteCompare(cmp.id);
    if (s.activeCmpId === cmp.id) s.activeCmpId = null;
    toast(t('chat.deleted'), 'success');
    app().renderAll();
  }

  function activeCmp() {
    return app().activeCmp();
  }

  function colOf(el) {
    const cmp = activeCmp();
    const col = cmp && C.findColumn(cmp, el.getAttribute('data-col'));
    return col ? { cmp, col } : null;
  }

  async function colParams(cmp, col) {
    const p = col.params || {};
    const f = (name, label, v, attrs) =>
      '<label class="field"><span class="field-label">' +
      esc(label) +
      '</span><input class="input" type="number" name="' +
      name +
      '" ' +
      attrs +
      ' value="' +
      esc(v == null ? '' : v) +
      '" placeholder="' +
      esc(t('params.default')) +
      '"></label>';
    const r = await AIWB.dom.openDialog({
      title: t('compare.colParamsTitle', { n: colIndex(cmp, col) }),
      bodyHtml:
        '<p class="dialog-text">' +
        esc(app().modelLabel(col.modelKey)) +
        '</p><div class="field-grid">' +
        f('temperature', t('params.temperature'), p.temperature, 'min="0" max="2" step="0.1"') +
        f('topP', t('params.topP'), p.topP, 'min="0" max="1" step="0.05"') +
        f('maxTokens', t('params.maxTokens'), p.maxTokens, 'min="1" step="1"') +
        '</div>',
      buttons: [
        { value: 'cancel', label: t('common.cancel') },
        { value: 'save', label: t('params.save'), kind: 'primary' }
      ]
    });
    if (r.value !== 'save') return;
    const params = parts().readParams(r.fields);
    if (!params) {
      toast(t('params.invalid'), 'error');
      return;
    }
    col.params = params;
    app().saveCmp(cmp, false);
    toast(t('params.saved'), 'success');
  }

  async function cmpSettings(cmp) {
    const r = await AIWB.dom.openDialog({
      title: t('compare.settings'),
      size: 'wide',
      bodyHtml:
        '<label class="field"><span class="field-label">' +
        esc(t('params.preset')) +
        '</span><select class="input" name="presetId" data-change="params-preset">' +
        app().presetOptionsHtml(cmp.presetId, true) +
        '</select></label><div class="preset-preview" id="preset-preview"' +
        (cmp.presetId === 'custom' ? ' hidden' : '') +
        '>' +
        esc(app().systemPromptOf(cmp) || t('params.presetEmpty')) +
        '</div><label class="field" id="custom-prompt"' +
        (cmp.presetId === 'custom' ? '' : ' hidden') +
        '><span class="field-label">' +
        esc(t('params.systemPrompt')) +
        '</span><textarea class="input" name="systemPrompt" rows="4" maxlength="20000">' +
        esc(cmp.systemPrompt || '') +
        '</textarea></label><label class="field"><span class="field-label">' +
        esc(t('params.context')) +
        '</span><input class="input" type="number" name="contextLimit" min="0" max="500" step="1" value="' +
        esc(cmp.contextLimit) +
        '"></label><p class="field-hint">' +
        esc(t('compare.settingsHint')) +
        '</p>',
      buttons: [
        { value: 'cancel', label: t('common.cancel') },
        { value: 'save', label: t('params.save'), kind: 'primary' }
      ]
    });
    if (r.value !== 'save') return;
    cmp.presetId = r.fields.presetId;
    cmp.systemPrompt = String(r.fields.systemPrompt || '');
    cmp.contextLimit = parts().intField(r.fields.contextLimit, 0, 500, cmp.contextLimit);
    app().saveCmp(cmp, false);
    toast(t('params.saved'), 'success');
    if (isShown(cmp)) renderHead(cmp);
  }

  /* ---------- 动作 ---------- */

  AIWB.onChange('cmp-pick', () => updatePicks());

  act('cmp-create', async (btn) => {
    const keys = $$('input[name="pick"]')
      .filter((b) => b.checked)
      .map((b) => b.value);
    if (keys.length < C.MIN_COLUMNS || keys.length > C.MAX_COLUMNS) {
      toast(t('compare.needModels'), 'error');
      return;
    }
    await AIWB.dom.busy(btn, async () => {
      const preset = $('#cmp-new-preset');
      const d = app().state.settings.defaults;
      const cmp = C.createCompare({
        modelKeys: keys,
        presetId: preset ? preset.value : d.presetId,
        contextLimit: d.contextLimit
      });
      app().state.compares.set(cmp.id, cmp);
      app().saveCmp(cmp);
      app().setView('compare', { cmpId: cmp.id });
      const input = $('#cmp-input');
      if (input && !(coarse && coarse.matches)) input.focus();
    });
  });
  act('cmp-send', () => {
    const cmp = activeCmp();
    if (cmp) send(cmp);
  });
  act('cmp-stop-all', () => {
    const cmp = activeCmp();
    if (cmp) AIWB.runner.stopPrefix('cmp:' + cmp.id + ':');
  });
  act('cmp-stop-col', (el) => {
    const r = colOf(el);
    if (r) AIWB.runner.stop(runKey(r.cmp, r.col));
  });
  act('cmp-retry-col', (el) => {
    const r = colOf(el);
    if (r) retryColumn(r.cmp, r.col);
  });
  act('cmp-reply-col', (el) => {
    const r = colOf(el);
    if (!r) return;
    ui.target.set(r.cmp.id, r.col.id);
    renderComposer(r.cmp);
    const input = $('#cmp-input');
    if (input) input.focus();
  });
  act('cmp-rate', (el) => {
    const r = colOf(el);
    if (!r) return;
    C.setRating(r.cmp, r.col.id, Number(el.getAttribute('data-value')));
    app().saveCmp(r.cmp, false);
    refresh(r.cmp);
  });
  act('cmp-best', (el) => {
    const r = colOf(el);
    if (!r) return;
    C.toggleBest(r.cmp, r.col.id);
    app().saveCmp(r.cmp, false);
    refresh(r.cmp);
  });
  act('cmp-tab', (el) => {
    const cmp = activeCmp();
    if (!cmp) return;
    ui.tab.set(cmp.id, Number(el.getAttribute('data-index')) || 0);
    renderGrid(cmp);
    const tab = $('.cmp-tab.is-active');
    if (tab) tab.focus();
  });
  act('cmp-copy-msg', async (el) => {
    const r = colOf(el);
    const m = r && r.col.messages.find((x) => x.id === el.getAttribute('data-id'));
    if (!m) return;
    const ok = await AIWB.dom.copyText(m.content);
    toast(t(ok ? 'chat.copied' : 'chat.copyFail'), ok ? 'success' : 'error');
  });
  act('cmp-add-col', () => {
    const cmp = activeCmp();
    if (!cmp) return;
    if (cmp.columns.length >= C.MAX_COLUMNS) {
      toast(t('compare.maxColumns'));
      return;
    }
    const used = new Set(cmp.columns.map((c) => c.modelKey));
    const all = app()
      .modelGroups()
      .flatMap((g) => g.items.map((i) => i.key));
    const key = all.find((k) => !used.has(k)) || all[0] || app().defaultModelKey();
    C.addColumn(cmp, key);
    C.equalWidths(cmp.columns.length).forEach((w, i) => (cmp.columns[i].width = w));
    app().saveCmp(cmp);
    refresh(cmp);
  });
  act('cmp-col-menu', (el) => {
    const r = colOf(el);
    if (!r) return;
    const items = [
      { action: 'cmp-reply-col', label: t('compare.replyThis'), icon: 'chat', data: { col: r.col.id } },
      { action: 'cmp-col-params', label: t('compare.colParams'), icon: 'sliders', data: { col: r.col.id } },
      { action: 'cmp-reset-widths', label: t('compare.resetWidths'), icon: 'columns', data: {} }
    ];
    if (r.cmp.columns.length > C.MIN_COLUMNS)
      items.push({
        action: 'cmp-remove-col',
        label: t('compare.removeColumn'),
        icon: 'trash',
        danger: true,
        data: { col: r.col.id }
      });
    AIWB.dom.openMenu(el, items);
  });
  act('cmp-col-params', (el) => {
    const r = colOf(el);
    if (r) colParams(r.cmp, r.col);
  });
  act('cmp-reset-widths', () => {
    const cmp = activeCmp();
    if (cmp) resetWidths(cmp);
  });
  act('cmp-remove-col', async (el) => {
    const r = colOf(el);
    if (!r) return;
    if (r.cmp.columns.length <= C.MIN_COLUMNS) {
      toast(t('compare.minColumns'));
      return;
    }
    if (r.col.messages.length) {
      const ok = await AIWB.dom.confirmDialog({
        title: t('compare.removeColumn'),
        message: t('compare.removeConfirm'),
        okText: t('common.delete'),
        danger: true
      });
      if (!ok) return;
    }
    AIWB.runner.stop(runKey(r.cmp, r.col));
    C.removeColumn(r.cmp, r.col.id);
    C.equalWidths(r.cmp.columns.length).forEach((w, i) => (r.cmp.columns[i].width = w));
    app().saveCmp(r.cmp);
    refresh(r.cmp);
  });
  AIWB.onChange('cmp-col-model', (el) => {
    const cmp = activeCmp();
    const col = cmp && C.findColumn(cmp, el.getAttribute('data-col'));
    if (!col || !el.value) return;
    col.modelKey = el.value;
    app().saveCmp(cmp, false);
    refresh(cmp);
  });
  AIWB.onChange('cmp-target', (el) => {
    const cmp = activeCmp();
    if (!cmp) return;
    ui.target.set(cmp.id, el.value);
    renderComposer(cmp);
  });
  act('cmp-settings', () => {
    const cmp = activeCmp();
    if (cmp) cmpSettings(cmp);
  });
  act('cmp-rename-current', () => {
    const cmp = activeCmp();
    if (cmp) renameCmp(cmp);
  });
  act('cmp-export-md-current', () => {
    const cmp = activeCmp();
    if (cmp) exportCmp(cmp, 'md');
  });
  act('cmp-menu-current', (el) => {
    const cmp = activeCmp();
    if (cmp) openCmpMenu(el, cmp);
  });
  act('cmp-menu', (el) => {
    const cmp = cmpById(el.getAttribute('data-id'));
    if (cmp) openCmpMenu(el, cmp);
  });
  act('cmp-rename', (el) => {
    const cmp = cmpById(el.getAttribute('data-id'));
    if (cmp) renameCmp(cmp);
  });
  act('cmp-pin', (el) => {
    const cmp = cmpById(el.getAttribute('data-id'));
    if (!cmp) return;
    cmp.pinned = !cmp.pinned;
    app().saveCmp(cmp, false);
    app().renderSidebar();
  });
  act('cmp-export-md', (el) => {
    const cmp = cmpById(el.getAttribute('data-id'));
    if (cmp) exportCmp(cmp, 'md');
  });
  act('cmp-export-html', (el) => {
    const cmp = cmpById(el.getAttribute('data-id'));
    if (cmp) exportCmp(cmp, 'html');
  });
  act('cmp-delete', (el) => {
    const cmp = cmpById(el.getAttribute('data-id'));
    if (cmp) deleteCmp(cmp);
  });

  AIWB.views.compare = { render };
})(typeof self !== 'undefined' ? self : this);
