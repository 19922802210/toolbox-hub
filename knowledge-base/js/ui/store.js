/**
 * 存储层：IndexedDB（笔记、文件夹、附件、历史、索引、元数据分仓存放），不可用时降级为内存模式。
 *
 * 统一接口：getAll(store)、get(store, key)、getAllByIndex(store, index, value)、
 * write(ops)（一个事务里批量 put / delete / clear，要么全成功要么全失败）。
 */
(function () {
  'use strict';
  const M = window.KBMigrate;

  function req(r) {
    return new Promise((resolve, reject) => {
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }

  function done(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB 事务失败'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB 事务已中止'));
    });
  }

  class IdbStore {
    constructor(db) {
      this.db = db;
      this.mode = 'idb';
    }

    /**
     * 打开数据库（含升级迁移）。
     * @param {{onBlocked?: () => void, onVersionChange?: () => void, timeout?: number}} [hooks]
     * @returns {Promise<IdbStore>}
     */
    static open(hooks) {
      const h = hooks || {};
      return new Promise((resolve, reject) => {
        let settled = false;
        const timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error('打开 IndexedDB 超时'));
          }
        }, h.timeout || 6000);
        let r;
        try {
          r = indexedDB.open(M.DB_NAME, M.DB_VERSION);
        } catch (e) {
          clearTimeout(timer);
          reject(e);
          return;
        }
        r.onupgradeneeded = (ev) => {
          try {
            M.runUpgrade(r.result, ev.oldVersion, ev.newVersion || M.DB_VERSION, r.transaction);
          } catch (e) {
            r.transaction.abort();
            reject(e);
          }
        };
        r.onblocked = () => {
          if (h.onBlocked) h.onBlocked();
        };
        r.onerror = () => {
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(r.error || new Error('无法打开 IndexedDB'));
          }
        };
        r.onsuccess = () => {
          clearTimeout(timer);
          const db = r.result;
          db.onversionchange = () => {
            db.close();
            if (h.onVersionChange) h.onVersionChange();
          };
          if (settled) {
            db.close();
            return;
          }
          settled = true;
          resolve(new IdbStore(db));
        };
      });
    }

    getAll(store) {
      return req(this.db.transaction(store, 'readonly').objectStore(store).getAll());
    }

    get(store, key) {
      return req(this.db.transaction(store, 'readonly').objectStore(store).get(key));
    }

    getAllByIndex(store, index, value) {
      return req(this.db.transaction(store, 'readonly').objectStore(store).index(index).getAll(value));
    }

    /**
     * 批量写入（单个事务）。
     * @param {{store: string, put?: object, del?: *, clear?: boolean}[]} ops
     */
    write(ops) {
      if (!ops.length) return Promise.resolve();
      const stores = [...new Set(ops.map((o) => o.store))];
      const tx = this.db.transaction(stores, 'readwrite');
      for (const o of ops) {
        const s = tx.objectStore(o.store);
        if (o.clear) s.clear();
        else if (o.del !== undefined) s.delete(o.del);
        else s.put(o.put);
      }
      return done(tx);
    }

    close() {
      this.db.close();
    }
  }

  /** 内存模式：接口与 IdbStore 一致，关闭页面后数据丢失。 */
  class MemoryStore {
    constructor(reason) {
      this.mode = 'memory';
      this.reason = reason || '';
      this.data = {};
      for (const s of M.STORES) this.data[s] = new Map();
      this.keys = { notes: 'id', folders: 'path', attachments: 'id', history: 'id', index: 'id', meta: 'key' };
    }

    async getAll(store) {
      return [...this.data[store].values()];
    }

    async get(store, key) {
      return this.data[store].get(key);
    }

    async getAllByIndex(store, index, value) {
      return [...this.data[store].values()].filter((v) => v[index] === value);
    }

    async write(ops) {
      for (const o of ops) {
        const m = this.data[o.store];
        if (o.clear) m.clear();
        else if (o.del !== undefined) m.delete(o.del);
        else m.set(o.put[this.keys[o.store]], o.put);
      }
    }

    close() {}
  }

  /**
   * 打开存储：优先 IndexedDB，失败时返回内存模式（reason 说明原因）。
   * @returns {Promise<IdbStore|MemoryStore>}
   */
  async function open(hooks) {
    if (typeof indexedDB === 'undefined' || !indexedDB) return new MemoryStore('unsupported');
    try {
      return await IdbStore.open(hooks);
    } catch (e) {
      return new MemoryStore((e && (e.name || e.message)) || 'error');
    }
  }

  window.KBStore = { open, MemoryStore, IdbStore };
})();
