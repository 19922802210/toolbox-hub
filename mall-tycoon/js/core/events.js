/**
 * 随机事件的「逻辑部分」：触发条件 when、月概率 prob、上下文挑选 pick、触发即生效的后果 onTrigger。
 * 事件的数值（基础概率、各选项的代价和效果）全部在 balance.events 里，这里只读不写死数字。
 *
 * H 是引擎在月末结算时提供的只读助手（当月客流指数、开业商户、设备状态等），见 engine.js buildHelpers()。
 * doc(P) 返回给文档 / 帮助页的格式化参数，用来填充语言包里 event.<id>.trigger 的占位符。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MallEvents = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const pct = (x) => Math.round(x * 10000) / 100 + '%';

  /** 随机挑一个开业商户作为受影响方（可选） */
  function anyOpenTenant(H, rng, filter) {
    const list = H.open.filter((x) => (filter ? filter(x) : true));
    if (!list.length) return null;
    const x = rng.pick(list);
    return H.ctxOf(x);
  }

  const LIST = [
    {
      id: 'rainLeak',
      when: (s, H) => H.isRainy,
      prob: (s, H, ctx, P) => P.base * (1 + P.k * (1 - H.cond('plumbing') / 100)),
      pick: (s, H, rng) => anyOpenTenant(H, rng) || {},
      doc: (P) => ({ base: pct(P.base), k: P.k })
    },
    {
      id: 'elevatorFault',
      prob: (s, H, ctx, P) => H.breakChance(H.cond('elevator')) * P.breakMul,
      pick: () => ({ equip: 'elevator' }),
      doc: (P, B) => ({ breakK: B.equipment.breakK, mul: P.breakMul })
    },
    {
      id: 'hvacFault',
      prob: (s, H, ctx, P) =>
        H.breakChance(H.cond('hvac')) * P.breakMul * (H.isHot || H.isCold ? P.seasonMul : P.offSeasonMul),
      pick: () => ({ equip: 'hvac' }),
      doc: (P, B) => ({ breakK: B.equipment.breakK, season: P.seasonMul, off: P.offSeasonMul })
    },
    {
      id: 'powerOutage',
      prob: (s, H, ctx, P) => H.breakChance(H.cond('power')) * P.breakMul * (H.isRainy ? P.rainyMul : 1),
      pick: () => ({ equip: 'power' }),
      doc: (P, B) => ({ breakK: B.equipment.breakK, mul: P.breakMul, rainy: P.rainyMul })
    },
    {
      id: 'pipeBurst',
      prob: (s, H, ctx, P) => H.breakChance(H.cond('plumbing')) * P.breakMul * (H.isCold ? P.coldMul : 1),
      pick: (s, H, rng) => Object.assign({ equip: 'plumbing' }, anyOpenTenant(H, rng) || {}),
      doc: (P, B) => ({ breakK: B.equipment.breakK, mul: P.breakMul, cold: P.coldMul })
    },
    {
      id: 'influencer',
      when: (s, H, P) => s.idx.rep >= P.minRep,
      prob: (s, H, ctx, P) => P.base + P.perPopup * H.countOpen('popup') + (P.perBoost * H.boost) / 0.1,
      doc: (P) => ({ base: pct(P.base), perPopup: pct(P.perPopup), perBoost: pct(P.perBoost), minRep: P.minRep })
    },
    {
      id: 'holidayPeak',
      when: (s, H) => H.isHoliday,
      prob: (s, H, ctx, P) => P.base,
      doc: (P, B) => ({ base: pct(P.base), months: B.calendar.holidays.join(' / ') })
    },
    {
      id: 'tenantArrears',
      // 挑压力最大的商户（租售比超出健康值最多）
      pick: (s, H, rng, P) => {
        let best = null;
        for (const x of H.open) {
          if (x.l.last.stress >= P.stressMin && (!best || x.l.last.stress > best.l.last.stress)) best = x;
        }
        return best ? H.ctxOf(best) : null;
      },
      prob: (s, H, ctx, P) => {
        const l = H.leaseOf(ctx);
        if (!l) return 0;
        return P.k * Math.min(1, l.last.stress / 0.5) * (1.2 - l.tenant.resilience / 100);
      },
      doc: (P) => ({ stressMin: pct(P.stressMin), k: pct(P.k) })
    },
    {
      id: 'tenantRunaway',
      // 满意度很低、压力大、抗风险能力弱的非主力店商户
      pick: (s, H, rng, P) => {
        let best = null;
        for (const x of H.open) {
          const l = x.l;
          if (l.tenant.format === 'anchor') continue;
          if (l.sat < P.satBelow && l.last.stress >= P.stressMin) {
            if (!best || l.tenant.resilience < best.l.tenant.resilience) best = x;
          }
        }
        return best ? H.ctxOf(best) : null;
      },
      prob: (s, H, ctx, P) => {
        const l = H.leaseOf(ctx);
        if (!l) return 0;
        return P.k * (1 - l.tenant.resilience / 100) * (1 + l.last.stress);
      },
      // 触发时商户已经人去楼空：本月租金成坏账，押金没收抵扣
      onTrigger: (s, H, ctx) => H.vacate(ctx, 'forfeit'),
      doc: (P) => ({ satBelow: P.satBelow, stressMin: pct(P.stressMin), k: pct(P.k) })
    },
    {
      id: 'parkingDispute',
      prob: (s, H, ctx, P) => P.base * H.index * (1.5 - s.idx.security / 100),
      doc: (P) => ({ base: pct(P.base) })
    },
    {
      id: 'mediaExposure',
      prob: (s, H, ctx, P) =>
        P.base +
        (s.idx.clean < P.lowClean ? P.lowCleanAdd : 0) +
        (s.idx.security < P.lowSecurity ? P.lowSecurityAdd : 0) +
        P.perIncident * H.recentIncidents,
      doc: (P) => ({
        base: pct(P.base),
        lowClean: P.lowClean,
        lowCleanAdd: pct(P.lowCleanAdd),
        lowSecurity: P.lowSecurity,
        lowSecurityAdd: pct(P.lowSecurityAdd),
        perIncident: pct(P.perIncident)
      })
    },
    {
      id: 'competitor',
      when: (s, H, P) => H.m >= P.minMonth,
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base), minMonth: P.minMonth, max: P.max })
    },
    {
      id: 'subsidy',
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base) })
    },
    {
      id: 'theft',
      prob: (s, H, ctx, P) => (P.base + P.k * Math.pow(1 - s.idx.security / 100, 2)) * (1 + P.crowdK * H.crowd),
      pick: (s, H, rng) => anyOpenTenant(H, rng) || {},
      doc: (P) => ({ base: pct(P.base), k: pct(P.k), crowdK: P.crowdK })
    },
    {
      id: 'customerDispute',
      prob: (s, H, ctx, P) => (P.base + P.k * Math.pow(1 - s.idx.service / 100, 2)) * (1 + P.crowdK * H.crowd),
      pick: (s, H, rng) => anyOpenTenant(H, rng) || {},
      doc: (P) => ({ base: pct(P.base), k: pct(P.k), crowdK: P.crowdK })
    },
    {
      id: 'fireHazard',
      prob: (s, H, ctx, P) =>
        P.base + P.k * Math.pow(1 - H.cond('fire') / 100, 2) + P.perDining * H.countOpen('dining'),
      doc: (P) => ({ base: pct(P.base), k: pct(P.k), perDining: pct(P.perDining) })
    },
    {
      id: 'foodSafety',
      when: (s, H) => H.countOpen('dining') > 0,
      pick: (s, H, rng) => anyOpenTenant(H, rng, (x) => x.l.tenant.format === 'dining'),
      prob: (s, H, ctx, P) => (P.base + P.k * (1 - s.idx.clean / 100)) * Math.min(1, H.countOpen('dining') / 3),
      doc: (P) => ({ base: pct(P.base), k: pct(P.k) })
    },
    {
      id: 'anchorRentCut',
      pick: (s, H, rng, P) => {
        let best = null;
        for (const x of H.open) {
          if (x.l.tenant.format === 'anchor' && x.l.sat < P.satBelow && (!best || x.l.sat < best.l.sat)) best = x;
        }
        return best ? H.ctxOf(best) : null;
      },
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base), satBelow: P.satBelow })
    },
    {
      id: 'popupProposal',
      pick: (s, H, rng) => {
        const list = H.vacant('kiosk');
        return list.length ? { unitId: rng.pick(list).id } : null;
      },
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base) })
    },
    {
      id: 'jointPromo',
      when: (s, H, P) => H.open.length >= P.minTenants,
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base), minTenants: P.minTenants })
    },
    {
      id: 'energyPrice',
      when: (s, H, P) => H.m >= P.minMonth,
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base), minMonth: P.minMonth })
    },
    {
      id: 'staffTurnover',
      pick: (s, H, rng, P) => {
        let best = null;
        for (const d of Object.keys(H.coverage)) {
          const c = H.coverage[d];
          if (c < P.coverageBelow && s.staff[d].n > 2 && (!best || c < H.coverage[best])) best = d;
        }
        return best ? { dept: best } : null;
      },
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base), coverageBelow: pct(P.coverageBelow) })
    },
    {
      id: 'extremeWeather',
      when: (s, H, P) => P.months.includes(H.cal),
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base), months: P.months.join(' / ') })
    },
    {
      id: 'communityEvent',
      prob: (s, H, ctx, P) => P.base,
      doc: (P) => ({ base: pct(P.base) })
    },
    {
      id: 'illegalVendors',
      prob: (s, H, ctx, P) => P.base + P.k * Math.pow(1 - s.idx.security / 100, 2),
      doc: (P) => ({ base: pct(P.base), k: pct(P.k) })
    },
    {
      id: 'campaignCrowd',
      // 主题活动投放够大、或者上月已经拥挤时才可能发生
      when: (s, H, P) => (s.marketing.themed || 0) >= P.minSpend || H.crowd > 0,
      prob: (s, H, ctx, P) => (P.base * (s.marketing.themed || 0)) / P.perSpend + P.crowdK * H.crowd,
      doc: (P) => ({ base: pct(P.base), perSpend: P.perSpend, crowdK: pct(P.crowdK / 10), minSpend: P.minSpend })
    },
    {
      // 重大事故：不参与普通抽签，由引擎按事故风险单独判定
      id: 'majorAccident',
      special: true,
      prob: () => 0,
      doc: (P, B) => ({
        base: pct(B.safety.accident.base),
        fireK: B.safety.accident.fireK,
        securityK: B.safety.accident.securityK,
        negligenceFire: B.safety.accident.negligenceFire,
        negligenceSecurity: B.safety.accident.negligenceSecurity
      })
    }
  ];

  const BY_ID = {};
  for (const e of LIST) BY_ID[e.id] = e;

  return { LIST, BY_ID, pct };
});
