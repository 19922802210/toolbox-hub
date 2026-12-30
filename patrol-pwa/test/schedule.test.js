'use strict';
process.env.TZ = 'Asia/Shanghai';

const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/core/util.js');
const S = require('../js/core/schedule.js');

const MIN = 60 * 1000;
const at = (date, time) => U.atTime(date, time);

function route(id, plan, extra) {
  return Object.assign(
    {
      id,
      name: id,
      pointIds: ['p1', 'p2', 'p3'],
      plans: [S.normalizePlan(Object.assign({ effectiveAt: at('2026-12-01', '00:00'), enabled: true }, plan))]
    },
    extra
  );
}

const daily = route('r1', { type: 'daily', times: ['21:00', '09:00'], graceMinutes: 30 });

test('每天计划：按时间排序生成班次，时间窗与截止时刻', () => {
  const slots = S.slotsBetween(daily, '2026-12-30', '2026-12-30');
  assert.equal(slots.length, 2);
  const [a, b] = slots;
  assert.equal(a.time, '09:00');
  assert.equal(a.key, 'r1@2026-12-30T09:00');
  assert.equal(a.windowStart, at('2026-12-30', '08:30'));
  assert.equal(a.windowEnd, at('2026-12-30', '09:31'), '偏差按分钟计：09:30 这一分钟内都算准时');
  assert.equal(a.cutoff, at('2026-12-30', '20:30'), '截止于下一班次时间窗开始');
  assert.equal(b.cutoff, at('2026-12-31', '00:00'), '当天最后一班截止于 24:00');
});

test('每周计划只在选中的星期生成', () => {
  const weekly = route('r2', { type: 'weekly', weekdays: [1, 3], times: ['14:00'], graceMinutes: 0 });
  // 2026-12-28 周一 … 2027-01-03 周日
  const dates = S.slotsBetween(weekly, '2026-12-28', '2027-01-03').map((s) => s.date);
  assert.deepEqual(dates, ['2026-12-28', '2026-12-30']);
});

test('跨日：23:40 的班次时间窗延到次日，截止取时间窗结束', () => {
  const night = route('r3', { type: 'daily', times: ['23:40'], graceMinutes: 30 });
  const [s] = S.slotsBetween(night, '2026-12-30', '2026-12-30');
  assert.equal(s.windowEnd, at('2026-12-31', '00:11'));
  assert.equal(s.cutoff, s.windowEnd);
  // 次日 00:05：昨天的班次还能开始，出现在今日任务里
  const t1 = S.todayTasks([night], [], at('2026-12-31', '00:05'));
  const y = t1.find((t) => t.slot.date === '2026-12-30');
  assert.ok(y, '昨天 23:40 的班次出现在今天 00:05 的任务里');
  assert.equal(y.status, 'pending');
  assert.equal(y.startable, true);
  // 00:12 过了截止：漏巡，且不再出现在今日任务里
  const st = S.slotStatus(s, null, at('2026-12-31', '00:12'));
  assert.equal(st.status, 'missed');
  assert.equal(st.final, true);
  const t2 = S.todayTasks([night], [], at('2026-12-31', '00:12'));
  assert.equal(
    t2.some((t) => t.slot.date === '2026-12-30'),
    false
  );
});

test('跨日：00:10 的班次在前一天 23:40 就能开始', () => {
  const early = route('r4', { type: 'daily', times: ['00:10'], graceMinutes: 30 });
  const tasks = S.todayTasks([early], [], at('2026-12-30', '23:45'));
  const tomorrow = tasks.find((t) => t.slot.date === '2026-12-31');
  assert.ok(tomorrow);
  assert.equal(tomorrow.startable, true);
  // 23:30 时明天的班次时间窗还没开始，不显示
  const before = S.todayTasks([early], [], at('2026-12-30', '23:30'));
  assert.equal(
    before.some((t) => t.slot.date === '2026-12-31'),
    false
  );
});

test('状态判定：没有巡检记录时 待巡 → 超时（可补巡）→ 漏巡', () => {
  const [s] = S.slotsBetween(daily, '2026-12-30', '2026-12-30');
  assert.deepEqual(S.slotStatus(s, null, at('2026-12-30', '08:00')), {
    status: 'pending',
    final: false,
    startable: false
  });
  assert.equal(S.slotStatus(s, null, at('2026-12-30', '08:30')).startable, true);
  assert.equal(S.slotStatus(s, null, s.windowEnd - 1).status, 'pending');
  const late = S.slotStatus(s, null, s.windowEnd);
  assert.equal(late.status, 'late');
  assert.equal(late.final, false);
  assert.equal(late.startable, true);
  assert.equal(S.slotStatus(s, null, s.cutoff - 1).status, 'late');
  assert.equal(S.slotStatus(s, null, s.cutoff).status, 'missed');
});

test('状态判定：有巡检记录时 进行中 / 已完成 / 超时', () => {
  const [s] = S.slotsBetween(daily, '2026-12-30', '2026-12-30');
  const run = (startedAt, finishedAt) => ({
    id: 'x',
    slotKey: s.key,
    startedAt,
    finishedAt,
    status: finishedAt ? 'finished' : 'active'
  });
  assert.equal(S.slotStatus(s, run(at('2026-12-30', '09:10'), null), at('2026-12-30', '09:20')).status, 'active');
  assert.equal(S.slotStatus(s, run(at('2026-12-30', '09:10'), at('2026-12-30', '09:50')), 0).status, 'done');
  // 09:30:59 开始仍算准时，09:31:00 开始算超时
  assert.equal(
    S.slotStatus(s, run(at('2026-12-30', '09:30') + 59 * 1000, at('2026-12-30', '10:00')), 0).status,
    'done'
  );
  assert.equal(S.slotStatus(s, run(at('2026-12-30', '09:31'), at('2026-12-30', '10:00')), 0).status, 'late');
  // 按时开始但过了截止才结束：超时
  assert.equal(S.slotStatus(s, run(at('2026-12-30', '09:00'), s.cutoff + MIN), 0).status, 'late');
  // 过了截止仍未结束：超时且结果已定
  const stale = S.slotStatus(s, run(at('2026-12-30', '09:00'), null), s.cutoff + MIN);
  assert.equal(stale.status, 'late');
  assert.equal(stale.final, true);
  assert.equal(stale.stale, true);
  // 取消的记录不算
  const cancelled = {
    id: 'c',
    slotKey: s.key,
    startedAt: at('2026-12-30', '09:00'),
    finishedAt: null,
    status: 'cancelled'
  };
  assert.equal(S.slotStatus(s, cancelled, at('2026-12-30', '09:05')).status, 'pending');
});

test('时间窗重叠时截止不早于本班次的时间窗结束', () => {
  const dense = route('r5', { type: 'daily', times: ['08:00', '08:30'], graceMinutes: 30 });
  const [a] = S.slotsBetween(dense, '2026-12-30', '2026-12-30');
  assert.equal(a.cutoff, a.windowEnd);
});

test('计划版本：修改计划只影响修改时刻之后的班次，历史不变', () => {
  const r = route('r6', { type: 'daily', times: ['09:00', '20:00'], graceMinutes: 30 });
  const changeAt = at('2026-12-30', '15:00');
  r.plans = S.applyPlanChange(r, { type: 'daily', times: ['10:00', '21:00'], graceMinutes: 15 }, changeAt);
  assert.equal(r.plans.length, 2);
  const times = (d) => S.slotsBetween(r, d, d).map((s) => s.time);
  assert.deepEqual(times('2026-12-29'), ['09:00', '20:00']);
  assert.deepEqual(times('2026-12-30'), ['09:00', '21:00'], '修改当天：上午用旧计划，晚上用新计划');
  assert.deepEqual(times('2026-12-31'), ['10:00', '21:00']);
  // 相同计划不追加版本
  assert.equal(
    S.applyPlanChange(r, { type: 'daily', times: ['21:00', '10:00'], graceMinutes: 15 }, changeAt + MIN).length,
    2
  );
});

test('新建路线不会补出生效前的班次；停用后不再生成', () => {
  const r = {
    id: 'r7',
    name: 'r7',
    pointIds: ['p1'],
    plans: S.applyPlanChange(
      { plans: [] },
      { type: 'daily', times: ['09:00', '18:00'], graceMinutes: 10 },
      at('2026-12-30', '09:10')
    )
  };
  assert.deepEqual(
    S.slotsBetween(r, '2026-12-30', '2026-12-30').map((s) => s.time),
    ['18:00']
  );
  r.plans = S.applyPlanChange(
    r,
    { type: 'daily', times: ['09:00', '18:00'], graceMinutes: 10, enabled: false },
    at('2026-12-31', '08:00')
  );
  assert.deepEqual(S.slotsBetween(r, '2026-12-31', '2027-01-02'), []);
  assert.equal(S.planAt(r, at('2026-12-31', '12:00')).enabled, false);
});

test('validatePlan 覆盖各种错误', () => {
  const codes = (p) => S.validatePlan(p).map((e) => e.code);
  assert.deepEqual(codes({ type: 'daily', times: ['09:00'], graceMinutes: 30 }), []);
  assert.ok(codes({ type: 'daily', times: [], graceMinutes: 30 }).includes('plan_no_time'));
  assert.ok(codes({ type: 'daily', times: ['9:00'], graceMinutes: 30 }).includes('plan_bad_time'));
  assert.ok(codes({ type: 'daily', times: ['09:00', '09:00'], graceMinutes: 30 }).includes('plan_dup_time'));
  assert.ok(codes({ type: 'weekly', weekdays: [], times: ['09:00'], graceMinutes: 30 }).includes('plan_no_weekday'));
  assert.ok(codes({ type: 'weekly', weekdays: [8], times: ['09:00'], graceMinutes: 30 }).includes('plan_bad_weekday'));
  assert.ok(codes({ type: 'daily', times: ['09:00'], graceMinutes: -1 }).includes('plan_bad_grace'));
  assert.ok(codes({ type: 'daily', times: ['09:00'], graceMinutes: 241 }).includes('plan_bad_grace'));
  assert.ok(codes({ type: 'monthly', times: ['09:00'], graceMinutes: 0 }).includes('plan_type'));
  const many = Array.from({ length: 13 }, (_, i) => U.formatTimeOfDay(i * 60));
  assert.ok(codes({ type: 'daily', times: many, graceMinutes: 0 }).includes('plan_too_many_times'));
});

test('slotKey 往返；runsBySlot 忽略取消、取最早开始', () => {
  const k = S.slotKey('route_a1', '2026-12-30', '09:00');
  assert.deepEqual(S.parseSlotKey(k), { routeId: 'route_a1', date: '2026-12-30', time: '09:00' });
  assert.equal(S.parseSlotKey('bad'), null);
  const map = S.runsBySlot([
    { id: 'a', slotKey: k, startedAt: 5, status: 'finished' },
    { id: 'b', slotKey: k, startedAt: 3, status: 'cancelled' },
    { id: 'c', slotKey: k, startedAt: 4, status: 'finished' },
    { id: 'd', slotKey: null, startedAt: 1, status: 'finished' }
  ]);
  assert.equal(map.get(k).id, 'c');
  assert.equal(map.size, 1);
});

test('todayTasks + countByStatus + findStartable', () => {
  const now = at('2026-12-30', '10:00');
  const runs = [];
  const tasks = S.todayTasks([daily], runs, now);
  assert.deepEqual(
    tasks.map((t) => [t.slot.time, t.status]),
    [
      ['09:00', 'late'],
      ['21:00', 'pending']
    ]
  );
  assert.deepEqual(S.countByStatus(tasks), { pending: 1, active: 0, done: 0, late: 1, missed: 0 });
  assert.ok(S.findStartable([daily], runs, 'r1@2026-12-30T09:00', now), '超时未截止的班次可以补巡');
  assert.equal(S.findStartable([daily], runs, 'r1@2026-12-30T21:00', now), null, '时间窗没开始不能开始');
  assert.equal(S.findStartable([daily], runs, 'nope@2026-12-30T09:00', now), null);
  runs.push({ id: 'x', slotKey: 'r1@2026-12-30T09:00', startedAt: now, finishedAt: null, status: 'active' });
  assert.equal(S.findStartable([daily], runs, 'r1@2026-12-30T09:00', now), null, '已有记录的班次不能重复开始');
});

test('评估一段时间：排序稳定、跨月', () => {
  const list = S.evaluate([daily], [], '2026-12-31', '2027-01-01', at('2027-01-02', '00:00'));
  assert.equal(list.length, 4);
  assert.ok(list.every((t) => t.status === 'missed' && t.final));
  assert.deepEqual(
    list.map((t) => t.slot.date + ' ' + t.slot.time),
    ['2026-12-31 09:00', '2026-12-31 21:00', '2027-01-01 09:00', '2027-01-01 21:00']
  );
});
