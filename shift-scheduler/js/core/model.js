/* 项目数据结构：默认值、规范化、校验、编译成求解用的数值实例（纯逻辑，UMD）
 *
 * 项目（project）是界面、存储、导入导出、命令行共用的 JSON 结构；
 * 实例（instance）是求解器、校验器、诊断用的紧凑数值结构，由 compile() 从项目生成。
 * 诊断时通过 compile(project, { disabled }) 关掉某些「约束组」，得到放宽后的实例。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./time.js'));
  else root.ShiftModel = factory(root.ShiftTime);
})(typeof self !== 'undefined' ? self : this, function (T) {
  'use strict';

  const FORMAT = 'shift-scheduler-project';
  const SCHEMA_VERSION = 1;

  const LIMITS = {
    minDays: 7,
    maxDays: 62,
    maxPeople: 100,
    maxShifts: 12,
    maxSkills: 24,
    maxSkillRules: 40,
    maxPlans: 5,
    maxDemand: 99,
    maxRestHours: 48,
    maxPerDay: 4,
    maxWeight: 10,
    nameLen: 40,
    titleLen: 60,
    noteLen: 500
  };

  const PALETTE = ['#3b82f6', '#f59e0b', '#8b5cf6', '#10b981', '#ef4444', '#06b6d4', '#ec4899', '#84cc16'];

  const DAY_TYPES = ['workday', 'weekend', 'holiday'];
  const SKILL_SCOPES = ['all', 'workday', 'weekend', 'holiday'];
  const EFFORTS = { quick: 120, standard: 450, thorough: 1500 };

  const DEFAULT_RULES = {
    maxPerDay: { on: true, value: 1 },
    minRest: { on: true, hours: 12 },
    maxConsecutive: { on: true, days: 6 },
    maxNights: { on: true, value: null },
    shiftBounds: { on: true, min: null, max: null },
    leave: { on: true },
    dayOnly: { on: true },
    skills: { on: true },
    noOverstaff: { on: true }
  };

  const DEFAULT_WEIGHTS = {
    fairShifts: 6,
    fairNights: 5,
    fairWeekends: 4,
    preferences: 5,
    fragmented: 3,
    restBlocks: 3,
    overstaff: 5
  };

  const DEFAULT_SOLVER = { seed: 42, timeLimitSec: 20, effort: 'standard' };

  // 新建空白项目时的默认班次（按界面语言给名字）
  const DEFAULT_SHIFT_NAMES = {
    'zh-CN': [
      ['早班', '早', '白班'],
      ['中班', '中', '白班'],
      ['夜班', '夜', '夜班']
    ],
    en: [
      ['Early', 'E', 'Day'],
      ['Late', 'L', 'Day'],
      ['Night', 'N', 'Night']
    ]
  };

  const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

  let idCounter = 0;
  /** 生成本地唯一 ID（只用于新建条目；示例数据里的 ID 是固定的，保证可复现） */
  function uid(prefix) {
    idCounter = (idCounter + 1) % 1679616;
    return (
      prefix +
      Date.now().toString(36).slice(-5) +
      idCounter.toString(36) +
      Math.floor(Math.random() * 1296)
        .toString(36)
        .padStart(2, '0')
    );
  }

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  /**
   * 条目 ID 统一成字符串（手写文件里的数字 ID 也能和锁定格、方案里的字符串键对上）；
   * 不接受 Object.prototype 上已有的名字（__proto__、constructor、toString…）：这些 ID 会被当成对象键，读写会落到原型链上。
   * @returns {string|null} 不合法时返回 null
   */
  function cleanId(v) {
    if (typeof v !== 'string' && typeof v !== 'number') return null;
    const s = String(v);
    return ID_RE.test(s) && !(s in Object.prototype) ? s : null;
  }

  /** 把控制字符（换行、制表符、NUL 等）换成空格：名称类字段只允许单行可见文字 */
  function stripControl(s) {
    let out = '';
    for (const ch of s) {
      const c = ch.charCodeAt(0);
      out += c < 32 || c === 127 ? ' ' : ch;
    }
    return out;
  }

  function str(v, max, fallback) {
    if (typeof v !== 'string' && typeof v !== 'number') return fallback === undefined ? '' : fallback;
    return stripControl(String(v)).trim().slice(0, max);
  }

  /** 数字规范化：非数字返回 fallback；allowNull 时空值返回 null */
  function num(v, min, max, fallback, allowNull) {
    if (allowNull && (v === null || v === undefined || v === '')) return null;
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return allowNull ? null : fallback;
    return Math.min(max, Math.max(min, n));
  }

  function int(v, min, max, fallback, allowNull) {
    const n = num(v, min, max, fallback, allowNull);
    return n === null ? null : Math.round(n);
  }

  function bool(v, fallback) {
    return typeof v === 'boolean' ? v : !!fallback;
  }

  function dateList(v) {
    if (!Array.isArray(v)) return [];
    const set = new Set();
    for (const d of v) if (typeof d === 'string' && T.isValidDate(d)) set.add(d);
    return [...set].sort();
  }

  function idList(v, allowed) {
    if (!Array.isArray(v)) return [];
    const out = [];
    for (const x of v) if (typeof x === 'string' && allowed.has(x) && !out.includes(x)) out.push(x);
    return out;
  }

  function firstDayOfNextMonth() {
    const t = T.today();
    const p = T.dateParts(t);
    const y = p.m === 12 ? p.y + 1 : p.y;
    const m = p.m === 12 ? 1 : p.m + 1;
    return y + '-' + String(m).padStart(2, '0') + '-01';
  }

  function daysInMonth(date) {
    const p = T.dateParts(date);
    return new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
  }

  /**
   * 新建空白项目。
   * @param {{lang?: string, start?: string, days?: number}} [opts]
   */
  function createProject(opts) {
    const o = opts || {};
    const lang = o.lang === 'en' ? 'en' : 'zh-CN';
    const start = o.start && T.isValidDate(o.start) ? o.start : firstDayOfNextMonth();
    const days = o.days || daysInMonth(start);
    const names = DEFAULT_SHIFT_NAMES[lang];
    const times = [
      ['07:00', '15:00'],
      ['15:00', '23:00'],
      ['23:00', '07:00']
    ];
    const shifts = names.map((n, i) => ({
      id: 's' + (i + 1),
      name: n[0],
      code: n[1],
      color: PALETTE[i],
      start: times[i][0],
      end: times[i][1],
      night: 'auto',
      category: n[2]
    }));
    return normalizeProject({
      format: FORMAT,
      version: SCHEMA_VERSION,
      meta: { name: lang === 'en' ? 'My roster' : '我的排班', org: '', note: '' },
      period: { start, days, weekendDays: [0, 6], holidays: [] },
      skills: [],
      shifts,
      people: [],
      demand: {
        defaults: {
          workday: { s1: 2, s2: 2, s3: 1 },
          weekend: { s1: 2, s2: 2, s3: 1 },
          holiday: { s1: 2, s2: 2, s3: 1 }
        },
        overrides: {},
        skillRules: []
      },
      rules: clone(DEFAULT_RULES),
      weights: clone(DEFAULT_WEIGHTS),
      solver: clone(DEFAULT_SOLVER),
      locks: {},
      plans: [],
      activePlanId: null
    });
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function normalizeRules(r) {
    const src = isObj(r) ? r : {};
    const g = (k) => (isObj(src[k]) ? src[k] : {});
    return {
      maxPerDay: { on: bool(g('maxPerDay').on, true), value: int(g('maxPerDay').value, 1, LIMITS.maxPerDay, 1) },
      minRest: {
        on: bool(g('minRest').on, true),
        hours: Math.round(num(g('minRest').hours, 0, LIMITS.maxRestHours, 12) * 2) / 2
      },
      maxConsecutive: {
        on: bool(g('maxConsecutive').on, true),
        days: int(g('maxConsecutive').days, 1, LIMITS.maxDays, 6)
      },
      maxNights: { on: bool(g('maxNights').on, true), value: int(g('maxNights').value, 0, LIMITS.maxDays, null, true) },
      shiftBounds: {
        on: bool(g('shiftBounds').on, true),
        min: int(g('shiftBounds').min, 0, LIMITS.maxDays * LIMITS.maxPerDay, null, true),
        max: int(g('shiftBounds').max, 0, LIMITS.maxDays * LIMITS.maxPerDay, null, true)
      },
      leave: { on: bool(g('leave').on, true) },
      dayOnly: { on: bool(g('dayOnly').on, true) },
      skills: { on: bool(g('skills').on, true) },
      noOverstaff: { on: bool(g('noOverstaff').on, true) }
    };
  }

  function normalizeWeights(w) {
    const src = isObj(w) ? w : {};
    const out = {};
    for (const k of Object.keys(DEFAULT_WEIGHTS)) out[k] = num(src[k], 0, LIMITS.maxWeight, DEFAULT_WEIGHTS[k]);
    return out;
  }

  function normalizeSolver(s) {
    const src = isObj(s) ? s : {};
    let seed = src.seed;
    if (typeof seed === 'number' && Number.isFinite(seed)) seed = Math.abs(Math.round(seed)) % 1000000000;
    else if (typeof seed === 'string' && seed.trim()) seed = seed.trim().slice(0, 30);
    else seed = DEFAULT_SOLVER.seed;
    return {
      seed,
      timeLimitSec: int(src.timeLimitSec, 1, 600, DEFAULT_SOLVER.timeLimitSec),
      effort: Object.prototype.hasOwnProperty.call(EFFORTS, src.effort) ? src.effort : DEFAULT_SOLVER.effort
    };
  }

  function normalizeDemandMap(m, shiftIds) {
    const out = {};
    const src = isObj(m) ? m : {};
    for (const sid of shiftIds) {
      if (src[sid] !== undefined) out[sid] = int(src[sid], 0, LIMITS.maxDemand, 0);
    }
    return out;
  }

  /**
   * 把任意（可能不完整或来自旧版本的）对象整理成合法项目：补默认值、裁剪范围、去掉无效引用。
   * 不会抛异常；结构性错误（例如根本不是对象）由 validateProjectData 负责报告。
   * @param {object} input
   * @returns {object} 新对象，不修改输入
   */
  function normalizeProject(input) {
    const src = isObj(input) ? input : {};
    const meta = isObj(src.meta) ? src.meta : {};
    const per = isObj(src.period) ? src.period : {};

    // 技能
    const skills = [];
    const skillIds = new Set();
    for (const k of Array.isArray(src.skills) ? src.skills : []) {
      const id = isObj(k) ? cleanId(k.id) : null;
      if (id === null || skillIds.has(id)) continue;
      const name = str(k.name, LIMITS.nameLen);
      if (!name) continue;
      if (skills.length >= LIMITS.maxSkills) break;
      skills.push({ id, name });
      skillIds.add(id);
    }

    // 班次
    const shifts = [];
    const shiftIds = new Set();
    for (const s of Array.isArray(src.shifts) ? src.shifts : []) {
      const id = isObj(s) ? cleanId(s.id) : null;
      if (id === null || shiftIds.has(id)) continue;
      if (shifts.length >= LIMITS.maxShifts) break;
      const name = str(s.name, LIMITS.nameLen) || id;
      const start =
        T.parseTime(s.start) !== null && T.parseTime(s.start) < 1440 ? T.formatTime(T.parseTime(s.start)) : '08:00';
      const endMin = T.parseTime(s.end);
      const end = endMin === null ? '16:00' : endMin === 1440 ? '24:00' : T.formatTime(endMin);
      shifts.push({
        id,
        name,
        code: str(s.code, 3) || Array.from(name)[0] || '?',
        color: COLOR_RE.test(String(s.color)) ? String(s.color).toLowerCase() : PALETTE[shifts.length % PALETTE.length],
        start,
        end,
        night: s.night === 'yes' || s.night === 'no' ? s.night : 'auto',
        category: str(s.category, LIMITS.nameLen)
      });
      shiftIds.add(id);
    }

    // 人员
    const people = [];
    const personIds = new Set();
    const dayCap = LIMITS.maxDays * LIMITS.maxPerDay;
    for (const p of Array.isArray(src.people) ? src.people : []) {
      const id = isObj(p) ? cleanId(p.id) : null;
      if (id === null || personIds.has(id)) continue;
      if (people.length >= LIMITS.maxPeople) break;
      people.push({
        id,
        name: str(p.name, LIMITS.nameLen) || id,
        skills: idList(p.skills, skillIds),
        minShifts: int(p.minShifts, 0, dayCap, null, true),
        maxShifts: int(p.maxShifts, 0, dayCap, null, true),
        maxConsecutive: int(p.maxConsecutive, 1, LIMITS.maxDays, null, true),
        maxNights: int(p.maxNights, 0, LIMITS.maxDays, null, true),
        dayOnly: bool(p.dayOnly, false),
        leave: dateList(p.leave),
        wantShifts: idList(p.wantShifts, shiftIds),
        avoidShifts: idList(p.avoidShifts, shiftIds),
        wantDates: dateList(p.wantDates),
        avoidDates: dateList(p.avoidDates),
        note: str(p.note, LIMITS.noteLen)
      });
      personIds.add(id);
    }

    // 需求
    const dem = isObj(src.demand) ? src.demand : {};
    const defs = isObj(dem.defaults) ? dem.defaults : {};
    const shiftIdList = shifts.map((s) => s.id);
    const defaults = {};
    for (const t of DAY_TYPES) defaults[t] = normalizeDemandMap(defs[t], shiftIdList);
    for (const sid of shiftIdList) {
      for (const t of DAY_TYPES) if (defaults[t][sid] === undefined) defaults[t][sid] = 0;
    }
    const overrides = {};
    if (isObj(dem.overrides)) {
      for (const date of Object.keys(dem.overrides).sort()) {
        if (!T.isValidDate(date)) continue;
        const m = normalizeDemandMap(dem.overrides[date], shiftIdList);
        if (Object.keys(m).length) overrides[date] = m;
      }
    }
    const skillRules = [];
    const ruleIds = new Set();
    for (const r of Array.isArray(dem.skillRules) ? dem.skillRules : []) {
      const id = isObj(r) ? cleanId(r.id) : null;
      if (id === null || ruleIds.has(id)) continue;
      if (!skillIds.has(r.skillId)) continue;
      if (r.shiftId !== '*' && !shiftIds.has(r.shiftId)) continue;
      if (skillRules.length >= LIMITS.maxSkillRules) break;
      skillRules.push({
        id,
        shiftId: r.shiftId,
        skillId: r.skillId,
        min: int(r.min, 1, LIMITS.maxDemand, 1),
        scope: SKILL_SCOPES.includes(r.scope) ? r.scope : 'all',
        exceptDates: dateList(r.exceptDates)
      });
      ruleIds.add(id);
    }

    // 期间
    const start = T.isValidDate(per.start) ? per.start : firstDayOfNextMonth();
    const days = int(per.days, LIMITS.minDays, LIMITS.maxDays, 31);
    let weekendDays = Array.isArray(per.weekendDays)
      ? [...new Set(per.weekendDays.filter((x) => Number.isInteger(x) && x >= 0 && x <= 6))].sort()
      : [0, 6];
    if (!Array.isArray(per.weekendDays)) weekendDays = [0, 6];

    // 锁定格：键为「人员ID|日期」，值为班次 ID 用 + 连接；空串表示锁定为休息
    const locks = {};
    if (isObj(src.locks)) {
      for (const key of Object.keys(src.locks)) {
        const [pid, date] = key.split('|');
        if (!personIds.has(pid) || !T.isValidDate(date)) continue;
        const val = typeof src.locks[key] === 'string' ? src.locks[key] : '';
        const ids = val ? val.split('+').filter((x) => shiftIds.has(x)) : [];
        locks[pid + '|' + date] = sortShiftIds(ids, shifts).join('+');
      }
    }

    // 方案（最近几次求解结果）
    const plans = [];
    for (const pl of Array.isArray(src.plans) ? src.plans : []) {
      const np = normalizePlan(pl, personIds, shiftIds, shifts);
      if (np) plans.push(np);
      if (plans.length >= LIMITS.maxPlans) break;
    }
    const activePlanId = plans.some((p) => p.id === src.activePlanId)
      ? src.activePlanId
      : plans.length
        ? plans[0].id
        : null;

    return {
      format: FORMAT,
      version: SCHEMA_VERSION,
      meta: {
        name: str(meta.name, LIMITS.titleLen),
        org: str(meta.org, LIMITS.titleLen),
        note: str(meta.note, LIMITS.noteLen),
        sampleId: typeof meta.sampleId === 'string' ? str(meta.sampleId, 40) : ''
      },
      period: { start, days, weekendDays, holidays: dateList(per.holidays) },
      skills,
      shifts,
      people,
      demand: { defaults, overrides, skillRules },
      rules: normalizeRules(src.rules),
      weights: normalizeWeights(src.weights),
      solver: normalizeSolver(src.solver),
      locks,
      plans,
      activePlanId
    };
  }

  function sortShiftIds(ids, shifts) {
    const order = new Map(shifts.map((s, i) => [s.id, i]));
    return [...new Set(ids)].sort((a, b) => order.get(a) - order.get(b));
  }

  function normalizePlan(pl, personIds, shiftIds, shifts) {
    if (!isObj(pl) || !ID_RE.test(String(pl.id)) || !T.isValidDate(pl.start)) return null;
    const days = int(pl.days, 1, LIMITS.maxDays, 0);
    if (!days || !isObj(pl.rows)) return null;
    const rows = {};
    for (const pid of Object.keys(pl.rows)) {
      if (!personIds.has(pid) || !Array.isArray(pl.rows[pid])) continue;
      const arr = [];
      for (let d = 0; d < days; d++) {
        const v = typeof pl.rows[pid][d] === 'string' ? pl.rows[pid][d] : '';
        const ids = v ? v.split('+').filter((x) => shiftIds.has(x)) : [];
        arr.push(sortShiftIds(ids, shifts).join('+'));
      }
      rows[pid] = arr;
    }
    const meta = isObj(pl.meta) ? pl.meta : {};
    return {
      id: pl.id,
      createdAt: typeof pl.createdAt === 'string' ? pl.createdAt.slice(0, 40) : '',
      start: pl.start,
      days,
      rows,
      edited: bool(pl.edited, false),
      meta: {
        seed: typeof meta.seed === 'number' || typeof meta.seed === 'string' ? meta.seed : '',
        effort: typeof meta.effort === 'string' ? meta.effort.slice(0, 20) : '',
        stoppedBy: typeof meta.stoppedBy === 'string' ? meta.stoppedBy.slice(0, 20) : '',
        elapsedMs: int(meta.elapsedMs, 0, 1e9, 0),
        iterations: int(meta.iterations, 0, 1e12, 0),
        engine: typeof meta.engine === 'string' ? meta.engine.slice(0, 20) : '',
        score: num(meta.score, -1e12, 1e12, 0),
        fingerprint: typeof meta.fingerprint === 'string' ? meta.fingerprint.slice(0, 20) : ''
      }
    };
  }

  /**
   * 检查导入数据的结构是否像一个项目（导入前用；规范化之前先挡住明显不对的文件）。
   * @param {*} data 已解析的 JSON
   * @returns {{ok: boolean, errors: string[]}} errors 为错误代码，界面按语言翻译
   */
  function validateProjectData(data) {
    const errors = [];
    if (!isObj(data)) return { ok: false, errors: ['notObject'] };
    if (data.format !== undefined && data.format !== FORMAT) errors.push('wrongFormat');
    if (typeof data.version === 'number' && data.version > SCHEMA_VERSION) errors.push('tooNew');
    if (!isObj(data.period)) errors.push('noPeriod');
    else if (!T.isValidDate(data.period.start)) errors.push('badStart');
    if (!Array.isArray(data.shifts)) errors.push('noShifts');
    if (!Array.isArray(data.people)) errors.push('noPeople');
    if (data.period && data.period.days !== undefined) {
      const d = Number(data.period.days);
      if (!Number.isInteger(d) || d < LIMITS.minDays || d > LIMITS.maxDays) errors.push('badDays');
    }
    return { ok: errors.length === 0, errors };
  }

  // ---------- 有效值（默认值 + 个人覆盖），校验器与编译共用同一套语义 ----------

  function dayTypeOf(project, date) {
    if (project.period.holidays.includes(date)) return 'holiday';
    if (project.period.weekendDays.includes(T.weekday(date))) return 'weekend';
    return 'workday';
  }

  /** 某天某班次的需求人数：单日覆盖优先，其次按日期类型取默认值 */
  function demandFor(project, date, sid) {
    const ov = project.demand.overrides[date];
    if (ov && ov[sid] !== undefined) return ov[sid];
    const def = project.demand.defaults[dayTypeOf(project, date)];
    return def && def[sid] !== undefined ? def[sid] : 0;
  }

  /** 某天某班次的技能要求列表 [{rule, skillId, min}]（仅班次当天有需求时生效） */
  function skillReqsFor(project, date, sid) {
    if (!project.rules.skills.on) return [];
    if (demandFor(project, date, sid) <= 0) return [];
    const type = dayTypeOf(project, date);
    const out = [];
    for (const r of project.demand.skillRules) {
      if (r.shiftId !== '*' && r.shiftId !== sid) continue;
      if (r.scope !== 'all' && r.scope !== type) continue;
      if (r.exceptDates.includes(date)) continue;
      out.push({ rule: r, skillId: r.skillId, min: r.min });
    }
    return out;
  }

  /**
   * 个人的有效限制。null 表示不限。
   * @returns {{minShifts: number, maxShifts: number|null, maxConsecutive: number|null, maxNights: number|null}}
   */
  function personLimits(project, person) {
    const r = project.rules;
    const pick = (own, def) => (own !== null && own !== undefined ? own : def);
    return {
      minShifts: r.shiftBounds.on ? pick(person.minShifts, r.shiftBounds.min) || 0 : 0,
      maxShifts: r.shiftBounds.on ? pick(person.maxShifts, r.shiftBounds.max) : null,
      maxConsecutive: r.maxConsecutive.on ? pick(person.maxConsecutive, r.maxConsecutive.days) : null,
      maxNights: r.maxNights.on ? pick(person.maxNights, r.maxNights.value) : null
    };
  }

  function shiftInfo(shift) {
    const span = T.shiftSpan(shift.start, shift.end);
    return {
      startMin: span.startMin,
      durMin: span.durMin,
      endMin: span.endMin,
      crossesMidnight: span.crossesMidnight,
      isNight: T.isNightShift(shift)
    };
  }

  // ---------- 约束组 ----------
  // 诊断时以「组」为单位删减约束。组 ID 的格式见 docs/algorithm.md。

  /**
   * 列出项目里全部可放宽的约束组（不含「同一人时间不能重叠」这类物理约束）。
   * @returns {Array<{id: string, kind: string, pid?: string, date?: string, sid?: string, ruleId?: string, skillId?: string, value?: number}>}
   */
  function listGroups(project) {
    const groups = [];
    const r = project.rules;
    const dates = T.periodDates(project.period.start, project.period.days);
    const dateSet = new Set(dates);
    if (r.maxPerDay.on) groups.push({ id: 'rule:maxPerDay', kind: 'maxPerDay', value: r.maxPerDay.value });
    if (r.minRest.on && r.minRest.hours > 0)
      groups.push({ id: 'rule:minRest', kind: 'minRest', value: r.minRest.hours });
    if (r.noOverstaff.on) groups.push({ id: 'rule:noOverstaff', kind: 'noOverstaff' });
    for (const p of project.people) {
      const lim = personLimits(project, p);
      if (lim.maxConsecutive !== null && lim.maxConsecutive < dates.length)
        groups.push({ id: 'consec:' + p.id, kind: 'consec', pid: p.id, value: lim.maxConsecutive });
      if (lim.maxNights !== null)
        groups.push({ id: 'nights:' + p.id, kind: 'nights', pid: p.id, value: lim.maxNights });
      if (lim.minShifts > 0)
        groups.push({ id: 'minShifts:' + p.id, kind: 'minShifts', pid: p.id, value: lim.minShifts });
      if (lim.maxShifts !== null)
        groups.push({ id: 'maxShifts:' + p.id, kind: 'maxShifts', pid: p.id, value: lim.maxShifts });
      if (r.dayOnly.on && p.dayOnly) groups.push({ id: 'dayOnly:' + p.id, kind: 'dayOnly', pid: p.id });
      if (r.leave.on) {
        for (const d of p.leave)
          if (dateSet.has(d)) groups.push({ id: 'leave:' + p.id + ':' + d, kind: 'leave', pid: p.id, date: d });
      }
    }
    for (const d of dates) {
      for (const s of project.shifts) {
        const need = demandFor(project, d, s.id);
        if (need > 0) groups.push({ id: 'demand:' + d + ':' + s.id, kind: 'demand', date: d, sid: s.id, value: need });
        for (const req of skillReqsFor(project, d, s.id)) {
          groups.push({
            id: 'skill:' + d + ':' + s.id + ':' + req.rule.id,
            kind: 'skill',
            date: d,
            sid: s.id,
            ruleId: req.rule.id,
            skillId: req.skillId,
            value: req.min
          });
        }
      }
    }
    for (const key of Object.keys(project.locks)) {
      const [pid, date] = key.split('|');
      if (!dateSet.has(date)) continue;
      groups.push({ id: 'lock:' + pid + ':' + date, kind: 'lock', pid, date, shifts: project.locks[key] });
    }
    return groups;
  }

  // ---------- 编译 ----------

  /**
   * 把项目编译成求解用的数值实例。
   * @param {object} project 已规范化的项目
   * @param {{disabled?: Set<string>, ignoreLocks?: boolean}} [opts] disabled：要关掉的约束组 ID
   * @returns {object} 实例，字段说明见 docs/algorithm.md「建模」
   */
  function compile(project, opts) {
    const o = opts || {};
    const off = o.disabled || new Set();
    const on = (id) => !off.has(id);
    const r = project.rules;
    const dates = T.periodDates(project.period.start, project.period.days);
    const D = dates.length;
    const dateIndex = new Map(dates.map((d, i) => [d, i]));
    const S = project.shifts.length;
    const P = project.people.length;
    const shiftIndex = new Map(project.shifts.map((s, i) => [s.id, i]));
    const skillBit = new Map(project.skills.map((k, i) => [k.id, 1 << i]));

    const shifts = project.shifts.map((s) => Object.assign({ id: s.id, name: s.name }, shiftInfo(s)));
    let nightMask = 0;
    shifts.forEach((s, i) => {
      if (s.isNight) nightMask |= 1 << i;
    });

    const dayType = new Uint8Array(D);
    const weekendLike = new Uint8Array(D);
    dates.forEach((d, i) => {
      const t = dayTypeOf(project, d);
      dayType[i] = DAY_TYPES.indexOf(t);
      weekendLike[i] = t === 'workday' ? 0 : 1;
    });

    const G = D * S;
    const baseDemand = new Int16Array(G);
    const lo = new Int16Array(G);
    const hi = new Int16Array(G);
    const noOver = r.noOverstaff.on && on('rule:noOverstaff');
    for (let d = 0; d < D; d++) {
      for (let s = 0; s < S; s++) {
        const g = d * S + s;
        const need = demandFor(project, dates[d], project.shifts[s].id);
        baseDemand[g] = need;
        lo[g] = on('demand:' + dates[d] + ':' + project.shifts[s].id) ? need : 0;
        hi[g] = noOver ? need : 32767;
      }
    }

    // 技能要求：每组一个列表 [{bit, min, gid}]
    const skillReqs = new Array(G);
    let anySkill = false;
    for (let d = 0; d < D; d++) {
      for (let s = 0; s < S; s++) {
        const list = [];
        for (const req of skillReqsFor(project, dates[d], project.shifts[s].id)) {
          const gid = 'skill:' + dates[d] + ':' + project.shifts[s].id + ':' + req.rule.id;
          if (!on(gid)) continue;
          const bit = skillBit.get(req.skillId);
          if (!bit) continue;
          // 同一技能多条规则时取最大值
          const ex = list.find((x) => x.bit === bit);
          if (ex) {
            if (req.min > ex.min) {
              ex.min = req.min;
              ex.gid = gid;
            }
          } else list.push({ bit, min: req.min, gid });
        }
        skillReqs[d * S + s] = list;
        if (list.length) anySkill = true;
      }
    }

    const persons = project.people.map((p) => {
      const lim = personLimits(project, p);
      let skillMask = 0;
      for (const k of p.skills) skillMask |= skillBit.get(k) || 0;
      const leave = new Uint8Array(D);
      if (r.leave.on) {
        for (const d of p.leave) {
          const i = dateIndex.get(d);
          if (i !== undefined && on('leave:' + p.id + ':' + d)) leave[i] = 1;
        }
      }
      let wantShiftMask = 0;
      let avoidShiftMask = 0;
      for (const sid of p.wantShifts) wantShiftMask |= 1 << shiftIndex.get(sid);
      for (const sid of p.avoidShifts) avoidShiftMask |= 1 << shiftIndex.get(sid);
      const wantDay = new Uint8Array(D);
      const avoidDay = new Uint8Array(D);
      for (const d of p.wantDates) if (dateIndex.has(d)) wantDay[dateIndex.get(d)] = 1;
      for (const d of p.avoidDates) if (dateIndex.has(d)) avoidDay[dateIndex.get(d)] = 1;
      return {
        id: p.id,
        name: p.name,
        skillMask,
        dayOnly: r.dayOnly.on && p.dayOnly && on('dayOnly:' + p.id),
        leave,
        minShifts: lim.minShifts > 0 && on('minShifts:' + p.id) ? lim.minShifts : 0,
        maxShifts: lim.maxShifts !== null && on('maxShifts:' + p.id) ? lim.maxShifts : Infinity,
        maxConsec: lim.maxConsecutive !== null && on('consec:' + p.id) ? lim.maxConsecutive : Infinity,
        maxNights: lim.maxNights !== null && on('nights:' + p.id) ? lim.maxNights : Infinity,
        wantShiftMask,
        avoidShiftMask,
        wantDay,
        avoidDay,
        prefCount: p.wantShifts.length + p.avoidShifts.length + p.wantDates.length + p.avoidDates.length
      };
    });

    // 锁定格：lockMask[p*D+d] = 班次位掩码，locked[p*D+d] = 1 表示锁定（掩码为 0 即锁定休息）
    const locked = new Uint8Array(P * D);
    const lockMask = new Uint16Array(P * D);
    if (!o.ignoreLocks) {
      const pIndex = new Map(project.people.map((p, i) => [p.id, i]));
      for (const key of Object.keys(project.locks)) {
        const [pid, date] = key.split('|');
        const pi = pIndex.get(pid);
        const di = dateIndex.get(date);
        if (pi === undefined || di === undefined || !on('lock:' + pid + ':' + date)) continue;
        let m = 0;
        const val = project.locks[key];
        if (val) for (const sid of val.split('+')) if (shiftIndex.has(sid)) m |= 1 << shiftIndex.get(sid);
        locked[pi * D + di] = 1;
        lockMask[pi * D + di] = m;
      }
    }

    const K = r.maxPerDay.on && on('rule:maxPerDay') ? r.maxPerDay.value : LIMITS.maxPerDay * 4;
    const restMin = r.minRest.on && on('rule:minRest') ? Math.round(r.minRest.hours * 60) : 0;
    const conflict = buildConflictTable(shifts, restMin);

    return {
      P,
      D,
      S,
      G,
      dates,
      dateIndex,
      shiftIndex,
      shifts,
      nightMask,
      dayType,
      weekendLike,
      baseDemand,
      lo,
      hi,
      skillReqs,
      anySkill,
      persons,
      locked,
      lockMask,
      K,
      restMin,
      conflict,
      noOverstaff: noOver
    };
  }

  /**
   * 预先算好「某人第 d 天上 a 班、第 d+δ 天上 b 班」是否冲突（时间重叠或休息不足）。
   * 返回 {maxDelta, table}，table[(δ * S + a) * S + b] = 1 表示冲突；δ 从 0 到 maxDelta。
   * δ = 0 且 a = b 无意义（同一人同一天同一班只算一次），记为冲突以免重复安排。
   */
  function buildConflictTable(shifts, restMin) {
    const S = shifts.length;
    let maxEnd = 0;
    for (const s of shifts) maxEnd = Math.max(maxEnd, s.endMin);
    const maxDelta = Math.min(4, Math.max(1, Math.ceil((maxEnd + restMin) / 1440)));
    const table = new Uint8Array((maxDelta + 1) * S * S);
    for (let delta = 0; delta <= maxDelta; delta++) {
      for (let a = 0; a < S; a++) {
        for (let b = 0; b < S; b++) {
          let c = 0;
          if (delta === 0 && a === b) c = 1;
          else {
            const a1 = shifts[a].startMin;
            const a2 = shifts[a].endMin;
            const b1 = delta * 1440 + shifts[b].startMin;
            const b2 = delta * 1440 + shifts[b].endMin;
            if (a1 < b2 && b1 < a2)
              c = 1; // 重叠
            else if (b1 >= a2 && b1 - a2 < restMin) c = 1;
            else if (a1 >= b2 && a1 - b2 < restMin) c = 1;
          }
          table[(delta * S + a) * S + b] = c;
        }
      }
    }
    return { maxDelta, table };
  }

  /** 冲突表查询：第 d1 天上 a 班与第 d2 天上 b 班是否冲突 */
  function conflicts(inst, d1, a, d2, b) {
    let delta = d2 - d1;
    if (delta < 0) {
      delta = -delta;
      const t = a;
      a = b;
      b = t;
    }
    if (delta > inst.conflict.maxDelta) return false;
    return inst.conflict.table[(delta * inst.S + a) * inst.S + b] === 1;
  }

  // ---------- 方案（求解结果）与位掩码互转 ----------

  /** 方案 rows（按人员 ID 的字符串数组）→ 当前项目下的位掩码矩阵（按日期对齐） */
  function planToMasks(project, plan, inst) {
    const I = inst || compile(project, { ignoreLocks: true });
    const masks = new Uint16Array(I.P * I.D);
    if (!plan) return masks;
    // offset = 方案开始日期 - 项目开始日期（天）；项目第 d 天对应方案第 d - offset 天
    const offset = T.diffDays(project.period.start, plan.start);
    project.people.forEach((p, pi) => {
      const row = plan.rows[p.id];
      if (!row) return;
      for (let d = 0; d < I.D; d++) {
        const v = row[d - offset];
        if (!v) continue;
        let m = 0;
        for (const sid of v.split('+')) if (I.shiftIndex.has(sid)) m |= 1 << I.shiftIndex.get(sid);
        masks[pi * I.D + d] = m;
      }
    });
    return masks;
  }

  /** 位掩码矩阵 → 方案 rows */
  function masksToRows(project, masks, inst) {
    const I = inst;
    const rows = {};
    project.people.forEach((p, pi) => {
      const arr = [];
      for (let d = 0; d < I.D; d++) arr.push(maskToIds(project, masks[pi * I.D + d]));
      rows[p.id] = arr;
    });
    return rows;
  }

  function maskToIds(project, m) {
    if (!m) return '';
    const out = [];
    project.shifts.forEach((s, i) => {
      if (m & (1 << i)) out.push(s.id);
    });
    return out.join('+');
  }

  function popcount(m) {
    let c = 0;
    while (m) {
      m &= m - 1;
      c++;
    }
    return c;
  }

  /** 求解相关内容的指纹：项目改了之后，界面据此提示「结果可能过期」 */
  function solveFingerprint(project) {
    const relevant = {
      period: project.period,
      skills: project.skills,
      shifts: project.shifts,
      people: project.people.map((p) => Object.assign({}, p, { note: '' })),
      demand: project.demand,
      rules: project.rules,
      locks: project.locks
    };
    const s = JSON.stringify(relevant);
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0).toString(36);
  }

  return {
    FORMAT,
    SCHEMA_VERSION,
    LIMITS,
    PALETTE,
    DAY_TYPES,
    SKILL_SCOPES,
    EFFORTS,
    DEFAULT_RULES,
    DEFAULT_WEIGHTS,
    DEFAULT_SOLVER,
    ID_RE,
    uid,
    clone,
    stripControl,
    createProject,
    normalizeProject,
    validateProjectData,
    dayTypeOf,
    demandFor,
    skillReqsFor,
    personLimits,
    shiftInfo,
    listGroups,
    compile,
    buildConflictTable,
    conflicts,
    planToMasks,
    masksToRows,
    maskToIds,
    popcount,
    sortShiftIds,
    solveFingerprint,
    daysInMonth
  };
});
