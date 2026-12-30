'use strict';
/* 求解器：用独立的校验器验证每个输出都满足全部硬约束 */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/model.js');
const Solver = require('../js/core/solver.js');
const V = require('../js/core/validator.js');
const Score = require('../js/core/score.js');
const Samples = require('../js/core/samples.js');
const { makeProject } = require('./helpers.js');

function solve(project, opts) {
  return Solver.runSync(Solver.solve(project, opts || {}));
}

function assertValid(project, res, label) {
  assert.equal(res.status, 'ok', (label || '') + ' 求解状态 ' + res.status);
  const vs = V.validate(project, res.masks);
  assert.deepEqual(
    vs.map((v) => v.rule + ' ' + JSON.stringify(v.params)),
    [],
    (label || '') + ' 违反硬约束'
  );
}

test('Luby 序列', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 15].map(Solver.luby), [1, 1, 2, 1, 1, 2, 4, 1, 8]);
});

test('示例「物业安保部 12 人 31 天」：排出来且全部硬约束满足（中英文示例都测）', () => {
  for (const lang of ['zh-CN', 'en']) {
    const p = Samples.build('security-12', lang);
    const res = solve(p);
    assertValid(p, res, lang);
    // 偏好：想上早班的人大部分是早班
    const st = Score.statistics(p, M.compile(p), res.masks).people;
    const wantsEarly = st.find((x) => x.id === 'p02');
    assert.ok(wantsEarly.byShift[0] >= wantsEarly.total * 0.6, '想上早班的人早班太少：' + wantsEarly.byShift);
  }
});

test('无解示例：求解器证明无解（不是超时）', () => {
  for (const id of ['understaffed-8', 'rest-conflict-3']) {
    const res = solve(Samples.build(id, 'zh-CN'));
    assert.equal(res.status, 'infeasible', id);
  }
});

test('同一种子结果完全一致；不同种子也都合法', () => {
  const p = Samples.build('security-12', 'zh-CN');
  const a = solve(p, { seed: 123, effort: 'quick' });
  const b = solve(p, { seed: 123, effort: 'quick' });
  assert.deepEqual(a.rows, b.rows);
  assert.equal(a.score.total, b.score.total);
  const rowsBySeed = [1, 2, 3].map((seed) => {
    const r = solve(p, { seed, effort: 'quick' });
    assertValid(p, r, 'seed ' + seed);
    return JSON.stringify(r.rows);
  });
  assert.ok(new Set(rowsBySeed).size > 1, '不同种子应该能得到不同方案');
});

test('优化后的增量罚分与完整重算一致', () => {
  for (const id of ['security-12', 'perf-20']) {
    const p = Samples.build(id, 'zh-CN');
    const res = solve(p, { effort: 'quick' });
    assert.ok(
      Math.abs(res.meta.incrementalScore - res.score.total) < 1e-6,
      id + ': ' + res.meta.incrementalScore + ' vs ' + res.score.total
    );
  }
});

test('优化确实改进了得分（比只找可行解好）', () => {
  const p = Samples.build('security-12', 'zh-CN');
  const none = solve(p, { iterations: 0 });
  const opt = solve(p, { effort: 'standard' });
  assert.ok(opt.score.total < none.score.total, opt.score.total + ' 应小于 ' + none.score.total);
});

test('性能：20 人 × 31 天 × 3 班在 5 秒内给出结果', () => {
  const p = Samples.build('perf-20', 'zh-CN');
  assert.equal(p.people.length, 20);
  assert.equal(p.period.days, 31);
  assert.equal(p.shifts.length, 3);
  const t0 = Date.now();
  const res = solve(p, { effort: 'standard' });
  const ms = Date.now() - t0;
  assertValid(p, res, 'perf-20');
  assert.ok(ms < 5000, '用时 ' + ms + 'ms');
  assert.equal(res.meta.stoppedBy, 'done');
  console.log('# perf-20 standard: ' + ms + ' ms, ' + res.meta.iterations + ' iterations, score ' + res.score.total);
});

test('锁定格：锁定的班次和休息都保持不变，其余部分重新排', () => {
  const p = Samples.build('security-12', 'zh-CN');
  const first = solve(p, { effort: 'quick' });
  assertValid(p, first);
  // 把 张三 第 5 天的班改成与原来不同的一个合法值，然后锁定；再锁一个休息
  const D = p.period.days;
  const date5 = M.compile(p).dates[4];
  const orig = first.rows.p01[4];
  const p2 = M.clone(p);
  p2.locks['p01|' + date5] = orig === 's1' ? 's2' : 's1';
  p2.locks['p05|' + M.compile(p).dates[10]] = '';
  const second = solve(M.normalizeProject(p2), { effort: 'quick' });
  assertValid(p2, second, '锁定后');
  assert.equal(second.rows.p01[4], p2.locks['p01|' + date5]);
  assert.equal(second.rows.p05[10], '');
  assert.ok(D > 0);
});

test('锁定格造成冲突时报告无解', () => {
  const p = makeProject({
    people: 3,
    days: 7,
    demand: [1, 1, 1],
    locks: { 'p1|2027-03-01': 's3', 'p1|2027-03-02': 's1' }
  });
  const res = solve(p);
  assert.equal(res.status, 'infeasible');
});

test('允许每天两个班：上午 + 下午可以同一人', () => {
  const p = makeProject({
    people: 2,
    days: 7,
    shifts: [
      { id: 'a', name: '上午', code: '上', start: '08:00', end: '12:00' },
      { id: 'b', name: '下午', code: '下', start: '13:00', end: '17:00' }
    ],
    demand: [1, 1],
    rules: { maxPerDay: { value: 2 }, minRest: { hours: 1 }, maxConsecutive: { days: 7 } },
    personExtra: [{ leave: ['2027-03-02'] }]
  });
  const res = solve(p);
  assertValid(p, res, '双班');
  const D = p.period.days;
  assert.equal(res.masks[1 * D + 1], 3, '张三请假那天李四要同时上上午和下午');
});

test('关闭「不超编」后，为满足最少班次会多排人', () => {
  const p = makeProject({
    people: 4,
    days: 7,
    demand: [1, 0, 0],
    rules: { noOverstaff: { on: false }, minRest: { on: false } },
    personExtra: [{ minShifts: 5 }, { minShifts: 5 }, { minShifts: 5 }, { minShifts: 5 }]
  });
  const res = solve(p);
  assertValid(p, res, '超编');
  assert.ok(res.score.parts.overstaff.raw >= 13, '应多排至少 13 人次');
});

test('跨零点班次与休息规则：夜班后至少 12 小时才能接下一个班', () => {
  const p = makeProject({ people: 4, days: 14, demand: [1, 1, 1] });
  const res = solve(p);
  assertValid(p, res);
  const D = p.period.days;
  for (let q = 0; q < 4; q++) {
    for (let d = 0; d + 1 < D; d++) {
      if (res.masks[q * D + d] === 4)
        assert.ok(res.masks[q * D + d + 1] === 0 || res.masks[q * D + d + 1] === 4, '夜班后接了早班或中班');
    }
  }
});

test('停止：优化阶段收到 stop 返回当时最好的合法方案', () => {
  const p = Samples.build('perf-20', 'zh-CN');
  const gen = Solver.solve(p, { effort: 'thorough' });
  let r = gen.next();
  let n = 0;
  while (!r.done && !(r.value.phase === 'optimize' && r.value.iter > 4000)) r = gen.next();
  assert.ok(!r.done);
  r = gen.next('stop');
  while (!r.done && n++ < 10) r = gen.next('stop');
  assert.ok(r.done);
  assert.equal(r.value.status, 'ok');
  assert.equal(r.value.meta.stoppedBy, 'user');
  assertValid(p, r.value);
  assert.ok(r.value.meta.iterations < r.value.meta.iterationsPlanned);
});

test('停止：一开始就停，返回 stopped', () => {
  const gen = Solver.solve(Samples.build('security-12', 'zh-CN'));
  gen.next();
  const r = gen.next('stop');
  assert.equal(r.done, true);
  assert.equal(r.value.status, 'stopped');
});

test('时间上限：到时提前结束优化并如实标注', () => {
  let clock = 0;
  const now = () => (clock += 50);
  const p = Samples.build('security-12', 'zh-CN');
  const res = solve(p, { now, timeLimitMs: 2000 });
  assert.equal(res.status, 'ok');
  assert.equal(res.meta.stoppedBy, 'time');
  assertValid(p, res);
});

test('没有人员或班次时报错而不是崩溃', () => {
  const p = makeProject({ people: 1 });
  p.people = [];
  assert.equal(solve(p).error, 'noPeople');
  const q = makeProject({ people: 2 });
  q.shifts = [];
  assert.equal(solve(M.normalizeProject(q)).error, 'noShifts');
});

test('可行性判定：完整搜索能证明无解，预算用完返回 unknown', () => {
  const p = Samples.build('rest-conflict-3', 'zh-CN');
  const inst = M.compile(p);
  const r = Solver.runSync(Solver.feasible(inst, { seed: 1 }));
  assert.equal(r.status, 'infeasible');
  const big = Samples.build('perf-20', 'zh-CN');
  big.rules.maxNights.value = 4; // 需求 93 个夜班，上限 18×4 = 72 → 无解，但必要条件里的根节点传播证明不了
  const r2 = Solver.runSync(Solver.feasible(M.compile(big), { seed: 1, failBudget: 50 }));
  assert.ok(['unknown', 'infeasible'].includes(r2.status));
});
