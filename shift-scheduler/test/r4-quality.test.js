'use strict';
/* 第四轮质量复核（B8 智能排班）：缺陷回归测试 + 独立校验器 / 暴力搜索交叉验证
 *
 * 独立校验器（facts / check）和暴力搜索（brute）只按 README 与 docs/algorithm.md 写的规则实现，
 * 不用 validator.js、model.compile() 和求解器的传播结构，用来从外部核对求解器、诊断和放宽建议。
 * 全部数据虚构（张三、李四……）。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const M = require('../js/core/model.js');
const Solver = require('../js/core/solver.js');
const Dg = require('../js/core/diagnose.js');
const IO = require('../js/core/io.js');

// ---------- 独立校验器 ----------

const DAY = 1440;

function hm(s) {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

/** [开始, 结束) 分钟数，从开始那天 0 点算；结束不晚于开始视为跨到次日，相同视为 24 小时 */
function span(sh) {
  const a = hm(sh.start);
  let b = hm(sh.end);
  if (b <= a) b += DAY;
  return [a, b];
}

function overlapMin(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

/** 夜班：手动 yes / no 为准；否则与 22:00~06:00 夜间时段重叠满 180 分钟 */
function isNight(sh) {
  if (sh.night === 'yes') return true;
  if (sh.night === 'no') return false;
  const [a, b] = span(sh);
  let n = 0;
  for (let k = -1; k <= 1; k++) n += overlapMin(a, b, k * DAY + 22 * 60, (k + 1) * DAY + 6 * 60);
  return n >= 180;
}

function dateList(start, days) {
  const [y, m, d] = start.split('-').map(Number);
  const out = [];
  for (let i = 0; i < days; i++) out.push(new Date(Date.UTC(y, m - 1, d + i)).toISOString().slice(0, 10));
  return out;
}

/** 从规范化后的项目推出检查需要的全部事实 */
function facts(project) {
  const r = project.rules;
  const dates = dateList(project.period.start, project.period.days);
  const D = dates.length;
  const shifts = project.shifts.map((s) => {
    const [a, b] = span(s);
    return { id: s.id, a, b, night: isNight(s) };
  });
  const type = dates.map((dt) => {
    if (project.period.holidays.includes(dt)) return 'holiday';
    const wd = new Date(dt + 'T00:00:00Z').getUTCDay();
    return project.period.weekendDays.includes(wd) ? 'weekend' : 'workday';
  });
  const need = dates.map((dt, d) =>
    shifts.map((s) => {
      const o = project.demand.overrides[dt];
      if (o && o[s.id] !== undefined) return o[s.id];
      const def = project.demand.defaults[type[d]];
      return def && def[s.id] !== undefined ? def[s.id] : 0;
    })
  );
  const pick = (own, dflt) => (own !== null && own !== undefined ? own : dflt);
  const people = project.people.map((p) => ({
    id: p.id,
    skills: new Set(p.skills),
    leave: new Set(r.leave.on ? p.leave : []),
    dayOnly: r.dayOnly.on && p.dayOnly,
    min: r.shiftBounds.on ? pick(p.minShifts, r.shiftBounds.min) || 0 : 0,
    max: r.shiftBounds.on ? pick(p.maxShifts, r.shiftBounds.max) : null,
    consec: r.maxConsecutive.on ? pick(p.maxConsecutive, r.maxConsecutive.days) : null,
    nights: r.maxNights.on ? pick(p.maxNights, r.maxNights.value) : null
  }));
  const skillReq = dates.map((dt, d) =>
    shifts.map((s, si) => {
      if (!r.skills.on || need[d][si] <= 0) return [];
      return project.demand.skillRules
        .filter(
          (x) =>
            (x.shiftId === '*' || x.shiftId === s.id) &&
            (x.scope === 'all' || x.scope === type[d]) &&
            !x.exceptDates.includes(dt)
        )
        .map((x) => ({ id: 'skill:' + dt + ':' + s.id + ':' + x.id, skill: x.skillId, min: x.min }));
    })
  );
  const sIdx = new Map(shifts.map((s, i) => [s.id, i]));
  const lock = project.people.map(() => new Array(D).fill(-1));
  for (const key of Object.keys(project.locks)) {
    const [pid, dt] = key.split('|');
    const pi = project.people.findIndex((p) => p.id === pid);
    const di = dates.indexOf(dt);
    if (pi < 0 || di < 0) continue;
    let m = 0;
    for (const id of project.locks[key] ? project.locks[key].split('+') : []) m |= 1 << sIdx.get(id);
    lock[pi][di] = m;
  }
  return {
    dates,
    D,
    S: shifts.length,
    shifts,
    need,
    people,
    skillReq,
    lock,
    perDay: r.maxPerDay.on ? r.maxPerDay.value : null,
    restMin: r.minRest.on ? r.minRest.hours * 60 : 0,
    noOver: r.noOverstaff.on
  };
}

function popc(m) {
  let c = 0;
  for (; m; m &= m - 1) c++;
  return c;
}

/**
 * 逐条检查硬约束。masks[p * D + d] 为班次位掩码。
 * active = null 表示全部约束生效，否则只检查 active 里的约束组（组 ID 与诊断一致）；同一人时间重叠是物理约束，总是检查。
 * @returns {string[]} 违反的约束组 ID（重叠记为 overlap）
 */
function check(F, masks, active) {
  const on = (id) => !active || active.has(id);
  const out = [];
  const P = F.people.length;
  for (let p = 0; p < P; p++) {
    const per = F.people[p];
    const items = [];
    let total = 0;
    let nights = 0;
    let run = 0;
    for (let d = 0; d < F.D; d++) {
      const m = masks[p * F.D + d];
      const dt = F.dates[d];
      if (F.lock[p][d] >= 0 && F.lock[p][d] !== m && on('lock:' + per.id + ':' + dt))
        out.push('lock:' + per.id + ':' + dt);
      if (!m) {
        run = 0;
        continue;
      }
      run++;
      if (per.consec !== null && run > per.consec && on('consec:' + per.id)) out.push('consec:' + per.id);
      if (per.leave.has(dt) && on('leave:' + per.id + ':' + dt)) out.push('leave:' + per.id + ':' + dt);
      if (F.perDay !== null && popc(m) > F.perDay && on('rule:maxPerDay')) out.push('rule:maxPerDay');
      for (let s = 0; s < F.S; s++) {
        if (!(m & (1 << s))) continue;
        total++;
        if (F.shifts[s].night) {
          nights++;
          if (per.dayOnly && on('dayOnly:' + per.id)) out.push('dayOnly:' + per.id);
        }
        items.push({ a: d * DAY + F.shifts[s].a, b: d * DAY + F.shifts[s].b });
      }
    }
    // 同一人的任意两个班：不能重叠；休息规则开启时，前一班结束到后一班开始至少 N 小时（跨天、跨零点都按真实时间）
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const x = items[i];
        const y = items[j];
        if (x.a < y.b && y.a < x.b) out.push('overlap');
        else if (F.restMin > 0 && on('rule:minRest') && (y.a >= x.b ? y.a - x.b : x.a - y.b) < F.restMin)
          out.push('rule:minRest');
      }
    }
    if (per.nights !== null && nights > per.nights && on('nights:' + per.id)) out.push('nights:' + per.id);
    if (per.max !== null && total > per.max && on('maxShifts:' + per.id)) out.push('maxShifts:' + per.id);
    if (per.min > 0 && total < per.min && on('minShifts:' + per.id)) out.push('minShifts:' + per.id);
  }
  for (let d = 0; d < F.D; d++) {
    for (let s = 0; s < F.S; s++) {
      const who = [];
      for (let p = 0; p < P; p++) if (masks[p * F.D + d] & (1 << s)) who.push(p);
      const id = 'demand:' + F.dates[d] + ':' + F.shifts[s].id;
      if (who.length < F.need[d][s] && on(id)) out.push(id);
      if (F.noOver && who.length > F.need[d][s] && on('rule:noOverstaff')) out.push('rule:noOverstaff');
      for (const q of F.skillReq[d][s]) {
        const have = who.filter((p) => F.people[p].skills.has(q.skill)).length;
        if (have < q.min && on(q.id)) out.push(q.id);
      }
    }
  }
  return out;
}

/** 求解器输出的 rows（{人员ID: ['s1+s2', '', …]}）→ 位掩码 */
function rowsToMasks(F, project, rows) {
  const sIdx = new Map(F.shifts.map((s, i) => [s.id, i]));
  const masks = new Uint16Array(project.people.length * F.D);
  project.people.forEach((p, pi) => {
    const row = Object.prototype.hasOwnProperty.call(rows, p.id) ? rows[p.id] : [];
    for (let d = 0; d < F.D; d++) {
      for (const id of row[d] ? row[d].split('+') : []) {
        assert.ok(sIdx.has(id), '输出里有未知班次 / unknown shift in output: ' + id);
        masks[pi * F.D + d] |= 1 << sIdx.get(id);
      }
    }
  });
  return masks;
}

// ---------- 暴力搜索 ----------

/**
 * 穷举全部排法（逐天：先列出当天所有满足需求 / 技能的「人 → 班次」组合，再按天深度优先）。
 * 只做必然正确的剪枝：单格局部过滤、跨天重叠 / 休息、连续天数与上限的单调检查、最少班次的剩余容量；
 * 找到的解再用 check() 整体复核。
 * @returns {{feasible: boolean, skipped: boolean}} skipped = 超过结点上限，判断不了
 */
function brute(F, active, nodeLimit) {
  const on = (id) => !active || active.has(id);
  const P = F.people.length;
  const D = F.D;
  const S = F.S;
  const restOn = F.restMin > 0 && on('rule:minRest');
  // conf[delta][a][b]：第 0 天上 a 班、第 delta 天上 b 班是否冲突
  const conf = [];
  for (let delta = 0; delta <= 5; delta++) {
    conf.push([]);
    for (let a = 0; a < S; a++) {
      conf[delta].push([]);
      for (let b = 0; b < S; b++) {
        const x1 = F.shifts[a].a;
        const x2 = F.shifts[a].b;
        const y1 = delta * DAY + F.shifts[b].a;
        const y2 = delta * DAY + F.shifts[b].b;
        let c = false;
        if (!(delta === 0 && a === b)) {
          if (x1 < y2 && y1 < x2) c = true;
          else if (restOn) c = (y1 >= x2 ? y1 - x2 : x1 - y2) < F.restMin;
        }
        conf[delta][a].push(c);
      }
    }
  }
  const nightBits = F.shifts.reduce((m, s, i) => (s.night ? m | (1 << i) : m), 0);
  const allowed = [];
  for (let p = 0; p < P; p++) {
    const per = F.people[p];
    allowed.push([]);
    for (let d = 0; d < D; d++) {
      const dt = F.dates[d];
      const list = [];
      for (let m = 0; m < 1 << S; m++) {
        if (F.lock[p][d] >= 0 && on('lock:' + per.id + ':' + dt) && m !== F.lock[p][d]) continue;
        if (m) {
          if (per.leave.has(dt) && on('leave:' + per.id + ':' + dt)) continue;
          if (per.dayOnly && m & nightBits && on('dayOnly:' + per.id)) continue;
          if (F.perDay !== null && popc(m) > F.perDay && on('rule:maxPerDay')) continue;
          let bad = false;
          for (let a = 0; a < S; a++)
            for (let b = a + 1; b < S; b++) if (m & (1 << a) && m & (1 << b) && conf[0][a][b]) bad = true;
          if (bad) continue;
        }
        list.push(m);
      }
      allowed[p].push(list);
    }
  }
  const cols = [];
  for (let d = 0; d < D; d++) {
    const dt = F.dates[d];
    const list = [];
    const cur = new Array(P);
    const rec = (p) => {
      if (p === P) {
        for (let s = 0; s < S; s++) {
          let n = 0;
          for (let q = 0; q < P; q++) if (cur[q] & (1 << s)) n++;
          if (n < F.need[d][s] && on('demand:' + dt + ':' + F.shifts[s].id)) return;
          if (F.noOver && n > F.need[d][s] && on('rule:noOverstaff')) return;
          for (const req of F.skillReq[d][s]) {
            if (!on(req.id)) continue;
            let h = 0;
            for (let q = 0; q < P; q++) if (cur[q] & (1 << s) && F.people[q].skills.has(req.skill)) h++;
            if (h < req.min) return;
          }
        }
        list.push(cur.slice());
        return;
      }
      for (const m of allowed[p][d]) {
        cur[p] = m;
        rec(p + 1);
      }
    };
    rec(0);
    cols.push(list);
  }
  const lim = F.people.map((per) => ({
    min: per.min > 0 && on('minShifts:' + per.id) ? per.min : 0,
    max: per.max !== null && on('maxShifts:' + per.id) ? per.max : Infinity,
    consec: per.consec !== null && on('consec:' + per.id) ? per.consec : Infinity,
    nights: per.nights !== null && on('nights:' + per.id) ? per.nights : Infinity
  }));
  const masks = new Uint16Array(P * D);
  const total = new Int32Array(P);
  const nights = new Int32Array(P);
  const run = new Int32Array(P);
  let nodes = 0;
  let found = false;
  let skipped = false;
  const dfs = (d) => {
    if (found || skipped) return;
    if (++nodes > nodeLimit) {
      skipped = true;
      return;
    }
    if (d === D) {
      for (let p = 0; p < P; p++) if (total[p] < lim[p].min) return;
      const v = check(F, masks, active);
      assert.deepEqual(v, [], '暴力搜索的解没通过复核 / brute-force schedule failed the re-check');
      found = true;
      return;
    }
    for (const col of cols[d]) {
      let ok = true;
      const saved = [];
      for (let p = 0; p < P && ok; p++) {
        const m = col[p];
        saved.push([total[p], nights[p], run[p]]);
        if (m) {
          for (let delta = 1; delta <= 5 && d - delta >= 0 && ok; delta++) {
            const pm = masks[p * D + d - delta];
            for (let a = 0; a < S && ok; a++) {
              if (!(pm & (1 << a))) continue;
              for (let b = 0; b < S && ok; b++) if (m & (1 << b) && conf[delta][a][b]) ok = false;
            }
          }
          total[p] += popc(m);
          nights[p] += popc(m & nightBits);
          run[p] += 1;
          if (total[p] > lim[p].max || nights[p] > lim[p].nights || run[p] > lim[p].consec) ok = false;
        } else run[p] = 0;
        if (ok && total[p] + (D - d - 1) * S < lim[p].min) ok = false;
        masks[p * D + d] = m;
      }
      if (ok) dfs(d + 1);
      for (let p = 0; p < saved.length; p++) {
        total[p] = saved[p][0];
        nights[p] = saved[p][1];
        run[p] = saved[p][2];
        masks[p * D + d] = 0;
      }
      if (found || skipped) return;
    }
  };
  dfs(0);
  return { feasible: found, skipped: skipped && !found };
}

// ---------- 固定种子的随机小项目（7 天，界面允许的最短周期） ----------

function rng(seed) {
  let x = (seed * 2654435761 + 12345) >>> 0 || 0x9e3779b9;
  const next = () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 4294967296;
  };
  for (let i = 0; i < 8; i++) next();
  return {
    int: (n) => Math.floor(next() * n),
    pick: (a) => a[Math.floor(next() * a.length)],
    chance: (p) => next() < p
  };
}

const TIMES = [
  ['07:00', '15:00'],
  ['15:00', '23:00'],
  ['23:00', '07:00'],
  ['22:00', '06:00'],
  ['08:00', '20:00'],
  ['20:00', '08:00'],
  ['12:00', '24:00'],
  ['08:00', '08:00'],
  ['22:00', '02:00'],
  ['02:00', '06:00']
];
const STARTS = ['2028-02-26', '2027-12-28', '2027-02-25', '2027-01-29'];
const NAMES = ['张三', '李四', '王五'];

function randomProject(seed) {
  const R = rng(seed);
  const P = 1 + R.int(3);
  const S = 1 + R.int(2);
  const start = R.pick(STARTS);
  const dates = dateList(start, 7);
  const shifts = [];
  for (let i = 0; i < S; i++) {
    let t;
    do t = R.pick(TIMES);
    while (shifts.some((s) => s.start === t[0] && s.end === t[1]));
    shifts.push({ id: 's' + (i + 1), name: '班' + (i + 1), start: t[0], end: t[1], night: 'auto' });
  }
  const skills = R.chance(0.4) ? [{ id: 'k1', name: '证一' }] : [];
  const dm = () => {
    const o = {};
    for (const s of shifts) o[s.id] = R.chance(0.3) ? 0 : 1 + R.int(Math.min(2, P));
    return o;
  };
  const people = NAMES.slice(0, P).map((name, i) => ({
    id: 'p' + (i + 1),
    name,
    skills: skills.length && R.chance(0.5) ? ['k1'] : [],
    minShifts: R.chance(0.15) ? R.int(5) : null,
    maxShifts: R.chance(0.2) ? 1 + R.int(6) : null,
    maxConsecutive: R.chance(0.2) ? 2 + R.int(3) : null,
    maxNights: R.chance(0.2) ? R.int(4) : null,
    dayOnly: R.chance(0.15),
    leave: R.chance(0.4) ? [R.pick(dates)] : []
  }));
  const rules = M.clone(M.DEFAULT_RULES);
  rules.maxPerDay = { on: true, value: R.chance(0.7) ? 1 : 2 };
  rules.minRest = { on: R.chance(0.8), hours: R.pick([8, 11, 12, 16]) };
  rules.maxConsecutive = { on: R.chance(0.6), days: 3 + R.int(4) };
  rules.noOverstaff = { on: R.chance(0.7) };
  const skillRules = skills.length
    ? [{ id: 'r1', shiftId: R.chance(0.5) ? '*' : 's1', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] }]
    : [];
  const locks = {};
  if (R.chance(0.4)) locks[R.pick(people).id + '|' + R.pick(dates)] = R.chance(0.3) ? '' : R.pick(shifts).id;
  // 「被强制的锁定格」：某天除一人外都请假，再把这个人当天锁定为一个班（缺陷 B8-01 的形状）
  if (P >= 2 && R.chance(0.3)) {
    const dt = R.pick(dates);
    const keep = R.int(P);
    people.forEach((pp, i) => {
      if (i !== keep && !pp.leave.includes(dt)) pp.leave.push(dt);
    });
    locks[people[keep].id + '|' + dt] = R.pick(shifts).id;
  }
  return M.normalizeProject({
    meta: { name: '随机 ' + seed },
    period: { start, days: 7, weekendDays: [0, 6], holidays: [] },
    skills,
    shifts,
    people,
    demand: { defaults: { workday: dm(), weekend: dm(), holiday: dm() }, overrides: {}, skillRules },
    rules,
    solver: { seed: 1 + R.int(1000), timeLimitSec: 20, effort: 'quick' },
    locks
  });
}

// ---------- 小工具 ----------

function solve(project, opts) {
  return Solver.runSync(Solver.solve(project, Object.assign({ effort: 'quick' }, opts || {})));
}

function diagnose(project) {
  return Solver.runSync(Dg.diagnose(project, { timeLimitMs: 20000 }));
}

function person(id, name, extra) {
  return Object.assign({ id, name }, extra || {});
}

/** 7 天、按天类型同一需求的小项目 */
function project7(o) {
  const dem = {};
  o.shifts.forEach((s, i) => (dem[s.id] = o.demand[i]));
  const rules = M.clone(M.DEFAULT_RULES);
  for (const k of Object.keys(o.rules || {})) rules[k] = Object.assign({}, rules[k], o.rules[k]);
  return M.normalizeProject({
    meta: { name: '复核用例' },
    period: { start: '2027-03-01', days: 7, weekendDays: [0, 6], holidays: [] },
    skills: o.skills || [],
    shifts: o.shifts,
    people: o.people,
    demand: { defaults: { workday: dem, weekend: dem, holiday: dem }, overrides: {}, skillRules: o.skillRules || [] },
    rules,
    solver: { seed: 1, timeLimitSec: 20, effort: 'quick' },
    locks: o.locks || {}
  });
}

const EARLY = { id: 's1', name: '早班', start: '07:00', end: '15:00' };
const NIGHT = { id: 's3', name: '夜班', start: '23:00', end: '07:00' };

function assertSolvedAndValid(project, label) {
  const res = solve(project);
  assert.equal(res.status, 'ok', label + '：求解状态 / solve status ' + res.status + ' ' + (res.proof || ''));
  const F = facts(project);
  assert.deepEqual(check(F, rowsToMasks(F, project, res.rows), null), [], label + '：违反硬约束 / hard rule broken');
  return res;
}

// ---------- 缺陷回归 ----------

test('求解：锁定格已被约束传播强制指派时仍能排出 / solver: a locked cell already forced by propagation still solves', () => {
  // 张三 3 日请假，当天只有李四能上；再把李四 3 日锁定为早班（「锁定后重排」的正常操作）
  const p = project7({
    shifts: [EARLY],
    demand: [1],
    people: [person('p1', '张三', { leave: ['2027-03-03'] }), person('p2', '李四')],
    locks: { 'p2|2027-03-03': 's1' }
  });
  assert.equal(brute(facts(p), null, 1e6).feasible, true, '暴力搜索应找到解 / brute force finds a schedule');
  const res = assertSolvedAndValid(p, '锁定格 / locked cell');
  assert.equal(res.rows.p2[2], 's1');
  // 诊断不能再给出「已验证的极小冲突集」
  const dg = diagnose(p);
  assert.equal(dg.status, 'feasible');
  assert.equal(dg.mus, null);
});

test('诊断：允许一天两班时，一人同日两个夜班不算夜班总量不足 / diagnosis: two night shifts a day for one person are not reported as a night shortage', () => {
  // 前半夜 22:00-02:00 + 后半夜 02:00-06:00，每天各 1 人；允许每天 2 个班、关闭最短休息：张三一人每天两个都上完全合法
  const p = project7({
    shifts: [
      { id: 'n1', name: '前半夜', start: '22:00', end: '02:00' },
      { id: 'n2', name: '后半夜', start: '02:00', end: '06:00' }
    ],
    demand: [1, 1],
    people: [person('p1', '张三')],
    rules: { maxPerDay: { value: 2 }, minRest: { on: false }, maxConsecutive: { on: false } }
  });
  assert.equal(brute(facts(p), null, 1e6).feasible, true);
  assertSolvedAndValid(p, '两个半夜班 / split night');
  assert.deepEqual(
    Dg.necessaryChecks(p).map((c) => c.type),
    [],
    '必要条件检查不能在可解的项目上报冲突 / a necessary check fired on a solvable project'
  );
  assert.equal(diagnose(p).status, 'feasible');
});

test('诊断：总量、夜班总量、连续天数窗口、个人上限检查列出的约束本身就冲突 / diagnosis: the constraints listed by total, night, window and personal-cap checks conflict on their own', () => {
  // 张三最多 3 个班；李四请假 4 天 → 7 天只能覆盖 6 人次（需要 7）
  const a = project7({
    shifts: [EARLY],
    demand: [1],
    people: [
      person('p1', '张三', { maxShifts: 3 }),
      person('p2', '李四', { leave: ['2027-03-02', '2027-03-03', '2027-03-04', '2027-03-05'] })
    ]
  });
  // 只有夜班，每天 1 人；两人各最多 3 个班 → 夜班最多 6 人次
  const b = project7({
    shifts: [EARLY, NIGHT],
    demand: [0, 1],
    people: [person('p1', '张三', { maxShifts: 3 }), person('p2', '李四', { maxShifts: 3 })]
  });
  // 每天最多 2 个班、三个短班：张三最少 13 个班，但连续 6 天 × 每天 2 班 = 12
  const c3 = project7({
    shifts: [
      { id: 'a1', name: '上午', start: '08:00', end: '10:00' },
      { id: 'a2', name: '中午', start: '12:00', end: '14:00' },
      { id: 'a3', name: '下午', start: '16:00', end: '18:00' }
    ],
    demand: [0, 0, 0],
    people: [person('p1', '张三', { minShifts: 13 })],
    rules: { maxPerDay: { value: 2 }, minRest: { on: false }, noOverstaff: { on: false } }
  });
  const seen = new Set();
  for (const p of [a, b, c3]) {
    const F = facts(p);
    for (const c of Dg.necessaryChecks(p)) {
      if (!['totalShort', 'nightShort', 'windowShort', 'personCap'].includes(c.type)) continue;
      seen.add(c.type);
      const r = brute(F, new Set(c.groups), 1e6);
      assert.equal(r.skipped, false);
      assert.equal(
        r.feasible,
        false,
        c.type +
          ' 列出的约束单独可以满足，缺了真正限制容量的约束 / listed constraints do not conflict: ' +
          c.groups.join(' ')
      );
    }
  }
  assert.deepEqual([...seen].sort(), ['nightShort', 'personCap', 'totalShort', 'windowShort']);
});

test('诊断：同一技能有两条规则时，「不再要求该技能」的建议两条都免掉 / diagnosis: "drop the skill requirement" covers every rule for that skill', () => {
  // 早班每天 2 人，两条规则都要求 2 名持证人（一条针对所有班次，一条只针对早班），但只有张三持证
  const p = project7({
    shifts: [EARLY],
    demand: [2],
    skills: [{ id: 'k1', name: '消防证' }],
    skillRules: [
      { id: 'r1', shiftId: '*', skillId: 'k1', min: 2, scope: 'all', exceptDates: [] },
      { id: 'r2', shiftId: 's1', skillId: 'k1', min: 2, scope: 'all', exceptDates: [] }
    ],
    people: [person('p1', '张三', { skills: ['k1'] }), person('p2', '李四'), person('p3', '王五')]
  });
  const c = Dg.necessaryChecks(p).find((x) => x.type === 'skillShort' && x.params.date === '2027-03-01');
  assert.ok(c, '应报持证人不足 / skill shortage expected');
  const s = c.suggestions.find((x) => x.type === 'skillExcept');
  assert.ok(s);
  const q = Dg.applyPatches(p, s.patches);
  assert.deepEqual(
    M.skillReqsFor(q, '2027-03-01', 's1').filter((x) => x.skillId === 'k1'),
    [],
    '应用后当天早班仍要求该技能 / the requirement is still there after applying'
  );
  assert.ok(
    !Dg.necessaryChecks(q).some((x) => x.type === 'skillShort' && x.params.date === '2027-03-01'),
    '同一条检查不应再出现 / the same check should be gone'
  );
});

test('诊断：补不上缺口的建议不给出（放开只上白班、只降一个班的需求）/ diagnosis: suggestions that cannot close the gap are not offered (allow nights, lower one shift)', () => {
  // 夜班每天 1 人（7 人次）；李四夜班上限 3；张三只上白班且最多 2 个班 → 放开也只有 5 人次
  const night = project7({
    shifts: [EARLY, NIGHT],
    demand: [0, 1],
    people: [person('p1', '张三', { dayOnly: true, maxShifts: 2 }), person('p2', '李四', { maxNights: 3 })]
  });
  // 3 日三个班各要 1 人，张三、李四都请假，只剩王五：缺 2 人，只把一个班从 1 降到 0 补不上
  const day = project7({
    shifts: [EARLY, { id: 's2', name: '中班', start: '15:00', end: '23:00' }, NIGHT],
    demand: [1, 1, 1],
    people: [
      person('p1', '张三', { leave: ['2027-03-03'] }),
      person('p2', '李四', { leave: ['2027-03-03'] }),
      person('p3', '王五')
    ]
  });
  const key = (c) => c.type + '|' + (c.params.date || '');
  let n = 0;
  for (const [p, type] of [
    [night, 'nightShort'],
    [day, 'dayShort']
  ]) {
    const c = Dg.necessaryChecks(p).find((x) => x.type === type);
    assert.ok(c, '应报 / expected ' + type);
    for (const s of c.suggestions) {
      n++;
      const q = Dg.applyPatches(p, s.patches);
      assert.ok(
        !Dg.necessaryChecks(q).some((x) => key(x) === key(c)),
        type +
          ' 的建议 ' +
          s.type +
          ' 应用后同一条冲突仍在，不能标成「能解除这组冲突」/ suggestion leaves the same conflict'
      );
    }
  }
  assert.ok(n >= 2, '每条检查至少还应有一条有用的建议 / each check should keep a useful suggestion');
});

test('导入：原型链上的名字和数字不能当 ID，排班结果不丢人 / import: prototype names and numbers are not accepted as ids, no row is lost', () => {
  const raw = {
    period: { start: '2027-03-01', days: 7 },
    shifts: [EARLY, { id: 'constructor', name: '中班', start: '15:00', end: '23:00' }],
    people: [person('__proto__', '张三'), person(5, '李四'), person('p3', '王五')],
    demand: { defaults: { workday: { s1: 1 }, weekend: { s1: 1 }, holiday: { s1: 1 } } },
    locks: { '5|2027-03-02': 's1' }
  };
  const r = IO.parseProject(JSON.stringify(raw));
  assert.equal(r.ok, true);
  const p = r.project;
  for (const x of p.people.concat(p.shifts)) {
    assert.equal(typeof x.id, 'string', 'ID 应为字符串 / id must be a string: ' + x.id);
    assert.ok(!(x.id in Object.prototype), '原型链上的名字被当成 ID / prototype name used as id: ' + x.id);
  }
  assert.equal(p.locks['5|2027-03-02'], 's1', '数字 ID 的锁定格丢了 / lock of numeric id lost');
  const res = solve(p);
  assert.equal(res.status, 'ok');
  const rows = JSON.parse(JSON.stringify(res.rows));
  assert.deepEqual(Object.keys(rows).sort(), p.people.map((x) => x.id).sort(), '有人的排班行丢了 / a row was lost');
  assert.equal(rows['5'][1], 's1');
});

const cli = path.join(__dirname, '..', 'cli.js');

test('命令行：输出文件写不进去时给出明确错误、退出码 1、不打印调用栈 / cli: an unwritable output gives a clear error, exit 1 and no stack trace', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-r4-'));
  try {
    const missing = path.join(tmp, 'no-such-dir', 'result.json');
    for (const args of [
      ['--out', missing],
      ['--quiet', '--csv', missing],
      ['--quiet', '--xlsx', missing],
      ['--out', tmp]
    ]) {
      const r = spawnSync(process.execPath, [cli, '--sample', 'security-12', '--effort', 'quick'].concat(args), {
        encoding: 'utf8',
        timeout: 120000
      });
      assert.equal(r.status, 1, args.join(' ') + ' 退出码 / exit code');
      assert.match(r.stderr, /error: /);
      assert.doesNotMatch(r.stderr, /\n\s+at /, '不应打印调用栈 / no stack trace');
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('命令行：时限内没排出来时摘要说明真实状态，不写成「排不出来」/ cli: a time-limit stop is summarized with its real status', () => {
  // 31 天每晚要 1 名领班，只有张三、李四持证且夜班上限各 15 → 无解，但必要条件检查看不出来，搜索只能到时限停下
  const p = M.normalizeProject({
    meta: { name: '时限用例' },
    period: { start: '2027-01-01', days: 31 },
    skills: [{ id: 'k1', name: '领班' }],
    shifts: [
      { id: 's1', name: '白班', start: '07:00', end: '19:00' },
      { id: 's2', name: '夜班', start: '19:00', end: '07:00' }
    ],
    people: [
      person('p1', '张三', { skills: ['k1'], maxNights: 15 }),
      person('p2', '李四', { skills: ['k1'], maxNights: 15 }),
      person('p3', '王五'),
      person('p4', '赵六'),
      person('p5', '钱七'),
      person('p6', '孙八')
    ],
    demand: {
      defaults: { workday: { s1: 1, s2: 1 }, weekend: { s1: 1, s2: 1 }, holiday: { s1: 1, s2: 1 } },
      skillRules: [{ id: 'r1', shiftId: 's2', skillId: 'k1', min: 1 }]
    }
  });
  assert.deepEqual(Dg.necessaryChecks(p), []);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-r4-'));
  try {
    const file = path.join(tmp, 'project.json');
    fs.writeFileSync(file, IO.exportProject(p));
    const r = spawnSync(
      process.execPath,
      [cli, file, '--time-limit', '0.05', '--diagnose-time', '20', '--lang', 'en'],
      {
        encoding: 'utf8',
        timeout: 120000
      }
    );
    assert.equal(r.status, 2);
    const out = JSON.parse(r.stdout);
    assert.equal(out.status, 'unknown', '时限停下不能报成无解 / a time-limit stop is not "infeasible"');
    assert.ok(['feasible', 'unknown'].includes(out.diagnosis.status), out.diagnosis.status);
    const line = {
      feasible: /A valid roster was found during diagnosis/,
      unknown: /infeasibility could not be proven/
    }[out.diagnosis.status];
    assert.match(r.stderr, line);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

// ---------- 交叉验证（固定种子） ----------

test('交叉验证：固定种子的 7 天小项目，求解器 / 诊断 / 建议与独立校验器和暴力搜索一致 / cross-check: solver, diagnosis and suggestions agree with an independent checker and brute force', () => {
  const t0 = Date.now();
  const st = { used: 0, feasible: 0, infeasible: 0, mus: 0, sugg: 0 };
  const LIMIT = 2e5;
  for (let seed = 1; seed <= 60; seed++) {
    const p = randomProject(seed);
    const F = facts(p);
    const bf = brute(F, null, LIMIT);
    if (bf.skipped) continue;
    st.used++;
    const tag = 'seed ' + seed + ': ';
    const res = solve(p);
    assert.equal(res.status, bf.feasible ? 'ok' : 'infeasible', tag + '求解状态与暴力搜索不一致 / status disagrees');
    if (bf.feasible) {
      st.feasible++;
      assert.deepEqual(check(F, rowsToMasks(F, p, res.rows), null), [], tag + '违反硬约束 / hard rule broken');
      assert.deepEqual(
        Dg.necessaryChecks(p),
        [],
        tag + '可解项目上报了必要条件冲突 / necessary check on a solvable project'
      );
      continue;
    }
    st.infeasible++;
    const dg = diagnose(p);
    assert.equal(dg.status, 'conflict', tag);
    if (dg.mus) {
      st.mus++;
      const X = dg.mus.groups;
      assert.equal(brute(F, new Set(X), LIMIT).feasible, false, tag + '冲突集本身可解 / conflict set is solvable');
      if (dg.mus.minimal === 'verified') {
        for (const c of X) {
          const r = brute(F, new Set(X.filter((x) => x !== c)), LIMIT);
          if (!r.skipped) assert.equal(r.feasible, true, tag + '冲突集不是极小的 / not minimal: ' + c);
        }
      }
    }
    const suggestions = dg.checks.flatMap((c) => c.suggestions).concat(dg.mus ? dg.mus.suggestions : []);
    for (const s of suggestions) {
      if (s.effect !== 'feasible' && s.effect !== 'stillInfeasible') continue;
      const r = brute(facts(Dg.applyPatches(p, s.patches)), null, LIMIT);
      if (r.skipped) continue;
      st.sugg++;
      assert.equal(r.feasible, s.effect === 'feasible', tag + '建议的验证结果不对 / wrong suggestion effect ' + s.type);
    }
  }
  const ms = Date.now() - t0;
  assert.ok(st.used >= 50 && st.feasible >= 5 && st.infeasible >= 20, JSON.stringify(st));
  console.log('# r4 cross-check: ' + JSON.stringify(st) + ' in ' + ms + ' ms');
});
