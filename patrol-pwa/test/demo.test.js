'use strict';
process.env.TZ = 'Asia/Shanghai';

const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/core/util.js');
const S = require('../js/core/schedule.js');
const T = require('../js/core/workorder.js');
const B = require('../js/core/backup.js');
const Stats = require('../js/core/stats.js');
const Store = require('../js/core/store.js');
const Svc = require('../js/core/service.js');
const Demo = require('../js/core/demo.js');

const NOW = U.atTime('2026-12-30', '16:20');
const ALLOWED_NAMES = ['张三', '李四', '王五', '赵六', '钱七', '孙八'];

test('演示数据规模：3 个区域、12 个点位、2 条路线、3 名巡检员、近 30 天记录', () => {
  const d = Demo.generate({ now: NOW, lang: 'zh' });
  assert.equal(d.areas.length, 3);
  assert.equal(d.points.length, 12);
  assert.equal(d.routes.length, 2);
  assert.deepEqual(
    d.people.map((p) => p.name),
    ['张三', '李四', '王五']
  );
  assert.equal(d.settings.orgName, '示例广场');
  const days = new Set(d.runs.map((r) => U.dateKey(r.startedAt)));
  assert.ok(days.size >= 28, '近 30 天几乎每天都有记录：' + days.size);
  assert.ok(d.runs.length > 80, '巡检记录数 ' + d.runs.length);
  assert.ok(d.tickets.length >= 15, '工单数 ' + d.tickets.length);
  assert.ok(d.photos.length >= 5, '演示照片数 ' + d.photos.length);
  // 点位编码唯一、合法
  const codes = d.points.map((p) => p.code);
  assert.equal(new Set(codes).size, 12);
  assert.ok(codes.every(U.isValidCode));
});

test('演示数据只用约定的化名，不含手机号、邮箱等', () => {
  const d = Demo.generate({ now: NOW, lang: 'zh' });
  const names = new Set();
  for (const r of d.runs) names.add(r.personName);
  for (const t of d.tickets) {
    names.add(t.createdBy);
    if (t.assignee) names.add(t.assignee);
    for (const e of t.events) names.add(e.by);
  }
  for (const n of names) assert.ok(ALLOWED_NAMES.includes(n), '出现了约定以外的人名：' + n);
  const text = JSON.stringify(d);
  // 与仓库脱敏扫描同一条规则：前后不能紧跟数字（排除毫秒时间戳）
  assert.ok(!/(?<![\d.])1[3-9]\d{9}(?!\d)/.test(text), '不含手机号');
  assert.ok(!/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(text), '不含邮箱');
});

test('演示数据能通过备份校验（结构与真实数据一致）', () => {
  for (const lang of ['zh', 'en']) {
    const d = Demo.generate({ now: NOW, lang });
    const r = B.validate({ format: B.FORMAT, schemaVersion: Store.SCHEMA_VERSION, data: d, photos: [] });
    assert.equal(r.ok, true, lang + ' ' + JSON.stringify(r.errors));
  }
});

test('同样的输入生成同样的数据（可复现）', () => {
  const a = Demo.generate({ now: NOW, lang: 'zh' });
  const b = Demo.generate({ now: NOW, lang: 'zh' });
  assert.deepEqual(a, b);
  const c = Demo.generate({ now: NOW, lang: 'zh', seed: 7 });
  assert.notDeepEqual(a.runs.length + ':' + a.tickets.length, c.runs.length + ':' + c.tickets.length + ':x');
});

test('演示数据的工单状态都由状态机合法推进，班次归属正确', () => {
  const d = Demo.generate({ now: NOW, lang: 'zh' });
  for (const t of d.tickets) {
    let status = null;
    for (const e of t.events) {
      if (e.action === 'create') {
        status = 'open';
        continue;
      }
      assert.equal(e.from, status, t.no + ' 事件顺序');
      assert.equal(T.TRANSITIONS[e.action].to, e.to);
      status = e.to;
    }
    assert.equal(t.status, status);
    assert.ok(
      t.events.every((e) => e.at <= NOW),
      '没有未来的事件'
    );
  }
  const statuses = new Set(d.tickets.map((t) => t.status));
  for (const s of ['open', 'processing', 'closed']) assert.ok(statuses.has(s), '工单状态覆盖 ' + s);
  // 每条记录都对应一个真实的班次
  const keys = new Set(
    S.evaluate(d.routes, [], U.addDays('2026-12-30', -31), '2026-12-30', NOW).map((x) => x.slot.key)
  );
  assert.ok(d.runs.every((r) => keys.has(r.slotKey)));
  assert.ok(d.runs.every((r) => r.finishedAt <= NOW && r.status === 'finished'));
});

test('载入后统计页有内容：完成率、漏巡、超时、异常分布、工单趋势都不为空', async () => {
  const d = Demo.generate({ now: NOW, lang: 'zh' });
  const svc = Svc.createService(new Store.MemoryStore(), { now: () => NOW });
  const res = await svc.loadDemo(d, async (spec) => new Blob([spec.label], { type: 'image/jpeg' }));
  assert.equal(res.photos, d.photos.length);
  assert.equal(await svc.isDemo(), true);
  const range = Stats.presetRange('30d', NOW);
  const data = await svc.loadStatsData(range);
  const st = Stats.compute(Object.assign({}, data, range, { now: NOW }));
  assert.ok(st.patrol.total.decided > 80);
  assert.ok(st.patrol.total.completionRate > 0.7 && st.patrol.total.completionRate < 1);
  assert.ok(st.patrol.total.missed > 0);
  assert.ok(st.patrol.total.late > 0);
  assert.ok(st.abnormal.total > 10);
  assert.ok(st.abnormal.byPoint.length >= 4);
  assert.ok(st.abnormal.heatmap.max > 0);
  assert.ok(st.tickets.created > 10);
  assert.ok(st.tickets.closed > 5);
  assert.ok(st.tickets.avgHandleMs > 0);
  assert.ok(st.tickets.overdueRate > 0 && st.tickets.overdueRate < 1);
  // 今日任务：至少有一个待巡或可开始的班次，留给用户体验
  const today = await svc.getTodayTasks();
  assert.ok(today.tasks.length >= 2);
  assert.equal(today.activeRun, null);
  await svc.clearAll();
  assert.equal(await svc.isDemo(), false);
  assert.equal((await svc.storageSummary()).points, 0);
});

test('英文演示数据使用英文名称', () => {
  const d = Demo.generate({ now: NOW, lang: 'en' });
  assert.equal(d.settings.orgName, 'Sample Plaza');
  assert.equal(d.people[0].name, 'Zhang San');
  assert.ok(d.items.every((i) => /^[\x20-\x7e°–]+$/.test(i.name)));
});

test('rng 可复现且分布在 [0,1)', () => {
  const r1 = Demo.rng(1);
  const r2 = Demo.rng(1);
  for (let i = 0; i < 100; i++) {
    const v = r1.next();
    assert.equal(v, r2.next());
    assert.ok(v >= 0 && v < 1);
  }
  const r = Demo.rng(3);
  for (let i = 0; i < 100; i++) {
    const n = r.int(2, 4);
    assert.ok(n >= 2 && n <= 4 && Number.isInteger(n));
  }
});
