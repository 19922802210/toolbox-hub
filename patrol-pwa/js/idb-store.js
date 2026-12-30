/**
 * 存储接口的 IndexedDB 实现（浏览器专用，单测里用 MemoryStore，本实现由 e2e 在真浏览器里跑契约测试）。
 *
 * - 数据库名 patrol-pwa，版本号 = PatrolStore.SCHEMA_VERSION；
 * - onupgradeneeded 里按 UPGRADES 从旧版本逐级升级到新版本；
 * - 其他标签页升级数据库时（versionchange）主动关闭连接并通知界面刷新。
 */
(function (root, factory) {
  root.PatrolIdbStore = factory(root.PatrolStore);
})(typeof self !== 'undefined' ? self : this, function (Store) {
  'use strict';

  /**
   * 升级步骤：UPGRADES[n] 把数据库从 n - 1 升到 n。
   * 新增仓库或索引时：SCHEMA_VERSION + 1，在这里加一步，并同步 backup.js 的 MIGRATIONS。
   */
  const UPGRADES = {
    1(db) {
      for (const [name, def] of Object.entries(Store.SCHEMA)) {
        if (db.objectStoreNames.contains(name)) continue;
        const os = db.createObjectStore(name, { keyPath: def.keyPath });
        for (const idx of def.indexes) os.createIndex(idx.name, idx.keyPath, { unique: !!idx.unique });
      }
    }
  };

  function reqToPromise(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function range(lower, upper) {
    if (lower !== undefined && upper !== undefined) return IDBKeyRange.bound(lower, upper);
    if (lower !== undefined) return IDBKeyRange.lowerBound(lower);
    if (upper !== undefined) return IDBKeyRange.upperBound(upper);
    return undefined;
  }

  class IdbStore {
    /**
     * @param {{name?:string, version?:number, onVersionChange?:function}} [opts]
     */
    constructor(opts) {
      const o = opts || {};
      this.kind = 'indexeddb';
      this.name = o.name || Store.DB_NAME;
      this.version = o.version || Store.SCHEMA_VERSION;
      this.onVersionChange = o.onVersionChange || null;
      this.db = null;
    }

    /** 打开数据库；失败时抛出原始错误（界面据此降级为内存模式） */
    open() {
      if (typeof indexedDB === 'undefined')
        return Promise.reject(Object.assign(new Error('indexedDB'), { name: 'NotSupportedError' }));
      return new Promise((resolve, reject) => {
        let req;
        try {
          req = indexedDB.open(this.name, this.version);
        } catch (e) {
          reject(e);
          return;
        }
        req.onupgradeneeded = (ev) => {
          const db = req.result;
          for (let v = ev.oldVersion + 1; v <= this.version; v++) {
            if (UPGRADES[v]) UPGRADES[v](db, req.transaction);
          }
        };
        req.onblocked = () => {
          // 旧版本的标签页还开着：等它关闭；界面会提示关闭其他标签页
          if (this.onVersionChange) this.onVersionChange('blocked');
        };
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          this.db = req.result;
          this.db.onversionchange = () => {
            this.db.close();
            this.db = null;
            if (this.onVersionChange) this.onVersionChange('versionchange');
          };
          resolve(this);
        };
      });
    }

    close() {
      if (this.db) this.db.close();
      this.db = null;
    }

    _db() {
      if (!this.db) throw Object.assign(new Error('数据库连接已关闭，请刷新页面'), { name: 'InvalidStateError' });
      return this.db;
    }

    /**
     * 在一个事务里执行 fn，事务完成（complete）后才 resolve，保证数据真的落盘。
     */
    _tx(stores, mode, fn) {
      return new Promise((resolve, reject) => {
        let tx;
        try {
          tx = this._db().transaction(stores, mode);
        } catch (e) {
          reject(e);
          return;
        }
        let result;
        tx.oncomplete = () => resolve(result);
        // 请求失败时 tx.error 可能还是 null，取触发事件的请求上的错误（例如 ConstraintError）
        tx.onerror = (ev) => reject((ev && ev.target && ev.target.error) || tx.error);
        tx.onabort = () => reject(tx.error || Object.assign(new Error('事务被中止'), { name: 'AbortError' }));
        try {
          Promise.resolve(fn(tx)).then(
            (v) => {
              result = v;
            },
            (e) => {
              try {
                tx.abort();
              } catch (ignore) {
                // 已经结束的事务不能再 abort
              }
              reject(e);
            }
          );
        } catch (e) {
          try {
            tx.abort();
          } catch (ignore) {
            // 同上
          }
          reject(e);
        }
      });
    }

    get(store, key) {
      return this._tx([store], 'readonly', (tx) => reqToPromise(tx.objectStore(store).get(key)));
    }

    getAll(store) {
      return this._tx([store], 'readonly', (tx) => reqToPromise(tx.objectStore(store).getAll()));
    }

    getAllByIndex(store, index, lower, upper) {
      return this._tx([store], 'readonly', (tx) =>
        reqToPromise(tx.objectStore(store).index(index).getAll(range(lower, upper)))
      );
    }

    put(store, value) {
      return this._tx([store], 'readwrite', (tx) => reqToPromise(tx.objectStore(store).put(value)));
    }

    delete(store, key) {
      return this._tx([store], 'readwrite', (tx) => reqToPromise(tx.objectStore(store).delete(key)));
    }

    clear(store) {
      return this._tx([store], 'readwrite', (tx) => reqToPromise(tx.objectStore(store).clear()));
    }

    count(store) {
      return this._tx([store], 'readonly', (tx) => reqToPromise(tx.objectStore(store).count()));
    }

    /**
     * 批量写入：一个读写事务，任何一个请求失败整个事务回滚。
     * 不等待每个请求的回调（IndexedDB 保证同一事务内的请求按顺序执行）。
     */
    batch(ops) {
      const stores = Array.from(new Set(ops.map((o) => o.store)));
      if (!stores.length) return Promise.resolve();
      return this._tx(stores, 'readwrite', (tx) => {
        for (const op of ops) {
          const os = tx.objectStore(op.store);
          if (op.op === 'put') os.put(op.value);
          else if (op.op === 'delete') os.delete(op.key);
          else if (op.op === 'clear') os.clear();
          else throw Object.assign(new Error('未知操作：' + op.op), { name: 'DataError' });
        }
      });
    }
  }

  IdbStore.UPGRADES = UPGRADES;
  return IdbStore;
});
