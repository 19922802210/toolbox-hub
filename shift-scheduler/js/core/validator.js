/* 硬约束校验器（纯逻辑，UMD）
 * 与求解器完全分开实现：直接按「人 → 天 → 班次」的绝对时间逐条检查，不用求解器的传播结构和冲突表。
 * 用途：界面手动改格子后实时标红、导出时列出违规、单测里独立验证求解器输出。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./time.js'), require('./model.js'));
  else root.ShiftValidator = factory(root.ShiftTime, root.ShiftModel);
})(typeof self !== 'undefined' ? self : this, function (T, M) {
  'use strict';

  /**
   * 校验一份排班。
   * @param {object} project 已规范化的项目
   * @param {Uint16Array|number[]} masks 排班位掩码，按 project.people × 周期天数排列（bit i = project.shifts[i]）
   * @returns {Array<{rule: string, pid?: string, date?: string, sid?: string, params: object, cells: Array<[number, number]>, groups: Array<[number, number]>}>}
   *   cells：涉及的格子 [人员下标, 天下标]；groups：涉及的覆盖格 [天下标, 班次下标]
   */
  function validate(project, masks) {
    const out = [];
    const r = project.rules;
    const dates = T.periodDates(project.period.start, project.period.days);
    const D = dates.length;
    const shifts = project.shifts.map((s) => M.shiftInfo(s));
    const S = shifts.length;

    project.people.forEach((person, pi) => {
      const lim = M.personLimits(project, person);
      const leave = new Set(r.leave.on ? person.leave : []);
      const items = [];
      let total = 0;
      let nights = 0;
      const worked = [];
      for (let d = 0; d < D; d++) {
        const m = masks[pi * D + d] || 0;
        const ids = [];
        for (let s = 0; s < S; s++) if (m & (1 << s)) ids.push(s);
        worked.push(ids.length > 0);
        if (!ids.length) continue;
        const date = dates[d];
        if (leave.has(date))
          out.push({ rule: 'leave', pid: person.id, date, params: {}, cells: [[pi, d]], groups: [] });
        if (r.dayOnly.on && person.dayOnly && ids.some((s) => shifts[s].isNight)) {
          out.push({ rule: 'dayOnly', pid: person.id, date, params: {}, cells: [[pi, d]], groups: [] });
        }
        if (r.maxPerDay.on && ids.length > r.maxPerDay.value) {
          out.push({
            rule: 'maxPerDay',
            pid: person.id,
            date,
            params: { count: ids.length, limit: r.maxPerDay.value },
            cells: [[pi, d]],
            groups: []
          });
        }
        for (const s of ids) {
          total++;
          if (shifts[s].isNight) nights++;
          items.push({ d, s, a: d * 1440 + shifts[s].startMin, b: d * 1440 + shifts[s].endMin });
        }
      }

      // 时间重叠与休息时长：按开始时间排序后，和「此前最晚结束的那一班」比较
      items.sort((x, y) => x.a - y.a || x.b - y.b);
      let last = null;
      for (const it of items) {
        if (last) {
          if (it.a < last.b) {
            out.push({
              rule: 'overlap',
              pid: person.id,
              date: dates[it.d],
              params: { prevDate: dates[last.d], prevSid: project.shifts[last.s].id, sid: project.shifts[it.s].id },
              cells: dedupeCells([
                [pi, last.d],
                [pi, it.d]
              ]),
              groups: []
            });
          } else if (r.minRest.on && it.a - last.b < r.minRest.hours * 60) {
            out.push({
              rule: 'minRest',
              pid: person.id,
              date: dates[it.d],
              params: {
                prevDate: dates[last.d],
                prevSid: project.shifts[last.s].id,
                sid: project.shifts[it.s].id,
                gapHours: Math.round(((it.a - last.b) / 60) * 10) / 10,
                limit: r.minRest.hours
              },
              cells: dedupeCells([
                [pi, last.d],
                [pi, it.d]
              ]),
              groups: []
            });
          }
        }
        if (!last || it.b > last.b) last = it;
      }

      // 连续上班天数
      if (lim.maxConsecutive !== null) {
        let runStart = -1;
        for (let d = 0; d <= D; d++) {
          if (d < D && worked[d]) {
            if (runStart < 0) runStart = d;
            continue;
          }
          if (runStart >= 0) {
            const len = d - runStart;
            if (len > lim.maxConsecutive) {
              const cells = [];
              for (let x = runStart; x < d; x++) cells.push([pi, x]);
              out.push({
                rule: 'maxConsecutive',
                pid: person.id,
                date: dates[runStart],
                params: { from: dates[runStart], to: dates[d - 1], count: len, limit: lim.maxConsecutive },
                cells,
                groups: []
              });
            }
            runStart = -1;
          }
        }
      }
      if (lim.maxNights !== null && nights > lim.maxNights) {
        out.push({
          rule: 'maxNights',
          pid: person.id,
          params: { count: nights, limit: lim.maxNights },
          cells: [],
          groups: []
        });
      }
      if (lim.maxShifts !== null && total > lim.maxShifts) {
        out.push({
          rule: 'maxShifts',
          pid: person.id,
          params: { count: total, limit: lim.maxShifts },
          cells: [],
          groups: []
        });
      }
      if (lim.minShifts > 0 && total < lim.minShifts) {
        out.push({
          rule: 'minShifts',
          pid: person.id,
          params: { count: total, limit: lim.minShifts },
          cells: [],
          groups: []
        });
      }
    });

    // 每日覆盖与技能
    const P = project.people.length;
    for (let d = 0; d < D; d++) {
      const date = dates[d];
      for (let s = 0; s < S; s++) {
        const sid = project.shifts[s].id;
        const need = M.demandFor(project, date, sid);
        const on = [];
        for (let p = 0; p < P; p++) if ((masks[p * D + d] || 0) & (1 << s)) on.push(p);
        if (on.length < need) {
          out.push({
            rule: 'understaffed',
            date,
            sid,
            params: { count: on.length, need },
            cells: [],
            groups: [[d, s]]
          });
        } else if (r.noOverstaff.on && on.length > need) {
          out.push({
            rule: 'overstaffed',
            date,
            sid,
            params: { count: on.length, need },
            cells: on.map((p) => [p, d]),
            groups: [[d, s]]
          });
        }
        for (const req of M.skillReqsFor(project, date, sid)) {
          const have = on.filter((p) => project.people[p].skills.includes(req.skillId)).length;
          if (have < req.min) {
            out.push({
              rule: 'skill',
              date,
              sid,
              params: { skillId: req.skillId, count: have, min: req.min },
              cells: [],
              groups: [[d, s]]
            });
          }
        }
      }
    }

    // 锁定格必须保持锁定的值
    const pIndex = new Map(project.people.map((p, i) => [p.id, i]));
    const sIndex = new Map(project.shifts.map((s, i) => [s.id, i]));
    const dIndex = new Map(dates.map((x, i) => [x, i]));
    for (const key of Object.keys(project.locks)) {
      const [pid, date] = key.split('|');
      const pi = pIndex.get(pid);
      const di = dIndex.get(date);
      if (pi === undefined || di === undefined) continue;
      let want = 0;
      const val = project.locks[key];
      if (val) for (const sid of val.split('+')) if (sIndex.has(sid)) want |= 1 << sIndex.get(sid);
      if ((masks[pi * D + di] || 0) !== want) {
        out.push({ rule: 'lock', pid, date, params: { value: val }, cells: [[pi, di]], groups: [] });
      }
    }
    return out;
  }

  function dedupeCells(cells) {
    const seen = new Set();
    return cells.filter((c) => {
      const k = c.join(',');
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  /** 违规涉及的格子集合（界面标红用），键为「人员下标,天下标」 */
  function cellSet(violations) {
    const set = new Set();
    for (const v of violations) for (const c of v.cells) set.add(c[0] + ',' + c[1]);
    return set;
  }

  /** 违规涉及的人员 ID（整行类违规：班次上下限、夜班上限） */
  function personSet(violations) {
    const set = new Set();
    for (const v of violations) if (v.pid && !v.cells.length) set.add(v.pid);
    return set;
  }

  /** 违规涉及的覆盖格集合，键为「天下标,班次下标」 */
  function groupSet(violations) {
    const set = new Set();
    for (const v of violations) for (const g of v.groups) set.add(g[0] + ',' + g[1]);
    return set;
  }

  return { validate, cellSet, personSet, groupSet };
});
