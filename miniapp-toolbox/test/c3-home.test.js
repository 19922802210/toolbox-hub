// C3 首页与收藏页逻辑：纯函数 + 假 wx 页面流程（Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
const H = require('../pages/home/logic');
const F = require('../pages/favorites/logic');
const { TOOLS } = require('../config/tools');

test('问候：四个时段与日期含星期', () => {
  const at = (h) => H.greetingInfo(new Date(2026, 11, 29, h, 0, 0));
  assert.strictEqual(at(8).greeting, '早上好');
  assert.strictEqual(at(12).greeting, '中午好');
  assert.strictEqual(at(15).greeting, '下午好');
  assert.strictEqual(at(22).greeting, '晚上好');
  assert.strictEqual(at(8).dateText, '2026-12-29 星期二');
});

test('额度概览整形：空数据、万位换算、估算提示', () => {
  const empty = H.overviewFrom(null);
  assert.deepStrictEqual([empty.tokens, empty.images, empty.calls, empty.estimateHint], ['0', 0, 0, '']);
  const o = H.overviewFrom({ total: { calls: 8, tokens: 12345, images: 2, estimatedCalls: 3 } });
  assert.strictEqual(o.tokens, '1.2 万');
  assert.strictEqual(o.images, 2);
  assert.strictEqual(o.calls, 8);
  assert.match(o.estimateHint, /3 次/);
  assert.match(o.note, /本地估算/);
});

test('入口：主入口与 19 个工具路径齐全', () => {
  assert.strictEqual(H.MAIN_ENTRIES.length, 4); // 「我的」只在 tabBar 里
  assert.strictEqual(H.toolEntries().length, TOOLS.length);
  assert.strictEqual(TOOLS.length, 19); // 底座 11 个 + 综合工具箱新增 8 个
});

test('最近使用：去重、倒序、最多 6 条、丢弃无路径项', () => {
  const list = [];
  for (let i = 0; i < 8; i++)
    list.push({ key: 'copy:' + i, type: 'copy', title: '模板' + i, path: '/pages/copy/editor/index?id=' + i, ts: i });
  list.push({ key: 'copy:3', type: 'copy', title: '重复', path: '/x', ts: 100 });
  list.push({ key: 'bad', title: '无路径', ts: 200 });
  const rows = H.recentRows(list);
  assert.strictEqual(rows.length, 6);
  assert.strictEqual(rows[0].key, 'copy:3');
  assert.strictEqual(rows[0].title, '重复');
  assert.ok(!rows.some((r) => r.key === 'bad'));
  assert.strictEqual(new Set(rows.map((r) => r.key)).size, 6);
});

test('收藏提示词入口：只取 prompt 与 image-prompt，目标页正确', () => {
  const favs = [
    { id: 'f1', type: 'prompt', title: '周报', content: '帮张三写周报', ts: 1 },
    { id: 'f2', type: 'image-prompt', title: '海报', content: '示例公司海报', ts: 3 },
    { id: 'f3', type: 'copy', title: '文案', content: '正文', ts: 5 }
  ];
  const rows = H.promptRows(favs);
  assert.deepStrictEqual(
    rows.map((r) => r.id),
    ['f2', 'f1']
  );
  assert.strictEqual(rows[0].target, 'image');
  assert.deepStrictEqual(H.pendingFor(rows[1]), { target: 'chat', text: '帮张三写周报' });
  assert.strictEqual(H.targetPath(rows[0]), '/pages/image/index');
  assert.strictEqual(H.targetPath(rows[1]), '/pages/chat/index');
});

test('收藏页：类型筛选、带入计划、菜单', () => {
  const favs = [
    { id: 'a', type: 'prompt', content: '李四的问题', ts: 1 },
    { id: 'b', type: 'copy', title: '示例公司通知', content: '通知\n正文', ts: 2 }
  ];
  assert.strictEqual(F.toRows(favs, 'all').length, 2);
  const copyRows = F.toRows(favs, 'copy');
  assert.deepStrictEqual(
    copyRows.map((r) => r.id),
    ['b']
  );
  assert.strictEqual(copyRows[0].preview, '通知 正文');
  assert.strictEqual(copyRows[0].canCarry, false);
  assert.deepStrictEqual(
    F.menuItems(copyRows[0]).map((m) => m.key),
    ['copy', 'delete']
  );
  const promptRow = F.toRows(favs, 'prompt')[0];
  assert.deepStrictEqual(
    F.menuItems(promptRow).map((m) => m.key),
    ['copy', 'carry', 'delete']
  );
  assert.deepStrictEqual(F.carryPlan(favs[0]), {
    pending: { target: 'chat', text: '李四的问题' },
    path: '/pages/chat/index'
  });
  assert.strictEqual(F.carryPlan(favs[1]), null);
  assert.strictEqual(F.filterRows('copy').filter((f) => f.selected).length, 1);
});
