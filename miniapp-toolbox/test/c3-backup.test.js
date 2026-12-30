// C3 备份页逻辑：导出 → 清空 → 导入往返，失败不改现有数据
const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const B = require('../pages/backup/logic');
const { createUsage } = require('../services/usage');

function seed(storage) {
  storage.patchSettings({
    theme: 'dark',
    model: 'hy4',
    rounds: 8,
    customPrompts: [{ id: 'c1', name: '示例公司客服', text: '你是示例公司的客服' }]
  });
  const s = storage.createSession({ title: '张三的周报' }).data;
  storage.saveMessages(s.id, [
    { id: 'm1', role: 'user', content: '帮张三写周报' },
    { id: 'm2', role: 'assistant', content: '好的，李四请看' }
  ]);
  storage.addFav({ type: 'prompt', content: '示例提示词' });
  storage.addGallery({ prompt: '示例公司海报', path: '/tmp/a.png' });
  storage.pushRecent({ key: 'copy:weekly', type: 'copy', title: '周报', path: '/pages/copy/editor/index?id=weekly' });
  storage.setDraft('chat', '没发出去的话');
  createUsage(storage).record({ model: 'hy4', promptTokens: 5, completionTokens: 6 });
}

test('备份往返：导出 → 清空 → 导入，数据一致，图片路径不进备份', () => {
  const a = memory();
  seed(a.storage);
  const out = B.buildExport(a.storage, { appVersion: '0.1.0', now: 1700000000000 });
  assert.ok(!out.text.includes('/tmp/a.png'), '备份不含图片文件路径');
  assert.match(out.sizeText, /B$/);

  const b = memory(); // 全新环境相当于清空后
  const parsed = B.parseImport(out.text);
  assert.ok(parsed.ok);
  assert.deepStrictEqual(
    [parsed.summary.sessions, parsed.summary.messages, parsed.summary.favs, parsed.summary.gallery],
    [1, 2, 1, 1]
  );
  assert.ok(B.runImport(b.storage, parsed.backup).ok);
  assert.strictEqual(b.storage.getSettings().theme, 'dark');
  assert.strictEqual(b.storage.getSettings().customPrompts.length, 1);
  assert.strictEqual(b.storage.listSessions()[0].title, '张三的周报');
  assert.strictEqual(b.storage.getMessages(b.storage.listSessions()[0].id).length, 2);
  assert.strictEqual(b.storage.listFavs()[0].content, '示例提示词');
  assert.strictEqual(b.storage.listGallery()[0].missingFile, true);
  assert.strictEqual(b.storage.getDraft('chat'), '没发出去的话');
  assert.strictEqual(b.storage.get('usage', null).total.calls, 1);
  // 再导出一次，内容与第一次一致（除导出时间）
  const again = JSON.parse(B.buildExport(b.storage, { appVersion: '0.1.0', now: 1700000000000 }).text);
  const first = JSON.parse(out.text);
  assert.deepStrictEqual(again.data.sessions, first.data.sessions);
  assert.deepStrictEqual(again.data.favs, first.data.favs);
});

test('导入失败不改现有数据：空文本、坏 JSON、错应用、错版本、结构错误', () => {
  const { storage } = memory();
  seed(storage);
  const snapshot = JSON.stringify(
    storage
      .allKeys()
      .sort()
      .map((k) => [k, storage.get(k, null)])
  );
  const good = JSON.parse(B.buildExport(storage).text);
  const bad = [
    '',
    '   ',
    '{不是json',
    '[]',
    JSON.stringify({ app: 'other', schema: 1, data: {} }),
    JSON.stringify(Object.assign({}, good, { schema: 99 })),
    JSON.stringify(Object.assign({}, good, { data: Object.assign({}, good.data, { favs: 'oops' }) })),
    JSON.stringify(Object.assign({}, good, { data: Object.assign({}, good.data, { sessions: [{ id: '../x' }] }) }))
  ];
  bad.forEach((text) => {
    const r = B.parseImport(text);
    assert.strictEqual(r.ok, false, text.slice(0, 30));
    assert.ok(r.error);
  });
  assert.strictEqual(
    JSON.stringify(
      storage
        .allKeys()
        .sort()
        .map((k) => [k, storage.get(k, null)])
    ),
    snapshot
  );
});

test('写入中途失败：回滚到原数据', () => {
  const a = memory();
  seed(a.storage);
  const backup = JSON.parse(B.buildExport(a.storage).text);
  backup.data.favs[0].content = 'x'.repeat(10); // 保持合法，下面用目标环境写失败来触发回滚
  const b = memory();
  b.storage.addFav({ type: 'copy', content: '原有收藏李四' });
  const before = JSON.stringify(b.storage.listFavs());
  let n = 0;
  const realSet = b.adapter.set;
  b.adapter.set = (k, v) => {
    if (++n === 3) throw new Error('quota');
    return realSet(k, v);
  }; // 导入写第 3 个 key 时失败
  const res = B.runImport(b.storage, backup);
  assert.strictEqual(res.ok, false);
  b.adapter.set = realSet;
  assert.strictEqual(JSON.stringify(b.storage.listFavs()), before);
});

test('摘要与确认文案', () => {
  const lines = B.summaryLines({ sessions: 2, messages: 9, favs: 3, gallery: 1, exportedAt: 1700000000000 });
  assert.strictEqual(lines.length, 4);
  assert.match(lines[0], /会话 2 个，消息 9 条/);
  assert.match(B.confirmContent({ sessions: 1, messages: 1, favs: 1, gallery: 0 }), /覆盖现有的全部数据/);
  assert.deepStrictEqual(B.summaryLines(null), []);
});
