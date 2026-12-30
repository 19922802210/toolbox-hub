/**
 * 统计口径（与 docs/design.md「统计口径」一节一一对应）：
 *
 * 巡检
 * - 计划任务：日期范围内按计划生成的全部班次。
 * - 已定任务：结果已确定的班次（已完成、超时、漏巡），未到时间或还在进行中的不算。
 * - 完成率 = 已定任务里已打卡的点位数 ÷ 已定任务应巡的点位数（漏巡记 0 个点位）。
 * - 准时率 = 已完成 ÷ 已定任务；超时、漏巡为对应状态的班次数。
 * 异常
 * - 以检查项为单位：打卡时间在范围内、结果为「异常」的检查项条数。
 * - 异常率 = 异常条数 ÷（正常 + 异常）条数，「不适用」不计入分母。
 * - 热力图：按打卡时刻的星期（周一 ~ 周日）× 小时（0 ~ 23）计数。
 * 工单
 * - 新增：创建时间在范围内；关闭：关闭时间在范围内。
 * - 平均处理时长：范围内关闭的工单（关闭时间 − 创建时间）的平均值。
 * - 超期率：范围内新增且设了期限的工单中，已超期（未关闭且过期限，或关闭晚于期限）的比例。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./util.js'), require('./schedule.js'), require('./workorder.js'));
  else root.PatrolStats = factory(root.PatrolUtil, root.PatrolSchedule, root.PatrolTickets);
})(typeof self !== 'undefined' ? self : this, function (U, S, T) {
  'use strict';

  /**
   * 时间桶：按天或按周（周一开始）。首尾的周可能不完整。
   * @returns {{key:string, from:string, to:string}[]}
   */
  function buckets(from, to, granularity) {
    if (U.diffDays(from, to) < 0) return [];
    if (granularity !== 'week') return U.dateRange(from, to).map((k) => ({ key: k, from: k, to: k }));
    const out = [];
    let ws = U.weekStart(from);
    while (ws <= to) {
      const we = U.addDays(ws, 6);
      out.push({ key: ws, from: ws < from ? from : ws, to: we > to ? to : we });
      ws = U.addDays(ws, 7);
    }
    return out;
  }

  /** 日期键 → 桶下标 */
  function bucketLookup(list) {
    const map = new Map();
    list.forEach((b, i) => {
      for (const k of U.dateRange(b.from, b.to)) map.set(k, i);
    });
    return map;
  }

  /** runId → 已打卡且属于该次路线的点位集合 */
  function checkedPointsByRun(runs, checkins) {
    const pointsOfRun = new Map();
    for (const r of runs || []) pointsOfRun.set(r.id, new Set(r.pointIds || []));
    const out = new Map();
    for (const c of checkins || []) {
      const allowed = pointsOfRun.get(c.runId);
      if (!allowed || !allowed.has(c.pointId)) continue;
      if (!out.has(c.runId)) out.set(c.runId, new Set());
      out.get(c.runId).add(c.pointId);
    }
    return out;
  }

  const ratio = (a, b) => (b > 0 ? a / b : null);

  function emptyPatrolRow(key) {
    return {
      key,
      planned: 0,
      decided: 0,
      open: 0,
      done: 0,
      late: 0,
      missed: 0,
      plannedPoints: 0,
      checkedPoints: 0,
      completionRate: null,
      onTimeRate: null
    };
  }

  /**
   * 巡检统计。
   * @param {{routes:object[], runs:object[], checkins:object[], from:string, to:string, now:number, granularity?:string}} p
   */
  function patrol(p) {
    const list = buckets(p.from, p.to, p.granularity);
    const lookup = bucketLookup(list);
    const rows = list.map((b) => emptyPatrolRow(b.key));
    const total = emptyPatrolRow('total');
    const checked = checkedPointsByRun(p.runs, p.checkins);
    const evals = S.evaluate(p.routes, p.runs, p.from, p.to, p.now);
    for (const e of evals) {
      const i = lookup.get(e.slot.date);
      if (i == null) continue;
      for (const row of [rows[i], total]) {
        row.planned++;
        if (!e.final) {
          row.open++;
          continue;
        }
        row.decided++;
        row[e.status]++;
        const pts = e.run && e.run.pointIds ? e.run.pointIds.length : (e.route.pointIds || []).length;
        row.plannedPoints += pts;
        row.checkedPoints += e.run && checked.has(e.run.id) ? checked.get(e.run.id).size : 0;
      }
    }
    for (const row of rows.concat([total])) {
      row.completionRate = ratio(row.checkedPoints, row.plannedPoints);
      row.onTimeRate = ratio(row.done, row.decided);
    }
    const start = U.startOfDay(p.from);
    const end = U.endOfDay(p.to);
    const adhoc = (p.runs || []).filter(
      (r) => !r.slotKey && r.status !== 'cancelled' && r.startedAt >= start && r.startedAt < end
    ).length;
    return { buckets: list, rows, total, adhoc, tasks: evals };
  }

  function bump(map, key, label, extra) {
    const cur = map.get(key);
    if (cur) {
      cur.count++;
      return;
    }
    map.set(key, Object.assign({ key, label, count: 1 }, extra || {}));
  }

  /** Map → 按次数降序的数组，超过 top 的合并成「其他」 */
  function ranked(map, top, otherLabel) {
    const arr = Array.from(map.values()).sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : 1));
    if (!top || arr.length <= top) return arr;
    const head = arr.slice(0, top - 1);
    const rest = arr.slice(top - 1).reduce((s, x) => s + x.count, 0);
    head.push({ key: '__other__', label: otherLabel || '…', count: rest, other: true });
    return head;
  }

  /**
   * 异常统计。
   * @param {{checkins:object[], from:string, to:string, granularity?:string, top?:number, otherLabel?:string}} p
   */
  function abnormal(p) {
    const start = U.startOfDay(p.from);
    const end = U.endOfDay(p.to);
    const list = buckets(p.from, p.to, p.granularity);
    const lookup = bucketLookup(list);
    const series = list.map((b) => ({ key: b.key, abnormal: 0, checked: 0 }));
    const byPoint = new Map();
    const byItem = new Map();
    const byArea = new Map();
    const heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
    let total = 0;
    let ok = 0;
    let na = 0;
    // 按时间倒序遍历，让名称取最近一次的快照
    const sorted = (p.checkins || [])
      .filter((c) => c.checkedAt >= start && c.checkedAt < end)
      .sort((a, b) => b.checkedAt - a.checkedAt);
    for (const c of sorted) {
      const i = lookup.get(U.dateKey(c.checkedAt));
      for (const r of c.results || []) {
        if (r.status === 'ok') ok++;
        else if (r.status === 'na') na++;
        if (r.status === 'ok' || r.status === 'abnormal') if (i != null) series[i].checked++;
        if (r.status !== 'abnormal') continue;
        total++;
        if (i != null) series[i].abnormal++;
        bump(byPoint, c.pointId, c.pointName, { code: c.pointCode || '', area: c.areaName || '' });
        bump(byItem, r.itemId || r.itemName, r.itemName);
        bump(byArea, c.areaId || '__none__', c.areaName || '');
        const d = new Date(c.checkedAt);
        const wd = d.getDay() === 0 ? 6 : d.getDay() - 1;
        heat[wd][d.getHours()]++;
      }
    }
    let max = 0;
    for (const row of heat) for (const v of row) if (v > max) max = v;
    return {
      total,
      ok,
      na,
      rate: ratio(total, total + ok),
      buckets: list,
      series,
      byPoint: ranked(byPoint, p.top || 10, p.otherLabel),
      byItem: ranked(byItem, p.top || 10, p.otherLabel),
      byArea: ranked(byArea, 0),
      heatmap: { values: heat, max }
    };
  }

  /**
   * 工单统计。
   * @param {{tickets:object[], from:string, to:string, now:number, granularity?:string}} p
   */
  function tickets(p) {
    const start = U.startOfDay(p.from);
    const end = U.endOfDay(p.to);
    const inRange = (ts) => ts != null && ts >= start && ts < end;
    const list = buckets(p.from, p.to, p.granularity);
    const lookup = bucketLookup(list);
    const series = list.map((b) => ({ key: b.key, created: 0, closed: 0 }));
    const byPriority = new Map(T.PRIORITIES.map((k) => [k, { key: k, count: 0 }]));
    const byStatus = new Map(T.STATUSES.map((k) => [k, { key: k, count: 0 }]));
    let created = 0;
    let closed = 0;
    let handleSum = 0;
    let withDue = 0;
    let overdue = 0;
    let backlog = 0;
    let overdueNow = 0;
    for (const t of p.tickets || []) {
      if (t.status !== 'closed') {
        backlog++;
        if (T.isOverdue(t, p.now)) overdueNow++;
      }
      if (inRange(t.createdAt)) {
        created++;
        const i = lookup.get(U.dateKey(t.createdAt));
        if (i != null) series[i].created++;
        byPriority.get(t.priority) && byPriority.get(t.priority).count++;
        byStatus.get(t.status) && byStatus.get(t.status).count++;
        if (t.dueAt != null) {
          withDue++;
          if (T.isOverdue(t, p.now)) overdue++;
        }
      }
      if (t.status === 'closed' && inRange(t.closedAt)) {
        closed++;
        handleSum += t.closedAt - t.createdAt;
        const i = lookup.get(U.dateKey(t.closedAt));
        if (i != null) series[i].closed++;
      }
    }
    return {
      created,
      closed,
      avgHandleMs: closed ? handleSum / closed : null,
      withDue,
      overdue,
      overdueRate: ratio(overdue, withDue),
      backlog,
      overdueNow,
      buckets: list,
      series,
      byPriority: Array.from(byPriority.values()),
      byStatus: Array.from(byStatus.values())
    };
  }

  /**
   * 汇总：一次算出统计页需要的全部数据。
   */
  function compute(p) {
    return {
      from: p.from,
      to: p.to,
      granularity: p.granularity === 'week' ? 'week' : 'day',
      patrol: patrol(p),
      abnormal: abnormal(p),
      tickets: tickets(p)
    };
  }

  /**
   * 预设日期范围。
   * @param {string} preset 7d / 30d / 90d / month / lastMonth
   * @param {number} now
   * @returns {{from:string, to:string}}
   */
  function presetRange(preset, now) {
    const today = U.dateKey(now);
    switch (preset) {
      case '7d':
        return { from: U.addDays(today, -6), to: today };
      case '90d':
        return { from: U.addDays(today, -89), to: today };
      case 'month':
        return { from: U.monthStart(today), to: today };
      case 'lastMonth': {
        const lastDay = U.addDays(U.monthStart(today), -1);
        return { from: U.monthStart(lastDay), to: lastDay };
      }
      case '30d':
      default:
        return { from: U.addDays(today, -29), to: today };
    }
  }

  /** 校验自定义范围；最多 366 天 */
  function validateRange(from, to) {
    if (!U.isDateKey(from) || !U.isDateKey(to)) return 'range_bad_date';
    const n = U.diffDays(from, to);
    if (n < 0) return 'range_reversed';
    if (n > 365) return 'range_too_long';
    return '';
  }

  return { buckets, bucketLookup, checkedPointsByRun, patrol, abnormal, tickets, compute, presetRange, validateRange };
});
