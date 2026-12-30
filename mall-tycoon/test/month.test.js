'use strict';
/** 月末结算的不变量：现金恒等式、比例在范围内、没有 NaN / Infinity；可复现性 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { E, Strategies, play, badNumbers, resolveFirst } = require('./helpers/play.js');

const GAMES = [];
for (const policy of Strategies.STRATEGY_IDS) {
  for (const seed of ['inv-1', 'inv-2']) {
    const s = E.newGame({ seed: seed + '-' + policy, difficulty: policy === 'cheap' ? 'hard' : 'standard' });
    GAMES.push({ policy, seed, s, reports: play(E, s, policy, 36) });
  }
}

test('每个月：现金变化 = 收入 − 支出 + 贷款净额 + 押金净额（整数，完全相等）', () => {
  let n = 0;
  for (const g of GAMES) {
    for (const r of g.reports) {
      assert.equal(
        r.cashEnd - r.cashStart,
        r.totalIncome - r.totalExpense + r.loanFlow + r.depositFlow,
        g.policy + ' m' + r.month
      );
      assert.equal(r.net, r.totalIncome - r.totalExpense);
      n++;
    }
  }
  assert.ok(n > 150);
});

test('收支科目都 ≥ 0，合计等于各科目之和', () => {
  for (const g of GAMES) {
    for (const r of g.reports) {
      const inc = Object.values(r.income);
      const exp = Object.values(r.expense);
      assert.ok(inc.every((x) => x >= 0) && exp.every((x) => x >= 0), g.policy + ' m' + r.month);
      assert.equal(
        inc.reduce((a, b) => a + b, 0),
        r.totalIncome
      );
      assert.equal(
        exp.reduce((a, b) => a + b, 0),
        r.totalExpense
      );
      for (const v of [...inc, ...exp]) assert.ok(Number.isInteger(v), '金额记账为整数');
    }
  }
});

test('比例类指标在 0~100（出租率 0~1），评分 0~100', () => {
  for (const g of GAMES) {
    for (const r of g.reports) {
      for (const k of ['satisfaction', 'security', 'clean', 'service', 'rep', 'score']) {
        assert.ok(r[k] >= 0 && r[k] <= 100, `${g.policy} m${r.month} ${k}=${r[k]}`);
      }
      assert.ok(r.occupancy >= 0 && r.occupancy <= 1 && r.occupancyUnits >= 0 && r.occupancyUnits <= 1);
      assert.ok(r.index > 0 && r.traffic >= 0);
      for (const v of Object.values(r.equipment)) assert.ok(v >= 0 && v <= 100);
    }
    for (const us of g.s.units) if (us.lease) assert.ok(us.lease.sat >= 0 && us.lease.sat <= 100);
  }
});

test('整个状态里没有 NaN / Infinity / undefined', () => {
  for (const g of GAMES) assert.deepEqual(badNumbers(g.s), [], g.policy + ' ' + g.seed);
});

test('每局都正常结束，历史月数与结束月份一致', () => {
  for (const g of GAMES) {
    assert.equal(g.s.phase, 'over');
    assert.ok(['completed', 'bankrupt', 'accident'].includes(g.s.ended.reason));
    assert.equal(g.s.history.length, g.s.ended.month);
    g.s.history.forEach((r, i) => assert.equal(r.month, i + 1));
  }
});

test('还有事件没处理时不能结束本月', () => {
  const s = E.newGame({ seed: 'pending' });
  s.pending.push({ uid: 'e900', id: 'subsidy', month: 1, ctx: {} });
  const before = JSON.stringify(s);
  const r = E.endMonth(s);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'pendingEvents');
  assert.equal(JSON.stringify(s), before, '被拒绝时不改状态');
});

test('同种子 + 同决策 → 完全相同的状态；换种子 → 不同', () => {
  const run = (seed) => {
    const s = E.newGame({ seed, difficulty: 'standard' });
    play(E, s, 'balanced', 36);
    return JSON.stringify(s);
  };
  assert.equal(run('same-seed'), run('same-seed'));
  assert.notEqual(run('same-seed'), run('other-seed'));
});

test('决策的先后顺序不影响结算结果（随机数按用途派生）', () => {
  const a = E.newGame({ seed: 'order' });
  const b = E.newGame({ seed: 'order' });
  E.setMarketing(a, 'online', 50000);
  E.applyStaffPlan(a, { security: 12, cleaning: 12 });
  E.setInsurance(a, 'full');
  E.setInsurance(b, 'full');
  E.applyStaffPlan(b, { security: 12, cleaning: 12 });
  E.setMarketing(b, 'online', 50000);
  resolveFirst(E, a);
  resolveFirst(E, b);
  const ra = E.endMonth(a).report;
  const rb = E.endMonth(b).report;
  assert.deepEqual(ra, rb);
});

test('动作校验失败时返回错误且不改状态', () => {
  const s = E.newGame({ seed: 'invalid' });
  const before = JSON.stringify(s);
  assert.equal(E.borrow(s, 12345).error, 'badAmount');
  assert.equal(E.borrow(s, 1e9).error, 'overLimit');
  assert.equal(E.repay(s, 100000).error, 'overRepay');
  assert.equal(E.setMarketing(s, 'tv', 1000).error, 'badChannel');
  assert.equal(E.setMarketing(s, 'online', -1).error, 'badSpend');
  assert.equal(E.applyStaffPlan(s, { security: 99 }).error, 'badHeadcount');
  assert.equal(E.setInsurance(s, 'gold').error, 'badTier');
  assert.equal(E.overhaul(s, 'boiler').error, 'badEquip');
  assert.equal(E.train(s, 'kitchen').error, 'badDept');
  assert.equal(JSON.stringify(s), before);
});
