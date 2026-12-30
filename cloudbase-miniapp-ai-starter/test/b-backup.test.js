const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const { createStorage } = require('../utils/storage');
const backup = require('../utils/backup');

function filled() {
  const ctx = memory();
  const s = ctx.storage.createSession({ title: '张三' }).data;
  ctx.storage.saveMessages(s.id, [{ role: 'user', content: '你好', ts: 1 }]);
  ctx.storage.addFav({ type: 'copy', content: '示例公司' });
  ctx.storage.addGallery({ prompt: 'p', path: 'wxfile://1' });
  ctx.storage.setDraft('copy:weekly', { a: '1' });
  return ctx;
}

test('备份往返', () => {
  const src = filled();
  const data = JSON.parse(JSON.stringify(backup.buildBackup(src.storage)));
  assert.strictEqual(data.data.gallery[0].path, undefined);
  assert.strictEqual(data.data.gallery[0].missingFile, true);
  const dst = memory();
  assert.deepStrictEqual(backup.applyBackup(dst.storage, data), { ok: true });
  assert.strictEqual(dst.storage.listSessions()[0].title, '张三');
  assert.strictEqual(dst.storage.getDraft('copy:weekly').a, '1');
  assert.strictEqual(dst.storage.listFavs().length, 1);
  // 同机导入保留本地图片路径
  backup.applyBackup(src.storage, data);
  assert.strictEqual(src.storage.listGallery()[0].path, 'wxfile://1');
});

test('备份校验与回滚', () => {
  const src = filled();
  const good = backup.buildBackup(src.storage);
  for (const bad of [
    null,
    {},
    { app: 'x', data: {} },
    Object.assign({}, good, { schema: 9 }),
    Object.assign({}, good, { data: Object.assign({}, good.data, { sessions: [null] }) })
  ]) {
    assert.strictEqual(backup.validateBackup(bad).ok, false);
  }
  const dst = filled();
  const before = JSON.stringify([...dst.map].sort());
  let n = 0;
  const broken = createStorage(
    Object.assign({}, dst.adapter, {
      set: (k, v) => {
        if (++n === 3) throw new Error('full');
        dst.adapter.set(k, v);
      }
    })
  );
  assert.strictEqual(backup.applyBackup(broken, good).ok, false);
  assert.strictEqual(JSON.stringify([...dst.map].sort()), before);
});

test('备份校验：损坏、超大、字段类型错误', () => {
  const good = backup.buildBackup(filled().storage);
  assert.ok(backup.validateBackup(good).ok);
  assert.strictEqual(backup.validateBackup(good).summary.sessions, 1);
  const big = JSON.parse(JSON.stringify(good));
  big.data.favs = [{ id: 'f_1', type: 'reply', content: 'a'.repeat(5 * 1024 * 1024) }];
  assert.strictEqual(backup.validateBackup(big).ok, false);
  const wrong = JSON.parse(JSON.stringify(good));
  wrong.data.favs = 'x';
  assert.strictEqual(backup.validateBackup(wrong).ok, false);
  assert.strictEqual(backup.applyBackup(memory().storage, { app: 'x' }).ok, false);
});

test('导出到文件：不支持分享时返回 ok:false 供页面改用复制', async () => {
  global.wx = {};
  try {
    const r = await backup.exportToFile({ exportedAt: 1 });
    assert.strictEqual(r.ok, false);
  } finally {
    delete global.wx;
  }
});
