/**
 * 应用主体：状态、偏好、主题、语言、数据层（增删改、重命名改写链接、回收站、文件夹、附件、历史快照）、
 * 索引维护、全局快捷键与启动流程。界面渲染在 views.js，对话框流程在 dialogs.js。
 */
(function () {
  'use strict';
  const U = window.KBUtil;
  const MD = window.KBMarkdown;
  const LK = window.KBLinks;
  const S = window.KBSearch;
  const NT = window.KBNotes;
  const H = window.KBHistory;
  const M = window.KBMigrate;
  const FM = window.KBFrontMatter;
  const I18N = window.KBI18n;
  const DEMO = window.KBDemo;
  const D = window.KBDom;

  const INDEX_V = 1;
  const KB = (window.KB = window.KB || {});

  const state = (KB.state = {
    store: null,
    mode: 'idb',
    prefs: M.migratePrefs(null),
    settings: M.normalizeSettings(null),
    notes: new Map(),
    folders: new Map(),
    attachments: new Map(),
    urls: new Map(),
    derived: new Map(),
    masks: new Map(),
    hist: new Map(),
    links: new window.KBLinkIndex.LinkIndex(),
    search: new S.SearchIndex(),
    view: 'loading',
    filter: { kind: 'all', value: '' },
    query: '',
    currentId: null,
    pane: 'list',
    sidebarOpen: false,
    collapsed: new Set(),
    unreadable: 0,
    editor: { dirty: false, saving: false, savedAt: 0, error: null }
  });

  // ---------- 语言 ----------

  KB.t = I18N.create('zh-CN');

  KB.applyI18n = function (root) {
    const t = KB.t;
    const r = root || document;
    D.$$('[data-i18n]', r).forEach((el) => {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    for (const attr of ['title', 'aria-label', 'placeholder']) {
      D.$$('[data-i18n-' + attr + ']', r).forEach((el) => {
        el.setAttribute(attr, t(el.getAttribute('data-i18n-' + attr)));
      });
    }
  };

  KB.setLang = function (lang) {
    const l = lang === 'en' ? 'en' : 'zh-CN';
    state.prefs.lang = l;
    KB.t = I18N.create(l);
    document.documentElement.setAttribute('lang', l);
    KB.applyI18n(document);
    const btn = D.$('#langBtn .lang-label');
    if (btn) btn.textContent = l === 'en' ? '中' : 'EN';
  };

  KB.weekdays = () => KB.t('date.weekdays').split(',');

  // ---------- 偏好（localStorage，只存界面偏好） ----------

  function loadPrefs() {
    let raw = null;
    try {
      raw = localStorage.getItem(M.PREFS_KEY);
    } catch (e) {
      state.prefsUnavailable = true;
    }
    const r = M.loadPrefs(raw);
    if (r.corrupt) {
      // 损坏的数据不直接覆盖：另存一份原值，提示用户
      try {
        localStorage.setItem(M.PREFS_KEY + '.corrupt-' + Date.now(), raw);
      } catch (e) {
        // 忽略
      }
      state.prefsCorrupt = true;
    }
    state.prefs = r.prefs;
  }

  KB.savePrefs = function () {
    try {
      localStorage.setItem(M.PREFS_KEY, JSON.stringify(state.prefs));
    } catch (e) {
      if (!state.prefsWarned) {
        state.prefsWarned = true;
        D.toast(KB.t('prefs.saveFailed'), { type: 'warning' });
      }
    }
  };

  KB.setPref = function (key, value) {
    state.prefs[key] = value;
    KB.savePrefs();
  };

  // ---------- 主题 ----------

  const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  KB.applyTheme = function () {
    const mode = state.prefs.theme;
    const dark = mode === 'dark' || (mode === 'system' && mq && mq.matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    const btn = D.$('#themeBtn');
    if (btn) {
      const name = { system: 'globe', light: 'sun', dark: 'moon' }[mode] || 'sun';
      D.setHtml(btn, D.icon(name === 'globe' ? (dark ? 'moon' : 'sun') : name));
      const label = KB.t('action.theme') + '：' + KB.t('theme.' + mode);
      btn.setAttribute('title', label);
      btn.setAttribute('aria-label', label);
    }
    if (KB.views && KB.views.onThemeChange) KB.views.onThemeChange();
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', () => state.prefs.theme === 'system' && KB.applyTheme());

  KB.applyFontSize = function () {
    document.documentElement.style.setProperty('--editor-font-size', state.prefs.fontSize + 'px');
  };

  // ---------- 派生数据与索引 ----------

  function revOf(note) {
    return note.updated + ':' + U.hash(note.title + '\u0000' + note.body + '\u0000' + note.folder);
  }

  function stripTitleLine(plain, title) {
    const lines = plain.split('\n');
    while (lines.length && !lines[0].trim()) lines.shift();
    if (lines.length && lines[0].trim() === title.trim()) lines.shift();
    return lines.join('\n');
  }

  /** 计算一篇笔记的索引记录（纯计算，不改动内存索引）。 */
  function prepareIndex(note) {
    const links = LK.extractLinks(note.body).map((l) => ({
      key: l.key,
      title: l.title,
      heading: l.heading,
      kind: l.kind,
      line: l.line
    }));
    const tags = LK.extractTags(note.body);
    const plain = MD.toPlainText(note.body);
    const derived = {
      links,
      tags,
      excerpt: NT.excerpt(stripTitleLine(plain, note.title), 96),
      words: U.countWords(plain).words
    };
    const search = S.analyze({ title: note.title, body: note.body, tags });
    return { id: note.id, v: INDEX_V, rev: revOf(note), derived, search };
  }

  /** 把索引记录应用到内存索引。 */
  function applyIndex(note, rec) {
    if (note.deleted) {
      unindex(note.id);
      return;
    }
    state.derived.set(note.id, rec.derived);
    state.links.setNote(note.id, note.title, rec.derived.links);
    state.search.setDoc(
      note.id,
      { title: note.title, body: note.body, tags: rec.derived.tags, folder: note.folder, updated: note.updated },
      rec.search
    );
    state.masks.delete(note.id);
  }

  function unindex(id) {
    state.derived.delete(id);
    state.links.removeNote(id);
    state.search.removeDoc(id);
    state.masks.delete(id);
  }

  /** 折叠大小写后的掩码文本（未链接提及用），按内容缓存。 */
  KB.maskedOf = function (note) {
    const c = state.masks.get(note.id);
    if (c && c.body === note.body) return c.folded;
    const folded = U.foldCase(LK.maskText(note.body));
    state.masks.set(note.id, { body: note.body, folded });
    return folded;
  };

  // ---------- 查询 ----------

  KB.activeNotes = () => [...state.notes.values()].filter((n) => !n.deleted);
  KB.trashedNotes = () => [...state.notes.values()].filter((n) => n.deleted);
  KB.getNote = (id) => state.notes.get(id) || null;
  KB.derivedOf = (id) => state.derived.get(id) || { links: [], tags: [], excerpt: '', words: 0 };
  KB.noteByTitle = (title) => {
    const id = state.links.resolve(title);
    return id ? state.notes.get(id) : null;
  };
  /** 标题键是否已被（除 exceptId 以外的）未删除笔记占用。 */
  KB.isTitleTaken = (key, exceptId) => {
    const set = state.links.byKey.get(key);
    if (!set) return false;
    for (const id of set) if (id !== exceptId) return true;
    return false;
  };
  KB.hasDemo = () => KB.activeNotes().some((n) => n.demo) || KB.trashedNotes().some((n) => n.demo);

  /** 全部文件夹路径（显式创建的 + 笔记所在的，含上级）。 */
  KB.folderPaths = () => {
    const paths = [...state.folders.keys()];
    for (const n of state.notes.values()) if (n.folder && !n.deleted) paths.push(n.folder);
    return NT.withAncestors(paths).sort(NT.compareText);
  };

  KB.dailyFolder = () => state.settings.dailyFolder || DEMO.DAILY_FOLDER[state.prefs.lang];
  KB.dailyTemplate = () => state.settings.dailyTemplate || DEMO.DAILY_TEMPLATE[state.prefs.lang];
  KB.kbName = () => state.settings.kbName || KB.t('app.name');

  // ---------- 存储 ----------

  function isQuota(e) {
    return e && (e.name === 'QuotaExceededError' || e.code === 22 || /quota/i.test(e.message || ''));
  }

  async function write(ops) {
    try {
      await state.store.write(ops);
    } catch (e) {
      const t = KB.t;
      D.toast(isQuota(e) ? t('storage.quota') : t('storage.writeFailed', { msg: (e && (e.message || e.name)) || '' }), {
        type: 'error',
        action: { label: t('action.exportBackup'), run: () => KB.dialogs.openExport() }
      });
      throw e;
    }
  }
  KB.write = write;

  async function ensureHist(noteId) {
    let h = state.hist.get(noteId);
    if (h) return h;
    let list;
    try {
      list = await state.store.getAllByIndex('history', 'noteId', noteId);
    } catch (e) {
      list = [];
    }
    list.sort((a, b) => b.time - a.time);
    h = {
      list: list.map((s) => ({ id: s.id, time: s.time })),
      last: list[0] ? { time: list[0].time, body: list[0].body } : null
    };
    state.hist.set(noteId, h);
    return h;
  }
  KB.ensureHist = ensureHist;

  /**
   * 生成「存快照」需要的写入操作（含裁剪），以及写入成功后更新缓存的函数。
   */
  async function snapshotOps(note, reason, now) {
    const h = await ensureHist(note.id);
    const snap = H.makeSnapshot(note, reason, now);
    const all = [{ id: snap.id, time: snap.time }].concat(h.list);
    const { keep, remove } = H.prune(all);
    const ops = [{ store: 'history', put: snap }].concat(remove.map((r) => ({ store: 'history', del: r.id })));
    const commit = () => {
      h.list = keep;
      h.last = { time: snap.time, body: snap.body };
    };
    return { ops, commit };
  }

  async function persistNotes(entries, extraOps) {
    // entries: [{note, snapshot?: {ops, commit}}]
    const ops = (extraOps || []).slice();
    const recs = [];
    for (const e of entries) {
      if (e.snapshot) ops.push(...e.snapshot.ops);
      ops.push({ store: 'notes', put: e.note });
      const rec = e.note.deleted ? null : prepareIndex(e.note);
      recs.push(rec);
      if (rec) ops.push({ store: 'index', put: rec });
    }
    await write(ops);
    entries.forEach((e, i) => {
      state.notes.set(e.note.id, e.note);
      if (e.snapshot) e.snapshot.commit();
      if (recs[i]) applyIndex(e.note, recs[i]);
      else unindex(e.note.id);
    });
  }

  function folderOps(paths) {
    const ops = [];
    for (const p of NT.withAncestors(paths)) {
      if (!state.folders.has(p)) ops.push({ store: 'folders', put: { path: p, created: Date.now() } });
    }
    return ops;
  }

  function commitFolderOps(ops) {
    for (const o of ops) {
      if (o.store !== 'folders') continue;
      if (o.del !== undefined) state.folders.delete(o.del);
      else if (o.put) state.folders.set(o.put.path, o.put);
    }
  }

  // ---------- 数据操作 ----------

  const data = (KB.data = {});

  /**
   * 新建笔记。
   * @param {{title?: string, folder?: string, body?: string, demo?: boolean}} [o]
   */
  data.createNote = async function (o) {
    const p = o || {};
    const now = Date.now();
    const base = (p.title && NT.cleanTitle(p.title)) || KB.t('note.untitled');
    const title = NT.uniqueTitle(base, (k) => KB.isTitleTaken(k));
    const folder = U.normalizeFolder(p.folder || '');
    const note = M.normalizeNote(
      { id: U.uid('n'), title, folder, body: p.body || '', created: now, updated: now },
      now
    );
    const fops = folderOps(folder ? [folder] : []);
    await persistNotes([{ note }], fops);
    commitFolderOps(fops);
    return note;
  };

  /** 保存正文（自动保存调用）。内容没变返回 false。 */
  data.saveBody = async function (id, body) {
    const note = state.notes.get(id);
    if (!note || note.deleted || note.body === body) return false;
    const now = Date.now();
    const h = await ensureHist(id);
    const snap = H.shouldSnapshot({ lastSnapshot: h.last, prevBody: note.body, newBody: body, now })
      ? await snapshotOps(note, 'edit', now)
      : null;
    const next = Object.assign({}, note, { body, updated: now });
    await persistNotes([{ note: next, snapshot: snap }]);
    return true;
  };

  /** 只改元数据（置顶、收藏、文件夹），不改更新时间。 */
  data.updateMeta = async function (id, patch) {
    const note = state.notes.get(id);
    if (!note) return null;
    const next = Object.assign({}, note, patch);
    if (patch.folder !== undefined) next.folder = U.normalizeFolder(patch.folder);
    const fops = next.folder ? folderOps([next.folder]) : [];
    await persistNotes([{ note: next }], fops);
    commitFolderOps(fops);
    return next;
  };

  /**
   * 重命名前的影响分析：哪些笔记里有多少处链接会被改写。
   * @returns {{sources: {id: string, title: string, count: number}[], total: number, self: number}}
   */
  data.planRename = function (id) {
    const note = state.notes.get(id);
    const key = U.titleKey(note.title);
    const sources = [];
    let total = 0;
    for (const src of state.links.sourcesOf(note.title)) {
      if (src === id) continue;
      const n = state.notes.get(src);
      if (!n || n.deleted) continue;
      const count = KB.derivedOf(src).links.filter((l) => l.key === key).length;
      if (count) {
        sources.push({ id: src, title: n.title, count });
        total += count;
      }
    }
    sources.sort((a, b) => b.count - a.count || NT.compareText(a.title, b.title));
    const self = KB.derivedOf(id).links.filter((l) => l.key === key).length;
    return { sources, total, self };
  };

  /**
   * 重命名；updateLinks 为 true 时同时改写所有引用它的链接（改写前各存一份快照）。
   * @returns {Promise<{notes: number, links: number}>}
   */
  data.rename = async function (id, newTitle, updateLinks) {
    const note = state.notes.get(id);
    const oldTitle = note.title;
    const title = String(newTitle).trim();
    const v = NT.validateTitle(title, (k) => KB.isTitleTaken(k, id));
    if (!v.ok) throw new Error(KB.t('title.error.' + v.error, { chars: v.chars || '' }));
    if (title === oldTitle) return { notes: 0, links: 0 };
    const plan = data.planRename(id);
    const now = Date.now();
    let body = note.body;
    if (updateLinks && plan.self) body = LK.rewriteLinks(body, oldTitle, title).text;
    const fm = FM.read(body);
    if (fm.has && fm.title === oldTitle) body = FM.setField(body, 'title', title);
    const entries = [
      { note: Object.assign({}, note, { title, body, updated: now }), snapshot: await snapshotOps(note, 'rename', now) }
    ];
    let links = 0;
    if (updateLinks) {
      for (const s of plan.sources) {
        const src = state.notes.get(s.id);
        const r = LK.rewriteLinks(src.body, oldTitle, title);
        if (!r.count) continue;
        links += r.count;
        entries.push({
          note: Object.assign({}, src, { body: r.text, updated: now }),
          snapshot: await snapshotOps(src, 'link-update', now)
        });
      }
    }
    await persistNotes(entries);
    return { notes: entries.length - 1, links };
  };

  data.trash = async function (id) {
    const note = state.notes.get(id);
    if (!note || note.deleted) return;
    await persistNotes([{ note: Object.assign({}, note, { deleted: Date.now() }) }]);
  };

  /** 从回收站恢复；标题已被占用时自动改名，返回新标题。 */
  data.restore = async function (id) {
    const note = state.notes.get(id);
    if (!note || !note.deleted) return null;
    let title = note.title;
    if (KB.isTitleTaken(U.titleKey(title), id)) title = NT.uniqueTitle(title, (k) => KB.isTitleTaken(k, id));
    const next = Object.assign({}, note, { deleted: 0, title });
    const fops = next.folder ? folderOps([next.folder]) : [];
    await persistNotes([{ note: next }], fops);
    commitFolderOps(fops);
    return title !== note.title ? title : null;
  };

  /** 彻底删除（连同历史快照和索引记录）。 */
  data.purge = async function (ids) {
    const list = Array.isArray(ids) ? ids : [ids];
    const ops = [];
    for (const id of list) {
      const h = await ensureHist(id);
      ops.push({ store: 'notes', del: id }, { store: 'index', del: id });
      for (const s of h.list) ops.push({ store: 'history', del: s.id });
    }
    await write(ops);
    for (const id of list) {
      state.notes.delete(id);
      state.hist.delete(id);
      unindex(id);
    }
  };

  data.emptyTrash = async function () {
    await data.purge(KB.trashedNotes().map((n) => n.id));
  };

  /** 校验文件夹名（单段）。 */
  KB.validateFolderName = function (name, parent, except) {
    const t = KB.t;
    const v = String(name || '').trim();
    if (!v) return t('folder.error.empty');
    if (/[\\/:*?"<>|[\]#^]/.test(v)) return t('folder.error.chars');
    if (v.length > 80) return t('folder.error.long');
    const path = U.normalizeFolder((parent ? parent + '/' : '') + v);
    if (path !== except && KB.folderPaths().some((p) => p.toLowerCase() === path.toLowerCase()))
      return t('folder.error.exists');
    return null;
  };

  data.createFolder = async function (path) {
    const ops = folderOps([path]);
    await write(ops);
    commitFolderOps(ops);
  };

  /** 文件夹改名或移动：from → to（子文件夹和笔记一起改）。 */
  data.moveFolder = async function (from, to) {
    const f = U.normalizeFolder(from);
    const tPath = U.normalizeFolder(to);
    if (!f || f === tPath) return;
    const ops = [];
    for (const p of [...state.folders.keys()]) {
      if (!NT.isUnder(p, f)) continue;
      ops.push({ store: 'folders', del: p });
      ops.push({ store: 'folders', put: { path: NT.movePath(p, f, tPath), created: state.folders.get(p).created } });
    }
    ops.push(...folderOps([tPath]).filter((o) => !ops.some((x) => x.put && x.put.path === o.put.path)));
    const entries = [];
    for (const n of state.notes.values()) {
      if (n.folder && NT.isUnder(n.folder, f))
        entries.push({ note: Object.assign({}, n, { folder: NT.movePath(n.folder, f, tPath) }) });
    }
    await persistNotes(entries, ops);
    commitFolderOps(ops);
    if (state.filter.kind === 'folder' && NT.isUnder(state.filter.value, f))
      state.filter.value = NT.movePath(state.filter.value, f, tPath);
  };

  /** 删除文件夹：里面的笔记移到回收站，文件夹记录删除。 */
  data.deleteFolder = async function (path) {
    const f = U.normalizeFolder(path);
    const now = Date.now();
    const ops = [...state.folders.keys()].filter((p) => NT.isUnder(p, f)).map((p) => ({ store: 'folders', del: p }));
    const entries = [];
    for (const n of state.notes.values()) {
      if (!n.deleted && n.folder && NT.isUnder(n.folder, f))
        entries.push({ note: Object.assign({}, n, { deleted: now }) });
    }
    await persistNotes(entries, ops);
    commitFolderOps(ops);
    return entries.length;
  };

  KB.notesUnder = (path) => KB.activeNotes().filter((n) => n.folder && NT.isUnder(n.folder, path));

  // ---------- 附件 ----------

  const EXT = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp',
    'image/avif': 'avif'
  };

  /**
   * 保存附件（粘贴、拖入、插入图片、导入）。
   * @param {Blob} blob
   * @param {string} [name]
   * @param {string} [id]
   */
  data.addAttachment = async function (blob, name, id) {
    const now = Date.now();
    const ext = EXT[blob.type] || 'bin';
    const rec = {
      id: id || U.uid('att'),
      name: name || blob.name || 'pasted-' + U.formatDate(now, 'YYYYMMDD-HHmmss') + '.' + ext,
      type: blob.type || window.KBIO.mimeOf(name || ''),
      size: blob.size,
      created: now,
      blob
    };
    await write([{ store: 'attachments', put: rec }]);
    state.attachments.set(rec.id, rec);
    return rec;
  };

  KB.attachmentUrl = function (id) {
    const a = state.attachments.get(id);
    if (!a || !a.blob) return null;
    let u = state.urls.get(id);
    if (!u) {
      u = URL.createObjectURL(a.blob);
      state.urls.set(id, u);
    }
    return u;
  };

  KB.attachmentByName = function (name) {
    const k = String(name || '').toLowerCase();
    for (const a of state.attachments.values()) {
      if (a.name.toLowerCase() === k) return { id: a.id, url: KB.attachmentUrl(a.id) };
    }
    return null;
  };

  /** 没有被任何笔记（含回收站）引用的附件。 */
  KB.unusedAttachments = function () {
    const used = new Set();
    const names = new Set();
    for (const n of state.notes.values()) {
      for (const id of window.KBIO.referencedAttachments(n.body)) used.add(id);
      const re = /!\[\[([^\]|#\n]+)/g;
      let m;
      while ((m = re.exec(n.body))) names.add(m[1].trim().toLowerCase());
    }
    return [...state.attachments.values()].filter((a) => !used.has(a.id) && !names.has(a.name.toLowerCase()));
  };

  data.deleteAttachments = async function (ids) {
    await write(ids.map((id) => ({ store: 'attachments', del: id })));
    for (const id of ids) {
      const u = state.urls.get(id);
      if (u) URL.revokeObjectURL(u);
      state.urls.delete(id);
      state.attachments.delete(id);
    }
  };

  // ---------- 历史 ----------

  data.history = async function (noteId) {
    const list = await state.store.getAllByIndex('history', 'noteId', noteId);
    return list.sort((a, b) => b.time - a.time);
  };

  data.snapshotNow = async function (noteId, reason) {
    const note = state.notes.get(noteId);
    const snap = await snapshotOps(note, reason || 'manual', Date.now());
    await write(snap.ops);
    snap.commit();
  };

  /** 恢复到某个快照（恢复前先把当前内容存一份）。 */
  data.restoreSnapshot = async function (noteId, snap) {
    const note = state.notes.get(noteId);
    const now = Date.now();
    const before = await snapshotOps(note, 'restore', now);
    await persistNotes([{ note: Object.assign({}, note, { body: snap.body, updated: now }), snapshot: before }]);
  };

  // ---------- 提及转链接 ----------

  data.linkMention = async function (sourceId, start, end, title) {
    const src = state.notes.get(sourceId);
    // 位置可能已变化：重新查找，确认这一处还在
    const m = LK.findMentions(src.body, title).find((x) => x.start === start && x.end === end);
    if (!m) return false;
    const now = Date.now();
    await persistNotes([{ note: Object.assign({}, src, { body: LK.linkMention(src.body, m, title), updated: now }) }]);
    return true;
  };

  data.linkAllMentions = async function (title, exceptId) {
    const now = Date.now();
    const entries = [];
    let count = 0;
    for (const n of KB.activeNotes()) {
      if (n.id === exceptId) continue;
      const r = LK.linkAllMentions(n.body, title);
      if (!r.count) continue;
      count += r.count;
      entries.push({
        note: Object.assign({}, n, { body: r.text, updated: now }),
        snapshot: await snapshotOps(n, 'mention', now)
      });
    }
    if (entries.length) await persistNotes(entries);
    return { notes: entries.length, count };
  };

  // ---------- 设置 ----------

  data.saveSettings = async function (patch) {
    const next = M.normalizeSettings(Object.assign({}, state.settings, patch));
    await write([{ store: 'meta', put: { key: 'settings', value: next } }]);
    state.settings = next;
  };

  // ---------- 示例知识库 ----------

  data.loadDemo = async function () {
    const lang = state.prefs.lang;
    const kb = DEMO.build(lang, Date.now());
    const ops = [];
    for (const a of kb.attachments) {
      const blob = new Blob([a.text], { type: a.type });
      ops.push({
        store: 'attachments',
        put: { id: a.id, name: a.name, type: a.type, size: blob.size, created: Date.now(), blob }
      });
    }
    const entries = [];
    const taken = (k) => KB.isTitleTaken(k) || entries.some((e) => U.titleKey(e.note.title) === k);
    for (const raw of kb.notes) {
      const title = NT.uniqueTitle(raw.title, taken);
      entries.push({ note: M.normalizeNote(Object.assign({}, raw, { id: U.uid('n'), title })) });
    }
    const fops = folderOps(kb.folders);
    await persistNotes(entries, ops.concat(fops));
    commitFolderOps(fops);
    for (const o of ops) state.attachments.set(o.put.id, o.put);
    state.prefs.demoBannerHidden = false;
    KB.savePrefs();
    return entries.map((e) => e.note);
  };

  /** 清除示例笔记（彻底删除，不进回收站）和没人再用的示例附件。 */
  data.clearDemo = async function () {
    const ids = [...state.notes.values()].filter((n) => n.demo).map((n) => n.id);
    await data.purge(ids);
    const demoAtt = state.attachments.get(DEMO.ROUTE_ID);
    if (demoAtt && KB.unusedAttachments().some((a) => a.id === DEMO.ROUTE_ID))
      await data.deleteAttachments([DEMO.ROUTE_ID]);
    const emptyFolders = [...state.folders.keys()].filter(
      (p) => !KB.notesUnder(p).length && !KB.trashedNotes().some((n) => NT.isUnder(n.folder, p))
    );
    if (emptyFolders.length) {
      const fo = emptyFolders.map((p) => ({ store: 'folders', del: p }));
      await write(fo);
      commitFolderOps(fo);
    }
    return ids.length;
  };

  /** 清空全部数据。 */
  data.clearAll = async function () {
    await write(M.STORES.map((s) => ({ store: s, clear: true })));
    for (const u of state.urls.values()) URL.revokeObjectURL(u);
    state.notes.clear();
    state.folders.clear();
    state.attachments.clear();
    state.urls.clear();
    state.derived.clear();
    state.masks.clear();
    state.hist.clear();
    state.links = new window.KBLinkIndex.LinkIndex();
    state.search = new S.SearchIndex();
    state.settings = M.normalizeSettings(null);
    state.currentId = null;
  };

  // ---------- 导入 ----------

  /**
   * 执行 Markdown 导入计划。
   * @param {object} plan KBIO.planImport 的结果
   * @param {File[]} images 与 plan.attachments[i].index 对应的图片文件
   */
  data.applyImport = async function (plan, images) {
    const now = Date.now();
    const ops = [];
    for (const a of plan.attachments) {
      const f = images[a.index];
      if (!f) continue;
      ops.push({
        store: 'attachments',
        put: { id: a.id, name: a.name, type: f.type || a.type, size: f.size, created: now, blob: f }
      });
    }
    const entries = [];
    for (const p of plan.notes) {
      if (p.action === 'skip') continue;
      if (p.action === 'overwrite') {
        const ex = state.notes.get(p.id);
        if (!ex) continue;
        entries.push({
          note: Object.assign({}, ex, { body: p.body, folder: p.folder, updated: now }),
          snapshot: await snapshotOps(ex, 'import', now)
        });
      } else {
        entries.push({
          note: M.normalizeNote(
            { id: p.id, title: p.title, folder: p.folder, body: p.body, created: p.created, updated: p.updated },
            now
          )
        });
      }
    }
    const fops = folderOps(plan.folders);
    await persistNotes(entries, ops.concat(fops));
    commitFolderOps(fops);
    for (const o of ops) state.attachments.set(o.put.id, o.put);
    return entries.length;
  };

  /**
   * 导入 JSON 备份。
   * @param {object} b validateBackup 的 data
   * @param {'merge'|'replace'} mode
   * @param {'skip'|'overwrite'|'rename'} policy 合并时与现有笔记同名的处理
   */
  data.applyBackup = async function (b, mode, policy) {
    const now = Date.now();
    const toAtt = (a) => {
      const bytes = U.base64ToBytes(a.data);
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        size: bytes.length,
        created: a.created,
        blob: new Blob([bytes], { type: a.type })
      };
    };
    if (mode === 'replace') {
      const ops = M.STORES.map((s) => ({ store: s, clear: true }));
      for (const n of b.notes) ops.push({ store: 'notes', put: n });
      for (const f of b.folders) ops.push({ store: 'folders', put: f });
      for (const a of b.attachments) ops.push({ store: 'attachments', put: toAtt(a) });
      for (const h of b.history) ops.push({ store: 'history', put: h });
      ops.push({ store: 'meta', put: { key: 'settings', value: b.settings } });
      await write(ops);
      await KB.reloadData();
      return { notes: b.notes.length, skipped: 0 };
    }
    // 合并：同一 ID 保留较新的；不同 ID 但同名的按策略处理
    const ops = [];
    const entries = [];
    let skipped = 0;
    const plannedTitles = new Set();
    const taken = (k) => KB.isTitleTaken(k) || plannedTitles.has(k);
    for (const n of b.notes) {
      const ex = state.notes.get(n.id);
      if (ex) {
        if (n.updated > ex.updated) entries.push({ note: n, snapshot: await snapshotOps(ex, 'import', now) });
        else skipped++;
        continue;
      }
      const key = U.titleKey(n.title);
      if (!n.deleted && taken(key)) {
        if (policy === 'skip') {
          skipped++;
          continue;
        }
        if (policy === 'overwrite') {
          const target = KB.noteByTitle(n.title);
          if (target) {
            entries.push({
              note: Object.assign({}, target, { body: n.body, updated: now }),
              snapshot: await snapshotOps(target, 'import', now)
            });
            continue;
          }
        }
        n.title = NT.uniqueTitle(n.title, taken);
      }
      plannedTitles.add(U.titleKey(n.title));
      entries.push({ note: n });
    }
    for (const a of b.attachments) if (!state.attachments.has(a.id)) ops.push({ store: 'attachments', put: toAtt(a) });
    for (const h of b.history) if (b.notes.some((n) => n.id === h.noteId)) ops.push({ store: 'history', put: h });
    const fops = folderOps(b.folders.map((f) => f.path));
    await persistNotes(entries, ops.concat(fops));
    commitFolderOps(fops);
    for (const o of ops) if (o.store === 'attachments') state.attachments.set(o.put.id, o.put);
    state.hist.clear();
    return { notes: entries.length, skipped };
  };

  // ---------- 导出用的数据 ----------

  KB.attachmentBytes = async function (a) {
    return new Uint8Array(await a.blob.arrayBuffer());
  };

  /** 生成完整 JSON 备份对象。 */
  KB.buildBackup = async function (withHistory) {
    const atts = [];
    for (const a of state.attachments.values()) {
      if (!a.blob) continue;
      atts.push({
        id: a.id,
        name: a.name,
        type: a.type,
        size: a.size,
        created: a.created,
        data: U.bytesToBase64(await KB.attachmentBytes(a))
      });
    }
    const history = withHistory ? await state.store.getAll('history') : [];
    return M.buildBackup({
      notes: [...state.notes.values()],
      folders: [...state.folders.values()],
      attachments: atts,
      history,
      settings: state.settings
    });
  };

  // ---------- 加载 ----------

  async function loadAll() {
    const st = state.store;
    const [notes, folders, atts, recs, metas] = await Promise.all([
      st.getAll('notes'),
      st.getAll('folders'),
      st.getAll('attachments'),
      st.getAll('index'),
      st.getAll('meta')
    ]);
    const settingsRec = metas.find((m) => m && m.key === 'settings');
    state.settings = M.normalizeSettings(settingsRec && settingsRec.value);
    state.notes.clear();
    state.unreadable = 0;
    for (const raw of notes) {
      const n = M.normalizeNote(raw);
      if (n && typeof raw.id === 'string') state.notes.set(n.id, n);
      else state.unreadable++;
    }
    state.folders.clear();
    for (const f of folders) if (f && typeof f.path === 'string') state.folders.set(f.path, f);
    state.attachments.clear();
    for (const a of atts) if (a && a.id) state.attachments.set(a.id, a);
    const byId = new Map(recs.filter((r) => r && r.id).map((r) => [r.id, r]));
    const stale = [];
    state.links = new window.KBLinkIndex.LinkIndex();
    state.search = new S.SearchIndex();
    state.derived.clear();
    state.masks.clear();
    for (const n of state.notes.values()) {
      if (n.deleted) continue;
      let rec = byId.get(n.id);
      if (!rec || rec.v !== INDEX_V || rec.rev !== revOf(n) || !rec.derived || !rec.search) {
        rec = prepareIndex(n);
        stale.push({ store: 'index', put: rec });
      }
      applyIndex(n, rec);
    }
    const orphan = [...byId.keys()].filter((id) => !state.notes.has(id)).map((id) => ({ store: 'index', del: id }));
    if (stale.length || orphan.length) {
      state.store.write(stale.concat(orphan)).catch(() => {
        // 索引写不进去不影响使用，下次启动会重算
      });
    }
  }

  KB.reloadData = async function () {
    for (const u of state.urls.values()) URL.revokeObjectURL(u);
    state.urls.clear();
    state.hist.clear();
    await loadAll();
  };

  // ---------- 全局快捷键 ----------

  function onGlobalKey(e) {
    const mod = window.KBEditor.isMac ? e.metaKey : e.ctrlKey;
    if (document.querySelector('dialog[open]')) return;
    const v = KB.views;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      KB.dialogs.openSwitcher();
    } else if (mod && e.shiftKey && !e.altKey && e.code === 'KeyF') {
      e.preventDefault();
      v.focusSearch();
    } else if (e.altKey && !mod && !e.shiftKey && e.code === 'KeyN') {
      e.preventDefault();
      v.newNote();
    } else if (e.altKey && !mod && !e.shiftKey && e.code === 'KeyD') {
      e.preventDefault();
      v.openDaily();
    } else if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'e') {
      if (state.view === 'note') {
        e.preventDefault();
        v.cycleMode();
      }
    } else if (mod && !e.shiftKey && e.key === '.') {
      e.preventDefault();
      v.toggleFocus();
    } else if (mod && e.key === '/') {
      e.preventDefault();
      KB.dialogs.openShortcuts();
    } else if (mod && !e.shiftKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      v.saveNow();
    } else if (e.key === 'Escape' && !e.defaultPrevented) {
      v.onEscape(e);
    }
  }

  // ---------- 启动 ----------

  async function init() {
    loadPrefs();
    KB.setLang(state.prefs.lang);
    KB.applyTheme();
    KB.applyFontSize();
    D.onError((e) => {
      console.error(e);
      D.toast(KB.t('error.generic', { msg: (e && e.message) || String(e) }), { type: 'error' });
    });
    window.addEventListener('unhandledrejection', (ev) => {
      ev.preventDefault();
      console.error(ev.reason);
      D.toast(KB.t('error.generic', { msg: (ev.reason && ev.reason.message) || String(ev.reason) }), { type: 'error' });
    });
    KB.views.setup();
    KB.dialogs.setup();
    document.addEventListener('keydown', onGlobalKey);
    try {
      state.store = await window.KBStore.open({
        onBlocked: () => D.toast(KB.t('storage.blocked'), { type: 'warning', timeout: 0 }),
        onVersionChange: () => D.toast(KB.t('storage.versionChange'), { type: 'warning', timeout: 0 })
      });
      state.mode = state.store.mode;
      await loadAll();
    } catch (e) {
      console.error(e);
      KB.views.showError(e);
      return;
    }
    if (state.prefsCorrupt) D.toast(KB.t('prefs.corrupt'), { type: 'warning' });
    if (state.unreadable) D.toast(KB.t('storage.unreadable', { n: state.unreadable }), { type: 'warning', timeout: 0 });
    KB.views.start();
  }

  KB.init = init;
  document.addEventListener('DOMContentLoaded', () => {
    init().catch((e) => {
      console.error(e);
      if (KB.views && KB.views.showError) KB.views.showError(e);
    });
  });
})();
