'use strict';
/* 硬约束校验器：每条规则单独构造违反和不违反的排班 */
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../js/core/validator.js');
const { makeProject, masksFrom } = require('./helpers.js');

const rulesOf = (vs) => vs.map((v) => v.rule).sort();

// 3 人 × 7 天，每天早中夜各 1 人：轮转「早早中中夜夜休」类型的合法排班
function legal(p) {
  return masksFrom(p, [
    ['s1', 's1', 's2', 's2', 's3', 's3', ''],
    ['s2', 's2', 's3', 's3', '', 's1', 's1'],
    ['s3', 's3', '', 's1', 's1', 's2', 's2']
  ]);
}

function base(extra) {
  // 关闭人数检查以外的干扰：需求每班 1 人，但第 7 天和其他空位用不超编放宽
  return makeProject(
    Object.assign({ people: 3, days: 7, demand: [1, 1, 1], rules: { noOverstaff: { on: false } } }, extra || {})
  );
}

test('合法排班没有违规（不含人数）', () => {
  const p = base();
  const vs = V.validate(p, legal(p)).filter((v) => v.rule !== 'understaffed');
  assert.deepEqual(vs, []);
});

test('请假日排班被标出，规则关闭后不再报', () => {
  const p = base({ personExtra: [{ leave: ['2027-03-01'] }] });
  const vs = V.validate(p, legal(p));
  const v = vs.find((x) => x.rule === 'leave');
  assert.ok(v);
  assert.deepEqual(v.cells, [[0, 0]]);
  p.rules.leave.on = false;
  assert.ok(!V.validate(p, legal(p)).some((x) => x.rule === 'leave'));
});

test('只上白班的人排了夜班', () => {
  const p = base({ personExtra: [{}, { dayOnly: true }] });
  const v = V.validate(p, legal(p)).filter((x) => x.rule === 'dayOnly');
  assert.equal(v.length, 2); // 第 3、4 天夜班
  assert.deepEqual(
    v.map((x) => x.date),
    ['2027-03-03', '2027-03-04']
  );
});

test('每天最多一个班', () => {
  const p = base({
    shifts: [
      { id: 'a', name: '上午', start: '08:00', end: '12:00' },
      { id: 'b', name: '下午', start: '13:00', end: '17:00' }
    ],
    demand: [1, 1],
    rules: { minRest: { on: false }, noOverstaff: { on: false } }
  });
  const m = masksFrom(p, [['a+b'], [], []]);
  assert.deepEqual(rulesOf(V.validate(p, m).filter((x) => x.rule === 'maxPerDay')), ['maxPerDay']);
  p.rules.maxPerDay.value = 2;
  assert.ok(!V.validate(p, m).some((x) => x.rule === 'maxPerDay'));
});

test('时间重叠（物理约束，规则全关也要报）', () => {
  const p = base({
    shifts: [
      { id: 'a', name: '长班', start: '08:00', end: '20:00' },
      { id: 'b', name: '短班', start: '12:00', end: '16:00' }
    ],
    demand: [1, 1],
    rules: { maxPerDay: { on: false }, minRest: { on: false }, noOverstaff: { on: false } }
  });
  const m = masksFrom(p, [['a+b'], [], []]);
  const v = V.validate(p, m).find((x) => x.rule === 'overlap');
  assert.ok(v, '应报时间重叠');
});

test('最少休息：夜班后接早班、中班后接早班都违反 12 小时', () => {
  const p = base();
  const m = masksFrom(p, [
    ['s3', 's1'],
    ['s2', 's1'],
    ['s1', 's2']
  ]);
  const v = V.validate(p, m).filter((x) => x.rule === 'minRest');
  assert.equal(v.length, 2);
  const night = v.find((x) => x.pid === 'p1');
  assert.equal(night.params.gapHours, 0);
  assert.deepEqual(night.cells, [
    [0, 0],
    [0, 1]
  ]);
  assert.equal(v.find((x) => x.pid === 'p2').params.gapHours, 8);
  p.rules.minRest.hours = 8;
  assert.equal(V.validate(p, m).filter((x) => x.rule === 'minRest').length, 1);
});

test('最多连续上班天数（个人值优先）', () => {
  const p = base({ days: 7, rules: { maxConsecutive: { days: 3 } }, personExtra: [{}, { maxConsecutive: 6 }] });
  const m = masksFrom(p, [['s1', 's1', 's1', 's1', '', 's1', 's1'], ['s2', 's2', 's2', 's2', 's2', '', ''], []]);
  const v = V.validate(p, m).filter((x) => x.rule === 'maxConsecutive');
  assert.equal(v.length, 1);
  assert.equal(v[0].pid, 'p1');
  assert.deepEqual([v[0].params.from, v[0].params.to, v[0].params.count], ['2027-03-01', '2027-03-04', 4]);
  assert.equal(v[0].cells.length, 4);
});

test('夜班上限、班次上下限', () => {
  const p = base({ personExtra: [{ maxNights: 1, maxShifts: 3 }, { minShifts: 4 }] });
  const m = masksFrom(p, [['s3', 's3', '', '', 's1', 's1', ''], ['s1'], []]);
  const vs = V.validate(p, m);
  assert.ok(vs.some((x) => x.rule === 'maxNights' && x.pid === 'p1' && x.params.count === 2));
  assert.ok(vs.some((x) => x.rule === 'maxShifts' && x.pid === 'p1' && x.params.count === 4));
  assert.ok(vs.some((x) => x.rule === 'minShifts' && x.pid === 'p2' && x.params.count === 1));
  assert.ok(V.personSet(vs).has('p1'));
});

test('人数不足与超编', () => {
  const p = makeProject({ people: 3, days: 7, demand: [1, 1, 1] });
  const m = masksFrom(p, [['s1'], ['s1'], []]);
  const vs = V.validate(p, m).filter((x) => x.date === '2027-03-01');
  assert.ok(vs.some((x) => x.rule === 'overstaffed' && x.sid === 's1' && x.params.count === 2));
  assert.ok(vs.some((x) => x.rule === 'understaffed' && x.sid === 's2'));
  assert.ok(V.groupSet(vs).has('0,0'));
  p.rules.noOverstaff.on = false;
  assert.ok(!V.validate(p, m).some((x) => x.rule === 'overstaffed'));
});

test('技能覆盖：每个班次至少 1 名持证', () => {
  const p = base({
    skills: [{ id: 'k1', name: '消防证' }],
    skillRules: [{ id: 'r1', shiftId: '*', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] }],
    personExtra: [{ skills: ['k1'] }]
  });
  const vs = V.validate(p, legal(p)).filter((x) => x.rule === 'skill');
  // 第 1 天：张三上早班（持证），李四中班、王五夜班不持证 → 2 条
  assert.equal(vs.filter((x) => x.date === '2027-03-01').length, 2);
  p.rules.skills.on = false;
  assert.equal(V.validate(p, legal(p)).filter((x) => x.rule === 'skill').length, 0);
});

test('锁定格：排班与锁定值不同时报错', () => {
  const p = base({ locks: { 'p1|2027-03-01': 's2', 'p2|2027-03-02': '' } });
  const vs = V.validate(p, legal(p)).filter((x) => x.rule === 'lock');
  assert.equal(vs.length, 2);
  assert.ok(V.cellSet(vs).has('0,0'));
  assert.ok(V.cellSet(vs).has('1,1'));
});
