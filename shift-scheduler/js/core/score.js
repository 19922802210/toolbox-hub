/* 软约束得分与统计（纯逻辑，UMD）
 * 得分 = Σ 权重 × 原始罚分，越低越好。各项原始罚分的单位都接近「一次不满意」，
 * 这样权重的含义直观：权重 6 的项，偏离一次相当于权重 3 的项偏离两次。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShiftScore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PARTS = ['fairShifts', 'fairNights', 'fairWeekends', 'preferences', 'fragmented', 'restBlocks', 'overstaff'];

  /**
   * 按「可上班天数」比例分配公平份额（注水法）：找 λ 使 Σ clamp(λ·avail_p, lo_p, hi_p) = total。
   * 这样请假多的人、有上下限的人不会被硬拉到平均数。
   * @param {number[]} avail 每人可用天数
   * @param {number[]} lo 下限
   * @param {number[]} hi 上限（可为 Infinity）
   * @param {number} total 需要分配的总量
   * @returns {number[]} 每人的目标值（实数）
   */
  function fairShares(avail, lo, hi, total) {
    const n = avail.length;
    if (!n) return [];
    const val = (lambda) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += Math.min(hi[i], Math.max(lo[i], lambda * avail[i]));
      return s;
    };
    let a = 0;
    let b = 1;
    const maxAvail = Math.max(1, ...avail);
    while (val(b) < total && b < 1e6) b *= 2;
    if (val(0) >= total) return lo.map((x, i) => Math.min(hi[i], x));
    b = Math.max(b, total / maxAvail);
    for (let it = 0; it < 60; it++) {
      const mid = (a + b) / 2;
      if (val(mid) < total) a = mid;
      else b = mid;
    }
    return avail.map((x, i) => Math.min(hi[i], Math.max(lo[i], b * x)));
  }

  /**
   * 计算公平份额目标（班次、夜班、周末班）。
   * 目标会照顾个人偏好：不想上夜班（或只想上某个白班）的人，夜班目标按系数 fAvoid 缩小；想上夜班的人按 fWant 放大；
   * 「不想上班的日期」按 (1 - fAvoid) 天扣减可用天数。系数随偏好权重变化，偏好权重为 0 时完全不调整。
   * 为什么：公平项是平方罚分，如果目标不考虑偏好，「少给他排一个夜班」的公平代价永远大于偏好收益，偏好就形同虚设。
   * @param {object} inst 编译后的实例
   * @param {object} [weights] 权重（只用 preferences）
   * @returns {{shifts: number[], nights: number[], weekends: number[], nightEligible: Uint8Array}}
   */
  function computeTargets(inst, weights) {
    const { P, D, S } = inst;
    const wPref = weights && weights.preferences ? weights.preferences : 0;
    const fAvoid = 1 / (1 + wPref / 2);
    const fWant = 1 + wPref / 10;
    let total = 0;
    let totalNight = 0;
    let totalWeekend = 0;
    for (let d = 0; d < D; d++) {
      for (let s = 0; s < S; s++) {
        const need = inst.baseDemand[d * S + s];
        total += need;
        if (inst.nightMask & (1 << s)) totalNight += need;
        if (inst.weekendLike[d]) totalWeekend += need;
      }
    }
    const avail = [];
    const availNight = [];
    const availWeekend = [];
    const lo = [];
    const hi = [];
    const hiNight = [];
    const hiWeekend = [];
    const zero = [];
    const nightEligible = new Uint8Array(P);
    const K = Math.min(inst.K, S);
    for (let p = 0; p < P; p++) {
      const per = inst.persons[p];
      let a = 0;
      let aw = 0;
      let avoidDays = 0;
      for (let d = 0; d < D; d++) {
        const lockedOff = inst.locked[p * D + d] && inst.lockMask[p * D + d] === 0;
        if (per.leave[d] || lockedOff) continue;
        a++;
        if (inst.weekendLike[d]) aw++;
        if (per.avoidDay[d]) avoidDays++;
      }
      const canNight = !per.dayOnly && per.maxNights > 0 && inst.nightMask !== 0;
      nightEligible[p] = canNight ? 1 : 0;
      let nightFactor = 1;
      if (per.avoidShiftMask & inst.nightMask) nightFactor = fAvoid;
      else if (per.wantShiftMask) nightFactor = per.wantShiftMask & inst.nightMask ? fWant : fAvoid;
      avail.push(Math.max(0, a - avoidDays * (1 - fAvoid)));
      availNight.push(canNight ? a * nightFactor : 0);
      availWeekend.push(aw);
      lo.push(Math.min(per.minShifts, a * K));
      hi.push(Math.min(per.maxShifts, a * K));
      hiNight.push(canNight ? Math.min(per.maxNights, a) : 0);
      hiWeekend.push(aw * K);
      zero.push(0);
    }
    return {
      shifts: fairShares(avail, lo, hi, total),
      nights: fairShares(availNight, zero, hiNight, totalNight),
      weekends: fairShares(availWeekend, zero, hiWeekend, totalWeekend),
      nightEligible
    };
  }

  function popcount(m) {
    let c = 0;
    while (m) {
      m &= m - 1;
      c++;
    }
    return c;
  }

  /**
   * 一个人一行排班的局部罚分：偏好违背数、孤立工作日数、孤立休息日数。
   * @param {object} inst
   * @param {number} p 人员下标
   * @param {Uint16Array} masks 全部排班（只读第 p 行）
   * @param {number} [base] 第 p 行在 masks 里的起始下标，默认 p*D
   */
  function rowParts(inst, p, masks, base) {
    const D = inst.D;
    const per = inst.persons[p];
    const b = base === undefined ? p * D : base;
    let pref = 0;
    let prefItems = 0;
    let frag = 0;
    let rest = 0;
    const shiftPrefs = per.wantShiftMask || per.avoidShiftMask;
    for (let d = 0; d < D; d++) {
      const m = masks[b + d];
      if (per.wantDay[d]) {
        prefItems++;
        if (!m) pref++;
      }
      if (per.avoidDay[d]) {
        prefItems++;
        if (m) pref++;
      }
      if (m && shiftPrefs) {
        let mm = m;
        while (mm) {
          const bit = mm & -mm;
          mm ^= bit;
          prefItems++;
          if (per.avoidShiftMask & bit) pref++;
          else if (per.wantShiftMask && !(per.wantShiftMask & bit)) pref++;
        }
      }
      if (d > 0 && d < D - 1) {
        const prev = masks[b + d - 1] !== 0;
        const next = masks[b + d + 1] !== 0;
        if (m && !prev && !next) frag++;
        else if (!m && prev && next) rest++;
      }
    }
    return { pref, prefItems, frag, rest };
  }

  /**
   * 完整计算一份排班的软约束得分。
   * @param {object} inst 编译后的实例
   * @param {Uint16Array} masks 排班位掩码（P×D）
   * @param {object} weights 权重
   * @param {object} [targets] computeTargets 的结果，可复用
   * @returns {{total: number, parts: object, targets: object}}
   */
  function evaluate(inst, masks, weights, targets) {
    const tg = targets || computeTargets(inst, weights);
    const { P, D, S } = inst;
    let fairShifts = 0;
    let fairNights = 0;
    let fairWeekends = 0;
    let pref = 0;
    let prefItems = 0;
    let frag = 0;
    let rest = 0;
    const counts = [];
    const nights = [];
    const weekends = [];
    for (let p = 0; p < P; p++) {
      let c = 0;
      let n = 0;
      let w = 0;
      for (let d = 0; d < D; d++) {
        const m = masks[p * D + d];
        if (!m) continue;
        const k = popcount(m);
        c += k;
        n += popcount(m & inst.nightMask);
        if (inst.weekendLike[d]) w += k;
      }
      counts.push(c);
      nights.push(n);
      weekends.push(w);
      fairShifts += (c - tg.shifts[p]) ** 2;
      if (tg.nightEligible[p]) fairNights += (n - tg.nights[p]) ** 2;
      fairWeekends += (w - tg.weekends[p]) ** 2;
      const rp = rowParts(inst, p, masks);
      pref += rp.pref;
      prefItems += rp.prefItems;
      frag += rp.frag;
      rest += rp.rest;
    }
    let overstaff = 0;
    for (let d = 0; d < D; d++) {
      for (let s = 0; s < S; s++) {
        let c = 0;
        for (let p = 0; p < P; p++) if (masks[p * D + d] & (1 << s)) c++;
        const extra = c - inst.baseDemand[d * S + s];
        if (extra > 0) overstaff += extra;
      }
    }
    const raw = {
      fairShifts,
      fairNights,
      fairWeekends,
      preferences: pref,
      fragmented: frag,
      restBlocks: rest,
      overstaff
    };
    const parts = {};
    let total = 0;
    for (const k of PARTS) {
      const w = weights[k] === undefined ? 0 : weights[k];
      parts[k] = { raw: round3(raw[k]), weight: w, weighted: round3(w * raw[k]) };
      total += w * raw[k];
    }
    parts.preferences.items = prefItems;
    parts.fairShifts.range = range(counts);
    parts.fairNights.range = range(nights.filter((_, p) => tg.nightEligible[p]));
    parts.fairWeekends.range = range(weekends);
    return { total: round3(total), parts, targets: tg };
  }

  function range(arr) {
    if (!arr.length) return { min: 0, max: 0 };
    return { min: Math.min(...arr), max: Math.max(...arr) };
  }

  function round3(x) {
    return Math.round(x * 1000) / 1000;
  }

  /**
   * 每人统计与每日覆盖统计（界面表格、导出共用）。
   * @param {object} project
   * @param {object} inst compile(project) 的结果
   * @param {Uint16Array} masks
   */
  function statistics(project, inst, masks) {
    const { P, D, S } = inst;
    const people = [];
    for (let p = 0; p < P; p++) {
      const byShift = new Array(S).fill(0);
      let nights = 0;
      let weekends = 0;
      let minutes = 0;
      let workDays = 0;
      for (let d = 0; d < D; d++) {
        const m = masks[p * D + d];
        if (!m) continue;
        workDays++;
        for (let s = 0; s < S; s++) {
          if (!(m & (1 << s))) continue;
          byShift[s]++;
          minutes += inst.shifts[s].durMin;
          if (inst.nightMask & (1 << s)) nights++;
          if (inst.weekendLike[d]) weekends++;
        }
      }
      const rp = rowParts(inst, p, masks);
      people.push({
        id: inst.persons[p].id,
        name: inst.persons[p].name,
        byShift,
        total: byShift.reduce((a, b) => a + b, 0),
        nights,
        weekends,
        hours: Math.round((minutes / 60) * 10) / 10,
        workDays,
        offDays: D - workDays,
        prefTotal: rp.prefItems,
        prefOk: rp.prefItems - rp.pref
      });
    }
    const coverage = [];
    for (let d = 0; d < D; d++) {
      const row = [];
      for (let s = 0; s < S; s++) {
        let c = 0;
        for (let p = 0; p < P; p++) if (masks[p * D + d] & (1 << s)) c++;
        row.push({ count: c, need: inst.baseDemand[d * S + s] });
      }
      coverage.push(row);
    }
    // 按统计类别汇总（班次的「统计类别」字段，空的归为班次名）
    const categories = [];
    project.shifts.forEach((sh, s) => {
      const name = sh.category || sh.name;
      let c = categories.find((x) => x.name === name);
      if (!c) {
        c = { name, shiftIdx: [] };
        categories.push(c);
      }
      c.shiftIdx.push(s);
    });
    return { people, coverage, categories };
  }

  return { PARTS, fairShares, computeTargets, rowParts, evaluate, statistics, popcount };
});
