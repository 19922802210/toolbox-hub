'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const StoreCore = require('../js/core/store-core.js');
const Project = require('../js/core/project.js');
const Templates = require('../js/core/templates.js');

/** 带容量上限的假 localStorage：超出时抛 QuotaExceededError */
function fakeKv(limitChars) {
  const m = new Map();
  const size = () => Array.from(m.entries()).reduce((s, [k, v]) => s + k.length + v.length, 0);
  return {
    map: m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      const old = m.get(k);
      m.set(k, String(v));
      if (limitChars && size() > limitChars) {
        if (old === undefined) m.delete(k);
        else m.set(k, old);
        const e = new Error('quota');
        e.name = 'QuotaExceededError';
        throw e;
      }
    },
    removeItem: (k) => m.delete(k),
    key: (i) => Array.from(m.keys())[i] || null,
    get length() {
      return m.size;
    }
  };
}

function fakeBlobs() {
  const stores = { projects: new Map(), thumbs: new Map() };
  return {
    stores,
    get: async (s, k) => (stores[s].has(k) ? stores[s].get(k) : null),
    put: async (s, k, v) => void stores[s].set(k, v),
    del: async (s, k) => void stores[s].delete(k),
    clear: async (s) => void stores[s].clear()
  };
}

function project(name, t) {
  const { doc, palette } = Templates.instantiate('wordmark', { lang: 'zh', brand: name });
  return Project.createProject({ name, doc, palette, now: t });
}

test('保存、列表（按更新时间倒序）、读取、删除', async () => {
  const kv = fakeKv();
  const store = StoreCore.createStore({ kv });
  const st = await store.init();
  assert.equal(st.persistent, true);
  const a = project('示例甲', Date.UTC(2026, 0, 1));
  const b = project('示例乙', Date.UTC(2026, 0, 2));
  assert.deepEqual((await store.save(a)).where, 'ls');
  await store.save(b);
  assert.deepEqual(
    store.list().map((x) => x.name),
    ['示例乙', '示例甲']
  );
  assert.equal(store.entry(a.id).size, '1200×400');
  const r = await store.load(a.id);
  assert.equal(r.ok, true);
  assert.deepEqual(r.project, a);
  await store.remove(a.id);
  assert.equal(store.list().length, 1);
  assert.equal((await store.load(a.id)).code, 'missing');
  // 重新打开：索引持久化
  const again = StoreCore.createStore({ kv });
  await again.init();
  assert.deepEqual(
    again.list().map((x) => x.id),
    [b.id]
  );
});

test('localStorage 写满时项目改存 IndexedDB，读取仍正常', async () => {
  // 示例项目约 2 KB：上限 1200 字符时正文写不进 localStorage，但索引（约 300 字符）写得进
  const kv = fakeKv(1200);
  const blobs = fakeBlobs();
  const store = StoreCore.createStore({ kv, blobs });
  await store.init();
  const p = project('示例大项目', Date.UTC(2026, 0, 3));
  const r = await store.save(p);
  assert.equal(r.where, 'idb');
  assert.ok(blobs.stores.projects.has(p.id));
  assert.equal(kv.getItem(StoreCore.KEYS.project(p.id)), null);
  assert.equal(store.entry(p.id).where, 'idb');
  assert.deepEqual((await store.load(p.id)).project, p);
});

test('两处都写不下时抛出 quota 错误', async () => {
  const kv = fakeKv(1200);
  const store = StoreCore.createStore({ kv });
  await store.init();
  await assert.rejects(store.save(project('示例', 1)), (e) => e.code === 'quota');
});

test('缩略图：有 IndexedDB 存 IndexedDB，否则小图存 localStorage，大图不存', async () => {
  const blobs = fakeBlobs();
  const s1 = StoreCore.createStore({ kv: fakeKv(), blobs });
  await s1.init();
  assert.equal(await s1.saveThumb('p1', 'data:image/png;base64,AAAA'), 'idb');
  assert.equal(await s1.loadThumb('p1'), 'data:image/png;base64,AAAA');
  const s2 = StoreCore.createStore({ kv: fakeKv() });
  await s2.init();
  assert.equal(await s2.saveThumb('p1', 'data:x'), 'ls');
  assert.equal(await s2.saveThumb('p2', 'x'.repeat(100000)), null);
  assert.equal(await s2.loadThumb('p1'), 'data:x');
});

test('索引损坏：原文复制到备份键，按项目键重建，不丢项目', async () => {
  const kv = fakeKv();
  const s1 = StoreCore.createStore({ kv, now: () => 42 });
  await s1.init();
  const a = project('示例甲', Date.UTC(2026, 0, 1));
  await s1.save(a);
  kv.setItem(StoreCore.KEYS.index, '{broken');
  const s2 = StoreCore.createStore({ kv, now: () => 42 });
  const st = await s2.init();
  const prob = st.problems.find((p) => p.code === 'indexRebuilt');
  assert.ok(prob);
  assert.equal(prob.count, 1);
  assert.equal(kv.getItem(prob.backupKey), '{broken');
  assert.equal(s2.list()[0].id, a.id);
  assert.equal((await s2.load(a.id)).ok, true);
});

test('项目正文损坏：不删除，返回原文供用户导出', async () => {
  const kv = fakeKv();
  const s = StoreCore.createStore({ kv });
  await s.init();
  const a = project('示例甲', 1);
  await s.save(a);
  kv.setItem(StoreCore.KEYS.project(a.id), '{"oops"');
  const r = await s.load(a.id);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'corrupt');
  assert.equal(r.raw, '{"oops"');
  assert.equal(kv.getItem(StoreCore.KEYS.project(a.id)), '{"oops"', '原文保留');
});

test('元数据：默认设置、合并更新、非法值丢弃、旧版本迁移、损坏时保留原文', async () => {
  const kv = fakeKv();
  const s = StoreCore.createStore({ kv });
  await s.init();
  assert.deepEqual(s.getMeta().settings, StoreCore.DEFAULT_SETTINGS);
  s.setMeta({ settings: { theme: 'dark', gridSize: 7, lang: 'en' }, tourDone: true, lastProjectId: 'p1' });
  const m = s.getMeta();
  assert.equal(m.settings.theme, 'dark');
  assert.equal(m.settings.gridSize, 16, '非法网格大小保持默认');
  assert.equal(m.settings.lang, 'en');
  assert.equal(m.tourDone, true);
  // v0：设置平铺在根上
  const kv2 = fakeKv();
  kv2.setItem(StoreCore.KEYS.meta, JSON.stringify({ theme: 'light', tourDone: true }));
  const s2 = StoreCore.createStore({ kv: kv2 });
  await s2.init();
  assert.equal(s2.getMeta().settings.theme, 'light');
  assert.equal(JSON.parse(kv2.getItem(StoreCore.KEYS.meta)).v, 1, '迁移后写回新格式');
  // 损坏
  const kv3 = fakeKv();
  kv3.setItem(StoreCore.KEYS.meta, 'nope{');
  const s3 = StoreCore.createStore({ kv: kv3, now: () => 7 });
  const st = await s3.init();
  const prob = st.problems.find((p) => p.code === 'metaCorrupt');
  assert.equal(kv3.getItem(prob.backupKey), 'nope{');
});

test('旧版索引（纯数组）迁移', async () => {
  const kv = fakeKv();
  kv.setItem(StoreCore.KEYS.index, JSON.stringify([{ id: 'p1', name: '旧项目' }, { id: '../bad' }]));
  const s = StoreCore.createStore({ kv });
  await s.init();
  assert.deepEqual(
    s.list().map((x) => x.id),
    ['p1']
  );
  assert.equal(JSON.parse(kv.getItem(StoreCore.KEYS.index)).v, 1);
});

test('localStorage 不可用时进入内存模式', async () => {
  const broken = {
    getItem() {
      throw new Error('denied');
    },
    setItem() {
      throw new Error('denied');
    },
    removeItem() {},
    key: () => null,
    length: 0
  };
  const s = StoreCore.createStore({ kv: broken });
  const st = await s.init();
  assert.equal(st.persistent, false);
  assert.ok(st.problems.some((p) => p.code === 'memoryMode'));
  await s.save(project('示例', 1));
  assert.equal(s.list().length, 1);
});

test('清空全部数据只删本模块的键', async () => {
  const kv = fakeKv();
  kv.setItem('other-app', 'keep');
  const blobs = fakeBlobs();
  const s = StoreCore.createStore({ kv, blobs });
  await s.init();
  await s.save(project('示例', 1));
  await s.saveThumb('x', 'data:');
  assert.ok(Object.keys(s.rawDump()).length >= 2);
  await s.clearAll();
  assert.equal(s.list().length, 0);
  assert.equal(kv.getItem('other-app'), 'keep');
  assert.deepEqual(Object.keys(s.rawDump()), []);
  assert.equal(blobs.stores.thumbs.size, 0);
});

test('isQuotaError 识别各浏览器的写满错误', () => {
  assert.ok(StoreCore.isQuotaError({ name: 'QuotaExceededError' }));
  assert.ok(StoreCore.isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }));
  assert.ok(StoreCore.isQuotaError({ code: 22 }));
  assert.ok(!StoreCore.isQuotaError(new Error('x')));
});
