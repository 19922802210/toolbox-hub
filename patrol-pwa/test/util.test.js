'use strict';
// 固定时区：本文件默认按北京时间跑；夏令时用例单独起子进程切到纽约时区
process.env.TZ = 'Asia/Shanghai';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const U = require('../js/core/util.js');

test('dateKey / parseDateKey 按本地时间往返', () => {
  const ts = new Date(2026, 11, 31, 23, 59).getTime();
  assert.equal(U.dateKey(ts), '2026-12-31');
  assert.equal(U.parseDateKey('2026-12-31').getHours(), 0);
  assert.throws(() => U.parseDateKey('2026-02-30'));
  assert.throws(() => U.parseDateKey('2026/01/01'));
  assert.equal(U.isDateKey('2028-02-29'), true);
  assert.equal(U.isDateKey('2027-02-29'), false);
});

test('addDays / diffDays / dateRange 跨月跨年', () => {
  assert.equal(U.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(U.addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(U.diffDays('2026-12-25', '2027-01-04'), 10);
  assert.deepEqual(U.dateRange('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(U.dateRange('2027-01-02', '2027-01-01'), []);
});

test('startOfDay / endOfDay / atTime', () => {
  assert.equal(U.endOfDay('2026-12-31') - U.startOfDay('2026-12-31'), U.DAY_MS);
  assert.equal(U.atTime('2026-12-31', '23:30'), new Date(2026, 11, 31, 23, 30).getTime());
  assert.throws(() => U.atTime('2026-12-31', '24:00'));
});

test('parseTime 只认 HH:MM', () => {
  assert.equal(U.parseTime('00:00'), 0);
  assert.equal(U.parseTime('23:59'), 1439);
  assert.equal(U.parseTime('9:00'), null);
  assert.equal(U.parseTime('24:00'), null);
  assert.equal(U.parseTime('12:60'), null);
  assert.equal(U.formatTimeOfDay(605), '10:05');
});

test('weekday 周一 = 1 … 周日 = 7，weekStart / monthStart / monthEnd', () => {
  assert.equal(U.weekday('2026-12-28'), 1);
  assert.equal(U.weekday('2027-01-03'), 7);
  assert.equal(U.weekStart('2027-01-03'), '2026-12-28');
  assert.equal(U.monthStart('2027-02-17'), '2027-02-01');
  assert.equal(U.monthEnd('2028-02-03'), '2028-02-29');
  assert.equal(U.monthEnd('2026-12-03'), '2026-12-31');
});

test('formatDuration 中英文', () => {
  assert.equal(U.formatDuration(30 * 1000, 'zh'), '< 1 分钟');
  assert.equal(U.formatDuration(65 * 60 * 1000, 'zh'), '1 小时 5 分钟');
  assert.equal(U.formatDuration(65 * 60 * 1000, 'en'), '1 h 5 min');
  assert.equal(U.formatDuration(26 * 3600 * 1000, 'zh'), '1 天 2 小时');
});

test('escapeHtml 转义五个特殊字符', () => {
  assert.equal(U.escapeHtml('<img src=x onerror="a">&\''), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  assert.equal(U.escapeHtml(null), '');
  assert.equal(U.escapeHtml(0), '0');
});

test('点位编码：格式校验、规范化、扫码文本解析', () => {
  assert.equal(U.isValidCode('B1-01'), true);
  assert.equal(U.isValidCode('-B1'), false);
  assert.equal(U.isValidCode('有中文'), false);
  assert.equal(U.isValidCode('A'.repeat(33)), false);
  assert.equal(U.normalizeCode(' b1-01 '), 'B1-01');
  assert.equal(U.parseScanText('b1-01'), 'B1-01');
  assert.equal(U.parseScanText('PATROL: eq-02'), 'EQ-02');
  assert.equal(U.parseScanText('https://example.com/x'), '');
  assert.equal(U.parseScanText(''), '');
});

test('uid 带前缀且不重复', () => {
  const set = new Set();
  for (let i = 0; i < 2000; i++) set.add(U.uid('x'));
  assert.equal(set.size, 2000);
  assert.match(U.uid('run'), /^run_[0-9a-z]+$/);
});

test('sortBy 稳定排序、formatPercent、formatBytes、cleanText', () => {
  const arr = [
    { k: 2, n: 'a' },
    { k: 1, n: 'b' },
    { k: 2, n: 'c' }
  ];
  assert.deepEqual(
    U.sortBy(arr, (x) => x.k).map((x) => x.n),
    ['b', 'a', 'c']
  );
  assert.deepEqual(
    U.sortBy(arr, (x) => x.k, 'desc').map((x) => x.n),
    ['a', 'c', 'b']
  );
  assert.equal(U.formatPercent(0.8567), '85.7%');
  assert.equal(U.formatPercent(null), '—');
  assert.equal(U.formatBytes(1536), '1.5 KB');
  assert.equal(U.cleanText('  a\nb\t ', 10), 'a b');
  assert.equal(U.cleanMultiline(' a\r\nb '), 'a\nb');
});

test('夏令时：纽约时区的日历天加减和本地时刻仍然正确', () => {
  const code = `
    const U = require(${JSON.stringify(require.resolve('../js/core/util.js'))});
    const out = {
      len: U.endOfDay('2027-03-14') - U.startOfDay('2027-03-14'),
      next: U.addDays('2027-03-13', 1),
      diff: U.diffDays('2027-03-10', '2027-03-20'),
      at: new Date(U.atTime('2027-03-14', '03:30')).getHours(),
      fall: U.endOfDay('2027-11-07') - U.startOfDay('2027-11-07')
    };
    process.stdout.write(JSON.stringify(out));
  `;
  const r = spawnSync(process.execPath, ['-e', code], {
    env: Object.assign({}, process.env, { TZ: 'America/New_York' })
  });
  assert.equal(r.status, 0, String(r.stderr));
  const out = JSON.parse(String(r.stdout));
  assert.equal(out.len, 23 * 3600 * 1000, '春季调表日只有 23 小时');
  assert.equal(out.fall, 25 * 3600 * 1000, '秋季调表日有 25 小时');
  assert.equal(out.next, '2027-03-14');
  assert.equal(out.diff, 10);
  assert.equal(out.at, 3);
});
