// C3 设置页与用量页逻辑：clear 范围、模型行、用量整形
const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const S = require('../pages/settings/logic');
const U = require('../pages/usage/logic');
const { createUsage } = require('../services/usage');

function seed(storage) {
  storage.patchSettings({ theme: 'dark', rounds: 9 });
  const s = storage.createSession({ title: '张三的对话' }).data;
  storage.saveMessages(s.id, [{ id: 'm1', role: 'user', content: '你好' }]);
  storage.addFav({ type: 'prompt', content: '示例提示词' });
  storage.addGallery({ prompt: '示例公司海报', path: '/tmp/a.png' });
  storage.pushRecent({ key: 'copy:weekly', type: 'copy', title: '周报', path: '/p' });
  storage.setDraft('chat', '没发出去的话');
  createUsage(storage).record({ model: 'hy4-flash', promptTokens: 3, completionTokens: 4 });
}

test('清空范围：每项只清自己的数据，设置始终保留', () => {
  const cases = {
    chat: ['sessions'],
    gallery: ['gallery'],
    usage: ['usage'],
    favs: ['favs'],
    cache: ['recent', 'draft:chat']
  };
  Object.keys(cases).forEach((key) => {
    const { storage } = memory();
    seed(storage);
    const before = storage.allKeys();
    const res = S.runClear(storage, key, () => {});
    assert.ok(res.ok, key);
    const after = storage.allKeys();
    cases[key].forEach((k) => assert.ok(!after.includes(k), `${key} 应清掉 ${k}`));
    assert.ok(after.includes('settings'), key + ' 不能清设置');
    assert.strictEqual(storage.getSettings().theme, 'dark');
    // 没有声明的 key 必须原样保留
    const untouched = before.filter((k) => !cases[key].includes(k) && !(key === 'chat' && k.startsWith('s:')));
    untouched.forEach((k) => assert.ok(after.includes(k), `${key} 不应清掉 ${k}`));
  });
});

test('清空画廊：先删图片文件再清记录；未知项不动数据', () => {
  const { storage } = memory();
  seed(storage);
  const removed = [];
  assert.ok(S.runClear(storage, 'gallery', (p) => removed.push(p)).ok);
  assert.deepStrictEqual(removed, ['/tmp/a.png']);
  assert.strictEqual(storage.listGallery().length, 0);
  assert.strictEqual(S.runClear(storage, 'nope').ok, false);
  assert.strictEqual(storage.listFavs().length, 1);
});

test('模型行：按期次置灰不可选并写明原因', () => {
  const at = (iso) => Date.parse(iso + 'T00:00:00+08:00');
  const normal = S.modelRows('hy4', at('2026-11-01'));
  assert.strictEqual(normal.length, 5);
  assert.deepStrictEqual(
    normal.filter((m) => m.selected).map((m) => m.id),
    ['hy4']
  );
  assert.deepStrictEqual(
    normal.filter((m) => m.disabled).map((m) => m.id),
    ['deepseek-v4.1-flash-1214']
  );
  assert.strictEqual(normal.find((m) => m.id === 'deepseek-v4.1-flash-1214').note, '2027年1月1日 起可用');
  const soon = S.modelRows('hy4-flash', at('2026-12-28'));
  assert.strictEqual(soon.find((m) => m.id === 'deepseek-v4.1-flash').note, '2027年1月1日 起不再使用赠送额度');
  const mid = S.modelRows('deepseek-v4.1-flash', at('2027-01-05'));
  assert.strictEqual(mid.find((m) => m.id === 'deepseek-v4.1-flash').note, '已不在赠送额度内，不可选');
  assert.ok(!mid.some((m) => m.selected), '已选模型不可用时不显示为选中');
  const late = S.modelRows('deepseek-v4.1-flash', at('2027-01-23'));
  const old = late.filter((m) => /^deepseek-v4\.1-flash(-1017)?$/.test(m.id));
  assert.ok(old.every((m) => m.disabled && !m.selected && m.note === '已下线，不可选'));
  assert.ok(late.filter((m) => m.id.startsWith('hy') || m.id.endsWith('1214')).every((m) => !m.disabled));
});

test('数值范围与主题行', () => {
  assert.strictEqual(S.clampRounds(0), 1);
  assert.strictEqual(S.clampRounds(99), 20);
  assert.strictEqual(S.clampRounds('x'), 6);
  assert.strictEqual(S.clampTemperature(1.5), 1);
  assert.strictEqual(S.clampTemperature(0.34), 0.3);
  assert.strictEqual(S.clampTemperature(undefined), 0.7);
  assert.deepStrictEqual(
    S.themeRows('dark')
      .filter((t) => t.selected)
      .map((t) => t.key),
    ['dark']
  );
});

test('设置持久化：patchSettings 后重新读取一致，重置用量后为空', () => {
  const { storage } = memory();
  storage.patchSettings({ model: 'hy4', rounds: 10, temperature: 0.3 });
  const s = storage.getSettings();
  assert.deepStrictEqual([s.model, s.rounds, s.temperature], ['hy4', 10, 0.3]);
  const usage = createUsage(storage);
  usage.record({ model: 'hy4', promptTokens: 10, completionTokens: 20, estimated: true });
  usage.record({ model: 'hy-image-v3.5-preview', kind: 'image' });
  assert.strictEqual(U.shapeSummary(usage.summary()).empty, false);
  usage.reset();
  assert.strictEqual(U.shapeSummary(usage.summary()).empty, true);
});

test('用量整形：按模型、估算标注、生图行', () => {
  const { storage } = memory();
  const usage = createUsage(storage);
  usage.record({ model: 'hy4-flash', promptTokens: 100, completionTokens: 50, estimated: true });
  usage.record({ model: 'hy4-flash', promptTokens: 10, completionTokens: 10 });
  usage.record({ model: 'hy4', promptTokens: 20000, completionTokens: 5000 });
  usage.record({ model: 'hy-image-v3.5-preview', kind: 'image' });
  const v = U.shapeSummary(usage.summary());
  assert.strictEqual(v.total.calls, 4);
  assert.strictEqual(v.total.images, 1);
  assert.strictEqual(v.total.tokens, '2.5 万');
  assert.deepStrictEqual(
    v.rows.map((r) => r.name),
    ['混元 4 Flash', '混元 4', '混元生图']
  );
  assert.match(v.rows[0].estimate, /1 次 Token 为本地估算/);
  assert.match(v.rows[1].estimate, /接口返回的 usage/);
  assert.match(v.rows[2].estimate, /不计 Token/);
  assert.strictEqual(U.shapeSummary(null).empty, true);
});
