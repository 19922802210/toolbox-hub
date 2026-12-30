/**
 * 本机存储（纯逻辑，后端可替换）：3 个手动存档位 + 1 个自动存档位 + 偏好设置。
 *
 * - 后端是 localStorage 这样的对象（getItem / setItem / removeItem）。浏览器里拿不到或者一写就报错
 *   （隐私模式、被禁用）时自动换成内存后端，degraded = true，界面据此提示「存档只在本次打开期间有效」。
 * - 读到坏掉的存档（JSON 解析不了、校验不过）不会覆盖它：列表里标成「已损坏」并给出原因，玩家确认后才删除。
 * - 写入失败（例如存储写满）返回 { ok: false, error: 'quota' | 'write' }，不抛异常。
 *
 * 键名：mall-tycoon:save:1 … :save:3、mall-tycoon:save:auto、mall-tycoon:prefs
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MallStore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PREFIX = 'mall-tycoon:';
  const SLOTS = ['1', '2', '3', 'auto'];
  const PREFS_VERSION = 1;
  const PREF_DEFAULTS = { v: PREFS_VERSION, theme: 'system', lang: 'zh', sound: false, tutorialDone: false };
  const THEMES = ['system', 'light', 'dark'];
  const LANGS = ['zh', 'en'];

  function memoryBackend() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    };
  }

  /** 后端能不能用：写一个探测键再删掉 */
  function probe(backend) {
    try {
      if (!backend) return false;
      const k = PREFIX + 'probe';
      backend.setItem(k, '1');
      const ok = backend.getItem(k) === '1';
      backend.removeItem(k);
      return ok;
    } catch (e) {
      return false;
    }
  }

  /** 偏好设置迁移：补默认值、丢掉不认识的取值 */
  function normalizePrefs(raw) {
    const p = Object.assign({}, PREF_DEFAULTS);
    if (raw && typeof raw === 'object') {
      if (THEMES.includes(raw.theme)) p.theme = raw.theme;
      if (LANGS.includes(raw.lang)) p.lang = raw.lang;
      if (typeof raw.sound === 'boolean') p.sound = raw.sound;
      if (typeof raw.tutorialDone === 'boolean') p.tutorialDone = raw.tutorialDone;
    }
    p.v = PREFS_VERSION;
    return p;
  }

  /**
   * @param {object|null} backend localStorage 或同接口对象
   * @param {{serialize:Function, parse:Function}} save save.js 的实例
   */
  function create(backend, save) {
    const usable = probe(backend);
    const be = usable ? backend : memoryBackend();
    const degraded = !usable;
    const keyOf = (slot) => PREFIX + 'save:' + slot;

    function safeGet(key) {
      try {
        return be.getItem(key);
      } catch (e) {
        return null;
      }
    }

    function safeSet(key, value) {
      try {
        be.setItem(key, value);
        return { ok: true };
      } catch (e) {
        const quota = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
        return { ok: false, error: quota ? 'quota' : 'write' };
      }
    }

    /**
     * 存档位列表。
     * @returns {{slot:string, status:'empty'|'ok'|'corrupt', savedAt?:string, summary?:object, error?:string, path?:string}[]}
     */
    function list() {
      return SLOTS.map((slot) => {
        const raw = safeGet(keyOf(slot));
        if (raw === null || raw === undefined) return { slot, status: 'empty' };
        const r = save.parse(raw);
        if (!r.ok) return { slot, status: 'corrupt', error: r.error, path: r.path };
        return { slot, status: 'ok', savedAt: r.savedAt, summary: r.summary };
      });
    }

    /** 读档：返回 parse 的结果（ok / error） */
    function read(slot) {
      if (!SLOTS.includes(slot)) return { ok: false, error: 'badSlot' };
      const raw = safeGet(keyOf(slot));
      if (raw === null || raw === undefined) return { ok: false, error: 'empty' };
      return save.parse(raw);
    }

    /** 存档原文（导出损坏的存档留底用） */
    function raw(slot) {
      return SLOTS.includes(slot) ? safeGet(keyOf(slot)) : null;
    }

    /** 写档 */
    function write(slot, state, now) {
      if (!SLOTS.includes(slot)) return { ok: false, error: 'badSlot' };
      const text = JSON.stringify(save.serialize(state, now));
      const r = safeSet(keyOf(slot), text);
      return r.ok ? { ok: true, bytes: text.length } : r;
    }

    function remove(slot) {
      if (!SLOTS.includes(slot)) return { ok: false, error: 'badSlot' };
      try {
        be.removeItem(keyOf(slot));
        return { ok: true };
      } catch (e) {
        return { ok: false, error: 'write' };
      }
    }

    function loadPrefs() {
      const raw = safeGet(PREFIX + 'prefs');
      if (!raw) return normalizePrefs(null);
      try {
        return normalizePrefs(JSON.parse(raw));
      } catch (e) {
        return normalizePrefs(null);
      }
    }

    function savePrefs(prefs) {
      return safeSet(PREFIX + 'prefs', JSON.stringify(normalizePrefs(prefs)));
    }

    return { list, read, raw, write, remove, loadPrefs, savePrefs, degraded, SLOTS };
  }

  return { create, normalizePrefs, memoryBackend, SLOTS, PREFIX, PREF_DEFAULTS, THEMES, LANGS };
});
