'use strict';
// 纯逻辑单测：日期边界、班次、统计、复制上月、快速填充、考勤微调、节假日、夜间抽查
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const P = require('../js/presets.js');

const TYPES = P.get('mall-security', 'zh-CN').shiftTypes; // sw 白班 / sn 夜班 / sr 休息 / sl 请假

// 上一版沿用下来的自测数据：2026-12 共 31 天
// 张三：1-10 白班，11-15 夜班，16-20 休息，21-22 请假，23-31 留空
// 李四：全月按「夜、休、白、白」循环
function sample() {
  const m = { s1: {}, s2: {} };
  for (let i = 1; i <= 10; i++) m.s1[i] = 'sw';
  for (let i = 11; i <= 15; i++) m.s1[i] = 'sn';
  for (let i = 16; i <= 20; i++) m.s1[i] = 'sr';
  for (let i = 21; i <= 22; i++) m.s1[i] = 'sl';
  for (let i = 1; i <= 31; i++) m.s2[i] = ['sn', 'sr', 'sw', 'sw'][(i - 1) % 4];
  return {
    staff: [
      { id: 's1', name: '张三' },
      { id: 's2', name: '李四' }
    ],
    shiftTypes: C.clone(TYPES),
    schedule: { '2026-12': m },
    adjustments: {},
    holidays: {}
  };
}

test('日期：月份天数、闰年 2 月、跨年加减', () => {
  assert.equal(C.daysInMonth('2026-12'), 31);
  assert.equal(C.daysInMonth('2026-02'), 28);
  assert.equal(C.daysInMonth('2028-02'), 29);
  assert.equal(C.daysInMonth('2100-02'), 28); // 整百年不是闰年
  assert.equal(C.daysInMonth('2000-02'), 29);
  assert.equal(C.prevMonth('2027-01'), '2026-12');
  assert.equal(C.shiftMonth('2026-12', 1), '2027-01');
  assert.equal(C.shiftMonth('2026-01', -13), '2024-12');
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2028-03-01', -1), '2028-02-29');
  assert.equal(C.addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(C.diffDays('2026-12-25', '2027-01-01'), 7);
  assert.equal(C.weekday('2026-12', 30), 3); // 2026-12-30 周三
  assert.equal(C.weekday('2027-01', 1), 5); // 2027-01-01 周五
});

test('日期校验：非法月份与日期', () => {
  assert.ok(C.isYm('2026-12'));
  assert.ok(!C.isYm('2026-13'));
  assert.ok(!C.isYm('2026-1'));
  assert.ok(C.isDateStr('2028-02-29'));
  assert.ok(!C.isDateStr('2027-02-29'));
  assert.ok(!C.isDateStr('2026-04-31'));
  assert.ok(!C.isDateStr('2026-12-00'));
});

test('normDate：多种写法与 Excel 序列号', () => {
  assert.equal(C.normDate('2026/1/5'), '2026-01-05');
  assert.equal(C.normDate('2026.12.29'), '2026-12-29');
  assert.equal(C.normDate('2026年12月29日'), '2026-12-29');
  assert.equal(C.normDate('2026 年 12 月 29 日'), '2026-12-29');
  assert.equal(C.normDate('20261229'), '2026-12-29');
  assert.equal(C.normDate('2026-12-29 18:30'), '2026-12-29');
  assert.equal(C.normDate('2026-12-29T18:30:00'), '2026-12-29');
  assert.equal(C.normDate(46385), '2026-12-29');
  assert.equal(C.normDate('46385'), '2026-12-29');
  assert.equal(C.normDate(''), '');
  assert.equal(C.normDate(null), '');
  assert.equal(C.normDate('2026-02-30'), null);
  assert.equal(C.normDate('12/29/2026'), null);
  assert.equal(C.normDate(12), null);
});

test('回归：Excel 里带时间的日期（下午）不会进到第二天', () => {
  // 上一版用 Math.round，46385.75（2026-12-29 18:00）会变成 12-30
  assert.equal(C.normDate(46385.75), '2026-12-29');
  assert.equal(C.normDate(46385.999), '2026-12-29');
});

test('回归：跨夜抽查的归属日期（凌晨算前一天，跨月跨年、闰年）', () => {
  const at = (s) => new Date(s);
  assert.equal(C.inspectionDate(at('2027-01-01T02:30:00'), 6), '2026-12-31');
  assert.equal(C.inspectionDate(at('2028-03-01T05:59:00'), 6), '2028-02-29');
  assert.equal(C.inspectionDate(at('2027-03-01T01:00:00'), 6), '2027-02-28');
  assert.equal(C.inspectionDate(at('2026-12-30T06:00:00'), 6), '2026-12-30');
  assert.equal(C.inspectionDate(at('2026-12-30T23:00:00'), 6), '2026-12-30');
  assert.equal(C.inspectionDate(at('2027-01-01T02:30:00'), 0), '2027-01-01'); // 0 = 不跨夜
});

test('模板与文件名', () => {
  const v = { org: '示例广场', dept: '安全部', year: 2026, month: 12 };
  assert.equal(C.fillTemplate('{org} {dept} {year} 年 {month} 月排班表', v), '示例广场 安全部 2026 年 12 月排班表');
  assert.equal(C.fillTemplate('{org} {dept} 排班', { org: '', dept: '安全部' }), '安全部 排班');
  assert.equal(C.fillTemplate('{unknown} 表', v), '{unknown} 表');
  assert.equal(C.safeFileName('示例/广场:排班*表?.xlsx'), '示例_广场_排班_表_.xlsx');
  assert.equal(C.safeFileName('  ..  '), 'export');
  assert.ok(C.safeFileName('x'.repeat(300)).length <= 120);
  assert.equal(C.safeFileName('a\u0000b'), 'a_b');
});

test('颜色：对比度与班次文字颜色', () => {
  assert.ok(Math.abs(C.contrastRatio('#000000', '#ffffff') - 21) < 0.01);
  assert.equal(C.readableTextColor('#fcd34d'), '#111827');
  assert.equal(C.readableTextColor('#1f2937'), '#ffffff');
  assert.equal(C.readableTextColor('bad'), '#111827');
  for (const t of TYPES) assert.ok(C.contrastRatio(t.color, C.readableTextColor(t.color)) >= 4.5, t.name);
});

test('人员姓名：必填、长度、重名（改名也检查）', () => {
  const staff = [
    { id: 'a', name: '张三' },
    { id: 'b', name: '李四' }
  ];
  assert.equal(C.validateStaffName(staff, '王五', null), null);
  assert.equal(C.validateStaffName(staff, '  ', null).key, 'err.staff.nameRequired');
  assert.equal(C.validateStaffName(staff, '张三', null).key, 'err.staff.nameDuplicate');
  assert.equal(C.validateStaffName(staff, '李四', 'a').key, 'err.staff.nameDuplicate'); // 回归：上一版改名不查重
  assert.equal(C.validateStaffName(staff, '张三', 'a'), null); // 改成自己原来的名字
  assert.equal(C.validateStaffName(staff, '张'.repeat(21), null).key, 'err.staff.nameTooLong');
  assert.equal(C.validateStaffName(staff, '张'.repeat(20), null), null);
});

test('停用人员：只在有数据的月份出现，统计不受影响', () => {
  const d = sample();
  d.staff[0].archived = true;
  assert.deepEqual(
    C.staffForMonth(d, '2026-12').map((s) => s.id),
    ['s1', 's2']
  );
  assert.deepEqual(
    C.staffForMonth(d, '2027-01').map((s) => s.id),
    ['s2']
  );
  const rows = C.attendance(d, '2026-12');
  assert.equal(rows[0].archived, true);
  assert.equal(rows[0].auto.attend, 15);
  assert.equal(C.attendance(d, '2027-01').length, 1);
  // 今日值班不列停用人员
  assert.deepEqual(C.dutyOn(d, '2026-12-01').groups.find((g) => g.shift.id === 'sw').names, []);
});

test('班次点击循环', () => {
  assert.equal(C.nextShiftId(TYPES, ''), 'sw');
  assert.equal(C.nextShiftId(TYPES, 'sw'), 'sn');
  assert.equal(C.nextShiftId(TYPES, 'sl'), '');
  assert.equal(C.nextShiftId(TYPES, 'gone'), 'sw');
  assert.equal(C.nextShiftId([], 'sw'), '');
});

test('班次简称与校验：简称重复会让格子分不清', () => {
  assert.equal(C.shiftShort({ name: '大夜' }), '大');
  assert.equal(C.shiftShort({ name: '大夜', short: '夜2' }), '夜2');
  assert.equal(C.shiftShort({ name: '🌙夜' }), '🌙'); // 按字符取，不会截成半个 emoji
  const types = [{ id: 'a', name: '大夜', short: '', color: '#a5b4fc', kind: 'night' }];
  const e1 = C.validateShiftType(types, { name: '大白', short: '', color: '#fcd34d', kind: 'work' }, null);
  assert.deepEqual(
    e1.map((x) => x.key),
    ['err.shift.shortDuplicate']
  );
  assert.deepEqual(C.validateShiftType(types, { name: '大白', short: '白', color: '#fcd34d', kind: 'work' }, null), []);
  const e2 = C.validateShiftType(types, { name: '大夜', short: 'X', color: 'red', kind: 'x' }, null);
  assert.deepEqual(
    e2.map((x) => x.key).sort(),
    ['err.shift.color', 'err.shift.kind', 'err.shift.nameDuplicate'].sort()
  );
  assert.deepEqual(C.validateShiftType(types, { name: '大夜', short: '', color: '#a5b4fc', kind: 'night' }, 'a'), []);
  assert.equal(
    C.validateShiftType(types, { name: '一二三四五六七八九', color: '#a5b4fc', kind: 'work' }, null)[0].key,
    'err.shift.nameTooLong'
  );
});

test('排班统计：张三、李四 31 天（上一版自测数据）', () => {
  const d = sample();
  const z = C.countShifts(d.schedule['2026-12'], 's1', d.shiftTypes, '2026-12');
  assert.deepEqual([z.byShift.sw, z.byShift.sn, z.byShift.sr, z.byShift.sl], [10, 5, 5, 2]);
  assert.deepEqual([z.night, z.attend, z.empty], [5, 15, 9]);
  const l = C.countShifts(d.schedule['2026-12'], 's2', d.shiftTypes, '2026-12');
  // 31 天 = 7 个整周期（28 天）+ 3 天（夜 休 白）
  assert.deepEqual([l.byShift.sw, l.byShift.sn, l.byShift.sr, l.byShift.sl], [15, 8, 8, 0]);
  assert.deepEqual([l.night, l.attend, l.empty], [8, 23, 0]);
});

test('班次改名、改类别后统计按类别走；引用已删除班次的格子按空白计', () => {
  const d = sample();
  d.shiftTypes[1].name = '大夜';
  d.shiftTypes.push({ id: 'x1', name: '中班', color: '#fdba74', kind: 'work' });
  d.schedule['2026-12'].s1[23] = 'x1';
  d.schedule['2026-12'].s1[24] = 'deleted-shift';
  const c = C.countShifts(d.schedule['2026-12'], 's1', d.shiftTypes, '2026-12');
  assert.equal(c.night, 5);
  assert.equal(c.work, 11);
  assert.equal(c.byShift.x1, 1);
  assert.equal(c.empty, 8);
  assert.equal(C.shiftUsage(d.schedule, 'sw'), 10 + 15);
});

test('复制上月（按日号）：1 月复制到 2 月，闰年与平年缺的日号都列出来', () => {
  const src = { s1: {} };
  for (let i = 1; i <= 31; i++) src.s1[i] = 'sw';
  const a = C.copyMonthSchedule(src, ['s1'], '2027-01', '2027-02', 'date');
  assert.equal(a.cells, 28);
  assert.deepEqual(a.missingDays, []); // 目标月 28 天，都有对应
  const b = C.copyMonthSchedule({ s1: { 1: 'sw', 28: 'sn' } }, ['s1'], '2027-02', '2027-03', 'date');
  assert.deepEqual(b.missingDays, [29, 30, 31]); // 2 月没有 29~31 日
  assert.equal(b.month.s1[28], 'sn');
  const c = C.copyMonthSchedule({ s1: { 29: 'sl' } }, ['s1'], '2028-02', '2028-03', 'date');
  assert.deepEqual(c.missingDays, [30, 31]); // 闰年 2 月有 29 日
  assert.equal(c.month.s1[29], 'sl');
  assert.equal(c.month.s2, undefined);
});

test('复制上月（按星期对齐）：每天取上月同一星期几', () => {
  const src = { s1: {} };
  for (let d = 1; d <= 31; d++)
    src.s1[d] = C.weekday('2026-12', d) === 0 || C.weekday('2026-12', d) === 6 ? 'sr' : 'sw';
  const r = C.copyMonthSchedule(src, ['s1'], '2026-12', '2027-01', 'weekday');
  assert.deepEqual(r.missingDays, []);
  for (let d = 1; d <= 31; d++) {
    const wk = C.weekday('2027-01', d) === 0 || C.weekday('2027-01', d) === 6;
    assert.equal(r.month.s1[d], wk ? 'sr' : 'sw', '2027-01-' + d);
  }
});

test('合并复制结果：只填空白格、其他人（例如停用人员）不受影响', () => {
  const target = { s1: { 1: 'sr', 2: 'sr' }, old: { 5: 'sn' } };
  const rows = { s1: { 1: 'sw', 3: 'sw' } };
  const a = C.mergeMonthRows(target, rows, true);
  assert.deepEqual(a.month.s1, { 1: 'sr', 2: 'sr', 3: 'sw' });
  assert.equal(a.changed, 1);
  assert.deepEqual(a.month.old, { 5: 'sn' }); // 回归：上一版整月替换会抹掉不在列表里的人
  const b = C.mergeMonthRows(target, rows, false);
  assert.deepEqual(b.month.s1, { 1: 'sw', 3: 'sw' });
  assert.equal(b.changed, 3); // 1 日改、2 日清、3 日新增
  assert.deepEqual(target.s1, { 1: 'sr', 2: 'sr' }); // 不修改原对象
});

test('快速填充：按星期模板', () => {
  const week = ['sw', 'sw', 'sw', 'sw', 'sw', 'sr', 'sr']; // 周一~周日
  const rows = C.buildFillRows({ ym: '2026-12', mode: 'week', week: week, staffIds: ['a'] });
  assert.equal(rows.a[1], 'sw'); // 12-01 周二
  assert.equal(rows.a[5], 'sr'); // 12-05 周六
  assert.equal(rows.a[6], 'sr'); // 12-06 周日
  assert.equal(Object.keys(rows.a).length, 31);
  // 留空的位置不改
  const rows2 = C.buildFillRows({ ym: '2026-12', mode: 'week', week: ['sw', '', '', '', '', '', ''], staffIds: ['a'] });
  assert.equal(Object.keys(rows2.a).length, 4); // 2026 年 12 月有 4 个周一：7、14、21、28 日
});

test('快速填充：轮换周期跨月接续、每人错开、节假日改休', () => {
  const opt = {
    mode: 'cycle',
    pattern: ['sw', 'sw', 'sn', 'sr'],
    anchor: '2026-12-01',
    staffIds: ['a', 'b'],
    offsets: { b: 1 }
  };
  const dec = C.buildFillRows(Object.assign({ ym: '2026-12' }, opt));
  const jan = C.buildFillRows(Object.assign({ ym: '2027-01' }, opt));
  assert.deepEqual([dec.a[1], dec.a[2], dec.a[3], dec.a[4], dec.a[5]], ['sw', 'sw', 'sn', 'sr', 'sw']);
  assert.equal(dec.b[1], 'sw');
  assert.equal(dec.b[2], 'sn'); // 错开一天
  // 12-31 是第 31 天（下标 30，30 % 4 = 2 → 夜），1 月 1 日接着是休
  assert.equal(dec.a[31], 'sn');
  assert.equal(jan.a[1], 'sr');
  // 锚点晚于月初时也按周期倒推
  const before = C.buildFillRows({
    ym: '2026-11',
    mode: 'cycle',
    pattern: ['sw', 'sr'],
    anchor: '2026-12-01',
    staffIds: ['a']
  });
  assert.equal(before.a[30], 'sr'); // 11-30 是锚点前 1 天
  // 节假日改休
  const hol = C.buildFillRows(
    Object.assign({ ym: '2027-01', holidays: { '2027-01-01': { name: '元旦', off: true } }, holidayShift: 'sr' }, opt)
  );
  assert.equal(hol.a[1], 'sr');
  assert.equal(hol.b[1], 'sr');
});

test('快速填充参数校验', () => {
  const k = (o) => C.validateFill(o, TYPES).map((e) => e.key);
  assert.deepEqual(k({ mode: 'week', week: ['', '', '', '', '', '', ''], staffIds: ['a'] }), ['err.fill.emptyPattern']);
  assert.deepEqual(k({ mode: 'week', week: ['sw'], staffIds: ['a'] }), ['err.fill.pattern']);
  assert.deepEqual(k({ mode: 'week', week: ['gone', '', '', '', '', '', ''], staffIds: ['a'] }), ['err.fill.pattern']);
  assert.deepEqual(k({ mode: 'cycle', pattern: ['sw'], anchor: '2026-13-01', staffIds: [] }), [
    'err.fill.noStaff',
    'err.fill.anchor'
  ]);
  assert.deepEqual(k({ mode: 'cycle', pattern: new Array(15).fill('sw'), anchor: '2026-12-01', staffIds: ['a'] }), [
    'err.fill.cycleLength'
  ]);
  assert.deepEqual(k({ mode: 'cycle', pattern: ['sw', ''], anchor: '2026-12-01', staffIds: ['a'] }), []);
});

test('考勤汇总与微调（上一版自测：张三白班 +1、请假 -1，出勤 16）', () => {
  const d = sample();
  d.adjustments['2026-12'] = { s1: { work: 1, leave: -1, note: '补记 12-23 白班，请假改半天' } };
  const rows = C.attendance(d, '2026-12');
  assert.deepEqual(rows[0].auto, { work: 10, night: 5, rest: 5, leave: 2, attend: 15, empty: 9 });
  assert.equal(rows[0].final.work, 11);
  assert.equal(rows[0].final.leave, 1);
  assert.equal(rows[0].final.attend, 16);
  assert.equal(rows[0].adjusted, true);
  assert.equal(rows[1].adjusted, false);
  assert.equal(rows[1].final.attend, 23);
  // 排班改动后旧微调会让结果为负：按 0 计并标记
  d.adjustments['2026-12'].s1 = { rest: -9, note: 'x' };
  const r = C.attendance(d, '2026-12')[0];
  assert.equal(r.final.rest, 0);
  assert.deepEqual(r.clamped, ['rest']);
});

test('微调校验：必须写标注、整数、范围、调整后不为负、合计不超过当月天数', () => {
  const auto = { work: 10, night: 5, rest: 5, leave: 2 };
  const keys = (adj) => C.validateAdjustment(adj, auto, 31).errors.map((e) => e.key);
  assert.deepEqual(keys({ work: 1 }), ['err.adjust.noteRequired']);
  assert.deepEqual(keys({ work: 1, note: '  ' }), ['err.adjust.noteRequired']);
  assert.deepEqual(keys({ work: 1, note: '补记' }), []);
  assert.deepEqual(keys({ work: 1.5, note: 'a' }), ['err.adjust.integer']);
  assert.deepEqual(keys({ work: NaN, note: 'a' }), ['err.adjust.integer']);
  assert.deepEqual(keys({ work: 99, note: 'a' }), ['err.adjust.range']);
  assert.deepEqual(keys({ rest: -6, note: 'a' }), ['err.adjust.negative']);
  assert.deepEqual(keys({ work: 10, note: 'a' }), ['err.adjust.overDays']); // 10+10+5+5+2 = 32 > 31
  assert.deepEqual(keys({ work: 9, note: 'a' }), []);
  assert.deepEqual(keys({ note: 'x'.repeat(101) }), ['err.adjust.noteTooLong']);
  const ok = C.validateAdjustment({}, auto, 31);
  assert.equal(ok.ok, true);
  assert.equal(ok.hasAdjust, false);
});

test('首页：今日值班与本月概览', () => {
  const d = sample();
  const r = C.dutyOn(d, '2026-12-12'); // 张三夜班；李四 12 日：(12-1)%4=3 → 白
  assert.deepEqual(r.groups.find((g) => g.shift.id === 'sn').names, ['张三']);
  assert.deepEqual(r.groups.find((g) => g.shift.id === 'sw').names, ['李四']);
  assert.deepEqual(C.dutyOn(d, '2026-12-30').unassigned, ['张三']);
  const o = C.monthOverview(d, '2026-12');
  assert.equal(o.totals.sn, 13);
  assert.equal(o.totals.sw, 25);
  assert.equal(o.staffCount, 2);
  assert.equal(o.cells, 62);
  assert.equal(o.filled, 22 + 31);
});

test('节假日：批量文本解析', () => {
  const r = C.parseHolidayText(
    '# 注释\n2027-01-01 元旦\n2027/2/7,春节调休,班\n2027-02-06 春节 休\n2027-02-30 无效\n2027-03-01\n\n'
  );
  assert.deepEqual(r.items, [
    { date: '2027-01-01', name: '元旦', off: true },
    { date: '2027-02-07', name: '春节调休', off: false },
    { date: '2027-02-06', name: '春节', off: true }
  ]);
  assert.deepEqual(
    r.errors.map((e) => [e.line, e.key]),
    [
      [5, 'err.holiday.date'],
      [6, 'err.holiday.name']
    ]
  );
  const en = C.parseHolidayText("2027-01-01 New Year's Day\n2027-02-07 Make-up day work");
  assert.equal(en.items[0].name, "New Year's Day");
  assert.equal(en.items[1].off, false);
  assert.deepEqual(
    C.holidaysInMonth(
      { '2027-01-01': { name: '元旦', off: true }, '2027-02-06': { name: '春节', off: true } },
      '2027-01'
    ),
    {
      1: { name: '元旦', off: true }
    }
  );
});

test('抽查行：预填、合并已有内容、改名后的旧点位保留、不重复合并', () => {
  const pts = [
    { id: 'p1', name: '东门' },
    { id: 'p2', name: '车库' }
  ];
  const slots = ['22:00-23:00', '00:00-01:00'];
  assert.equal(C.buildInspectionRows(slots, pts, []).length, 4);
  const old = [
    { slot: '22:00-23:00', point: '车库', result: 'ok', situation: '正常', action: '', inspector: '张三' },
    { slot: '23:00', point: '旧点位', result: 'issue', situation: '门未锁', action: '已锁', inspector: '李四' }
  ];
  const rows = C.buildInspectionRows(slots, pts, old);
  assert.equal(rows.length, 5);
  assert.equal(rows[1].situation, '正常');
  assert.equal(rows[4].point, '旧点位');
  assert.deepEqual(C.inspectionDone({ rows: rows }), { done: 2, total: 5, issues: 1 });
  // 只选了结果也算已填
  assert.equal(C.rowDone({ result: 'ok', situation: '' }), true);
  assert.equal(C.rowDone({ result: '', situation: ' ' }), false);
  const rec = { '2026-12-27': { rows: [] }, '2026-12-29': { rows: rows }, '2026-12-28': { rows: [] } };
  assert.deepEqual(
    C.recentInspections(rec, 2).map((x) => x.date),
    ['2026-12-29', '2026-12-28']
  );
});

test('抽查：按时间段 + 点位修改行，异常汇总按月份过滤', () => {
  const rec = { rows: [{ slot: 'A', point: 'P', result: '', situation: '', action: '', inspector: '' }] };
  assert.equal(C.patchInspectionRow(rec, 'A', 'P', { result: 'issue', situation: '门没锁' }), true);
  assert.equal(C.patchInspectionRow(rec, 'A', 'Q', { result: 'ok' }), false);
  assert.equal(rec.rows[0].result, 'issue');
  const records = {
    '2026-11-30': { rows: [{ slot: 'A', point: 'P', result: 'issue', situation: '旧', action: '' }] },
    '2026-12-02': rec,
    '2026-12-05': { rows: [{ slot: 'B', point: 'Q', result: 'issue', situation: '灯不亮', action: '已报修' }] }
  };
  const list = C.inspectionIssues(records, '2026-12-01', '2026-12-31');
  assert.deepEqual(
    list.map((x) => [x.date, x.handled]),
    [
      ['2026-12-02', false],
      ['2026-12-05', true]
    ]
  );
});

test('列表名称（点位、时间段）：改名也查重（回归：上一版改名可以改成重复，导致抽查行合并错乱）', () => {
  const names = ['东门', '车库'];
  assert.equal(C.validateListName(names, '车库', 0, 30).key, 'err.list.duplicate');
  assert.equal(C.validateListName(names, '东门', 0, 30), null);
  assert.equal(C.validateListName(names, '', -1, 30).key, 'err.list.required');
  assert.equal(C.validateListName(names, '一'.repeat(31), -1, 30).key, 'err.list.tooLong');
  const arr = [1, 2, 3];
  assert.equal(C.moveItem(arr, 0, -1), false);
  assert.equal(C.moveItem(arr, 0, 1), true);
  assert.deepEqual(arr, [2, 1, 3]);
  assert.equal(C.moveItem(arr, -1, 1), false);
});

test('id 安全检查（导入数据时防原型污染）', () => {
  assert.ok(C.isSafeId('s1'));
  assert.ok(C.isSafeId(C.genId('s')));
  assert.ok(!C.isSafeId('__proto__'));
  assert.ok(!C.isSafeId('constructor'));
  assert.ok(!C.isSafeId('a b'));
  assert.ok(!C.isSafeId(''));
  assert.ok(!C.isSafeId(12));
  const ids = new Set();
  for (let i = 0; i < 1000; i++) ids.add(C.genId('x'));
  assert.equal(ids.size, 1000);
});
