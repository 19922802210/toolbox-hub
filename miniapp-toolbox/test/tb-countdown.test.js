// 综合工具箱 · 倒数日（纯函数：天数、每年重复、存储结构、增删改、置顶）
const test = require('node:test');
const assert = require('node:assert');
const L = require('../pages/tools/countdown/logic');

const item = (id, title, date, extra = {}) =>
  Object.assign({ id, title, date, repeat: 'none', pinned: false, createdAt: 1, updatedAt: 1 }, extra);

test('距今天数：未来、今天、已过（按日历日，与时区和夏令时无关）', () => {
  assert.deepStrictEqual(L.status(item('cd_1', 'a', '2027-01-11'), '2026-12-30'), {
    kind: 'future',
    days: 12,
    next: '2027-01-11',
    nth: 0,
    since: 0
  });
  assert.strictEqual(L.status(item('cd_1', 'a', '2026-12-30'), '2026-12-30').kind, 'today');
  const past = L.status(item('cd_1', 'a', '2023-03-01'), '2026-12-30');
  assert.strictEqual(past.kind, 'past');
  assert.strictEqual(past.days, 1400);
  assert.strictEqual(past.since, 1400);
  assert.strictEqual(L.status(item('cd_1', 'a', '2026-02-30'), '2026-12-30'), null, '不存在的日期');
  assert.strictEqual(L.status(item('cd_1', 'a', '2026-12-31'), 'bad'), null);
});

test('每年重复：下一次的日期、第几周年、今年已过就到明年、2 月 29 日', () => {
  const birthday = item('cd_1', '张三生日', '1990-12-30', { repeat: 'yearly' });
  const today = L.status(birthday, '2026-12-30');
  assert.strictEqual(today.kind, 'today');
  assert.strictEqual(today.nth, 36);
  const after = L.status(birthday, '2026-12-31');
  assert.strictEqual(after.kind, 'future');
  assert.strictEqual(after.next, '2027-12-30');
  assert.strictEqual(after.days, 364);
  assert.strictEqual(after.nth, 37);
  // 2 月 29 日：平年按 2 月 28 日，闰年按 2 月 29 日
  const leap = item('cd_2', '闰日', '2024-02-29', { repeat: 'yearly' });
  assert.strictEqual(L.status(leap, '2027-01-01').next, '2027-02-28');
  assert.strictEqual(L.status(leap, '2028-01-01').next, '2028-02-29');
  // 原始日期还没到：就是第一次，不算周年
  const first = L.status(item('cd_3', '开业', '2027-03-01', { repeat: 'yearly' }), '2026-12-30');
  assert.deepStrictEqual([first.kind, first.next, first.nth, first.since], ['future', '2027-03-01', 0, 0]);
});

test('规整：空值、旧版数组、非法条目、重复 id、置顶超过 3 条、最多 50 条', () => {
  assert.deepStrictEqual(L.normalize(null), { v: 1, items: [] });
  assert.deepStrictEqual(L.normalize('坏数据'), { v: 1, items: [] });
  const legacy = L.normalize([item('cd_a', '旧数据', '2027-01-01')]);
  assert.strictEqual(legacy.v, 1);
  assert.strictEqual(legacy.items.length, 1, '早期直接存数组的数据迁移成 {v, items}');
  const raw = {
    v: 1,
    items: [
      item('cd_1', 'A', '2027-01-01', { pinned: true }),
      item('cd_1', '重复', '2027-01-02'),
      item('bad id', 'B', '2027-01-01'),
      item('cd_2', '', '2027-01-01'),
      item('cd_3', 'C', '2027-13-01'),
      item('cd_4', 'D', '2027-01-04', { pinned: true }),
      item('cd_5', 'E', '2027-01-05', { pinned: true }),
      item('cd_6', 'F', '2027-01-06', { pinned: true }),
      item('cd_7', 'G', '2027-01-07', { repeat: 'weekly' })
    ]
  };
  const s = L.normalize(raw);
  assert.deepStrictEqual(
    s.items.map((x) => x.id),
    ['cd_1', 'cd_4', 'cd_5', 'cd_6']
  );
  assert.strictEqual(s.items.filter((x) => x.pinned).length, 3);
  assert.strictEqual(s.items.find((x) => x.id === 'cd_6').pinned, false, '第 4 个置顶被取消');
  const many = { v: 1, items: Array.from({ length: 60 }, (_, i) => item('cd_' + i, 'x' + i, '2027-01-01')) };
  assert.strictEqual(L.normalize(many).items.length, 50);
});

test('备份校验：缺少（旧备份）合法；结构不对、超过 50 条、重复 id 不合法', () => {
  assert.strictEqual(L.validateStore(undefined), '');
  assert.strictEqual(L.validateStore(null), '');
  assert.strictEqual(L.validateStore({ v: 1, items: [item('cd_1', 'A', '2027-01-01')] }), '');
  for (const bad of [
    [],
    'x',
    { v: 2, items: [] },
    { v: 1, items: 'x' },
    { v: 1, items: [item('cd_1', 'A', '2027-01-01'), item('cd_1', 'B', '2027-01-02')] },
    { v: 1, items: [item('cd_1', 'A'.repeat(21), '2027-01-01')] },
    { v: 1, items: Array.from({ length: 51 }, (_, i) => item('cd_' + i, 'x', '2027-01-01')) }
  ]) {
    assert.ok(L.validateStore(bad), JSON.stringify(bad).slice(0, 40));
  }
});

test('新增、修改、删除：表单校验与上限', () => {
  let s = L.emptyStore();
  const add = (input, id) => L.addItem(s, input, { id, now: 100 });
  assert.strictEqual(add({ title: '  ', date: '2027-01-01' }, 'cd_x').field, 'title');
  assert.strictEqual(add({ title: 'A'.repeat(21), date: '2027-01-01' }, 'cd_x').field, 'title');
  assert.strictEqual(add({ title: '张三生日', date: '' }, 'cd_x').field, 'date');
  assert.strictEqual(add({ title: '张三生日', date: '1899-12-31' }, 'cd_x').field, 'date');
  const r = add({ title: ' 张三生日 ', date: '1990-12-30', repeat: 'yearly', pinned: true }, 'cd_1');
  assert.ok(r.ok);
  assert.deepStrictEqual(r.item, {
    id: 'cd_1',
    title: '张三生日',
    date: '1990-12-30',
    repeat: 'yearly',
    pinned: true,
    createdAt: 100,
    updatedAt: 100
  });
  s = r.store;
  const u = L.updateItem(s, 'cd_1', { title: '李四生日', date: '1991-01-02', repeat: 'none' }, { now: 200 });
  assert.ok(u.ok);
  assert.deepStrictEqual(
    [u.item.title, u.item.repeat, u.item.pinned, u.item.createdAt, u.item.updatedAt],
    ['李四生日', 'none', false, 100, 200]
  );
  assert.strictEqual(L.updateItem(s, 'cd_nope', { title: 'x', date: '2027-01-01' }).ok, false);
  assert.strictEqual(L.removeItem(u.store, 'cd_nope').ok, false);
  assert.deepStrictEqual(L.removeItem(u.store, 'cd_1').store.items, []);
  // 满 50 条
  const full = { v: 1, items: Array.from({ length: 50 }, (_, i) => item('cd_' + i, 'x', '2027-01-01')) };
  const over = L.addItem(full, { title: 'y', date: '2027-01-01' }, { id: 'cd_new' });
  assert.strictEqual(over.ok, false);
  assert.match(over.message, /50/);
});

test('置顶到首页：最多 3 条，超出时提示；可取消', () => {
  let s = { v: 1, items: ['a', 'b', 'c', 'd'].map((x, i) => item('cd_' + x, x, '2027-01-0' + (i + 1))) };
  for (const id of ['cd_a', 'cd_b', 'cd_c']) {
    const r = L.togglePin(s, id);
    assert.ok(r.ok && r.pinned);
    s = r.store;
  }
  const fourth = L.togglePin(s, 'cd_d');
  assert.strictEqual(fourth.ok, false);
  assert.match(fourth.message, /3/);
  assert.strictEqual(L.addItem(s, { title: 'e', date: '2027-02-01', pinned: true }, { id: 'cd_e' }).field, 'pinned');
  const off = L.togglePin(s, 'cd_a');
  assert.ok(off.ok);
  assert.strictEqual(off.pinned, false);
  assert.ok(L.togglePin(off.store, 'cd_d').ok);
  assert.strictEqual(L.togglePin(s, 'cd_nope').ok, false);
});

test('列表排序与文案：今天 → 未来（近的在前）→ 已过；首页卡片只取置顶；复制文字', () => {
  const s = {
    v: 1,
    items: [
      item('cd_1', '入职', '2023-03-01', { createdAt: 1 }),
      item('cd_2', '项目截止', '2027-01-20', { pinned: true, createdAt: 2 }),
      item('cd_3', '周年庆', '2027-01-11', { repeat: 'yearly', pinned: true, createdAt: 3 }),
      item('cd_4', '张三生日', '1990-12-30', { repeat: 'yearly', pinned: true, createdAt: 4 }),
      item('cd_5', '上周会议', '2026-12-25', { createdAt: 5 })
    ]
  };
  const rows = L.rows(s, '2026-12-30');
  assert.deepStrictEqual(
    rows.map((x) => x.id),
    ['cd_4', 'cd_3', 'cd_2', 'cd_5', 'cd_1']
  );
  assert.deepStrictEqual(
    rows.map((x) => x.label),
    ['就是今天', '还有', '还有', '已过', '已过']
  );
  assert.strictEqual(rows[0].sub, '2026-12-30 · 第 36 周年 · 已过 13149 天');
  assert.strictEqual(rows[1].sub, '2027-01-11 · 每年');
  assert.strictEqual(rows[2].copy, '项目截止：还有 21 天（2027-01-20）');
  assert.strictEqual(rows[3].copy, '上周会议：已过 5 天（2026-12-25）');
  assert.strictEqual(rows[0].copy, '张三生日：就是今天（2026-12-30 · 第 36 周年 · 已过 13149 天）');
  const cards = L.homeCards(s, '2026-12-30');
  assert.deepStrictEqual(
    cards.map((x) => x.id),
    ['cd_4', 'cd_3', 'cd_2']
  );
  const [id1, id2] = [L.newId(1), L.newId(1)];
  assert.notStrictEqual(id1, id2, 'id 不重复');
  assert.match(L.newId(Date.now()), /^cd_[a-z0-9_]+$/);
  assert.match(L.todayText(new Date(2026, 0, 5)), /^2026-01-05$/);
});
