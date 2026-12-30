'use strict';
/* 单测共用：小项目构造器（全部虚构数据） */
const M = require('../js/core/model.js');

/**
 * 构造一个最小项目：n 人、days 天、默认三班倒；opts 覆盖任意字段。
 * @param {{people?: number, days?: number, start?: string, demand?: number[], rules?: object, shifts?: object[]}} [opts]
 */
function makeProject(opts) {
  const o = opts || {};
  const names = ['张三', '李四', '王五', '赵六', '钱七', '孙八', '周九', '吴十', '郑一', '冯二', '陈三', '褚四'];
  const n = o.people || 6;
  const shifts = o.shifts || [
    { id: 's1', name: '早班', code: '早', color: '#3b82f6', start: '07:00', end: '15:00', night: 'auto', category: '' },
    { id: 's2', name: '中班', code: '中', color: '#f59e0b', start: '15:00', end: '23:00', night: 'auto', category: '' },
    { id: 's3', name: '夜班', code: '夜', color: '#8b5cf6', start: '23:00', end: '07:00', night: 'auto', category: '' }
  ];
  const dem = o.demand || shifts.map(() => 1);
  const map = {};
  shifts.forEach((s, i) => (map[s.id] = dem[i]));
  const people = [];
  for (let i = 0; i < n; i++) {
    people.push(
      Object.assign(
        {
          id: 'p' + (i + 1),
          name: names[i % names.length] + (i >= names.length ? String(i) : ''),
          skills: [],
          minShifts: null,
          maxShifts: null,
          maxConsecutive: null,
          maxNights: null,
          dayOnly: false,
          leave: [],
          wantShifts: [],
          avoidShifts: [],
          wantDates: [],
          avoidDates: [],
          note: ''
        },
        (o.personExtra && o.personExtra[i]) || {}
      )
    );
  }
  const rules = M.clone(M.DEFAULT_RULES);
  if (o.rules) {
    for (const k of Object.keys(o.rules)) rules[k] = Object.assign({}, rules[k], o.rules[k]);
  }
  return M.normalizeProject({
    meta: { name: '测试项目', org: '示例公司' },
    period: { start: o.start || '2027-03-01', days: o.days || 7, weekendDays: [0, 6], holidays: o.holidays || [] },
    skills: o.skills || [],
    shifts,
    people,
    demand: {
      defaults: { workday: Object.assign({}, map), weekend: Object.assign({}, map), holiday: Object.assign({}, map) },
      overrides: o.overrides || {},
      skillRules: o.skillRules || []
    },
    rules,
    weights: M.clone(M.DEFAULT_WEIGHTS),
    solver: { seed: 1, timeLimitSec: 20, effort: 'quick' },
    locks: o.locks || {}
  });
}

/** 把「人员下标 → 每天班次 ID 字符串」写成掩码矩阵，便于构造校验器测试数据 */
function masksFrom(project, table) {
  const D = project.period.days;
  const idx = new Map(project.shifts.map((s, i) => [s.id, i]));
  const masks = new Uint16Array(project.people.length * D);
  table.forEach((row, p) => {
    row.forEach((v, d) => {
      if (!v) return;
      let m = 0;
      for (const sid of v.split('+')) m |= 1 << idx.get(sid);
      masks[p * D + d] = m;
    });
  });
  return masks;
}

module.exports = { makeProject, masksFrom };
