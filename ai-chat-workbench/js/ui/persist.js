/**
 * 浏览器存储读写（结构定义、迁移、校验在 js/core/storage.js）。
 *
 * - 偏好、设置、Key：localStorage（Key 也可以按接口选择 sessionStorage）；
 * - 会话和对比记录：优先 IndexedDB（容量大），不可用时退到 localStorage，再不行只存内存并提示；
 * - 写入节流：同一条记录频繁变化（流式输出）时最多每 800ms 写一次，页面隐藏 / 关闭前立即写；
 * - 读到损坏的数据不覆盖：设置另存一份到 aiwb.settings.broken；损坏的记录跳过、原样保留。
 */
(function (root) {
  'use strict';
  const AIWB = (root.AIWB = root.AIWB || {});
  const S = root.AIWBCore.storage;

  const KEYS = {
    prefs: 'aiwb.prefs',
    settings: 'aiwb.settings',
    settingsBroken: 'aiwb.settings.broken',
    secrets: 'aiwb.secrets',
    recPrefix: 'aiwb.rec.'
  };
  const DB_NAME = 'ai-chat-workbench';
  const DB_STORE = 'records';
  const FLUSH_MS = 800;

  function probe(storage) {
    try {
      const s = root[storage];
      const k = '__aiwb_probe__';
      s.setItem(k, '1');
      s.removeItem(k);
      return s;
    } catch (e) {
      return null;
    }
  }

  const local = probe('localStorage');
  const session = probe('sessionStorage');
  const memKV = new Map(); // localStorage 不可用时的替身
  const listeners = [];

  function warn(code, detail) {
    listeners.forEach((fn) => fn(code, detail));
  }

  function isQuota(e) {
    return (
      !!e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014 || /quota/i.test(e.message || ''))
    );
  }

  function getItem(store, key) {
    if (store) {
      try {
        return store.getItem(key);
      } catch (e) {
        return null;
      }
    }
    return memKV.has(key) ? memKV.get(key) : null;
  }

  function setItem(store, key, value) {
    if (!store) {
      memKV.set(key, value);
      return true;
    }
    try {
      store.setItem(key, value);
      return true;
    } catch (e) {
      warn(isQuota(e) ? 'quota' : 'writeFailed', e && e.message);
      return false;
    }
  }

  function removeItem(store, key) {
    if (!store) memKV.delete(key);
    else
      try {
        store.removeItem(key);
      } catch (e) {
        // 删除失败不影响使用
      }
  }

  /* ---------- 偏好 ---------- */

  function loadPrefs() {
    const raw = getItem(local, KEYS.prefs);
    if (!raw) return S.defaultPrefs();
    try {
      return S.migratePrefs(JSON.parse(raw));
    } catch (e) {
      return S.defaultPrefs();
    }
  }

  function savePrefs(prefs) {
    setItem(local, KEYS.prefs, JSON.stringify(S.normalizePrefs(prefs)));
  }

  /* ---------- 设置与密钥 ---------- */

  /** 把读不懂的原始设置另存一份，不覆盖已有的备份 */
  function keepBroken(raw) {
    let key = KEYS.settingsBroken;
    if (getItem(local, key) !== null) key = KEYS.settingsBroken + '.' + Date.now();
    setItem(local, key, raw);
    return key;
  }

  /**
   * 读取设置。
   * @returns {{settings: object, warning: null|'broken'|'future', fresh: boolean, migrated: boolean}}
   */
  function loadSettings() {
    const raw = getItem(local, KEYS.settings);
    if (!raw) return { settings: S.defaultSettings(), warning: null, fresh: true, migrated: false };
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      keepBroken(raw);
      return { settings: S.defaultSettings(), warning: 'broken', fresh: false, migrated: false };
    }
    try {
      const r = S.migrateSettings(parsed);
      return { settings: r.value, warning: null, fresh: false, migrated: r.migrated };
    } catch (e) {
      keepBroken(raw);
      return {
        settings: S.defaultSettings(),
        warning: e && e.code === 'future' ? 'future' : 'broken',
        fresh: false,
        migrated: false
      };
    }
  }

  function loadSecrets() {
    const parse = (raw) => {
      if (!raw) return {};
      try {
        return S.normalizeSecrets(JSON.parse(raw));
      } catch (e) {
        return {};
      }
    };
    return Object.assign({}, parse(getItem(local, KEYS.secrets)), parse(getItem(session, KEYS.secrets)));
  }

  /**
   * 保存设置：拆出 Key 与敏感请求头，按每个接口的保存方式分别写入 localStorage / sessionStorage。
   * @param {object} settings 运行时设置（接口上带 key）
   */
  function saveSettings(settings) {
    const split = S.splitSecrets(settings);
    const ok = setItem(local, KEYS.settings, JSON.stringify(split.settings));
    const parts = S.partitionSecrets(split.secrets, split.settings.providers);
    const write = (store, data) => {
      if (Object.keys(data).length) setItem(store, KEYS.secrets, JSON.stringify(data));
      else removeItem(store, KEYS.secrets);
    };
    write(local, parts.local);
    // sessionStorage 不可用时 Key 只留在内存里（刷新后需要重新填写）
    if (session) write(session, parts.session);
    return ok;
  }

  function clearSecrets() {
    removeItem(local, KEYS.secrets);
    if (session) removeItem(session, KEYS.secrets);
  }

  /* ---------- 记录存储后端 ---------- */

  function promisify(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function openIdb() {
    return new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error('no indexedDB'));
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error('indexedDB open timeout'));
        }
      }, 4000);
      let req;
      try {
        req = root.indexedDB.open(DB_NAME, 1);
      } catch (e) {
        clearTimeout(timer);
        return reject(e);
      }
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(DB_STORE)) req.result.createObjectStore(DB_STORE);
      };
      req.onsuccess = () => {
        clearTimeout(timer);
        if (done) return;
        done = true;
        resolve(req.result);
      };
      req.onerror = () => {
        clearTimeout(timer);
        if (done) return;
        done = true;
        reject(req.error);
      };
      req.onblocked = () => {
        // 另一个标签页占着旧版本数据库；等待超时后降级
      };
    });
  }

  function idbBackend(db) {
    const tx = (mode) => db.transaction(DB_STORE, mode).objectStore(DB_STORE);
    const done = (t) =>
      new Promise((resolve, reject) => {
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    return {
      mode: 'idb',
      getAll() {
        return new Promise((resolve, reject) => {
          const out = [];
          const req = tx('readonly').openCursor();
          req.onsuccess = () => {
            const cur = req.result;
            if (!cur) return resolve(out);
            out.push({ key: String(cur.key), value: cur.value });
            cur.continue();
          };
          req.onerror = () => reject(req.error);
        });
      },
      putMany(entries) {
        const t = db.transaction(DB_STORE, 'readwrite');
        const store = t.objectStore(DB_STORE);
        entries.forEach(([key, value]) => {
          if (value === null) store.delete(key);
          else store.put(value, key);
        });
        return done(t);
      },
      clear() {
        return promisify(tx('readwrite').clear());
      }
    };
  }

  function localBackend() {
    return {
      mode: 'local',
      getAll() {
        const out = [];
        for (let i = 0; i < local.length; i++) {
          const k = local.key(i);
          if (k && k.indexOf(KEYS.recPrefix) === 0) {
            const raw = local.getItem(k);
            let value;
            try {
              value = JSON.parse(raw);
            } catch (e) {
              value = undefined; // 损坏：交给上层计数，不删除
            }
            out.push({ key: k.slice(KEYS.recPrefix.length), value });
          }
        }
        return Promise.resolve(out);
      },
      putMany(entries) {
        for (const [key, value] of entries) {
          if (value === null) local.removeItem(KEYS.recPrefix + key);
          else local.setItem(KEYS.recPrefix + key, JSON.stringify(value)); // 写满时抛 QuotaExceededError
        }
        return Promise.resolve();
      },
      clear() {
        const keys = [];
        for (let i = 0; i < local.length; i++) {
          const k = local.key(i);
          if (k && k.indexOf(KEYS.recPrefix) === 0) keys.push(k);
        }
        keys.forEach((k) => local.removeItem(k));
        return Promise.resolve();
      }
    };
  }

  function memoryBackend() {
    const map = new Map();
    return {
      mode: 'memory',
      getAll: () => Promise.resolve(Array.from(map.entries()).map(([key, value]) => ({ key, value }))),
      putMany(entries) {
        entries.forEach(([k, v]) => (v === null ? map.delete(k) : map.set(k, JSON.parse(JSON.stringify(v)))));
        return Promise.resolve();
      },
      clear() {
        map.clear();
        return Promise.resolve();
      }
    };
  }

  let backend = null;
  const pending = new Map();
  let timer = null;
  let flushing = null;

  /**
   * 选择记录存储后端：IndexedDB → localStorage → 内存。
   * @returns {Promise<{mode: string}>}
   */
  async function init() {
    try {
      backend = idbBackend(await openIdb());
    } catch (e) {
      backend = local ? localBackend() : memoryBackend();
    }
    return { mode: backend.mode };
  }

  /**
   * 读取全部记录并校验。损坏的记录不删除、不覆盖，只计数。
   * @returns {Promise<{conversations: object[], compares: object[], corrupt: number}>}
   */
  async function loadRecords() {
    const entries = await backend.getAll();
    const conversations = [];
    const compares = [];
    let corrupt = 0;
    entries.forEach(({ key, value }) => {
      if (key.indexOf('conv:') === 0) {
        const r = S.normalizeConversation(value);
        if (r.ok) conversations.push(r.value);
        else corrupt++;
      } else if (key.indexOf('cmp:') === 0) {
        const r = S.normalizeCompare(value);
        if (r.ok) compares.push(r.value);
        else corrupt++;
      }
    });
    return { conversations, compares, corrupt };
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      flush();
    }, FLUSH_MS);
  }

  /** 立即写入所有待保存的记录 */
  function flush() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!pending.size || !backend) return flushing || Promise.resolve();
    const entries = Array.from(pending.entries()).map(([k, v]) => [
      k,
      v === null ? null : JSON.parse(JSON.stringify(v))
    ]);
    pending.clear();
    const run = () =>
      backend.putMany(entries).catch((e) => {
        // 写失败：把这批记录放回队列，下次变化时再试；通知界面显示提示
        entries.forEach(([k, v]) => {
          if (!pending.has(k)) pending.set(k, v);
        });
        warn(isQuota(e) ? 'quota' : 'writeFailed', e && e.message);
      });
    flushing = (flushing || Promise.resolve()).then(run);
    return flushing;
  }

  function put(key, value) {
    pending.set(key, value);
    schedule();
  }

  AIWB.persist = {
    KEYS,
    get mode() {
      return backend ? backend.mode : 'memory';
    },
    get hasLocalStorage() {
      return !!local;
    },
    get hasSessionStorage() {
      return !!session;
    },
    init,
    loadRecords,
    loadPrefs,
    savePrefs,
    loadSettings,
    saveSettings,
    loadSecrets,
    clearSecrets,
    flush,
    putConversation: (c) => put('conv:' + c.id, c),
    deleteConversation: (id) => put('conv:' + id, null),
    putCompare: (c) => put('cmp:' + c.id, c),
    deleteCompare: (id) => put('cmp:' + id, null),
    /** 用一批记录整体替换现有记录（导入备份时用） */
    async replaceAll(conversations, compares) {
      pending.clear();
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      await flushing;
      await backend.clear();
      conversations.forEach((c) => pending.set('conv:' + c.id, c));
      compares.forEach((c) => pending.set('cmp:' + c.id, c));
      await flush();
    },
    /** 批量写入（合并导入时用） */
    async putMany(conversations, compares) {
      conversations.forEach((c) => pending.set('conv:' + c.id, c));
      compares.forEach((c) => pending.set('cmp:' + c.id, c));
      await flush();
    },
    /** 删除本工作台在这个浏览器里保存的全部数据 */
    async clearAll() {
      pending.clear();
      if (backend) await backend.clear();
      [KEYS.prefs, KEYS.settings, KEYS.secrets].forEach((k) => removeItem(local, k));
      if (local) {
        const extra = [];
        for (let i = 0; i < local.length; i++) {
          const k = local.key(i);
          if (k && (k.indexOf(KEYS.settingsBroken) === 0 || k.indexOf(KEYS.recPrefix) === 0)) extra.push(k);
        }
        extra.forEach((k) => removeItem(local, k));
      }
      if (session) removeItem(session, KEYS.secrets);
      memKV.clear();
    },
    /** 浏览器给出的用量与配额（不支持时返回 null） */
    async estimate() {
      try {
        if (root.navigator && root.navigator.storage && root.navigator.storage.estimate)
          return await root.navigator.storage.estimate();
      } catch (e) {
        // 部分浏览器在 file:// 下不支持
      }
      return null;
    },
    onWarning(fn) {
      listeners.push(fn);
    }
  };
})(typeof self !== 'undefined' ? self : this);
