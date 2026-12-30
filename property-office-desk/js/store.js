/**
 * 存储：localStorage 读写、版本迁移、多标签页同步、损坏数据保护、内存模式降级、界面偏好。
 * storage 可注入（Node 测试用假对象）。
 *
 * 为什么键名带模块前缀：双击打开时所有 file:// 页面共用同一个 localStorage，
 * 仓库里其他网页模块也可能存数据，带前缀避免互相覆盖。
 *
 * 多标签页：每次写入前先看存储里的内容是不是被别的标签页改过，改过就先读进最新数据再应用这次修改，
 * 所以两个标签页各改各的格子都会保留，同一个格子以后写的为准（不会整份覆盖掉对方的修改）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./data.js'));
  else root.PMStore = factory(root.PMData);
})(typeof self !== 'undefined' ? self : this, function (Data) {
  'use strict';

  const KEY = 'property-office-desk:data';
  const PREFS_KEY = 'property-office-desk:prefs';
  /** 上一版（v1）使用的键 */
  const LEGACY_KEY = 'pm_toolbox_v1';
  const THEMES = ['auto', 'light', 'dark'];
  const LANGS = ['zh-CN', 'en'];

  /**
   * @param {Storage|null} storage
   * @param {object} [opts] { now: () => number, lang: 默认语言 }
   */
  function createStore(storage, opts) {
    const o = opts || {};
    const now =
      o.now ||
      function () {
        return Date.now();
      };
    let data = null;
    let lastRaw = null;
    let listeners = [];
    // mode：local 正常；memory 无法使用本地存储或数据损坏时的内存模式（刷新会丢）
    const state = { mode: 'local', reason: '', detail: null, migratedFrom: null, corruptRaw: null };
    const prefs = { theme: 'auto', lang: o.lang || 'zh-CN' };

    function memory(reason, detail) {
      state.mode = 'memory';
      state.reason = reason;
      state.detail = detail || null;
    }

    function readRaw(key) {
      return storage.getItem(key);
    }

    function persist() {
      if (state.mode !== 'local' || !storage) return true;
      const raw = JSON.stringify(data);
      try {
        storage.setItem(KEY, raw);
        lastRaw = raw;
        return true;
      } catch (e) {
        memory('writeFailed');
        return false;
      }
    }

    function loadPrefs() {
      if (!storage) return;
      try {
        const p = JSON.parse(readRaw(PREFS_KEY) || 'null');
        if (p && THEMES.indexOf(p.theme) >= 0) prefs.theme = p.theme;
        if (p && LANGS.indexOf(p.lang) >= 0) prefs.lang = p.lang;
      } catch (e) {
        // 偏好坏了就用默认值，不影响数据
      }
    }

    function savePrefs() {
      if (!storage) return false;
      try {
        storage.setItem(PREFS_KEY, JSON.stringify(prefs));
        return true;
      } catch (e) {
        return false;
      }
    }

    function parseRaw(raw) {
      let obj;
      try {
        obj = JSON.parse(raw);
      } catch (e) {
        return { ok: false, errors: [{ key: 'err.backup.notJson' }] };
      }
      return Data.parseData(obj, { now: now() });
    }

    function load() {
      loadPrefs();
      if (!storage) {
        memory('unavailable');
        data = Data.emptyData(prefs.lang, null, now());
        return;
      }
      let raw;
      let legacy = false;
      try {
        raw = readRaw(KEY);
        if (raw === null || raw === undefined) {
          raw = readRaw(LEGACY_KEY);
          legacy = raw !== null && raw !== undefined;
        }
      } catch (e) {
        memory('readFailed');
        data = Data.emptyData(prefs.lang, null, now());
        return;
      }
      if (raw === null || raw === undefined) {
        data = Data.emptyData(prefs.lang, null, now());
        return;
      }
      const r = parseRaw(raw);
      if (!r.ok) {
        // 不覆盖原始数据：进入内存模式，原文保留在存储里，也可以从页面下载下来找回
        memory('corrupt', r.errors[0] || null);
        state.corruptRaw = raw;
        data = Data.emptyData(prefs.lang, null, now());
        return;
      }
      data = r.data;
      lastRaw = legacy ? null : raw;
      if (r.migratedFrom) {
        state.migratedFrom = r.migratedFrom;
        if (r.theme && THEMES.indexOf(r.theme) >= 0) {
          prefs.theme = r.theme;
          savePrefs();
        }
        // 迁移后写入新键；旧键保留不删（万一迁移有问题还能找回），在「数据与设置」里可以手动清理
        persist();
      }
    }

    /** 存储里的内容被别的标签页改过时，读进最新数据。返回是否发生了同步 */
    function syncFromStorage() {
      if (state.mode !== 'local' || !storage) return false;
      let raw;
      try {
        raw = readRaw(KEY);
      } catch (e) {
        return false;
      }
      if (raw === null || raw === undefined || raw === lastRaw) return false;
      const r = parseRaw(raw);
      if (!r.ok) return false; // 别处写坏了：保留自己手里的数据，下次写入会覆盖成正确内容
      data = r.data;
      lastRaw = raw;
      return true;
    }

    function emit(type) {
      listeners.slice().forEach(function (f) {
        try {
          f(type, data);
        } catch (e) {
          if (typeof console !== 'undefined') console.error(e);
        }
      });
    }

    function touch() {
      data.meta.lastChangeAt = now();
      data.meta.rev = (data.meta.rev || 0) + 1;
    }

    load();

    return {
      KEY: KEY,
      PREFS_KEY: PREFS_KEY,
      LEGACY_KEY: LEGACY_KEY,
      get: function () {
        return data;
      },
      state: function () {
        return state;
      },
      subscribe: function (f) {
        listeners.push(f);
        return function () {
          listeners = listeners.filter(function (x) {
            return x !== f;
          });
        };
      },
      /**
       * 修改数据：fn(data) 直接修改；写入前先同步别的标签页的修改。
       * @returns {{ok: boolean, synced: boolean}} ok=false 表示写盘失败（已转内存模式）
       */
      update: function (fn) {
        const synced = syncFromStorage();
        fn(data);
        touch();
        const ok = persist();
        emit(synced ? 'external' : 'update');
        return { ok: ok, synced: synced };
      },
      /** 浏览器 storage 事件：别的标签页写入了数据 */
      handleStorageEvent: function (e) {
        if (!e || e.key !== KEY) return false;
        if (syncFromStorage()) {
          emit('external');
          return true;
        }
        return false;
      },
      /** 用已校验的数据整体替换（导入备份、载入演示数据） */
      replaceAll: function (next) {
        data = next;
        if (storage && (state.reason === 'corrupt' || state.reason === 'readFailed')) {
          state.mode = 'local';
          state.reason = '';
          state.detail = null;
          state.corruptRaw = null;
        }
        touch();
        const ok = persist();
        emit('replace');
        return ok;
      },
      /** 清空：回到空白数据（保留单位设置可选） */
      clearAll: function (keepSettings) {
        const prev = data;
        data = Data.emptyData(prefs.lang, null, now());
        if (keepSettings) {
          data.settings = prev.settings;
          data.shiftTypes = prev.shiftTypes;
          data.inspection.points = prev.inspection.points;
          data.inspection.slots = prev.inspection.slots;
          data.holidays = prev.holidays;
          data.meta.setupDone = true;
        }
        data.meta.rev = (prev.meta.rev || 0) + 1;
        if (storage && state.reason === 'corrupt') {
          state.mode = 'local';
          state.reason = '';
          state.corruptRaw = null;
        }
        const ok = persist();
        emit('replace');
        return ok;
      },
      markBackedUp: function () {
        data.meta.lastBackupAt = now();
        if (!data.meta.lastChangeAt) data.meta.lastChangeAt = data.meta.lastBackupAt;
        persist();
        emit('update');
      },
      exportJSON: function () {
        return JSON.stringify(data, null, 2);
      },
      needReminder: function () {
        return Data.needBackupReminder(data.meta, now());
      },
      /** 当前数据占用的大约字节数（UTF-16，与浏览器配额的计算方式接近） */
      usage: function () {
        return (KEY.length + JSON.stringify(data).length) * 2;
      },
      hasLegacy: function () {
        if (!storage) return false;
        try {
          return readRaw(LEGACY_KEY) !== null && readRaw(KEY) !== null;
        } catch (e) {
          return false;
        }
      },
      removeLegacy: function () {
        try {
          storage.removeItem(LEGACY_KEY);
          return true;
        } catch (e) {
          return false;
        }
      },
      prefs: function () {
        return prefs;
      },
      setPrefs: function (p) {
        if (p.theme && THEMES.indexOf(p.theme) >= 0) prefs.theme = p.theme;
        if (p.lang && LANGS.indexOf(p.lang) >= 0) prefs.lang = p.lang;
        const ok = savePrefs();
        emit('prefs');
        return ok;
      }
    };
  }

  return {
    KEY: KEY,
    PREFS_KEY: PREFS_KEY,
    LEGACY_KEY: LEGACY_KEY,
    THEMES: THEMES,
    LANGS: LANGS,
    createStore: createStore
  };
});
