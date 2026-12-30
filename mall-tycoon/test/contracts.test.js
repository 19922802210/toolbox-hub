'use strict';
/** 招商、合同、免租与装修期、续约、退租、解约、改造 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { BALANCE: B, E, resolveFirst } = require('./helpers/play.js');

/** 找一个空铺和能进驻的意向商户 */
function vacantWithProspect(s, pred) {
  for (const u of E.UNITS) {
    const us = E.unitState(s, u.id);
    if (us.lease || us.works) continue;
    const p = s.prospects.find((x) => E.fits(u, us, x.format) && (!pred || pred(x, u)));
    if (p) return { u, us, p };
  }
  return null;
}

function termsFor(p, rent, free) {
  const opts = E.leaseOptionsFor(p.format);
  const lease = opts.includes(p.leasePref) ? p.leasePref : opts[0];
  return { rent, lease, free: free || 0, pct: 0 };
}

test('业态与铺位匹配规则', () => {
  const s = E.newGame({ seed: 'fits' });
  const kiosk = E.UNIT['1F-06'];
  const large = E.UNIT['3F-01'];
  const shop = E.UNIT['1F-03'];
  const st = (u) => E.unitState(s, u.id);
  assert.ok(E.fits(kiosk, st(kiosk), 'popup') && !E.fits(kiosk, st(kiosk), 'retail'));
  assert.ok(E.fits(large, st(large), 'anchor') && E.fits(large, st(large), 'entertainment'));
  assert.ok(!E.fits(large, st(large), 'retail'));
  assert.ok(!E.fits(shop, st(shop), 'anchor') && !E.fits(shop, st(shop), 'popup'));
  assert.equal(E.fits(shop, { kitchen: false }, 'dining'), false);
  assert.equal(E.fits(shop, { kitchen: true }, 'dining'), true);
  assert.equal(E.fits(E.UNIT['2F-05'], { kitchen: false }, 'entertainment'), false, '面积不够不能做娱乐');
});

test('谈判失败消耗耐心，耐心用完商户离开招商池', () => {
  const s = E.newGame({ seed: 'nego-fail' });
  const { u, p } = vacantWithProspect(s);
  const patience = p.patience;
  let left = patience;
  for (let i = 0; i < patience; i++) {
    const r = E.negotiate(s, u.id, p.uid, termsFor(p, 4999));
    assert.ok(r.ok && !r.accepted);
    left--;
    assert.equal(r.patience, left);
  }
  assert.ok(!s.prospects.some((x) => x.uid === p.uid), '离开招商池');
  assert.equal(E.negotiate(s, u.id, p.uid, termsFor(p, 100)).error, 'badProspect');
});

test('签约：收押金、合同期、开业时间', () => {
  const s = E.newGame({ seed: 'nego-ok' });
  const { u, p } = vacantWithProspect(s);
  const rent = Math.round(E.marketRent(s, u, E.unitState(s, u.id), p.format) * 0.5);
  const t = termsFor(p, rent, 0);
  const cash = s.cash;
  const r = E.negotiate(s, u.id, p.uid, t);
  assert.ok(r.ok && r.accepted, '半价报价应成交');
  const l = E.unitState(s, u.id).lease;
  assert.equal(l.deposit, Math.round(B.leasing.depositMonths * rent * u.area));
  assert.equal(s.cash - cash, l.deposit);
  assert.equal(s.ledger.depositFlow, l.deposit);
  assert.equal(l.start, 1);
  assert.equal(l.end, t.lease);
  assert.equal(l.opensAt, 1 + B.formats[p.format].fitout);
  assert.ok(!s.prospects.some((x) => x.uid === p.uid));
});

test('免租期内不收固定租金但收物业费；装修期内没有营业额', () => {
  const s = E.newGame({ seed: 'free-rent' });
  const found = vacantWithProspect(s, (x) => x.format !== 'popup' && x.fitout >= 1);
  assert.ok(found);
  const { u, p } = found;
  const rent = Math.round(E.marketRent(s, u, E.unitState(s, u.id), p.format) * 0.5);
  const r = E.negotiate(s, u.id, p.uid, termsFor(p, rent, 1));
  assert.ok(r.accepted);
  resolveFirst(E, s);
  E.endMonth(s);
  const l = E.unitState(s, u.id).lease;
  assert.equal(l.last.rent, 0, '免租月没有固定租金');
  assert.equal(l.last.mgmt, Math.round(B.finance.mgmtFeePerM2 * u.area), '物业费照收');
  assert.equal(l.last.sales, 0, '装修期没有营业额');
  resolveFirst(E, s);
  E.endMonth(s);
  assert.equal(E.unitState(s, u.id).lease.last.rent, Math.round(rent * u.area), '免租期后按合同收租');
});

test('续约窗口与 setRenewal', () => {
  const s = E.newGame({ seed: 'renew-window' });
  const x = E.allLeases(s).find((y) => y.l.end > 3 && y.l.end < B.game.months);
  x.l.end = s.month + 5;
  assert.equal(E.inRenewalWindow(x.l, s.month), false);
  assert.equal(E.setRenewal(s, x.us.id, 0).error, 'notDue');
  x.l.end = s.month + 1;
  assert.equal(E.inRenewalWindow(x.l, s.month), true);
  assert.equal(E.setRenewal(s, x.us.id, 0.07).error, 'badChange');
  const r = E.setRenewal(s, x.us.id, 0.05);
  assert.ok(r.ok && r.chance > 0 && r.chance < 1);
  assert.equal(x.l.renewal, 0.05);
});

test('到期续约：租金按调租幅度变化，押金补差额；不续约：退押金、铺位空出', () => {
  const s = E.newGame({ seed: 'renew-end' });
  const leases = E.allLeases(s).filter((y) => y.l.tenant.format !== 'anchor');
  const keep = leases[0];
  const leave = leases[1];
  keep.l.end = 1;
  keep.l.sat = 100;
  keep.l.renewal = -0.05;
  keep.l.lowMonths = 0;
  leave.l.end = 1;
  leave.l.sat = 0;
  const oldRent = keep.l.rent;
  const keepDeposit = keep.l.deposit;
  const leaveDeposit = leave.l.deposit;
  // 满意度 100 也只有 97% 概率续约：找一个两边结果都确定的种子
  resolveFirst(E, s);
  const r = E.endMonth(s).report;
  const kept = E.unitState(s, keep.us.id).lease;
  if (r.renewals.includes(keep.us.id)) {
    assert.equal(kept.rent, Math.round(oldRent * 0.95 * 10) / 10);
    assert.equal(kept.deposit, Math.round(B.leasing.depositMonths * kept.rent * keep.u.area));
    assert.ok(kept.end > 1 && kept.start === 2);
  }
  assert.ok(r.exits.includes(leave.us.id), '满意度 0 不续约');
  assert.equal(E.unitState(s, leave.us.id).lease, null);
  const refund = r.depositFlow;
  assert.ok(refund <= -leaveDeposit + (kept ? kept.deposit - keepDeposit : 0) + 1);
});

test('满意度长期过低的商户会提前退租（押金没收）', () => {
  const s = E.newGame({ seed: 'early-exit' });
  const x = E.allLeases(s).find((y) => y.l.end > 12 && y.l.tenant.format !== 'anchor');
  let exited = false;
  for (let i = 0; i < 12 && !exited; i++) {
    x.l.sat = 5;
    x.l.lowMonths = B.leasing.earlyExitMonths;
    resolveFirst(E, s);
    const r = E.endMonth(s).report;
    exited = r.exits.includes(x.us.id);
    if (exited) assert.ok(r.income.other >= x.l.deposit, '押金没收计入其他收入');
  }
  assert.ok(exited, '每月有 ' + B.leasing.earlyExitChance + ' 概率退租，12 个月内应发生');
});

test('业主提前解约：赔偿 N 个月租金并退押金', () => {
  const s = E.newGame({ seed: 'terminate' });
  const x = E.allLeases(s)[1];
  const comp = Math.round(B.leasing.terminationMonths * x.l.rent * x.u.area);
  const cash = s.cash;
  const deposit = x.l.deposit;
  const r = E.terminate(s, x.us.id);
  assert.ok(r.ok);
  assert.equal(r.cost, comp);
  assert.equal(cash - s.cash, comp + deposit);
  assert.equal(E.unitState(s, x.us.id).lease, null);
  assert.equal(E.terminate(s, x.us.id).error, 'badUnit');
});

test('改造：翻新月末完工、等级上限；加装厨房后可招餐饮；有商户或钱不够时拒绝', () => {
  const s = E.newGame({ seed: 'renovate' });
  const u = E.UNITS.find(
    (x) =>
      x.type === 'shop' &&
      !E.unitState(s, x.id).lease &&
      !E.unitState(s, x.id).kitchen &&
      x.area >= B.leasing.kitchenMinArea
  );
  assert.ok(u);
  const cost = E.renovationCost(u, 'kitchen');
  const cash = s.cash;
  assert.ok(E.renovate(s, u.id, 'kitchen').ok);
  assert.equal(cash - s.cash, cost);
  assert.equal(E.renovate(s, u.id, 'refurb').error, 'underWorks');
  assert.equal(E.quote(s, u.id, 'x', { rent: 1, lease: 12 }).error, 'underWorks');
  resolveFirst(E, s);
  E.endMonth(s);
  const us = E.unitState(s, u.id);
  assert.equal(us.kitchen, true);
  assert.equal(E.fits(u, us, 'dining'), true);
  const leased = E.allLeases(s)[0];
  assert.equal(E.renovate(s, leased.us.id, 'refurb').error, 'occupied');
  s.cash = 0;
  assert.equal(E.renovate(s, u.id, 'refurb').error, 'cash');
  s.cash = 1e7;
  us.refurb = B.leasing.refurbMax;
  assert.equal(E.renovate(s, u.id, 'refurb').error, 'maxRefurb');
});

test('人员：招聘付半个月工资、裁员付 1 个月补偿；培训每月一次、新人稀释培训等级', () => {
  const s = E.newGame({ seed: 'staff' });
  const S = B.staff;
  const c = E.staffPlanCost(s, { security: s.staff.security.n + 2, cleaning: s.staff.cleaning.n - 1 });
  const expected = 2 * S.depts.security.salary * S.hireFeeMonths + S.depts.cleaning.salary * S.severanceMonths;
  assert.equal(c.cost, Math.round(expected));
  const before = s.staff.security.skill;
  assert.ok(E.applyStaffPlan(s, { security: s.staff.security.n + 2 }).ok);
  assert.ok(s.staff.security.skill < before);
  const tc = E.trainCost(s, 'cleaning');
  const cash = s.cash;
  assert.ok(E.train(s, 'cleaning').ok);
  assert.equal(cash - s.cash, tc);
  assert.equal(s.staff.cleaning.skill, 1);
  assert.equal(E.train(s, 'cleaning').error, 'trainedThisMonth');
});
