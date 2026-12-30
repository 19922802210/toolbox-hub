'use strict';
/* 命令行：真的起进程跑 cli.js，检查输出文件和退出码 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const XLSX = require('../lib/xlsx.full.min.js');
const Samples = require('../js/core/samples.js');
const V = require('../js/core/validator.js');
const M = require('../js/core/model.js');

const cli = path.join(__dirname, '..', 'cli.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shift-cli-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

function run(args) {
  return spawnSync(process.execPath, [cli].concat(args), { encoding: 'utf8', timeout: 120000 });
}

test('project.json → result.json + xlsx + csv，结果满足全部硬约束', () => {
  const proj = path.join(tmp, 'project.json');
  fs.writeFileSync(proj, JSON.stringify(Samples.build('security-12', 'zh-CN')));
  const out = path.join(tmp, 'result.json');
  const xlsx = path.join(tmp, 'out.xlsx');
  const csv = path.join(tmp, 'out.csv');
  const r = run([proj, '--out', out, '--xlsx', xlsx, '--csv', csv, '--seed', '42', '--effort', 'quick', '--quiet']);
  assert.equal(r.status, 0, r.stderr);
  const res = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(res.status, 'ok');
  assert.equal(res.meta.seed, 42);
  assert.deepEqual(res.violations, []);
  assert.equal(res.schedule.rows.length, 12);
  // 用独立校验器复核命令行输出
  const p = Samples.build('security-12', 'zh-CN');
  const masks = M.planToMasks(p, {
    start: p.period.start,
    days: p.period.days,
    rows: Object.fromEntries(res.schedule.rows.map((x) => [x.id, x.shifts]))
  });
  assert.deepEqual(V.validate(p, masks), []);
  const wb = XLSX.read(fs.readFileSync(xlsx), { type: 'buffer' });
  assert.ok(wb.SheetNames.length >= 3);
  assert.ok(fs.readFileSync(csv, 'utf8').startsWith('\uFEFF姓名,'));
});

test('同一种子两次运行结果完全一致', () => {
  const a = run(['--sample', 'security-12', '--seed', '7', '--effort', 'quick', '--quiet']);
  const b = run(['--sample', 'security-12', '--seed', '7', '--effort', 'quick', '--quiet']);
  assert.equal(a.status, 0);
  const ra = JSON.parse(a.stdout);
  const rb = JSON.parse(b.stdout);
  assert.deepEqual(ra.schedule, rb.schedule);
  assert.equal(ra.score, rb.score);
});

test('无解项目：退出码 2，结果里带诊断文字和建议', () => {
  const r = run(['--sample', 'understaffed-8', '--quiet']);
  assert.equal(r.status, 2);
  const res = JSON.parse(r.stdout);
  assert.equal(res.status, 'infeasible');
  assert.equal(res.diagnosis.status, 'conflict');
  assert.match(res.diagnosis.checks[0].text, /1 月 8 日/);
  assert.equal(res.diagnosis.checks[0].suggestions[0].effect, 'feasible');
});

test('英文说明与摘要输出', () => {
  const r = run(['--sample', 'rest-conflict-3', '--lang', 'en']);
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Why no roster exists/);
  assert.match(r.stderr, /Lower the minimum rest from 12 h to 8 h \[feasible\]/);
});

test('参数和输入错误：退出码 1', () => {
  assert.equal(run(['--bogus']).status, 1);
  assert.equal(run([]).status, 1);
  assert.equal(run(['--sample', 'nope']).status, 1);
  const bad = path.join(tmp, 'bad.json');
  fs.writeFileSync(bad, '{"period": 1}');
  const r = run([bad]);
  assert.equal(r.status, 1);
  assert.match(r.stderr, /invalid project file/);
  assert.equal(run(['--sample', 'security-12', '--effort', 'turbo']).status, 1);
  const h = run(['--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /--xlsx/);
  const l = run(['--list-samples']);
  assert.match(l.stdout, /security-12/);
});
