/* 品牌设计生成器 · 本地存储逻辑（纯逻辑，依赖注入）
 * kv：localStorage 同签名对象（getItem / setItem / removeItem / key / length）；
 * blobs：可选的异步大数据存储（浏览器里是 IndexedDB），{get(store,key), put(store,key,value), del(store,key), clear(store)}。
 * 规则：
 *  - 项目正文优先存 localStorage；超过 LS_LIMIT 或 localStorage 写满时改存 IndexedDB，索引里记录位置；
 *  - 缩略图（PNG data URL）属于图片数据，有 IndexedDB 就放 IndexedDB，否则只在很小时放 localStorage；
 *  - 读到损坏的数据不覆盖：原始文本先复制到 backup 键，再按现有项目键重建索引，并把情况报告给界面；
 *  - localStorage 不可用时退回内存模式（persistent = false），界面据此提示「关闭页面会丢失」。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./project.js'), require('./doc.js'));
  else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.StoreCore = factory(BS.Project, BS.Doc);
  }
})(typeof self !== 'undefined' ? self : this, function (Project, Doc) {
  'use strict';

  const PREFIX = 'brand-studio:';
  const KEYS = {
    meta: PREFIX + 'meta',
    index: PREFIX + 'index',
    project: (id) => PREFIX + 'project:' + id,
    thumb: (id) => PREFIX + 'thumb:' + id,
    backup: (what, t) => PREFIX + 'backup:' + what + ':' + t
  };
  const STORE_VERSION = 1;
  const LS_LIMIT = 400 * 1024; // 单个项目正文超过约 400K 字符就放 IndexedDB
  const THUMB_LS_LIMIT = 60 * 1024;

  const DEFAULT_SETTINGS = {
    theme: 'system',
    lang: 'zh',
    gridSize: 16,
    showGrid: false,
    snapGrid: false,
    snapObjects: true,
    showSafeArea: true,
    safeMargin: 0.1
  };

  /** 内存版 kv：localStorage 不可用时的降级 */
  function memoryKv() {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k),
      key: (i) => Array.from(m.keys())[i] || null,
      get length() {
        return m.size;
      }
    };
  }

  function isQuotaError(e) {
    return (
      !!e &&
      (e.name === 'QuotaExceededError' ||
        e.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        e.code === 22 ||
        e.code === 1014 ||
        e.code === 'quota')
    );
  }

  function fail(code, cause) {
    const e = new Error(code);
    e.code = code;
    if (cause) e.cause = cause;
    return e;
  }

  /** 设置项规范化（未知键丢弃、类型不对用默认值） */
  function normalizeSettings(raw) {
    const s = Object.assign({}, DEFAULT_SETTINGS);
    if (!raw || typeof raw !== 'object') return s;
    if (['system', 'light', 'dark'].includes(raw.theme)) s.theme = raw.theme;
    if (['zh', 'en'].includes(raw.lang)) s.lang = raw.lang;
    if ([4, 8, 10, 16, 20, 32, 50].includes(raw.gridSize)) s.gridSize = raw.gridSize;
    for (const k of ['showGrid', 'snapGrid', 'snapObjects', 'showSafeArea'])
      if (typeof raw[k] === 'boolean') s[k] = raw[k];
    if (typeof raw.safeMargin === 'number' && raw.safeMargin >= 0 && raw.safeMargin <= 0.3)
      s.safeMargin = raw.safeMargin;
    return s;
  }

  /** 元数据迁移：v0（只有 settings 平铺在根上）→ v1 */
  function migrateMeta(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (raw.v === undefined) {
      return { v: 1, settings: normalizeSettings(raw), tourDone: raw.tourDone === true, lastProjectId: null };
    }
    if (raw.v === 1) {
      return {
        v: 1,
        settings: normalizeSettings(raw.settings),
        tourDone: raw.tourDone === true,
        lastProjectId: typeof raw.lastProjectId === 'string' ? raw.lastProjectId : null
      };
    }
    return null;
  }

  /** 索引迁移：v0（纯数组）→ v1 */
  function migrateIndex(raw) {
    const items = Array.isArray(raw) ? raw : raw && raw.v === 1 && Array.isArray(raw.items) ? raw.items : null;
    if (!items) return null;
    return items
      .filter((x) => x && typeof x.id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x.id))
      .map((x) => ({
        id: x.id,
        name: typeof x.name === 'string' ? x.name.slice(0, Project.MAX_NAME) : x.id,
        createdAt: typeof x.createdAt === 'string' ? x.createdAt : new Date(0).toISOString(),
        updatedAt: typeof x.updatedAt === 'string' ? x.updatedAt : new Date(0).toISOString(),
        where: x.where === 'idb' ? 'idb' : 'ls',
        bytes: Number(x.bytes) || 0,
        count: Number(x.count) || 0,
        size: typeof x.size === 'string' ? x.size : ''
      }));
  }

  /**
   * @param {{kv?:object, blobs?:object, now?:Function}} deps
   */
  function createStore(deps) {
    const now = (deps && deps.now) || (() => Date.now());
    let kv = deps && deps.kv;
    const blobs = (deps && deps.blobs) || null;
    let persistent = true;
    let index = [];
    let meta = { v: 1, settings: Object.assign({}, DEFAULT_SETTINGS), tourDone: false, lastProjectId: null };
    const problems = [];

    function readJson(key) {
      const raw = kv.getItem(key);
      if (raw === null || raw === undefined) return { exists: false };
      try {
        return { exists: true, value: JSON.parse(raw), raw };
      } catch (e) {
        return { exists: true, corrupt: true, raw };
      }
    }

    function backupRaw(what, raw) {
      const key = KEYS.backup(what, now());
      try {
        kv.setItem(key, raw);
        return key;
      } catch (e) {
        return null;
      }
    }

    function writeIndex() {
      kv.setItem(KEYS.index, JSON.stringify({ v: STORE_VERSION, items: index }));
    }

    function writeMeta() {
      kv.setItem(KEYS.meta, JSON.stringify(meta));
    }

    /** 扫描 localStorage 里的项目键重建索引（索引损坏时用） */
    function rebuildIndex() {
      const items = [];
      for (let i = 0; i < kv.length; i++) {
        const k = kv.key(i);
        if (!k || !k.startsWith(PREFIX + 'project:')) continue;
        const id = k.slice((PREFIX + 'project:').length);
        const raw = kv.getItem(k);
        try {
          const p = JSON.parse(raw);
          items.push({
            id,
            name: typeof p.name === 'string' ? p.name : id,
            createdAt: p.createdAt || new Date(0).toISOString(),
            updatedAt: p.updatedAt || new Date(0).toISOString(),
            where: 'ls',
            bytes: raw.length,
            count: p.doc && Array.isArray(p.doc.elements) ? p.doc.elements.length : 0,
            size: p.doc ? p.doc.width + '×' + p.doc.height : ''
          });
        } catch (e) {
          items.push({
            id,
            name: id,
            createdAt: new Date(0).toISOString(),
            updatedAt: new Date(0).toISOString(),
            where: 'ls',
            bytes: raw ? raw.length : 0,
            count: 0,
            size: ''
          });
        }
      }
      return items;
    }

    /**
     * 初始化：检查存储是否可用，读取元数据与索引，处理损坏和旧版本。
     * @returns {Promise<{persistent:boolean, problems:object[]}>}
     */
    async function init() {
      try {
        if (!kv) throw new Error('no kv');
        const probe = PREFIX + 'probe';
        kv.setItem(probe, '1');
        kv.removeItem(probe);
      } catch (e) {
        kv = memoryKv();
        persistent = false;
        problems.push({ code: 'memoryMode' });
      }
      const m = readJson(KEYS.meta);
      if (m.exists) {
        const mm = m.corrupt ? null : migrateMeta(m.value);
        if (mm) {
          meta = mm;
          if (m.value.v === undefined) {
            try {
              writeMeta();
            } catch (e) {
              /* 写不进去也不影响使用 */
            }
          }
        } else {
          problems.push({ code: 'metaCorrupt', backupKey: backupRaw('meta', m.raw) });
        }
      }
      const ix = readJson(KEYS.index);
      if (ix.exists) {
        const items = ix.corrupt ? null : migrateIndex(ix.value);
        if (items) {
          index = items;
          if (Array.isArray(ix.value)) {
            try {
              writeIndex();
            } catch (e) {
              /* 下次保存时再写 */
            }
          }
        } else {
          const backupKey = backupRaw('index', ix.raw);
          index = rebuildIndex();
          problems.push({ code: 'indexRebuilt', backupKey, count: index.length });
          if (backupKey) {
            try {
              writeIndex();
            } catch (e) {
              /* 保留原样 */
            }
          }
        }
      } else {
        // 没有索引但有项目键（例如手动清过索引）：也重建
        const items = rebuildIndex();
        if (items.length) {
          index = items;
          try {
            writeIndex();
          } catch (e) {
            /* 忽略 */
          }
        }
      }
      return { persistent, problems: problems.slice() };
    }

    function list() {
      return index.slice().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    }

    function entry(id) {
      return index.find((x) => x.id === id) || null;
    }

    /**
     * 读取项目。损坏时不删除，返回错误和原始文本，交给界面让用户选择导出或删除。
     * @returns {Promise<{ok:true, project:object, warnings:object[]} | {ok:false, code:string, raw?:string}>}
     */
    async function load(id, lang) {
      const e = entry(id);
      let raw = null;
      if (e && e.where === 'idb' && blobs) raw = await blobs.get('projects', id);
      if (raw === null || raw === undefined) raw = kv.getItem(KEYS.project(id));
      if ((raw === null || raw === undefined) && blobs) raw = await blobs.get('projects', id);
      if (raw === null || raw === undefined) return { ok: false, code: 'missing' };
      let data;
      try {
        data = JSON.parse(raw);
      } catch (err) {
        return { ok: false, code: 'corrupt', raw };
      }
      try {
        const r = Project.normalizeProject(data, { lang });
        r.project.id = id;
        return { ok: true, project: r.project, warnings: r.warnings };
      } catch (err) {
        return { ok: false, code: err.code || 'corrupt', raw };
      }
    }

    /**
     * 保存项目。
     * @returns {Promise<{where:'ls'|'idb', bytes:number}>}
     * @throws {Error} code = 'quota'（两处都写不下）| 'write'
     */
    async function save(project) {
      const text = JSON.stringify(project);
      let where = text.length > LS_LIMIT && blobs ? 'idb' : 'ls';
      if (where === 'ls') {
        try {
          kv.setItem(KEYS.project(project.id), text);
        } catch (e) {
          if (isQuotaError(e) && blobs) where = 'idb';
          else throw fail(isQuotaError(e) ? 'quota' : 'write', e);
        }
      }
      if (where === 'idb') {
        try {
          await blobs.put('projects', project.id, text);
        } catch (e) {
          throw fail('quota', e);
        }
        try {
          kv.removeItem(KEYS.project(project.id));
        } catch (e) {
          /* 旧副本删不掉也没关系，读取时优先读 IndexedDB */
        }
      }
      const item = {
        id: project.id,
        name: project.name,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        where,
        bytes: text.length,
        count: Doc.count(project.doc),
        size: project.doc.width + '×' + project.doc.height
      };
      const i = index.findIndex((x) => x.id === project.id);
      if (i >= 0) index[i] = item;
      else index.push(item);
      try {
        writeIndex();
      } catch (e) {
        throw fail(isQuotaError(e) ? 'quota' : 'write', e);
      }
      return { where, bytes: text.length };
    }

    async function remove(id) {
      try {
        kv.removeItem(KEYS.project(id));
        kv.removeItem(KEYS.thumb(id));
      } catch (e) {
        /* 忽略 */
      }
      if (blobs) {
        try {
          await blobs.del('projects', id);
          await blobs.del('thumbs', id);
        } catch (e) {
          /* 忽略 */
        }
      }
      index = index.filter((x) => x.id !== id);
      writeIndex();
      if (meta.lastProjectId === id) {
        meta.lastProjectId = null;
        writeMeta();
      }
    }

    async function saveThumb(id, dataUrl) {
      if (blobs) {
        try {
          await blobs.put('thumbs', id, dataUrl);
          return 'idb';
        } catch (e) {
          /* 退回 localStorage */
        }
      }
      if (dataUrl.length <= THUMB_LS_LIMIT) {
        try {
          kv.setItem(KEYS.thumb(id), dataUrl);
          return 'ls';
        } catch (e) {
          return null;
        }
      }
      return null;
    }

    async function loadThumb(id) {
      if (blobs) {
        try {
          const v = await blobs.get('thumbs', id);
          if (v) return v;
        } catch (e) {
          /* 再试 localStorage */
        }
      }
      return kv.getItem(KEYS.thumb(id));
    }

    function getMeta() {
      return JSON.parse(JSON.stringify(meta));
    }

    /** 合并更新元数据（设置、引导是否完成、上次打开的项目） */
    function setMeta(patch) {
      if (patch.settings) meta.settings = normalizeSettings(Object.assign({}, meta.settings, patch.settings));
      if (patch.tourDone !== undefined) meta.tourDone = patch.tourDone === true;
      if (patch.lastProjectId !== undefined) meta.lastProjectId = patch.lastProjectId;
      try {
        writeMeta();
        return true;
      } catch (e) {
        return false;
      }
    }

    /** 所有本模块的原始数据（损坏时让用户下载留底） */
    function rawDump() {
      const out = {};
      for (let i = 0; i < kv.length; i++) {
        const k = kv.key(i);
        if (k && k.startsWith(PREFIX)) out[k] = kv.getItem(k);
      }
      return out;
    }

    /** 清空本模块的全部本地数据 */
    async function clearAll() {
      const keys = [];
      for (let i = 0; i < kv.length; i++) {
        const k = kv.key(i);
        if (k && k.startsWith(PREFIX)) keys.push(k);
      }
      keys.forEach((k) => kv.removeItem(k));
      if (blobs) {
        try {
          await blobs.clear('projects');
          await blobs.clear('thumbs');
        } catch (e) {
          /* 忽略 */
        }
      }
      index = [];
      meta = { v: 1, settings: Object.assign({}, DEFAULT_SETTINGS), tourDone: false, lastProjectId: null };
    }

    return {
      init,
      list,
      entry,
      load,
      save,
      remove,
      saveThumb,
      loadThumb,
      getMeta,
      setMeta,
      rawDump,
      clearAll,
      get persistent() {
        return persistent;
      }
    };
  }

  return {
    PREFIX,
    KEYS,
    STORE_VERSION,
    LS_LIMIT,
    DEFAULT_SETTINGS,
    memoryKv,
    isQuotaError,
    normalizeSettings,
    migrateMeta,
    migrateIndex,
    createStore
  };
});
