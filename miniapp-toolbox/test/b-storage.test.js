const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const { createStorage } = require('../utils/storage');
const { createUsage } = require('../services/usage');

test('会话与消息上限', () => {
  const { storage } = memory();
  const s = storage.createSession({}).data;
  const msgs = Array.from({ length: 205 }, (_, i) => ({ id: String(i), role: 'user', content: 'm' + i, ts: i }));
  const res = storage.saveMessages(s.id, msgs);
  assert.strictEqual(res.trimmed, 5);
  assert.strictEqual(storage.getMessages(s.id)[0].content, 'm5');
  assert.strictEqual(storage.listSessions()[0].count, 200);
  for (let i = 1; i < 50; i++) assert.ok(storage.createSession({}).ok);
  assert.strictEqual(storage.createSession({}).code, 'E_LIMIT');
  storage.deleteSession(s.id);
  assert.deepStrictEqual(storage.getMessages(s.id), []);
});

test('超大内容与写失败', () => {
  const { storage, adapter } = memory();
  assert.strictEqual(storage.set('x', 'a'.repeat(900 * 1024)).code, 'E_TOO_BIG');
  const s = storage.createSession({}).data;
  const big = [1, 2, 3].map((i) => ({ role: 'user', content: 'a'.repeat(400 * 1024), ts: i }));
  assert.strictEqual(storage.saveMessages(s.id, big).trimmed, 2);
  const failing = createStorage(
    Object.assign({}, adapter, {
      set: () => {
        throw new Error('full');
      }
    })
  );
  assert.strictEqual(failing.addFav({ type: 'reply', content: 'x' }).code, 'E_STORAGE');
});

test('收藏、画廊、最近使用、清理', () => {
  const { storage } = memory();
  assert.ok(storage.addFav({ type: 'prompt', content: '示例' }).ok);
  assert.strictEqual(storage.addFav({ type: 'prompt', content: ' 示例 ' }).code, 'E_DUP');
  assert.strictEqual(storage.addFav({ type: 'prompt', content: ' ' }).code, 'E_EMPTY');
  let last;
  for (let i = 0; i < 101; i++) last = storage.addGallery({ prompt: 'p' + i, path: 'wxfile://' + i });
  assert.strictEqual(last.dropped.length, 1);
  assert.strictEqual(last.dropped[0].prompt, 'p0');
  assert.strictEqual(storage.listGallery().length, 100);
  storage.pushRecent({ key: 'a', type: 'tool', title: 'A', path: '/a' });
  storage.pushRecent({ key: 'a', type: 'tool', title: 'A', path: '/a' });
  assert.strictEqual(storage.listRecent().length, 1);
  storage.removeRecent('a');
  assert.strictEqual(storage.listRecent().length, 0);
  storage.patchSettings({ theme: 'dark' });
  storage.clear('all-data');
  assert.strictEqual(storage.listGallery().length, 0);
  assert.strictEqual(storage.getSettings().theme, 'dark');
});

test('用量', () => {
  const { storage } = memory();
  const usage = createUsage(storage);
  usage.record({ model: 'hy4', promptTokens: 3, completionTokens: 4, estimated: true });
  usage.record({ model: 'hy-image-v3.5-preview', kind: 'image' });
  const s = usage.summary();
  assert.strictEqual(s.total.tokens, 7);
  assert.strictEqual(s.total.images, 1);
  assert.strictEqual(s.total.calls, 2);
  assert.strictEqual(s.byModel.length, 2);
  usage.reset();
  assert.strictEqual(usage.summary().total.calls, 0);
});

test('removeRecent 只删指定项，写返回统一为 {ok,data?,code?}', () => {
  const { storage } = memory();
  storage.pushRecent({ key: 'a', type: 'tool', title: 'A', path: '/a' });
  storage.pushRecent({ key: 'b', type: 'tool', title: 'B', path: '/b' });
  assert.ok(storage.removeRecent('a').ok);
  assert.deepStrictEqual(
    storage.listRecent().map((x) => x.key),
    ['b']
  );
  const fav = storage.addFav({ type: 'prompt', content: 'x' });
  assert.ok(fav.ok && fav.data.id.startsWith('f_'));
  const dup = storage.addFav({ type: 'prompt', content: 'x' });
  assert.deepStrictEqual([dup.ok, dup.code], [false, 'E_DUP']);
  const s = storage.createSession({});
  assert.ok(s.ok && s.data.id.startsWith('s_'));
});

test('第 51 个会话返回 E_LIMIT 且不删旧会话', () => {
  const { storage } = memory();
  for (let i = 0; i < 50; i++) assert.ok(storage.createSession({}).ok);
  const r = storage.createSession({});
  assert.deepStrictEqual([r.ok, r.code], [false, 'E_LIMIT']);
  assert.strictEqual(storage.listSessions().length, 50);
});

test('收藏满 300 返回 E_LIMIT', () => {
  const { storage } = memory();
  for (let i = 0; i < 300; i++) assert.ok(storage.addFav({ type: 'reply', content: 'c' + i }).ok);
  assert.strictEqual(storage.addFav({ type: 'reply', content: 'more' }).code, 'E_LIMIT');
});
