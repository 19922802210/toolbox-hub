'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/core/time.js');
const Prng = require('../js/core/prng.js');

test('日期解析：合法与非法日期', () => {
  assert.equal(T.isValidDate('2027-02-28'), true);
  assert.equal(T.isValidDate('2027-02-29'), false);
  assert.equal(T.isValidDate('2028-02-29'), true);
  assert.equal(T.isValidDate('2027-13-01'), false);
  assert.equal(T.isValidDate('2027-1-01'), false);
  assert.equal(T.isValidDate(''), false);
  assert.equal(T.isValidDate(null), false);
});

test('日期加减、相差天数、星期', () => {
  assert.equal(T.addDays('2027-01-31', 1), '2027-02-01');
  assert.equal(T.addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(T.addDays('2027-12-31', 1), '2028-01-01');
  assert.equal(T.diffDays('2027-01-01', '2027-03-01'), 59);
  assert.equal(T.diffDays('2027-03-01', '2027-01-01'), -59);
  assert.equal(T.weekday('2027-01-01'), 5); // 周五
  assert.equal(T.weekday('2027-01-03'), 0); // 周日
  assert.throws(() => T.addDays('bad', 1));
});

test('周期日期：跨月、跨夏令时不丢天', () => {
  const d = T.periodDates('2027-03-25', 10);
  assert.equal(d.length, 10);
  assert.equal(d[0], '2027-03-25');
  assert.equal(d[9], '2027-04-03');
  assert.deepEqual(T.periodDates('bad', 3), []);
});

test('时间解析：HH:MM 与 24:00', () => {
  assert.equal(T.parseTime('07:30'), 450);
  assert.equal(T.parseTime('7:05'), 425);
  assert.equal(T.parseTime('24:00'), 1440);
  assert.equal(T.parseTime('24:30'), null);
  assert.equal(T.parseTime('25:00'), null);
  assert.equal(T.parseTime('12:60'), null);
  assert.equal(T.formatTime(1500), '01:00');
});

test('班次时长：普通班、跨零点、24 小时、至 24:00', () => {
  const a = T.shiftSpan('07:00', '15:00');
  assert.deepEqual([a.durMin, a.crossesMidnight], [480, false]);
  const b = T.shiftSpan('23:00', '07:00');
  assert.deepEqual([b.durMin, b.crossesMidnight, b.endMin], [480, true, 1860]);
  const c = T.shiftSpan('08:00', '08:00');
  assert.deepEqual([c.durMin, c.crossesMidnight], [1440, true]);
  const d = T.shiftSpan('16:00', '00:00');
  assert.deepEqual([d.durMin, d.crossesMidnight], [480, false]);
  const e = T.shiftSpan('16:00', '24:00');
  assert.deepEqual([e.durMin, e.crossesMidnight], [480, false]);
  assert.equal(T.shiftSpan('xx', '07:00').ok, false);
});

test('夜班自动判断：与 22:00–06:00 重叠满 3 小时', () => {
  assert.equal(T.shiftSpan('23:00', '07:00').autoNight, true);
  assert.equal(T.shiftSpan('22:00', '06:00').autoNight, true);
  assert.equal(T.shiftSpan('00:00', '08:00').autoNight, true);
  assert.equal(T.shiftSpan('19:00', '07:00').autoNight, true);
  assert.equal(T.shiftSpan('15:00', '23:00').autoNight, false); // 只重叠 1 小时
  assert.equal(T.shiftSpan('16:00', '00:00').autoNight, false); // 只重叠 2 小时
  assert.equal(T.shiftSpan('07:00', '19:00').autoNight, false);
  assert.equal(T.shiftSpan('05:00', '13:00').autoNight, false); // 只重叠 1 小时
  // 手动设置优先
  assert.equal(T.isNightShift({ start: '15:00', end: '23:00', night: 'yes' }), true);
  assert.equal(T.isNightShift({ start: '23:00', end: '07:00', night: 'no' }), false);
});

test('小时格式化保留一位小数', () => {
  assert.equal(T.hours(450), 7.5);
  assert.equal(T.hours(480), 8);
});

test('PRNG：同一种子同一序列，数字与字符串种子等价', () => {
  const a = Prng.createRng(42);
  const b = Prng.createRng('42');
  const xs = [];
  const ys = [];
  for (let i = 0; i < 50; i++) {
    xs.push(a.next());
    ys.push(b.next());
  }
  assert.deepEqual(xs, ys);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  const c = Prng.createRng(43);
  assert.notEqual(c.next(), Prng.createRng(42).next());
});

test('PRNG：int 范围、shuffle 是排列、fork 独立且可复现', () => {
  const r = Prng.createRng(7);
  const counts = new Array(5).fill(0);
  for (let i = 0; i < 5000; i++) counts[r.int(5)]++;
  for (const c of counts) assert.ok(c > 800 && c < 1200, '分布明显不均：' + counts);
  const arr = Prng.createRng(1).shuffle([1, 2, 3, 4, 5, 6]);
  assert.deepEqual(arr.slice().sort(), [1, 2, 3, 4, 5, 6]);
  const f1 = Prng.createRng(9).fork('x');
  const f2 = Prng.createRng(9).fork('x');
  assert.equal(f1.next(), f2.next());
  assert.ok(Prng.randomSeed() >= 1);
});
