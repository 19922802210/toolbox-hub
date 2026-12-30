'use strict';
/** 结局判定：完成、破产、安全事故（管理失职）；评级与过关；结束后不能再操作 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { BALANCE: B, Engine, E, play, resolveFirst } = require('./helpers/play.js');
const U = require('../js/core/util.js');

test('完成 36 个月：reason completed，评级按评分；累计亏损不过关且评级最高为 lossGrade', () => {
  const s = E.newGame({ seed: 'complete' });
  play(E, s, 'balanced', 40);
  assert.equal(s.phase, 'over');
  assert.equal(s.ended.reason, 'completed');
  assert.equal(s.ended.month, B.game.months);
  const v = E.verdictOf(s, 'completed');
  assert.equal(s.ended.grade, v.grade);
  assert.equal(s.ended.passed, !v.loss && v.score >= B.game.passScore);
  // 人为改成亏损：评级被压到 C 以下、不算过关
  s.history.forEach((r) => (r.net = -100000));
  const lossV = E.verdictOf(s, 'completed');
  assert.equal(lossV.loss, true);
  assert.equal(lossV.passed, false);
  const order = B.game.grades.map((g) => g[0]);
  assert.ok(order.indexOf(lossV.grade) >= order.indexOf(B.score.lossGrade));
});

test('结束之后所有动作都返回 over', () => {
  const s = E.newGame({ seed: 'after-end' });
  play(E, s, null, 40);
  assert.equal(s.phase, 'over');
  assert.equal(E.endMonth(s).error, 'over');
  assert.equal(E.borrow(s, 100000).error, 'over');
  assert.equal(E.setMarketing(s, 'online', 10000).error, 'over');
  assert.equal(E.applyStaffPlan(s, {}).error, 'over');
});

test('资金链断裂：月末现金为负且贷款额度用完 → bankrupt，评级 F', () => {
  const s = E.newGame({ seed: 'bankrupt' });
  E.borrow(s, B.difficulty.standard.loanLimit);
  s.cash = -5000000;
  resolveFirst(E, s);
  const r = E.endMonth(s);
  assert.ok(r.ok);
  assert.equal(s.ended.reason, 'bankrupt');
  assert.equal(s.ended.grade, 'F');
  assert.equal(s.ended.passed, false);
  assert.equal(r.ended.reason, 'bankrupt');
});

test('现金小幅为负、额度够：自动动用应急贷款并收手续费，游戏继续', () => {
  const s = E.newGame({ seed: 'emergency' });
  s.cash = -150000 + 0;
  resolveFirst(E, s);
  const r = E.endMonth(s).report;
  assert.ok(r.emergency > 0);
  assert.equal(r.emergency % B.finance.loanStep, 0);
  assert.ok(s.cash >= 0);
  assert.equal(s.phase, 'decision');
  assert.ok(r.expense.interest >= Math.round(r.emergency * B.finance.emergencyFee));
});

test('重大事故：管理失职（消防设施很差）→ 直接结束，reason accident', () => {
  const B2 = U.deepMerge(B, { safety: { accident: { base: 1 } } });
  const E2 = Engine.create(B2);
  const s = E2.newGame({ seed: 'disaster' });
  let guard = 0;
  while (s.phase === 'decision' && guard++ < 20) {
    s.equipment.fire.cond = 10;
    resolveFirst(E2, s);
    E2.endMonth(s);
  }
  assert.equal(s.phase, 'over');
  assert.equal(s.ended.reason, 'accident');
  assert.equal(s.ended.grade, 'F');
  assert.ok(s.stats.accidents >= 1);
  assert.ok(s.log.some((l) => l.key === 'log.accidentFatal'));
});

test('重大事故：不是管理失职 → 赔偿罚款、口碑下降，月初出现「重大安全事故」事件，游戏继续', () => {
  const B2 = U.deepMerge(B, { safety: { accident: { base: 1 } } });
  const E2 = Engine.create(B2);
  const s = E2.newGame({ seed: 'accident-ok' });
  let report = null;
  for (let i = 0; i < 20 && !report; i++) {
    s.equipment.fire.cond = 95;
    s.idx.security = 95;
    resolveFirst(E2, s);
    const r = E2.endMonth(s).report;
    if (r.accident) report = r;
  }
  assert.ok(report, '20 个月内应发生事故（概率被调到 50%）');
  assert.equal(report.accident.negligent, false);
  assert.equal(s.phase, 'decision');
  assert.ok(s.pending.some((e) => e.id === 'majorAccident'));
  assert.ok(report.expense.accident > 0 && report.expense.fines >= B.safety.accident.fine);
});

test('消防检查不合格：罚款、限期整改；逾期未整改停业整顿，整改后恢复', () => {
  const B2 = U.deepMerge(B, { safety: { inspection: { chance: 1, mid: 200 } } });
  const E2 = Engine.create(B2);
  const s = E2.newGame({ seed: 'inspection' });
  let failed = null;
  // 消防设施保持在管理失职线（40）和整改达标线（70）之间：不会因事故出局，也达不到整改要求
  while (s.phase === 'decision' && !failed) {
    s.equipment.fire.cond = 55;
    s.idx.security = 90;
    s.equipment.fire.mode = 'defer';
    resolveFirst(E2, s);
    const r = E2.endMonth(s).report;
    if (r.inspection && !r.inspection.passed) failed = r;
  }
  assert.ok(failed && failed.expense.fines >= B.safety.inspection.fine);
  assert.equal(s.fire.deadline, failed.month + B.safety.inspection.deadline);
  while (s.phase === 'decision' && !s.fire.closed) {
    s.equipment.fire.cond = 55;
    s.idx.security = 90;
    resolveFirst(E2, s);
    E2.endMonth(s);
  }
  assert.equal(s.fire.closed, true);
  assert.ok(s.log.some((l) => l.key === 'log.closed'));
  s.equipment.fire.cond = 95;
  resolveFirst(E2, s);
  E2.endMonth(s);
  assert.equal(s.fire.closed, false);
  assert.ok(s.log.some((l) => l.key === 'log.reopened'));
});
