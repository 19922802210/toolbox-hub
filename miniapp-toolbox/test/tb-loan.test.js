// 综合工具箱 · 房贷计算（纯函数）
const test = require('node:test');
const assert = require('node:assert');
const L = require('../pages/tools/loan/logic');

const sum = (rows, key) => rows.reduce((a, x) => a + x[key], 0);

// 每张明细表都应该：本金合计 = 贷款本金，余额最后为 0，每期 = 本金 + 利息
function checkSchedule(plan, principal, n) {
  assert.strictEqual(plan.rows.length, n);
  assert.strictEqual(sum(plan.rows, 'principal'), principal);
  assert.strictEqual(plan.rows[n - 1].balance, 0);
  plan.rows.forEach((x) => {
    assert.strictEqual(x.payment, x.principal + x.interest);
    assert.ok(x.principal >= 0 && x.interest >= 0);
  });
  assert.strictEqual(plan.totalInterest, sum(plan.rows, 'interest'));
  assert.strictEqual(plan.totalPayment, principal + plan.totalInterest);
}

test('100 万、30 年、年利率 3.1%：与常见计算器的月供一致，明细自洽', () => {
  const r = L.calc({ amount: '100', unit: 'wan', months: '360', rate: '3.1' });
  assert.ok(r.ok);
  assert.strictEqual(r.input.principal, 100000000);
  assert.strictEqual(L.yuan(r.ep.monthly), '4,270.16');
  assert.strictEqual(L.yuan(r.epr.first), '5,361.11');
  assert.strictEqual(L.yuan(r.epr.decrease), '7.18');
  checkSchedule(r.ep, r.input.principal, 360);
  checkSchedule(r.epr, r.input.principal, 360);
  // 等额本金总利息更少；按公式 P·r·(n+1)/2 约 466,291.67，逐期取整后相差不到 1 元
  assert.ok(r.saving > 0);
  assert.ok(Math.abs(r.epr.totalInterest - 46629167) < 100);
  // 等额本息除最后一期外每期相同
  assert.ok(r.ep.rows.slice(0, -1).every((x) => x.payment === r.ep.monthly));
  // 等额本金逐月递减
  for (let i = 1; i < 359; i += 1) assert.ok(r.epr.rows[i].payment < r.epr.rows[i - 1].payment);
});

test('0 利率：没有利息，按期均分本金，最后一期补齐尾差', () => {
  const r = L.calc({ amount: '1', unit: 'yuan', months: '3', rate: '0' });
  assert.ok(r.ok);
  assert.deepStrictEqual(
    r.ep.rows.map((x) => x.payment),
    [33, 33, 34]
  );
  assert.strictEqual(r.ep.totalInterest, 0);
  assert.strictEqual(r.epr.totalInterest, 0);
  assert.strictEqual(r.saving, 0);
  assert.match(L.compareText(r), /相同/);
  checkSchedule(r.ep, 100, 3);
});

test('1 期：一次还清本金加一个月利息，两种方式相同', () => {
  const r = L.calc({ amount: '10000', unit: 'yuan', months: '1', rate: '12' });
  assert.ok(r.ok);
  assert.deepStrictEqual(r.ep.rows, [{ k: 1, payment: 1010000, principal: 1000000, interest: 10000, balance: 0 }]);
  assert.deepStrictEqual(r.epr.rows, r.ep.rows);
  assert.strictEqual(r.saving, 0);
});

test('600 期与高利率：仍然自洽、本金不会出现负数', () => {
  const r = L.calc({ amount: '1000000000', unit: 'yuan', months: '600', rate: '36' });
  assert.ok(r.ok);
  checkSchedule(r.ep, r.input.principal, 600);
  checkSchedule(r.epr, r.input.principal, 600);
});

test('输入校验：空、非数字、范围、整数期数', () => {
  const field = (input) => L.calc(Object.assign({ amount: '100', unit: 'wan', months: '12', rate: '3' }, input)).field;
  assert.strictEqual(field({ amount: '' }), 'amount');
  assert.strictEqual(field({ amount: 'abc' }), 'amount');
  assert.strictEqual(field({ amount: '0' }), 'amount');
  assert.strictEqual(field({ amount: '-5' }), 'amount');
  assert.strictEqual(field({ amount: '100001' }), 'amount', '超过 10 亿元');
  assert.strictEqual(field({ amount: '0.001', unit: 'yuan' }), 'amount', '不足 1 元');
  assert.strictEqual(field({ months: '' }), 'months');
  assert.strictEqual(field({ months: '0' }), 'months');
  assert.strictEqual(field({ months: '601' }), 'months');
  assert.strictEqual(field({ months: '1.5' }), 'months');
  assert.strictEqual(field({ rate: '' }), 'rate');
  assert.strictEqual(field({ rate: '37' }), 'rate');
  assert.strictEqual(field({ rate: '-1' }), 'rate');
  assert.ok(L.calc({ amount: '1,000,000', unit: 'yuan', months: '12', rate: '3' }).ok, '允许千分位逗号');
  const bad = L.calc({ amount: '', unit: 'wan', months: '12', rate: '3' });
  assert.strictEqual(bad.ok, false);
  assert.ok(bad.message);
});

test('展示：金额格式、摘要行、末期尾差、明细条数、复制文字', () => {
  assert.strictEqual(L.yuan(0), '0.00');
  assert.strictEqual(L.yuan(5), '0.05');
  assert.strictEqual(L.yuan(123456789), '1,234,567.89');
  assert.strictEqual(L.rateText(3.1), '3.1');
  assert.strictEqual(L.rateText(4.25), '4.25');
  const r = L.calc({ amount: '100', unit: 'wan', months: '360', rate: '3.1' });
  const ep = L.summaryRows(r, 'ep');
  assert.strictEqual(ep[0].strong, true);
  assert.ok(
    ep.some((x) => /末期/.test(x.label)),
    '最后一期和月供不同，单独列出'
  );
  const epr = L.summaryRows(r, 'epr');
  assert.deepStrictEqual(
    epr.slice(0, 3).map((x) => x.label),
    ['首月月供', '每月约递减', '末月月供']
  );
  assert.strictEqual(L.scheduleRows(r, 'ep', 12).length, 12);
  assert.strictEqual(L.scheduleRows(r, 'ep', 0).length, 360);
  assert.strictEqual(L.scheduleRows(r, 'epr', 999).length, 360);
  assert.strictEqual(L.scheduleRows(r, 'ep', 12)[0].k, 1);
  assert.match(L.scheduleRows(r, 'ep', 1)[0].payment, /^4,270\.16$/);
  const text = L.toText(r);
  assert.match(text, /100万|1,000,000\.00 元/);
  assert.match(text, /等额本息：每月 4,270\.16 元/);
  assert.match(text, /等额本金：首月 5,361\.11 元/);
  assert.match(text, /仅供参考/);
});
