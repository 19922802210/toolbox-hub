/**
 * 界面渲染与交互：侧栏（导航、文件夹树、标签树）、笔记列表与搜索、笔记视图（标题、编辑器、预览、状态栏）、
 * 右侧面板（反向链接、未链接提及、局部图谱、大纲）、全局图谱页、横幅、抽屉与小屏单栏。
 */
(function () {
  'use strict';
  const U = window.KBUtil;
  const MD = window.KBMarkdown;
  const LK = window.KBLinks;
  const NT = window.KBNotes;
  const G = window.KBGraph;
  const D = window.KBDom;
  const { html, raw, icon, setHtml, $, $$, defineAction } = D;
  const KB = window.KB;
  const state = KB.state;
  const t = (k, p) => KB.t(k, p);

  const V = (KB.views = {});
  let editor = null;
  let graph = null;
  let localGraph = null;
  let lastRender = { headings: [] };
  const mqMobile = window.matchMedia('(max-width: 759px)');

  const isMobile = () => mqMobile.matches;
  const current = () => (state.currentId ? KB.getNote(state.currentId) : null);

  // ---------- 通用 ----------

  function relTime(ts) {
    const now = Date.now();
    const diff = now - ts;
    if (diff < 60 * 1000) return t('time.justNow');
    if (diff < 3600 * 1000) return t('time.minutes', { n: Math.floor(diff / 60000) });
    const d = new Date(ts);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return U.formatDate(ts, 'HH:mm');
    const y = new Date(today.getTime() - 86400000);
    if (d.toDateString() === y.toDateString()) return t('time.yesterday', { time: U.formatDate(ts, 'HH:mm') });
    if (d.getFullYear() === today.getFullYear()) return U.formatDate(ts, t('time.monthDay'));
    return U.formatDate(ts, 'YYYY-MM-DD');
  }
  V.relTime = relTime;

  function setAppAttr(name, value) {
    $('#app').setAttribute(name, value);
  }

  function setClass(name, on) {
    $('#app').classList.toggle(name, !!on);
  }

  // ---------- 横幅 ----------

  function renderBanner() {
    const el = $('#banner');
    if (state.mode === 'memory') {
      setHtml(
        el,
        html`<div class="banner-inner banner-warning">
          ${icon('alert')}<span>${t('banner.memory')}</span
          ><button type="button" class="btn btn-sm" data-action="open-export">${t('action.exportBackup')}</button>
        </div>`
      );
      el.hidden = false;
      return;
    }
    if (KB.hasDemo() && !state.prefs.demoBannerHidden) {
      setHtml(
        el,
        html`<div class="banner-inner banner-info">
          ${icon('sparkle')}<span>${t('banner.demo')}</span
          ><button type="button" class="btn btn-sm" data-action="clear-demo">${t('banner.clearDemo')}</button
          ><button type="button" class="btn btn-sm btn-ghost" data-action="hide-demo-banner">
            ${t('banner.gotIt')}
          </button>
        </div>`
      );
      el.hidden = false;
      return;
    }
    el.hidden = true;
    setHtml(el, '');
  }
  V.renderBanner = renderBanner;

  // ---------- 侧栏 ----------

  function renderNav() {
    const active = KB.activeNotes();
    const f = state.filter;
    const item = (kind, iconName, label, count, extra) => {
      const on = state.view === 'graph' ? kind === 'graph' : !state.query && f.kind === kind && kind !== 'graph';
      return html`<button
        type="button"
        class="nav-item${on ? ' is-active' : ''}"
        data-action="${kind === 'graph' ? 'open-graph' : 'filter'}"
        data-kind="${kind}"
        ${on ? raw(' aria-current="page"') : ''}${extra || ''}
      >
        ${icon(iconName)}<span class="nav-label">${label}</span
        >${count != null ? html`<span class="nav-count">${count}</span>` : ''}
      </button>`;
    };
    setHtml(
      $('#navList'),
      html`${item('all', 'note', t('nav.all'), active.length, raw(' data-drop-folder=""'))}${item('starred', 'star', t('nav.starred'), active.filter((n) => n.starred).length)}${item(
        'graph',
        'graph',
        t('nav.graph'),
        null
      )}${item('trash', 'trash', t('nav.trash'), KB.trashedNotes().length)}`
    );
  }

  function renderFolders() {
    const counts = new Map();
    for (const n of KB.activeNotes()) if (n.folder) counts.set(n.folder, (counts.get(n.folder) || 0) + 1);
    const tree = NT.folderTree(KB.folderPaths(), counts);
    const f = state.filter;
    const rows = (nodes, depth) =>
      nodes.map((n) => {
        const open = !state.collapsed.has('f:' + n.path);
        const on = !state.query && state.view !== 'graph' && f.kind === 'folder' && f.value === n.path;
        return html`<div
            class="tree-row${on ? ' is-active' : ''}"
            role="treeitem"
            aria-level="${depth + 1}"
            ${n.children.length ? raw(` aria-expanded="${open}"`) : ''}
            data-folder="${n.path}"
            data-drop-folder="${n.path}"
            draggable="${isMobile() ? 'false' : 'true'}"
          >
            ${raw('<span class="tree-indent" data-depth="' + Math.min(depth, 8) + '"></span>')}${
              n.children.length
                ? html`<button
                    type="button"
                    class="tree-twisty"
                    data-action="toggle-folder"
                    data-path="${n.path}"
                    aria-label="${open ? t('tree.collapse') : t('tree.expand')}"
                  >
                    ${icon('chevron', open ? 'is-open' : '')}
                  </button>`
                : html`<span class="tree-twisty-space"></span>`
            }<button
              type="button"
              class="tree-label"
              data-action="filter"
              data-kind="folder"
              data-value="${n.path}"
              ${on ? raw(' aria-current="page"') : ''}
            >
              ${icon('folder')}<span class="tree-name">${n.name}</span
              ><span class="nav-count">${n.total || ''}</span></button
            ><button
              type="button"
              class="icon-btn icon-btn-sm tree-more"
              data-action="folder-menu"
              data-path="${n.path}"
              aria-haspopup="menu"
              aria-label="${t('folder.more', { name: n.name })}"
            >
              ${icon('more')}
            </button>
          </div>
          ${n.children.length && open ? html`<div role="group">${rows(n.children, depth + 1)}</div>` : ''}`;
      });
    setHtml(
      $('#folderTree'),
      tree.length ? html`${rows(tree, 0)}` : html`<p class="tree-empty">${t('sidebar.noFolders')}</p>`
    );
  }

  function renderTags() {
    const tree = NT.tagTree(KB.activeNotes().map((n) => KB.derivedOf(n.id).tags));
    const f = state.filter;
    const rows = (nodes, depth) =>
      nodes.map((n) => {
        const open = !state.collapsed.has('t:' + n.path.toLowerCase());
        const on =
          !state.query && state.view !== 'graph' && f.kind === 'tag' && f.value.toLowerCase() === n.path.toLowerCase();
        return html`<div
            class="tree-row${on ? ' is-active' : ''}"
            role="treeitem"
            aria-level="${depth + 1}"
            ${n.children.length ? raw(` aria-expanded="${open}"`) : ''}
          >
            ${raw('<span class="tree-indent" data-depth="' + Math.min(depth, 8) + '"></span>')}${
              n.children.length
                ? html`<button
                    type="button"
                    class="tree-twisty"
                    data-action="toggle-tag"
                    data-tag="${n.path}"
                    aria-label="${open ? t('tree.collapse') : t('tree.expand')}"
                  >
                    ${icon('chevron', open ? 'is-open' : '')}
                  </button>`
                : html`<span class="tree-twisty-space"></span>`
            }<button
              type="button"
              class="tree-label"
              data-action="filter"
              data-kind="tag"
              data-value="${n.path}"
              ${on ? raw(' aria-current="page"') : ''}
            >
              ${icon('hash')}<span class="tree-name">${n.name}</span><span class="nav-count">${n.count}</span>
            </button>
          </div>
          ${n.children.length && open ? html`<div role="group">${rows(n.children, depth + 1)}</div>` : ''}`;
      });
    setHtml(
      $('#tagTree'),
      tree.length ? html`${rows(tree, 0)}` : html`<p class="tree-empty">${t('sidebar.noTags')}</p>`
    );
  }

  function renderSidebar() {
    $('#kbName').textContent = KB.kbName();
    document.title = KB.kbName();
    renderNav();
    renderFolders();
    renderTags();
  }
  V.renderSidebar = renderSidebar;

  // ---------- 列表 ----------

  function filterLabel() {
    const f = state.filter;
    if (state.query.trim()) return t('list.searchResults');
    if (f.kind === 'starred') return t('nav.starred');
    if (f.kind === 'trash') return t('nav.trash');
    if (f.kind === 'folder') return U.baseName(f.value);
    if (f.kind === 'tag') return '#' + f.value;
    return t('nav.all');
  }

  function listNotes() {
    const f = state.filter;
    const active = KB.activeNotes();
    let notes;
    if (f.kind === 'trash') return KB.trashedNotes().sort((a, b) => b.deleted - a.deleted);
    if (f.kind === 'starred') notes = active.filter((n) => n.starred);
    else if (f.kind === 'folder') notes = active.filter((n) => n.folder && NT.isUnder(n.folder, f.value));
    else if (f.kind === 'tag') notes = active.filter((n) => NT.hasTag(KB.derivedOf(n.id).tags, f.value));
    else notes = active;
    return NT.sortNotes(notes, state.prefs.sort);
  }

  function itemHtml(n, extra) {
    const e = extra || {};
    const d = KB.derivedOf(n.id);
    const isCur = n.id === state.currentId && state.view === 'note';
    const trash = !!n.deleted;
    const title = e.titleHtml ? raw(e.titleHtml) : n.title;
    const excerpt = e.snippetHtml != null ? raw(e.snippetHtml) : d.excerpt || (trash ? '' : t('list.emptyNote'));
    return html`<div
      class="note-item${isCur ? ' is-active' : ''}${n.pinned && !trash ? ' is-pinned' : ''}"
      role="listitem"
      data-id="${n.id}"
      draggable="${isMobile() || trash ? 'false' : 'true'}"
    >
      <button
        type="button"
        class="note-item-main"
        data-action="open-note"
        data-id="${n.id}"
        ${isCur ? raw(' aria-current="true"') : ''}
      >
        <span class="note-item-title"
          >${n.pinned && !trash ? icon('pin', 'is-pin') : ''}<span class="note-item-text">${title}</span>${
            n.starred && !trash ? icon('star', 'is-star') : ''
          }</span
        >
        <span class="note-item-excerpt">${excerpt}</span>
        <span class="note-item-meta"
          ><span
            >${trash ? t('list.deletedAt', { time: relTime(n.deleted) }) : relTime(state.prefs.sort === 'created' ? n.created : n.updated)}</span
          >${
            n.folder ? html`<span class="meta-folder">${icon('folder')}${U.baseName(n.folder)}</span>` : ''
          }${!trash && d.tags.length ? html`<span class="meta-tags">#${d.tags[0]}${d.tags.length > 1 ? ' +' + (d.tags.length - 1) : ''}</span>` : ''}</span
        >
      </button>
      ${
        trash
          ? html`<div class="note-item-actions">
              <button type="button" class="btn btn-sm" data-action="restore-note" data-id="${n.id}">
                ${t('trash.restore')}</button
              ><button type="button" class="btn btn-sm btn-danger-ghost" data-action="purge-note" data-id="${n.id}">
                ${t('trash.purge')}
              </button>
            </div>`
          : html`<button
              type="button"
              class="icon-btn icon-btn-sm note-item-more"
              data-action="note-item-menu"
              data-id="${n.id}"
              aria-haspopup="menu"
              aria-label="${t('note.moreFor', { title: n.title })}"
            >
              ${icon('more')}
            </button>`
      }
    </div>`;
  }

  function renderList() {
    const q = state.query.trim();
    $('#listTitle').textContent = filterLabel();
    const info = $('#listInfo');
    let items;
    let count;
    if (q) {
      const results = state.search.search(q, { limit: 200 });
      count = results.length;
      items = results.map((r) => itemHtml(KB.getNote(r.id), { titleHtml: r.titleHtml, snippetHtml: r.snippetHtml }));
      setHtml(
        info,
        html`<span>${t('list.searchInfo', { n: count })}</span
          ><button type="button" class="btn btn-sm btn-ghost" data-action="clear-search">${t('search.clear')}</button>`
      );
      info.hidden = false;
    } else {
      const notes = listNotes();
      count = notes.length;
      items = notes.map((n) => itemHtml(n));
      if (state.filter.kind === 'trash' && notes.length) {
        setHtml(
          info,
          html`<span>${t('trash.info')}</span
            ><button type="button" class="btn btn-sm btn-danger-ghost" data-action="empty-trash">
              ${t('trash.empty')}
            </button>`
        );
        info.hidden = false;
      } else {
        info.hidden = true;
        setHtml(info, '');
      }
    }
    $('#listCount').textContent = count ? String(count) : '';
    const list = $('#noteList');
    if (!count) {
      const msg = q
        ? t('list.noResults')
        : state.filter.kind === 'trash'
          ? t('trash.emptyState')
          : state.notes.size
            ? t('list.emptyFilter')
            : t('list.emptyAll');
      setHtml(
        list,
        html`<div class="list-empty">
          ${icon(q ? 'search' : state.filter.kind === 'trash' ? 'trash' : 'note')}
          <p>${msg}</p>
          ${
            q
              ? html`<button type="button" class="btn btn-sm" data-action="search-help">${t('search.help')}</button>`
              : ''
          }${!q && state.filter.kind !== 'trash' ? html`<button type="button" class="btn btn-sm" data-action="new-note">${t('action.newNote')}</button>` : ''}
        </div>`
      );
      return;
    }
    setHtml(list, html`${items}`);
  }
  V.renderList = renderList;

  // ---------- 视图切换 ----------

  const VIEWS = ['loading', 'error', 'welcome', 'empty', 'note', 'graph'];

  function showView(name) {
    state.view = name;
    for (const v of VIEWS) {
      const el = $('#' + v + 'View');
      if (el) el.hidden = v !== name;
    }
    setAppAttr('data-view', name);
  }
  V.showView = showView;

  V.showError = function (e) {
    showView('error');
    $('#errorText').textContent = t('state.errorText', { msg: (e && (e.message || e.name)) || String(e) });
  };

  function setPane(p) {
    state.pane = p;
    setAppAttr('data-pane', p);
  }

  function closeDrawers() {
    state.sidebarOpen = false;
    setClass('sidebar-open', false);
    updateScrim();
  }
  V.closeDrawers = closeDrawers;

  function updateScrim() {
    $('#scrim').hidden = !state.sidebarOpen || state.prefs.focus;
  }

  /**
   * 右栏的摆放方式：
   * - docked：放在笔记列表右边也放得下（主区域至少 600px）；
   * - docked-nolist：要收起笔记列表才放得下，打开右栏时临时收起列表；
   * - overlay：小屏或窄窗口，以浮层显示，只在本次手动打开时出现。
   */
  function rightMode() {
    if (isMobile()) return 'overlay';
    const w = window.innerWidth;
    const focus = state.prefs.focus;
    const sidebar = w >= 1200 && !focus ? 236 : 0;
    const list = state.prefs.listCollapsed || focus ? 0 : w < 1024 ? 270 : 300;
    if (w - sidebar - list - 320 >= 600) return 'docked';
    if (w - sidebar - 320 >= 600) return 'docked-nolist';
    return 'overlay';
  }
  V.rightMode = rightMode;

  /** 右栏现在是否显示。偏好为 null（默认）时：放得下才自动显示。 */
  function rightShown() {
    if (state.view !== 'note' || state.prefs.focus) return false;
    const mode = rightMode();
    if (mode === 'overlay') return !!state.rightOverlay;
    const pref = state.prefs.rightOpen;
    return pref === null ? mode === 'docked' : !!pref;
  }
  V.rightShown = rightShown;

  V.toggleRight = function (force) {
    const next = force != null ? !!force : !rightShown();
    if (rightMode() === 'overlay') state.rightOverlay = next;
    else KB.setPref('rightOpen', next);
    applyLayout();
    renderRight();
  };

  function applyLayout() {
    setClass('is-focus', state.prefs.focus && state.view === 'note');
    setClass('list-collapsed', state.prefs.listCollapsed);
    const shown = rightShown();
    const mode = rightMode();
    setClass('right-open', shown);
    setClass('right-overlay', shown && mode === 'overlay');
    setClass('list-auto-hidden', shown && mode === 'docked-nolist');
    setClass('sidebar-open', state.sidebarOpen);
    const listHidden = state.prefs.listCollapsed || (shown && mode === 'docked-nolist');
    $('#listToggle').setAttribute('aria-pressed', listHidden ? 'true' : 'false');
    $('#rightToggle').setAttribute('aria-pressed', shown ? 'true' : 'false');
    $('#focusBtn').setAttribute('aria-pressed', state.prefs.focus ? 'true' : 'false');
    updateScrim();
  }
  V.applyLayout = applyLayout;

  // ---------- 笔记视图 ----------

  function effectiveMode(note) {
    if (note && note.deleted) return 'preview';
    const m = state.prefs.viewMode;
    if (isMobile() && m === 'split') return 'preview';
    return m;
  }

  function applyMode() {
    const note = current();
    const mode = effectiveMode(note);
    const nv = $('#noteView');
    nv.setAttribute('data-mode', mode);
    $$('[data-action="set-mode"]', nv).forEach((b) =>
      b.setAttribute('aria-pressed', b.getAttribute('data-mode') === mode ? 'true' : 'false')
    );
    if (mode !== 'edit') renderPreview();
  }

  V.setMode = function (mode) {
    KB.setPref('viewMode', mode);
    applyMode();
    if (mode !== 'preview' && editor) editor.focus();
  };

  V.cycleMode = function () {
    const order = isMobile() ? ['edit', 'preview'] : ['edit', 'split', 'preview'];
    const i = order.indexOf(effectiveMode(current()));
    V.setMode(order[(i + 1) % order.length]);
  };

  function previewOpts(note) {
    return {
      selfId: note ? note.id : null,
      labels: {
        copy: t('md.copy'),
        copyCode: t('md.copyCode'),
        embedMissing: t('md.embedMissing'),
        embedLoop: t('md.embedLoop'),
        externalImage: t('md.externalImage'),
        missingImage: t('md.missingImage'),
        createNote: t('md.createNote'),
        blockedLink: t('md.blockedLink'),
        relativeLink: t('md.relativeLink'),
        toggleTask: t('md.toggleTask'),
        properties: t('md.properties'),
        backToRef: t('md.backToRef')
      },
      readonly: !!(note && note.deleted),
      resolveLink: (title) => {
        const n = KB.noteByTitle(title);
        return n ? { exists: true, title: n.title } : { exists: false, title };
      },
      resolveAttachment: (id) => KB.attachmentUrl(id),
      resolveAttachmentByName: (name) => KB.attachmentByName(name),
      resolveEmbed: (title) => {
        const n = KB.noteByTitle(title);
        return n ? { id: n.id, title: n.title, markdown: n.body } : null;
      }
    };
  }
  V.previewOpts = previewOpts;

  let previewRaf = 0;
  function schedulePreview() {
    if (previewRaf) return;
    const len = editor ? editor.value.length : 0;
    const run = () => {
      previewRaf = 0;
      renderPreview();
    };
    previewRaf = len > 40000 ? setTimeout(run, 250) : requestAnimationFrame(run);
  }

  function renderPreview() {
    const note = current();
    if (!note) return;
    const mode = effectiveMode(note);
    const body = editor && !note.deleted ? editor.value : note.body;
    if (mode === 'edit') {
      lastRender = MD.render(body, Object.assign(previewOpts(note), { highlight: false }));
      return;
    }
    lastRender = MD.render(body, previewOpts(note));
    const pv = $('#preview');
    setHtml(pv, raw(lastRender.html || '<p class="preview-empty">' + U.escapeHtml(t('note.previewEmpty')) + '</p>'));
    if (rightShown() && state.prefs.rightTab === 'outline') renderRight();
  }
  V.renderPreview = renderPreview;

  function renderNoteMeta(note) {
    const d = KB.derivedOf(note.id);
    const tags = note.deleted ? LK.extractTags(note.body) : d.tags;
    setHtml(
      $('#noteMeta'),
      html`<div class="meta-chips">
          ${tags.map((tg) => html`<button type="button" class="chip" data-action="filter" data-kind="tag" data-value="${tg}">#${tg}</button>`)}${
            note.deleted
              ? ''
              : html`<button type="button" class="chip chip-add" data-action="add-tag" aria-label="${t('note.addTag')}">
                  ${icon('plus')}<span>${t('note.tag')}</span>
                </button>`
          }
        </div>
        <span class="meta-time" title="${t('note.createdAt', { time: U.formatDate(note.created, 'YYYY-MM-DD HH:mm') })}"
          >${t('note.updatedAt', {
            time: U.formatDate(note.updated, 'YYYY-MM-DD HH:mm')
          })}</span
        >`
    );
  }

  function renderCrumbs(note) {
    const parts = note.folder ? note.folder.split('/') : [];
    const crumbs = [
      html`<button type="button" class="crumb" data-action="filter" data-kind="all">${t('nav.all')}</button>`
    ];
    parts.forEach((p, i) => {
      const path = parts.slice(0, i + 1).join('/');
      crumbs.push(
        html`<span class="crumb-sep" aria-hidden="true">/</span
          ><button type="button" class="crumb" data-action="filter" data-kind="folder" data-value="${path}">
            ${p}
          </button>`
      );
    });
    setHtml($('#crumbs'), html`${crumbs}`);
  }

  function renderNoteHead() {
    const note = current();
    if (!note) return;
    const ti = $('#titleInput');
    if (document.activeElement !== ti) ti.value = note.title;
    ti.readOnly = !!note.deleted;
    renderCrumbs(note);
    renderNoteMeta(note);
    const star = $('#starBtn');
    star.setAttribute('aria-pressed', note.starred ? 'true' : 'false');
    star.classList.toggle('is-on', !!note.starred);
    $('#noteView').classList.toggle('is-trash', !!note.deleted);
    const bl = note.deleted ? 0 : state.links.backlinkCount(note.id);
    const badge = $('#rightBadge');
    badge.textContent = bl ? String(bl) : '';
    badge.hidden = !bl;
  }
  V.renderNoteHead = renderNoteHead;

  function renderStatus() {
    const note = current();
    if (!note) return;
    const s = state.editor;
    const el = $('#saveStatus');
    let text;
    let cls;
    if (note.deleted) {
      text = t('status.inTrash');
      cls = 'is-muted';
    } else if (s.error) {
      text = t('status.error');
      cls = 'is-error';
    } else if (s.saving) {
      text = t('status.saving');
      cls = 'is-saving';
    } else if (s.dirty) {
      text = t('status.unsaved');
      cls = 'is-dirty';
    } else {
      text = s.savedAt ? t('status.savedAt', { time: U.formatDate(s.savedAt, 'HH:mm:ss') }) : t('status.saved');
      cls = 'is-saved';
    }
    el.className = 'save-status ' + cls;
    setHtml(
      el,
      html`<span class="dot" aria-hidden="true"></span>${text}${
          s.error && !note.deleted
            ? html`<button type="button" class="btn btn-sm btn-ghost" data-action="save-now">
                ${t('common.retry')}
              </button>`
            : ''
        }`
    );
    const body = editor && !note.deleted ? editor.value : note.body;
    const wc = U.countWords(MD.toPlainText(body));
    const links = KB.derivedOf(note.id).links.length;
    $('#noteStats').textContent = t('status.stats', {
      words: wc.words,
      chars: wc.chars,
      links,
      backlinks: note.deleted ? 0 : state.links.backlinkCount(note.id)
    });
  }
  V.renderStatus = renderStatus;

  /** 刷新当前笔记相关的界面（保存、改名、链接变化后调用）。 */
  function refreshAfterChange() {
    renderList();
    renderSidebar();
    renderBanner();
    if (state.view === 'note') {
      renderNoteHead();
      renderStatus();
      renderRight();
    } else if (state.view === 'graph') buildGlobalGraph();
  }
  V.refresh = refreshAfterChange;

  // ---------- 保存 ----------

  const saveLater = D.debounce(() => V.saveNow(), 800);

  V.saveNow = function () {
    saveLater.cancel();
    const note = current();
    const s = state.editor;
    if (!note || note.deleted || !editor) return Promise.resolve(true);
    const body = editor.value;
    if (body === note.body) {
      s.dirty = false;
      renderStatus();
      return Promise.resolve(true);
    }
    if (s.saving) {
      s.again = true;
      return s.promise;
    }
    s.saving = true;
    renderStatus();
    const id = note.id;
    const tagsBefore = KB.derivedOf(id).tags.join('\n');
    s.promise = KB.data
      .saveBody(id, body)
      .then(() => {
        s.error = null;
        s.savedAt = Date.now();
        const n = KB.getNote(id);
        s.dirty = !!(editor && state.currentId === id && editor.value !== n.body);
        renderList();
        if (KB.derivedOf(id).tags.join('\n') !== tagsBefore) {
          renderTags();
          renderNoteMeta(n);
        }
        if (state.currentId === id) {
          renderNoteHead();
          renderRight();
        }
        return true;
      })
      .catch((e) => {
        s.error = e;
        return false;
      })
      .finally(() => {
        s.saving = false;
        renderStatus();
        if (s.again) {
          s.again = false;
          V.saveNow();
        }
      });
    return s.promise;
  };

  /** 切换笔记前保存；保存失败时询问是否放弃修改。 */
  async function flushSave() {
    if (!state.editor.dirty && !saveLater.pending() && !state.editor.saving) return true;
    const ok = await V.saveNow();
    if (ok) return true;
    return D.confirm({
      title: t('status.leaveTitle'),
      message: t('status.leaveText'),
      okLabel: t('status.leave'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
  }
  V.flushSave = flushSave;

  function onEditorInput() {
    state.editor.dirty = true;
    state.editor.error = null;
    renderStatus();
    saveLater();
    if (effectiveMode(current()) !== 'edit') schedulePreview();
  }

  // ---------- 打开笔记 ----------

  let titleCommit = null;

  /**
   * 打开笔记。
   * @param {string} id
   * @param {{line?: number, heading?: string, focus?: 'title'|'editor', keepPane?: boolean}} [o]
   */
  V.openNote = async function (id, o) {
    const opts = o || {};
    if (titleCommit) await titleCommit;
    if (state.currentId !== id && !(await flushSave())) return;
    const note = KB.getNote(id);
    if (!note) return;
    const switching = state.currentId !== id;
    state.currentId = id;
    state.editor = { dirty: false, saving: false, savedAt: 0, error: null };
    KB.setPref('lastNoteId', id);
    showView('note');
    setPane('main');
    if (switching || !editor.value) editor.setValue(note.body);
    $('#editor').readOnly = !!note.deleted;
    $('#titleInput').value = note.title;
    $('#titleError').hidden = true;
    renderNoteHead();
    applyMode();
    applyLayout();
    renderStatus();
    renderList();
    renderNav();
    renderRight();
    if (switching) {
      $('#previewPane').scrollTop = 0;
      $('#editor').scrollTop = 0;
    }
    if (!note.deleted) KB.ensureHist(id);
    if (state.sidebarOpen) closeDrawers();
    if (opts.heading) scrollToHeading(opts.heading);
    else if (opts.line != null) gotoLine(opts.line);
    if (opts.focus === 'title') {
      const ti = $('#titleInput');
      ti.focus();
      ti.select();
    } else if (opts.focus === 'editor' && effectiveMode(note) !== 'preview') editor.focus();
  };

  function gotoLine(line) {
    const mode = effectiveMode(current());
    if (mode === 'preview') {
      const el = findBlock(line);
      if (el) el.scrollIntoView({ block: 'center', behavior: D.reducedMotion() ? 'auto' : 'smooth' });
      if (el) flash(el);
      return;
    }
    editor.gotoLine(line);
    if (mode === 'split') {
      const el = findBlock(line);
      if (el) el.scrollIntoView({ block: 'center' });
    }
  }

  function findBlock(line) {
    let best = null;
    let bestLine = -1;
    for (const el of $$('#preview [data-line]')) {
      const l = Number(el.getAttribute('data-line'));
      if (l <= line && l >= bestLine) {
        best = el;
        bestLine = l;
      }
    }
    return best;
  }

  function flash(el) {
    el.classList.remove('is-flash');
    void el.offsetWidth;
    el.classList.add('is-flash');
  }

  function scrollToHeading(heading) {
    const h = lastRender.headings.find(
      (x) => x.text.toLowerCase() === String(heading).trim().toLowerCase() || x.id.endsWith('h-' + MD.slugify(heading))
    );
    if (!h) return;
    const mode = effectiveMode(current());
    if (mode !== 'edit') {
      const el = document.getElementById(h.id);
      if (el) {
        el.scrollIntoView({ block: 'start', behavior: D.reducedMotion() ? 'auto' : 'smooth' });
        flash(el);
      }
    }
    if (mode !== 'preview') editor.gotoLine(h.line);
  }

  /** 按标题打开；不存在时在当前笔记所在文件夹新建。 */
  V.openByTitle = async function (title, heading) {
    const n = KB.noteByTitle(title);
    if (n) return V.openNote(n.id, { heading });
    const v = NT.validateTitle(title);
    const clean = v.ok ? title : NT.cleanTitle(title);
    const cur = current();
    const note = await KB.data.createNote({ title: clean, folder: cur && !cur.deleted ? cur.folder : '' });
    D.toast(t('note.created', { title: note.title }), { type: 'success' });
    refreshAfterChange();
    return V.openNote(note.id, { focus: 'editor' });
  };

  V.newNote = async function (folder) {
    if (!(await flushSave())) return;
    const f = folder != null ? folder : state.filter.kind === 'folder' ? state.filter.value : '';
    const note = await KB.data.createNote({ folder: f });
    if (state.query) clearSearch();
    refreshAfterChange();
    await V.openNote(note.id, { focus: 'title' });
  };

  V.openDaily = async function () {
    const now = Date.now();
    const s = state.settings;
    const title = NT.dailyTitle(now, s.dailyFormat, KB.weekdays());
    const ex = KB.noteByTitle(title);
    if (ex) return V.openNote(ex.id, { focus: 'editor' });
    if (!(await flushSave())) return;
    const body = NT.renderTemplate(KB.dailyTemplate(), { now, title, format: s.dailyFormat, weekdays: KB.weekdays() });
    const note = await KB.data.createNote({ title, folder: KB.dailyFolder(), body });
    refreshAfterChange();
    await V.openNote(note.id, { focus: 'editor' });
    D.toast(t('daily.created', { title }), { type: 'success' });
  };

  // ---------- 标题改名 ----------

  function showTitleError(msg) {
    const el = $('#titleError');
    el.textContent = msg;
    el.hidden = !msg;
    $('#titleInput').setAttribute('aria-invalid', msg ? 'true' : 'false');
  }

  async function commitTitle(fromBlur) {
    const note = current();
    const ti = $('#titleInput');
    if (!note || note.deleted) return;
    const v = ti.value.trim();
    if (v === note.title) {
      showTitleError('');
      ti.value = note.title;
      return;
    }
    const res = NT.validateTitle(v, (k) => KB.isTitleTaken(k, note.id));
    if (!res.ok) {
      const msg = t('title.error.' + res.error, { chars: res.chars || '' });
      if (fromBlur) {
        ti.value = note.title;
        showTitleError('');
        D.toast(msg, { type: 'error' });
      } else showTitleError(msg);
      return;
    }
    showTitleError('');
    await flushSave();
    const plan = KB.data.planRename(note.id);
    let updateLinks = true;
    if (plan.total > 0) {
      const choice = await KB.dialogs.confirmRename(note, v, plan);
      if (!choice) {
        ti.value = note.title;
        return;
      }
      updateLinks = choice.updateLinks;
    }
    const r = await KB.data.rename(note.id, v, updateLinks);
    if (editor && state.currentId === note.id) {
      const n = KB.getNote(note.id);
      if (editor.value !== n.body) editor.setValue(n.body);
    }
    ti.value = KB.getNote(note.id).title;
    refreshAfterChange();
    renderPreview();
    D.toast(r.links ? t('rename.doneLinks', { notes: r.notes, links: r.links }) : t('rename.done', { title: v }), {
      type: 'success'
    });
  }

  V.renameCurrent = function () {
    const ti = $('#titleInput');
    ti.focus();
    ti.select();
  };

  // ---------- 右侧面板 ----------

  function renderRight() {
    const note = current();
    const tab = state.prefs.rightTab;
    const pane = $('#rightPane');
    $$('.tab', pane).forEach((b) =>
      b.setAttribute('aria-selected', b.getAttribute('data-tab') === tab ? 'true' : 'false')
    );
    const box = $('#localGraphBox');
    const body = $('#rightBody');
    if (!note || state.view !== 'note') {
      box.hidden = true;
      setHtml(body, '');
      return;
    }
    const blCount = note.deleted ? 0 : state.links.backlinkCount(note.id);
    $('[data-count="backlinks"]', pane).textContent = blCount ? String(blCount) : '';
    if (!rightShown()) return;
    const mentions = note.deleted ? [] : collectMentions(note);
    const mCount = mentions.reduce((s, g) => s + g.ms.length, 0);
    $('[data-count="mentions"]', pane).textContent = mCount ? String(mCount) : '';
    box.hidden = tab !== 'local';
    body.hidden = tab === 'local';
    if (tab === 'backlinks') setHtml(body, backlinksHtml(note));
    else if (tab === 'mentions') setHtml(body, mentionsHtml(note, mentions, mCount));
    else if (tab === 'outline') setHtml(body, outlineHtml());
    else if (tab === 'local') renderLocalGraph(note);
  }
  V.renderRight = renderRight;

  function snippetHtml(s) {
    return html`${s.before}<mark>${s.match}</mark>${s.after}`;
  }

  function backlinksHtml(note) {
    if (note.deleted)
      return html`<div class="panel-empty">
        ${icon('trash')}
        <p>${t('right.trashNote')}</p>
      </div>`;
    const key = U.titleKey(note.title);
    const bl = state.links.backlinks(note.id);
    if (!bl.length)
      return html`<div class="panel-empty">
        ${icon('link')}
        <p>${t('right.noBacklinks')}</p>
        <p class="muted small">${t('right.noBacklinksHint')}</p>
      </div>`;
    return html`${bl.map(({ sourceId }) => {
      const src = KB.getNote(sourceId);
      const links = LK.extractLinks(src.body).filter((l) => l.key === key);
      return html`<section class="ref-group">
        <div class="ref-head">
          <button type="button" class="ref-title" data-action="open-note" data-id="${src.id}">
            ${icon('note')}<span>${src.title}</span></button
          ><span class="nav-count">${links.length}</span>
        </div>
        <ul class="ref-lines">
          ${links.slice(0, 8).map((l) => {
            const s = LK.contextSnippet(src.body, l.start, l.end, 46);
            return html`<li>
              <button
                type="button"
                class="ref-line"
                data-action="open-note-line"
                data-id="${src.id}"
                data-line="${s.line}"
              >
                ${snippetHtml(s)}
              </button>
            </li>`;
          })}
        </ul>
      </section>`;
    })}`;
  }

  function collectMentions(note) {
    const out = [];
    for (const n of KB.activeNotes()) {
      if (n.id === note.id) continue;
      const ms = LK.findMentions(n.body, note.title, KB.maskedOf(n));
      if (ms.length) out.push({ n, ms });
      if (out.length >= 60) break;
    }
    return out;
  }

  function mentionsHtml(note, groups, total) {
    if (!groups.length)
      return html`<div class="panel-empty">
        ${icon('search')}
        <p>${t('right.noMentions')}</p>
        <p class="muted small">${t('right.noMentionsHint')}</p>
      </div>`;
    return html`<div class="panel-bar">
        <span class="muted small">${t('right.mentionsInfo', { n: total })}</span
        ><button type="button" class="btn btn-sm" data-action="link-all-mentions">${t('right.linkAll')}</button>
      </div>
      ${groups.map(
        ({ n, ms }) =>
          html`<section class="ref-group">
            <div class="ref-head">
              <button type="button" class="ref-title" data-action="open-note" data-id="${n.id}">
                ${icon('note')}<span>${n.title}</span></button
              ><span class="nav-count">${ms.length}</span>
            </div>
            <ul class="ref-lines">
              ${ms.slice(0, 8).map((m) => {
                const s = LK.contextSnippet(n.body, m.start, m.end, 40);
                return html`<li class="mention-row">
                  <button
                    type="button"
                    class="ref-line"
                    data-action="open-note-line"
                    data-id="${n.id}"
                    data-line="${s.line}"
                  >
                    ${snippetHtml(s)}</button
                  ><button
                    type="button"
                    class="btn btn-sm"
                    data-action="link-mention"
                    data-id="${n.id}"
                    data-start="${m.start}"
                    data-end="${m.end}"
                  >
                    ${t('right.link')}
                  </button>
                </li>`;
              })}
            </ul>
          </section>`
      )}`;
  }

  function outlineHtml() {
    const hs = lastRender.headings || [];
    if (!hs.length)
      return html`<div class="panel-empty">
        ${icon('heading')}
        <p>${t('right.noOutline')}</p>
      </div>`;
    const min = Math.min(...hs.map((h) => h.level));
    return html`<ul class="outline">
      ${hs.map(
        (h) =>
          html`<li data-level="${Math.min(h.level - min, 4)}">
            <button
              type="button"
              class="outline-item"
              data-action="goto-heading"
              data-line="${h.line}"
              data-heading="${h.text}"
            >
              ${h.text}
            </button>
          </li>`
      )}
    </ul>`;
  }

  // ---------- 图谱 ----------

  function graphNotes() {
    return KB.activeNotes().map((n) => ({ id: n.id, title: n.title, folder: n.folder, tags: KB.derivedOf(n.id).tags }));
  }

  function renderLocalGraph(note) {
    const canvas = $('#localCanvas');
    if (!localGraph) {
      localGraph = new window.KBGraphView.GraphView(canvas, {
        labels: 'always',
        onOpen: (idOrTitle, ghost) => (ghost ? V.openByTitle(idOrTitle) : V.openNote(idOrTitle))
      });
    }
    localGraph.o.centerId = note.id;
    const depth = state.prefs.localDepth;
    $$('[data-action="local-depth"]').forEach((b) =>
      b.setAttribute('aria-pressed', Number(b.getAttribute('data-depth')) === depth ? 'true' : 'false')
    );
    const dist = G.neighborhood((id) => state.links.neighbors(id), note.id, depth);
    const notes = graphNotes().filter((n) => dist.has(n.id));
    const data = G.buildGraph(notes, state.links.edges(), {});
    localGraph.setData(data, {
      colorBy: state.prefs.graph.colorBy,
      forces: { repulsion: 220, linkDistance: 46, gravity: 0.08 },
      keep: new Map()
    });
    requestAnimationFrame(() => localGraph.resize());
  }

  function graphFilterOptions() {
    const folderSel = $('#graphFolder');
    const tagSel = $('#graphTag');
    const fv = folderSel.value;
    const tv = tagSel.value;
    setHtml(
      folderSel,
      html`<option value="">${t('graph.allFolders')}</option>
        ${KB.folderPaths().map((p) => html`<option value="${p}">${p}</option>`)}`
    );
    const tags = NT.tagTree(KB.activeNotes().map((n) => KB.derivedOf(n.id).tags));
    const flat = [];
    const walk = (list) =>
      list.forEach((n) => {
        flat.push(n.path);
        walk(n.children);
      });
    walk(tags);
    setHtml(
      tagSel,
      html`<option value="">${t('graph.allTags')}</option>
        ${flat.map((p) => html`<option value="${p}">#${p}</option>`)}`
    );
    folderSel.value = KB.folderPaths().includes(fv) ? fv : '';
    tagSel.value = flat.includes(tv) ? tv : '';
    setHtml($('#graphTitles'), html`${KB.activeNotes().map((n) => html`<option value="${n.title}"></option>`)}`);
  }

  function syncGraphControls() {
    const g = state.prefs.graph;
    $('#graphColorBy').value = g.colorBy;
    $('#graphOrphans').checked = g.showOrphans;
    $('#graphGhosts').checked = g.showGhosts;
    $('#graphRepulsion').value = String(g.repulsion);
    $('#graphLink').value = String(g.linkDistance);
    $('#graphGravity').value = String(g.gravity);
    $('#graphRepulsionOut').textContent = String(g.repulsion);
    $('#graphLinkOut').textContent = String(g.linkDistance);
    $('#graphGravityOut').textContent = g.gravity.toFixed(3);
  }

  function buildGlobalGraph() {
    if (!graph) {
      graph = new window.KBGraphView.GraphView($('#graphCanvas'), {
        labels: 'auto',
        onOpen: (idOrTitle, ghost) => (ghost ? V.openByTitle(idOrTitle) : V.openNote(idOrTitle)),
        onHover: (n) => {
          const tip = $('#graphTip');
          if (!n) {
            tip.hidden = true;
            return;
          }
          tip.textContent = n.ghost
            ? t('graph.tipGhost', { title: n.title })
            : t('graph.tip', { title: n.title, n: n.degree });
          tip.hidden = false;
        }
      });
    }
    const g = state.prefs.graph;
    const fv = $('#graphFolder').value;
    const tv = $('#graphTag').value;
    const data = G.buildGraph(graphNotes(), state.links.edges(), {
      showOrphans: g.showOrphans,
      unresolved: g.showGhosts ? state.links.unresolved() : null,
      filter: (n) => (!fv || NT.isUnder(n.folder, fv)) && (!tv || NT.hasTag(n.tags, tv))
    });
    graph.setData(data, {
      colorBy: g.colorBy,
      forces: { repulsion: g.repulsion, linkDistance: g.linkDistance, gravity: g.gravity }
    });
    $('#graphStats').textContent = t('graph.stats', { nodes: data.nodes.length, edges: data.edges.length });
    $('#graphEmpty').hidden = data.nodes.length > 0;
    renderLegend();
  }
  V.buildGlobalGraph = buildGlobalGraph;

  function renderLegend() {
    const items = graph ? graph.legend().slice(0, 8) : [];
    const el = $('#graphLegend');
    el.hidden = !items.length || state.prefs.graph.colorBy === 'none';
    setHtml(
      el,
      html`${items.map((it) => html`<span class="legend-item"><span class="legend-dot" data-color="${it.color}"></span>${it.group}<span class="muted">${it.count}</span></span>`)}`
    );
    // 颜色通过 CSSOM 设置（CSP 不允许内联 style 属性）
    $$('.legend-dot', el).forEach((dot) => {
      dot.style.background = dot.getAttribute('data-color');
    });
  }

  V.openGraph = async function () {
    if (!(await flushSave())) return;
    if (state.query) clearSearch();
    showView('graph');
    setPane('main');
    applyLayout();
    renderNav();
    renderFolders();
    renderTags();
    graphFilterOptions();
    syncGraphControls();
    buildGlobalGraph();
    if (state.sidebarOpen) closeDrawers();
    requestAnimationFrame(() => graph && graph.resize());
  };

  V.onThemeChange = function () {
    if (graph) {
      graph.assignColors();
      graph.request();
      renderLegend();
    }
    if (localGraph) localGraph.request();
  };

  // ---------- 搜索 ----------

  const runSearch = D.debounce(() => {
    renderList();
    renderNav();
  }, 120);

  function clearSearch() {
    state.query = '';
    $('#searchInput').value = '';
    renderList();
    renderNav();
    renderFolders();
    renderTags();
  }
  V.clearSearch = clearSearch;

  V.focusSearch = function () {
    if (isMobile()) {
      setPane('list');
      if (state.view === 'note') showView('note');
    }
    if (state.prefs.focus) V.toggleFocus();
    if (state.prefs.listCollapsed || (rightShown() && rightMode() === 'docked-nolist')) {
      KB.setPref('listCollapsed', false);
      if (rightMode() === 'docked-nolist') KB.setPref('rightOpen', false);
      applyLayout();
    }
    const s = $('#searchInput');
    s.focus();
    s.select();
  };

  V.setFilter = async function (kind, value) {
    state.filter = { kind, value: value || '' };
    if (state.query) {
      state.query = '';
      $('#searchInput').value = '';
    }
    if (state.view === 'graph') {
      showView(state.currentId && KB.getNote(state.currentId) ? 'note' : KB.activeNotes().length ? 'empty' : 'welcome');
      if (state.view === 'note') await V.openNote(state.currentId, { keepPane: true });
    }
    setPane('list');
    renderList();
    renderSidebar();
    applyLayout();
    if (state.sidebarOpen) closeDrawers();
  };

  // ---------- 专注模式、抽屉 ----------

  V.toggleFocus = function () {
    KB.setPref('focus', !state.prefs.focus);
    applyLayout();
  };

  V.onEscape = function (e) {
    if (state.prefs.focus && state.view === 'note') {
      e.preventDefault();
      V.toggleFocus();
    } else if (state.sidebarOpen) {
      closeDrawers();
    } else if (rightShown() && rightMode() === 'overlay') {
      V.toggleRight(false);
    } else if (document.activeElement === $('#searchInput') && state.query) {
      clearSearch();
    }
  };

  // ---------- 拖放（移动笔记与文件夹） ----------

  function setupDnD() {
    const types = ['application/x-kb-note', 'application/x-kb-folder'];
    document.addEventListener('dragstart', (e) => {
      const item =
        e.target.closest && e.target.closest('.note-item[draggable="true"], .tree-row[data-folder][draggable="true"]');
      if (!item) return;
      if (item.classList.contains('note-item')) e.dataTransfer.setData(types[0], item.getAttribute('data-id'));
      else e.dataTransfer.setData(types[1], item.getAttribute('data-folder'));
      e.dataTransfer.effectAllowed = 'move';
      item.classList.add('is-dragging');
    });
    document.addEventListener('dragend', () =>
      $$('.is-dragging, .is-drop').forEach((el) => el.classList.remove('is-dragging', 'is-drop'))
    );
    document.addEventListener('dragover', (e) => {
      const target = e.target.closest && e.target.closest('[data-drop-folder]');
      if (!target || !types.some((tp) => e.dataTransfer.types.includes(tp))) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      $$('.is-drop').forEach((el) => el !== target && el.classList.remove('is-drop'));
      target.classList.add('is-drop');
    });
    document.addEventListener('dragleave', (e) => {
      const target = e.target.closest && e.target.closest('[data-drop-folder]');
      if (target && !target.contains(e.relatedTarget)) target.classList.remove('is-drop');
    });
    document.addEventListener('drop', async (e) => {
      const target = e.target.closest && e.target.closest('[data-drop-folder]');
      if (!target) return;
      const noteId = e.dataTransfer.getData(types[0]);
      const folder = e.dataTransfer.getData(types[1]);
      if (!noteId && !folder) return;
      e.preventDefault();
      target.classList.remove('is-drop');
      const dest = target.getAttribute('data-drop-folder');
      try {
        if (noteId) await V.moveNote(noteId, dest);
        else if (folder) await V.moveFolderInto(folder, dest);
      } catch (err) {
        D.toast(t('error.generic', { msg: err.message }), { type: 'error' });
      }
    });
  }

  V.moveNote = async function (id, dest) {
    const n = KB.getNote(id);
    if (!n || n.folder === dest) return;
    await KB.data.updateMeta(id, { folder: dest });
    refreshAfterChange();
    D.toast(t('move.noteDone', { title: n.title, folder: dest || t('nav.root') }), { type: 'success' });
  };

  V.moveFolderInto = async function (from, parent) {
    if (!NT.canMoveFolder(from, parent)) {
      if (parent === from || NT.isUnder(parent, from)) D.toast(t('move.folderInvalid'), { type: 'warning' });
      return;
    }
    const to = U.normalizeFolder((parent ? parent + '/' : '') + U.baseName(from));
    if (KB.folderPaths().some((p) => p.toLowerCase() === to.toLowerCase())) {
      D.toast(t('folder.error.exists'), { type: 'warning' });
      return;
    }
    await KB.data.moveFolder(from, to);
    refreshAfterChange();
    D.toast(t('move.folderDone', { name: U.baseName(from), folder: parent || t('nav.root') }), { type: 'success' });
  };

  // ---------- 初始化 ----------

  V.setup = function () {
    editor = new window.KBEditor.Editor($('#editor'), {
      t: (k, p) => KB.t(k, p),
      onInput: onEditorInput,
      onSave: () => V.saveNow(),
      getNotes: () =>
        NT.sortNotes(KB.activeNotes(), 'updated')
          .filter((n) => n.id !== state.currentId)
          .map((n) => ({ title: n.title, folder: n.folder })),
      getHeadings: (title) => {
        const n = title ? KB.noteByTitle(title) : current();
        if (!n) return [];
        const body = n.id === state.currentId ? editor.value : n.body;
        return MD.render(body, { highlight: false }).headings;
      },
      onCreateNote: async (title) => {
        const cur = current();
        const v = NT.validateTitle(title);
        const note = await KB.data.createNote({
          title: v.ok ? title : NT.cleanTitle(title),
          folder: cur ? cur.folder : ''
        });
        D.toast(t('note.created', { title: note.title }), { type: 'success' });
        renderList();
        renderSidebar();
      },
      onImage: async (file) => {
        const rec = await KB.data.addAttachment(file);
        const alt = (rec.name || '').replace(/\.[a-z0-9]+$/i, '') || t('editor.image');
        return '![' + alt.replace(/[[\]]/g, '') + '](attachment:' + rec.id + ')';
      }
    });
    V.editor = editor;

    $('#searchInput').addEventListener('input', (e) => {
      state.query = e.target.value;
      if (state.query.trim() && isMobile()) setPane('list');
      runSearch();
    });
    $('#searchInput').addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (state.query) clearSearch();
        else e.target.blur();
      } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
        const first = $('#noteList .note-item-main');
        if (first) {
          e.preventDefault();
          if (e.key === 'Enter') first.click();
          else first.focus();
        }
      }
    });
    // 列表里上下键移动焦点
    $('#noteList').addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = $$('.note-item-main', $('#noteList'));
      const i = items.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      const next = items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      next.focus();
    });
    // 右键笔记打开菜单
    $('#noteList').addEventListener('contextmenu', (e) => {
      const item = e.target.closest('.note-item');
      if (!item) return;
      const n = KB.getNote(item.getAttribute('data-id'));
      if (!n || n.deleted) return;
      e.preventDefault();
      KB.dialogs.noteItemMenu(item.querySelector('.note-item-more'), n, { x: e.clientX, y: e.clientY });
    });

    const ti = $('#titleInput');
    ti.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        titleCommit = commitTitle(false).finally(() => (titleCommit = null));
        titleCommit.then(() => {
          if ($('#titleError').hidden && effectiveMode(current()) !== 'preview') editor.focus();
        });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        const n = current();
        if (n) ti.value = n.title;
        showTitleError('');
        ti.blur();
      }
    });
    ti.addEventListener('blur', () => {
      if (titleCommit) return;
      titleCommit = commitTitle(true).finally(() => (titleCommit = null));
    });
    ti.addEventListener('input', () => showTitleError(''));

    // 预览区：链接、标签、锚点、双击定位源码
    const pv = $('#preview');
    pv.addEventListener('click', (e) => {
      const a = e.target.closest('a');
      if (!a || !pv.contains(a)) return;
      if (a.classList.contains('wikilink')) {
        e.preventDefault();
        V.openByTitle(a.getAttribute('data-note'), a.getAttribute('data-heading'));
      } else if (a.classList.contains('tag')) {
        e.preventDefault();
        V.setFilter('tag', a.getAttribute('data-tag'));
      } else if (a.classList.contains('anchor-link')) {
        e.preventDefault();
        const href = a.getAttribute('href') || '';
        let target = href.length > 1 ? document.getElementById(decodeURIComponent(href.slice(1))) : null;
        const slug = a.getAttribute('data-anchor');
        if (!target && slug) target = $$('#preview [id]').find((el) => el.id.endsWith('h-' + slug)) || null;
        if (target) {
          target.scrollIntoView({ block: 'start', behavior: D.reducedMotion() ? 'auto' : 'smooth' });
          flash(target);
        }
      }
    });
    pv.addEventListener('dblclick', (e) => {
      const note = current();
      if (!note || note.deleted || e.target.closest('a, button, input')) return;
      const block = e.target.closest('[data-line]');
      if (!block) return;
      const line = Number(block.getAttribute('data-line'));
      if (effectiveMode(note) === 'preview') V.setMode(isMobile() ? 'edit' : 'split');
      editor.gotoLine(line);
    });

    // 并排模式下按比例同步滚动
    let syncing = null;
    const ta = $('#editor');
    const pp = $('#previewPane');
    const sync = (from, to, who) => {
      if (effectiveMode(current()) !== 'split' || (syncing && syncing !== who)) return;
      syncing = who;
      const r = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
      to.scrollTop = r * (to.scrollHeight - to.clientHeight);
      clearTimeout(sync.timer);
      sync.timer = setTimeout(() => (syncing = null), 80);
    };
    ta.addEventListener('scroll', () => sync(ta, pp, 'editor'));
    pp.addEventListener('scroll', () => sync(pp, ta, 'preview'));

    $('#scrim').addEventListener('click', () => {
      state.sidebarOpen = false;
      applyLayout();
    });

    // 图谱控件
    $('#graphColorBy').addEventListener('change', (e) => {
      state.prefs.graph.colorBy = e.target.value;
      KB.savePrefs();
      if (graph) graph.setColorBy(e.target.value);
      renderLegend();
    });
    for (const id of ['graphFolder', 'graphTag']) $('#' + id).addEventListener('change', () => buildGlobalGraph());
    $('#graphOrphans').addEventListener('change', (e) => {
      state.prefs.graph.showOrphans = e.target.checked;
      KB.savePrefs();
      buildGlobalGraph();
    });
    $('#graphGhosts').addEventListener('change', (e) => {
      state.prefs.graph.showGhosts = e.target.checked;
      KB.savePrefs();
      buildGlobalGraph();
    });
    const force = (id, key, outId, fmt) =>
      $('#' + id).addEventListener('input', (e) => {
        const v = Number(e.target.value);
        state.prefs.graph[key] = v;
        $('#' + outId).textContent = fmt ? fmt(v) : String(v);
        KB.savePrefs();
        if (graph) graph.setForces({ [key]: v });
      });
    force('graphRepulsion', 'repulsion', 'graphRepulsionOut');
    force('graphLink', 'linkDistance', 'graphLinkOut');
    force('graphGravity', 'gravity', 'graphGravityOut', (v) => v.toFixed(3));
    $('#graphLocate').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('#graphLocateInput').value.trim();
      if (!q || !graph) return;
      const n = KB.noteByTitle(q) || (window.KBFuzzy.rank(q, KB.activeNotes(), (x) => x.title, 1)[0] || {}).item;
      if (!n || !graph.focusNode(n.id)) {
        D.toast(t('graph.notFound', { q }), { type: 'warning' });
        return;
      }
      $('#graphCanvas').focus();
    });

    setupDnD();

    mqMobile.addEventListener('change', () => {
      if (state.view === 'note') applyMode();
      renderList();
      renderFolders();
    });
    window.addEventListener(
      'resize',
      D.debounce(() => applyLayout(), 150)
    );
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.editor.dirty) V.saveNow();
    });
    window.addEventListener('beforeunload', (e) => {
      if (state.editor.dirty || state.editor.saving) {
        V.saveNow();
        e.preventDefault();
        e.returnValue = '';
      }
    });
    KB.applyI18n(document);
  };

  /** 启动：渲染全部区域，打开上次的笔记或欢迎页。 */
  V.start = function () {
    renderSidebar();
    renderList();
    renderBanner();
    applyLayout();
    const last = state.prefs.lastNoteId && KB.getNote(state.prefs.lastNoteId);
    if (last && !last.deleted) {
      V.openNote(last.id);
      if (isMobile()) setPane('list');
    } else if (KB.activeNotes().length) {
      showView('empty');
      setPane('list');
    } else {
      showView('welcome');
      setPane('main');
    }
    applyLayout();
  };

  /** 数据整体变化后（导入、清空、载入示例）重新渲染。 */
  V.rerenderAll = function () {
    const cur = current();
    renderSidebar();
    renderList();
    renderBanner();
    if (state.view === 'graph') {
      graphFilterOptions();
      buildGlobalGraph();
    } else if (cur) {
      if (editor.value !== cur.body && !state.editor.dirty) editor.setValue(cur.body);
      V.openNote(cur.id);
    } else if (KB.activeNotes().length) {
      showView('empty');
      setPane(isMobile() ? 'list' : 'main');
    } else {
      state.currentId = null;
      showView('welcome');
      setPane('main');
    }
    applyLayout();
  };

  // ---------- 操作 ----------

  defineAction('reload', () => location.reload());
  defineAction('new-note', () => V.newNote());
  defineAction('open-daily', () => V.openDaily());
  defineAction('open-note', (el) => V.openNote(el.getAttribute('data-id')));
  defineAction('open-note-line', (el) =>
    V.openNote(el.getAttribute('data-id'), { line: Number(el.getAttribute('data-line')) })
  );
  defineAction('filter', (el) => V.setFilter(el.getAttribute('data-kind'), el.getAttribute('data-value') || ''));
  defineAction('open-graph', () => V.openGraph());
  defineAction('toggle-section', (el) => {
    const sec = el.closest('.side-section');
    const open = el.getAttribute('aria-expanded') !== 'true';
    el.setAttribute('aria-expanded', open ? 'true' : 'false');
    sec.classList.toggle('is-collapsed', !open);
  });
  defineAction('toggle-folder', (el) => {
    const k = 'f:' + el.getAttribute('data-path');
    if (state.collapsed.has(k)) state.collapsed.delete(k);
    else state.collapsed.add(k);
    renderFolders();
  });
  defineAction('toggle-tag', (el) => {
    const k = 't:' + el.getAttribute('data-tag').toLowerCase();
    if (state.collapsed.has(k)) state.collapsed.delete(k);
    else state.collapsed.add(k);
    renderTags();
  });
  defineAction('clear-search', () => clearSearch());
  defineAction('back-to-list', () => {
    setPane('list');
    renderList();
  });
  defineAction('toggle-list', () => {
    if (rightShown() && rightMode() === 'docked-nolist') {
      // 列表是为了给右栏腾地方才收起的：要看列表就先关掉右栏
      KB.setPref('rightOpen', false);
      if (state.prefs.listCollapsed) KB.setPref('listCollapsed', false);
    } else KB.setPref('listCollapsed', !state.prefs.listCollapsed);
    applyLayout();
    renderRight();
  });
  defineAction('toggle-right', () => V.toggleRight());
  defineAction('right-tab', (el) => {
    KB.setPref('rightTab', el.getAttribute('data-tab'));
    if (!rightShown()) V.toggleRight(true);
    else renderRight();
  });
  defineAction('local-depth', (el) => {
    KB.setPref('localDepth', Number(el.getAttribute('data-depth')));
    renderRight();
  });
  defineAction('set-mode', (el) => V.setMode(el.getAttribute('data-mode')));
  defineAction('toggle-focus', () => V.toggleFocus());
  defineAction('open-drawer', () => {
    state.sidebarOpen = true;
    applyLayout();
    const first = $('#sidebar .btn');
    if (first) first.focus();
  });
  defineAction('close-drawer', () => {
    closeDrawers();
    applyLayout();
  });
  defineAction('fmt', (el) => {
    const note = current();
    if (!note || note.deleted) return;
    if (effectiveMode(note) === 'preview') V.setMode(isMobile() ? 'edit' : 'split');
    editor.exec(el.getAttribute('data-cmd'));
  });
  defineAction('insert-image', () => {
    const note = current();
    if (!note || note.deleted) return;
    $('#fileImage').click();
  });
  defineAction('save-now', () => V.saveNow());
  defineAction('toggle-star', async () => {
    const n = current();
    if (!n || n.deleted) return;
    await KB.data.updateMeta(n.id, { starred: !n.starred });
    renderNoteHead();
    renderList();
    renderNav();
  });
  defineAction('toggle-task', async (el) => {
    const note = current();
    if (!note || note.deleted) return;
    const line = Number(el.getAttribute('data-line'));
    const v = editor.value;
    const next = MD.toggleTask(v, line);
    if (next === v) return;
    // 只替换这一行，保留撤销记录
    const lines = v.split('\n');
    let start = 0;
    for (let i = 0; i < line; i++) start += lines[i].length + 1;
    const newLine = next.split('\n')[line];
    const ta = $('#editor');
    const ss = ta.selectionStart;
    const se = ta.selectionEnd;
    const pvScroll = $('#previewPane').scrollTop;
    editor.replace(start, start + lines[line].length, newLine, ss, se);
    if (document.activeElement === ta && effectiveMode(note) === 'preview') ta.blur();
    renderPreview();
    $('#previewPane').scrollTop = pvScroll;
    await V.saveNow();
  });
  defineAction('copy-code', async (el) => {
    const block = el.closest('.code-block');
    const code = block && block.querySelector('code');
    if (!code) return;
    const ok = await D.copyText(code.textContent);
    const label = el.textContent;
    el.textContent = ok ? t('md.copied') : t('md.copyFailed');
    setTimeout(() => (el.textContent = label), 1400);
  });
  defineAction('add-tag', async () => {
    const note = current();
    if (!note || note.deleted) return;
    const tag = await D.prompt({
      title: t('note.addTag'),
      label: t('note.tagName'),
      placeholder: t('note.tagPlaceholder'),
      okLabel: t('common.add'),
      cancelLabel: t('common.cancel'),
      validate: (v) => {
        const s = v.replace(/^#/, '');
        if (!s) return t('note.tagEmpty');
        if (!MD.matchTag(' #' + s, 1) || MD.matchTag(' #' + s, 1).tag !== s) return t('note.tagInvalid');
        return null;
      }
    });
    if (!tag) return;
    const v = editor.value;
    const s = tag.replace(/^#/, '');
    const insert = (v && !/\s$/.test(v) ? (/(^|\n)#[^\s#]/.test(v.split('\n').pop()) ? ' ' : '\n\n') : '') + '#' + s;
    editor.replace(v.length, v.length, insert);
    await V.saveNow();
    renderNoteMeta(KB.getNote(note.id));
  });
  defineAction('link-mention', async (el) => {
    const note = current();
    const ok = await KB.data.linkMention(
      el.getAttribute('data-id'),
      Number(el.getAttribute('data-start')),
      Number(el.getAttribute('data-end')),
      note.title
    );
    if (!ok) D.toast(t('right.mentionGone'), { type: 'warning' });
    else D.toast(t('right.linked'), { type: 'success' });
    refreshAfterChange();
  });
  defineAction('link-all-mentions', async () => {
    const note = current();
    const groups = collectMentions(note);
    const total = groups.reduce((s, g) => s + g.ms.length, 0);
    const ok = await D.confirm({
      title: t('right.linkAllTitle'),
      message: t('right.linkAllText', { n: total, notes: groups.length, title: note.title }),
      okLabel: t('right.linkAll'),
      cancelLabel: t('common.cancel')
    });
    if (!ok) return;
    const r = await KB.data.linkAllMentions(note.title, note.id);
    D.toast(t('right.linkedAll', { n: r.count, notes: r.notes }), { type: 'success' });
    refreshAfterChange();
  });
  defineAction('goto-heading', (el) => {
    const line = Number(el.getAttribute('data-line'));
    const mode = effectiveMode(current());
    if (mode === 'edit') editor.gotoLine(line);
    else scrollToHeading(el.getAttribute('data-heading'));
  });
  defineAction('restore-note', async (el) => {
    const id = el.getAttribute('data-id');
    const renamed = await KB.data.restore(id);
    D.toast(renamed ? t('trash.restoredRenamed', { title: renamed }) : t('trash.restored'), { type: 'success' });
    refreshAfterChange();
    if (state.currentId === id) V.openNote(id);
  });
  defineAction('purge-note', async (el) => {
    const id = el.getAttribute('data-id');
    const n = KB.getNote(id);
    const ok = await D.confirm({
      title: t('trash.purgeTitle'),
      message: t('trash.purgeText', { title: n.title }),
      okLabel: t('trash.purge'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok) return;
    await KB.data.purge(id);
    if (state.currentId === id) {
      state.currentId = null;
      showView(KB.activeNotes().length ? 'empty' : 'welcome');
    }
    refreshAfterChange();
  });
  defineAction('empty-trash', async () => {
    const n = KB.trashedNotes().length;
    const ok = await D.confirm({
      title: t('trash.emptyTitle'),
      message: t('trash.emptyText', { n }),
      okLabel: t('trash.empty'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok) return;
    const cur = current();
    await KB.data.emptyTrash();
    if (cur && cur.deleted) {
      state.currentId = null;
      showView(KB.activeNotes().length ? 'empty' : 'welcome');
    }
    refreshAfterChange();
    D.toast(t('trash.emptied', { n }), { type: 'success' });
  });
  defineAction('graph-zoom', (el) => graph && graph.zoomBy(el.getAttribute('data-dir') === 'in' ? 1.3 : 1 / 1.3));
  defineAction('graph-fit', () => graph && graph.fit());
  defineAction('graph-relayout', () => {
    if (!graph) return;
    graph.setData(
      { nodes: graph.nodes.map((n) => Object.assign({}, n, { x: undefined, y: undefined })), edges: graph.edges },
      { keep: new Map() }
    );
  });
  defineAction('graph-panel', (el) => {
    const p = $('#graphPanel');
    p.hidden = !p.hidden;
    el.setAttribute('aria-expanded', p.hidden ? 'false' : 'true');
  });
  defineAction('graph-reset', () => {
    const d = window.KBMigrate.DEFAULT_PREFS.graph;
    state.prefs.graph = Object.assign({}, d);
    KB.savePrefs();
    syncGraphControls();
    buildGlobalGraph();
  });
  defineAction('hide-demo-banner', () => {
    KB.setPref('demoBannerHidden', true);
    renderBanner();
  });
  defineAction('cycle-theme', () => {
    const order = ['system', 'light', 'dark'];
    KB.setPref('theme', order[(order.indexOf(state.prefs.theme) + 1) % order.length]);
    KB.applyTheme();
    D.toast(t('theme.changed', { mode: t('theme.' + state.prefs.theme) }), { timeout: 1600 });
  });
  defineAction('toggle-lang', () => {
    KB.setPref('lang', state.prefs.lang === 'en' ? 'zh-CN' : 'en');
    KB.setLang(state.prefs.lang);
    KB.applyTheme();
    V.rerenderAll();
  });
})();
