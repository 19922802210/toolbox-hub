/**
 * 巡检计划 → 任务（班次）生成，以及任务状态判定。
 *
 * 概念：
 * - 路线（route）带若干「计划版本」plans：{ effectiveAt, enabled, type, weekdays, times, graceMinutes }。
 *   每次修改计划都追加一个从「修改时刻」起生效的新版本，历史班次保持不变，统计口径不会被改写。
 * - 班次（slot）：某条路线在某天某个计划时刻的一次巡检任务。
 *   windowStart = 计划时刻 − 偏差；windowEnd = 计划时刻 + 偏差 + 1 分钟（开区间，即按分钟计）；
 *   cutoff = 截止时刻：max(windowEnd, min(下一班次的 windowStart, 当天 24:00))。
 * - 状态：pending 待巡 / active 进行中 / done 已完成 / late 超时 / missed 漏巡。
 *
 * 全部按设备本地时间计算。详细口径见 docs/design.md。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else root.PatrolSchedule = factory(root.PatrolUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const MINUTE = 60 * 1000;
  const MAX_GRACE = 240;
  const MAX_TIMES = 12;
  const STATUSES = ['pending', 'active', 'done', 'late', 'missed'];

  /**
   * 规范化计划：时间去重排序、星期去重排序、偏差取整。
   * @param {object} plan
   * @returns {object} 新对象
   */
  function normalizePlan(plan) {
    const p = plan || {};
    const times = Array.from(new Set((p.times || []).map((t) => String(t).trim()))).sort();
    const weekdays = Array.from(new Set((p.weekdays || []).map(Number)))
      .filter((d) => d >= 1 && d <= 7)
      .sort((a, b) => a - b);
    return {
      effectiveAt: Number(p.effectiveAt) || 0,
      enabled: p.enabled !== false,
      type: p.type === 'weekly' ? 'weekly' : 'daily',
      weekdays: p.type === 'weekly' ? weekdays : [],
      times,
      graceMinutes: Math.round(Number(p.graceMinutes) || 0)
    };
  }

  /**
   * 校验计划。
   * @returns {{code:string, params?:object}[]} 空数组表示通过
   */
  function validatePlan(plan) {
    const errors = [];
    const p = plan || {};
    if (p.type !== 'daily' && p.type !== 'weekly') errors.push({ code: 'plan_type' });
    const times = p.times || [];
    if (!times.length) errors.push({ code: 'plan_no_time' });
    if (times.length > MAX_TIMES) errors.push({ code: 'plan_too_many_times', params: { max: MAX_TIMES } });
    for (const t of times) {
      if (U.parseTime(t) == null) errors.push({ code: 'plan_bad_time', params: { time: String(t) } });
    }
    if (new Set(times).size !== times.length) errors.push({ code: 'plan_dup_time' });
    if (p.type === 'weekly') {
      const days = p.weekdays || [];
      if (!days.length) errors.push({ code: 'plan_no_weekday' });
      if (days.some((d) => !(Number.isInteger(Number(d)) && d >= 1 && d <= 7)))
        errors.push({ code: 'plan_bad_weekday' });
    }
    const g = Number(p.graceMinutes);
    if (!Number.isInteger(g) || g < 0 || g > MAX_GRACE)
      errors.push({ code: 'plan_bad_grace', params: { max: MAX_GRACE } });
    return errors;
  }

  function samePlan(a, b) {
    const x = normalizePlan(a);
    const y = normalizePlan(b);
    return (
      x.enabled === y.enabled &&
      x.type === y.type &&
      x.graceMinutes === y.graceMinutes &&
      x.times.join(',') === y.times.join(',') &&
      x.weekdays.join(',') === y.weekdays.join(',')
    );
  }

  /** 计划版本按生效时间排序 */
  function sortedPlans(route) {
    return (route && route.plans ? route.plans.slice() : []).sort((a, b) => a.effectiveAt - b.effectiveAt);
  }

  /**
   * 某个时刻生效的计划版本。
   * @returns {object|null}
   */
  function planAt(route, ts) {
    let found = null;
    for (const p of sortedPlans(route)) {
      if (p.effectiveAt <= ts) found = p;
      else break;
    }
    return found;
  }

  /**
   * 修改计划：追加一个从 now 起生效的版本；与当前生效版本相同则不变。
   * now 之后才生效的旧版本（例如时钟被调回过）会被丢弃。
   * @returns {object[]} 新的 plans 数组
   */
  function applyPlanChange(route, plan, now) {
    const plans = sortedPlans(route);
    const current = planAt(route, now);
    const next = normalizePlan(Object.assign({}, plan, { effectiveAt: now }));
    if (current && samePlan(current, next)) return plans;
    const kept = plans.filter((p) => p.effectiveAt < now);
    kept.push(next);
    return kept;
  }

  function appliesOn(plan, key) {
    if (!plan.enabled) return false;
    if (plan.type === 'daily') return true;
    return (plan.weekdays || []).includes(U.weekday(key));
  }

  function slotKey(routeId, date, time) {
    return routeId + '@' + date + 'T' + time;
  }

  /** 解析班次键；格式不对返回 null */
  function parseSlotKey(key) {
    const m = /^(.+)@(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(String(key || ''));
    return m ? { routeId: m[1], date: m[2], time: m[3] } : null;
  }

  /**
   * 某天的班次（不含 cutoff）。一个计划版本只产生「计划时刻落在它的生效区间内」的班次。
   * @param {object} route
   * @param {string} key 日期键
   */
  function rawSlotsForDate(route, key) {
    if (!route) return [];
    const plans = sortedPlans(route);
    const dayStart = U.startOfDay(key);
    const dayEnd = U.endOfDay(key);
    const out = [];
    for (let i = 0; i < plans.length; i++) {
      const p = plans[i];
      const vStart = p.effectiveAt;
      const vEnd = i + 1 < plans.length ? plans[i + 1].effectiveAt : Infinity;
      if (vEnd <= dayStart || vStart >= dayEnd) continue;
      if (!appliesOn(p, key)) continue;
      const grace = Math.max(0, Number(p.graceMinutes) || 0);
      for (const time of p.times) {
        if (U.parseTime(time) == null) continue;
        const plannedAt = U.atTime(key, time);
        if (plannedAt < vStart || plannedAt >= vEnd) continue;
        out.push({
          key: slotKey(route.id, key, time),
          routeId: route.id,
          date: key,
          time,
          plannedAt,
          graceMinutes: grace,
          windowStart: plannedAt - grace * MINUTE,
          windowEnd: plannedAt + (grace + 1) * MINUTE
        });
      }
    }
    return out.sort((a, b) => a.plannedAt - b.plannedAt || (a.key < b.key ? -1 : 1));
  }

  /**
   * [from, to] 之间某条路线的全部班次，含截止时刻 cutoff。
   * 为了算最后一天班次的 cutoff，会多生成后一天的班次用作参照。
   */
  function slotsBetween(route, from, to) {
    if (U.diffDays(from, to) < 0) return [];
    const all = [];
    for (const key of U.dateRange(from, U.addDays(to, 1))) all.push(...rawSlotsForDate(route, key));
    all.sort((a, b) => a.plannedAt - b.plannedAt);
    const out = [];
    for (let i = 0; i < all.length; i++) {
      const s = all[i];
      if (s.date > to) break;
      const next = all[i + 1];
      const dayEnd = U.endOfDay(s.date);
      const bound = Math.min(next ? next.windowStart : Infinity, dayEnd);
      out.push(Object.assign({}, s, { cutoff: Math.max(s.windowEnd, bound) }));
    }
    return out;
  }

  /**
   * 判定班次状态。
   * @param {object} slot 带 cutoff 的班次
   * @param {object|null} run 归属这个班次的巡检记录（已取消的不算）
   * @param {number} now
   * @returns {{status:string, final:boolean, startable:boolean, overdue?:boolean, stale?:boolean}}
   *   final：结果已确定（参与完成率统计）；startable：现在可以开始这个班次。
   */
  function slotStatus(slot, run, now) {
    if (run && run.status !== 'cancelled') {
      if (run.finishedAt != null) {
        const onTime = run.startedAt < slot.windowEnd && run.finishedAt < slot.cutoff;
        return { status: onTime ? 'done' : 'late', final: true, startable: false };
      }
      if (now < slot.cutoff) return { status: 'active', final: false, startable: false };
      // 过了截止时刻还没结束：记为超时，结束后仍是超时
      return { status: 'late', final: true, startable: false, stale: true };
    }
    if (now < slot.windowStart) return { status: 'pending', final: false, startable: false };
    if (now < slot.windowEnd) return { status: 'pending', final: false, startable: true };
    if (now < slot.cutoff) return { status: 'late', final: false, startable: true, overdue: true };
    return { status: 'missed', final: true, startable: false };
  }

  /** slotKey → 归属的巡检记录（同一班次有多条时取最早开始、未取消的一条） */
  function runsBySlot(runs) {
    const map = new Map();
    for (const r of runs || []) {
      if (!r.slotKey || r.status === 'cancelled') continue;
      const prev = map.get(r.slotKey);
      if (!prev || r.startedAt < prev.startedAt) map.set(r.slotKey, r);
    }
    return map;
  }

  /**
   * 评估日期范围内全部路线的班次。
   * @param {object[]} routes
   * @param {object[]} runs
   * @param {string} from
   * @param {string} to
   * @param {number} now
   * @returns {{slot:object, route:object, run:object|null, status:string, final:boolean, startable:boolean}[]}
   */
  function evaluate(routes, runs, from, to, now) {
    const bySlot = runsBySlot(runs);
    const out = [];
    for (const route of routes || []) {
      for (const slot of slotsBetween(route, from, to)) {
        const run = bySlot.get(slot.key) || null;
        out.push(Object.assign({ slot, route, run }, slotStatus(slot, run, now)));
      }
    }
    return out.sort((a, b) => a.slot.plannedAt - b.slot.plannedAt || (a.route.name < b.route.name ? -1 : 1));
  }

  /**
   * 「今日任务」：今天的全部班次，加上昨天还没截止的班次（跨日的夜班），
   * 以及明天但时间窗已经开始的班次（例如 00:15 的班次在今天 23:45 就能开始）。
   * @param {object[]} routes
   * @param {object[]} runs
   * @param {number} now
   */
  function todayTasks(routes, runs, now) {
    const today = U.dateKey(now);
    const list = evaluate(routes, runs, U.addDays(today, -1), U.addDays(today, 1), now);
    return list.filter((t) => {
      if (t.slot.date === today) return true;
      if (t.slot.date < today) return !t.final && now < t.slot.cutoff;
      return t.slot.windowStart <= now;
    });
  }

  /** 按状态计数 */
  function countByStatus(tasks) {
    const c = { pending: 0, active: 0, done: 0, late: 0, missed: 0 };
    for (const t of tasks) c[t.status]++;
    return c;
  }

  /**
   * 找出可以开始的班次（给定班次键时用于校验）。
   * @returns {object|null} evaluate 的单项
   */
  function findStartable(routes, runs, key, now) {
    const parsed = parseSlotKey(key);
    if (!parsed) return null;
    const route = (routes || []).find((r) => r.id === parsed.routeId);
    if (!route) return null;
    const item = evaluate([route], runs, parsed.date, parsed.date, now).find((t) => t.slot.key === key);
    return item && item.startable ? item : null;
  }

  return {
    MINUTE,
    MAX_GRACE,
    MAX_TIMES,
    STATUSES,
    normalizePlan,
    validatePlan,
    samePlan,
    sortedPlans,
    planAt,
    applyPlanChange,
    appliesOn,
    slotKey,
    parseSlotKey,
    rawSlotsForDate,
    slotsBetween,
    slotStatus,
    runsBySlot,
    evaluate,
    todayTasks,
    countByStatus,
    findStartable
  };
});
