/* 本地存储：版本号、迁移、损坏数据保护、存储不可用时降级为内存模式（UMD，后端可注入，便于单测）
 *
 * 存储结构：localStorage['shift-scheduler/state'] = JSON {v: 存储版本, savedAt, project}
 * 版本历史：
 *   v0：没有外壳的「裸项目」对象（手写的项目文件、命令行输入都是这种）
 *   v1：当前版本，{v: 1, savedAt, project}
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShiftStorage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const KEY = 'shift-scheduler/state';
  const PREFS_KEY = 'shift-scheduler/prefs';
  const BACKUP_KEY = 'shift-scheduler/state.corrupt';
  const STORE_VERSION = 1;

  /** 迁移表：MIGRATIONS[n] 把 vn 的数据变成 v(n+1) */
  const MIGRATIONS = {
    0: (data) => ({ v: 1, savedAt: '', project: data })
  };

  function looksLikeProject(o) {
    return !!o && typeof o === 'object' && (Array.isArray(o.people) || Array.isArray(o.shifts) || !!o.period);
  }

  /**
   * 把任意版本的存储数据迁移到当前版本。
   * @param {object} obj 已解析的 JSON
   * @param {object} [table] 迁移表（单测可注入）
   * @param {number} [target] 目标版本
   * @returns {{ok: boolean, data?: object, from?: number, error?: string}}
   */
  function migrate(obj, table, target) {
    const migs = table || MIGRATIONS;
    const goal = target === undefined ? STORE_VERSION : target;
    if (!obj || typeof obj !== 'object') return { ok: false, error: 'notObject' };
    let v;
    if (typeof obj.v === 'number') v = obj.v;
    else if (looksLikeProject(obj)) v = 0;
    else return { ok: false, error: 'unknownShape' };
    if (!Number.isInteger(v) || v < 0) return { ok: false, error: 'badVersion' };
    if (v > goal) return { ok: false, error: 'tooNew', from: v };
    const from = v;
    let data = obj;
    while (v < goal) {
      const fn = migs[v];
      if (!fn) return { ok: false, error: 'noMigration', from };
      data = fn(data);
      if (!data || data.v !== v + 1) return { ok: false, error: 'migrationFailed', from };
      v = data.v;
    }
    return { ok: true, data, from };
  }

  /** 内存后端：存储不可用时使用 */
  function memoryBackend() {
    const m = new Map();
    return {
      getItem: (k) => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => m.set(k, String(v)),
      removeItem: (k) => m.delete(k)
    };
  }

  /** 探测浏览器 localStorage 是否可写（隐私模式、禁用存储时会抛异常） */
  function detectLocalStorage(win) {
    try {
      const ls = win && win.localStorage;
      if (!ls) return null;
      const k = '__shift_probe__';
      ls.setItem(k, '1');
      ls.removeItem(k);
      return ls;
    } catch (e) {
      return null;
    }
  }

  /**
   * 创建存储。
   * @param {{getItem: function, setItem: function, removeItem: function}|null} backend 可用的后端；null 表示不可用
   * @returns {object}
   */
  function createStore(backend) {
    let mode = backend ? 'local' : 'memory';
    let be = backend || memoryBackend();
    // 只读保护：读到损坏或更新版本的数据且无法备份时，不再写入原键，避免覆盖
    let protectedKey = false;
    let lastError = backend ? null : 'unavailable';

    function fallback(err) {
      lastError = err;
      if (mode === 'local') {
        mode = 'memory';
        be = memoryBackend();
      }
    }

    /**
     * 读取项目。
     * @returns {{status: 'empty'|'ok'|'corrupt'|'tooNew'|'error', project?: object, raw?: string, migratedFrom?: number, backedUp?: boolean}}
     */
    function load() {
      let raw;
      try {
        raw = be.getItem(KEY);
      } catch (e) {
        fallback('readFailed');
        return { status: 'error' };
      }
      if (raw === null || raw === undefined || raw === '') return { status: 'empty' };
      let obj;
      try {
        obj = JSON.parse(raw);
      } catch (e) {
        return keepBad('corrupt', raw);
      }
      const m = migrate(obj);
      if (!m.ok) return keepBad(m.error === 'tooNew' ? 'tooNew' : 'corrupt', raw);
      if (!m.data.project || typeof m.data.project !== 'object') return keepBad('corrupt', raw);
      return { status: 'ok', project: m.data.project, migratedFrom: m.from };
    }

    // 损坏 / 版本过新：先把原文复制到备份键；复制不了就进入只读保护，原键一个字节都不动
    function keepBad(status, raw) {
      let backedUp;
      try {
        if (be.getItem(BACKUP_KEY) !== raw) be.setItem(BACKUP_KEY, raw);
        backedUp = true;
      } catch (e) {
        backedUp = false;
      }
      if (!backedUp || status === 'tooNew') protectedKey = true;
      return { status, raw, backedUp };
    }

    /**
     * 保存项目。
     * @returns {{ok: boolean, mode: string, error?: string}}
     */
    function save(project) {
      if (protectedKey) return { ok: false, mode, error: 'protected' };
      const text = JSON.stringify({ v: STORE_VERSION, savedAt: new Date().toISOString(), project });
      try {
        be.setItem(KEY, text);
        return { ok: true, mode };
      } catch (e) {
        const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
        fallback(quota ? 'quota' : 'writeFailed');
        try {
          be.setItem(KEY, text);
        } catch (e2) {
          // 内存后端不会失败
        }
        return { ok: false, mode, error: lastError };
      }
    }

    function loadPrefs() {
      try {
        const raw = be.getItem(PREFS_KEY);
        const p = raw ? JSON.parse(raw) : {};
        return p && typeof p === 'object' ? p : {};
      } catch (e) {
        return {};
      }
    }

    function savePrefs(prefs) {
      try {
        be.setItem(PREFS_KEY, JSON.stringify(prefs));
        return true;
      } catch (e) {
        return false;
      }
    }

    function readBackup() {
      try {
        return be.getItem(BACKUP_KEY);
      } catch (e) {
        return null;
      }
    }

    /** 用户确认放弃损坏数据后解除保护（之后保存会覆盖原键） */
    function releaseProtection() {
      protectedKey = false;
    }

    function clearBackup() {
      try {
        be.removeItem(BACKUP_KEY);
      } catch (e) {
        // 忽略
      }
    }

    return {
      load,
      save,
      loadPrefs,
      savePrefs,
      readBackup,
      clearBackup,
      releaseProtection,
      get mode() {
        return mode;
      },
      get lastError() {
        return lastError;
      },
      get isProtected() {
        return protectedKey;
      }
    };
  }

  return {
    KEY,
    PREFS_KEY,
    BACKUP_KEY,
    STORE_VERSION,
    MIGRATIONS,
    migrate,
    createStore,
    memoryBackend,
    detectLocalStorage
  };
});
