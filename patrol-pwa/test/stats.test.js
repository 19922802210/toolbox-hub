'use strict';
process.env.TZ = 'Asia/Shanghai';

const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/core/util.js');
const S = require('../js/core/schedule.js');
const Stats = require('../js/core/stats.js');

const at = (d, t) => U.atTime(d, t);
const route = {
  id: 'r1',
  name: '路线一',
  pointIds: ['p1', 'p2', 'p3'],
  plans: [
    S.normalizePlan({
      effectiveAt: at('2026-12-01', '00:00'),
      type: 'daily',
      times: ['09:00', '21:00'],
      graceMinutes: 30
    })
  ]
};

function run(id, slotKey, start, end, points) {
  return {
    run: {
      id,
      routeId: 'r1',
      slotKey,
      startedAt: start,
      finishedAt: end,
      status: end ? 'finished' : 'active',
      pointIds: ['p1', 'p2', 'p3']
    },
    checkins: points.map((p, i) => ({
      id: id + p,
      runId: id,
      pointId: p,
      checkedAt: start + (i + 1) * 60000,
      results: []
    }))
  };
}

const fixtures = [
  run('a', 'r1@2026-12-28T09:00', at('2026-12-28', '09:05'), at('2026-12-28', '09:40'), ['p1', 'p2', 'p3']),
  run('b', 'r1@2026-12-29T09:00', at('2026-12-29', '09:45'), at('2026-12-29', '10:10'), ['p1', 'p2']),
  run('c', 'r1@2026-12-29T21:00', at('2026-12-29', '21:00'), at('2026-12-29', '21:30'), ['p1', 'p2', 'p3']),
  run('d', 'r1@2026-12-30T09:00', at('2026-12-30', '09:05'), null, ['p1']),
  run('e', null, at('2026-12-29', '15:00'), at('2026-12-29', '15:20'), ['p1'])
];
const runs = fixtures.map((f) => f.run);
const checkins = fixtures.flatMap((f) => f.checkins);
const now = at('2026-12-30', '12:00');

test('巡检口径：已定任务、完成率（按点位）、准时率、临时巡检', () => {
  const p = Stats.patrol({ routes: [route], runs, checkins, from: '2026-12-28', to: '2026-12-30', now });
  const t = p.total;
  assert.equal(t.planned, 6);
  assert.equal(t.decided, 4);
  assert.equal(t.open, 2, '进行中和待巡的不计入已定');
  assert.deepEqual([t.done, t.late, t.missed], [2, 1, 1]);
  assert.equal(t.plannedPoints, 12);
  assert.equal(t.checkedPoints, 8);
  assert.ok(Math.abs(t.completionRate - 8 / 12) < 1e-9);
  assert.equal(t.onTimeRate, 0.5);
  assert.equal(p.adhoc, 1);
  assert.deepEqual(
    p.rows.map((r) => [r.key, r.done, r.late, r.missed, r.open]),
    [
      ['2026-12-28', 1, 0, 1, 0],
      ['2026-12-29', 1, 1, 0, 0],
      ['2026-12-30', 0, 0, 0, 2]
    ]
  );
  assert.equal(p.rows[2].completionRate, null, '没有已定任务时完成率为空，不画成 0');
});

test('不属于本次路线的点位打卡不计入完成率', () => {
  const extra = checkins.concat([
    { id: 'x', runId: 'a', pointId: 'p9', checkedAt: at('2026-12-28', '09:30'), results: [] }
  ]);
  const p = Stats.patrol({ routes: [route], runs, checkins: extra, from: '2026-12-28', to: '2026-12-28', now });
  assert.equal(p.total.checkedPoints, 3);
});

test('按周分桶：周一开始，首尾不完整的周按范围截断', () => {
  const b = Stats.buckets('2026-12-24', '2027-01-06', 'week');
  assert.deepEqual(b, [
    { key: '2026-12-21', from: '2026-12-24', to: '2026-12-27' },
    { key: '2026-12-28', from: '2026-12-28', to: '2027-01-03' },
    { key: '2027-01-04', from: '2027-01-04', to: '2027-01-06' }
  ]);
  assert.equal(Stats.buckets('2026-12-24', '2026-12-26', 'day').length, 3);
  assert.deepEqual(Stats.buckets('2026-12-26', '2026-12-24', 'day'), []);
});

test('异常口径：按检查项计数、不适用不进分母、热力图按星期 × 小时、Top N 合并其他', () => {
  const mk = (id, pointId, pointName, areaId, ts, statuses) => ({
    id,
    runId: 'r',
    pointId,
    pointName,
    pointCode: pointId.toUpperCase(),
    areaId,
    areaName: areaId === 'a1' ? '车库' : '机房',
    checkedAt: ts,
    results: statuses.map((s, i) => ({ itemId: 'i' + i, itemName: '项' + i, status: s }))
  });
  const list = [
    // 2026-12-28 周一 09:10
    mk('1', 'p1', '入口', 'a1', at('2026-12-28', '09:10'), ['abnormal', 'ok', 'na']),
    // 2026-12-30 周三 21:05
    mk('2', 'p1', '入口（改名）', 'a1', at('2026-12-30', '21:05'), ['abnormal', 'abnormal', 'ok']),
    mk('3', 'p2', '泵房', 'a2', at('2026-12-30', '21:20'), ['ok', 'abnormal', null]),
    // 范围外
    mk('4', 'p2', '泵房', 'a2', at('2026-12-31', '08:00'), ['abnormal'])
  ];
  const a = Stats.abnormal({ checkins: list, from: '2026-12-28', to: '2026-12-30' });
  assert.equal(a.total, 4);
  assert.equal(a.ok, 3);
  assert.equal(a.na, 1);
  assert.ok(Math.abs(a.rate - 4 / 7) < 1e-9);
  assert.deepEqual(
    a.byPoint.map((x) => [x.key, x.label, x.count]),
    [
      ['p1', '入口（改名）', 3],
      ['p2', '泵房', 1]
    ]
  );
  assert.deepEqual(
    a.byItem.map((x) => [x.key, x.count]),
    [
      ['i0', 2],
      ['i1', 2]
    ]
  );
  assert.deepEqual(
    a.byArea.map((x) => [x.label, x.count]),
    [
      ['车库', 3],
      ['机房', 1]
    ]
  );
  assert.equal(a.heatmap.values[0][9], 1, '周一 9 点');
  assert.equal(a.heatmap.values[2][21], 3, '周三 21 点');
  assert.equal(a.heatmap.max, 3);
  assert.deepEqual(
    a.series.map((s) => s.abnormal),
    [1, 0, 3]
  );
  const top = Stats.abnormal({ checkins: list, from: '2026-12-28', to: '2026-12-30', top: 1, otherLabel: '其他' });
  assert.equal(top.byPoint.length, 1);
  assert.equal(top.byPoint[0].other, true);
  assert.equal(top.byPoint[0].count, 4);
});

test('工单口径：新增、关闭、平均处理时长、超期率、按优先级', () => {
  const H = 3600 * 1000;
  const t0 = at('2026-12-28', '10:00');
  const tickets = [
    { id: '1', status: 'closed', priority: 'high', createdAt: t0, closedAt: t0 + 10 * H, dueAt: t0 + 24 * H },
    { id: '2', status: 'closed', priority: 'low', createdAt: t0 + H, closedAt: t0 + 31 * H, dueAt: t0 + 24 * H },
    {
      id: '3',
      status: 'open',
      priority: 'urgent',
      createdAt: at('2026-12-30', '08:00'),
      closedAt: null,
      dueAt: at('2026-12-30', '10:00')
    },
    {
      id: '4',
      status: 'processing',
      priority: 'high',
      createdAt: at('2026-12-30', '09:00'),
      closedAt: null,
      dueAt: null
    },
    // 范围前创建、范围内关闭：计入关闭数与处理时长，不计入新增
    {
      id: '5',
      status: 'closed',
      priority: 'medium',
      createdAt: at('2026-12-20', '10:00'),
      closedAt: at('2026-12-28', '10:00'),
      dueAt: null
    }
  ];
  const s = Stats.tickets({ tickets, from: '2026-12-28', to: '2026-12-30', now });
  assert.equal(s.created, 4);
  assert.equal(s.closed, 3);
  assert.equal(s.avgHandleMs, (10 * H + 30 * H + 8 * 24 * H) / 3);
  assert.equal(s.withDue, 3);
  assert.equal(s.overdue, 2, '工单 2 关闭晚于期限，工单 3 未关闭已过期限');
  assert.ok(Math.abs(s.overdueRate - 2 / 3) < 1e-9);
  assert.equal(s.backlog, 2);
  assert.equal(s.overdueNow, 1);
  assert.deepEqual(
    s.byPriority.map((x) => [x.key, x.count]),
    [
      ['low', 1],
      ['medium', 0],
      ['high', 2],
      ['urgent', 1]
    ]
  );
  assert.deepEqual(
    s.series.map((x) => [x.created, x.closed]),
    [
      [2, 2],
      [0, 1],
      [2, 0]
    ]
  );
  const empty = Stats.tickets({ tickets: [], from: '2026-12-28', to: '2026-12-30', now });
  assert.equal(empty.avgHandleMs, null);
  assert.equal(empty.overdueRate, null);
});

test('compute 汇总 + 预设范围 + 范围校验', () => {
  const all = Stats.compute({
    routes: [route],
    runs,
    checkins,
    tickets: [],
    from: '2026-12-28',
    to: '2026-12-30',
    now,
    granularity: 'week'
  });
  assert.equal(all.granularity, 'week');
  assert.equal(all.patrol.rows.length, 1);
  assert.deepEqual(Stats.presetRange('7d', now), { from: '2026-12-24', to: '2026-12-30' });
  assert.deepEqual(Stats.presetRange('30d', now), { from: '2026-12-01', to: '2026-12-30' });
  assert.deepEqual(Stats.presetRange('month', now), { from: '2026-12-01', to: '2026-12-30' });
  assert.deepEqual(Stats.presetRange('lastMonth', now), { from: '2026-11-01', to: '2026-11-30' });
  assert.equal(Stats.validateRange('2026-12-01', '2026-12-30'), '');
  assert.equal(Stats.validateRange('2026-12-30', '2026-12-01'), 'range_reversed');
  assert.equal(Stats.validateRange('2025-01-01', '2026-12-30'), 'range_too_long');
  assert.equal(Stats.validateRange('2026-13-01', '2026-12-30'), 'range_bad_date');
});
