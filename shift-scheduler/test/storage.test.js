'use strict';
/* 本地存储：版本迁移、损坏数据保护、存储不可用 / 写满时降级 */
const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('../js/core/storage.js');
const { makeProject } = require('./helpers.js');

function fakeBackend(init, opts) {
  const m = new Map(Object.entries(init || {}));
  const o = opts || {};
  return {
    map: m,
    getItem: (k) => {
      if (o.readThrows) throw new Error('denied');
      return m.has(k) ? m.get(k) : null;
    },
    setItem: (k, v) => {
      if (o.quota && String(v).length > o.quota) {
        const e = new Error('full');
        e.name = 'QuotaExceededError';
        throw e;
      }
      if (o.writeThrows) throw new Error('denied');
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k)
  };
}

test('保存再读取：带版本号外壳', () => {
  const be = fakeBackend();
  const st = Store.createStore(be);
  const p = makeProject();
  assert.equal(st.save(p).ok, true);
  const raw = JSON.parse(be.map.get(Store.KEY));
  assert.equal(raw.v, Store.STORE_VERSION);
  const r = Store.createStore(be).load();
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.project, p);
  assert.equal(r.migratedFrom, 1);
});

test('空存储返回 empty', () => {
  assert.equal(Store.createStore(fakeBackend()).load().status, 'empty');
});

test('迁移：v0（没有外壳的裸项目）升级到 v1', () => {
  const p = makeProject();
  const be = fakeBackend({ [Store.KEY]: JSON.stringify(p) });
  const r = Store.createStore(be).load();
  assert.equal(r.status, 'ok');
  assert.equal(r.migratedFrom, 0);
  assert.deepEqual(r.project, p);
});

test('迁移框架：按顺序执行多步迁移，缺步骤或迁移出错时报错', () => {
  const table = {
    0: (d) => ({ v: 1, project: d }),
    1: (d) => ({ v: 2, project: Object.assign({}, d.project, { upgraded: true }) })
  };
  const r = Store.migrate({ people: [] }, table, 2);
  assert.equal(r.ok, true);
  assert.equal(r.data.v, 2);
  assert.equal(r.data.project.upgraded, true);
  assert.equal(Store.migrate({ v: 0, people: [] }, { 0: (d) => ({ v: 1, project: d }) }, 3).error, 'noMigration');
  assert.equal(Store.migrate({ v: 0 }, { 0: () => ({ v: 5 }) }, 1).error, 'migrationFailed');
  assert.equal(Store.migrate('x').error, 'notObject');
  assert.equal(Store.migrate({ foo: 1 }).error, 'unknownShape');
  assert.equal(Store.migrate({ v: -1 }).error, 'badVersion');
});

test('损坏的数据：复制到备份键，原值不被覆盖，提示后可以放弃', () => {
  const be = fakeBackend({ [Store.KEY]: '{not json' });
  const st = Store.createStore(be);
  const r = st.load();
  assert.equal(r.status, 'corrupt');
  assert.equal(r.backedUp, true);
  assert.equal(be.map.get(Store.BACKUP_KEY), '{not json');
  assert.equal(st.readBackup(), '{not json');
  // 已备份：允许继续保存（原文还在备份键里）
  assert.equal(st.save(makeProject()).ok, true);
  assert.equal(be.map.get(Store.BACKUP_KEY), '{not json');
});

test('损坏的数据且备份失败：进入保护模式，原键一个字节都不动', () => {
  const be = fakeBackend({ [Store.KEY]: '{not json' });
  const orig = be.setItem;
  be.setItem = (k, v) => {
    if (k === Store.BACKUP_KEY) throw new Error('denied');
    orig(k, v);
  };
  const st = Store.createStore(be);
  assert.equal(st.load().backedUp, false);
  assert.equal(st.isProtected, true);
  const r = st.save(makeProject());
  assert.equal(r.ok, false);
  assert.equal(r.error, 'protected');
  assert.equal(be.map.get(Store.KEY), '{not json');
  st.releaseProtection();
  assert.equal(st.save(makeProject()).ok, true);
});

test('更新版本的数据：不覆盖', () => {
  const be = fakeBackend({ [Store.KEY]: JSON.stringify({ v: 99, project: {} }) });
  const st = Store.createStore(be);
  assert.equal(st.load().status, 'tooNew');
  assert.equal(st.save(makeProject()).error, 'protected');
  assert.equal(JSON.parse(be.map.get(Store.KEY)).v, 99);
});

test('存储写满：降级为内存模式并报告原因', () => {
  const be = fakeBackend({}, { quota: 50 });
  const st = Store.createStore(be);
  const r = st.save(makeProject());
  assert.equal(r.ok, false);
  assert.equal(r.error, 'quota');
  assert.equal(st.mode, 'memory');
  assert.equal(st.load().status, 'ok', '内存里仍能读回');
});

test('存储不可用（null 后端）：直接内存模式', () => {
  const st = Store.createStore(null);
  assert.equal(st.mode, 'memory');
  assert.equal(st.lastError, 'unavailable');
  st.save(makeProject());
  assert.equal(st.load().status, 'ok');
});

test('读取失败：降级为内存模式', () => {
  const st = Store.createStore(fakeBackend({}, { readThrows: true }));
  assert.equal(st.load().status, 'error');
  assert.equal(st.mode, 'memory');
});

test('偏好设置单独保存', () => {
  const st = Store.createStore(fakeBackend());
  assert.deepEqual(st.loadPrefs(), {});
  st.savePrefs({ theme: 'dark', lang: 'en' });
  assert.deepEqual(st.loadPrefs(), { theme: 'dark', lang: 'en' });
});

test('探测 localStorage：抛异常时返回 null', () => {
  assert.equal(Store.detectLocalStorage(null), null);
  assert.equal(
    Store.detectLocalStorage({
      get localStorage() {
        throw new Error('SecurityError');
      }
    }),
    null
  );
  const ok = fakeBackend();
  assert.equal(Store.detectLocalStorage({ localStorage: ok }), ok);
});
