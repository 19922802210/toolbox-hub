/**
 * 数据结构（版本 2）、默认数据、演示数据、预设套用、备份校验与迁移、设置导入导出。
 * 备份 / 本地存储读进来的内容一律经过 parseData：先校验，再按已知字段重建对象，
 * 未知字段和危险键（__proto__ 等）不会进入运行时数据。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./core.js'), require('./boxes.js'), require('./presets.js'));
  else root.PMData = factory(root.PMCore, root.PMBoxes, root.PMPresets);
})(typeof self !== 'undefined' ? self : this, function (Core, Boxes, Presets) {
  'use strict';

  const err = Core.err;
  const str = Core.str;
  const isObj = Core.isObj;

  const APP_ID = 'property-office-desk';
  const DATA_VERSION = 2;
  const BACKUP_DAYS = 7;
  const SETTINGS_KIND = APP_ID + '/settings';
  /** 设置项长度限制 */
  const SET_LIMITS = {
    orgName: 40,
    deptName: 40,
    appTitle: 30,
    inspectionTitle: 16,
    template: 80,
    signer: 12,
    signers: 4
  };
  const TEMPLATE_KEYS = ['schedule', 'attendance', 'inspection', 'issues', 'boxes'];
  const V1_STATUS = { 在库: 'in', 借出: 'out', 待整改: 'pending', 已整改: 'fixed' };
  const MAX_ERRORS = 20;

  /* ---------- 默认值 ---------- */

  function defaultSettings(lang, presetId) {
    return Presets.get(presetId || Presets.DEFAULT_ID, lang).settings;
  }

  function defaultFill() {
    return { week: ['', '', '', '', '', '', ''], pattern: [], anchor: '', offsets: {}, holidayShift: '' };
  }

  function pointsFrom(names) {
    return names.map(function (n, i) {
      return { id: 'p' + (i + 1), name: n };
    });
  }

  /**
   * 空白数据。
   * @param {string} [lang] 'zh-CN' | 'en'，决定预设内容的语言
   * @param {string} [presetId]
   * @param {number} [now]
   */
  function emptyData(lang, presetId, now) {
    const p = Presets.get(presetId || Presets.DEFAULT_ID, lang);
    return {
      app: APP_ID,
      version: DATA_VERSION,
      settings: p.settings,
      staff: [],
      shiftTypes: p.shiftTypes,
      schedule: {},
      adjustments: {},
      fill: defaultFill(),
      holidays: {},
      boxes: [],
      inspection: { points: pointsFrom(p.points), slots: p.slots, records: {} },
      meta: {
        createdAt: now || null,
        lastBackupAt: null,
        lastChangeAt: null,
        rev: 0,
        setupDone: false,
        demo: false
      }
    };
  }

  /**
   * 套用预设：替换单位信息、打印模板、抽查点位与时间段；replaceShifts 为 true 时连班次一起替换。
   * 已有的人员、排班、档案盒、抽查记录不动。
   * @returns {object} data（原地修改）
   */
  function applyPreset(data, presetId, lang, opt) {
    const p = Presets.get(presetId, lang);
    const o = opt || {};
    const keep = o.keepOrg ? { orgName: data.settings.orgName, deptName: data.settings.deptName } : {};
    data.settings = Object.assign({}, p.settings, keep);
    data.inspection.points = pointsFrom(p.points);
    data.inspection.slots = p.slots.slice();
    if (o.replaceShifts) {
      data.shiftTypes = p.shiftTypes;
      data.fill = defaultFill();
    }
    return data;
  }

  /* ---------- 演示数据（全部虚构） ---------- */

  function demoBoxes(lang, today) {
    const zh = lang !== 'en';
    const org = zh ? '示例公司' : 'Sample Company';
    const names = zh
      ? ['2025 年合同', '消防检查记录', '设备台账', '巡检记录', '员工培训档案', '装修审批单', '维修工单', '会议纪要']
      : [
          '2025 contracts',
          'Fire inspection records',
          'Equipment register',
          'Patrol records',
          'Staff training files',
          'Renovation approvals',
          'Repair work orders',
          'Meeting minutes'
        ];
    const staff = Presets.DEMO_STAFF[zh ? 'zh-CN' : 'en'];
    const loc = function (area, row, layer) {
      return zh ? area + ' 区 ' + row + ' 排 ' + layer + ' 层' : 'Zone ' + area + ', row ' + row + ', shelf ' + layer;
    };
    const d = function (n) {
      return Core.addDays(today, n);
    };
    const list = [
      { status: 'in', location: loc('A', 1, 1), remark: '' },
      { status: 'out', location: loc('A', 1, 2), borrower: staff[0], borrowDate: d(-5), dueDate: d(9), remark: '' },
      { status: 'pending', location: loc('B', 2, 1), remark: zh ? '标签破损' : 'Label damaged' },
      { status: 'fixed', location: loc('B', 2, 2), remark: zh ? '已重新装订' : 'Rebound' },
      { status: 'out', location: loc('C', 1, 1), borrower: staff[1], borrowDate: d(-20), dueDate: d(-6), remark: '' },
      { status: 'in', location: loc('C', 1, 2), remark: '' },
      { status: 'in', location: loc('C', 2, 1), remark: zh ? '2026 年下半年' : 'Second half of 2026' },
      { status: 'in', location: loc('A', 2, 1), remark: '' }
    ];
    return list.map(function (b, i) {
      const box = Object.assign(
        { borrower: '', borrowDate: '', dueDate: '' },
        b,
        { id: 'b' + (i + 1), code: 'DA-' + String(i + 1).padStart(3, '0'), name: org + ' ' + names[i] },
        {}
      );
      box.history = [];
      if (i === 0) {
        box.history.push({
          id: 'l' + i + 'a',
          borrower: staff[2],
          outDate: d(-30),
          dueDate: d(-16),
          returnDate: d(-18)
        });
      }
      if (box.status === 'out') {
        box.history.push({
          id: 'l' + i + 'b',
          borrower: box.borrower,
          outDate: box.borrowDate,
          dueDate: box.dueDate,
          returnDate: ''
        });
      }
      return box;
    });
  }

  /** 演示抽查记录：today 之前 3 晚，全部填写，其中两条异常（一条已处理、一条待处理） */
  function demoInspection(data, lang, today, now) {
    const zh = lang !== 'en';
    const staff = Presets.DEMO_STAFF[zh ? 'zh-CN' : 'en'];
    const records = {};
    for (let k = 3; k >= 1; k--) {
      const date = Core.addDays(today, -k);
      const rows = Core.buildInspectionRows(data.inspection.slots, data.inspection.points, []);
      rows.forEach(function (r, i) {
        r.result = 'ok';
        r.situation = zh ? '正常' : 'Normal';
        r.inspector = staff[k % staff.length];
        if (k === 2 && i === 2) {
          r.result = 'issue';
          r.situation = zh ? '应急灯不亮' : 'Emergency light off';
          r.action = zh ? '已报修，次日更换' : 'Reported; replaced next day';
        }
        if (k === 1 && i === 6) {
          r.result = 'issue';
          r.situation = zh ? '通道有杂物堆放' : 'Exit blocked by boxes';
          r.action = '';
        }
      });
      records[date] = { rows: rows, updatedAt: now || 0 };
    }
    return records;
  }

  /**
   * 演示数据：6 名虚构人员，本月和上月按预设的轮换排班，示例档案盒（含逾期一盒）、最近 3 晚的抽查记录。
   * @param {string} ym 本月
   * @param {string} lang
   * @param {string} presetId
   * @param {string} today YYYY-MM-DD
   * @param {number} [now] 时间戳，写进 createdAt / updatedAt
   */
  function demoData(ym, lang, presetId, today, now) {
    const l = Presets.pickLang(lang);
    const d = emptyData(l, presetId, now);
    const p = Presets.get(presetId || Presets.DEFAULT_ID, l);
    const names = Presets.DEMO_STAFF[l];
    d.staff = names.map(function (n, i) {
      return { id: 's' + (i + 1), name: n };
    });
    const cycle = p.demoCycle;
    const anchor = Core.prevMonth(ym) + '-01';
    const offsets = {};
    d.staff.forEach(function (s, i) {
      offsets[s.id] = i % cycle.length;
    });
    const ids = d.staff.map(function (s) {
      return s.id;
    });
    [Core.prevMonth(ym), ym].forEach(function (m) {
      d.schedule[m] = Core.buildFillRows({
        ym: m,
        mode: 'cycle',
        pattern: cycle,
        anchor: anchor,
        offsets: offsets,
        staffIds: ids
      });
    });
    // 本月：第 2 人请两天假，演示考勤微调
    const leave = d.shiftTypes.find(function (t) {
      return t.kind === 'leave';
    });
    if (leave) {
      d.schedule[ym].s2['9'] = leave.id;
      d.schedule[ym].s2['10'] = leave.id;
    }
    d.adjustments[ym] = {
      s1: {
        work: 1,
        night: 0,
        rest: -1,
        leave: 0,
        note: l === 'en' ? 'Covered a day shift on the 15th' : '15 日顶班一天，补记白班'
      }
    };
    d.fill = {
      week: defaultFill().week,
      pattern: cycle.slice(),
      anchor: anchor,
      offsets: offsets,
      holidayShift: ''
    };
    const year = Core.ymParts(ym).year;
    d.holidays[year + 1 + '-01-01'] = { name: l === 'en' ? "New Year's Day" : '元旦', off: true };
    d.holidays[year + '-01-01'] = { name: l === 'en' ? "New Year's Day" : '元旦', off: true };
    d.boxes = demoBoxes(l, today);
    d.inspection.records = demoInspection(d, l, today, now);
    d.meta.setupDone = true;
    d.meta.demo = true;
    return d;
  }

  /* ---------- 校验与重建 ---------- */

  function sanitizeDays(row, errors, where) {
    const out = {};
    if (!isObj(row)) {
      errors.push(err('err.backup.item', { field: where }));
      return out;
    }
    Object.keys(row).forEach(function (k) {
      const d = Number(k);
      if (!/^\d{1,2}$/.test(k) || d < 1 || d > 31) {
        errors.push(err('err.backup.item', { field: where }));
        return;
      }
      const v = row[k];
      if (v === '' || v === null || v === undefined) return;
      if (!Core.isSafeId(v)) {
        errors.push(err('err.backup.item', { field: where }));
        return;
      }
      out[String(d)] = v;
    });
    return out;
  }

  function sanitizeSettings(s, errors) {
    const base = defaultSettings('zh-CN');
    const out = Object.assign({}, base);
    if (s === undefined) return out;
    if (!isObj(s)) {
      errors.push(err('err.backup.field', { field: 'settings' }));
      return out;
    }
    if (s.preset !== undefined) out.preset = Presets.IDS.indexOf(s.preset) >= 0 ? s.preset : 'custom';
    ['orgName', 'deptName', 'appTitle', 'inspectionTitle'].forEach(function (k) {
      if (s[k] === undefined) return;
      if (typeof s[k] !== 'string' || Core.charLen(s[k]) > SET_LIMITS[k]) {
        errors.push(err('err.backup.item', { field: 'settings.' + k }));
        return;
      }
      out[k] = s[k];
    });
    if (s.templates !== undefined) {
      if (!isObj(s.templates)) errors.push(err('err.backup.item', { field: 'settings.templates' }));
      else {
        out.templates = Object.assign({}, base.templates);
        TEMPLATE_KEYS.forEach(function (k) {
          const v = s.templates[k];
          if (v === undefined) return;
          if (typeof v !== 'string' || Core.charLen(v) > SET_LIMITS.template)
            errors.push(err('err.backup.item', { field: 'settings.templates.' + k }));
          else out.templates[k] = v;
        });
      }
    }
    if (s.signers !== undefined) {
      if (
        !Array.isArray(s.signers) ||
        s.signers.length > SET_LIMITS.signers ||
        !s.signers.every(function (x) {
          return typeof x === 'string' && Core.charLen(x) <= SET_LIMITS.signer;
        })
      )
        errors.push(err('err.backup.item', { field: 'settings.signers' }));
      else out.signers = s.signers.slice();
    }
    if (s.showSigners !== undefined) out.showSigners = !!s.showSigners;
    if (s.loanDays !== undefined) {
      if (!Number.isInteger(s.loanDays) || s.loanDays < 0 || s.loanDays > 365)
        errors.push(err('err.backup.item', { field: 'settings.loanDays' }));
      else out.loanDays = s.loanDays;
    }
    if (s.nightCutoff !== undefined) {
      if (!Number.isInteger(s.nightCutoff) || s.nightCutoff < 0 || s.nightCutoff > 12)
        errors.push(err('err.backup.item', { field: 'settings.nightCutoff' }));
      else out.nightCutoff = s.nightCutoff;
    }
    return out;
  }

  function sanitizeShiftTypes(list, errors) {
    if (!Array.isArray(list) || !list.length || list.length > Core.LIMITS.shiftTypes) {
      errors.push(err('err.backup.field', { field: 'shiftTypes' }));
      return null;
    }
    const seen = {};
    return list.map(function (t, i) {
      const ok =
        isObj(t) &&
        Core.isSafeId(t.id) &&
        !seen[t.id] &&
        typeof t.name === 'string' &&
        t.name.trim() &&
        Core.charLen(t.name) <= 20 &&
        Core.KINDS.indexOf(t.kind) >= 0 &&
        (t.color === undefined || Core.COLOR_RE.test(str(t.color))) &&
        (t.short === undefined || (typeof t.short === 'string' && Core.charLen(t.short) <= Core.LIMITS.shiftShort));
      if (!ok) {
        errors.push(err('err.backup.listItem', { field: 'shiftTypes', index: i + 1 }));
        return null;
      }
      seen[t.id] = true;
      return { id: t.id, name: t.name, short: str(t.short), color: t.color || '#cbd5e1', kind: t.kind };
    });
  }

  function sanitizeBox(b, i, version, errors) {
    if (!isObj(b)) {
      errors.push(err('err.backup.listItem', { field: 'boxes', index: i + 1 }));
      return null;
    }
    const status = version === 1 ? V1_STATUS[b.status] : b.status;
    const box = {
      id: Core.isSafeId(b.id) ? b.id : Core.genId('b'),
      code: str(b.code),
      name: str(b.name),
      location: str(b.location),
      status: status,
      borrower: str(b.borrower),
      borrowDate: str(b.borrowDate),
      dueDate: str(b.dueDate),
      remark: str(b.remark)
    };
    if (
      !box.code.trim() ||
      Boxes.STATUS.indexOf(status) < 0 ||
      (box.borrowDate && !Core.isDateStr(box.borrowDate)) ||
      (box.dueDate && !Core.isDateStr(box.dueDate))
    ) {
      errors.push(err('err.backup.listItem', { field: 'boxes', index: i + 1 }));
      return null;
    }
    box.history = [];
    if (b.history !== undefined) {
      if (!Array.isArray(b.history)) errors.push(err('err.backup.listItem', { field: 'boxes', index: i + 1 }));
      else
        b.history.slice(-Boxes.LIMITS.historyPerBox).forEach(function (h) {
          if (!isObj(h)) return;
          const rec = {
            id: Core.isSafeId(h.id) ? h.id : Core.genId('l'),
            borrower: str(h.borrower),
            outDate: Core.isDateStr(h.outDate) ? h.outDate : '',
            dueDate: Core.isDateStr(h.dueDate) ? h.dueDate : '',
            returnDate: Core.isDateStr(h.returnDate) ? h.returnDate : ''
          };
          if (h.note) rec.note = str(h.note).slice(0, 100);
          box.history.push(rec);
        });
    }
    return box;
  }

  function sanitizeInspection(o, version, errors) {
    if (!isObj(o) || !Array.isArray(o.points) || !Array.isArray(o.slots) || !isObj(o.records)) {
      errors.push(err('err.backup.field', { field: 'inspection' }));
      return null;
    }
    const points = [];
    o.points.forEach(function (p, i) {
      if (!isObj(p) || !Core.isSafeId(p.id) || typeof p.name !== 'string' || !p.name.trim()) {
        errors.push(err('err.backup.listItem', { field: 'inspection.points', index: i + 1 }));
        return;
      }
      points.push({ id: p.id, name: p.name });
    });
    const slots = [];
    o.slots.forEach(function (s, i) {
      if (typeof s !== 'string' || !s.trim()) {
        errors.push(err('err.backup.listItem', { field: 'inspection.slots', index: i + 1 }));
        return;
      }
      slots.push(s);
    });
    const records = {};
    Object.keys(o.records).forEach(function (date) {
      const rec = o.records[date];
      if (!Core.isDateStr(date) || !isObj(rec) || !Array.isArray(rec.rows)) {
        errors.push(err('err.backup.key', { field: 'inspection.records', key: String(date).slice(0, 20) }));
        return;
      }
      records[date] = {
        rows: rec.rows.filter(isObj).map(function (r) {
          const result = version === 1 ? (str(r.situation).trim() ? 'ok' : '') : str(r.result);
          return {
            slot: str(r.slot),
            point: str(r.point),
            result: Core.RESULTS.indexOf(result) >= 0 ? result : '',
            situation: str(r.situation),
            action: str(r.action),
            inspector: str(r.inspector)
          };
        }),
        updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : 0
      };
    });
    return { points: points, slots: slots, records: records };
  }

  /**
   * 解析并校验数据（备份文件或本地存储）。支持版本 1（上一版）和版本 2，版本 1 自动迁移。
   * @param {*} o JSON.parse 的结果
   * @param {object} [opt] { now }
   * @returns {{ok: boolean, errors: object[], data: object|null, migratedFrom: number|null, theme: string|null}}
   */
  function parseData(o, opt) {
    const now = (opt && opt.now) || null;
    const errors = [];
    const fail = function () {
      return { ok: false, errors: errors.slice(0, MAX_ERRORS), data: null, migratedFrom: null, theme: null };
    };
    if (!isObj(o)) {
      errors.push(err('err.backup.notObject'));
      return fail();
    }
    if (o.app !== undefined && o.app !== APP_ID) {
      errors.push(err('err.backup.otherApp'));
      return fail();
    }
    if (o.kind === SETTINGS_KIND) {
      errors.push(err('err.backup.isSettings'));
      return fail();
    }
    const v = o.version;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) {
      errors.push(err('err.backup.noVersion'));
      return fail();
    }
    if (v > DATA_VERSION) {
      errors.push(err('err.backup.tooNew', { version: v, max: DATA_VERSION }));
      return fail();
    }
    const d = emptyData('zh-CN', null, now);
    // 设置：版本 1 没有设置项，沿用上一版的固定写法（部门「安全部」，单位留空）
    if (v === 1) {
      d.settings.orgName = '';
      d.settings.deptName = '安全部';
      d.settings.preset = 'custom';
    } else d.settings = sanitizeSettings(o.settings, errors);

    // 人员
    if (!Array.isArray(o.staff)) errors.push(err('err.backup.field', { field: 'staff' }));
    else {
      const seen = {};
      d.staff = [];
      o.staff.forEach(function (s, i) {
        if (!isObj(s) || !Core.isSafeId(s.id) || seen[s.id] || typeof s.name !== 'string' || !s.name.trim()) {
          errors.push(err('err.backup.listItem', { field: 'staff', index: i + 1 }));
          return;
        }
        seen[s.id] = true;
        const item = { id: s.id, name: s.name };
        if (s.archived) item.archived = true;
        d.staff.push(item);
      });
    }
    const types = sanitizeShiftTypes(o.shiftTypes, errors);
    if (types)
      d.shiftTypes = types.filter(function (t) {
        return t;
      });

    // 排班与微调
    ['schedule', 'adjustments'].forEach(function (field) {
      const src = o[field];
      if (src === undefined && field === 'adjustments') return;
      if (!isObj(src)) {
        errors.push(err('err.backup.field', { field: field }));
        return;
      }
      const out = {};
      Object.keys(src).forEach(function (ym) {
        if (!Core.isYm(ym) || !isObj(src[ym])) {
          errors.push(err('err.backup.key', { field: field, key: String(ym).slice(0, 20) }));
          return;
        }
        const month = {};
        Object.keys(src[ym]).forEach(function (sid) {
          if (!Core.isSafeId(sid)) {
            errors.push(err('err.backup.key', { field: field, key: String(sid).slice(0, 20) }));
            return;
          }
          if (field === 'schedule') month[sid] = sanitizeDays(src[ym][sid], errors, field);
          else {
            const a = src[ym][sid];
            if (!isObj(a)) {
              errors.push(err('err.backup.key', { field: field, key: sid }));
              return;
            }
            const adj = { note: str(a.note) };
            Core.STAT_KEYS.forEach(function (k) {
              const n = Number(a[k]) || 0;
              adj[k] = Number.isInteger(n) && Math.abs(n) <= 31 ? n : 0;
            });
            month[sid] = adj;
          }
        });
        out[ym] = month;
      });
      d[field] = out;
    });

    // 档案盒
    if (!Array.isArray(o.boxes)) errors.push(err('err.backup.field', { field: 'boxes' }));
    else {
      if (o.boxes.length > Boxes.LIMITS.totalBoxes) errors.push(err('err.backup.field', { field: 'boxes' }));
      d.boxes = o.boxes
        .slice(0, Boxes.LIMITS.totalBoxes)
        .map(function (b, i) {
          return sanitizeBox(b, i, v, errors);
        })
        .filter(Boolean);
    }

    const ins = sanitizeInspection(o.inspection, v, errors);
    if (ins) d.inspection = ins;

    // 节假日
    if (o.holidays !== undefined) {
      if (!isObj(o.holidays)) errors.push(err('err.backup.field', { field: 'holidays' }));
      else
        Object.keys(o.holidays).forEach(function (date) {
          const hd = o.holidays[date];
          if (!Core.isDateStr(date) || !isObj(hd) || typeof hd.name !== 'string') {
            errors.push(err('err.backup.key', { field: 'holidays', key: String(date).slice(0, 20) }));
            return;
          }
          d.holidays[date] = { name: hd.name.slice(0, Core.LIMITS.holidayName), off: hd.off !== false };
        });
    }

    // 快速填充模板（只是记忆，坏了就用默认值，不报错）
    if (isObj(o.fill)) {
      const f = o.fill;
      const ids = function (a, n) {
        return Array.isArray(a) && (n === undefined || a.length === n)
          ? a.map(function (x) {
              return Core.isSafeId(x) ? x : '';
            })
          : null;
      };
      d.fill.week = ids(f.week, 7) || d.fill.week;
      d.fill.pattern = (ids(f.pattern) || []).slice(0, 14);
      d.fill.anchor = Core.isDateStr(f.anchor) ? f.anchor : '';
      d.fill.holidayShift = Core.isSafeId(f.holidayShift) ? f.holidayShift : '';
      if (isObj(f.offsets))
        Object.keys(f.offsets).forEach(function (k) {
          const n = Number(f.offsets[k]);
          if (Core.isSafeId(k) && Number.isInteger(n) && n >= 0 && n < 14) d.fill.offsets[k] = n;
        });
    }

    // 元数据
    const m = isObj(o.meta) ? o.meta : {};
    const num = function (x) {
      return typeof x === 'number' && isFinite(x) ? x : null;
    };
    d.meta = {
      createdAt: num(m.createdAt) || now,
      lastBackupAt: num(m.lastBackupAt),
      lastChangeAt: num(m.lastChangeAt),
      rev: Number.isInteger(m.rev) && m.rev >= 0 ? m.rev : 0,
      setupDone: v === 1 ? true : !!m.setupDone,
      demo: !!m.demo
    };
    if (errors.length) return fail();
    return {
      ok: true,
      errors: [],
      data: d,
      migratedFrom: v < DATA_VERSION ? v : null,
      theme: typeof m.theme === 'string' ? m.theme : null
    };
  }

  /* ---------- 设置单独导入导出（方便多台电脑统一配置，不含人员和记录） ---------- */

  function exportSettings(data) {
    return {
      app: APP_ID,
      kind: SETTINGS_KIND,
      version: DATA_VERSION,
      settings: Core.clone(data.settings),
      shiftTypes: Core.clone(data.shiftTypes),
      inspection: { points: Core.clone(data.inspection.points), slots: data.inspection.slots.slice() },
      holidays: Core.clone(data.holidays)
    };
  }

  /**
   * 校验设置文件。
   * @returns {{ok: boolean, errors: object[], value: object|null}}
   */
  function parseSettingsFile(o) {
    const errors = [];
    if (!isObj(o) || o.kind !== SETTINGS_KIND) {
      errors.push(err('err.settingsFile.kind'));
      return { ok: false, errors: errors, value: null };
    }
    if (o.version > DATA_VERSION) {
      errors.push(err('err.backup.tooNew', { version: o.version, max: DATA_VERSION }));
      return { ok: false, errors: errors, value: null };
    }
    const fake = {
      version: DATA_VERSION,
      settings: o.settings,
      staff: [],
      shiftTypes: o.shiftTypes,
      schedule: {},
      boxes: [],
      holidays: o.holidays || {},
      inspection: {
        points: (o.inspection || {}).points,
        slots: (o.inspection || {}).slots,
        records: {}
      }
    };
    const r = parseData(fake);
    if (!r.ok) return { ok: false, errors: r.errors, value: null };
    return {
      ok: true,
      errors: [],
      value: {
        settings: r.data.settings,
        shiftTypes: r.data.shiftTypes,
        points: r.data.inspection.points,
        slots: r.data.inspection.slots,
        holidays: r.data.holidays
      }
    };
  }

  /**
   * 校验设置表单。
   * @returns {object[]} 错误列表
   */
  function validateSettings(s) {
    const errors = [];
    ['orgName', 'deptName', 'appTitle', 'inspectionTitle'].forEach(function (k) {
      if (Core.charLen(str(s[k])) > SET_LIMITS[k])
        errors.push(err('err.settings.tooLong', { field: k, max: SET_LIMITS[k] }));
    });
    if (!str(s.inspectionTitle).trim()) errors.push(err('err.settings.required', { field: 'inspectionTitle' }));
    TEMPLATE_KEYS.forEach(function (k) {
      const v = str((s.templates || {})[k]);
      if (!v.trim()) errors.push(err('err.settings.required', { field: 'template.' + k }));
      else if (Core.charLen(v) > SET_LIMITS.template)
        errors.push(err('err.settings.tooLong', { field: 'template.' + k, max: SET_LIMITS.template }));
    });
    const signers = s.signers || [];
    if (signers.length > SET_LIMITS.signers) errors.push(err('err.settings.signers', { max: SET_LIMITS.signers }));
    signers.forEach(function (x) {
      if (Core.charLen(x) > SET_LIMITS.signer)
        errors.push(err('err.settings.tooLong', { field: 'signers', max: SET_LIMITS.signer }));
    });
    if (!Number.isInteger(s.loanDays) || s.loanDays < 0 || s.loanDays > 365)
      errors.push(err('err.settings.range', { field: 'loanDays', min: 0, max: 365 }));
    if (!Number.isInteger(s.nightCutoff) || s.nightCutoff < 0 || s.nightCutoff > 12)
      errors.push(err('err.settings.range', { field: 'nightCutoff', min: 0, max: 12 }));
    return errors;
  }

  /** 把逗号 / 顿号 / 换行分隔的签字栏文字拆成数组 */
  function parseSigners(text) {
    return str(text)
      .split(/[,，、;；\n]+/)
      .map(function (x) {
        return x.trim();
      })
      .filter(Boolean);
  }

  function sameList(a, b) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every(function (x, i) {
        return x === b[i];
      })
    );
  }

  /**
   * 按界面语言显示设置：打印表头模板、签字栏、抽查模块名称如果还是某种语言的默认值，就换成当前语言的默认值；
   * 用户自己改过的保持原样。这样中文界面建的数据切到英文界面后，打印标题和导出表头也跟着变成英文。
   * 只影响显示和导出，不改存储里的数据。
   * @param {object} settings
   * @param {string} lang
   * @returns {object} 新对象（不修改 settings）
   */
  function localizeSettings(settings, lang) {
    const l = Presets.pickLang(lang);
    const out = Object.assign({}, settings, { templates: Object.assign({}, settings.templates || {}) });
    TEMPLATE_KEYS.forEach(function (k) {
      const v = out.templates[k];
      const isDefault = Presets.LANGS.some(function (x) {
        return Presets.TEMPLATES[x][k] === v;
      });
      if (isDefault) out.templates[k] = Presets.TEMPLATES[l][k];
    });
    if (
      Presets.LANGS.some(function (x) {
        return sameList(out.signers, Presets.SIGNERS[x]);
      })
    )
      out.signers = Presets.SIGNERS[l].slice();
    const title = Presets.inspectionTitleIn(out.inspectionTitle, l);
    if (title) out.inspectionTitle = title;
    return out;
  }

  /** 打印表头模板变量 */
  function templateVars(settings, extra) {
    return Object.assign(
      {
        org: settings.orgName,
        dept: settings.deptName,
        inspection: settings.inspectionTitle
      },
      extra || {}
    );
  }

  /** 生成某种文档的标题 */
  function docTitle(settings, kind, extra) {
    return Core.fillTemplate((settings.templates || {})[kind] || '', templateVars(settings, extra));
  }

  function needBackupReminder(meta, now) {
    if (!meta || !meta.lastChangeAt) return false;
    if (!meta.lastBackupAt) return true;
    if (meta.lastChangeAt <= meta.lastBackupAt) return false;
    return now - meta.lastBackupAt > BACKUP_DAYS * Core.DAY_MS;
  }

  return {
    APP_ID: APP_ID,
    DATA_VERSION: DATA_VERSION,
    BACKUP_DAYS: BACKUP_DAYS,
    SETTINGS_KIND: SETTINGS_KIND,
    SET_LIMITS: SET_LIMITS,
    TEMPLATE_KEYS: TEMPLATE_KEYS,
    defaultSettings: defaultSettings,
    defaultFill: defaultFill,
    emptyData: emptyData,
    applyPreset: applyPreset,
    demoData: demoData,
    parseData: parseData,
    exportSettings: exportSettings,
    parseSettingsFile: parseSettingsFile,
    validateSettings: validateSettings,
    parseSigners: parseSigners,
    localizeSettings: localizeSettings,
    templateVars: templateVars,
    docTitle: docTitle,
    needBackupReminder: needBackupReminder
  };
});
