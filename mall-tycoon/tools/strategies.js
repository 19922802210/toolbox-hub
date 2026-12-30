/**
 * 平衡测试用的 4 种简单策略（只调用引擎公开的动作函数，和玩家能做的事完全一样）。
 *
 * - conservative 保守：人手充足、保养到位、全面保险、少营销、低租金快速招商。
 * - aggressive  激进营销：贷款加大营销投入、高租金报价、不买保险、人手略紧。
 * - cheap       只省钱：裁员到需求的 60%、设备全部拖延（只在被责令整改时修消防）、不营销、不保险、事件选最便宜的。
 * - balanced    均衡：人手略多于需求、日常保养 + 适时大修、节假日营销、合理租金。
 *
 * 事件选择：把选项效果（含概率分支的期望）折算成一个效用分，按各策略的权重选最高分。
 */
'use strict';

const Rng = require('../js/core/rng.js');

const STRATEGY_IDS = ['conservative', 'aggressive', 'cheap', 'balanced'];

/** 把选项效果（含 chance 分支）展开成期望效果向量 */
function expectedEffects(fx, p, acc) {
  acc = acc || {};
  const w = p === undefined ? 1 : p;
  const add = (k, v) => (acc[k] = (acc[k] || 0) + w * v);
  if (fx.cash) add('cash', fx.cash);
  for (const k of ['rep', 'clean', 'security', 'service', 'sat', 'ctxSat', 'competition', 'energyPrice']) {
    if (fx[k]) add(k, fx[k]);
  }
  if (fx.equip) for (const id of Object.keys(fx.equip)) add('equip', fx.equip[id]);
  if (fx.mods) {
    for (const m of fx.mods) {
      const v = m[1] * m[2];
      if (m[0] === 'traffic') add('traffic', v);
      else if (m[0] === 'sales') add('sales', v);
      else if (m[0] === 'rent') add('rent', m[3] === 'ctx' ? v * 0.08 : v);
      else if (m[0] === 'hazard') add('hazard', v);
      else if (m[0] === 'inspect') add('inspect', v);
      else if (m[0] === 'energy') add('energy', v);
      else if (m[0] === 'parking') add('traffic', v * 0.2);
      else if (m[0] === 'eventChance') add('risk', v);
    }
  }
  if (fx.vacate) add('vacate', 1);
  if (fx.staff) add('staff', fx.staff);
  if (fx.salary) add('salary', fx.salary);
  if (fx.popup) add('popup', 1);
  if (fx.prospect) add('prospect', fx.prospect);
  if (fx.followUp) add('followUp', 1);
  if (fx.incident) add('incident', fx.incident);
  if (fx.retrofit) add('retrofit', 1);
  if (fx.chance) {
    expectedEffects(fx.chance.then || {}, w * fx.chance.p, acc);
    expectedEffects(fx.chance.else || {}, w * (1 - fx.chance.p), acc);
  }
  return acc;
}

// 各策略的效用权重：cash 按每 1 万元计
const WEIGHTS = {
  balanced: {
    cash: 1,
    rep: 1.6,
    clean: 0.5,
    security: 0.8,
    service: 0.4,
    sat: 0.6,
    ctxSat: 0.15,
    equip: 0.35,
    traffic: 40,
    sales: 20,
    rent: -60,
    hazard: -10,
    inspect: 0.4,
    competition: -120,
    energyPrice: -40,
    energy: -40,
    vacate: -8,
    staff: 2,
    salary: -60,
    popup: 3,
    prospect: 1,
    followUp: -4,
    incident: -4,
    retrofit: 18,
    risk: -2
  },
  conservative: {
    cash: 0.7,
    rep: 2,
    clean: 0.8,
    security: 1.4,
    service: 0.6,
    sat: 0.8,
    ctxSat: 0.2,
    equip: 0.5,
    traffic: 20,
    sales: 10,
    rent: -40,
    hazard: -25,
    inspect: 0.8,
    competition: -100,
    energyPrice: -30,
    energy: -30,
    vacate: -10,
    staff: 3,
    salary: -40,
    popup: 1,
    prospect: 1,
    followUp: -6,
    incident: -8,
    retrofit: 12,
    risk: -3
  },
  aggressive: {
    cash: 0.6,
    rep: 1,
    clean: 0.2,
    security: 0.2,
    service: 0.2,
    sat: 0.3,
    ctxSat: 0.05,
    equip: 0.1,
    traffic: 90,
    sales: 40,
    rent: -40,
    hazard: -2,
    inspect: 0.1,
    competition: -150,
    energyPrice: -20,
    energy: -20,
    vacate: -5,
    staff: 1,
    salary: -40,
    popup: 4,
    prospect: 1,
    followUp: -1,
    incident: -1,
    retrofit: 5,
    risk: -1
  },
  cheap: {
    cash: 10,
    rep: 0.2,
    clean: 0.05,
    security: 0.05,
    service: 0.05,
    sat: 0.05,
    ctxSat: 0,
    equip: 0.02,
    traffic: 2,
    sales: 1,
    rent: -40,
    hazard: 0,
    inspect: 0,
    competition: -10,
    energyPrice: -10,
    energy: -10,
    vacate: -1,
    staff: 0.5,
    salary: -100,
    popup: 1,
    prospect: 0.2,
    followUp: 0,
    incident: 0,
    retrofit: 0,
    risk: 0
  }
};

function utility(fx, w) {
  const e = expectedEffects(fx);
  let u = 0;
  for (const k of Object.keys(e)) {
    if (w[k] === undefined) continue;
    u += k === 'cash' ? (e[k] / 10000) * w.cash : e[k] * w[k];
  }
  return u;
}

function resolveEvents(E, s, w) {
  let guard = 0;
  while (s.pending.length && guard++ < 10) {
    const ev = s.pending[0];
    const opts = E.eventOptions(s, ev)
      .filter((x) => x.av.ok)
      .map((x) => x.opt);
    let best = opts[0];
    let bestU = -Infinity;
    for (const o of opts) {
      const u = utility(o, w);
      if (u > bestU) {
        bestU = u;
        best = o;
      }
    }
    const r = E.respondEvent(s, ev.uid, best.id);
    if (!r.ok) throw new Error('respondEvent failed: ' + r.error);
  }
}

/** 二分查找：让成交概率接近目标值的最高租金 */
function rentForChance(E, s, unitId, p, terms, target) {
  let lo = 1;
  let hi = 2000;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    const q = E.quote(s, unitId, p.uid, Object.assign({}, terms, { rent: mid }));
    if (!q.ok) return null;
    if (q.chance >= target) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo);
}

/** 挑商户：品质 + 抗风险能力；主力店在开业主力店少于 anchorCap 家时加分，否则减分（租金低） */
function prospectScore(E, s, p, cfg) {
  let bonus = 0;
  if (p.format === 'anchor') {
    const anchors = E.allLeases(s).filter((x) => x.l.tenant.format === 'anchor').length;
    bonus = anchors < (cfg.anchorCap === undefined ? 2 : cfg.anchorCap) ? 0.6 : -0.3;
  }
  return p.quality + p.resilience / 200 + bonus;
}

function leaseVacant(E, s, cfg) {
  const vacant = E.UNITS.filter((u) => {
    const us = E.unitState(s, u.id);
    return !us.lease && !us.works;
  }).sort((a, b) => E.weightOf(b) - E.weightOf(a));
  for (const u of vacant) {
    const us = E.unitState(s, u.id);
    let tries = 0;
    while (tries++ < 4) {
      const cands = s.prospects.filter((p) => E.fits(u, us, p.format));
      if (!cands.length) break;
      cands.sort((a, b) => prospectScore(E, s, b, cfg) - prospectScore(E, s, a, cfg));
      const p = cands[0];
      const opts = E.leaseOptionsFor(p.format);
      const lease = opts.includes(p.leasePref) ? p.leasePref : opts[opts.length - 1];
      const maxFree = p.format === 'popup' ? 0 : Math.min(E.B.leasing.maxFree, lease - 1);
      const terms = { lease, free: Math.min(p.fitout, maxFree), pct: p.format === 'popup' ? 0 : cfg.pct || 0 };
      const target = Math.min(0.95, cfg.chance + 0.08 * (tries - 1));
      const rent = rentForChance(E, s, u.id, p, terms, target);
      if (!rent) break;
      const r = E.negotiate(s, u.id, p.uid, Object.assign({}, terms, { rent }));
      if (!r.ok) break;
      if (r.accepted) break;
    }
  }
}

function staffTo(E, s, mult, reserve) {
  const d = E.derive(s);
  const plan = {};
  for (const dept of E.DEPTS) {
    plan[dept] = Math.max(1, Math.min(E.B.staff.maxHeadcount, Math.ceil(d.needs[dept] * mult - 0.15)));
  }
  const c = E.staffPlanCost(s, plan);
  if (c.ok && s.cash - c.cost > (reserve || 0)) E.applyStaffPlan(s, plan);
}

function renewals(E, s, rule) {
  const d = E.derive(s);
  for (const x of d.expiring) {
    const us = E.unitState(s, x.unitId);
    E.setRenewal(s, x.unitId, rule(us.lease));
  }
}

function loans(E, s, minCash, repayAbove) {
  const fc = E.forecast(s);
  const step = E.B.finance.loanStep;
  if (fc.cashEnd < minCash) {
    const need = Math.ceil((minCash - fc.cashEnd) / step) * step;
    const amt = Math.min(need, Math.floor(E.derive(s).loan.available / step) * step);
    if (amt > 0) E.borrow(s, amt);
  } else if (repayAbove && s.loan > 0 && s.cash > repayAbove) {
    const amt = Math.min(s.loan, Math.floor((s.cash - repayAbove) / step) * step);
    if (amt > 0) E.repay(s, amt);
  }
}

const POLICIES = {
  balanced(E, s) {
    const d = E.derive(s);
    resolveEvents(E, s, WEIGHTS.balanced);
    renewals(E, s, (l) => (l.sat >= 72 ? 0.05 : l.sat >= 52 ? 0 : -0.05));
    leaseVacant(E, s, { chance: 0.75, anchorCap: 2 });
    staffTo(E, s, 1.05, 300000);
    for (const id of E.EQUIP) {
      E.setMaintenance(s, id, 'routine');
      const cond = s.equipment[id].cond;
      const urgent = id === 'fire' && (s.fire.deadline || s.fire.closed || cond < 55);
      if ((cond < 45 || urgent) && s.cash - E.overhaulCost(s, id) > (urgent ? 100000 : 600000)) E.overhaul(s, id);
    }
    if (d.inspection.quarterEnd && d.inspection.chance < 0.9 && s.cash > 500000) E.firePrep(s);
    if (s.cash > 1200000) {
      for (const dept of E.DEPTS) {
        if (s.staff[dept].skill < 2 && E.train(s, dept).ok) break;
      }
    }
    const holiday = E.B.calendar.holidays.includes(d.cal);
    E.setMarketing(s, 'themed', holiday ? 40000 : 0);
    E.setMarketing(s, 'online', d.forecast.index < 0.95 ? 40000 : 20000);
    E.setMarketing(s, 'member', 0);
    E.setInsurance(s, 'basic');
    if (s.cash > 2000000) {
      const target = d.vacant.find((id) => {
        const us = E.unitState(s, id);
        return !us.works && us.refurb === 0 && E.UNIT[id].type === 'shop';
      });
      if (target) E.renovate(s, target, 'refurb');
    }
    loans(E, s, 400000, 1600000);
  },

  conservative(E, s) {
    const d = E.derive(s);
    resolveEvents(E, s, WEIGHTS.conservative);
    renewals(E, s, (l) => (l.sat >= 55 ? 0 : -0.05));
    leaseVacant(E, s, { chance: 0.85, anchorCap: 3 });
    staffTo(E, s, 1.15, 300000);
    for (const id of E.EQUIP) {
      E.setMaintenance(s, id, 'routine');
      const cond = s.equipment[id].cond;
      const urgent = id === 'fire' && (s.fire.deadline || s.fire.closed || cond < 60);
      if ((cond < 55 || urgent) && s.cash - E.overhaulCost(s, id) > (urgent ? 100000 : 800000)) E.overhaul(s, id);
    }
    if (d.inspection.quarterEnd && s.cash > 300000) E.firePrep(s);
    if (s.cash > 1000000) {
      for (const dept of E.DEPTS) {
        if (s.staff[dept].skill < 3 && E.train(s, dept).ok) break;
      }
    }
    E.setMarketing(s, 'online', 10000);
    E.setMarketing(s, 'themed', 0);
    E.setMarketing(s, 'member', 0);
    E.setInsurance(s, 'full');
    loans(E, s, 200000, 1200000);
  },

  aggressive(E, s) {
    resolveEvents(E, s, WEIGHTS.aggressive);
    renewals(E, s, () => 0.1);
    leaseVacant(E, s, { chance: 0.55, pct: 0.08, anchorCap: 1 });
    staffTo(E, s, 0.95, 0);
    for (const id of E.EQUIP) {
      E.setMaintenance(s, id, 'routine');
      const cond = s.equipment[id].cond;
      const urgent = id === 'fire' && (s.fire.deadline || s.fire.closed);
      if ((cond < 35 || urgent) && s.cash - E.overhaulCost(s, id) > 0) E.overhaul(s, id);
    }
    E.setInsurance(s, 'none');
    // 一开局就把贷款额度用满，营销按固定的高预算投放（每月 24 万），不看现金
    const avail = E.derive(s).loan.available;
    if (avail > 0) E.borrow(s, avail);
    E.setMarketing(s, 'online', 80000);
    E.setMarketing(s, 'themed', 120000);
    E.setMarketing(s, 'member', 40000);
  },

  cheap(E, s) {
    resolveEvents(E, s, WEIGHTS.cheap);
    renewals(E, s, () => 0);
    leaseVacant(E, s, { chance: 0.75, anchorCap: 3 });
    staffTo(E, s, 0.6, 0);
    for (const id of E.EQUIP) E.setMaintenance(s, id, 'defer');
    // 只在被责令整改 / 停业时才修消防（被动合规）
    if ((s.fire.deadline || s.fire.closed) && s.cash > E.overhaulCost(s, 'fire')) E.overhaul(s, 'fire');
    E.setMarketing(s, 'online', 0);
    E.setMarketing(s, 'themed', 0);
    E.setMarketing(s, 'member', 0);
    E.setInsurance(s, 'none');
  }
};

/**
 * 跑一局。
 * @returns {object} 结果摘要
 */
function runGame(E, strategy, seed, settings) {
  const s = E.newGame(Object.assign({ seed }, settings || {}));
  const policy = POLICIES[strategy];
  let guard = 0;
  while (s.phase === E.PHASE.DECISION && guard++ < 100) {
    policy(E, s, Rng.create(seed, 'policy', s.month));
    // 策略没处理完的事件（理论上不会发生）按第一个可选项处理
    resolveEvents(E, s, WEIGHTS.cheap);
    const r = E.endMonth(s);
    if (!r.ok) throw new Error('endMonth failed: ' + r.error);
  }
  const h = s.history;
  const last = h[h.length - 1];
  return {
    seed,
    strategy,
    reason: s.ended.reason,
    month: s.ended.month,
    score: s.ended.score,
    grade: s.ended.grade,
    passed: s.ended.passed,
    parts: s.ended.parts,
    cumNet: h.reduce((a, r) => a + r.net, 0),
    finalCash: s.cash,
    finalLoan: s.loan,
    finalOccupancy: last.occupancy,
    avgOccupancy: h.reduce((a, r) => a + r.occupancy, 0) / h.length,
    avgIndex: h.reduce((a, r) => a + r.index, 0) / h.length,
    avgSat: h.reduce((a, r) => a + r.satisfaction, 0) / h.length,
    avgSecurity: h.reduce((a, r) => a + r.security, 0) / h.length,
    finalRep: last.rep,
    incidents: s.stats.incidents,
    accidents: s.stats.accidents,
    inspectionsFailed: s.stats.inspectionsFailed,
    exits: s.stats.exits,
    signed: s.stats.leasesSigned
  };
}

module.exports = { STRATEGY_IDS, POLICIES, WEIGHTS, runGame, expectedEffects, utility };
