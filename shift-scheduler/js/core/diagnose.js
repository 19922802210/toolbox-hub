/* 无解诊断（纯逻辑，UMD）
 *
 * 1. 必要条件检查：几十毫秒内找出「明显排不出来」的原因，并直接给出人能看懂的说明和放宽建议。
 * 2. 检查都通过但求解器证明无解时：把约束分组，用 QuickXplain 求一个极小冲突集（去掉其中任意一条，这组冲突就解除），
 *    再逐条验证极小性；然后对冲突集里的每类约束求「最小放宽量」（二分查找），并在完整项目上验证放宽后能否排出来。
 * 3. 全程有时间上限；超时时如实返回已知部分（timedOut / minimal 字段）。
 *
 * 结果里只有结构化的代码和参数，文字由界面按语言生成（见 js/ui/describe.js）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(
      require('./time.js'),
      require('./model.js'),
      require('./solver.js'),
      require('./score.js')
    );
  else root.ShiftDiagnose = factory(root.ShiftTime, root.ShiftModel, root.ShiftSolver, root.ShiftScore);
})(typeof self !== 'undefined' ? self : this, function (T, M, Solver, Score) {
  'use strict';

  const KIND_ORDER = [
    'maxPerDay',
    'minRest',
    'noOverstaff',
    'consec',
    'nights',
    'maxShifts',
    'minShifts',
    'dayOnly',
    'lock',
    'skill',
    'leave',
    'demand'
  ];
  const MAX_CHECKS = 12;

  // ---------- 放宽补丁 ----------

  /**
   * 对项目应用一组放宽补丁，返回新的规范化项目（不修改原项目）。
   * 补丁格式：
   *   {op:'demand', date, sid, value}              某天某班次需求改为 value（写入单日覆盖）
   *   {op:'person', pid, field, value}             个人字段：maxNights / maxShifts / minShifts / maxConsecutive / dayOnly
   *   {op:'rule', rule, field, value}              规则参数或开关：minRest.hours、maxConsecutive.days、maxPerDay.value、noOverstaff.on …
   *   {op:'leaveRemove', pid, date}                取消某人某天的请假
   *   {op:'skillExcept', ruleId, date}             某天不再要求该技能规则
   *   {op:'unlock', pid, date}                     解除锁定格
   * @param {object} project
   * @param {object[]} patches
   */
  function applyPatches(project, patches) {
    const p = M.clone(project);
    for (const x of patches || []) {
      if (!x || typeof x !== 'object') continue;
      if (x.op === 'demand') {
        if (!p.demand.overrides[x.date]) p.demand.overrides[x.date] = {};
        p.demand.overrides[x.date][x.sid] = x.value;
      } else if (x.op === 'person') {
        const per = p.people.find((q) => q.id === x.pid);
        if (per && ['maxNights', 'maxShifts', 'minShifts', 'maxConsecutive', 'dayOnly'].includes(x.field))
          per[x.field] = x.value;
      } else if (x.op === 'rule') {
        if (p.rules[x.rule] && Object.prototype.hasOwnProperty.call(p.rules[x.rule], x.field))
          p.rules[x.rule][x.field] = x.value;
      } else if (x.op === 'leaveRemove') {
        const per = p.people.find((q) => q.id === x.pid);
        if (per) per.leave = per.leave.filter((d) => d !== x.date);
      } else if (x.op === 'skillExcept') {
        const r = p.demand.skillRules.find((q) => q.id === x.ruleId);
        if (r && !r.exceptDates.includes(x.date)) r.exceptDates.push(x.date);
      } else if (x.op === 'unlock') {
        delete p.locks[x.pid + '|' + x.date];
      }
    }
    return M.normalizeProject(p);
  }

  // ---------- 约束组信息 ----------

  /** 解析约束组 ID，返回 {kind, pid?, date?, sid?, ruleId?} */
  function parseGroupId(id) {
    const parts = String(id).split(':');
    switch (parts[0]) {
      case 'rule':
        return { kind: parts[1] };
      case 'consec':
      case 'nights':
      case 'minShifts':
      case 'maxShifts':
      case 'dayOnly':
        return { kind: parts[0], pid: parts[1] };
      case 'leave':
      case 'lock':
        return { kind: parts[0], pid: parts[1], date: parts[2] };
      case 'demand':
        return { kind: 'demand', date: parts[1], sid: parts[2] };
      case 'skill':
        return { kind: 'skill', date: parts[1], sid: parts[2], ruleId: parts[3] };
      default:
        return { kind: 'unknown' };
    }
  }

  function sortGroups(ids) {
    return ids
      .map((id, i) => ({ id, i, k: KIND_ORDER.indexOf(parseGroupId(id).kind) }))
      .sort((a, b) => a.k - b.k || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((x) => x.id);
  }

  // ---------- 必要条件检查 ----------

  /**
   * 某人不能上某天某班的原因（每条原因对应一个约束组 ID）。空数组 = 可以上。
   */
  function blockersFor(inst, project, p, d, s) {
    const per = inst.persons[p];
    const pid = per.id;
    const date = inst.dates[d];
    const out = [];
    if (per.leave[d]) out.push('leave:' + pid + ':' + date);
    if (inst.nightMask & (1 << s)) {
      if (per.dayOnly) out.push('dayOnly:' + pid);
      if (per.maxNights === 0) out.push('nights:' + pid);
    }
    if (per.maxShifts === 0) out.push('maxShifts:' + pid);
    const i = p * inst.D + d;
    if (inst.locked[i] && !(inst.lockMask[i] & (1 << s))) out.push('lock:' + pid + ':' + date);
    return out;
  }

  /** 去掉放宽代价高的原因优先级：先建议调整上限 / 白班限制 / 锁定，最后才建议取消请假 */
  function blockerCost(gid) {
    const k = parseGroupId(gid).kind;
    return { lock: 1, nights: 2, maxShifts: 2, dayOnly: 3, leave: 5 }[k] || 4;
  }

  function patchForBlocker(gid, project) {
    const g = parseGroupId(gid);
    if (g.kind === 'leave') return { op: 'leaveRemove', pid: g.pid, date: g.date };
    if (g.kind === 'dayOnly') return { op: 'person', pid: g.pid, field: 'dayOnly', value: false };
    if (g.kind === 'lock') return { op: 'unlock', pid: g.pid, date: g.date };
    if (g.kind === 'nights' || g.kind === 'maxShifts') {
      const per = project.people.find((q) => q.id === g.pid);
      const cur = M.personLimits(project, per)[g.kind === 'nights' ? 'maxNights' : 'maxShifts'] || 0;
      return { op: 'person', pid: g.pid, field: g.kind === 'nights' ? 'maxNights' : 'maxShifts', value: cur + 1 };
    }
    return null;
  }

  /** 给「缺 short 个人」类冲突生成「解除若干人的限制」组合建议 */
  function unblockSuggestion(project, unavailable, short) {
    const opts = unavailable
      .map((u) => ({ u, cost: u.blockers.reduce((a, b) => a + blockerCost(b), 0) }))
      .sort((a, b) => a.cost - b.cost || a.u.p - b.u.p)
      .slice(0, short);
    if (opts.length < short) return null;
    const patches = [];
    for (const o of opts)
      for (const b of o.u.blockers) {
        const pt = patchForBlocker(b, project);
        if (pt) patches.push(pt);
      }
    if (!patches.length) return null;
    return {
      type: 'unblock',
      params: { pids: opts.map((o) => o.u.pid), blockers: opts.flatMap((o) => o.u.blockers) },
      patches
    };
  }

  /**
   * 贪心算「在请假、锁定休息和连续天数限制下，[from, to) 这几天最多能上几天」。
   * 能上就上、连续满了就休一天；对「最多连续 c 天」这种限制，贪心得到的天数就是最大值。
   */
  function maxWorkDays(inst, p, from, to) {
    const per = inst.persons[p];
    const D = inst.D;
    const a = from === undefined ? 0 : from;
    const b = to === undefined ? D : to;
    let run = 0;
    let n = 0;
    for (let d = a; d < b; d++) {
      const i = p * D + d;
      const blocked = per.leave[d] || (inst.locked[i] && inst.lockMask[i] === 0);
      if (blocked || run >= per.maxConsec) {
        run = 0;
        continue;
      }
      run++;
      n++;
    }
    return n;
  }

  /**
   * 「某人最多能上几个班」（maxWorkDays × 每天班数、班次上限）用到的约束组：班次上限、连续天数、请假、锁定休息。
   * 总量类检查要把它们列进 groups，否则列出的约束单独并不冲突。每天班数（rule:maxPerDay）由调用方按需加。
   */
  function capacityGroups(inst, ps) {
    const D = inst.D;
    const out = [];
    for (const p of ps) {
      const per = inst.persons[p];
      if (Number.isFinite(per.maxShifts)) out.push('maxShifts:' + per.id);
      if (Number.isFinite(per.maxConsec) && per.maxConsec < D) out.push('consec:' + per.id);
      for (let d = 0; d < D; d++) {
        const i = p * D + d;
        if (per.leave[d]) out.push('leave:' + per.id + ':' + inst.dates[d]);
        if (inst.locked[i] && inst.lockMask[i] === 0) out.push('lock:' + per.id + ':' + inst.dates[d]);
      }
    }
    if (inst.K < inst.S) out.push('rule:maxPerDay');
    return out;
  }

  /** 某天某班次对某技能的全部规则都加例外：同一技能可能有多条规则（例如「所有班次」和「仅早班」），只免掉一条时要求仍在 */
  function skillExceptPatches(project, date, sid, skillId) {
    return M.skillReqsFor(project, date, sid)
      .filter((q) => q.skillId === skillId)
      .map((q) => ({ op: 'skillExcept', ruleId: q.rule.id, date }));
  }

  /**
   * 运行全部必要条件检查。
   * @param {object} project 已规范化的项目
   * @returns {Array<{type: string, params: object, groups: string[], suggestions: object[]}>}
   */
  function necessaryChecks(project) {
    const inst = M.compile(project);
    const { P, D, S } = inst;
    const out = [];
    const push = (c) => {
      if (out.length < MAX_CHECKS * 3) out.push(c);
    };
    const nameOf = (p) => inst.persons[p].name;
    const sid = (s) => project.shifts[s].id;
    const K1 = inst.K === 1;

    // 0. 个人：最少班次 > 最多班次
    for (let p = 0; p < P; p++) {
      const per = inst.persons[p];
      if (per.minShifts > 0 && Number.isFinite(per.maxShifts) && per.minShifts > per.maxShifts) {
        push({
          type: 'minOverMax',
          params: { pid: per.id, name: per.name, min: per.minShifts, max: per.maxShifts },
          groups: ['minShifts:' + per.id, 'maxShifts:' + per.id],
          suggestions: [
            {
              type: 'setMin',
              params: { pid: per.id, value: per.maxShifts },
              patches: [{ op: 'person', pid: per.id, field: 'minShifts', value: per.maxShifts }]
            }
          ]
        });
      }
    }

    // 1. 每个班次：当天可上班的人数够不够
    const availCache = new Array(D * S);
    for (let d = 0; d < D; d++) {
      for (let s = 0; s < S; s++) {
        const g = d * S + s;
        const avail = [];
        const unavailable = [];
        for (let p = 0; p < P; p++) {
          const b = blockersFor(inst, project, p, d, s);
          if (b.length) unavailable.push({ p, pid: inst.persons[p].id, name: nameOf(p), blockers: b });
          else avail.push(p);
        }
        availCache[g] = { avail, unavailable };
        const need = inst.lo[g];
        if (need > 0 && avail.length < need) {
          const short = need - avail.length;
          const sugg = [
            {
              type: 'lowerDemand',
              params: { date: inst.dates[d], sid: sid(s), from: need, to: avail.length },
              patches: [{ op: 'demand', date: inst.dates[d], sid: sid(s), value: avail.length }]
            }
          ];
          const ub = unblockSuggestion(project, unavailable, short);
          if (ub) sugg.push(ub);
          push({
            type: 'shiftShort',
            params: {
              date: inst.dates[d],
              sid: sid(s),
              need,
              have: avail.length,
              availNames: avail.map(nameOf),
              unavailable: unavailable.map((u) => ({ name: u.name, pid: u.pid, blockers: u.blockers }))
            },
            groups: ['demand:' + inst.dates[d] + ':' + sid(s)].concat(unavailable.flatMap((u) => u.blockers)),
            suggestions: sugg
          });
        }
        // 3a. 技能：持证且可上班的人够不够；要求人数是否超过该班需求（不超编时）
        for (const req of inst.skillReqs[g]) {
          const skilledAvail = avail.filter((p) => inst.persons[p].skillMask & req.bit);
          const skillId = project.skills.find((k, i) => 1 << i === req.bit).id;
          if (inst.noOverstaff && req.min > inst.baseDemand[g]) {
            push({
              type: 'skillOverDemand',
              params: { date: inst.dates[d], sid: sid(s), skillId, min: req.min, need: inst.baseDemand[g] },
              groups: [req.gid, 'rule:noOverstaff'],
              suggestions: [
                {
                  type: 'raiseDemand',
                  params: { date: inst.dates[d], sid: sid(s), from: inst.baseDemand[g], to: req.min },
                  patches: [{ op: 'demand', date: inst.dates[d], sid: sid(s), value: req.min }]
                },
                {
                  type: 'skillExcept',
                  params: { date: inst.dates[d], sid: sid(s), skillId },
                  patches: skillExceptPatches(project, inst.dates[d], sid(s), skillId)
                }
              ]
            });
          }
          if (skilledAvail.length < req.min) {
            const skilledBlocked = unavailable.filter((u) => inst.persons[u.p].skillMask & req.bit);
            const short = req.min - skilledAvail.length;
            const sugg = [
              {
                type: 'skillExcept',
                params: { date: inst.dates[d], sid: sid(s), skillId },
                patches: skillExceptPatches(project, inst.dates[d], sid(s), skillId)
              }
            ];
            const ub = unblockSuggestion(project, skilledBlocked, short);
            if (ub) sugg.unshift(ub);
            push({
              type: 'skillShort',
              params: {
                date: inst.dates[d],
                sid: sid(s),
                skillId,
                min: req.min,
                have: skilledAvail.length,
                availNames: skilledAvail.map(nameOf),
                unavailable: skilledBlocked.map((u) => ({ name: u.name, pid: u.pid, blockers: u.blockers })),
                holders: inst.persons.filter((x) => x.skillMask & req.bit).length
              },
              groups: [req.gid].concat(skilledBlocked.flatMap((u) => u.blockers)),
              suggestions: sugg
            });
          }
        }
      }
    }

    // 2. 每天合计（每天最多一个班时）：Hall 条件，检查全部班次组合（班次数 ≤ 6 时）或「全部 / 夜班」两种组合
    if (K1) {
      for (let d = 0; d < D; d++) {
        const active = [];
        for (let s = 0; s < S; s++) if (inst.lo[d * S + s] > 0) active.push(s);
        if (active.length < 2) continue;
        const subsets = [];
        if (active.length <= 6) {
          for (let m = 1; m < 1 << active.length; m++) {
            const sub = active.filter((_, i) => m & (1 << i));
            if (sub.length >= 2) subsets.push(sub);
          }
        } else subsets.push(active);
        let worst = null;
        for (const sub of subsets) {
          let need = 0;
          for (const s of sub) need += inst.lo[d * S + s];
          const can = new Set();
          for (const s of sub) for (const p of availCache[d * S + s].avail) can.add(p);
          const short = need - can.size;
          if (short > 0 && (!worst || short > worst.short || (short === worst.short && sub.length > worst.sub.length)))
            worst = { sub, need, have: can.size, short, can };
        }
        if (worst) {
          const unavailable = [];
          for (let p = 0; p < P; p++) {
            if (worst.can.has(p)) continue;
            const bl = new Set();
            for (const s of worst.sub) for (const b of blockersFor(inst, project, p, d, s)) bl.add(b);
            unavailable.push({ p, pid: inst.persons[p].id, name: nameOf(p), blockers: [...bl] });
          }
          // 建议：把需求最大的那个班次降下来；这个班的需求比缺口还小时，降到 0 也补不上，就不给这条建议
          const big = worst.sub.slice().sort((a, b) => inst.lo[d * S + b] - inst.lo[d * S + a])[0];
          const cur = inst.lo[d * S + big];
          const sugg = [];
          if (cur >= worst.short) {
            sugg.push({
              type: 'lowerDemand',
              params: { date: inst.dates[d], sid: sid(big), from: cur, to: cur - worst.short },
              patches: [{ op: 'demand', date: inst.dates[d], sid: sid(big), value: cur - worst.short }]
            });
          }
          const ub = unblockSuggestion(project, unavailable, worst.short);
          if (ub) sugg.push(ub);
          if (inst.S > 1) {
            sugg.push({
              type: 'ruleChange',
              params: { rule: 'maxPerDay', field: 'value', from: 1, to: 2 },
              patches: [{ op: 'rule', rule: 'maxPerDay', field: 'value', value: 2 }]
            });
          }
          push({
            type: 'dayShort',
            params: {
              date: inst.dates[d],
              sids: worst.sub.map(sid),
              need: worst.need,
              have: worst.have,
              unavailable: unavailable.map((u) => ({ name: u.name, pid: u.pid, blockers: u.blockers }))
            },
            groups: ['rule:maxPerDay']
              .concat(worst.sub.map((s) => 'demand:' + inst.dates[d] + ':' + sid(s)))
              .concat(unavailable.flatMap((u) => u.blockers)),
            suggestions: sugg
          });
        }
      }
    }

    // 3b. 技能（每天最多一个班时）：同一天几个班都要持证的人，持证的人一天只能上一个班
    if (K1) {
      for (let d = 0; d < D; d++) {
        const bySkill = new Map();
        for (let s = 0; s < S; s++) {
          for (const req of inst.skillReqs[d * S + s]) {
            if (!bySkill.has(req.bit)) bySkill.set(req.bit, []);
            bySkill.get(req.bit).push({ s, req });
          }
        }
        for (const [bit, list] of bySkill) {
          if (list.length < 2) continue;
          let need = 0;
          const can = new Set();
          for (const x of list) {
            need += x.req.min;
            for (const p of availCache[d * S + x.s].avail) if (inst.persons[p].skillMask & bit) can.add(p);
          }
          if (need <= can.size) continue;
          const skillId = project.skills.find((k, i) => 1 << i === bit).id;
          const unavailable = [];
          for (let p = 0; p < P; p++) {
            if (can.has(p) || !(inst.persons[p].skillMask & bit)) continue;
            const bl = new Set();
            for (const x of list) for (const b of blockersFor(inst, project, p, d, x.s)) bl.add(b);
            unavailable.push({ p, pid: inst.persons[p].id, name: nameOf(p), blockers: [...bl] });
          }
          const sugg = list.map((x) => ({
            type: 'skillExcept',
            params: { date: inst.dates[d], sid: sid(x.s), skillId },
            patches: skillExceptPatches(project, inst.dates[d], sid(x.s), skillId)
          }));
          const ub = unblockSuggestion(project, unavailable, need - can.size);
          if (ub) sugg.unshift(ub);
          push({
            type: 'skillDayShort',
            params: {
              date: inst.dates[d],
              sids: list.map((x) => sid(x.s)),
              skillId,
              need,
              have: can.size,
              availNames: [...can].sort((a, b) => a - b).map(nameOf),
              unavailable: unavailable.map((u) => ({ name: u.name, pid: u.pid, blockers: u.blockers }))
            },
            groups: ['rule:maxPerDay']
              .concat(list.map((x) => x.req.gid))
              .concat(unavailable.flatMap((u) => u.blockers)),
            suggestions: sugg
          });
        }
      }
    }

    // 4. 个人：最少班次 vs 最多能上的班次
    const capOf = [];
    for (let p = 0; p < P; p++) {
      const per = inst.persons[p];
      const days = maxWorkDays(inst, p);
      const perDay = Math.min(inst.K, S);
      const cap = Math.min(per.maxShifts, days * perDay);
      capOf.push(cap);
      if (per.minShifts > cap && !(Number.isFinite(per.maxShifts) && per.minShifts > per.maxShifts)) {
        const groups = ['minShifts:' + per.id];
        if (Number.isFinite(per.maxConsec) && per.maxConsec < D) groups.push('consec:' + per.id);
        for (let d = 0; d < D; d++) if (per.leave[d]) groups.push('leave:' + per.id + ':' + inst.dates[d]);
        for (let d = 0; d < D; d++) {
          const i = p * D + d;
          if (inst.locked[i] && inst.lockMask[i] === 0) groups.push('lock:' + per.id + ':' + inst.dates[d]);
        }
        // 每天最多 K 班（K 小于班次数）也限制了上限：K = 2、3 个班时同样要列出
        if (inst.K < S) groups.push('rule:maxPerDay');
        push({
          type: 'personCap',
          params: {
            pid: per.id,
            name: per.name,
            min: per.minShifts,
            cap,
            leaveDays: per.leave.reduce((a, b) => a + b, 0)
          },
          groups,
          suggestions: [
            {
              type: 'setMin',
              params: { pid: per.id, value: cap },
              patches: [{ op: 'person', pid: per.id, field: 'minShifts', value: cap }]
            }
          ]
        });
      }
    }

    // 5. 总量：总需求 vs 所有人最多能上的班次合计；最少班次合计 vs 需求上限（不超编时）
    let totalNeed = 0;
    let totalHi = 0;
    let nightNeed = 0;
    for (let g = 0; g < inst.G; g++) {
      totalNeed += inst.lo[g];
      totalHi += Math.min(inst.hi[g], P);
      if (inst.nightMask & (1 << (g % S))) nightNeed += inst.lo[g];
    }
    const totalCap = capOf.reduce((a, b) => a + Math.min(b, D * S), 0);
    if (totalNeed > totalCap) {
      const short = totalNeed - totalCap;
      // 建议：把班次上限卡住的人提高上限（按可提高的余量分配缺口）
      const patches = [];
      let left = short;
      const order = [];
      for (let p = 0; p < P; p++) {
        const per = inst.persons[p];
        const room = Math.min(maxWorkDays(inst, p) * Math.min(inst.K, S), D * S) - capOf[p];
        if (Number.isFinite(per.maxShifts) && room > 0) order.push({ p, room });
      }
      order.sort((a, b) => b.room - a.room || a.p - b.p);
      for (const o of order) {
        if (left <= 0) break;
        const add = Math.min(o.room, Math.ceil(short / Math.max(1, order.length)), left);
        patches.push({ op: 'person', pid: inst.persons[o.p].id, field: 'maxShifts', value: capOf[o.p] + add });
        left -= add;
      }
      const sugg = [];
      if (patches.length && left <= 0)
        sugg.push({ type: 'raiseMaxShifts', params: { count: patches.length, add: short }, patches });
      const everyone = inst.persons.map((_, p) => p);
      push({
        type: 'totalShort',
        params: { need: totalNeed, cap: totalCap, people: P },
        groups: inst.persons
          .filter((x) => Number.isFinite(x.maxShifts))
          .map((x) => 'maxShifts:' + x.id)
          .concat(
            inst.persons.filter((x) => Number.isFinite(x.maxConsec) && x.maxConsec < D).map((x) => 'consec:' + x.id)
          )
          .concat(listDemandGroups(inst, project))
          // 上限 capOf 还取决于请假、锁定休息和每天最多班数
          .concat(capacityGroups(inst, everyone)),
        suggestions: sugg
      });
    }
    let totalMin = 0;
    for (const per of inst.persons) totalMin += per.minShifts;
    if (inst.noOverstaff && totalMin > totalHi) {
      push({
        type: 'minOverDemand',
        params: { min: totalMin, need: totalHi },
        groups: ['rule:noOverstaff'].concat(
          inst.persons.filter((x) => x.minShifts > 0).map((x) => 'minShifts:' + x.id)
        ),
        suggestions: [
          {
            type: 'ruleChange',
            params: { rule: 'noOverstaff', field: 'on', from: true, to: false },
            patches: [{ op: 'rule', rule: 'noOverstaff', field: 'on', value: false }]
          }
        ]
      });
    }

    // 6. 夜班总量：夜班需求 vs 能上夜班的人的夜班上限合计
    if (nightNeed > 0) {
      // 每人每天最多能上几个夜班：不超过每天最多班数，也不超过夜班的种类数
      // （允许一天两班时，前半夜 + 后半夜可以是同一个人，不能按每天 1 个算）
      const nightDayCap = D * Math.min(inst.K, M.popcount(inst.nightMask));
      let nightCap = 0;
      let dayOnlyCap = 0;
      const limited = [];
      const canNight = [];
      for (let p = 0; p < P; p++) {
        const per = inst.persons[p];
        const c = Math.min(per.maxNights, capOf[p], nightDayCap);
        if (per.dayOnly) {
          dayOnlyCap += c;
          continue;
        }
        nightCap += c;
        canNight.push(p);
        if (Number.isFinite(per.maxNights)) limited.push(p);
      }
      if (nightNeed > nightCap) {
        const short = nightNeed - nightCap;
        const patches = [];
        let left = short;
        const share = Math.ceil(short / Math.max(1, limited.length));
        for (const p of limited) {
          if (left <= 0) break;
          const per = inst.persons[p];
          const room = Math.min(capOf[p], nightDayCap) - per.maxNights;
          const add = Math.min(room, share, left);
          if (add > 0) {
            patches.push({ op: 'person', pid: per.id, field: 'maxNights', value: per.maxNights + add });
            left -= add;
          }
        }
        const sugg = [];
        if (patches.length && left <= 0)
          sugg.push({ type: 'raiseNights', params: { count: patches.length, add: short }, patches });
        const dayOnlyPeople = inst.persons.filter((x) => x.dayOnly);
        // 和「提高夜班上限」一样：放开「只上白班」也补不上缺口时不给这条建议
        if (dayOnlyPeople.length && nightCap + dayOnlyCap >= nightNeed) {
          sugg.push({
            type: 'allowNights',
            params: { pids: dayOnlyPeople.map((x) => x.id) },
            patches: dayOnlyPeople.map((x) => ({ op: 'person', pid: x.id, field: 'dayOnly', value: false }))
          });
        }
        push({
          type: 'nightShort',
          params: { need: nightNeed, cap: nightCap, limited: limited.length, dayOnly: dayOnlyPeople.length },
          groups: limited
            .map((p) => 'nights:' + inst.persons[p].id)
            .concat(dayOnlyPeople.map((x) => 'dayOnly:' + x.id))
            .concat(listDemandGroups(inst, project, true))
            // 夜班容量也受每个人的总上限 capOf 限制（班次上限、请假、连续天数、锁定休息）
            .concat(capacityGroups(inst, canNight)),
          suggestions: sugg
        });
      }
    }

    // 7. 连续天数造成的周期性缺口：任意连续 (c+1) 天里，每人最多上 c 天
    if (project.rules.maxConsecutive.on) {
      const c = project.rules.maxConsecutive.days;
      const L = c + 1;
      if (L <= D) {
        let reported = false;
        for (let w = 0; w + L <= D && !reported; w++) {
          let need = 0;
          for (let d = w; d < w + L; d++) {
            if (K1) {
              let dayNeed = 0;
              for (let s = 0; s < S; s++) dayNeed += inst.lo[d * S + s];
              need += dayNeed;
            } else for (let s = 0; s < S; s++) need += inst.lo[d * S + s];
          }
          let cap = 0;
          const binding = [];
          const capped = [];
          for (let p = 0; p < P; p++) {
            const per = inst.persons[p];
            let availDays = 0;
            for (let d = w; d < w + L; d++) {
              const i = p * D + d;
              if (!per.leave[d] && !(inst.locked[i] && inst.lockMask[i] === 0)) availDays++;
            }
            // 窗口内最多能上几天：按连续天数上限贪心（个人上限比全局小时，窗口里也可能上「3 天 + 休 1 天 + 3 天」）
            let v = maxWorkDays(inst, p, w, w + L);
            if (v < availDays) binding.push(p);
            if (!K1) v *= Math.min(inst.K, S);
            if (per.maxShifts < v) capped.push(p);
            cap += Math.min(v, per.maxShifts);
          }
          if (need > cap) {
            reported = true;
            const groups = binding.map((p) => 'consec:' + inst.persons[p].id);
            // 班次上限比窗口内能上的天数还小的人，上限也在起作用
            for (const p of capped) groups.push('maxShifts:' + inst.persons[p].id);
            for (let d = w; d < w + L; d++) {
              for (let s = 0; s < S; s++)
                if (inst.lo[d * S + s] > 0) groups.push('demand:' + inst.dates[d] + ':' + sid(s));
              for (let p = 0; p < P; p++) {
                if (inst.persons[p].leave[d]) groups.push('leave:' + inst.persons[p].id + ':' + inst.dates[d]);
                const i = p * D + d;
                if (inst.locked[i] && inst.lockMask[i] === 0)
                  groups.push('lock:' + inst.persons[p].id + ':' + inst.dates[d]);
              }
            }
            if (inst.K < S) groups.push('rule:maxPerDay');
            push({
              type: 'windowShort',
              params: { from: inst.dates[w], to: inst.dates[w + L - 1], days: L, need, cap, limit: c },
              groups,
              suggestions: [
                {
                  type: 'ruleChange',
                  params: { rule: 'maxConsecutive', field: 'days', from: c, to: c + 1 },
                  patches: [{ op: 'rule', rule: 'maxConsecutive', field: 'days', value: c + 1 }]
                }
              ]
            });
          }
        }
      }
    }

    // 8. 休息时长造成的相邻两天缺口：第 d 天上 a 班的人，第 d+1 天不能上与之冲突的班
    if (inst.restMin > 0 && K1) {
      let reported = 0;
      for (let d = 0; d + 1 < D && reported < 3; d++) {
        for (let a = 0; a < S && reported < 3; a++) {
          const ga = d * S + a;
          if (inst.lo[ga] <= 0) continue;
          const conf = [];
          for (let b = 0; b < S; b++)
            if (inst.lo[(d + 1) * S + b] > 0 && M.conflicts(inst, d, a, d + 1, b)) conf.push(b);
          if (!conf.length) continue;
          let need = inst.lo[ga];
          for (const b of conf) need += inst.lo[(d + 1) * S + b];
          const can = new Set(availCache[ga].avail);
          for (const b of conf) for (const p of availCache[(d + 1) * S + b].avail) can.add(p);
          if (need > can.size) {
            reported++;
            // 因休息不足（不是时间重叠）而冲突的班次对里最小的间隔：休息时长降到它，这些班次对就都不冲突了
            let minGap = Infinity;
            for (const b of conf) {
              const gap = 1440 + inst.shifts[b].startMin - inst.shifts[a].endMin;
              if (gap >= 0) minGap = Math.min(minGap, gap);
            }
            const toHours = Number.isFinite(minGap) ? Math.floor((minGap / 60) * 2) / 2 : project.rules.minRest.hours;
            const unavailable = [];
            for (let p = 0; p < P; p++) {
              if (can.has(p)) continue;
              const bl = new Set(blockersFor(inst, project, p, d, a));
              for (const b of conf) for (const x of blockersFor(inst, project, p, d + 1, b)) bl.add(x);
              unavailable.push({ p, pid: inst.persons[p].id, name: nameOf(p), blockers: [...bl] });
            }
            const sugg = [];
            if (toHours < project.rules.minRest.hours) {
              sugg.push({
                type: 'ruleChange',
                params: { rule: 'minRest', field: 'hours', from: project.rules.minRest.hours, to: toHours },
                patches: [{ op: 'rule', rule: 'minRest', field: 'hours', value: toHours }]
              });
            }
            sugg.push({
              type: 'lowerDemand',
              params: {
                date: inst.dates[d],
                sid: sid(a),
                from: inst.lo[ga],
                to: Math.max(0, inst.lo[ga] - (need - can.size))
              },
              patches: [
                { op: 'demand', date: inst.dates[d], sid: sid(a), value: Math.max(0, inst.lo[ga] - (need - can.size)) }
              ]
            });
            push({
              type: 'restGap',
              params: {
                date: inst.dates[d],
                sid: sid(a),
                nextDate: inst.dates[d + 1],
                nextSids: conf.map(sid),
                need,
                have: can.size,
                hours: project.rules.minRest.hours
              },
              groups: ['rule:minRest', 'rule:maxPerDay', 'demand:' + inst.dates[d] + ':' + sid(a)]
                .concat(conf.map((b) => 'demand:' + inst.dates[d + 1] + ':' + sid(b)))
                .concat(unavailable.flatMap((u) => u.blockers)),
              suggestions: sugg
            });
          }
        }
      }
    }

    // 9. 锁定格之间、锁定格与个人限制之间的矛盾
    checkLocks(project, inst, push);

    // 去重：同类型同日期只保留一条
    const seen = new Set();
    const uniq = [];
    for (const c of out) {
      const key =
        c.type +
        '|' +
        (c.params.date || '') +
        '|' +
        (c.params.sid || '') +
        '|' +
        (c.params.pid || '') +
        '|' +
        (c.params.skillId || '');
      if (seen.has(key)) continue;
      seen.add(key);
      c.groups = [...new Set(c.groups)];
      uniq.push(c);
      if (uniq.length >= MAX_CHECKS) break;
    }
    return uniq;
  }

  function listDemandGroups(inst, project, nightOnly) {
    const out = [];
    for (let g = 0; g < inst.G; g++) {
      if (inst.lo[g] <= 0) continue;
      const s = g % inst.S;
      if (nightOnly && !(inst.nightMask & (1 << s))) continue;
      out.push('demand:' + inst.dates[(g / inst.S) | 0] + ':' + project.shifts[s].id);
    }
    return out;
  }

  function checkLocks(project, inst, push) {
    const { P, D, S } = inst;
    const r = project.rules;
    const locksOf = (p) => {
      const list = [];
      for (let d = 0; d < D; d++) if (inst.locked[p * D + d] && inst.lockMask[p * D + d]) list.push(d);
      return list;
    };
    const lockId = (p, d) => 'lock:' + inst.persons[p].id + ':' + inst.dates[d];
    for (let p = 0; p < P; p++) {
      const per = inst.persons[p];
      const ds = locksOf(p);
      if (!ds.length) continue;
      let nights = 0;
      let total = 0;
      for (const d of ds) {
        const m = inst.lockMask[p * D + d];
        total += M.popcount(m);
        nights += M.popcount(m & inst.nightMask);
        const base = { pid: per.id, name: per.name, date: inst.dates[d] };
        if (per.leave[d])
          push(lockConflict('lockLeave', base, [lockId(p, d), 'leave:' + per.id + ':' + inst.dates[d]], p, d, inst));
        if (per.dayOnly && m & inst.nightMask)
          push(lockConflict('lockDayOnly', base, [lockId(p, d), 'dayOnly:' + per.id], p, d, inst));
        if (M.popcount(m) > inst.K)
          push(lockConflict('lockPerDay', base, [lockId(p, d), 'rule:maxPerDay'], p, d, inst));
      }
      for (let i = 0; i < ds.length; i++) {
        for (let j = i + 1; j < ds.length; j++) {
          const d1 = ds[i];
          const d2 = ds[j];
          if (d2 - d1 > inst.conflict.maxDelta) break;
          let bad = false;
          for (let a = 0; a < S && !bad; a++) {
            if (!(inst.lockMask[p * D + d1] & (1 << a))) continue;
            for (let b = 0; b < S && !bad; b++) {
              if (inst.lockMask[p * D + d2] & (1 << b) && M.conflicts(inst, d1, a, d2, b)) bad = true;
            }
          }
          if (bad) {
            push({
              type: 'lockRest',
              params: {
                pid: per.id,
                name: per.name,
                date: inst.dates[d1],
                nextDate: inst.dates[d2],
                hours: r.minRest.hours
              },
              groups: [lockId(p, d1), lockId(p, d2), 'rule:minRest'],
              suggestions: [
                {
                  type: 'unlock',
                  params: { pid: per.id, date: inst.dates[d2] },
                  patches: [{ op: 'unlock', pid: per.id, date: inst.dates[d2] }]
                }
              ]
            });
          }
        }
      }
      if (Number.isFinite(per.maxShifts) && total > per.maxShifts) {
        push({
          type: 'lockMaxShifts',
          params: { pid: per.id, name: per.name, count: total, limit: per.maxShifts },
          groups: ['maxShifts:' + per.id].concat(ds.map((d) => lockId(p, d))),
          suggestions: [
            {
              type: 'setMax',
              params: { pid: per.id, value: total },
              patches: [{ op: 'person', pid: per.id, field: 'maxShifts', value: total }]
            }
          ]
        });
      }
      if (Number.isFinite(per.maxNights) && nights > per.maxNights) {
        push({
          type: 'lockMaxNights',
          params: { pid: per.id, name: per.name, count: nights, limit: per.maxNights },
          groups: ['nights:' + per.id].concat(
            ds.filter((d) => inst.lockMask[p * D + d] & inst.nightMask).map((d) => lockId(p, d))
          ),
          suggestions: [
            {
              type: 'setNights',
              params: { pid: per.id, value: nights },
              patches: [{ op: 'person', pid: per.id, field: 'maxNights', value: nights }]
            }
          ]
        });
      }
    }
    // 某个班锁定的人数超过需求（不超编时）
    if (inst.noOverstaff) {
      for (let d = 0; d < D; d++) {
        for (let s = 0; s < S; s++) {
          const g = d * S + s;
          const ps = [];
          for (let p = 0; p < P; p++) if (inst.locked[p * D + d] && inst.lockMask[p * D + d] & (1 << s)) ps.push(p);
          if (ps.length > inst.hi[g]) {
            push({
              type: 'lockOverDemand',
              params: { date: inst.dates[d], sid: project.shifts[s].id, count: ps.length, need: inst.hi[g] },
              groups: ['rule:noOverstaff'].concat(ps.map((p) => lockId(p, d))),
              suggestions: [
                {
                  type: 'raiseDemand',
                  params: { date: inst.dates[d], sid: project.shifts[s].id, from: inst.hi[g], to: ps.length },
                  patches: [{ op: 'demand', date: inst.dates[d], sid: project.shifts[s].id, value: ps.length }]
                }
              ]
            });
          }
        }
      }
    }
  }

  function lockConflict(type, params, groups, p, d, inst) {
    return {
      type,
      params,
      groups,
      suggestions: [
        {
          type: 'unlock',
          params: { pid: inst.persons[p].id, date: inst.dates[d] },
          patches: [{ op: 'unlock', pid: inst.persons[p].id, date: inst.dates[d] }]
        }
      ]
    };
  }

  // ---------- 可行性判定（带缓存） ----------

  function makeOracle(ctx) {
    const cache = new Map();
    /**
     * @param {object} project 可能是打过补丁的项目
     * @param {string[]|null} active 生效的约束组（null 表示全部生效）
     * @returns {Generator} 最终 return true（可行）/ false（已证明不可行）/ null（时限或预算内判断不了）
     */
    return function* consistent(project, active, allIds, cacheTag) {
      let key = null;
      if (cacheTag !== undefined) {
        key = cacheTag + '#' + (active ? active.join(',') : '*');
        if (cache.has(key)) return cache.get(key);
      }
      if (ctx.now() > ctx.deadline) {
        ctx.timedOut = true;
        ctx.unknowns++;
        return null;
      }
      let disabled;
      if (active) {
        const on = new Set(active);
        disabled = new Set(allIds.filter((id) => !on.has(id)));
      }
      const inst = M.compile(project, { disabled });
      ctx.calls++;
      const res = yield* Solver.feasible(inst, {
        seed: ctx.seed,
        now: ctx.now,
        deadline: Math.min(ctx.deadline, ctx.now() + ctx.perCallMs),
        failBudget: ctx.failBudget
      });
      if (res.status === 'unknown' && res.reason === 'stop') {
        // 用户点了「停止」：之后的判定全部直接返回「判断不了」，尽快带着已知部分结束
        ctx.stopped = true;
        ctx.timedOut = true;
        ctx.deadline = 0;
      }
      const v = res.status === 'feasible' ? true : res.status === 'infeasible' ? false : null;
      if (v === null) {
        ctx.unknowns++;
        if (ctx.now() > ctx.deadline) ctx.timedOut = true;
      } else if (key !== null) cache.set(key, v);
      return v;
    };
  }

  /**
   * QuickXplain（Junker 2004）：在 C 中找一个与背景 B 一起不可满足的极小子集。
   * 判断不了（null）时当作「可满足」处理，结果仍是冲突集但可能不是极小，之后由 verifyMinimal 补救。
   */
  function* quickXplain(oracle, project, allIds, C) {
    function* qx(B, delta, Cs) {
      if (delta.length) {
        const v = yield* oracle(project, B, allIds, 'base');
        if (v === false) return [];
      }
      if (Cs.length === 1) return Cs;
      const k = Cs.length >> 1;
      const C1 = Cs.slice(0, k);
      const C2 = Cs.slice(k);
      const X2 = yield* qx(B.concat(C1), C1, C2);
      const X1 = yield* qx(B.concat(X2), X2, C1);
      return X1.concat(X2);
    }
    return yield* qx([], [], C);
  }

  /**
   * 逐条验证极小性：去掉 c 后可行 → c 必须保留；去掉后仍不可行 → c 多余，删掉；判断不了 → 标记未确认。
   */
  function* verifyMinimal(oracle, project, allIds, X) {
    let cur = X.slice();
    const confirmed = [];
    const unconfirmed = [];
    for (const c of X) {
      if (!cur.includes(c)) continue;
      const rest = cur.filter((x) => x !== c);
      const v = yield* oracle(project, rest, allIds, 'base');
      if (v === true) confirmed.push(c);
      else if (v === false) cur = rest;
      else unconfirmed.push(c);
    }
    return { groups: cur, confirmed, unconfirmed };
  }

  // ---------- 放宽建议 ----------

  /** 二分查找满足 ok(v) 的最优整数 v：prefer = 'max' 找最大的可行值，'min' 找最小的可行值 */
  function* bisect(lo, hi, prefer, ok) {
    // 约定：prefer='max' 时 ok(lo) 一定为真；prefer='min' 时 ok(hi) 一定为真
    let a = lo;
    let b = hi;
    while (a < b) {
      const mid = prefer === 'max' ? Math.ceil((a + b) / 2) : Math.floor((a + b) / 2);
      const v = yield* ok(mid);
      if (v === true) {
        if (prefer === 'max') a = mid;
        else b = mid;
      } else if (prefer === 'max') b = mid - 1;
      else a = mid + 1;
    }
    return prefer === 'max' ? a : b;
  }

  /**
   * 数值型约束的放宽参数：当前值、搜索区间、方向、补丁和建议的生成方式。
   * prefer = 'max'：值越小越宽松（需求、最少班次、休息时长），找能排出来的最大值；
   * prefer = 'min'：值越大越宽松（夜班上限、班次上限、连续天数），找能排出来的最小值。
   * extreme 是区间里最宽松的一端，相当于去掉这条约束。
   * @returns {object|null} 非数值型约束返回 null
   */
  function paramSpec(project, gid) {
    const g = parseGroupId(gid);
    const inst0 = M.compile(project);
    const D = inst0.D;
    const per = g.pid ? project.people.find((x) => x.id === g.pid) : null;
    const lim = per ? M.personLimits(project, per) : null;
    const person = (field, type, cur, lo, hi, prefer) => ({
      cur,
      lo,
      hi,
      prefer,
      extreme: prefer === 'max' ? lo : hi,
      patch: (v) => [{ op: 'person', pid: g.pid, field, value: v }],
      sug: (v) => ({ type, params: { pid: g.pid, from: cur, value: v } })
    });
    switch (g.kind) {
      case 'demand': {
        const cur = M.demandFor(project, g.date, g.sid);
        return {
          cur,
          lo: 0,
          hi: cur - 1,
          prefer: 'max',
          extreme: 0,
          patch: (v) => [{ op: 'demand', date: g.date, sid: g.sid, value: v }],
          sug: (v) => ({ type: 'lowerDemand', params: { date: g.date, sid: g.sid, from: cur, to: v } })
        };
      }
      case 'nights':
        return person('maxNights', 'setNights', lim.maxNights, lim.maxNights + 1, D, 'min');
      case 'maxShifts': {
        const top = D * Math.min(inst0.K, inst0.S);
        if (lim.maxShifts >= top) return null;
        return person('maxShifts', 'setMax', lim.maxShifts, lim.maxShifts + 1, top, 'min');
      }
      case 'minShifts':
        return person('minShifts', 'setMin', lim.minShifts, 0, lim.minShifts - 1, 'max');
      case 'consec':
        return person('maxConsecutive', 'setConsec', lim.maxConsecutive, lim.maxConsecutive + 1, D, 'min');
      case 'minRest': {
        const cur = project.rules.minRest.hours;
        const steps = Math.round(cur * 2);
        return {
          cur,
          lo: 0,
          hi: steps - 1,
          prefer: 'max',
          extreme: 0,
          patch: (v) =>
            v === 0
              ? [{ op: 'rule', rule: 'minRest', field: 'on', value: false }]
              : [{ op: 'rule', rule: 'minRest', field: 'hours', value: v / 2 }],
          sug: (v) =>
            v === 0
              ? { type: 'ruleChange', params: { rule: 'minRest', field: 'on', from: true, to: false } }
              : { type: 'ruleChange', params: { rule: 'minRest', field: 'hours', from: cur, to: v / 2 } }
        };
      }
      default:
        return null;
    }
  }

  /** 对极小冲突集里的一条约束，求能解除这组冲突的最小放宽 */
  function* relaxOne(oracle, project, allIds, X, gid) {
    const g = parseGroupId(gid);
    const others = X.filter((x) => x !== gid);
    // 只让「冲突集里的约束 + 被调整的这条」生效，判断这组冲突是否解除
    const tryPatch = function* (patches) {
      const p2 = applyPatches(project, patches);
      const ids2 = M.listGroups(p2).map((x) => x.id);
      const act = others.filter((x) => ids2.includes(x));
      if (ids2.includes(gid)) act.push(gid);
      return yield* oracle(p2, act, ids2);
    };
    const spec = paramSpec(project, gid);
    if (spec) {
      if (spec.lo > spec.hi) return null;
      const v = yield* bisect(spec.lo, spec.hi, spec.prefer, (x) => tryPatch(spec.patch(x)));
      const s = spec.sug(v);
      s.patches = spec.patch(v);
      s.esc = { gid, v };
      return s;
    }
    switch (g.kind) {
      case 'maxPerDay': {
        const cur = project.rules.maxPerDay.value;
        if (cur >= M.LIMITS.maxPerDay) {
          return {
            type: 'ruleChange',
            params: { rule: 'maxPerDay', field: 'on', from: true, to: false },
            patches: [{ op: 'rule', rule: 'maxPerDay', field: 'on', value: false }]
          };
        }
        return {
          type: 'ruleChange',
          params: { rule: 'maxPerDay', field: 'value', from: cur, to: cur + 1 },
          patches: [{ op: 'rule', rule: 'maxPerDay', field: 'value', value: cur + 1 }]
        };
      }
      case 'noOverstaff':
        return {
          type: 'ruleChange',
          params: { rule: 'noOverstaff', field: 'on', from: true, to: false },
          patches: [{ op: 'rule', rule: 'noOverstaff', field: 'on', value: false }]
        };
      case 'leave':
        return {
          type: 'unblock',
          params: { pids: [g.pid], blockers: [gid] },
          patches: [{ op: 'leaveRemove', pid: g.pid, date: g.date }]
        };
      case 'dayOnly':
        return {
          type: 'allowNights',
          params: { pids: [g.pid] },
          patches: [{ op: 'person', pid: g.pid, field: 'dayOnly', value: false }]
        };
      case 'skill':
        return {
          type: 'skillExcept',
          params: {
            date: g.date,
            sid: g.sid,
            skillId: (project.demand.skillRules.find((r) => r.id === g.ruleId) || {}).skillId
          },
          patches: [{ op: 'skillExcept', ruleId: g.ruleId, date: g.date }]
        };
      case 'lock':
        return {
          type: 'unlock',
          params: { pid: g.pid, date: g.date },
          patches: [{ op: 'unlock', pid: g.pid, date: g.date }]
        };
      default:
        return null;
    }
  }

  /**
   * 冲突集的最小放宽在完整项目上还不够（还有别的冲突）时，继续在完整项目上找「改到多少才能排出来」。
   * 先试最宽松的一端；那样都排不出来就不再细找。
   */
  function* escalate(oracle, project, s) {
    const spec = paramSpec(project, s.esc.gid);
    if (!spec) return false;
    const full = (x) => oracle(applyPatches(project, spec.patch(x)), null, null);
    const lo = spec.prefer === 'max' ? spec.lo : s.esc.v + 1;
    const hi = spec.prefer === 'max' ? s.esc.v - 1 : spec.hi;
    if (lo > hi) return false;
    const ext = yield* full(spec.extreme);
    if (ext !== true) return false;
    const w = yield* bisect(lo, hi, spec.prefer, full);
    const s2 = spec.sug(w);
    s.type = s2.type;
    s.params = s2.params;
    s.patches = spec.patch(w);
    s.effect = 'feasible';
    s.escalated = true;
    return true;
  }

  /** 从极小冲突集里挑出要生成建议的约束（每类限量，避免几十条需求各出一条建议） */
  function pickForSuggestions(X) {
    const quota = {
      maxPerDay: 1,
      minRest: 1,
      noOverstaff: 1,
      consec: 2,
      nights: 3,
      maxShifts: 2,
      minShifts: 2,
      dayOnly: 2,
      lock: 2,
      skill: 2,
      leave: 2,
      demand: 3
    };
    // 需求类约束往往有几十条：优先挑冲突时间段中间的日子（去掉中间一天，前后两段更可能都排得出来）
    const demand = X.filter((id) => parseGroupId(id).kind === 'demand');
    const dates = demand.map((id) => parseGroupId(id).date).sort();
    const mid = dates.length ? dates[(dates.length - 1) >> 1] : '';
    const dist = (id) => Math.abs(T.diffDays(mid, parseGroupId(id).date));
    const ordered = X.filter((id) => parseGroupId(id).kind !== 'demand').concat(
      demand.slice().sort((a, b) => dist(a) - dist(b) || (a < b ? -1 : 1))
    );
    const used = {};
    const out = [];
    for (const id of ordered) {
      const k = parseGroupId(id).kind;
      used[k] = (used[k] || 0) + 1;
      if (used[k] <= (quota[k] || 1)) out.push(id);
    }
    return out;
  }

  const EFFECT_RANK = { feasible: 0, unknown: 1, stillInfeasible: 2, unverified: 3 };

  /** 在完整项目上验证建议：应用后能否排出来 */
  function* verifySuggestions(oracle, project, suggestions, ctx) {
    for (const s of suggestions) {
      if (ctx.now() > ctx.deadline) {
        s.effect = 'unverified';
        continue;
      }
      const p2 = applyPatches(project, s.patches);
      const v = yield* oracle(p2, null, null);
      s.effect = v === true ? 'feasible' : v === false ? 'stillInfeasible' : 'unknown';
      if (s.effect === 'stillInfeasible' && s.esc && ctx.now() < ctx.deadline) yield* escalate(oracle, project, s);
    }
    for (const s of suggestions) delete s.esc;
    suggestions.sort((a, b) => EFFECT_RANK[a.effect] - EFFECT_RANK[b.effect]);
    return suggestions;
  }

  // ---------- 入口 ----------

  /** 交出一次控制权；收到 'stop' 时把截止时间提前到现在 */
  function* tick(ctx, progress) {
    const cmd = yield progress;
    if (cmd === 'stop') {
      ctx.stopped = true;
      ctx.timedOut = true;
      ctx.deadline = 0;
    }
  }

  /**
   * 诊断项目为什么排不出来。
   * @param {object} project 已规范化的项目
   * @param {{timeLimitMs?: number, now?: function, seed?: *, perCallMs?: number, failBudget?: number}} [opts]
   * @returns {Generator} 进度；最终 return 诊断结果（结构见 docs/algorithm.md「无解诊断」）
   */
  function* diagnose(project, opts) {
    const o = opts || {};
    const now = o.now || Date.now;
    const t0 = now();
    const ctx = {
      now,
      deadline: t0 + (o.timeLimitMs || 20000),
      seed: o.seed === undefined ? 7 : o.seed,
      perCallMs: o.perCallMs || 2500,
      failBudget: o.failBudget || 4000,
      calls: 0,
      unknowns: 0,
      timedOut: false,
      stopped: false
    };
    const oracle = makeOracle(ctx);
    const result = { status: 'unknown', checks: [], mus: null, timedOut: false, elapsedMs: 0, oracleCalls: 0 };
    const finish = () => {
      result.timedOut = ctx.timedOut;
      result.stopped = ctx.stopped;
      result.elapsedMs = now() - t0;
      result.oracleCalls = ctx.calls;
      return result;
    };

    yield* tick(ctx, { phase: 'checks' });
    const checks = necessaryChecks(project);
    if (checks.length) {
      result.status = 'conflict';
      result.checks = checks;
      // 在完整项目上验证每条建议（每条检查最多 3 条建议）
      for (const c of checks) {
        c.suggestions = c.suggestions.slice(0, 3);
        yield* tick(ctx, { phase: 'verify', calls: ctx.calls });
        yield* verifySuggestions(oracle, project, c.suggestions, ctx);
      }
      return finish();
    }

    // 检查都通过：先确认完整问题确实无解
    yield* tick(ctx, { phase: 'search', calls: ctx.calls });
    const full = yield* oracle(project, null, null);
    if (full === true) {
      result.status = 'feasible';
      return finish();
    }
    if (full === null) {
      result.status = 'unknown';
      return finish();
    }

    const allIds = sortGroups(M.listGroups(project).map((g) => g.id));
    yield* tick(ctx, { phase: 'qx', calls: ctx.calls });
    const X = yield* quickXplain(oracle, project, allIds, allIds);
    yield* tick(ctx, { phase: 'minimal', calls: ctx.calls });
    const ver = yield* verifyMinimal(oracle, project, allIds, X);
    const mus = {
      groups: ver.groups,
      minimal: ver.unconfirmed.length === 0 && !ctx.timedOut ? 'verified' : 'unverified',
      unconfirmed: ver.unconfirmed,
      suggestions: []
    };
    result.status = 'conflict';
    result.mus = mus;

    yield* tick(ctx, { phase: 'suggest', calls: ctx.calls });
    const picks = pickForSuggestions(mus.groups);
    for (const gid of picks) {
      if (now() > ctx.deadline) {
        ctx.timedOut = true;
        break;
      }
      const s = yield* relaxOne(oracle, project, allIds, mus.groups, gid);
      if (s) {
        s.target = gid;
        mus.suggestions.push(s);
      }
    }
    // 同样的补丁只留一条
    const seen = new Set();
    mus.suggestions = mus.suggestions.filter((s) => {
      const k = JSON.stringify(s.patches);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    yield* tick(ctx, { phase: 'verify', calls: ctx.calls });
    yield* verifySuggestions(oracle, project, mus.suggestions, ctx);
    mus.suggestions = mus.suggestions.slice(0, 8);
    return finish();
  }

  /** 约束组汇总（界面按类别折叠显示用）：{kind: [group]} */
  function summarizeGroups(ids) {
    const by = {};
    for (const id of ids) {
      const g = parseGroupId(id);
      g.id = id;
      (by[g.kind] = by[g.kind] || []).push(g);
    }
    return KIND_ORDER.filter((k) => by[k]).map((k) => ({ kind: k, items: by[k] }));
  }

  return {
    KIND_ORDER,
    applyPatches,
    parseGroupId,
    sortGroups,
    necessaryChecks,
    makeOracle,
    quickXplain,
    verifyMinimal,
    relaxOne,
    paramSpec,
    diagnose,
    summarizeGroups,
    maxWorkDays,
    _score: Score
  };
});
