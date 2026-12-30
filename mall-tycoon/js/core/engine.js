/**
 * 游戏引擎（纯逻辑，不碰 DOM）。
 *
 * 用法：const engine = MallEngine.create(MallBalance.BALANCE);
 *       const s = engine.newGame({ seed: '示例广场', difficulty: 'standard' });
 *       engine.negotiate(s, '1F-03', s.prospects[0].uid, { rent: 200, lease: 24, free: 1, pct: 0 });
 *       engine.endMonth(s);
 *
 * 设计要点：
 * - 状态是普通 JSON 对象，引擎函数原地修改它；存档 = JSON 序列化。
 * - 所有资金变动都经过 income / expense / loanFlow / depositFlow 四个记账函数，
 *   所以「月现金变化 = 收入 − 支出 + 贷款净额 + 押金净额」由构造保证，单测再独立验证。
 * - 随机数按（种子, 用途, 月份, …）派生，见 rng.js。
 * - 动作函数校验失败时返回 { ok: false, error }，且不修改状态。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./rng.js'), require('./util.js'), require('./events.js'));
  } else {
    root.MallEngine = factory(root.MallRng, root.MallUtil, root.MallEvents);
  }
})(typeof self !== 'undefined' ? self : this, function (Rng, U, Events) {
  'use strict';

  const { clamp, clamp01, sigmoid, round, sum, mean } = U;

  const PHASE = { DECISION: 'decision', OVER: 'over' };
  const INSURANCE_TIERS = ['none', 'basic', 'full'];
  const MAINT_MODES = ['defer', 'routine'];
  // 每种业态的店名词条数量（语言包 name.noun.<业态>.<序号>）
  const NAME_NOUNS = { anchor: 6, dining: 8, retail: 8, entertainment: 6, service: 7, popup: 5 };
  const NAME_PERSONS = 6;
  const LOG_MAX = 400;

  const INCOME_CATS = ['rent', 'pctRent', 'mgmtFee', 'parking', 'other'];
  const EXPENSE_CATS = [
    'ownerLease',
    'staff',
    'hr',
    'energy',
    'maintenance',
    'repairs',
    'marketing',
    'insurance',
    'overhead',
    'interest',
    'fines',
    'events',
    'accident',
    'renovation',
    'compensation',
    'badDebt'
  ];

  function err(code, extra) {
    return Object.assign({ ok: false, error: code }, extra || {});
  }

  function emptyLedger() {
    const income = {};
    const expense = {};
    INCOME_CATS.forEach((k) => (income[k] = 0));
    EXPENSE_CATS.forEach((k) => (expense[k] = 0));
    return { income, expense, loanFlow: 0, depositFlow: 0 };
  }

  /**
   * 创建绑定某份数值配置的引擎实例。
   * @param {object} B balance 配置（见 balance.js）
   */
  function create(B) {
    const FORMATS = Object.keys(B.formats);
    const DEPTS = Object.keys(B.staff.depts);
    const EQUIP = Object.keys(B.equipment.items);
    const CHANNELS = Object.keys(B.marketing.channels);
    const UNITS = B.mall.units;
    const UNIT = {};
    UNITS.forEach((u) => (UNIT[u.id] = u));
    const TOTAL_AREA = sum(UNITS, (u) => u.area);
    const weightOf = (u) => Math.sqrt(u.area) * u.loc;
    const TOTAL_WEIGHT = sum(UNITS, weightOf);
    const MONTHS = B.game.months;
    const L = B.leasing;

    // ———————————————————— 基础工具 ————————————————————

    const diff = (s) => B.difficulty[s.settings.difficulty];
    const calOf = (m) => ((m - 1 + B.game.startCalMonth - 1) % 12) + 1;
    const yearOf = (m) => Math.floor((m - 1) / 12) + 1;
    const isRainy = (cal) => B.calendar.rainyMonths.includes(cal);
    const isHot = (cal) => B.calendar.hotMonths.includes(cal);
    const isCold = (cal) => B.calendar.coldMonths.includes(cal);
    const isHoliday = (cal) => B.calendar.holidays.includes(cal);
    const unitState = (s, id) => s.units.find((x) => x.id === id);

    function log(s, type, key, params) {
      s.log.push({ m: s.month, type, key, params: params || {} });
      if (s.log.length > LOG_MAX) s.log.splice(0, s.log.length - LOG_MAX);
    }

    const nameRef = (name) => ({ $name: name });

    // —— 记账：所有现金变动都走这里 ——
    function income(s, cat, amount) {
      const a = Math.round(amount);
      if (!a) return 0;
      s.ledger.income[cat] += a;
      s.cash += a;
      return a;
    }
    function expense(s, cat, amount) {
      const a = Math.round(amount);
      if (!a) return 0;
      s.ledger.expense[cat] += a;
      s.cash -= a;
      return a;
    }
    function loanFlow(s, amount) {
      const a = Math.round(amount);
      s.ledger.loanFlow += a;
      s.loan += a;
      s.cash += a;
    }
    function depositFlow(s, amount) {
      const a = Math.round(amount);
      s.ledger.depositFlow += a;
      s.cash += a;
    }
    /** 押金没收：负债转收入，现金不变 */
    function forfeit(s, amount) {
      const a = Math.round(amount);
      s.ledger.income.other += a;
      s.ledger.depositFlow -= a;
    }

    // ———————————————————— 铺位与商户 ————————————————————

    /** 业态能否进驻某铺位 */
    function fits(u, us, fmt) {
      if (u.type === 'kiosk') return fmt === 'popup';
      if (fmt === 'popup') return false;
      if (u.type === 'large') return fmt === 'anchor' || fmt === 'entertainment';
      if (fmt === 'anchor') return false;
      if (fmt === 'dining') return !!us.kitchen;
      if (fmt === 'entertainment') return u.area >= 250;
      return true;
    }

    /** 本月开业（已过装修期）的商户 */
    function openLeases(s, m) {
      const out = [];
      for (const us of s.units) {
        const l = us.lease;
        if (l && m >= l.opensAt) out.push({ u: UNIT[us.id], us, l });
      }
      return out;
    }

    function allLeases(s) {
      const out = [];
      for (const us of s.units) if (us.lease) out.push({ u: UNIT[us.id], us, l: us.lease });
      return out;
    }

    function makeName(s, rng, fmt) {
      for (let tries = 0; tries < 60; tries++) {
        const p = fmt === 'anchor' ? -1 : rng.int(0, NAME_PERSONS - 1);
        const n = rng.int(0, NAME_NOUNS[fmt] - 1);
        const key = fmt + ':' + p + ':' + n;
        if (!s.usedNames.includes(key)) {
          s.usedNames.push(key);
          return { f: fmt, p, n };
        }
      }
      const p = fmt === 'anchor' ? -1 : rng.int(0, NAME_PERSONS - 1);
      const n = rng.int(0, NAME_NOUNS[fmt] - 1);
      const k = s.usedNames.filter((x) => x.startsWith(fmt + ':' + p + ':' + n)).length + 1;
      s.usedNames.push(fmt + ':' + p + ':' + n + ':' + k);
      return { f: fmt, p, n, k };
    }

    function makeTraits(s, rng, fmt) {
      const F = B.formats[fmt];
      const repNorm = clamp01(s.idx.rep / 100);
      const skew = 1.3 - L.qualityRepK * repNorm;
      const quality = round(F.quality[0] + (F.quality[1] - F.quality[0]) * Math.pow(rng.next(), skew), 3);
      const resilience = Math.round(rng.float(F.resilience[0], F.resilience[1]));
      return { quality, resilience };
    }

    function makeProspect(s, rng, fmt, forMonth) {
      const F = B.formats[fmt];
      const t = makeTraits(s, rng, fmt);
      const leasePref =
        fmt === 'popup' ? rng.int(1, 3) : rng.weighted([12, 24, 36], (x) => (x === F.leasePref ? 3 : 1));
      const life = rng.int(L.prospectLife[0], L.prospectLife[1]);
      return {
        uid: 'p' + s.seq++,
        format: fmt,
        quality: t.quality,
        resilience: t.resilience,
        wtpNoise: round(clamp(Math.exp(rng.normal(0, L.wtpNoise)), 0.85, 1.18), 4),
        leasePref,
        fitout: F.fitout,
        patience: L.patience,
        expires: forMonth + life - 1,
        name: makeName(s, rng, fmt)
      };
    }

    /** 招商吸引力：客流趋势^0.8 × (0.85 + 0.3 × 口碑/100)。客流趋势是客流指数的指数移动平均 */
    function attractiveness(s) {
      return (
        Math.pow(Math.max(0.2, s.trend), L.attractTrafficExp) * (L.attractRepBase + (L.attractRepK * s.idx.rep) / 100)
      );
    }

    /** 0~1.2 的吸引力得分，决定每月新增意向商户数 */
    function attractScore(s) {
      return clamp(0.6 * ((s.trend - 0.6) / 0.8) + 0.4 * ((s.idx.rep - 30) / 60), 0, 1.2);
    }

    /** 市场参考租金（元/㎡/月）：业态参考租金 × 楼层 × 位置 × 翻新 × 吸引力 × 难度 */
    function marketRent(s, u, us, fmt) {
      const F = B.formats[fmt];
      return (
        F.refRent *
        B.mall.floorRent[u.floor] *
        u.loc *
        (1 + L.refurbWtp * us.refurb) *
        attractiveness(s) *
        diff(s).wtpMul
      );
    }

    /** 商户心理价位：市场参考租金 × 品质议价 × 个体差异 */
    function prospectWtp(s, p, u, us) {
      return marketRent(s, u, us, p.format) * (1 + L.qualityRentK * (0.5 - p.quality)) * p.wtpNoise;
    }

    /** 坪效（元/㎡/月）：参考坪效 × 楼层 × 位置 × 翻新 × 品质 × 客流指数^弹性 × 难度 */
    function salesPerM2(s, fmt, quality, u, us, index) {
      const F = B.formats[fmt];
      const T = B.traffic;
      return (
        F.salesPerM2 *
        B.mall.floorSales[u.floor] *
        u.loc *
        (1 + L.refurbSales * us.refurb) *
        (T.qualitySales[0] + T.qualitySales[1] * quality) *
        Math.pow(Math.max(0.05, index), T.salesElasticity) *
        diff(s).salesMul
      );
    }

    function leaseOptionsFor(fmt) {
      return fmt === 'popup' ? L.popupLeaseOptions : L.leaseOptions;
    }

    function normalizeTerms(fmt, terms) {
      const t = terms || {};
      const rent = Number(t.rent);
      const lease = Number(t.lease);
      const free = Number(t.free || 0);
      const pct = Number(t.pct || 0);
      if (!Number.isFinite(rent) || rent <= 0 || rent > 5000) return { error: 'badRent' };
      if (!leaseOptionsFor(fmt).includes(lease)) return { error: 'badLease' };
      const maxFree = fmt === 'popup' ? 0 : Math.min(L.maxFree, lease - 1);
      if (!Number.isInteger(free) || free < 0 || free > maxFree) return { error: 'badFree' };
      if (!Number.isFinite(pct) || pct < 0 || pct > L.maxPct + 1e-9) return { error: 'badPct' };
      return { rent: round(rent, 1), lease, free, pct: round(pct, 3) };
    }

    /**
     * 报价试算：不改状态、不消耗随机数。
     * @returns {{ok:boolean, chance?:number, market?:number, monthlyRent?:number, expSales?:number, deposit?:number, burden?:number, terms?:object, error?:string}}
     */
    function quote(s, unitId, prospectUid, terms) {
      const u = UNIT[unitId];
      const us = unitState(s, unitId);
      if (!u || !us) return err('badUnit');
      if (us.lease) return err('occupied');
      if (us.works) return err('underWorks');
      const p = s.prospects.find((x) => x.uid === prospectUid);
      if (!p) return err('badProspect');
      if (!fits(u, us, p.format)) return err('notFit');
      const t = normalizeTerms(p.format, terms);
      if (t.error) return err(t.error);
      const wtp = prospectWtp(s, p, u, us);
      const expM2 = salesPerM2(s, p.format, p.quality, u, us, s.lastIndex);
      const rentDue = Math.max(t.rent, t.pct * expM2);
      const effRent = (rentDue * (t.lease - t.free)) / t.lease;
      const leaseFit = 1 - (L.leaseMismatch * Math.abs(t.lease - p.leasePref)) / 6;
      const freeShort = Math.max(0, p.fitout - t.free);
      const value = wtp * leaseFit * (1 - L.freeShortfall * freeShort);
      const z = (value - effRent) / (L.spread * wtp);
      const chance = clamp(sigmoid(z), L.minChance, L.maxChance);
      const mgmt = B.finance.mgmtFeePerM2;
      return {
        ok: true,
        chance,
        terms: t,
        market: marketRent(s, u, us, p.format),
        monthlyRent: Math.round(t.rent * u.area),
        expSales: Math.round(expM2 * u.area),
        expPct: Math.round(Math.max(0, t.pct * expM2 - t.rent) * u.area),
        deposit: Math.round(L.depositMonths * t.rent * u.area),
        burden: (rentDue + mgmt) / expM2,
        healthy: B.formats[p.format].healthy
      };
    }

    function signLease(s, unitId, p, t) {
      const u = UNIT[unitId];
      const us = unitState(s, unitId);
      const F = B.formats[p.format];
      const deposit = Math.round(L.depositMonths * t.rent * u.area);
      us.lease = {
        tenant: { uid: p.uid, format: p.format, quality: p.quality, resilience: p.resilience, name: p.name },
        rent: t.rent,
        pct: t.pct,
        start: s.month,
        end: s.month + t.lease - 1,
        free: t.free,
        opensAt: s.month + F.fitout,
        deposit,
        leasePref: p.leasePref,
        renewal: null,
        sat: L.newTenantSat,
        lowMonths: 0,
        last: { sales: 0, rent: 0, pctRent: 0, mgmt: 0, burden: 0, stress: 0 }
      };
      depositFlow(s, deposit);
      s.prospects = s.prospects.filter((x) => x.uid !== p.uid);
      s.stats.leasesSigned++;
      s.monthStats.signed++;
      log(s, 'leasing', 'log.leaseSigned', {
        tenant: nameRef(p.name),
        unit: unitId,
        rent: { $money: t.rent },
        months: t.lease
      });
      return us.lease;
    }

    /**
     * 招商谈判：按 quote 的成交概率掷骰。失败会消耗对方 1 点耐心，耐心用完对方离开招商池。
     */
    function negotiate(s, unitId, prospectUid, terms) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const q = quote(s, unitId, prospectUid, terms);
      if (!q.ok) return q;
      const p = s.prospects.find((x) => x.uid === prospectUid);
      const attempt = L.patience - p.patience + 1;
      const roll = Rng.create(s.seed, 'nego', s.month, unitId, p.uid, attempt).next();
      s.stats.negotiations++;
      if (roll < q.chance) {
        const lease = signLease(s, unitId, p, q.terms);
        return { ok: true, accepted: true, chance: q.chance, lease };
      }
      p.patience--;
      log(s, 'leasing', 'log.negoFail', { tenant: nameRef(p.name), unit: unitId, left: p.patience });
      if (p.patience <= 0) s.prospects = s.prospects.filter((x) => x.uid !== p.uid);
      return { ok: true, accepted: false, chance: q.chance, patience: p.patience };
    }

    /** 让商户离开铺位。mode：forfeit（违约：坏账 + 没收押金）/ leave（主动违约退租：没收押金）/ refund（正常到期：退押金） */
    function vacateUnit(s, unitId, mode) {
      const us = unitState(s, unitId);
      if (!us || !us.lease) return false;
      const l = us.lease;
      if (mode === 'forfeit') {
        const unpaid = l.last.rent + l.last.pctRent + l.last.mgmt;
        if (unpaid > 0) expense(s, 'badDebt', unpaid);
        forfeit(s, l.deposit);
        s.stats.defaults++;
      } else if (mode === 'leave') {
        forfeit(s, l.deposit);
      } else {
        depositFlow(s, -l.deposit);
      }
      s.stats.exits++;
      us.lease = null;
      s.mods = s.mods.filter((x) => x.target !== unitId);
      return true;
    }

    /** 是否处在续约窗口：合同最后 renewalNotice 个月，且到期月在游戏结束之前 */
    function inRenewalWindow(l, m) {
      return l.end >= m && l.end - m < L.renewalNotice && l.end < MONTHS;
    }

    /** 续约概率：sigmoid((满意度 − 50)/9 − 0.15 × 调租百分点)，快闪店再 × 0.5 */
    function renewalChance(lease, change) {
      const z = (lease.sat - L.renewalSatMid) / L.renewalSatSpread - L.renewalChangeK * change * 100;
      let p = clamp(sigmoid(z), 0.03, 0.97);
      if (lease.tenant.format === 'popup') p *= L.popupRenewalMul;
      return p;
    }

    function setRenewal(s, unitId, change) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const us = unitState(s, unitId);
      if (!us || !us.lease) return err('badUnit');
      if (!inRenewalWindow(us.lease, s.month)) return err('notDue');
      if (!L.renewalOptions.some((x) => Math.abs(x - change) < 1e-9)) return err('badChange');
      us.lease.renewal = change;
      return { ok: true, chance: renewalChance(us.lease, change) };
    }

    /** 业主提前解约：赔 2 个月租金、退押金，铺位立即空出 */
    function terminate(s, unitId) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const u = UNIT[unitId];
      const us = unitState(s, unitId);
      if (!us || !us.lease) return err('badUnit');
      const l = us.lease;
      const comp = Math.round(L.terminationMonths * l.rent * u.area);
      if (comp + l.deposit > s.cash) return err('cash');
      expense(s, 'compensation', comp);
      log(s, 'leasing', 'log.terminated', { tenant: nameRef(l.tenant.name), unit: unitId, cost: { $money: comp } });
      vacateUnit(s, unitId, 'refund');
      return { ok: true, cost: comp };
    }

    function renovationCost(u, kind) {
      if (kind === 'refurb') return Math.round(Math.max(L.refurbMin, u.area * L.refurbCostPerM2));
      if (kind === 'kitchen') return L.kitchenCost;
      return 0;
    }

    function canRenovate(s, unitId, kind) {
      const u = UNIT[unitId];
      const us = unitState(s, unitId);
      if (!u || !us) return err('badUnit');
      if (us.lease) return err('occupied');
      if (us.works) return err('underWorks');
      if (kind === 'refurb') {
        if (us.refurb >= L.refurbMax) return err('maxRefurb');
      } else if (kind === 'kitchen') {
        if (u.type !== 'shop' || us.kitchen) return err('noKitchen');
        if (u.area < L.kitchenMinArea) return err('tooSmall');
      } else return err('badKind');
      const cost = renovationCost(u, kind);
      if (cost > s.cash) return err('cash', { cost });
      return { ok: true, cost };
    }

    /** 铺位改造：翻新（提升心理价位与坪效）或加装厨房排烟（允许餐饮）。本月施工，下月可招商。 */
    function renovate(s, unitId, kind) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const c = canRenovate(s, unitId, kind);
      if (!c.ok) return c;
      const us = unitState(s, unitId);
      expense(s, 'renovation', c.cost);
      us.works = { kind, until: s.month };
      log(s, 'leasing', 'log.renovate', { unit: unitId, kind: { $t: 'reno.' + kind }, cost: { $money: c.cost } });
      return { ok: true, cost: c.cost };
    }

    // ———————————————————— 人员 ————————————————————

    function staffNeeds(s, traffic) {
      const S = B.staff.depts;
      const open = openLeases(s, s.month);
      const count = (f) => open.filter((x) => x.l.tenant.format === f).length;
      return {
        security: S.security.needBase + traffic / S.security.trafficPerHead + S.security.perAnchor * count('anchor'),
        cleaning: S.cleaning.needBase + traffic / S.cleaning.trafficPerHead + S.cleaning.perDining * count('dining'),
        engineering: S.engineering.needBase + (S.engineering.perKm2 * TOTAL_AREA) / 1000,
        service: S.service.needBase + traffic / S.service.trafficPerHead + S.service.perTenant * open.length
      };
    }

    function coverageOf(s, needs) {
      const out = {};
      for (const d of DEPTS) {
        const st = s.staff[d];
        out[d] = needs[d] > 0 ? (st.n * (1 + B.staff.skillBonus * st.skill)) / needs[d] : 1;
      }
      return out;
    }

    const satCurve = (k, c) => 100 * (1 - Math.exp(-k * Math.max(0, c)));

    /** 拥挤度：客流指数超过拥挤阈值的部分 */
    function crowdOf(index) {
      return Math.max(0, (Number(index) || 0) - B.traffic.crowdThreshold);
    }

    /**
     * 安全、清洁、服务指数的目标值。安全指数：人员覆盖曲线 × 消防设施系数 × 拥挤系数
     * （客流指数每超出拥挤阈值 0.1，目标 −crowdSecurityK × 10%）。
     * @param {number} [index] 用来算拥挤度的客流指数（一般是上月的）
     */
    function indexTargets(s, cov, index) {
      const S = B.staff;
      const fire = s.equipment.fire.cond;
      const crowd = crowdOf(index === undefined ? s.lastIndex : index);
      return {
        security:
          satCurve(S.depts.security.k, cov.security) *
          (1 - S.fireWeight + (S.fireWeight * fire) / 100) *
          Math.max(0, 1 - B.traffic.crowdSecurityK * crowd),
        clean: satCurve(S.depts.cleaning.k, cov.cleaning),
        service: satCurve(S.depts.service.k, cov.service)
      };
    }

    function salaryOf(s, d) {
      return B.staff.depts[d].salary * s.salaryMul[d];
    }

    /**
     * 调整编制：plan = { security: 12, cleaning: 10, … }（目标人数）。招聘付半个月工资，解雇付 1 个月补偿。
     */
    function staffPlanCost(s, plan) {
      let cost = 0;
      const changes = {};
      for (const d of DEPTS) {
        if (plan[d] === undefined) continue;
        const target = Number(plan[d]);
        if (!Number.isInteger(target) || target < 0 || target > B.staff.maxHeadcount) return err('badHeadcount');
        const delta = target - s.staff[d].n;
        if (delta > 0) cost += delta * salaryOf(s, d) * B.staff.hireFeeMonths;
        if (delta < 0) cost += -delta * salaryOf(s, d) * B.staff.severanceMonths;
        if (delta) changes[d] = delta;
      }
      return { ok: true, cost: Math.round(cost), changes };
    }

    function applyStaffPlan(s, plan) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const c = staffPlanCost(s, plan);
      if (!c.ok) return c;
      if (c.cost > s.cash) return err('cash', { cost: c.cost });
      for (const d of Object.keys(c.changes)) {
        const st = s.staff[d];
        const delta = c.changes[d];
        if (delta > 0) st.skill = round((st.skill * st.n) / (st.n + delta), 3); // 新人稀释培训水平
        st.n += delta;
        log(s, 'ops', delta > 0 ? 'log.hired' : 'log.fired', { dept: { $t: 'dept.' + d }, n: Math.abs(delta) });
      }
      expense(s, 'hr', c.cost);
      return { ok: true, cost: c.cost };
    }

    function trainCost(s, d) {
      return Math.round(s.staff[d].n * B.staff.trainCostPerHead);
    }

    function train(s, d) {
      if (s.phase !== PHASE.DECISION) return err('over');
      if (!DEPTS.includes(d)) return err('badDept');
      const st = s.staff[d];
      if (st.trainedAt === s.month) return err('trainedThisMonth');
      if (st.skill >= B.staff.trainMax) return err('maxSkill');
      if (st.n === 0) return err('noStaff');
      const cost = trainCost(s, d);
      if (cost > s.cash) return err('cash', { cost });
      expense(s, 'hr', cost);
      st.skill = round(Math.min(B.staff.trainMax, Math.floor(st.skill + 1e-9) + 1), 3);
      st.trainedAt = s.month;
      log(s, 'ops', 'log.trained', { dept: { $t: 'dept.' + d }, level: st.skill });
      return { ok: true, cost };
    }

    // ———————————————————— 设备、能耗 ————————————————————

    function engWearMul(covEng) {
      const E = B.equipment;
      return E.engWear[0] - E.engWear[1] * Math.min(covEng, E.engCap);
    }

    /** 不含随机波动的月劣化量 */
    function wearOf(s, id, cal, covEng) {
      const E = B.equipment;
      const eq = s.equipment[id];
      let w = E.items[id].wear;
      if (id === 'hvac' && (isHot(cal) || isCold(cal))) w *= E.hvacSeasonWear;
      if (id === 'plumbing' && isRainy(cal)) w *= E.plumbingRainyWear;
      if (eq.mode === 'routine' || eq.overhaul) w *= E.routineWearMul;
      return w * engWearMul(covEng);
    }

    function breakChance(cond) {
      return B.equipment.breakK * Math.pow(1 - clamp(cond, 0, 100) / 100, 2);
    }

    function setMaintenance(s, id, mode) {
      if (s.phase !== PHASE.DECISION) return err('over');
      if (!EQUIP.includes(id)) return err('badEquip');
      if (!MAINT_MODES.includes(mode)) return err('badMode');
      s.equipment[id].mode = mode;
      return { ok: true };
    }

    function overhaulCost(s, id) {
      return Math.round(B.equipment.items[id].overhaulCost * diff(s).costMul);
    }

    /** 安排大修：立即付款，月末结算时恢复状态 */
    function overhaul(s, id) {
      if (s.phase !== PHASE.DECISION) return err('over');
      if (!EQUIP.includes(id)) return err('badEquip');
      const eq = s.equipment[id];
      if (eq.overhaul) return err('already');
      const cost = overhaulCost(s, id);
      if (cost > s.cash) return err('cash', { cost });
      expense(s, 'repairs', cost);
      eq.overhaul = true;
      log(s, 'ops', 'log.overhaul', { equip: { $t: 'equip.' + id }, cost: { $money: cost } });
      return { ok: true, cost };
    }

    function energyCost(s, cal, traffic, m) {
      const E = B.energy;
      const hv = s.equipment.hvac.cond;
      const base =
        TOTAL_AREA * E.perM2 * B.calendar.energySeason[cal - 1] * (1 + E.hvacInefficiency * (1 - hv / 100)) +
        traffic * E.perVisitor;
      return base * s.energyPrice * (s.retrofit ? 1 - E.retrofitSaving : 1) * (1 + modSum(s, 'energy', m));
    }

    function retrofit(s) {
      if (s.phase !== PHASE.DECISION) return err('over');
      if (s.retrofit) return err('already');
      const cost = B.energy.retrofitCost;
      if (cost > s.cash) return err('cash', { cost });
      expense(s, 'renovation', cost);
      s.retrofit = true;
      log(s, 'ops', 'log.retrofit', { cost: { $money: cost } });
      return { ok: true, cost };
    }

    // ———————————————————— 营销 ————————————————————

    function setMarketing(s, channel, spend) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const ch = B.marketing.channels[channel];
      if (!ch) return err('badChannel');
      const x = Number(spend);
      if (!Number.isFinite(x) || x < 0 || x > ch.maxSpend) return err('badSpend');
      s.marketing[channel] = Math.round(x / B.marketing.step) * B.marketing.step;
      return { ok: true };
    }

    /** 单渠道提升：max × (1 − e^(−花费/scale))，主题活动在节假日 × 1.4 */
    function channelBoost(c, spend, cal) {
      const ch = B.marketing.channels[c];
      let b = ch.max * (1 - Math.exp(-spend / ch.scale));
      if (ch.holidayMul && isHoliday(cal)) b *= ch.holidayMul;
      return b;
    }

    function marketingEffect(s, cal, plan) {
      const M = B.marketing;
      const mk = plan || s.marketing;
      let prod = 1;
      let salesBoost = 0;
      let rep = 0;
      let sat = 0;
      let spend = 0;
      const per = {};
      for (const c of CHANNELS) {
        const ch = M.channels[c];
        const x = mk[c] || 0;
        spend += x;
        const b = channelBoost(c, x, cal);
        per[c] = b;
        prod *= 1 - b;
        if (ch.salesMax) salesBoost += ch.salesMax * (1 - Math.exp(-x / ch.scale));
        if (ch.repPer50k) rep += Math.min(ch.repMax, (ch.repPer50k * x) / 50000);
        if (ch.sat && x > 0) sat += ch.sat;
      }
      const raw = 1 - prod;
      const fresh = raw * (1 - s.mkt.fatigue);
      const boost = fresh + M.carryover * s.mkt.lastBoost;
      return { raw, fresh, boost, salesBoost, rep, sat, spend, per, fatigue: s.mkt.fatigue };
    }

    // ———————————————————— 临时效果（mods） ————————————————————

    function activeMods(s, type, m, target) {
      // target 省略时只取全局效果；给了 target 时只取作用于该铺位 / 该事件的效果
      return s.mods.filter(
        (x) =>
          x.type === type && x.from <= m && x.until >= m && (target === undefined ? !x.target : x.target === target)
      );
    }

    function modSum(s, type, m, target) {
      return sum(activeMods(s, type, m, target), (x) => x.value);
    }

    function modProduct(s, type, m, target) {
      let p = 1;
      for (const x of activeMods(s, type, m, target)) p *= 1 + x.value;
      return p;
    }

    function addMod(s, type, value, from, months, target, src) {
      s.mods.push({ type, value, from, until: from + months - 1, target: target || null, src: src || null });
    }

    // ———————————————————— 客流 ————————————————————

    function mixScoreOf(open) {
      const T = B.traffic;
      const list = open.filter((x) => x.l.tenant.format !== 'popup');
      if (!list.length) return 0;
      let tv = 0;
      for (const f of Object.keys(T.mixTarget)) {
        const share = list.filter((x) => x.l.tenant.format === f).length / list.length;
        tv += Math.abs(share - T.mixTarget[f]);
      }
      return clamp01(1 - tv / 2);
    }

    /**
     * 客流模型：客流 = 基准客流 × 各系数连乘。返回各系数，界面用来解释「客流为什么变了」。
     * @param {object} s
     * @param {{m:number, cal:number, mk:object, noise?:number}} o
     */
    function trafficModel(s, o) {
      const T = B.traffic;
      const m = o.m;
      const cal = o.cal;
      const open = openLeases(s, m);
      const share = sum(open, (x) => weightOf(x.u)) / TOTAL_WEIGHT;
      const mixScore = mixScoreOf(open);
      const anchors = Math.min(T.anchorMax, open.filter((x) => x.l.tenant.format === 'anchor').length);
      const wq = sum(open, (x) => weightOf(x.u));
      const avgQ = wq > 0 ? sum(open, (x) => weightOf(x.u) * x.l.tenant.quality) / wq : 0;
      let equip = 1;
      for (const id of EQUIP) {
        const pen = T.equipPenalty[id];
        const c = s.equipment[id].cond;
        if (pen > 0 && c < T.equipThreshold) {
          let p = (pen * (T.equipThreshold - c)) / T.equipThreshold;
          if (id === 'hvac' && (isHot(cal) || isCold(cal))) p *= T.hvacSeasonMul;
          equip *= 1 - p;
        }
      }
      let works = 1;
      for (const id of EQUIP) if (s.equipment[id].overhaul) works *= 1 + B.equipment.items[id].overhaulTraffic;
      const factors = {
        season: B.calendar.trafficSeason[cal - 1],
        cond: B.trafficCond[s.settings.trafficCond],
        open: T.open[0] + T.open[1] * share,
        mix: T.mix[0] + T.mix[1] * mixScore,
        anchor: 1 + T.anchorBoost * anchors,
        quality: T.quality[0] + T.quality[1] * avgQ,
        rep: T.rep[0] + (T.rep[1] * s.idx.rep) / 100,
        marketing: 1 + o.mk.boost,
        clean: T.clean[0] + (T.clean[1] * s.idx.clean) / 100,
        safety: T.safety[0] + (T.safety[1] * s.idx.security) / 100,
        equipment: equip * works,
        competition: 1 - s.competition,
        events: modProduct(s, 'traffic', m) * (s.fire.closed ? 1 + B.safety.inspection.closureTraffic : 1),
        noise: o.noise === undefined ? 1 : o.noise
      };
      let index = 1;
      for (const k of Object.keys(factors)) index *= factors[k];
      index = Math.max(0.05, index);
      return { traffic: Math.round(T.ref * index), index, factors, mixScore, share, avgQ, anchors };
    }

    // ———————————————————— 安全与合规 ————————————————————

    function inspectionScore(s, m) {
      const I = B.safety.inspection;
      return (
        I.weights.fire * s.equipment.fire.cond +
        I.weights.security * s.idx.security +
        I.weights.clean * s.idx.clean +
        (s.fire.prep ? I.prepBonus : 0) +
        modSum(s, 'inspect', m)
      );
    }

    function inspectionPassChance(s, m) {
      const I = B.safety.inspection;
      return clamp(sigmoid((inspectionScore(s, m) - I.mid) / I.spread), 0.01, 0.99);
    }

    function firePrep(s) {
      if (s.phase !== PHASE.DECISION) return err('over');
      if (s.fire.prep) return err('already');
      const cost = Math.round(B.safety.inspection.prepCost * diff(s).costMul);
      if (cost > s.cash) return err('cash', { cost });
      expense(s, 'repairs', cost);
      s.fire.prep = true;
      log(s, 'safety', 'log.firePrep', { cost: { $money: cost } });
      return { ok: true, cost };
    }

    function accidentHazard(s, index, m) {
      const A = B.safety.accident;
      const fire = s.equipment.fire.cond;
      const sec = s.idx.security;
      const dining = openLeases(s, m).filter((x) => x.l.tenant.format === 'dining').length;
      let h =
        A.base *
        diff(s).accidentMul *
        Math.exp(A.fireK * (1 - fire / 100)) *
        Math.exp(A.securityK * (1 - sec / 100)) *
        (1 + A.diningK * dining) *
        (1 + A.crowdK * crowdOf(index));
      h *= modProduct(s, 'hazard', m);
      return clamp(h, 0, 0.5);
    }

    // ———————————————————— 财务 ————————————————————

    function loanLimit(s) {
      return diff(s).loanLimit;
    }

    function borrow(s, amount) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const a = Number(amount);
      const step = B.finance.loanStep;
      if (!Number.isFinite(a) || a <= 0 || a % step !== 0) return err('badAmount');
      if (s.loan + a > loanLimit(s)) return err('overLimit');
      loanFlow(s, a);
      log(s, 'finance', 'log.borrow', { amount: { $money: a } });
      return { ok: true };
    }

    function repay(s, amount) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const a = Number(amount);
      const step = B.finance.loanStep;
      if (!Number.isFinite(a) || a <= 0 || (a % step !== 0 && a !== s.loan)) return err('badAmount');
      if (a > s.loan) return err('overRepay');
      if (a > s.cash) return err('cash');
      loanFlow(s, -a);
      log(s, 'finance', 'log.repay', { amount: { $money: a } });
      return { ok: true };
    }

    function setInsurance(s, tier) {
      if (s.phase !== PHASE.DECISION) return err('over');
      if (!INSURANCE_TIERS.includes(tier)) return err('badTier');
      s.insuranceNext = tier;
      return { ok: true };
    }

    function depositsTotal(s) {
      return sum(allLeases(s), (x) => x.l.deposit);
    }

    // ———————————————————— 事件 ————————————————————

    function optionCost(s, opt) {
      if (!opt.cash || opt.cash > 0) return 0;
      let cost = -opt.cash * diff(s).costMul;
      if (opt.insured) cost *= 1 - B.finance.insurance[s.insurance].cover;
      return Math.round(cost);
    }

    function leaseOfCtx(s, ctx) {
      if (!ctx || !ctx.unitId || !ctx.tenantUid) return null;
      const us = unitState(s, ctx.unitId);
      return us && us.lease && us.lease.tenant.uid === ctx.tenantUid ? us.lease : null;
    }

    /** 选项是否可选：钱够不够、前置条件是否满足 */
    function optionAvailability(s, ev, opt) {
      const cost = optionCost(s, opt);
      if (cost > 0 && cost > s.cash) return { ok: false, reason: 'cash', cost };
      const r = opt.requires;
      if (r) {
        if (r.clean !== undefined && s.idx.clean < r.clean) return { ok: false, reason: 'reqClean', value: r.clean };
        if (r.security !== undefined && s.idx.security < r.security) {
          return { ok: false, reason: 'reqSecurity', value: r.security };
        }
        if (r.equip) {
          for (const id of Object.keys(r.equip)) {
            if (s.equipment[id].cond < r.equip[id]) {
              return { ok: false, reason: 'reqEquip', equip: id, value: r.equip[id] };
            }
          }
        }
        if (r.noRetrofit && s.retrofit) return { ok: false, reason: 'reqNoRetrofit' };
      }
      if (opt.popup) {
        const us = ev.ctx && unitState(s, ev.ctx.unitId);
        if (!us || us.lease || us.works) return { ok: false, reason: 'reqVacant' };
      }
      return { ok: true, cost };
    }

    function createPopup(s, unitId, months, srcUid) {
      const u = UNIT[unitId];
      const us = unitState(s, unitId);
      const rng = Rng.create(s.seed, 'popup', srcUid);
      const p = makeProspect(s, rng, 'popup', s.month);
      const rent = round(marketRent(s, u, us, 'popup'), 1);
      return signLease(s, unitId, p, { rent, lease: months, free: 0, pct: 0 });
    }

    /**
     * 应用一组事件效果（选项数据），可递归处理 chance 分支。
     * @returns {{cash:number, branch:string|null}}
     */
    function applyEffects(s, fx, ev, rng, out) {
      out = out || { cash: 0, branch: null };
      const ctx = ev.ctx || {};
      if (fx.cash) {
        if (fx.cash < 0) out.cash -= expense(s, 'events', optionCost(s, fx));
        else out.cash += income(s, 'other', fx.cash);
      }
      for (const k of ['rep', 'clean', 'security', 'service']) {
        if (fx[k]) s.idx[k] = clamp(s.idx[k] + fx[k], 0, 100);
      }
      if (fx.sat) for (const x of allLeases(s)) x.l.sat = clamp(x.l.sat + fx.sat, 0, 100);
      if (fx.ctxSat) {
        const l = leaseOfCtx(s, ctx);
        if (l) l.sat = clamp(l.sat + fx.ctxSat, 0, 100);
      }
      if (fx.equip) {
        for (const id of Object.keys(fx.equip)) {
          s.equipment[id].cond = clamp(s.equipment[id].cond + fx.equip[id], 0, 100);
        }
      }
      if (fx.mods) {
        for (const md of fx.mods) {
          const target = md[3] === 'ctx' ? ctx.unitId || null : md[3] || null;
          if (md[3] === 'ctx' && !leaseOfCtx(s, ctx)) continue;
          addMod(s, md[0], md[1], s.month, md[2], target, ev.id);
        }
      }
      if (fx.competition) s.competition = round(clamp(s.competition + fx.competition, 0, 0.4), 4);
      if (fx.energyPrice) s.energyPrice = round(s.energyPrice * (1 + fx.energyPrice), 4);
      if (fx.retrofit) s.retrofit = true;
      if (fx.vacate && leaseOfCtx(s, ctx)) vacateUnit(s, ctx.unitId, fx.vacate);
      if (fx.staff && ctx.dept) s.staff[ctx.dept].n = Math.max(0, s.staff[ctx.dept].n + fx.staff);
      if (fx.salary && ctx.dept) s.salaryMul[ctx.dept] = round(s.salaryMul[ctx.dept] * (1 + fx.salary), 4);
      if (fx.popup && ctx.unitId) {
        const us = unitState(s, ctx.unitId);
        if (us && !us.lease && !us.works) createPopup(s, ctx.unitId, fx.popup, ev.uid);
      }
      if (fx.prospect) {
        const prng = Rng.create(s.seed, 'bonusProspect', ev.uid);
        const vacant = UNITS.filter((u) => !unitState(s, u.id).lease);
        const feasible = FORMATS.filter((f) => vacant.some((u) => fits(u, unitState(s, u.id), f)));
        for (let i = 0; i < fx.prospect && feasible.length && s.prospects.length < L.poolMax; i++) {
          const fmt = prng.weighted(feasible, (f) => B.formats[f].weight);
          s.prospects.push(makeProspect(s, prng, fmt, s.month));
        }
      }
      if (fx.followUp) s.forced.push(fx.followUp);
      if (fx.incident) {
        s.stats.incidents += fx.incident;
        s.incidentLog.push(s.month);
      }
      if (fx.chance) {
        const hit = rng.next() < fx.chance.p;
        out.branch = hit ? 'then' : 'else';
        const sub = hit ? fx.chance.then : fx.chance.else;
        if (sub) applyEffects(s, sub, ev, rng, out);
      }
      return out;
    }

    /**
     * 一个待决事件的全部选项及可选性。所有选项都因为钱不够而不可选时（例如重大事故的两个选项都要花钱），
     * 这些选项改为「强制可选」：费用照付，现金可以变成负数，月末先动用应急贷款，仍不够就资金链断裂。
     * 这样玩家永远不会被一个选不了的事件卡住。
     * @returns {{opt:object, av:object}[]}
     */
    function eventOptions(s, ev) {
      const P = B.events[ev.id];
      const list = P.options.map((opt) => ({ opt, av: optionAvailability(s, ev, opt) }));
      if (!list.some((x) => x.av.ok)) {
        for (const x of list) {
          if (x.av.reason === 'cash') x.av = { ok: true, cost: x.av.cost, forced: true };
        }
      }
      return list;
    }

    /** 处理待决事件：选一个选项，效果立即生效，费用计入当月 */
    function respondEvent(s, uid, optionId) {
      if (s.phase !== PHASE.DECISION) return err('over');
      const ev = s.pending.find((e) => e.uid === uid);
      if (!ev) return err('badEvent');
      const entry = eventOptions(s, ev).find((x) => x.opt.id === optionId);
      if (!entry) return err('badOption');
      const opt = entry.opt;
      const av = entry.av;
      if (!av.ok) return err(av.reason, av);
      const rng = Rng.create(s.seed, 'event', ev.uid, opt.id);
      const out = applyEffects(s, opt, ev, rng);
      s.pending = s.pending.filter((e) => e !== ev);
      s.stats.eventsHandled++;
      log(s, 'event', 'log.eventHandled', {
        event: { $t: 'event.' + ev.id + '.title' },
        option: { $t: 'event.' + ev.id + '.opt.' + opt.id },
        branch: out.branch ? { $t: 'ui.branch.' + out.branch } : ''
      });
      return { ok: true, branch: out.branch, cash: out.cash };
    }

    function ctxOfLease(x) {
      return { unitId: x.us.id, tenantUid: x.l.tenant.uid, tenant: x.l.tenant.name, format: x.l.tenant.format };
    }

    /**
     * 事件助手。事件在第 m 月结算时抽取、在第 m + 1 月月初出现并由玩家处理，
     * 所以日历类条件（节假日、雨季、冷暖季）和 minMonth、冷却都按「出现的月份」m + 1 判断；
     * 客流、覆盖率等状态类条件用刚结算完的第 m 月数据。
     */
    function buildHelpers(s, m, index, boost, coverage) {
      const open = openLeases(s, m);
      const shown = m + 1;
      const cal = calOf(shown);
      return {
        B,
        m: shown,
        settled: m,
        cal,
        index,
        crowd: crowdOf(index),
        boost,
        coverage,
        open,
        isRainy: isRainy(cal),
        isHot: isHot(cal),
        isCold: isCold(cal),
        isHoliday: isHoliday(cal),
        cond: (id) => s.equipment[id].cond,
        breakChance,
        countOpen: (f) => open.filter((x) => x.l.tenant.format === f).length,
        vacant: (type) =>
          UNITS.filter((u) => u.type === type && !unitState(s, u.id).lease && !unitState(s, u.id).works),
        recentIncidents: s.incidentLog.filter((x) => x > m - 3).length,
        // 每个事件用自己的随机数子流：某个事件能否触发，不受其他事件条件是否满足的影响
        rngFor: (id) => Rng.create(s.seed, 'm', m, 'ev', id),
        ctxOf: ctxOfLease,
        leaseOf: (ctx) => leaseOfCtx(s, ctx),
        vacate: (ctx, mode) => {
          if (leaseOfCtx(s, ctx)) vacateUnit(s, ctx.unitId, mode);
        }
      };
    }

    /**
     * 事件的月概率（已乘难度倍数与临时效果，截断到 0~0.95）。界面「风险」提示与单测共用。
     * @returns {number}
     */
    function eventProbability(s, def, H, ctx) {
      const P = B.events[def.id];
      const D = diff(s);
      let p = def.prob(s, H, ctx, P);
      p *= P.kind === 'bad' ? D.badEventMul : P.kind === 'good' ? D.goodEventMul : 1;
      p *= Math.max(0, 1 + modSum(s, 'eventChance', H.m, def.id));
      return clamp(Number.isFinite(p) ? p : 0, 0, 0.95);
    }

    /** 月末抽取下个月月初出现的随机事件（含上月选项预约的后续事件），最多 maxEventsPerMonth 个 */
    function rollEvents(s, H) {
      const cands = [];
      const forced = s.forced.slice();
      s.forced = [];
      for (const def of Events.LIST) {
        if (def.special) continue;
        const P = B.events[def.id];
        const isForced = forced.includes(def.id);
        const rng = H.rngFor(def.id);
        if (!isForced) {
          if ((s.cooldowns[def.id] || 0) > H.m) continue;
          if (P.max && (s.counts[def.id] || 0) >= P.max) continue;
          if (def.when && !def.when(s, H, P)) continue;
        }
        let ctx = def.pick ? def.pick(s, H, rng, P) : {};
        if (ctx === null) continue;
        ctx = ctx || {};
        const p = isForced ? 1 : eventProbability(s, def, H, ctx);
        const roll = rng.next();
        if (roll < p) cands.push({ id: def.id, ctx, priority: isForced ? 8 : P.priority || 1, tie: rng.next() });
      }
      cands.sort((a, b) => b.priority - a.priority || a.tie - b.tie);
      const room = Math.max(0, B.game.maxEventsPerMonth - s.pending.length);
      const picked = cands.slice(0, room);
      for (const c of picked) {
        const P = B.events[c.id];
        const def = Events.BY_ID[c.id];
        const ev = { uid: 'e' + s.seq++, id: c.id, month: H.m, ctx: c.ctx };
        s.pending.push(ev);
        s.cooldowns[c.id] = H.m + 1 + (P.cooldown || 0);
        s.counts[c.id] = (s.counts[c.id] || 0) + 1;
        if (P.incident) {
          s.stats.incidents += P.incident;
          s.incidentLog.push(H.m);
        }
        if (def.onTrigger) def.onTrigger(s, H, c.ctx);
        log(s, 'event', 'log.eventTriggered', {
          event: { $t: 'event.' + c.id + '.title' },
          tenant: c.ctx.tenant ? nameRef(c.ctx.tenant) : ''
        });
      }
      return picked.map((c) => c.id);
    }

    // ———————————————————— 评分与结局 ————————————————————

    function gradeOf(score) {
      for (const g of B.game.grades) if (score >= g[1]) return g[0];
      return B.game.grades[B.game.grades.length - 1][0];
    }

    /**
     * 综合评分（0~100）：盈利 30%、出租率 20%、客流 15%、满意度 15%、安全 10%、口碑 10%。
     * 各分项按全局平均值线性映射到 0~100；盈利目标按已玩月份折算。
     */
    function scoreOf(s) {
      const H = s.history;
      const S = B.score;
      if (!H.length) return { total: 0, parts: null, grade: '-', cumNet: 0 };
      const months = H.length;
      const D = diff(s);
      const lin = (x, lo, hi) => clamp01((x - lo) / (hi - lo)) * 100;
      const cumNet = sum(H, (r) => r.net);
      const target = (D.profitTarget * months) / MONTHS;
      const floor = (S.profitFloor * months) / MONTHS;
      const penalties =
        S.safety.incident * s.stats.incidents +
        S.safety.inspectionFail * s.stats.inspectionsFailed +
        S.safety.accident * s.stats.accidents;
      const parts = {
        profit: lin(cumNet, floor, target),
        occupancy: lin(
          mean(H, (r) => r.occupancy),
          S.occupancy[0],
          S.occupancy[1]
        ),
        traffic: lin(
          mean(H, (r) => r.index),
          S.traffic[0],
          S.traffic[1]
        ),
        satisfaction: lin(
          mean(H, (r) => r.satisfaction),
          S.satisfaction[0],
          S.satisfaction[1]
        ),
        safety: clamp(
          S.safety.avgWeight * mean(H, (r) => r.security) + (1 - S.safety.avgWeight) * Math.max(0, 100 - penalties),
          0,
          100
        ),
        reputation: lin(
          mean(H, (r) => r.rep),
          S.reputation[0],
          S.reputation[1]
        )
      };
      let total = 0;
      for (const k of Object.keys(S.weights)) total += S.weights[k] * parts[k];
      for (const k of Object.keys(parts)) parts[k] = round(parts[k], 1);
      total = round(total, 1);
      return { total, parts, grade: gradeOf(total), cumNet };
    }

    /**
     * 结局评级：提前结束（破产、安全事故）一律 F；完成 36 个月时按评分定级，
     * 但累计净利润低于 score.minProfit（默认 0，即亏损）时评级最高为 score.lossGrade（默认 C），也不算过关。
     */
    function verdictOf(s, reason) {
      const sc = scoreOf(s);
      const S = B.score;
      const failed = reason !== 'completed';
      const loss = sc.cumNet < S.minProfit;
      let grade = failed ? 'F' : sc.grade;
      if (!failed && loss) {
        const order = B.game.grades.map((g) => g[0]);
        if (order.indexOf(grade) < order.indexOf(S.lossGrade)) grade = S.lossGrade;
      }
      return {
        score: sc.total,
        parts: sc.parts,
        cumNet: sc.cumNet,
        grade,
        loss,
        passed: !failed && !loss && sc.total >= B.game.passScore
      };
    }

    function finish(s, reason) {
      const v = verdictOf(s, reason);
      s.ended = {
        reason,
        month: s.month,
        score: v.score,
        parts: v.parts,
        cumNet: v.cumNet,
        grade: v.grade,
        loss: v.loss,
        passed: v.passed
      };
      s.phase = PHASE.OVER;
      log(s, 'system', 'log.gameOver.' + reason, { score: v.score });
    }

    // ———————————————————— 新游戏 ————————————————————

    /**
     * 开新局。
     * @param {{seed?:string, difficulty?:string, funds?:string, trafficCond?:string, mallName?:string}} opts
     */
    function newGame(opts) {
      const o = opts || {};
      const seed = Rng.normalizeSeed(o.seed) || Rng.randomSeed();
      const difficulty = B.difficulty[o.difficulty] ? o.difficulty : 'standard';
      const funds = B.funds[o.funds] !== undefined ? o.funds : 'mid';
      const trafficCond = B.trafficCond[o.trafficCond] !== undefined ? o.trafficCond : 'normal';
      const mallName = String(o.mallName || '')
        .trim()
        .slice(0, 24);
      const D = B.difficulty[difficulty];
      const rng = Rng.create(seed, 'init');
      const s = {
        seed,
        mallName,
        settings: { difficulty, funds, trafficCond },
        month: 1,
        phase: PHASE.DECISION,
        cash: Math.round(D.cash * B.funds[funds]),
        monthOpenCash: 0,
        loan: 0,
        units: UNITS.map((u) => ({ id: u.id, kitchen: u.kitchen, refurb: 0, works: null, lease: null })),
        prospects: [],
        staff: {},
        salaryMul: {},
        equipment: {},
        marketing: {},
        mkt: { fatigue: 0, lastBoost: 0 },
        insurance: 'basic',
        insuranceNext: 'basic',
        idx: { security: 70, clean: 75, service: 65, rep: D.repStart },
        competition: D.competitionStart,
        energyPrice: 1,
        retrofit: false,
        mods: [],
        pending: [],
        forced: [],
        cooldowns: {},
        counts: {},
        fire: { prep: false, deadline: 0, closed: false },
        ledger: emptyLedger(),
        history: [],
        log: [],
        incidentLog: [],
        stats: {
          incidents: 0,
          accidents: 0,
          inspections: 0,
          inspectionsFailed: 0,
          leasesSigned: 0,
          renewals: 0,
          exits: 0,
          defaults: 0,
          negotiations: 0,
          eventsHandled: 0,
          peakTraffic: 0
        },
        monthStats: { signed: 0 },
        seq: 1,
        usedNames: [],
        lastTraffic: 0,
        lastIndex: 1,
        trend: 1,
        ended: null
      };
      for (const d of DEPTS) {
        s.staff[d] = { n: B.staff.depts[d].start, skill: B.staff.startSkill, trainedAt: 0 };
        s.salaryMul[d] = 1;
      }
      for (const id of EQUIP) {
        s.equipment[id] = {
          cond: round(rng.float(D.equipStart[0], D.equipStart[1]), 1),
          mode: 'routine',
          overhaul: false
        };
      }
      for (const c of CHANNELS) s.marketing[c] = 0;

      // —— 开局已有商户：先放主力店，再随机填标准铺 ——
      const target = Math.round(D.occupancyStart * UNITS.length);
      const anchorOrder = ['B1-01', '3F-01', '2F-01'].filter((id) => UNIT[id]);
      let placed = 0;
      const place = (u, fmt) => {
        const us = unitState(s, u.id);
        const F = B.formats[fmt];
        const t = makeTraits(s, rng, fmt);
        const lease = fmt === 'anchor' ? 36 : F.leasePref;
        const end = fmt === 'anchor' ? rng.int(12, 30) : rng.int(L.initialRemaining[0], L.initialRemaining[1]);
        const rent = round(
          F.refRent *
            B.mall.floorRent[u.floor] *
            u.loc *
            rng.float(L.initialRentRange[0], L.initialRentRange[1]) *
            D.wtpMul,
          1
        );
        us.lease = {
          tenant: {
            uid: 't' + s.seq++,
            format: fmt,
            quality: t.quality,
            resilience: t.resilience,
            name: makeName(s, rng, fmt)
          },
          rent,
          pct: 0,
          start: end - lease + 1,
          end,
          free: 0,
          opensAt: end - lease + 1,
          deposit: Math.round(L.depositMonths * rent * u.area),
          leasePref: lease,
          renewal: null,
          sat: round(rng.float(L.initialSatRange[0], L.initialSatRange[1]), 1),
          lowMonths: 0,
          last: { sales: 0, rent: 0, pctRent: 0, mgmt: 0, burden: 0, stress: 0 }
        };
        placed++;
      };
      for (const id of anchorOrder.slice(0, D.anchorsStart)) place(UNIT[id], 'anchor');
      const shops = rng.shuffle(UNITS.filter((u) => u.type === 'shop'));
      for (const u of shops) {
        if (placed >= target) break;
        const us = unitState(s, u.id);
        const options = FORMATS.filter((f) => f !== 'anchor' && f !== 'popup' && fits(u, us, f));
        place(
          u,
          rng.weighted(options, (f) => B.formats[f].weight)
        );
      }

      // —— 初始指数与基线客流（无随机波动） ——
      const cal = calOf(1);
      const mk = marketingEffect(s, cal);
      let tm = trafficModel(s, { m: 1, cal, mk });
      for (let i = 0; i < 3; i++) {
        const tg = indexTargets(s, coverageOf(s, staffNeeds(s, tm.traffic)), tm.index);
        s.idx.security = round(tg.security, 1);
        s.idx.clean = round(tg.clean, 1);
        s.idx.service = round(tg.service, 1);
        tm = trafficModel(s, { m: 1, cal, mk });
      }
      s.lastTraffic = tm.traffic;
      s.lastIndex = round(tm.index, 4);
      s.trend = s.lastIndex;
      s.baseline = { traffic: tm.traffic, index: s.lastIndex, occupancy: occupancyOf(s).area };
      refreshProspects(s, 1, L.initialProspects);
      s.monthOpenCash = s.cash;
      log(s, 'system', 'log.newGame', { seed: s.seed, difficulty: { $t: 'diff.' + difficulty } });
      return s;
    }

    function occupancyOf(s) {
      const leased = s.units.filter((x) => x.lease);
      return {
        area: sum(leased, (x) => UNIT[x.id].area) / TOTAL_AREA,
        units: leased.length / UNITS.length,
        leasedCount: leased.length,
        total: UNITS.length
      };
    }

    /**
     * 刷新招商池：去掉过期的意向商户，再按吸引力得分新增。
     * @param {number} [min] 新增后招商池至少有几家（开局用，让玩家第 1 个月就有商户可谈）
     */
    function refreshProspects(s, forMonth, min) {
      s.prospects = s.prospects.filter((p) => p.expires >= forMonth);
      const vacant = UNITS.filter((u) => {
        const us = unitState(s, u.id);
        return !us.lease;
      });
      if (!vacant.length) return 0;
      const rng = Rng.create(s.seed, 'prospects', forMonth);
      const feasible = FORMATS.filter((f) => vacant.some((u) => fits(u, unitState(s, u.id), f)));
      let n = Math.floor(L.newBase + L.newK * attractScore(s) + rng.next());
      if (min) n = Math.max(n, min - s.prospects.length);
      n = Math.max(0, Math.min(n, L.poolMax - s.prospects.length));
      let added = 0;
      for (let i = 0; i < n; i++) {
        let pool = feasible.slice();
        if (s.prospects.some((p) => p.format === 'anchor')) pool = pool.filter((f) => f !== 'anchor');
        if (!pool.length) break;
        const fmt = rng.weighted(pool, (f) => B.formats[f].weight);
        s.prospects.push(makeProspect(s, rng, fmt, forMonth));
        added++;
      }
      return added;
    }

    // ———————————————————— 月末结算 ————————————————————

    /**
     * 结束本月：按固定顺序结算客流、营业额、租金、成本、指数、合同、检查、事故、事件。
     * @returns {{ok:boolean, report?:object, ended?:object, error?:string}}
     */
    function endMonth(s) {
      if (s.phase !== PHASE.DECISION) return err('over');
      if (s.pending.length) return err('pendingEvents', { count: s.pending.length });
      const m = s.month;
      const cal = calOf(m);
      const D = diff(s);
      const rng = Rng.create(s.seed, 'month', m);
      const ins = B.finance.insurance[s.insurance];

      // 1) 人员覆盖率（按上月客流估算需求）→ 安全 / 清洁 / 服务指数向目标靠近
      const needs = staffNeeds(s, s.lastTraffic);
      const cov = coverageOf(s, needs);
      const tg = indexTargets(s, cov);
      const k = B.staff.indexSmoothing;
      s.idx.security = round(clamp(s.idx.security + k * (tg.security - s.idx.security), 0, 100), 2);
      s.idx.clean = round(clamp(s.idx.clean + k * (tg.clean - s.idx.clean), 0, 100), 2);
      s.idx.service = round(clamp(s.idx.service + k * (tg.service - s.idx.service), 0, 100), 2);

      // 2) 设备劣化、保养、大修
      const E = B.equipment;
      for (const id of EQUIP) {
        const eq = s.equipment[id];
        const noise = 1 + E.wearNoise * (rng.next() * 2 - 1);
        eq.cond -= wearOf(s, id, cal, cov.engineering) * noise;
        if (eq.overhaul) {
          eq.cond += E.items[id].overhaulGain * (E.overhaulEff[0] + E.overhaulEff[1] * Math.min(cov.engineering, 1));
        } else if (eq.mode === 'routine') {
          expense(s, 'maintenance', E.items[id].routineCost);
        }
        eq.cond = round(clamp(eq.cond, 0, 100), 2);
      }

      // 3) 营销
      const mk = marketingEffect(s, cal);
      expense(s, 'marketing', mk.spend);

      // 4) 客流（大修的施工影响在本月计入，结算完再清除大修标记）
      const tm = trafficModel(s, { m, cal, mk, noise: Math.exp(rng.normal(0, B.traffic.noise)) });
      for (const id of EQUIP) s.equipment[id].overhaul = false;
      const T = tm.traffic;
      s.stats.peakTraffic = Math.max(s.stats.peakTraffic, T);

      // 5) 商户：营业额、租金、物业费、满意度
      const N = B.tenants;
      const mgmtFee = B.finance.mgmtFeePerM2;
      const eqPenalty = ['elevator', 'hvac', 'power'].some((id) => s.equipment[id].cond < N.equipPenaltyBelow)
        ? N.equipPenalty
        : 0;
      const salesModAll = modSum(s, 'sales', m);
      const rentModAll = modSum(s, 'rent', m);
      let satSum = 0;
      let satCount = 0;
      for (const us of s.units) {
        const l = us.lease;
        if (!l) continue;
        const u = UNIT[us.id];
        const F = B.formats[l.tenant.format];
        const open = m >= l.opensAt;
        const sNoise = Math.exp(rng.normal(0, B.traffic.salesNoise));
        let sales = 0;
        if (open) {
          sales =
            salesPerM2(s, l.tenant.format, l.tenant.quality, u, us, tm.index) *
            u.area *
            (1 + mk.salesBoost + salesModAll + modSum(s, 'sales', m, us.id)) *
            sNoise;
          sales = Math.max(0, sales);
        }
        const inFree = m < l.start + l.free;
        const fixed = inFree ? 0 : l.rent * u.area * Math.max(0, 1 + rentModAll + modSum(s, 'rent', m, us.id));
        const pctPart = inFree ? 0 : Math.max(0, l.pct * sales - fixed);
        const mgmt = mgmtFee * u.area;
        const rFixed = income(s, 'rent', fixed);
        const rPct = income(s, 'pctRent', pctPart);
        const rMgmt = income(s, 'mgmtFee', mgmt);
        const burden = open && sales > 0 ? (fixed + pctPart + mgmt) / sales : 0;
        const stress = open ? Math.max(0, burden / F.healthy - 1) : 0;
        l.last = {
          sales: Math.round(sales),
          rent: rFixed,
          pctRent: rPct,
          mgmt: rMgmt,
          burden: round(burden, 4),
          stress: round(stress, 4)
        };
        if (open) {
          const rel = clamp((F.healthy - burden) / F.healthy, N.burdenClamp[0], N.burdenClamp[1]);
          const target = clamp(
            N.satBase +
              N.burdenK * rel +
              N.cleanK * (s.idx.clean - N.cleanRef) +
              N.securityK * (s.idx.security - N.securityRef) +
              N.serviceK * (s.idx.service - N.serviceRef) +
              N.repK * (s.idx.rep - N.repRef) -
              eqPenalty +
              mk.sat,
            0,
            100
          );
          l.sat = round(clamp(l.sat + N.smoothing * (target - l.sat), 0, 100), 2);
          satSum += l.sat;
          satCount++;
        }
        l.lowMonths = l.sat < L.earlyExitSat ? l.lowMonths + 1 : 0;
      }

      // 6) 停车收入
      income(s, 'parking', T * B.traffic.parkingShare * B.traffic.parkingFee * (1 + modSum(s, 'parking', m)));

      // 7) 固定与运营成本
      expense(s, 'ownerLease', D.ownerBase + B.finance.ownerShare * (s.ledger.income.rent + s.ledger.income.pctRent));
      expense(
        s,
        'staff',
        sum(DEPTS, (d) => s.staff[d].n * salaryOf(s, d))
      );
      expense(s, 'energy', energyCost(s, cal, T, m));
      expense(s, 'insurance', ins.premium);
      expense(s, 'overhead', B.finance.overhead * D.costMul);
      expense(s, 'interest', (s.loan * D.loanRate) / 12);

      // 8) 口碑
      const R = B.reputation;
      const popups = openLeases(s, m).filter((x) => x.l.tenant.format === 'popup').length;
      const repTarget =
        R.weights.clean * s.idx.clean +
        R.weights.security * s.idx.security +
        R.weights.service * s.idx.service +
        R.weights.quality * tm.avgQ * 100 +
        R.weights.mix * tm.mixScore * 100 +
        R.offset;
      s.idx.rep = round(
        clamp(s.idx.rep + R.smoothing * (repTarget - s.idx.rep) + R.popupBonus * popups + mk.rep, 0, 100),
        2
      );

      // 9) 合同：到期续约 / 退租；满意度长期过低提前退租
      const exits = [];
      const renewals = [];
      for (const us of s.units) {
        const l = us.lease;
        if (!l) continue;
        const u = UNIT[us.id];
        if (m === l.end && m < MONTHS) {
          const change = l.renewal === null || l.renewal === undefined ? 0 : l.renewal;
          const p = renewalChance(l, change);
          if (rng.next() < p) {
            const newRent = round(l.rent * (1 + change), 1);
            const newDeposit = Math.round(L.depositMonths * newRent * u.area);
            depositFlow(s, newDeposit - l.deposit);
            const len = l.tenant.format === 'popup' ? l.leasePref : Math.max(12, l.leasePref);
            l.rent = newRent;
            l.deposit = newDeposit;
            l.start = m + 1;
            l.end = m + len;
            l.free = 0;
            l.renewal = null;
            s.stats.renewals++;
            renewals.push(us.id);
            log(s, 'leasing', 'log.renewed', {
              tenant: nameRef(l.tenant.name),
              unit: us.id,
              change: { $pct: change },
              months: len
            });
          } else {
            exits.push(us.id);
            log(s, 'leasing', 'log.leaseEnded', { tenant: nameRef(l.tenant.name), unit: us.id });
            vacateUnit(s, us.id, 'refund');
          }
        } else if (l.lowMonths >= L.earlyExitMonths && rng.next() < L.earlyExitChance) {
          exits.push(us.id);
          log(s, 'leasing', 'log.earlyExit', { tenant: nameRef(l.tenant.name), unit: us.id });
          vacateUnit(s, us.id, 'leave');
        }
      }

      // 10) 改造完工
      for (const us of s.units) {
        if (us.works && us.works.until <= m) {
          if (us.works.kind === 'refurb') us.refurb = Math.min(L.refurbMax, us.refurb + 1);
          if (us.works.kind === 'kitchen') us.kitchen = true;
          log(s, 'leasing', 'log.worksDone', { unit: us.id, kind: { $t: 'reno.' + us.works.kind } });
          us.works = null;
        }
      }

      // 11) 消防检查与整改
      const I = B.safety.inspection;
      let inspection = null;
      if (I.months.includes(cal) && rng.next() < I.chance) {
        const chance = inspectionPassChance(s, m);
        const passed = rng.next() < chance;
        s.stats.inspections++;
        s.fire.prep = false;
        inspection = { passed, chance: round(chance, 4) };
        if (passed) {
          log(s, 'safety', 'log.inspectionPass', {});
        } else {
          s.stats.inspectionsFailed++;
          expense(s, 'fines', I.fine);
          if (!s.fire.deadline) s.fire.deadline = m + I.deadline;
          inspection.deadline = s.fire.deadline;
          log(s, 'safety', 'log.inspectionFail', { fine: { $money: I.fine }, deadline: s.fire.deadline });
        }
      }
      const fireOk = s.equipment.fire.cond >= I.fixThreshold;
      if (s.fire.deadline && fireOk && !(inspection && !inspection.passed)) {
        s.fire.deadline = 0;
        log(s, 'safety', 'log.rectified', {});
      } else if (s.fire.deadline && m >= s.fire.deadline) {
        expense(s, 'fines', I.lateFine);
        s.fire.deadline = 0;
        s.fire.closed = true;
        s.idx.rep = clamp(s.idx.rep + I.lateRep, 0, 100);
        s.stats.inspectionsFailed++;
        log(s, 'safety', 'log.closed', { fine: { $money: I.lateFine } });
      }
      if (s.fire.closed && fireOk) {
        s.fire.closed = false;
        log(s, 'safety', 'log.reopened', {});
      }

      // 12) 重大事故
      const A = B.safety.accident;
      const hazard = accidentHazard(s, tm.index, m);
      let accident = null;
      if (rng.next() < hazard) {
        const negligent = s.equipment.fire.cond < A.negligenceFire || s.idx.security < A.negligenceSecurity;
        expense(s, 'accident', A.cost * (1 - ins.cover));
        expense(s, 'fines', A.fine);
        s.idx.rep = clamp(s.idx.rep + A.rep, 0, 100);
        for (const x of allLeases(s)) x.l.sat = clamp(x.l.sat + A.sat, 0, 100);
        addMod(s, 'traffic', A.traffic[0], m + 1, 1, null, 'majorAccident');
        addMod(s, 'traffic', A.traffic[1], m + 2, 1, null, 'majorAccident');
        s.stats.accidents++;
        s.incidentLog.push(m);
        accident = { negligent };
        log(s, 'safety', negligent ? 'log.accidentFatal' : 'log.accident', {});
        if (!negligent) {
          s.pending.push({ uid: 'e' + s.seq++, id: 'majorAccident', month: m, ctx: {} });
          s.counts.majorAccident = (s.counts.majorAccident || 0) + 1;
        }
      }

      // 13) 营销疲劳与延续
      s.mkt.lastBoost = round(mk.fresh, 4);
      s.mkt.fatigue = round(
        clamp(B.marketing.fatigueDecay * s.mkt.fatigue + B.marketing.fatigueGain * mk.raw, 0, 0.8),
        4
      );

      // 14) 随机事件：抽下个月月初出现的事件（最后一个月不再抽）
      let events = [];
      const H = buildHelpers(s, m, tm.index, mk.raw, cov);
      if (m < MONTHS && !(accident && accident.negligent)) events = rollEvents(s, H);

      // 15) 资金：现金为负先自动动用贷款额度，仍为负则资金链断裂
      let emergency = 0;
      if (s.cash < 0) {
        const step = B.finance.loanStep;
        const fee = B.finance.emergencyFee;
        const avail = loanLimit(s) - s.loan;
        const need = Math.ceil(-s.cash / (1 - fee) / step) * step;
        const draw = Math.min(avail, need);
        if (draw > 0) {
          loanFlow(s, draw);
          expense(s, 'interest', draw * fee);
          emergency = draw;
          log(s, 'finance', 'log.emergencyLoan', { amount: { $money: draw } });
        }
      }

      // 16) 报表
      const Lg = s.ledger;
      const totalIncome = sum(INCOME_CATS, (c) => Lg.income[c]);
      const totalExpense = sum(EXPENSE_CATS, (c) => Lg.expense[c]);
      const occ = occupancyOf(s);
      const report = {
        month: m,
        year: yearOf(m),
        cal,
        traffic: T,
        index: round(tm.index, 4),
        factors: Object.fromEntries(Object.keys(tm.factors).map((x) => [x, round(tm.factors[x], 4)])),
        occupancy: round(occ.area, 4),
        occupancyUnits: round(occ.units, 4),
        leased: occ.leasedCount,
        satisfaction: satCount ? round(satSum / satCount, 2) : 50,
        security: s.idx.security,
        clean: s.idx.clean,
        service: s.idx.service,
        rep: s.idx.rep,
        income: Object.assign({}, Lg.income),
        expense: Object.assign({}, Lg.expense),
        totalIncome,
        totalExpense,
        net: totalIncome - totalExpense,
        loanFlow: Lg.loanFlow,
        depositFlow: Lg.depositFlow,
        cashStart: s.monthOpenCash,
        cashEnd: s.cash,
        loan: s.loan,
        deposits: depositsTotal(s),
        needs: Object.fromEntries(DEPTS.map((d) => [d, round(needs[d], 2)])),
        coverage: Object.fromEntries(DEPTS.map((d) => [d, round(cov[d], 3)])),
        equipment: Object.fromEntries(EQUIP.map((id) => [id, s.equipment[id].cond])),
        marketing: round(mk.boost, 4),
        hazard: round(hazard, 5),
        signed: s.monthStats.signed,
        renewals,
        exits,
        events,
        inspection,
        accident,
        emergency
      };
      s.history.push(report);
      report.score = scoreOf(s).total;
      s.lastTraffic = T;
      s.lastIndex = round(tm.index, 4);
      s.trend = round(s.trend + B.traffic.trendAlpha * (tm.index - s.trend), 4);

      // 17) 清理过期效果、续约提醒、推进月份
      s.mods = s.mods.filter((x) => x.until > m);
      s.incidentLog = s.incidentLog.filter((x) => x > m - 6);
      if (s.cash < 0) {
        finish(s, 'bankrupt');
      } else if (accident && accident.negligent) {
        finish(s, 'accident');
      } else if (m >= MONTHS) {
        finish(s, 'completed');
      } else {
        s.month = m + 1;
        s.insurance = s.insuranceNext;
        s.ledger = emptyLedger();
        s.monthStats = { signed: 0 };
        s.monthOpenCash = s.cash;
        refreshProspects(s, s.month);
        for (const us of s.units) {
          const l = us.lease;
          if (l && l.end - s.month === L.renewalNotice - 1 && inRenewalWindow(l, s.month)) {
            log(s, 'leasing', 'log.renewalDue', { tenant: nameRef(l.tenant.name), unit: us.id, end: l.end });
          }
        }
      }
      return { ok: true, report, ended: s.ended };
    }

    // ———————————————————— 给界面和策略用的派生信息 ————————————————————

    /** 当月预测（不含随机波动）：用上月客流 + 当前计划估算本月收支 */
    function forecast(s) {
      const m = s.month;
      const cal = calOf(m);
      const D = diff(s);
      const mk = marketingEffect(s, cal);
      const tm = trafficModel(s, { m, cal, mk });
      let inc = 0;
      for (const us of s.units) {
        const l = us.lease;
        if (!l) continue;
        const u = UNIT[us.id];
        const inFree = m < l.start + l.free;
        const open = m >= l.opensAt;
        const sales = open ? salesPerM2(s, l.tenant.format, l.tenant.quality, u, us, tm.index) * u.area : 0;
        const fixed = inFree
          ? 0
          : l.rent * u.area * Math.max(0, 1 + modSum(s, 'rent', m) + modSum(s, 'rent', m, us.id));
        inc += fixed + (inFree ? 0 : Math.max(0, l.pct * sales - fixed)) + B.finance.mgmtFeePerM2 * u.area;
      }
      inc += tm.traffic * B.traffic.parkingShare * B.traffic.parkingFee * (1 + modSum(s, 'parking', m));
      let rentInc = 0;
      for (const us of s.units) {
        const l = us.lease;
        if (!l || m < l.start + l.free) continue;
        rentInc += l.rent * UNIT[us.id].area;
      }
      let exp =
        D.ownerBase +
        B.finance.ownerShare * rentInc +
        B.finance.overhead * D.costMul +
        B.finance.insurance[s.insurance].premium;
      exp += sum(DEPTS, (d) => s.staff[d].n * salaryOf(s, d));
      exp += energyCost(s, cal, tm.traffic, m);
      exp += mk.spend;
      exp += (s.loan * D.loanRate) / 12;
      for (const id of EQUIP) {
        if (s.equipment[id].mode === 'routine' && !s.equipment[id].overhaul) exp += B.equipment.items[id].routineCost;
      }
      const bookedIncome = sum(INCOME_CATS, (c) => s.ledger.income[c]);
      const bookedExpense = sum(EXPENSE_CATS, (c) => s.ledger.expense[c]);
      return {
        traffic: tm.traffic,
        index: tm.index,
        factors: tm.factors,
        income: Math.round(inc),
        expense: Math.round(exp),
        net: Math.round(inc - exp),
        cashEnd: Math.round(s.cash + inc - exp),
        booked: { income: bookedIncome, expense: bookedExpense }
      };
    }

    /** 界面用的派生指标（不改状态） */
    function derive(s) {
      const m = s.month;
      const cal = calOf(m);
      const needs = staffNeeds(s, s.lastTraffic);
      const cov = coverageOf(s, needs);
      const equipment = {};
      for (const id of EQUIP) {
        const eq = s.equipment[id];
        equipment[id] = {
          cond: eq.cond,
          mode: eq.mode,
          overhaul: eq.overhaul,
          wear: wearOf(s, id, cal, cov.engineering),
          breakChance: breakChance(eq.cond),
          routineCost: B.equipment.items[id].routineCost,
          overhaulCost: overhaulCost(s, id)
        };
      }
      const leases = allLeases(s);
      const expiring = leases
        .filter((x) => inRenewalWindow(x.l, m))
        .map((x) => ({ unitId: x.us.id, end: x.l.end, chance: renewalChance(x.l, x.l.renewal || 0) }));
      const fc = forecast(s);
      return {
        month: m,
        cal,
        year: yearOf(m),
        monthsLeft: MONTHS - m + 1,
        needs,
        coverage: cov,
        targets: indexTargets(s, cov, s.lastIndex),
        equipment,
        marketing: marketingEffect(s, cal),
        forecast: fc,
        inspection: {
          chance: inspectionPassChance(s, m),
          score: inspectionScore(s, m),
          quarterEnd: B.safety.inspection.months.includes(cal),
          deadline: s.fire.deadline,
          closed: s.fire.closed,
          prep: s.fire.prep
        },
        hazard: accidentHazard(s, fc.index, m),
        occupancy: occupancyOf(s),
        vacant: s.units.filter((x) => !x.lease).map((x) => x.id),
        expiring,
        loan: { principal: s.loan, limit: loanLimit(s), rate: diff(s).loanRate, available: loanLimit(s) - s.loan },
        deposits: depositsTotal(s),
        netAssets: s.cash - s.loan - depositsTotal(s),
        score: scoreOf(s),
        attract: attractiveness(s)
      };
    }

    return {
      B,
      PHASE,
      FORMATS,
      DEPTS,
      EQUIP,
      CHANNELS,
      UNITS,
      UNIT,
      TOTAL_AREA,
      INCOME_CATS,
      EXPENSE_CATS,
      INSURANCE_TIERS,
      MAINT_MODES,
      NAME_NOUNS,
      NAME_PERSONS,
      // 状态
      newGame,
      endMonth,
      derive,
      forecast,
      // 动作
      quote,
      negotiate,
      setRenewal,
      terminate,
      renovate,
      canRenovate,
      renovationCost,
      staffPlanCost,
      applyStaffPlan,
      train,
      trainCost,
      setMaintenance,
      overhaul,
      overhaulCost,
      retrofit,
      setMarketing,
      setInsurance,
      borrow,
      repay,
      firePrep,
      respondEvent,
      eventOptions,
      eventProbability,
      optionAvailability,
      optionCost,
      // 公式（导出给单测与帮助页）
      calOf,
      yearOf,
      fits,
      weightOf,
      attractiveness,
      marketRent,
      salesPerM2,
      renewalChance,
      staffNeeds,
      coverageOf,
      indexTargets,
      satCurve,
      crowdOf,
      wearOf,
      breakChance,
      channelBoost,
      marketingEffect,
      trafficModel,
      mixScoreOf,
      energyCost,
      inspectionScore,
      inspectionPassChance,
      accidentHazard,
      scoreOf,
      gradeOf,
      verdictOf,
      occupancyOf,
      openLeases,
      allLeases,
      depositsTotal,
      leaseOptionsFor,
      inRenewalWindow,
      unitState
    };
  }

  return { create, PHASE, INCOME_CATS, EXPENSE_CATS };
});
