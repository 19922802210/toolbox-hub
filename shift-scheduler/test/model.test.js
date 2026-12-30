'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/model.js');
const { makeProject } = require('./helpers.js');

test('新建项目：默认三班倒、默认规则与权重', () => {
  const p = M.createProject({ lang: 'zh-CN', start: '2027-02-01' });
  assert.equal(p.period.days, 28);
  assert.equal(p.shifts.length, 3);
  assert.equal(p.shifts[2].name, '夜班');
  assert.equal(p.rules.maxPerDay.value, 1);
  assert.deepEqual(p.weights, M.DEFAULT_WEIGHTS);
  const en = M.createProject({ lang: 'en', start: '2027-02-01' });
  assert.equal(en.shifts[0].name, 'Early');
});

test('规范化：裁剪范围、去掉无效引用、去重排序日期', () => {
  const p = M.normalizeProject({
    period: { start: '2027-03-01', days: 999, holidays: ['2027-03-02', 'bad', '2027-03-02'] },
    skills: [
      { id: 'k1', name: '消防证' },
      { id: 'k1', name: '重复' },
      { id: 'bad id', name: 'x' }
    ],
    shifts: [{ id: 's1', name: '早班', start: '07:00', end: '15:00', color: 'red' }],
    people: [
      {
        id: 'p1',
        name: '张三',
        skills: ['k1', 'kX'],
        leave: ['2027-03-05', '2027-03-01', '2027-03-05'],
        maxNights: -3,
        wantShifts: ['s1', 'sX']
      },
      { id: 'p1', name: '重复 ID' }
    ],
    demand: {
      defaults: { workday: { s1: 500, sX: 2 } },
      skillRules: [{ id: 'r1', shiftId: 's1', skillId: 'kX', min: 1 }]
    },
    rules: { minRest: { on: true, hours: 11.3 } },
    locks: { 'p1|2027-03-03': 's1+sX', 'pX|2027-03-03': 's1' }
  });
  assert.equal(p.period.days, 62);
  assert.deepEqual(p.period.holidays, ['2027-03-02']);
  assert.equal(p.skills.length, 1);
  assert.equal(p.shifts[0].color, M.PALETTE[0]);
  assert.equal(p.people.length, 1);
  assert.deepEqual(p.people[0].skills, ['k1']);
  assert.deepEqual(p.people[0].leave, ['2027-03-01', '2027-03-05']);
  assert.equal(p.people[0].maxNights, 0);
  assert.deepEqual(p.people[0].wantShifts, ['s1']);
  assert.equal(p.demand.defaults.workday.s1, 99);
  assert.equal(p.demand.defaults.weekend.s1, 0);
  assert.equal(p.demand.skillRules.length, 0);
  assert.equal(p.rules.minRest.hours, 11.5);
  assert.deepEqual(p.locks, { 'p1|2027-03-03': 's1' });
});

test('规范化是幂等的', () => {
  const p = makeProject({ people: 4 });
  assert.deepEqual(M.normalizeProject(M.normalizeProject(p)), p);
});

test('导入前结构校验：报告错误代码', () => {
  assert.deepEqual(M.validateProjectData(null).errors, ['notObject']);
  assert.ok(
    M.validateProjectData({ format: 'other', period: { start: '2027-01-01' }, shifts: [], people: [] }).errors.includes(
      'wrongFormat'
    )
  );
  assert.ok(
    M.validateProjectData({ version: 99, period: { start: '2027-01-01' }, shifts: [], people: [] }).errors.includes(
      'tooNew'
    )
  );
  assert.ok(M.validateProjectData({ period: { start: 'x' }, shifts: [], people: [] }).errors.includes('badStart'));
  assert.ok(
    M.validateProjectData({ period: { start: '2027-01-01', days: 3 }, shifts: [], people: [] }).errors.includes(
      'badDays'
    )
  );
  assert.equal(M.validateProjectData({ period: { start: '2027-01-01', days: 7 }, shifts: [], people: [] }).ok, true);
});

test('需求：单日覆盖优先于日期类型默认值；节假日优先于周末', () => {
  const p = makeProject({
    days: 7,
    start: '2027-03-01',
    holidays: ['2027-03-06'],
    overrides: { '2027-03-02': { s1: 4 } }
  });
  p.demand.defaults.weekend.s1 = 3;
  p.demand.defaults.holiday.s1 = 5;
  assert.equal(M.dayTypeOf(p, '2027-03-01'), 'workday');
  assert.equal(M.dayTypeOf(p, '2027-03-06'), 'holiday'); // 周六但标为节假日
  assert.equal(M.dayTypeOf(p, '2027-03-07'), 'weekend');
  assert.equal(M.demandFor(p, '2027-03-02', 's1'), 4);
  assert.equal(M.demandFor(p, '2027-03-06', 's1'), 5);
  assert.equal(M.demandFor(p, '2027-03-07', 's1'), 3);
});

test('个人限制：个人值优先，规则关闭时不限', () => {
  const p = makeProject({
    people: 2,
    personExtra: [{ maxNights: 3 }],
    rules: { maxNights: { value: 5 }, maxConsecutive: { days: 4 } }
  });
  assert.equal(M.personLimits(p, p.people[0]).maxNights, 3);
  assert.equal(M.personLimits(p, p.people[1]).maxNights, 5);
  assert.equal(M.personLimits(p, p.people[1]).maxConsecutive, 4);
  p.rules.maxNights.on = false;
  assert.equal(M.personLimits(p, p.people[0]).maxNights, null);
});

test('编译：需求上下限、关闭约束组后放宽', () => {
  const p = makeProject({ people: 3, days: 7, demand: [1, 1, 1], personExtra: [{ leave: ['2027-03-02'] }] });
  const inst = M.compile(p);
  assert.equal(inst.G, 21);
  assert.equal(inst.lo[0], 1);
  assert.equal(inst.hi[0], 1);
  assert.equal(inst.persons[0].leave[1], 1);
  const relaxed = M.compile(p, {
    disabled: new Set(['demand:2027-03-01:s1', 'rule:noOverstaff', 'leave:p1:2027-03-02'])
  });
  assert.equal(relaxed.lo[0], 0);
  assert.ok(relaxed.hi[0] > 10);
  assert.equal(relaxed.persons[0].leave[1], 0);
  assert.equal(relaxed.noOverstaff, false);
});

test('冲突表：夜班后接早班违反 12 小时休息；跨零点重叠总是冲突', () => {
  const p = makeProject();
  const inst = M.compile(p);
  // 夜班 23:00–07:00，次日早班 07:00 开始：间隔 0
  assert.equal(M.conflicts(inst, 0, 2, 1, 0), true);
  // 中班 15:00–23:00，次日早班 07:00：间隔 8 小时
  assert.equal(M.conflicts(inst, 0, 1, 1, 0), true);
  // 早班后次日中班：间隔 24 小时
  assert.equal(M.conflicts(inst, 0, 0, 1, 1), false);
  // 夜班接夜班：间隔 16 小时
  assert.equal(M.conflicts(inst, 0, 2, 1, 2), false);
  // 参数顺序无关
  assert.equal(M.conflicts(inst, 1, 0, 0, 2), true);
  p.rules.minRest.on = false;
  const loose = M.compile(p);
  assert.equal(M.conflicts(loose, 0, 1, 1, 0), false);
  assert.equal(M.conflicts(loose, 0, 2, 1, 0), false); // 07:00 结束、07:00 开始，不重叠
  const long = makeProject({
    shifts: [
      { id: 'x', name: '长班', start: '20:00', end: '10:00' },
      { id: 'y', name: '早', start: '08:00', end: '12:00' }
    ],
    rules: { minRest: { on: false } }
  });
  assert.equal(M.conflicts(M.compile(long), 0, 0, 1, 1), true); // 次日 08:00 时长班还没结束
});

test('约束组清单：覆盖规则、个人限制、请假、需求、技能、锁定', () => {
  const p = makeProject({
    people: 2,
    days: 7,
    skills: [{ id: 'k1', name: '消防证' }],
    skillRules: [{ id: 'r1', shiftId: '*', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] }],
    personExtra: [{ leave: ['2027-03-03'], dayOnly: true, minShifts: 2, maxShifts: 5, skills: ['k1'] }],
    rules: { maxNights: { value: 3 } },
    locks: { 'p2|2027-03-04': 's1' }
  });
  const ids = M.listGroups(p).map((g) => g.id);
  for (const id of [
    'rule:maxPerDay',
    'rule:minRest',
    'rule:noOverstaff',
    'consec:p1',
    'nights:p1',
    'minShifts:p1',
    'maxShifts:p1',
    'dayOnly:p1',
    'leave:p1:2027-03-03',
    'demand:2027-03-01:s1',
    'skill:2027-03-01:s3:r1',
    'lock:p2:2027-03-04'
  ])
    assert.ok(ids.includes(id), '缺少 ' + id);
});

test('方案与掩码互转：按日期对齐（周期改了也能对上）', () => {
  const p = makeProject({ people: 2, days: 7 });
  const plan = {
    id: 'pl1',
    start: '2027-02-27',
    days: 7,
    rows: { p1: ['s1', 's2', 's3', '', 's1', '', ''], p2: ['', '', '', 's1+s2', '', '', ''] }
  };
  const masks = M.planToMasks(p, plan);
  // 方案从 2 月 27 日开始，项目从 3 月 1 日开始：项目第 0 天 = 方案第 2 天
  assert.equal(masks[0], 1 << 2);
  assert.equal(masks[2], 1 << 0);
  assert.equal(masks[7 + 1], (1 << 0) | (1 << 1));
  const rows = M.masksToRows(p, M.planToMasks(p, Object.assign({}, plan, { start: '2027-03-01' })), M.compile(p));
  assert.deepEqual(rows.p1, plan.rows.p1);
  assert.deepEqual(rows.p2, plan.rows.p2);
});

test('指纹：只随求解相关内容变化', () => {
  const p = makeProject();
  const f0 = M.solveFingerprint(p);
  const q = M.clone(p);
  q.meta.name = '改名';
  q.people[0].note = '备注';
  q.weights.fairShifts = 1;
  assert.equal(M.solveFingerprint(q), f0);
  q.people[0].leave = ['2027-03-02'];
  assert.notEqual(M.solveFingerprint(q), f0);
});

test('新 ID 符合字符集且不重复', () => {
  const set = new Set();
  for (let i = 0; i < 500; i++) {
    const id = M.uid('p');
    assert.match(id, M.ID_RE);
    set.add(id);
  }
  assert.equal(set.size, 500);
});
