/**
 * 纯逻辑：日期、班次、排班统计、复制与快速填充、考勤、节假日、夜间抽查。
 * 不碰 DOM，浏览器（全局 PMCore）与 Node（require）通用。
 * 所有校验函数返回错误对象 { key, params }，由界面层用语言包翻译，方便中英双语。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PMCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY_MS = 86400000;
  /** 班次统计类别：白班类（出勤）、夜班类（出勤 + 夜班次数）、休息、请假 */
  const KINDS = ['work', 'night', 'rest', 'leave'];
  const STAT_KEYS = ['work', 'night', 'rest', 'leave'];
  /** 抽查结果：空 = 未查，ok = 正常，issue = 异常 */
  const RESULTS = ['', 'ok', 'issue'];
  /** 各类文本的最大长度（按字符计，中文一个字算一个） */
  const LIMITS = {
    staffName: 20,
    shiftName: 8,
    shiftShort: 2,
    shiftTypes: 20,
    pointName: 30,
    slotName: 20,
    listItems: 40,
    adjustNote: 100,
    inspText: 300,
    inspector: 20,
    holidayName: 20
  };
  const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const UNSAFE_KEYS = ['__proto__', 'prototype', 'constructor'];

  /* ---------- 通用 ---------- */

  /** 生成错误对象 */
  function err(key, params) {
    return params ? { key: key, params: params } : { key: key };
  }

  let idSeq = 0;
  /** 生成本机唯一 id（只含字母数字，可安全用作对象键） */
  function genId(prefix) {
    idSeq += 1;
    return (
      (prefix || 'id') +
      Date.now().toString(36) +
      idSeq.toString(36) +
      Math.floor(Math.random() * 1679616)
        .toString(36)
        .padStart(4, '0')
    );
  }

  /** id 是否安全：只含字母数字下划线短横线，且不是原型相关的特殊键 */
  function isSafeId(s) {
    return typeof s === 'string' && ID_RE.test(s) && UNSAFE_KEYS.indexOf(s) < 0;
  }

  function isObj(o) {
    return o !== null && typeof o === 'object' && !Array.isArray(o);
  }

  function clone(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** 按字符（码点）计算长度，避免 emoji 等被算成 2 */
  function charLen(s) {
    return Array.from(String(s)).length;
  }

  function str(v) {
    return v === undefined || v === null ? '' : String(v);
  }

  /* ---------- 日期（一律按日历计算，不受时区影响） ---------- */

  function ymParts(ym) {
    const p = String(ym).split('-');
    return { year: Number(p[0]), month: Number(p[1]) };
  }

  /** 某月天数，闰年 2 月为 29 天 */
  function daysInMonth(ym) {
    const p = ymParts(ym);
    return new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
  }

  /** 星期几，0 = 周日 */
  function weekday(ym, d) {
    const p = ymParts(ym);
    return new Date(Date.UTC(p.year, p.month - 1, d)).getUTCDay();
  }

  /** 月份加减，跨年正确 */
  function shiftMonth(ym, delta) {
    const p = ymParts(ym);
    const t = p.year * 12 + (p.month - 1) + delta;
    const y = Math.floor(t / 12);
    const m = t - y * 12 + 1;
    return y + '-' + pad(m);
  }

  function prevMonth(ym) {
    return shiftMonth(ym, -1);
  }

  function ymOf(dateStr) {
    return String(dateStr).slice(0, 7);
  }

  function dayOf(dateStr) {
    return Number(String(dateStr).slice(8, 10));
  }

  function dateOf(ym, d) {
    return ym + '-' + pad(d);
  }

  /** 本地日期 YYYY-MM-DD */
  function fmtDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function toUTCms(dateStr) {
    const p = String(dateStr).split('-');
    return Date.UTC(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  function fromUTCms(ms) {
    const t = new Date(ms);
    return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
  }

  /** 日期加减天数，跨月跨年正确 */
  function addDays(dateStr, n) {
    return fromUTCms(toUTCms(dateStr) + n * DAY_MS);
  }

  /** b - a 相差的天数 */
  function diffDays(a, b) {
    return Math.round((toUTCms(b) - toUTCms(a)) / DAY_MS);
  }

  function isYm(s) {
    return typeof s === 'string' && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(s);
  }

  function isDateStr(s) {
    if (typeof s !== 'string' || !/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(s)) return false;
    const ym = s.slice(0, 7);
    if (!isYm(ym)) return false;
    const d = Number(s.slice(8, 10));
    return d >= 1 && d <= daysInMonth(ym);
  }

  /**
   * 把多种日期写法规范为 YYYY-MM-DD。
   * 支持：Excel 日期序列号、2026-12-29、2026/12/29、2026.12.29、2026年12月29日、20261229，以及后面带时间的写法。
   * @returns {string|null} 空值返回 ''，无法识别返回 null
   */
  function normDate(v) {
    if (v === null || v === undefined || v === '') return '';
    if (typeof v === 'number' && isFinite(v)) {
      // Excel 序列号（1900 日期系统）：以 1899-12-30 为 0，兼容 Excel 把 1900 年当闰年的历史问题
      if (v < 20000 || v > 80000) return null;
      return fromUTCms(Date.UTC(1899, 11, 30) + Math.floor(v) * DAY_MS);
    }
    const s = String(v).trim();
    if (!s) return '';
    if (/^\d{5}(\.\d+)?$/.test(s)) return normDate(Number(s));
    let m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (!m)
      m = s.match(
        /^(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})\s*日?(?:[\sT]+\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
      );
    if (!m) return null;
    const r = m[1] + '-' + pad(Number(m[2])) + '-' + pad(Number(m[3]));
    return isDateStr(r) ? r : null;
  }

  /**
   * 夜间抽查的归属日期：凌晨 cutoffHour 点之前打开，算前一天晚上的抽查（例如 12-31 晚上到 1-1 凌晨算 12-31）。
   * @param {Date|number} now
   * @param {number} cutoffHour 0 表示不跨夜
   */
  function inspectionDate(now, cutoffHour) {
    const d = new Date(now);
    if (d.getHours() < (cutoffHour || 0)) d.setDate(d.getDate() - 1);
    return fmtDate(d);
  }

  /* ---------- 文本模板与文件名 ---------- */

  /**
   * 填充打印表头模板，例如「{org} {dept} {year} 年 {month} 月排班表」。
   * 未知占位符原样保留；空值造成的多余空格会被合并。
   */
  function fillTemplate(tpl, vars) {
    return str(tpl)
      .replace(/\{(\w+)\}/g, function (m, k) {
        return Object.prototype.hasOwnProperty.call(vars, k) ? str(vars[k]) : m;
      })
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  /** 文件名去掉 Windows / macOS 不允许的字符和控制字符 */
  function safeFileName(s) {
    let out = '';
    for (const ch of str(s)) {
      const code = ch.codePointAt(0);
      out += code < 32 || code === 127 || '\\/:*?"<>|'.indexOf(ch) >= 0 ? '_' : ch;
    }
    out = out.replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '');
    return Array.from(out).slice(0, 120).join('') || 'export';
  }

  /* ---------- 颜色与对比度 ---------- */

  function hexToRgb(hex) {
    const n = parseInt(String(hex).slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /** WCAG 相对亮度 */
  function luminance(hex) {
    const c = hexToRgb(hex).map(function (v) {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  /** WCAG 对比度（1 ~ 21） */
  function contrastRatio(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /** 在班次底色上选可读的文字颜色（深字或白字，取对比度高的） */
  function readableTextColor(bg) {
    if (!COLOR_RE.test(str(bg))) return '#111827';
    return contrastRatio(bg, '#111827') >= contrastRatio(bg, '#ffffff') ? '#111827' : '#ffffff';
  }

  /* ---------- 人员 ---------- */

  /**
   * 校验人员姓名（新增或改名）。
   * @returns {object|null} 错误对象或 null
   */
  function validateStaffName(staff, name, exceptId) {
    const v = str(name).trim();
    if (!v) return err('err.staff.nameRequired');
    if (charLen(v) > LIMITS.staffName) return err('err.staff.nameTooLong', { max: LIMITS.staffName });
    const dup = staff.some(function (s) {
      return s.id !== exceptId && str(s.name).trim() === v;
    });
    if (dup) return err('err.staff.nameDuplicate', { name: v });
    return null;
  }

  /** 某人在某月是否有排班或考勤微调 */
  function staffHasData(data, ym, staffId) {
    const row = ((data.schedule || {})[ym] || {})[staffId];
    if (row && Object.keys(row).length) return true;
    return !!((data.adjustments || {})[ym] || {})[staffId];
  }

  /**
   * 某月要显示的人员：在岗人员 + 当月有数据的已停用人员。
   * 这样停用（离职）人员不会出现在之后的月份，但历史月份的排班和统计不受影响。
   */
  function staffForMonth(data, ym) {
    return data.staff.filter(function (s) {
      return !s.archived || staffHasData(data, ym, s.id);
    });
  }

  /* ---------- 班次 ---------- */

  function shiftById(types, id) {
    for (let i = 0; i < types.length; i++) if (types[i].id === id) return types[i];
    return null;
  }

  /** 点击循环：空 → 第 1 个班次 → … → 最后一个 → 空 */
  function nextShiftId(types, cur) {
    if (!types.length) return '';
    if (!cur || !shiftById(types, cur)) return types[0].id;
    for (let i = 0; i < types.length; i++) {
      if (types[i].id === cur) return i + 1 < types.length ? types[i + 1].id : '';
    }
    return '';
  }

  /** 格子里显示的简称：优先用设置的简称，否则取名称第一个字 */
  function shiftShort(t) {
    const s = str(t && t.short).trim();
    if (s) return s;
    return Array.from(str(t && t.name).trim())[0] || '?';
  }

  /**
   * 校验班次（新增或修改）。
   * @param {object[]} types 现有班次
   * @param {object} t 待校验的班次 {name, short, color, kind}
   * @param {string} [exceptId] 修改时排除自己
   * @returns {object[]} 错误列表
   */
  function validateShiftType(types, t, exceptId) {
    const errs = [];
    const name = str(t.name).trim();
    if (!name) errs.push(err('err.shift.nameRequired'));
    else if (charLen(name) > LIMITS.shiftName) errs.push(err('err.shift.nameTooLong', { max: LIMITS.shiftName }));
    const short = str(t.short).trim();
    if (charLen(short) > LIMITS.shiftShort) errs.push(err('err.shift.shortTooLong', { max: LIMITS.shiftShort }));
    if (!COLOR_RE.test(str(t.color))) errs.push(err('err.shift.color'));
    if (KINDS.indexOf(t.kind) < 0) errs.push(err('err.shift.kind'));
    const others = types.filter(function (x) {
      return x.id !== exceptId;
    });
    if (
      name &&
      others.some(function (x) {
        return str(x.name).trim() === name;
      })
    )
      errs.push(err('err.shift.nameDuplicate', { name: name }));
    const label = shiftShort({ name: name, short: short });
    if (
      name &&
      others.some(function (x) {
        return shiftShort(x) === label;
      })
    )
      errs.push(err('err.shift.shortDuplicate', { short: label }));
    return errs;
  }

  /** 统计某个班次在全部排班里被用了多少格 */
  function shiftUsage(schedule, shiftId) {
    let n = 0;
    Object.keys(schedule || {}).forEach(function (ym) {
      const m = schedule[ym] || {};
      Object.keys(m).forEach(function (sid) {
        const row = m[sid] || {};
        Object.keys(row).forEach(function (d) {
          if (row[d] === shiftId) n += 1;
        });
      });
    });
    return n;
  }

  /* ---------- 排班统计 ---------- */

  /**
   * 统计某人某月各班次天数。
   * @returns {{byShift: Object<string, number>, work: number, night: number, rest: number, leave: number, attend: number, empty: number}}
   *   attend = 白班类 + 夜班类；night 即夜班次数；引用了已删除班次的格子按空白计
   */
  function countShifts(monthSched, staffId, types, ym) {
    const row = (monthSched && monthSched[staffId]) || {};
    const n = daysInMonth(ym);
    const r = { byShift: {}, work: 0, night: 0, rest: 0, leave: 0, attend: 0, empty: 0 };
    types.forEach(function (t) {
      r.byShift[t.id] = 0;
    });
    for (let d = 1; d <= n; d++) {
      const t = shiftById(types, row[d]);
      if (!t) {
        r.empty += 1;
        continue;
      }
      r.byShift[t.id] += 1;
      r[t.kind] += 1;
    }
    r.attend = r.work + r.night;
    return r;
  }

  /** 某月是否有排班（可只看指定人员） */
  function monthHasData(monthSched, staffIds) {
    if (!monthSched) return false;
    const ids = staffIds || Object.keys(monthSched);
    return ids.some(function (id) {
      return Object.keys(monthSched[id] || {}).length > 0;
    });
  }

  /**
   * 复制上月排班。
   * - mode 'date'：按日号对应（1 日 → 1 日）；上月没有的日号（例如 2 月没有 30 日）留空并在 missingDays 里列出。
   * - mode 'weekday'：按星期对齐，每天取上月里 4 周（或 5 周）前同一星期几的班次，适合「周一到周五白班、周末休息」这类按周排的班。
   * @returns {{month: object, cells: number, missingDays: number[]}} month 只包含 staffIds 里的人
   */
  function copyMonthSchedule(fromMonth, staffIds, fromYm, toYm, mode) {
    const n = daysInMonth(toYm);
    const srcDays = daysInMonth(fromYm);
    const srcDay = [];
    const missing = [];
    for (let d = 1; d <= n; d++) {
      let sd = null;
      if (mode === 'weekday') {
        const target = dateOf(toYm, d);
        for (const back of [28, 35]) {
          const s = addDays(target, -back);
          if (ymOf(s) === fromYm) {
            sd = dayOf(s);
            break;
          }
        }
      } else if (d <= srcDays) sd = d;
      srcDay[d] = sd;
      if (!sd) missing.push(d);
    }
    const out = {};
    let cells = 0;
    staffIds.forEach(function (id) {
      const src = (fromMonth && fromMonth[id]) || {};
      const row = {};
      for (let d = 1; d <= n; d++) {
        const v = srcDay[d] ? src[srcDay[d]] : '';
        if (v) {
          row[d] = v;
          cells += 1;
        }
      }
      out[id] = row;
    });
    return { month: out, cells: cells, missingDays: missing };
  }

  /**
   * 把复制 / 填充结果合并进目标月：只改结果里出现的人，其他人（例如已停用人员）的数据保持不变。
   * @param {object} target 目标月现有排班（不会被修改）
   * @param {object} rows { staffId: { day: shiftId } }
   * @param {boolean} onlyEmpty true 时只填空白格；false 时整行覆盖
   * @returns {{month: object, changed: number}}
   */
  function mergeMonthRows(target, rows, onlyEmpty) {
    const month = clone(target || {});
    let changed = 0;
    Object.keys(rows).forEach(function (id) {
      const cur = month[id] || {};
      const next = onlyEmpty ? Object.assign({}, cur) : {};
      Object.keys(rows[id]).forEach(function (d) {
        if (onlyEmpty && cur[d]) return;
        next[d] = rows[id][d];
      });
      Object.keys(Object.assign({}, cur, next)).forEach(function (d) {
        if (cur[d] !== next[d]) changed += 1;
      });
      month[id] = next;
    });
    return { month: month, changed: changed };
  }

  /**
   * 快速填充（按星期模板或按轮换序列）。模板里留空的位置表示「不改这一天」。
   * @param {object} opt
   * @param {string} opt.ym 月份
   * @param {'week'|'cycle'} opt.mode
   * @param {string[]} [opt.week] 7 项，依次为周一…周日
   * @param {string[]} [opt.pattern] 轮换序列，1~14 项
   * @param {string} [opt.anchor] 轮换序列第 1 项对应的日期；锚点固定时跨月自动接续
   * @param {Object<string, number>} [opt.offsets] 每人的起始错位（0 起），用于错开轮换
   * @param {string[]} opt.staffIds
   * @param {Object<string, {off: boolean}>} [opt.holidays] 节假日
   * @param {string} [opt.holidayShift] 法定休息日改填的班次，空表示按模板
   * @returns {Object<string, Object<string, string>>} 每人要写入的格子
   */
  function buildFillRows(opt) {
    const n = daysInMonth(opt.ym);
    const out = {};
    const hol = holidaysInMonth(opt.holidays || {}, opt.ym);
    opt.staffIds.forEach(function (id) {
      const row = {};
      const off = Number((opt.offsets || {})[id]) || 0;
      for (let d = 1; d <= n; d++) {
        let v = '';
        if (opt.mode === 'week') {
          v = (opt.week || [])[(weekday(opt.ym, d) + 6) % 7] || '';
        } else {
          const p = opt.pattern || [];
          if (p.length) {
            const k = diffDays(opt.anchor, dateOf(opt.ym, d)) + off;
            v = p[((k % p.length) + p.length) % p.length] || '';
          }
        }
        if (opt.holidayShift && hol[d] && hol[d].off) v = opt.holidayShift;
        if (v) row[d] = v;
      }
      out[id] = row;
    });
    return out;
  }

  /** 校验快速填充参数 */
  function validateFill(opt, types) {
    const errs = [];
    if (!opt.staffIds || !opt.staffIds.length) errs.push(err('err.fill.noStaff'));
    const valid = function (id) {
      return !id || !!shiftById(types, id);
    };
    if (opt.mode === 'week') {
      const w = opt.week || [];
      if (w.length !== 7 || !w.every(valid)) errs.push(err('err.fill.pattern'));
      else if (!w.some(Boolean)) errs.push(err('err.fill.emptyPattern'));
    } else {
      const p = opt.pattern || [];
      if (p.length < 1 || p.length > 14 || !p.every(valid)) errs.push(err('err.fill.cycleLength', { max: 14 }));
      else if (!p.some(Boolean)) errs.push(err('err.fill.emptyPattern'));
      if (!isDateStr(opt.anchor)) errs.push(err('err.fill.anchor'));
    }
    if (opt.holidayShift && !shiftById(types, opt.holidayShift)) errs.push(err('err.fill.pattern'));
    return errs;
  }

  /* ---------- 考勤 ---------- */

  /**
   * 校验考勤微调。
   * @param {object} adj {work, night, rest, leave, note}，数值为天数增减
   * @param {object} [auto] 自动统计值，用于检查调整后不为负、合计不超过当月天数
   * @param {number} [days] 当月天数
   * @returns {{ok: boolean, errors: object[], hasAdjust: boolean}}
   */
  function validateAdjustment(adj, auto, days) {
    const errs = [];
    let any = false;
    STAT_KEYS.forEach(function (k) {
      const v = adj[k];
      if (v === undefined || v === null || v === '' || v === 0) return;
      if (typeof v !== 'number' || !isFinite(v) || Math.floor(v) !== v)
        errs.push(err('err.adjust.integer', { field: k }));
      else if (Math.abs(v) > 31) errs.push(err('err.adjust.range', { field: k }));
      else any = true;
    });
    if (str(adj.note).length > LIMITS.adjustNote) errs.push(err('err.adjust.noteTooLong', { max: LIMITS.adjustNote }));
    if (any && !str(adj.note).trim()) errs.push(err('err.adjust.noteRequired'));
    if (!errs.length && auto) {
      let total = 0;
      STAT_KEYS.forEach(function (k) {
        const f = auto[k] + (Number(adj[k]) || 0);
        if (f < 0) errs.push(err('err.adjust.negative', { field: k, auto: auto[k] }));
        total += f;
      });
      if (days && total > days) errs.push(err('err.adjust.overDays', { total: total, days: days }));
    }
    return { ok: errs.length === 0, errors: errs, hasAdjust: any };
  }

  /**
   * 某人某月的考勤：自动值（来自排班）+ 微调 = 最终值。
   * 排班改动后旧微调可能让最终值变成负数，这时按 0 计并在 clamped 里标出，界面提示检查。
   */
  function attendanceRow(data, ym, staff) {
    const auto = countShifts((data.schedule || {})[ym], staff.id, data.shiftTypes, ym);
    const adj = ((data.adjustments || {})[ym] || {})[staff.id] || {};
    const adjOut = {};
    const fin = {};
    const clamped = [];
    STAT_KEYS.forEach(function (k) {
      adjOut[k] = Number(adj[k]) || 0;
      const f = auto[k] + adjOut[k];
      if (f < 0) clamped.push(k);
      fin[k] = Math.max(0, f);
    });
    fin.attend = fin.work + fin.night;
    return {
      staffId: staff.id,
      name: staff.name,
      archived: !!staff.archived,
      auto: {
        work: auto.work,
        night: auto.night,
        rest: auto.rest,
        leave: auto.leave,
        attend: auto.attend,
        empty: auto.empty
      },
      adj: adjOut,
      note: str(adj.note),
      final: fin,
      clamped: clamped,
      adjusted: STAT_KEYS.some(function (k) {
        return adjOut[k] !== 0;
      })
    };
  }

  function attendance(data, ym) {
    return staffForMonth(data, ym).map(function (s) {
      return attendanceRow(data, ym, s);
    });
  }

  /* ---------- 首页 ---------- */

  /** 某天的值班安排：按班次分组 + 未排班人员 */
  function dutyOn(data, dateStr) {
    const ym = ymOf(dateStr);
    const d = dayOf(dateStr);
    const m = (data.schedule || {})[ym] || {};
    const groups = data.shiftTypes.map(function (t) {
      return { shift: t, names: [] };
    });
    const none = [];
    staffForMonth(data, ym).forEach(function (s) {
      if (s.archived) return;
      const id = (m[s.id] || {})[d];
      for (let i = 0; i < groups.length; i++) {
        if (groups[i].shift.id === id) {
          groups[i].names.push(s.name);
          return;
        }
      }
      none.push(s.name);
    });
    return { groups: groups, unassigned: none };
  }

  /** 本月概览：人数、各班次人天、已排格子占比 */
  function monthOverview(data, ym) {
    const totals = {};
    data.shiftTypes.forEach(function (t) {
      totals[t.id] = 0;
    });
    const staff = staffForMonth(data, ym);
    let filled = 0;
    staff.forEach(function (s) {
      const c = countShifts((data.schedule || {})[ym], s.id, data.shiftTypes, ym);
      Object.keys(c.byShift).forEach(function (k) {
        totals[k] += c.byShift[k];
        filled += c.byShift[k];
      });
    });
    return { staffCount: staff.length, totals: totals, filled: filled, cells: staff.length * daysInMonth(ym) };
  }

  /* ---------- 节假日 ---------- */

  const OFF_WORDS = ['休', '休息', '放假', '假', 'off', 'holiday', 'rest'];
  const WORK_WORDS = ['班', '上班', '补班', '调休上班', 'work', 'workday', 'working'];

  /**
   * 解析批量节假日文本，每行一条：「2027-01-01 元旦」「2027-01-01,元旦,休」「2027-02-07 补班 班」。
   * 第三列写「休 / 班」（或 off / work），省略时为休息日。
   * @returns {{items: {date: string, name: string, off: boolean}[], errors: {line: number, key: string, params?: object}[]}}
   */
  function parseHolidayText(text) {
    const items = [];
    const errors = [];
    str(text)
      .replace(/\r/g, '')
      .split('\n')
      .forEach(function (raw, i) {
        const line = raw.trim();
        if (!line || line.charAt(0) === '#') return;
        const parts = line.split(/[\t,，、\s]+/).filter(Boolean);
        const date = normDate(parts[0]);
        if (!date) {
          errors.push({ line: i + 1, key: 'err.holiday.date', params: { text: parts[0] } });
          return;
        }
        let off = true;
        const rest = parts.slice(1);
        if (rest.length > 1) {
          const last = rest[rest.length - 1].toLowerCase();
          if (OFF_WORDS.indexOf(last) >= 0) rest.pop();
          else if (WORK_WORDS.indexOf(last) >= 0) {
            off = false;
            rest.pop();
          }
        }
        const name = rest.join(' ').trim();
        if (!name) {
          errors.push({ line: i + 1, key: 'err.holiday.name' });
          return;
        }
        if (charLen(name) > LIMITS.holidayName) {
          errors.push({ line: i + 1, key: 'err.holiday.nameTooLong', params: { max: LIMITS.holidayName } });
          return;
        }
        items.push({ date: date, name: name, off: off });
      });
    return { items: items, errors: errors };
  }

  /** 某月的节假日：{ 日号: {name, off} } */
  function holidaysInMonth(holidays, ym) {
    const out = {};
    Object.keys(holidays || {}).forEach(function (date) {
      if (ymOf(date) === ym && isDateStr(date)) out[dayOf(date)] = holidays[date];
    });
    return out;
  }

  /* ---------- 夜间抽查 ---------- */

  function rowKey(slot, point) {
    return slot + '\u0001' + point;
  }

  function emptyRow(slot, point) {
    return { slot: slot, point: point, result: '', situation: '', action: '', inspector: '' };
  }

  /**
   * 预填「时间段 × 点位」并合并已有手填内容。
   * 行里保存的是点位名称文本（快照），所以以后改点位名称不影响历史记录；
   * 已有但不在当前时间段 / 点位里的行保留在末尾，不会丢。
   */
  function buildInspectionRows(slots, points, existing) {
    const old = existing || [];
    const used = {};
    const map = {};
    old.forEach(function (r, i) {
      map[rowKey(r.slot, r.point)] = i;
    });
    const rows = [];
    slots.forEach(function (s) {
      points.forEach(function (p) {
        const i = map[rowKey(s, p.name)];
        if (i !== undefined && !used[i]) {
          rows.push(Object.assign(emptyRow(s, p.name), old[i]));
          used[i] = true;
        } else rows.push(emptyRow(s, p.name));
      });
    });
    old.forEach(function (r, i) {
      if (!used[i]) rows.push(Object.assign(emptyRow(r.slot, r.point), r));
    });
    return rows;
  }

  /** 已填：选了结果或写了情况 */
  function rowDone(r) {
    return !!r.result || str(r.situation).trim() !== '';
  }

  function inspectionDone(rec) {
    const rows = (rec && rec.rows) || [];
    let done = 0;
    let issues = 0;
    rows.forEach(function (r) {
      if (rowDone(r)) done += 1;
      if (r.result === 'issue') issues += 1;
    });
    return { done: done, total: rows.length, issues: issues };
  }

  function recentInspections(records, limit) {
    return Object.keys(records || {})
      .sort()
      .reverse()
      .slice(0, limit || 5)
      .map(function (d) {
        const c = inspectionDone(records[d]);
        return { date: d, done: c.done, total: c.total, issues: c.issues };
      });
  }

  /**
   * 汇总某段日期内的异常行（结果为「异常」）。写了「处理」就算已处理。
   * @returns {{date: string, slot: string, point: string, situation: string, action: string, inspector: string, handled: boolean}[]}
   */
  function inspectionIssues(records, fromDate, toDate) {
    const out = [];
    Object.keys(records || {})
      .filter(function (d) {
        return d >= fromDate && d <= toDate;
      })
      .sort()
      .forEach(function (d) {
        ((records[d] || {}).rows || []).forEach(function (r) {
          if (r.result !== 'issue') return;
          out.push({
            date: d,
            slot: r.slot,
            point: r.point,
            situation: str(r.situation),
            action: str(r.action),
            inspector: str(r.inspector),
            handled: str(r.action).trim() !== ''
          });
        });
      });
    return out;
  }

  /** 按「时间段 + 点位」找到行并修改（不按下标，避免别的标签页补齐行后改错行） */
  function patchInspectionRow(rec, slot, point, patch) {
    if (!rec || !rec.rows) return false;
    const r = rec.rows.find(function (x) {
      return x.slot === slot && x.point === point;
    });
    if (!r) return false;
    Object.assign(r, patch);
    return true;
  }

  /**
   * 校验列表项名称（点位、时间段）：必填、长度、不重复。
   * @param {string[]} names 现有名称
   * @param {number} exceptIndex 修改时排除自己，新增传 -1
   */
  function validateListName(names, value, exceptIndex, max) {
    const v = str(value).trim();
    if (!v) return err('err.list.required');
    if (charLen(v) > max) return err('err.list.tooLong', { max: max });
    const dup = names.some(function (n, i) {
      return i !== exceptIndex && str(n).trim() === v;
    });
    if (dup) return err('err.list.duplicate', { name: v });
    return null;
  }

  /** 数组元素上移 / 下移 */
  function moveItem(arr, i, delta) {
    const j = i + delta;
    if (i < 0 || j < 0 || i >= arr.length || j >= arr.length) return false;
    const x = arr[i];
    arr[i] = arr[j];
    arr[j] = x;
    return true;
  }

  return {
    DAY_MS: DAY_MS,
    KINDS: KINDS,
    STAT_KEYS: STAT_KEYS,
    RESULTS: RESULTS,
    LIMITS: LIMITS,
    COLOR_RE: COLOR_RE,
    err: err,
    genId: genId,
    isSafeId: isSafeId,
    isObj: isObj,
    clone: clone,
    pad: pad,
    charLen: charLen,
    str: str,
    ymParts: ymParts,
    daysInMonth: daysInMonth,
    weekday: weekday,
    shiftMonth: shiftMonth,
    prevMonth: prevMonth,
    ymOf: ymOf,
    dayOf: dayOf,
    dateOf: dateOf,
    fmtDate: fmtDate,
    addDays: addDays,
    diffDays: diffDays,
    isYm: isYm,
    isDateStr: isDateStr,
    normDate: normDate,
    inspectionDate: inspectionDate,
    fillTemplate: fillTemplate,
    safeFileName: safeFileName,
    luminance: luminance,
    contrastRatio: contrastRatio,
    readableTextColor: readableTextColor,
    validateStaffName: validateStaffName,
    staffHasData: staffHasData,
    staffForMonth: staffForMonth,
    shiftById: shiftById,
    nextShiftId: nextShiftId,
    shiftShort: shiftShort,
    validateShiftType: validateShiftType,
    shiftUsage: shiftUsage,
    countShifts: countShifts,
    monthHasData: monthHasData,
    copyMonthSchedule: copyMonthSchedule,
    mergeMonthRows: mergeMonthRows,
    buildFillRows: buildFillRows,
    validateFill: validateFill,
    validateAdjustment: validateAdjustment,
    attendanceRow: attendanceRow,
    attendance: attendance,
    dutyOn: dutyOn,
    monthOverview: monthOverview,
    parseHolidayText: parseHolidayText,
    holidaysInMonth: holidaysInMonth,
    rowKey: rowKey,
    buildInspectionRows: buildInspectionRows,
    rowDone: rowDone,
    inspectionDone: inspectionDone,
    recentInspections: recentInspections,
    inspectionIssues: inspectionIssues,
    patchInspectionRow: patchInspectionRow,
    validateListName: validateListName,
    moveItem: moveItem
  };
});
