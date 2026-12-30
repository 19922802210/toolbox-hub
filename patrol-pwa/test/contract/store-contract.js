/**
 * 存储接口的契约测试：同一组用例既在 Node 里跑 MemoryStore（test/store.test.js），
 * 也在浏览器里跑 IdbStore（scripts/e2e.js 把本文件注入页面执行），保证两种实现行为一致。
 * 浏览器里挂在全局 PatrolStoreContract。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatrolStoreContract = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function check(cond, msg) {
    if (!cond) throw new Error('契约不满足：' + msg);
  }

  async function rejects(promise, name, msg) {
    try {
      await promise;
    } catch (e) {
      check(e && e.name === name, msg + '（期望 ' + name + '，实际 ' + (e && e.name) + '）');
      return;
    }
    check(false, msg + '（没有抛出错误）');
  }

  /**
   * 依次执行全部用例。store 必须是刚打开的空库。
   * @param {object} store
   * @returns {Promise<string[]>} 通过的用例名
   */
  async function run(store) {
    const passed = [];
    const step = async (name, fn) => {
      await fn();
      passed.push(name);
    };

    await step('put / get 往返且是拷贝', async () => {
      const rec = { id: 'a1', name: '地下车库', tags: ['x'] };
      await store.put('areas', rec);
      rec.tags.push('y');
      const got = await store.get('areas', 'a1');
      check(got && got.name === '地下车库', '取回的值');
      check(got.tags.length === 1, '写入后修改原对象不影响已存的值');
      got.name = '改了';
      check((await store.get('areas', 'a1')).name === '地下车库', '修改取回的值不影响库里的值');
      check((await store.get('areas', 'nope')) === undefined, '不存在的键返回 undefined');
    });

    await step('getAll 按主键排序', async () => {
      await store.put('areas', { id: 'a3', name: 'c' });
      await store.put('areas', { id: 'a2', name: 'b' });
      const ids = (await store.getAll('areas')).map((r) => r.id).join(',');
      check(ids === 'a1,a2,a3', '顺序 ' + ids);
      check((await store.count('areas')) === 3, 'count');
    });

    await step('getAllByIndex 闭区间、按索引值排序、跳过空索引值', async () => {
      await store.put('runs', { id: 'r1', startedAt: 30, slotKey: 'k1', status: 'finished' });
      await store.put('runs', { id: 'r2', startedAt: 10, slotKey: null, status: 'active' });
      await store.put('runs', { id: 'r3', startedAt: 20, slotKey: 'k2', status: 'finished' });
      const inRange = (await store.getAllByIndex('runs', 'startedAt', 10, 20)).map((r) => r.id).join(',');
      check(inRange === 'r2,r3', '闭区间 ' + inRange);
      const lowerOnly = (await store.getAllByIndex('runs', 'startedAt', 15)).map((r) => r.id).join(',');
      check(lowerOnly === 'r3,r1', '只给下界 ' + lowerOnly);
      const all = (await store.getAllByIndex('runs', 'startedAt')).length;
      check(all === 3, '不给边界时取全部');
      const bySlot = (await store.getAllByIndex('runs', 'slotKey')).map((r) => r.id).join(',');
      check(bySlot === 'r1,r3', 'slotKey 为 null 的记录不在索引里 ' + bySlot);
      const active = (await store.getAllByIndex('runs', 'status', 'active', 'active')).map((r) => r.id).join(',');
      check(active === 'r2', '等值查询 ' + active);
    });

    await step('唯一索引冲突抛 ConstraintError，且不改动数据', async () => {
      await store.put('points', { id: 'p1', code: 'B1-01', areaId: 'a1' });
      await rejects(store.put('points', { id: 'p2', code: 'B1-01', areaId: 'a1' }), 'ConstraintError', '编码重复');
      check((await store.get('points', 'p2')) === undefined, '冲突的记录没有写入');
      await store.put('points', { id: 'p1', code: 'B1-01', areaId: 'a2' });
      check((await store.get('points', 'p1')).areaId === 'a2', '同一条记录更新自己不算冲突');
    });

    await step('batch 原子：任何一步失败全部回滚', async () => {
      await rejects(
        store.batch([
          { op: 'put', store: 'areas', value: { id: 'a9', name: '新区域' } },
          { op: 'delete', store: 'areas', key: 'a1' },
          { op: 'put', store: 'points', value: { id: 'p3', code: 'B1-01', areaId: 'a1' } }
        ]),
        'ConstraintError',
        '批量里有冲突'
      );
      check((await store.get('areas', 'a9')) === undefined, '前面的写入被回滚');
      check((await store.get('areas', 'a1')) !== undefined, '前面的删除被回滚');
      await store.batch([
        { op: 'put', store: 'areas', value: { id: 'a9', name: '新区域' } },
        { op: 'delete', store: 'areas', key: 'a3' }
      ]);
      check((await store.get('areas', 'a9')).name === '新区域', '成功的批量写入生效');
      check((await store.get('areas', 'a3')) === undefined, '成功的批量删除生效');
    });

    await step('Blob 能存能取', async () => {
      const blob = new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/jpeg' });
      await store.put('photos', { id: 'ph1', blob, mime: 'image/jpeg', size: blob.size, ownerId: 'x', createdAt: 1 });
      const got = await store.get('photos', 'ph1');
      check(got.blob instanceof Blob, '取回的是 Blob');
      check(got.blob.size === 4 && got.blob.type === 'image/jpeg', 'Blob 大小与类型');
      const bytes = new Uint8Array(await got.blob.arrayBuffer());
      check(bytes[3] === 250, 'Blob 内容');
    });

    await step('delete / clear', async () => {
      await store.delete('areas', 'a2');
      check((await store.get('areas', 'a2')) === undefined, 'delete');
      await store.delete('areas', 'not-there');
      await store.clear('runs');
      check((await store.count('runs')) === 0, 'clear');
      await store.batch([{ op: 'clear', store: 'areas' }]);
      check((await store.count('areas')) === 0, 'batch clear');
    });

    return passed;
  }

  return { run };
});
