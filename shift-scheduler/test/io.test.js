'use strict';
/* 导入导出：JSON 项目文件、CSV */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/model.js');
const IO = require('../js/core/io.js');
const Store = require('../js/core/storage.js');
const Samples = require('../js/core/samples.js');
const Solver = require('../js/core/solver.js');
const I18N = require('../js/i18n/i18n.js');
const { makeProject, masksFrom } = require('./helpers.js');

const zh = I18N.create({ 'zh-CN': require('../js/i18n/zh-CN.js'), en: require('../js/i18n/en.js') }, 'zh-CN');

test('项目文件导出再导入，内容不变（含方案和锁定格）', () => {
  const p = Samples.build('security-12', 'zh-CN');
  const r = Solver.runSync(Solver.solve(p, { effort: 'quick' }));
  p.plans = [
    {
      id: 'plan1',
      createdAt: '2027-01-01T00:00:00.000Z',
      start: p.period.start,
      days: p.period.days,
      rows: r.rows,
      edited: true,
      meta: { seed: 42, score: r.score.total }
    }
  ];
  p.activePlanId = 'plan1';
  p.locks = { 'p01|2027-01-03': 's1' };
  const norm = M.normalizeProject(p);
  const text = IO.exportProject(norm);
  assert.match(text, /"exportedAt"/);
  const back = IO.parseProject(text);
  assert.equal(back.ok, true);
  assert.deepEqual(back.project, norm);
});

test('导入：拒绝空文件、坏 JSON、别的格式、更新版本、缺字段', () => {
  assert.deepEqual(IO.parseProject('').errors, ['empty']);
  assert.deepEqual(IO.parseProject('{bad').errors, ['badJson']);
  assert.deepEqual(IO.parseProject('[1,2]').errors, ['notObject']);
  assert.ok(
    IO.parseProject(
      JSON.stringify({ format: 'other-tool', period: { start: '2027-01-01' }, shifts: [], people: [] })
    ).errors.includes('wrongFormat')
  );
  assert.ok(
    IO.parseProject(
      JSON.stringify({ format: M.FORMAT, version: 99, period: { start: '2027-01-01' }, shifts: [], people: [] })
    ).errors.includes('tooNew')
  );
  assert.ok(IO.parseProject(JSON.stringify({ period: { start: '2027-01-01' } })).errors.includes('noShifts'));
  assert.deepEqual(IO.parseProject('x'.repeat(IO.MAX_IMPORT_BYTES + 1)).errors, ['tooLarge']);
});

test('导入：手写的「裸项目」和本地存储格式（{v, project}）都能导入', () => {
  const bare = {
    period: { start: '2027-05-01', days: 10 },
    shifts: [{ id: 's1', name: '白班', start: '08:00', end: '20:00' }],
    people: [{ id: 'a', name: '张三' }]
  };
  const r1 = IO.parseProject(JSON.stringify(bare));
  assert.equal(r1.ok, true);
  assert.equal(r1.project.period.days, 10);
  assert.equal(r1.project.people[0].name, '张三');
  const wrapped = { v: 1, savedAt: '', project: makeProject() };
  const r2 = IO.parseProject('\uFEFF' + JSON.stringify(wrapped));
  assert.equal(r2.ok, true);
  assert.equal(r2.migratedFrom, 1);
  const tooNew = { v: Store.STORE_VERSION + 1, project: makeProject() };
  assert.deepEqual(IO.parseProject(JSON.stringify(tooNew)).errors, ['tooNew']);
});

test('导入时用户输入会被规范化（超长名称截断、控制字符去掉）', () => {
  const bad = {
    period: { start: '2027-05-01', days: 7 },
    shifts: [],
    people: [{ id: 'a', name: '张三\u0000\u0007' + 'x'.repeat(100) }]
  };
  const r = IO.parseProject(JSON.stringify(bad));
  assert.equal(r.ok, true);
  assert.equal(r.project.people[0].name.length, 40);
  assert.ok(![...r.project.people[0].name].some((c) => c.charCodeAt(0) < 32));
});

test('CSV：带 BOM、表头、请假与休息标记、合计列', () => {
  const p = makeProject({ people: 2, days: 7, personExtra: [{ leave: ['2027-03-02'] }] });
  const m = masksFrom(p, [['s1', '', 's3'], ['s2']]);
  const csv = IO.toCsv(p, m, { t: zh.t });
  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv
    .replace(/^\uFEFF/, '')
    .trim()
    .split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0].split(',').length, 1 + 7 + 3);
  assert.deepEqual(lines[1].split(',').slice(0, 4), ['张三', '早班', '请假', '夜班']);
  assert.deepEqual(lines[1].split(',').slice(-3), ['2', '1', '16']);
});

test('CSV：转义逗号引号，防止公式注入', () => {
  assert.equal(IO.csvCell('a,b'), '"a,b"');
  assert.equal(IO.csvCell('他说"好"'), '"他说""好"""');
  assert.equal(IO.csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(IO.csvCell('+1'), "'+1");
  assert.equal(IO.csvCell('@x'), "'@x");
  assert.equal(IO.csvCell(5), '5');
  const p = makeProject({ people: 1 });
  p.people[0].name = '=HYPERLINK("x")';
  const csv = IO.toCsv(p, new Uint16Array(7), { t: zh.t });
  assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
});

test('文件名：去掉路径和保留字符', () => {
  assert.equal(IO.safeFileName('a/b:c*?'), 'a_b_c__');
  assert.equal(IO.safeFileName('  '), 'shift-scheduler');
});
