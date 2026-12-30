'use strict';
/** 各子系统的公式：给定输入，结果与按 balance 参数独立算出来的值一致 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { BALANCE: B, E } = require('./helpers/play.js');

const close = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= (eps || 1e-9), (msg || '') + ` ${a} ≉ ${b}`);
const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function fresh(seed) {
  return E.newGame({ seed: seed || 'formula', difficulty: 'standard' });
}

test('招商吸引力与市场参考租金', () => {
  const s = fresh();
  s.trend = 1.2;
  s.idx.rep = 60;
  const L = B.leasing;
  const attract = Math.pow(1.2, L.attractTrafficExp) * (L.attractRepBase + (L.attractRepK * 60) / 100);
  close(E.attractiveness(s), attract);
  const u = E.UNIT['1F-03'];
  const us = E.unitState(s, u.id);
  us.refurb = 1;
  const expected = B.formats.retail.refRent * B.mall.floorRent['1F'] * u.loc * (1 + L.refurbWtp) * attract * 1;
  close(E.marketRent(s, u, us, 'retail'), expected);
});

test('报价试算：租金越高成交概率越低，免租期补足装修期更容易成交，概率有上下限，不改状态', () => {
  const s = fresh('quote');
  const u = E.UNITS.find((x) => {
    const us = E.unitState(s, x.id);
    return !us.lease && s.prospects.some((p) => E.fits(x, us, p.format) && p.fitout > 0);
  });
  assert.ok(u, '需要一个有合适意向商户的空铺');
  const us = E.unitState(s, u.id);
  const p = s.prospects.find((x) => E.fits(u, us, x.format) && x.fitout > 0);
  const before = JSON.stringify(s);
  const lease = E.leaseOptionsFor(p.format).includes(p.leasePref) ? p.leasePref : E.leaseOptionsFor(p.format)[0];
  const q = (rent, free) => E.quote(s, u.id, p.uid, { rent, lease, free: free || 0, pct: 0 });
  const low = q(10);
  const mid = q(E.marketRent(s, u, us, p.format));
  const high = q(3000);
  assert.ok(low.chance > mid.chance && mid.chance > high.chance);
  close(low.chance, B.leasing.maxChance, 1e-12, '上限');
  close(high.chance, B.leasing.minChance, 1e-12, '下限');
  const rent = E.marketRent(s, u, us, p.format);
  assert.ok(q(rent, Math.min(p.fitout, B.leasing.maxFree, lease - 1)).chance > q(rent, 0).chance, '免租期提高成交率');
  assert.equal(JSON.stringify(s), before, 'quote 不改状态');
  // 按公式复算一次
  const wtp = E.marketRent(s, u, us, p.format) * (1 + B.leasing.qualityRentK * (0.5 - p.quality)) * p.wtpNoise;
  const fit = 1 - (B.leasing.leaseMismatch * Math.abs(lease - p.leasePref)) / 6;
  const value = wtp * fit * (1 - B.leasing.freeShortfall * p.fitout);
  const z = (value - Math.round(rent * 10) / 10) / (B.leasing.spread * wtp); // 报价时租金取到 0.1 元
  close(mid.chance, Math.min(B.leasing.maxChance, Math.max(B.leasing.minChance, sigmoid(z))), 1e-9, '成交概率公式');
  assert.equal(q(-1).error, 'badRent');
  assert.equal(E.quote(s, u.id, p.uid, { rent: 100, lease: 7, free: 0, pct: 0 }).error, 'badLease');
});

test('坪效对客流指数的弹性', () => {
  const s = fresh();
  const u = E.UNIT['2F-03'];
  const us = E.unitState(s, u.id);
  const a = E.salesPerM2(s, 'retail', 0.5, u, us, 1);
  const b = E.salesPerM2(s, 'retail', 0.5, u, us, 2);
  close(b / a, Math.pow(2, B.traffic.salesElasticity), 1e-9);
  const expected =
    B.formats.retail.salesPerM2 *
    B.mall.floorSales['2F'] *
    u.loc *
    (B.traffic.qualitySales[0] + B.traffic.qualitySales[1] * 0.5);
  close(a, expected, 1e-6);
});

test('人员需求、覆盖率与指数目标曲线', () => {
  const s = fresh();
  const S = B.staff.depts;
  const needs = E.staffNeeds(s, 300000);
  const open = E.openLeases(s, s.month);
  const anchors = open.filter((x) => x.l.tenant.format === 'anchor').length;
  close(needs.security, S.security.needBase + 300000 / S.security.trafficPerHead + S.security.perAnchor * anchors);
  close(needs.engineering, S.engineering.needBase + (S.engineering.perKm2 * E.TOTAL_AREA) / 1000);
  const cov = E.coverageOf(s, needs);
  close(cov.cleaning, (s.staff.cleaning.n * (1 + B.staff.skillBonus * s.staff.cleaning.skill)) / needs.cleaning);
  close(E.satCurve(1.7, 1), 100 * (1 - Math.exp(-1.7)));
  assert.equal(E.satCurve(1.7, -1), 0);
  const tg = E.indexTargets(s, cov, 1);
  const fire = s.equipment.fire.cond;
  close(
    tg.security,
    E.satCurve(S.security.k, cov.security) * (1 - B.staff.fireWeight + (B.staff.fireWeight * fire) / 100)
  );
});

test('拥挤：超过阈值的客流指数降低安全指数目标', () => {
  const s = fresh();
  const cov = E.coverageOf(s, E.staffNeeds(s, 300000));
  assert.equal(E.crowdOf(1), 0);
  close(E.crowdOf(1.45), 1.45 - B.traffic.crowdThreshold);
  const calm = E.indexTargets(s, cov, 1).security;
  const crowded = E.indexTargets(s, cov, 1.45).security;
  close(crowded / calm, 1 - B.traffic.crowdSecurityK * 0.2, 1e-9);
});

test('设备劣化：日常保养、冷暖季、工程覆盖率；故障概率', () => {
  const s = fresh();
  const Eq = B.equipment;
  s.equipment.hvac.mode = 'defer';
  const base = E.wearOf(s, 'hvac', 4, 1);
  close(base, Eq.items.hvac.wear * (Eq.engWear[0] - Eq.engWear[1] * 1));
  close(E.wearOf(s, 'hvac', 7, 1), base * Eq.hvacSeasonWear, 1e-9, '夏季空调劣化更快');
  s.equipment.hvac.mode = 'routine';
  close(E.wearOf(s, 'hvac', 4, 1), base * Eq.routineWearMul, 1e-9, '日常保养');
  assert.ok(E.wearOf(s, 'hvac', 4, 0.5) > E.wearOf(s, 'hvac', 4, 1.2), '工程人手越足劣化越慢');
  close(E.breakChance(70), Eq.breakK * 0.09);
  assert.equal(E.breakChance(100), 0);
  close(E.breakChance(-5), Eq.breakK);
});

test('营销：单渠道边际递减、组合相乘、疲劳与延续', () => {
  const s = fresh();
  const ch = B.marketing.channels.online;
  let prev = 0;
  let prevGain = Infinity;
  for (let x = 10000; x <= 300000; x += 10000) {
    const b = E.channelBoost('online', x, 4);
    const gain = b - prev;
    assert.ok(gain > 0 && gain < prevGain, '每多 1 万元的效果递减');
    assert.ok(b < ch.max);
    prev = b;
    prevGain = gain;
  }
  close(
    E.channelBoost('themed', 60000, 2),
    B.marketing.channels.themed.holidayMul * E.channelBoost('themed', 60000, 3)
  );
  s.marketing = { online: 50000, themed: 60000, member: 0 };
  s.mkt = { fatigue: 0.2, lastBoost: 0.1 };
  const m = E.marketingEffect(s, 3);
  const b1 = E.channelBoost('online', 50000, 3);
  const b2 = E.channelBoost('themed', 60000, 3);
  close(m.raw, 1 - (1 - b1) * (1 - b2));
  close(m.fresh, m.raw * 0.8);
  close(m.boost, m.fresh + B.marketing.carryover * 0.1);
  assert.equal(m.spend, 110000);
});

test('客流模型：指数 = 各系数连乘，客流 = 基准 × 指数', () => {
  const s = fresh();
  const mk = E.marketingEffect(s, 1);
  const tm = E.trafficModel(s, { m: 1, cal: 1, mk });
  let prod = 1;
  for (const k of Object.keys(tm.factors)) prod *= tm.factors[k];
  close(tm.index, prod, 1e-12);
  assert.equal(tm.traffic, Math.round(B.traffic.ref * tm.index));
  close(tm.factors.season, B.calendar.trafficSeason[0]);
  s.competition = 0.1;
  close(E.trafficModel(s, { m: 1, cal: 1, mk }).factors.competition, 0.9);
});

test('能耗：节能改造省电，空调越差越费电', () => {
  const s = fresh();
  s.equipment.hvac.cond = 100;
  const a = E.energyCost(s, 4, 300000, 1);
  close(a, (E.TOTAL_AREA * B.energy.perM2 * B.calendar.energySeason[3] + 300000 * B.energy.perVisitor) * 1, 1e-6);
  s.retrofit = true;
  close(E.energyCost(s, 4, 300000, 1), a * (1 - B.energy.retrofitSaving), 1e-6);
  s.retrofit = false;
  s.equipment.hvac.cond = 50;
  assert.ok(E.energyCost(s, 4, 300000, 1) > a);
});

test('消防检查通过概率：随消防设施状态单调上升，限制在 1%~99%', () => {
  const s = fresh();
  let prev = -1;
  for (const c of [0, 20, 40, 60, 80, 100]) {
    s.equipment.fire.cond = c;
    const p = E.inspectionPassChance(s, 1);
    assert.ok(p >= 0.01 && p <= 0.99 && p >= prev);
    prev = p;
  }
  s.equipment.fire.cond = 70;
  const I = B.safety.inspection;
  const score = I.weights.fire * 70 + I.weights.security * s.idx.security + I.weights.clean * s.idx.clean;
  close(E.inspectionScore(s, 1), score);
  s.fire.prep = true;
  close(E.inspectionScore(s, 1), score + I.prepBonus);
});

test('重大事故风险：消防、安全变差或拥挤时上升，最高 0.5', () => {
  const s = fresh();
  s.equipment.fire.cond = 90;
  s.idx.security = 90;
  const base = E.accidentHazard(s, 1, 1);
  s.equipment.fire.cond = 40;
  const fireBad = E.accidentHazard(s, 1, 1);
  s.idx.security = 40;
  const both = E.accidentHazard(s, 1, 1);
  assert.ok(base < fireBad && fireBad < both);
  assert.ok(E.accidentHazard(s, 1.6, 1) > both, '拥挤');
  close(E.accidentHazard(s, 1.45, 1) / both, 1 + B.safety.accident.crowdK * (1.45 - B.traffic.crowdThreshold), 1e-9);
  s.mods.push({ type: 'hazard', value: 1e6, from: 1, until: 1, target: null, src: null });
  assert.equal(E.accidentHazard(s, 1, 1), 0.5);
});

test('续约概率：涨租越多越难续，快闪店减半', () => {
  const lease = { sat: 70, tenant: { format: 'retail' } };
  const L = B.leasing;
  close(E.renewalChance(lease, 0), sigmoid((70 - L.renewalSatMid) / L.renewalSatSpread));
  assert.ok(
    E.renewalChance(lease, 0.1) < E.renewalChance(lease, 0) && E.renewalChance(lease, 0) < E.renewalChance(lease, -0.05)
  );
  close(E.renewalChance({ sat: 70, tenant: { format: 'popup' } }, 0), E.renewalChance(lease, 0) * L.popupRenewalMul);
});

test('评分：权重之和为 1，分项在 0~100，等级线', () => {
  const w = B.score.weights;
  close(
    Object.values(w).reduce((a, b) => a + b, 0),
    1,
    1e-12
  );
  assert.equal(E.gradeOf(95), 'S');
  assert.equal(E.gradeOf(B.game.grades[1][1]), 'A');
  assert.equal(E.gradeOf(59.9), 'C');
  assert.equal(E.gradeOf(0), 'D');
  const s = fresh();
  assert.deepEqual(E.scoreOf(s), { total: 0, parts: null, grade: '-', cumNet: 0 });
  const D = B.difficulty.standard;
  s.history = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    net: D.profitTarget / B.game.months,
    occupancy: B.score.occupancy[1],
    index: B.score.traffic[1],
    satisfaction: B.score.satisfaction[1],
    security: 100,
    rep: B.score.reputation[1]
  }));
  const sc = E.scoreOf(s);
  for (const k of Object.keys(sc.parts)) assert.ok(sc.parts[k] >= 0 && sc.parts[k] <= 100, k);
  close(sc.total, 100 - B.score.weights.safety * 0, 1e-6, '满分');
  s.stats.incidents = 4;
  const sc2 = E.scoreOf(s);
  close(sc2.parts.safety, 0.5 * 100 + 0.5 * (100 - 4 * B.score.safety.incident), 1e-6);
});
