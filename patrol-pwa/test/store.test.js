'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Store = require('../js/core/store.js');
const contract = require('./contract/store-contract.js');

test('MemoryStore 满足存储接口契约（同一份契约在 e2e 里验证 IndexedDB 实现）', async () => {
  const passed = await contract.run(new Store.MemoryStore());
  assert.equal(passed.length, 7);
});

test('SCHEMA：每个仓库有主键，索引名不重复；基础 / 记录仓库都在 SCHEMA 里', () => {
  for (const [name, def] of Object.entries(Store.SCHEMA)) {
    assert.ok(def.keyPath, name);
    const names = def.indexes.map((i) => i.name);
    assert.equal(new Set(names).size, names.length, name);
  }
  for (const s of Store.BASE_STORES.concat(Store.RECORD_STORES)) assert.ok(Store.SCHEMA[s], s);
  assert.equal(Store.SCHEMA_VERSION, 1);
  assert.equal(Store.DB_NAME, 'patrol-pwa');
});

test('MemoryStore 错误：未知仓库 / 无效主键 / 函数值 / 未知索引', async () => {
  const s = new Store.MemoryStore();
  await assert.rejects(s.get('nope', 1), { name: 'NotFoundError' });
  await assert.rejects(s.put('areas', { name: 'x' }), { name: 'DataError' });
  await assert.rejects(s.put('areas', { id: 'a', fn: () => 1 }), { name: 'DataCloneError' });
  await assert.rejects(s.getAllByIndex('areas', 'nope'), { name: 'NotFoundError' });
  await assert.rejects(s.batch([{ op: 'zap', store: 'areas' }]), { name: 'DataError' });
});

test('MemoryStore 模拟写入失败（例如存储写满）：失败的批量不留痕迹', async () => {
  const s = new Store.MemoryStore();
  await s.put('areas', { id: 'a', name: 'x' });
  s.failNextWrite = 'QuotaExceededError';
  await assert.rejects(s.batch([{ op: 'put', store: 'areas', value: { id: 'b', name: 'y' } }]), {
    name: 'QuotaExceededError'
  });
  assert.equal(await s.count('areas'), 1);
  await s.put('areas', { id: 'b', name: 'y' });
  assert.equal(await s.count('areas'), 2, '只失败一次');
});

test('clone：深拷贝普通对象，Blob 保持引用，Date / TypedArray 复制', () => {
  const blob = new Blob(['x']);
  const src = { a: [1, { b: 2 }], blob, d: new Date(5), u: new Uint8Array([1, 2]) };
  const c = Store.clone(src);
  assert.notEqual(c.a, src.a);
  assert.deepEqual(c.a, src.a);
  assert.equal(c.blob, blob);
  assert.equal(c.d.getTime(), 5);
  assert.notEqual(c.u, src.u);
  assert.deepEqual(Array.from(c.u), [1, 2]);
  assert.equal(Store.validKey('x'), true);
  assert.equal(Store.validKey(null), false);
  assert.equal(Store.validKey(NaN), false);
});
