/**
 * 存储层接口 + 内存实现。
 *
 * 业务逻辑（js/core/service.js）只依赖下面这组异步方法，不直接碰 IndexedDB：
 *   get(store, key) / getAll(store) / getAllByIndex(store, index, lower?, upper?)
 *   put(store, value) / delete(store, key) / clear(store) / count(store)
 *   batch(ops)   ops: [{ op: 'put'|'delete'|'clear', store, value?, key? }]，要么全部成功要么全部不生效
 *
 * 浏览器里用 js/idb-store.js（IndexedDB）实现；单测和「存储不可用」时的降级用这里的 MemoryStore。
 * 两者共用同一份对象仓库与索引定义 SCHEMA，保证行为一致。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatrolStore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DB_NAME = 'patrol-pwa';
  /** 数据结构版本：IndexedDB 版本号与备份文件的 schemaVersion 共用 */
  const SCHEMA_VERSION = 1;

  /**
   * 对象仓库与索引。新增仓库或索引时：SCHEMA_VERSION + 1，并在 idb-store.js 的 UPGRADES 里加一步。
   */
  const SCHEMA = {
    meta: { keyPath: 'key', indexes: [] },
    areas: { keyPath: 'id', indexes: [] },
    items: { keyPath: 'id', indexes: [] },
    templates: { keyPath: 'id', indexes: [] },
    points: {
      keyPath: 'id',
      indexes: [
        { name: 'code', keyPath: 'code', unique: true },
        { name: 'areaId', keyPath: 'areaId' }
      ]
    },
    routes: { keyPath: 'id', indexes: [] },
    people: { keyPath: 'id', indexes: [] },
    runs: {
      keyPath: 'id',
      indexes: [
        { name: 'startedAt', keyPath: 'startedAt' },
        { name: 'slotKey', keyPath: 'slotKey' },
        { name: 'status', keyPath: 'status' }
      ]
    },
    checkins: {
      keyPath: 'id',
      indexes: [
        { name: 'runId', keyPath: 'runId' },
        { name: 'checkedAt', keyPath: 'checkedAt' },
        { name: 'pointId', keyPath: 'pointId' }
      ]
    },
    tickets: {
      keyPath: 'id',
      indexes: [
        { name: 'no', keyPath: 'no', unique: true },
        { name: 'status', keyPath: 'status' },
        { name: 'createdAt', keyPath: 'createdAt' }
      ]
    },
    photos: {
      keyPath: 'id',
      indexes: [
        { name: 'ownerId', keyPath: 'ownerId' },
        { name: 'createdAt', keyPath: 'createdAt' }
      ]
    }
  };

  const STORE_NAMES = Object.keys(SCHEMA);
  /** 基础数据（「仅导出基础数据」时包含的仓库） */
  const BASE_STORES = ['areas', 'items', 'templates', 'points', 'routes', 'people'];
  /** 业务记录 */
  const RECORD_STORES = ['runs', 'checkins', 'tickets'];

  function storeError(name, message) {
    const e = new Error(message || name);
    e.name = name;
    return e;
  }

  /** IndexedDB 认可的键：字符串、有限数字、Date、数组 */
  function validKey(k) {
    return (
      typeof k === 'string' ||
      (typeof k === 'number' && !isNaN(k)) ||
      k instanceof Date ||
      (Array.isArray(k) && k.every(validKey))
    );
  }

  function cmpKey(a, b) {
    const ta = typeof a;
    const tb = typeof b;
    // IndexedDB 的排序：数字 < 日期 < 字符串 < 数组；这里只会用到数字和字符串
    if (ta !== tb) return ta === 'number' ? -1 : 1;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  /**
   * 深拷贝，模拟 IndexedDB 的结构化克隆；Blob / ArrayBuffer 不可变，直接引用。
   */
  function clone(v) {
    if (v == null || typeof v !== 'object') return v;
    if (typeof Blob !== 'undefined' && v instanceof Blob) return v;
    if (v instanceof ArrayBuffer) return v.slice(0);
    if (ArrayBuffer.isView(v)) return v.slice(0);
    if (v instanceof Date) return new Date(v.getTime());
    if (Array.isArray(v)) return v.map(clone);
    const out = {};
    for (const k of Object.keys(v)) {
      if (typeof v[k] === 'function') throw storeError('DataCloneError', '不能存储函数');
      out[k] = clone(v[k]);
    }
    return out;
  }

  /**
   * 内存存储。接口与 IdbStore 一致，所有方法返回 Promise。
   */
  class MemoryStore {
    constructor() {
      this.kind = 'memory';
      this.data = {};
      for (const name of STORE_NAMES) this.data[name] = new Map();
      /** 测试用：设置后下一次写操作抛出该名字的错误（模拟 QuotaExceededError 等） */
      this.failNextWrite = null;
    }

    async open() {
      return this;
    }

    close() {}

    _map(store) {
      const m = this.data[store];
      if (!m) throw storeError('NotFoundError', '没有这个对象仓库：' + store);
      return m;
    }

    _keyOf(store, value) {
      const k = value && value[SCHEMA[store].keyPath];
      if (!validKey(k)) throw storeError('DataError', '主键无效：' + store);
      return k;
    }

    _checkUnique(store, value, key) {
      for (const idx of SCHEMA[store].indexes) {
        if (!idx.unique) continue;
        const v = value[idx.keyPath];
        if (!validKey(v)) continue;
        for (const [k, other] of this._map(store)) {
          if (k !== key && other[idx.keyPath] === v) {
            throw storeError('ConstraintError', '唯一索引冲突：' + store + '.' + idx.name);
          }
        }
      }
    }

    _consumeFailure() {
      if (this.failNextWrite) {
        const name = this.failNextWrite;
        this.failNextWrite = null;
        throw storeError(name, '模拟写入失败：' + name);
      }
    }

    _apply(op) {
      const m = this._map(op.store);
      if (op.op === 'put') {
        const key = this._keyOf(op.store, op.value);
        this._checkUnique(op.store, op.value, key);
        m.set(key, clone(op.value));
      } else if (op.op === 'delete') {
        m.delete(op.key);
      } else if (op.op === 'clear') {
        m.clear();
      } else {
        throw storeError('DataError', '未知操作：' + op.op);
      }
    }

    async get(store, key) {
      const v = this._map(store).get(key);
      return v === undefined ? undefined : clone(v);
    }

    async getAll(store) {
      const m = this._map(store);
      return Array.from(m.keys())
        .sort(cmpKey)
        .map((k) => clone(m.get(k)));
    }

    /**
     * 按索引取值，lower / upper 为闭区间，省略表示不限。索引值无效（null 等）的记录不在索引里。
     */
    async getAllByIndex(store, index, lower, upper) {
      const def = SCHEMA[store] && SCHEMA[store].indexes.find((i) => i.name === index);
      if (!def) throw storeError('NotFoundError', '没有这个索引：' + store + '.' + index);
      const rows = [];
      for (const [k, v] of this._map(store)) {
        const iv = v[def.keyPath];
        if (!validKey(iv)) continue;
        if (lower !== undefined && cmpKey(iv, lower) < 0) continue;
        if (upper !== undefined && cmpKey(iv, upper) > 0) continue;
        rows.push({ k, iv, v });
      }
      rows.sort((a, b) => cmpKey(a.iv, b.iv) || cmpKey(a.k, b.k));
      return rows.map((r) => clone(r.v));
    }

    async put(store, value) {
      this._consumeFailure();
      this._apply({ op: 'put', store, value });
      return value[SCHEMA[store].keyPath];
    }

    async delete(store, key) {
      this._consumeFailure();
      this._apply({ op: 'delete', store, key });
    }

    async clear(store) {
      this._consumeFailure();
      this._apply({ op: 'clear', store });
    }

    async count(store) {
      return this._map(store).size;
    }

    /** 原子批量写：任何一步失败都回滚到执行前 */
    async batch(ops) {
      const touched = Array.from(new Set(ops.map((o) => o.store)));
      const backup = {};
      for (const s of touched) backup[s] = new Map(this._map(s));
      try {
        this._consumeFailure();
        for (const op of ops) this._apply(op);
      } catch (e) {
        for (const s of touched) this.data[s] = backup[s];
        throw e;
      }
    }
  }

  return { DB_NAME, SCHEMA_VERSION, SCHEMA, STORE_NAMES, BASE_STORES, RECORD_STORES, MemoryStore, clone, validKey };
});
