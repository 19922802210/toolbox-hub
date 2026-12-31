/**
 * 存储结构的版本与迁移（纯逻辑，IndexedDB 对象由调用方传入，便于在 Node 里用假对象测试）。
 *
 * - IndexedDB：库名 knowledge-base（12-31 去掉旧前缀；模块尚未发布，没有旧数据要迁移），当前版本 DB_VERSION。onupgradeneeded 时按版本号逐级执行
 *   MIGRATIONS[v]；每一步都先判断仓库是否已存在，重复执行也安全。
 * - 记录级：normalizeNote 把任何来源（旧数据、备份、导入）的笔记补齐字段、修正类型，未知字段原样保留。
 * - 界面偏好（localStorage）：带 v 字段；读到损坏的 JSON 时不覆盖，交给调用方另存一份原值。
 * - JSON 备份：app + kind + version 三重校验；来自更新版本的备份拒绝导入。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBMigrate = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const DB_NAME = 'knowledge-base';
  const DB_VERSION = 1;
  const STORES = ['notes', 'folders', 'attachments', 'history', 'index', 'meta'];
  const PREFS_KEY = 'kb:prefs';
  const PREFS_VERSION = 1;
  const BACKUP_APP = 'knowledge-base';
  const BACKUP_KIND = 'backup';
  const BACKUP_VERSION = 1;

  function ensureStore(db, name, opts, indexes) {
    let store;
    if (!db.objectStoreNames.contains(name)) store = db.createObjectStore(name, opts);
    else return;
    for (const [idxName, keyPath, o] of indexes || []) store.createIndex(idxName, keyPath, o || {});
  }

  /** 每个版本要做的结构变更。新增版本时在这里追加，并写对应的单测。 */
  const MIGRATIONS = {
    1(db) {
      ensureStore(db, 'notes', { keyPath: 'id' }, [['updated', 'updated']]);
      ensureStore(db, 'folders', { keyPath: 'path' });
      ensureStore(db, 'attachments', { keyPath: 'id' });
      ensureStore(db, 'history', { keyPath: 'id' }, [['noteId', 'noteId']]);
      ensureStore(db, 'index', { keyPath: 'id' });
      ensureStore(db, 'meta', { keyPath: 'key' });
    }
  };

  /**
   * 在 onupgradeneeded 里调用：从 oldVersion 逐级升到 newVersion。
   * @param {IDBDatabase|object} db
   * @param {number} oldVersion
   * @param {number} newVersion
   * @param {IDBTransaction|object} [tx]
   * @returns {number[]} 实际执行的版本号
   */
  function runUpgrade(db, oldVersion, newVersion, tx) {
    if (newVersion < oldVersion) throw new Error('不能降级数据库：' + oldVersion + ' → ' + newVersion);
    const ran = [];
    for (let v = (oldVersion || 0) + 1; v <= newVersion; v++) {
      const step = MIGRATIONS[v];
      if (!step) throw new Error('缺少数据库迁移步骤：v' + v);
      step(db, tx);
      ran.push(v);
    }
    return ran;
  }

  function bool(v) {
    return v === true || v === 1 || v === 'true';
  }

  function num(v, fallback) {
    const n = typeof v === 'number' ? v : U.parseDate(v);
    return Number.isFinite(n) && n > 0 ? n : fallback;
  }

  /**
   * 规范化一条笔记记录。缺 id 时生成；title / body 不是字符串时转成字符串。
   * @param {object} raw
   * @param {number} [now]
   * @returns {object|null} raw 不是对象时返回 null
   */
  function normalizeNote(raw, now) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const t = now || Date.now();
    const created = num(raw.created, t);
    const note = Object.assign({}, raw, {
      id: typeof raw.id === 'string' && raw.id ? raw.id : U.uid('n'),
      title: String(raw.title == null ? '' : raw.title).trim() || 'Untitled',
      folder: U.normalizeFolder(raw.folder || ''),
      body: typeof raw.body === 'string' ? raw.body.replace(/\r\n?/g, '\n') : String(raw.body == null ? '' : raw.body),
      created,
      updated: num(raw.updated, created),
      pinned: bool(raw.pinned),
      starred: bool(raw.starred),
      deleted: num(raw.deleted, 0) || 0,
      demo: bool(raw.demo)
    });
    return note;
  }

  const DEFAULT_PREFS = {
    v: PREFS_VERSION,
    lang: 'zh-CN',
    theme: 'system',
    fontSize: 15,
    viewMode: 'split',
    sort: 'updated',
    rightTab: 'backlinks',
    rightOpen: null,
    listCollapsed: false,
    focus: false,
    lineWrap: true,
    localDepth: 1,
    lastNoteId: '',
    demoBannerHidden: false,
    graph: { colorBy: 'folder', showOrphans: true, showGhosts: false, repulsion: 260, linkDistance: 60, gravity: 0.045 }
  };

  /**
   * 校验并迁移界面偏好；非法字段回落到默认值。
   * @param {*} obj
   * @returns {object}
   */
  function migratePrefs(obj) {
    const p = obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
    const d = DEFAULT_PREFS;
    const pick = (k, ok) => (ok(p[k]) ? p[k] : d[k]);
    const g = p.graph && typeof p.graph === 'object' ? p.graph : {};
    const gNum = (k, min, max) => (typeof g[k] === 'number' && g[k] >= min && g[k] <= max ? g[k] : d.graph[k]);
    return {
      v: PREFS_VERSION,
      lang: pick('lang', (v) => v === 'zh-CN' || v === 'en'),
      theme: pick('theme', (v) => v === 'system' || v === 'light' || v === 'dark'),
      fontSize: pick('fontSize', (v) => Number.isInteger(v) && v >= 12 && v <= 24),
      viewMode: pick('viewMode', (v) => v === 'split' || v === 'edit' || v === 'preview'),
      sort: pick('sort', (v) => v === 'updated' || v === 'created' || v === 'title'),
      rightTab: pick('rightTab', (v) => ['backlinks', 'mentions', 'local', 'outline'].includes(v)),
      // null = 自动（放得下就显示）
      rightOpen: pick('rightOpen', (v) => typeof v === 'boolean' || v === null),
      listCollapsed: pick('listCollapsed', (v) => typeof v === 'boolean'),
      focus: pick('focus', (v) => typeof v === 'boolean'),
      lineWrap: pick('lineWrap', (v) => typeof v === 'boolean'),
      localDepth: pick('localDepth', (v) => v === 1 || v === 2 || v === 3),
      lastNoteId: pick('lastNoteId', (v) => typeof v === 'string'),
      demoBannerHidden: pick('demoBannerHidden', (v) => typeof v === 'boolean'),
      graph: {
        colorBy: ['folder', 'tag', 'none'].includes(g.colorBy) ? g.colorBy : d.graph.colorBy,
        showOrphans: typeof g.showOrphans === 'boolean' ? g.showOrphans : d.graph.showOrphans,
        showGhosts: typeof g.showGhosts === 'boolean' ? g.showGhosts : d.graph.showGhosts,
        repulsion: gNum('repulsion', 20, 2000),
        linkDistance: gNum('linkDistance', 10, 400),
        gravity: gNum('gravity', 0, 0.5)
      }
    };
  }

  /**
   * 解析 localStorage 里的偏好字符串。
   * @param {string|null} raw
   * @returns {{prefs: object, corrupt: boolean}} corrupt 为 true 时调用方应另存原值，不要直接覆盖
   */
  function loadPrefs(raw) {
    if (raw == null || raw === '') return { prefs: migratePrefs(null), corrupt: false };
    try {
      return { prefs: migratePrefs(JSON.parse(raw)), corrupt: false };
    } catch (e) {
      return { prefs: migratePrefs(null), corrupt: true };
    }
  }

  const DEFAULT_SETTINGS = {
    kbName: '',
    dailyFolder: '',
    dailyFormat: 'YYYY-MM-DD',
    dailyTemplate: '',
    exportFrontMatter: true
  };

  /** 知识库设置（存 IndexedDB、随备份走）。空字符串表示用界面语言的默认值。 */
  function normalizeSettings(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    return {
      kbName: typeof s.kbName === 'string' ? s.kbName.slice(0, 60) : '',
      dailyFolder: typeof s.dailyFolder === 'string' ? U.normalizeFolder(s.dailyFolder) : '',
      dailyFormat:
        typeof s.dailyFormat === 'string' && s.dailyFormat.trim() ? s.dailyFormat.slice(0, 40) : 'YYYY-MM-DD',
      dailyTemplate: typeof s.dailyTemplate === 'string' ? s.dailyTemplate.slice(0, 20000) : '',
      exportFrontMatter: typeof s.exportFrontMatter === 'boolean' ? s.exportFrontMatter : true
    };
  }

  const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

  /**
   * 校验 JSON 备份。校验不过时不应改动任何现有数据。
   * @param {*} obj JSON.parse 的结果
   * @returns {{ok: boolean, errors: string[], data?: {notes: object[], folders: object[], attachments: object[], history: object[], settings: object}}}
   *   errors 为错误代码：notObject、notBackup、tooNew、badVersion、notesNotArray、badNote:i、dupId:i、badFolder:i、badAttachment:i、badHistory:i
   */
  function validateBackup(obj) {
    const errors = [];
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['notObject'] };
    if (obj.app !== BACKUP_APP || obj.kind !== BACKUP_KIND) return { ok: false, errors: ['notBackup'] };
    if (!Number.isInteger(obj.version) || obj.version < 1) return { ok: false, errors: ['badVersion'] };
    if (obj.version > BACKUP_VERSION) return { ok: false, errors: ['tooNew'] };
    const data = migrateBackup(obj);
    if (!Array.isArray(data.notes)) return { ok: false, errors: ['notesNotArray'] };
    const ids = new Set();
    const notes = [];
    data.notes.forEach((raw, i) => {
      if (
        !raw ||
        typeof raw !== 'object' ||
        typeof raw.id !== 'string' ||
        !raw.id ||
        typeof raw.title !== 'string' ||
        typeof raw.body !== 'string'
      ) {
        errors.push('badNote:' + i);
        return;
      }
      if (ids.has(raw.id)) {
        errors.push('dupId:' + i);
        return;
      }
      ids.add(raw.id);
      notes.push(normalizeNote(raw));
    });
    const folders = [];
    (Array.isArray(data.folders) ? data.folders : []).forEach((f, i) => {
      if (!f || typeof f.path !== 'string') errors.push('badFolder:' + i);
      else if (U.normalizeFolder(f.path))
        folders.push({ path: U.normalizeFolder(f.path), created: num(f.created, Date.now()) });
    });
    const attachments = [];
    (Array.isArray(data.attachments) ? data.attachments : []).forEach((a, i) => {
      if (
        !a ||
        typeof a.id !== 'string' ||
        !a.id ||
        typeof a.data !== 'string' ||
        !B64_RE.test(a.data.replace(/\s/g, ''))
      ) {
        errors.push('badAttachment:' + i);
        return;
      }
      attachments.push({
        id: a.id,
        name: typeof a.name === 'string' && a.name ? a.name : a.id,
        type: typeof a.type === 'string' ? a.type : 'application/octet-stream',
        size: Number(a.size) || 0,
        created: num(a.created, Date.now()),
        data: a.data
      });
    });
    const history = [];
    (Array.isArray(data.history) ? data.history : []).forEach((h, i) => {
      if (!h || typeof h.id !== 'string' || typeof h.noteId !== 'string' || typeof h.body !== 'string') {
        errors.push('badHistory:' + i);
        return;
      }
      history.push({
        id: h.id,
        noteId: h.noteId,
        time: num(h.time, Date.now()),
        title: String(h.title || ''),
        body: h.body,
        reason: String(h.reason || 'edit'),
        size: h.body.length
      });
    });
    if (errors.length) return { ok: false, errors };
    return {
      ok: true,
      errors: [],
      data: { notes, folders, attachments, history, settings: normalizeSettings(data.settings) }
    };
  }

  /** 旧版本备份 → 当前版本（目前只有 v1，原样返回副本）。 */
  function migrateBackup(obj) {
    const out = Object.assign({}, obj);
    if (out.version === 1) return out;
    throw new Error('不支持的备份版本：' + out.version);
  }

  /**
   * 生成备份对象（附件的二进制由调用方先转成 base64 放在 data 字段）。
   */
  function buildBackup(p) {
    return {
      app: BACKUP_APP,
      kind: BACKUP_KIND,
      version: BACKUP_VERSION,
      exportedAt: new Date(p.now || Date.now()).toISOString(),
      notes: p.notes || [],
      folders: p.folders || [],
      attachments: p.attachments || [],
      history: p.history || [],
      settings: normalizeSettings(p.settings)
    };
  }

  return {
    DB_NAME,
    DB_VERSION,
    STORES,
    PREFS_KEY,
    PREFS_VERSION,
    BACKUP_APP,
    BACKUP_KIND,
    BACKUP_VERSION,
    MIGRATIONS,
    runUpgrade,
    normalizeNote,
    DEFAULT_PREFS,
    migratePrefs,
    loadPrefs,
    DEFAULT_SETTINGS,
    normalizeSettings,
    validateBackup,
    migrateBackup,
    buildBackup
  };
});
