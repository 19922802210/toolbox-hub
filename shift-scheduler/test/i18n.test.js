'use strict';
/* 语言包：两边 key 一一对应、没有空值、占位符一致；代码里用到的 key 都存在 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const I18N = require('../js/i18n/i18n.js');
const zh = require('../js/i18n/zh-CN.js');
const en = require('../js/i18n/en.js');

const root = path.join(__dirname, '..');
const placeholders = (s) => [...new Set((s.match(/\{(\w+)/g) || []).map((x) => x.slice(1)))].sort();

test('中英文语言包 key 完全一致', () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort());
  assert.ok(Object.keys(zh).length > 500);
});

test('没有空值；占位符两边一致', () => {
  for (const [k, v] of Object.entries(zh)) {
    if (k === 'common.monthSuffix') continue; // 英文里月份后缀本来就是空的
    assert.equal(typeof v, 'string', k);
    assert.ok(v.trim().length > 0, 'zh 空值 ' + k);
    assert.ok(en[k].trim().length > 0, 'en 空值 ' + k);
    assert.deepEqual(placeholders(en[k]), placeholders(v), '占位符不一致 ' + k);
  }
});

function sources() {
  const dirs = ['js/ui', 'js/core'];
  const files = [];
  for (const d of dirs)
    for (const f of fs.readdirSync(path.join(root, d))) if (f.endsWith('.js')) files.push(path.join(root, d, f));
  files.push(path.join(root, 'cli.js'));
  return files.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
}

test('代码里写死的 key 都在语言包里', () => {
  const src = sources();
  const keys = new Set();
  for (const m of src.matchAll(/\bt\('([A-Za-z0-9_.]+)'/g)) if (!m[1].endsWith('.')) keys.add(m[1]);
  for (const m of src.matchAll(/\bpage\('([a-z.]+)', '([a-z.]+)'/g)) {
    keys.add(m[1]);
    keys.add(m[2]);
  }
  assert.ok(keys.size > 300);
  const missing = [...keys].filter((k) => !(k in zh));
  assert.deepEqual(missing, []);
});

test('动态拼出来的 key 家族都齐全', () => {
  const families = {
    'nav.': ['period', 'people', 'shifts', 'demand', 'rules', 'objectives', 'results', 'data'],
    'week.': ['0', '1', '2', '3', '4', '5', '6'],
    'dayType.': ['workday', 'weekend', 'holiday'],
    'scope.': ['all', 'workday', 'weekend', 'holiday'],
    'solve.effort.': ['quick', 'standard', 'thorough'],
    'save.': ['saved', 'saving', 'memory', 'protected'],
    'engine.': ['worker', 'main', 'workerHint', 'mainHint'],
    'effect.': ['feasible', 'stillInfeasible', 'unknown', 'unverified'],
    'progress.diag.': ['checks', 'search', 'qx', 'minimal', 'suggest', 'verify'],
    'stats.tab.': ['people', 'coverage', 'score'],
    'stats.score.': ['item', 'raw', 'weight', 'weighted', 'detail'],
    'diag.status.': ['feasible', 'unknown', 'conflict'],
    'store.memory.': ['unavailable', 'quota', 'writeFailed', 'readFailed'],
    'shifts.tplName.': ['three', 'two12', 'office'],
    'shifts.tpl.': ['early', 'late', 'night', 'day12', 'night12', 'office'],
    'shifts.tplCode.': ['early', 'late', 'night', 'day12', 'night12', 'office'],
    'people.pref.': ['none', 'want', 'avoid'],
    'people.mode.': ['leave', 'want', 'avoid'],
    'people.modeHint.': ['leave', 'want', 'avoid'],
    'blk.': ['leave', 'dayOnly', 'nights', 'maxShifts', 'lock'],
    'blkShort.': ['leave', 'dayOnly', 'nights', 'maxShifts', 'lock'],
    'sum.': ['demand', 'range', 'leave', 'lock', 'skill'],
    'grp.': [
      'maxPerDay',
      'minRest',
      'noOverstaff',
      'consec',
      'nights',
      'minShifts',
      'maxShifts',
      'dayOnly',
      'leave',
      'lock',
      'demand',
      'skill'
    ],
    'kind.': [
      'maxPerDay',
      'minRest',
      'noOverstaff',
      'consec',
      'nights',
      'maxShifts',
      'minShifts',
      'dayOnly',
      'lock',
      'skill',
      'leave',
      'demand'
    ],
    'rule.': [
      'leave',
      'dayOnly',
      'maxPerDay',
      'overlap',
      'minRest',
      'maxConsecutive',
      'maxNights',
      'maxShifts',
      'minShifts',
      'understaffed',
      'overstaffed',
      'skill',
      'lock'
    ],
    'viol.': [
      'leave',
      'dayOnly',
      'maxPerDay',
      'overlap',
      'minRest',
      'maxConsecutive',
      'maxNights',
      'maxShifts',
      'minShifts',
      'understaffed',
      'overstaffed',
      'skill',
      'lock'
    ],
    'chk.': [
      'minOverMax',
      'shiftShort',
      'dayShort',
      'skillShort',
      'skillDayShort',
      'skillOverDemand',
      'personCap',
      'totalShort',
      'minOverDemand',
      'nightShort',
      'windowShort',
      'restGap',
      'lockLeave',
      'lockDayOnly',
      'lockPerDay',
      'lockRest',
      'lockMaxShifts',
      'lockMaxNights',
      'lockOverDemand'
    ],
    'sug.': [
      'lowerDemand',
      'raiseDemand',
      'unblock',
      'setNights',
      'setNightsTo',
      'setMax',
      'setMaxTo',
      'setMin',
      'setMinTo',
      'setConsec',
      'setConsecTo',
      'raiseMaxShifts',
      'raiseNights',
      'allowNights',
      'skillExcept',
      'unlock',
      'personValue'
    ],
    'sug.rule.': [
      'minRest.hours',
      'minRest.on',
      'maxConsecutive.days',
      'maxPerDay.value',
      'maxPerDay.on',
      'noOverstaff.on'
    ],
    'import.err.': [
      'empty',
      'tooLarge',
      'badJson',
      'notObject',
      'wrongFormat',
      'tooNew',
      'noPeriod',
      'badStart',
      'noShifts',
      'noPeople',
      'badDays',
      'read',
      'unknownShape',
      'badVersion',
      'noMigration',
      'migrationFailed'
    ],
    'err.': ['noPeople', 'noShifts', 'solveFailed']
  };
  for (const r of [
    'maxPerDay',
    'minRest',
    'maxConsecutive',
    'maxNights',
    'shiftBounds',
    'leave',
    'dayOnly',
    'skills',
    'noOverstaff'
  ]) {
    assert.ok('rules.' + r + '.title' in zh, r);
    assert.ok('rules.' + r + '.desc' in zh, r);
  }
  for (const k of [
    'fairShifts',
    'fairNights',
    'fairWeekends',
    'preferences',
    'fragmented',
    'restBlocks',
    'overstaff'
  ]) {
    assert.ok('obj.' + k + '.title' in zh && 'obj.' + k + '.desc' in zh, k);
  }
  for (const v of ['period', 'people', 'shifts', 'demand', 'rules', 'obj', 'results', 'data'])
    assert.ok(v + '.title' in zh && v + '.lead' in zh, v);
  for (const [prefix, list] of Object.entries(families))
    for (const x of list) assert.ok(prefix + x in zh, '缺少 ' + prefix + x);
  // 诊断检查的每种类型都有说明文字
  const dg = fs.readFileSync(path.join(root, 'js/core/diagnose.js'), 'utf8');
  for (const m of dg.matchAll(/type: '([a-zA-Z]+)'/g)) {
    const ty = m[1];
    assert.ok(
      'chk.' + ty in zh || 'sug.' + ty in zh || 'sug.' + ty + 'To' in zh || ty === 'ruleChange',
      '诊断类型没有文案：' + ty
    );
  }
});

test('插值、单复数、日期格式', () => {
  const z = I18N.create({ 'zh-CN': zh, en }, 'zh-CN');
  const e = I18N.create({ 'zh-CN': zh, en }, 'en');
  assert.equal(z.t('common.hours', { n: 8 }), '8 小时');
  assert.equal(e.t('people.leaveDays', { n: 1 }), '1 leave day');
  assert.equal(e.t('people.leaveDays', { n: 3 }), '3 leave days');
  assert.equal(z.fmtDate('2027-12-24'), '12 月 24 日');
  assert.equal(z.fmtDate('2027-12-24', 'week'), '12 月 24 日（五）');
  assert.equal(e.fmtDate('2027-12-24', 'week'), 'Fri, Dec 24');
  assert.equal(z.fmtRange('2027-01-05', '2027-01-09'), '1 月 5 日~9 日');
  assert.equal(e.fmtRange('2027-01-05', '2027-01-09'), 'Jan 5–9');
  assert.equal(z.list(['张三', '李四']), '张三、李四');
  assert.equal(e.list(['A', 'B']), 'A, B');
  assert.equal(z.t('no.such.key'), 'no.such.key');
  assert.equal(I18N.detect('en-US'), 'en');
  assert.equal(I18N.detect('zh-TW'), 'zh-CN');
  assert.equal(I18N.detect('fr'), 'zh-CN');
});
