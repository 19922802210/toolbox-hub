'use strict';
/* 软约束得分与统计 */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/model.js');
const Score = require('../js/core/score.js');
const { makeProject, masksFrom } = require('./helpers.js');

test('公平份额：按可用天数比例分配并遵守上下限', () => {
  const t = Score.fairShares([10, 10, 5], [0, 0, 0], [Infinity, Infinity, Infinity], 25);
  assert.deepEqual(
    t.map((x) => Math.round(x * 100) / 100),
    [10, 10, 5]
  );
  const capped = Score.fairShares([10, 10, 10], [0, 0, 0], [4, Infinity, Infinity], 24);
  assert.equal(Math.round(capped[0]), 4);
  assert.equal(Math.round(capped[1]), 10);
  const floor = Score.fairShares([10, 10], [8, 0], [Infinity, Infinity], 10);
  assert.ok(floor[0] >= 8 - 1e-9);
  assert.ok(Math.abs(floor[0] + floor[1] - 10) < 1e-6);
});

test('目标：请假的人份额更少；不想上夜班的人夜班目标更低', () => {
  const p = makeProject({
    people: 3,
    days: 10,
    demand: [1, 0, 1],
    personExtra: [
      { leave: ['2027-03-01', '2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05'] },
      { avoidShifts: ['s3'] }
    ]
  });
  const inst = M.compile(p);
  const tg = Score.computeTargets(inst, p.weights);
  assert.ok(tg.shifts[0] < tg.shifts[2]);
  assert.ok(tg.nights[1] < tg.nights[2]);
  const flat = Score.computeTargets(inst, Object.assign({}, p.weights, { preferences: 0 }));
  assert.ok(Math.abs(flat.nights[1] - flat.nights[2]) < 1e-6, '偏好权重为 0 时不调整夜班目标');
});

test('行罚分：孤立工作日、孤立休息日、偏好违背', () => {
  const p = makeProject({
    people: 1,
    days: 7,
    personExtra: [{ avoidShifts: ['s3'], wantDates: ['2027-03-07'], avoidDates: ['2027-03-01'] }]
  });
  const inst = M.compile(p);
  // 上 休 上 上 休 夜 休：下标 1 和 4 是前后都上班的孤立休息日；下标 5 的夜班前后都休，是孤立工作日（首尾两天不计）
  const m = masksFrom(p, [['s1', '', 's1', 's1', '', 's3', '']]);
  const r = Score.rowParts(inst, 0, m);
  assert.equal(r.rest, 2);
  assert.equal(r.frag, 1);
  // 偏好：3 月 1 日想休却上班 +1；3 月 7 日想上班却休 +1；夜班不想上 +1
  assert.equal(r.pref, 3);
  assert.ok(r.prefItems >= 3);
});

test('完整得分 = Σ 权重 × 原始值，并给出范围明细', () => {
  const p = makeProject({ people: 3, days: 7 });
  const inst = M.compile(p);
  const m = masksFrom(p, [
    ['s1', 's1', 's2', 's2', 's3', 's3', ''],
    ['s2', 's2', 's3', 's3', '', 's1', 's1'],
    ['s3', 's3', '', 's1', 's1', 's2', 's2']
  ]);
  const s = Score.evaluate(inst, m, p.weights);
  let sum = 0;
  for (const k of Score.PARTS) sum += s.parts[k].weight * s.parts[k].raw;
  assert.ok(Math.abs(sum - s.total) < 0.01);
  assert.deepEqual(s.parts.fairShifts.range, { min: 6, max: 6 });
  assert.equal(s.parts.overstaff.raw, 0);
});

test('统计：每人各班次数、夜班、周末、工时、偏好满足；每日覆盖', () => {
  const p = makeProject({ people: 2, days: 7, start: '2027-03-01', personExtra: [{ wantShifts: ['s1'] }] });
  const inst = M.compile(p);
  const m = masksFrom(p, [['s1', 's2', '', '', '', 's3', 's3'], ['s2']]);
  const st = Score.statistics(p, inst, m);
  const a = st.people[0];
  assert.deepEqual(a.byShift, [1, 1, 2]);
  assert.equal(a.total, 4);
  assert.equal(a.nights, 2);
  assert.equal(a.weekends, 2); // 3 月 6、7 日是周末
  assert.equal(a.hours, 32);
  assert.equal(a.prefTotal, 4);
  assert.equal(a.prefOk, 1);
  assert.deepEqual(st.coverage[0][1], { count: 1, need: 1 });
  assert.equal(st.categories.length, 3);
});
