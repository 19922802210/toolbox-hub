'use strict';
/* 无解诊断：必要条件检查、极小冲突集（逐条验证）、放宽建议、超时如实说明 */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/model.js');
const Solver = require('../js/core/solver.js');
const Dg = require('../js/core/diagnose.js');
const V = require('../js/core/validator.js');
const Samples = require('../js/core/samples.js');
const Desc = require('../js/core/describe.js');
const I18N = require('../js/i18n/i18n.js');
const { makeProject } = require('./helpers.js');

const packs = { 'zh-CN': require('../js/i18n/zh-CN.js'), en: require('../js/i18n/en.js') };
const zh = I18N.create(packs, 'zh-CN');

function diagnose(p, opts) {
  return Solver.runSync(Dg.diagnose(p, Object.assign({ timeLimitMs: 30000 }, opts || {})));
}

/** 独立判断：只让 active 里的约束组生效时是否可解（找到解时再用校验器核对物理约束） */
function feasibleWith(project, active) {
  const all = M.listGroups(project).map((g) => g.id);
  const on = new Set(active);
  const inst = M.compile(project, { disabled: new Set(all.filter((id) => !on.has(id))) });
  const r = Solver.runSync(Solver.feasible(inst, { seed: 3 }));
  if (r.status === 'feasible') {
    const overlaps = V.validate(project, r.masks).filter((v) => v.rule === 'overlap');
    assert.deepEqual(overlaps, [], '找到的解不应有时间重叠');
  }
  return r.status;
}

function solveOk(p) {
  const r = Solver.runSync(Solver.solve(p, { effort: 'quick' }));
  if (r.status === 'ok') assert.deepEqual(V.validate(p, r.masks), []);
  return r.status === 'ok';
}

test('「张三 12 日请假 + 当日需要全员」：报冲突，冲突集包含这两条', () => {
  const p = makeProject({
    people: 6,
    days: 14,
    start: '2027-03-01',
    demand: [1, 1, 1],
    overrides: { '2027-03-12': { s1: 2, s2: 2, s3: 2 } },
    personExtra: [{ leave: ['2027-03-12'] }]
  });
  assert.equal(p.people[0].name, '张三');
  const dg = diagnose(p);
  assert.equal(dg.status, 'conflict');
  const c = dg.checks[0];
  assert.ok(c.groups.includes('leave:p1:2027-03-12'), '冲突集应包含张三的请假');
  assert.ok(
    c.groups.some((g) => g.startsWith('demand:2027-03-12:')),
    '冲突集应包含当天的需求'
  );
  const text = Desc.createDescriber(p, zh).check(c);
  assert.match(text, /3 月 12 日/);
  assert.match(text, /张三（请假）/);
  // 至少一条建议在完整项目上验证可行，并且应用后真的能排出来
  const ok = c.suggestions.find((s) => s.effect === 'feasible');
  assert.ok(ok, '应有已验证可行的建议');
  assert.equal(solveOk(Dg.applyPatches(p, ok.patches)), true);
});

test('单个班次人手不足：说明里列出能上的人和不能上的原因', () => {
  const p = makeProject({
    people: 4,
    days: 7,
    demand: [1, 1, 1],
    overrides: { '2027-03-03': { s3: 3 } },
    personExtra: [{ dayOnly: true }, { leave: ['2027-03-03'] }]
  });
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'shiftShort');
  assert.ok(c);
  assert.equal(c.params.need, 3);
  assert.equal(c.params.have, 2);
  const text = Desc.createDescriber(p, zh).check(c);
  assert.match(text, /3 月 3 日夜班需要 3 人，但当天能上这个班的只有 2 人（王五、赵六）/);
  assert.match(text, /张三（只上白班）/);
  assert.match(text, /李四（请假）/);
  const low = c.suggestions.find((s) => s.type === 'lowerDemand');
  assert.equal(low.params.to, 2);
});

test('夜班上限导致无解：夜班总需求超过上限之和', () => {
  const p = makeProject({ people: 4, days: 14, demand: [1, 1, 1], rules: { maxNights: { value: 3 } } });
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'nightShort');
  assert.ok(c, '应报夜班不足');
  assert.equal(c.params.need, 14);
  assert.equal(c.params.cap, 12);
  assert.ok(c.groups.includes('nights:p1'));
  const sug = c.suggestions.find((s) => s.type === 'raiseNights');
  assert.ok(sug);
  assert.equal(sug.effect, 'feasible');
  assert.equal(solveOk(Dg.applyPatches(p, sug.patches)), true);
});

test('休息时长导致无解（必要条件）：夜班后不能接早班，两天合计人手不够', () => {
  const p = makeProject({
    people: 4,
    days: 7,
    demand: [0, 0, 0],
    overrides: { '2027-03-03': { s3: 2 }, '2027-03-04': { s1: 3 } }
  });
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'restGap');
  assert.ok(c, '应报休息时长缺口');
  assert.ok(c.groups.includes('rule:minRest'));
  const text = Desc.createDescriber(p, zh).check(c);
  assert.match(text, /3 月 3 日上夜班的人，3 月 4 日不能再上早班/);
  const rest = c.suggestions.find((s) => s.type === 'ruleChange');
  assert.equal(rest.effect, 'feasible');
  assert.equal(solveOk(Dg.applyPatches(p, rest.patches)), true);
});

test('休息时长导致无解（隐蔽冲突）：检查全部通过，极小冲突集逐条验证', () => {
  const p = Samples.build('rest-conflict-3', 'zh-CN');
  assert.deepEqual(Dg.necessaryChecks(p), [], '这个示例的必要条件检查应全部通过');
  const dg = diagnose(p);
  assert.equal(dg.status, 'conflict');
  assert.equal(dg.mus.minimal, 'verified');
  const X = dg.mus.groups;
  assert.ok(X.includes('rule:minRest'));
  assert.ok(X.includes('nights:p01') && X.includes('nights:p02') && X.includes('nights:p03'));
  // 独立验证：冲突集本身不可解；去掉其中任意一条就可解
  assert.equal(feasibleWith(p, X), 'infeasible');
  for (const c of X)
    assert.equal(
      feasibleWith(
        p,
        X.filter((x) => x !== c)
      ),
      'feasible',
      '去掉 ' + c + ' 后应可解'
    );
  // 放宽建议：把休息降到 8 小时，应用后完整项目能排出来
  const rest = dg.mus.suggestions.find((s) => s.type === 'ruleChange' && s.params.rule === 'minRest');
  assert.ok(rest);
  assert.equal(rest.params.to, 8);
  assert.equal(rest.effect, 'feasible');
  assert.equal(solveOk(Dg.applyPatches(p, rest.patches)), true);
  // 每条标为「已验证可行」的建议都真的可行
  for (const s of dg.mus.suggestions.filter((x) => x.effect === 'feasible'))
    assert.equal(solveOk(Dg.applyPatches(p, s.patches)), true, JSON.stringify(s.patches));
});

test('技能覆盖导致无解：唯一持证人请假', () => {
  const p = makeProject({
    people: 4,
    days: 7,
    demand: [1, 1, 1],
    skills: [{ id: 'k1', name: '消防证' }],
    skillRules: [{ id: 'r1', shiftId: 's3', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] }],
    personExtra: [{ skills: ['k1'], leave: ['2027-03-05'] }, { skills: ['k1'] }],
    rules: { maxConsecutive: { days: 7 } }
  });
  // 两名持证人：李四是唯一能在 3 月 5 日上夜班的持证人，再让他那天也请假
  p.people[1].leave = ['2027-03-05'];
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'skillShort');
  assert.ok(c);
  assert.ok(c.groups.includes('skill:2027-03-05:s3:r1'));
  assert.ok(c.groups.includes('leave:p1:2027-03-05') || c.groups.includes('leave:p2:2027-03-05'));
  assert.ok(c.suggestions.some((s) => s.type === 'skillExcept'));
});

test('技能覆盖导致无解：同一天两个班都要持证，但持证的只有 1 人', () => {
  const p = makeProject({
    people: 4,
    days: 7,
    demand: [1, 0, 1],
    skills: [{ id: 'k1', name: '领班' }],
    skillRules: [{ id: 'r1', shiftId: '*', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] }],
    personExtra: [{ skills: ['k1'] }]
  });
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'skillDayShort');
  assert.ok(c, '应报同一天持证人不够');
  assert.ok(c.groups.includes('rule:maxPerDay'));
  assert.equal(c.params.need, 2);
  assert.equal(c.params.have, 1);
});

test('最少班次合计超过需求（不超编时）', () => {
  const p = makeProject({
    people: 3,
    days: 14,
    demand: [1, 0, 0],
    personExtra: [{ minShifts: 6 }, { minShifts: 6 }, { minShifts: 6 }]
  });
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'minOverDemand');
  assert.ok(c);
  const sug = c.suggestions[0];
  assert.equal(sug.patches[0].rule, 'noOverstaff');
  assert.equal(sug.effect, 'feasible');
});

test('连续上班限制造成的周期性缺口', () => {
  const p = makeProject({
    people: 3,
    days: 14,
    demand: [1, 1, 1],
    rules: { maxConsecutive: { days: 6 }, minRest: { on: false } }
  });
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'windowShort');
  assert.ok(c, '每天都要全员上班时，7 天窗口里必然有人超过连续 6 天');
  assert.equal(c.params.days, 7);
  assert.equal(c.params.need, 21);
  assert.equal(c.params.cap, 18);
});

test('个人：最少班次大于最多能上的天数', () => {
  const p = makeProject({
    people: 4,
    days: 7,
    demand: [1, 0, 0],
    rules: { noOverstaff: { on: false } },
    personExtra: [{ minShifts: 7, maxConsecutive: 3 }]
  });
  const dg = diagnose(p);
  const c = dg.checks.find((x) => x.type === 'personCap');
  assert.ok(c);
  assert.equal(c.params.cap, 6); // 7 天里最多连续 3 天：3 + 休 1 + 3
});

test('锁定格冲突：锁在请假日、只上白班的人锁夜班、锁定格之间休息不足', () => {
  const p = makeProject({
    people: 4,
    days: 7,
    demand: [1, 1, 1],
    personExtra: [{ leave: ['2027-03-02'] }, { dayOnly: true }],
    locks: { 'p1|2027-03-02': 's1', 'p2|2027-03-03': 's3', 'p3|2027-03-04': 's3', 'p3|2027-03-05': 's1' }
  });
  const types = Dg.necessaryChecks(p).map((c) => c.type);
  assert.ok(types.includes('lockLeave'));
  assert.ok(types.includes('lockDayOnly'));
  assert.ok(types.includes('lockRest'));
});

test('能排出来的项目：诊断返回 feasible', () => {
  const dg = diagnose(Samples.build('security-12', 'zh-CN'));
  assert.equal(dg.status, 'feasible');
  assert.deepEqual(dg.checks, []);
});

test('人手不足示例：一键应用第一条已验证建议后能排出来', () => {
  const p = Samples.build('understaffed-8', 'zh-CN');
  const dg = diagnose(p);
  const all = dg.checks.flatMap((c) => c.suggestions);
  assert.equal(all[0].effect, 'feasible', '已验证可行的建议应排在最前');
  assert.equal(solveOk(Dg.applyPatches(p, all[0].patches)), true);
});

test('超时：如实标注，并只返回确定的部分', () => {
  let clock = 0;
  const now = () => (clock += 400);
  const p = Samples.build('rest-conflict-3', 'zh-CN');
  const dg = Solver.runSync(Dg.diagnose(p, { now, timeLimitMs: 6000 }));
  assert.equal(dg.timedOut, true);
  if (dg.mus) {
    assert.equal(dg.mus.minimal, 'unverified');
    // 冲突集可能偏大，但一定仍然冲突
    assert.equal(feasibleWith(p, dg.mus.groups), 'infeasible');
  } else assert.ok(['unknown', 'conflict'].includes(dg.status));
});

test('停止：诊断中途收到 stop，尽快带着已知部分结束', () => {
  const gen = Dg.diagnose(Samples.build('rest-conflict-3', 'zh-CN'), { timeLimitMs: 30000 });
  let r = gen.next();
  let n = 0;
  while (!r.done && n++ < 3) r = gen.next();
  while (!r.done) r = gen.next('stop');
  assert.equal(r.value.stopped, true);
  assert.equal(r.value.timedOut, true);
});

test('放宽补丁：每种操作都正确且不修改原项目', () => {
  const p = makeProject({
    people: 2,
    skills: [{ id: 'k1', name: '消防证' }],
    skillRules: [{ id: 'r1', shiftId: '*', skillId: 'k1', min: 1, scope: 'all', exceptDates: [] }],
    personExtra: [{ leave: ['2027-03-02'], dayOnly: true }],
    locks: { 'p2|2027-03-03': 's1' }
  });
  const before = JSON.stringify(p);
  const q = Dg.applyPatches(p, [
    { op: 'demand', date: '2027-03-02', sid: 's1', value: 0 },
    { op: 'person', pid: 'p1', field: 'maxNights', value: 9 },
    { op: 'person', pid: 'p1', field: 'dayOnly', value: false },
    { op: 'rule', rule: 'minRest', field: 'hours', value: 8 },
    { op: 'leaveRemove', pid: 'p1', date: '2027-03-02' },
    { op: 'skillExcept', ruleId: 'r1', date: '2027-03-04' },
    { op: 'unlock', pid: 'p2', date: '2027-03-03' },
    { op: 'person', pid: 'p1', field: 'name', value: '不允许改名' },
    { op: 'rule', rule: 'nope', field: 'x', value: 1 }
  ]);
  assert.equal(JSON.stringify(p), before);
  assert.equal(M.demandFor(q, '2027-03-02', 's1'), 0);
  assert.equal(q.people[0].maxNights, 9);
  assert.equal(q.people[0].dayOnly, false);
  assert.equal(q.people[0].name, '张三');
  assert.equal(q.rules.minRest.hours, 8);
  assert.deepEqual(q.people[0].leave, []);
  assert.deepEqual(q.demand.skillRules[0].exceptDates, ['2027-03-04']);
  assert.deepEqual(q.locks, {});
});

test('约束组 ID 解析', () => {
  assert.deepEqual(Dg.parseGroupId('rule:minRest'), { kind: 'minRest' });
  assert.deepEqual(Dg.parseGroupId('leave:p1:2027-03-02'), { kind: 'leave', pid: 'p1', date: '2027-03-02' });
  assert.deepEqual(Dg.parseGroupId('skill:2027-03-02:s1:r1'), {
    kind: 'skill',
    date: '2027-03-02',
    sid: 's1',
    ruleId: 'r1'
  });
  assert.equal(Dg.parseGroupId('zzz').kind, 'unknown');
  const sorted = Dg.sortGroups(['demand:2027-03-01:s1', 'rule:minRest', 'leave:p1:2027-03-01']);
  assert.deepEqual(sorted, ['rule:minRest', 'leave:p1:2027-03-01', 'demand:2027-03-01:s1']);
});

test('诊断文字：中英文都能生成，约束组折叠成日期区间', () => {
  const p = Samples.build('rest-conflict-3', 'zh-CN');
  const dg = diagnose(p);
  const lines = Desc.createDescriber(p, zh)
    .groupsSummary(dg.mus.groups)
    .map((l) => l.text);
  assert.ok(
    lines.some((l) => /需求：1 月 \d+ 日~\d+ 日 各 1 人/.test(l)),
    lines.join('\n')
  );
  const en = I18N.create(packs, 'en');
  const pe = Samples.build('rest-conflict-3', 'en');
  const linesEn = Desc.createDescriber(pe, en)
    .groupsSummary(dg.mus.groups)
    .map((l) => l.text);
  assert.ok(
    linesEn.some((l) => /demand: Jan \d+–\d+: 1 each/.test(l)),
    linesEn.join('\n')
  );
  for (const s of dg.mus.suggestions) assert.ok(Desc.createDescriber(p, zh).suggestion(s).length > 4);
});
