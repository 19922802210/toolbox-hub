'use strict';
// 数据结构：默认数据、演示数据、预设套用、备份校验与 v1 迁移、危险输入、设置文件、表头模板
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const D = require('../js/data.js');
const P = require('../js/presets.js');

const roundTrip = (o) => JSON.parse(JSON.stringify(o));

/** 上一版（数据版本 1）的典型数据 */
function v1Data() {
  return {
    version: 1,
    staff: [
      { id: 's1', name: '张三' },
      { id: 'smk3x1a2', name: '李四' }
    ],
    shiftTypes: [
      { id: 'sw', name: '白班', color: '#f6c343', kind: 'work' },
      { id: 'sn', name: '夜班', color: '#7986cb', kind: 'night' },
      { id: 'sr', name: '休息', color: '#aed581', kind: 'rest' },
      { id: 'sl', name: '请假', color: '#ef9a9a', kind: 'leave' }
    ],
    schedule: { '2026-12': { s1: { 1: 'sw', 2: 'sn' }, smk3x1a2: { 31: 'sr' } } },
    adjustments: { '2026-12': { s1: { work: 1, night: 0, rest: 0, leave: 0, note: '补记' } } },
    boxes: [
      {
        id: 'b1',
        code: 'DA-001',
        name: '合同',
        location: 'A',
        status: '在库',
        borrower: '',
        borrowDate: '',
        remark: ''
      },
      {
        id: 'b2',
        code: 'DA-002',
        name: '记录',
        location: 'A',
        status: '借出',
        borrower: '张三',
        borrowDate: '2026-12-02',
        remark: ''
      },
      {
        id: 'b3',
        code: 'DA-003',
        name: '台账',
        location: 'B',
        status: '待整改',
        borrower: '',
        borrowDate: '',
        remark: ''
      },
      {
        id: 'b4',
        code: 'DA-004',
        name: '巡检',
        location: 'B',
        status: '已整改',
        borrower: '',
        borrowDate: '',
        remark: ''
      }
    ],
    inspection: {
      points: [{ id: 'p1', name: '东门岗亭' }],
      slots: ['22:00-23:00', '00:00-01:00'],
      records: {
        '2026-12-29': {
          rows: [
            { slot: '22:00-23:00', point: '东门岗亭', situation: '正常', action: '', inspector: '张三' },
            { slot: '00:00-01:00', point: '东门岗亭', situation: '', action: '', inspector: '' }
          ],
          updatedAt: 1
        }
      }
    },
    meta: { lastBackupAt: null, lastChangeAt: 5, theme: 'dark' }
  };
}

test('空白数据：按预设和语言生成，结构可以通过校验', () => {
  for (const id of P.IDS) {
    for (const lang of P.LANGS) {
      const d = D.emptyData(lang, id, 1);
      assert.equal(d.version, D.DATA_VERSION);
      assert.equal(d.settings.preset, id);
      assert.equal(d.meta.setupDone, false);
      const r = D.parseData(roundTrip(d));
      assert.equal(r.ok, true, id + '/' + lang + ' ' + JSON.stringify(r.errors));
    }
  }
});

test('演示数据：虚构人员、两个月轮换排班、逾期档案盒、异常抽查；可以通过校验', () => {
  const d = D.demoData('2026-12', 'zh-CN', 'mall-security', '2026-12-30', 1);
  assert.deepEqual(
    d.staff.map((s) => s.name),
    ['张三', '李四', '王五', '赵六', '钱七', '孙八']
  );
  assert.deepEqual(Object.keys(d.schedule).sort(), ['2026-11', '2026-12']);
  assert.equal(d.meta.demo, true);
  assert.equal(d.meta.setupDone, true);
  assert.equal(d.boxes.filter((b) => b.status === 'out' && b.dueDate < '2026-12-30').length, 1);
  assert.deepEqual(Object.keys(d.inspection.records), ['2026-12-27', '2026-12-28', '2026-12-29']);
  const issues = C.inspectionIssues(d.inspection.records, '2026-12-01', '2026-12-31');
  assert.deepEqual(
    issues.map((x) => x.handled),
    [true, false]
  );
  // 轮换跨月接续：11-27 ~ 12-04 连续 8 天必须严格按 4 天周期重复
  const seq = [];
  for (let day = 27; day <= 30; day++) seq.push(d.schedule['2026-11'].s1[day]);
  for (let day = 1; day <= 4; day++) seq.push(d.schedule['2026-12'].s1[day]);
  for (let i = 0; i < 4; i++) assert.equal(seq[i], seq[i + 4], '第 ' + i + ' 天');
  assert.deepEqual(
    seq.slice().sort(),
    P.get('mall-security', 'zh-CN').demoCycle.concat(P.get('mall-security', 'zh-CN').demoCycle).sort()
  );
  assert.equal(D.parseData(roundTrip(d)).ok, true);
  for (const id of P.IDS)
    assert.equal(D.parseData(roundTrip(D.demoData('2027-02', 'en', id, '2027-02-10', 1))).ok, true, id);
  const en = D.demoData('2026-12', 'en', 'cleaning', '2026-12-30', 1);
  assert.equal(en.staff[0].name, 'Zhang San');
  assert.ok(en.boxes.every((b) => /^Sample Company /.test(b.name)));
});

test('迁移：上一版（版本 1）数据升级到版本 2', () => {
  const r = D.parseData(v1Data(), { now: 9 });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.migratedFrom, 1);
  assert.equal(r.theme, 'dark');
  const d = r.data;
  assert.equal(d.version, 2);
  assert.deepEqual(
    d.boxes.map((b) => b.status),
    ['in', 'out', 'pending', 'fixed']
  );
  assert.equal(d.settings.deptName, '安全部');
  assert.equal(d.meta.setupDone, true); // 老用户不再弹向导
  assert.equal(d.schedule['2026-12'].s1['2'], 'sn');
  assert.equal(d.adjustments['2026-12'].s1.work, 1);
  // 写了情况的旧抽查行迁移为「正常」，没写的保持未查
  assert.deepEqual(
    d.inspection.records['2026-12-29'].rows.map((x) => x.result),
    ['ok', '']
  );
  // 旧班次没有简称：取名称第一个字
  assert.equal(C.shiftShort(d.shiftTypes[0]), '白');
  // 迁移后的借出盒子归还时会补全借还记录
  assert.equal(d.boxes[1].history.length, 0);
});

test('校验失败：结构不对、别的工具的文件、设置文件、版本太新', () => {
  const k = (o) => D.parseData(o).errors.map((e) => e.key);
  assert.deepEqual(k(null), ['err.backup.notObject']);
  assert.deepEqual(k([]), ['err.backup.notObject']);
  assert.deepEqual(k({}), ['err.backup.noVersion']);
  assert.deepEqual(k({ version: '2' }), ['err.backup.noVersion']);
  assert.deepEqual(k({ app: 'other-tool', version: 2 }), ['err.backup.otherApp']);
  assert.deepEqual(k({ app: D.APP_ID, kind: D.SETTINGS_KIND, version: 2 }), ['err.backup.isSettings']);
  const hi = roundTrip(D.emptyData('zh-CN'));
  hi.version = 99;
  assert.deepEqual(k(hi), ['err.backup.tooNew']);
  assert.ok(k({ version: 2, staff: 'x' }).indexOf('err.backup.field') >= 0);
});

test('校验失败：各种坏数据都会被拒绝，错误最多列 20 条', () => {
  const base = () => roundTrip(D.demoData('2026-12', 'zh-CN', 'mall-security', '2026-12-30', 1));
  const bad = [
    (d) => (d.boxes[0].status = '丢失'),
    (d) => (d.shiftTypes[0].kind = 'x'),
    (d) => (d.shiftTypes[0].color = 'red;background:url(x)'), // CSS 注入
    (d) => (d.shiftTypes = []),
    (d) => (d.schedule['2026-13'] = {}),
    (d) => (d.schedule['2026-12'].s1['32'] = 'sw'),
    (d) => (d.schedule['2026-12'].s1['1'] = '<img src=x>'),
    (d) => (d.inspection.records.bad = { rows: [] }),
    (d) => (d.staff[0].id = 'a b'),
    (d) => d.staff.push({ id: 's1', name: '重复 id' }),
    (d) => (d.boxes[0].borrowDate = '2026-02-30'),
    (d) => (d.settings.loanDays = -1),
    (d) => (d.settings.templates = 'x'),
    (d) => (d.holidays['2026-02-30'] = { name: 'x', off: true })
  ];
  bad.forEach((mut, i) => {
    const d = base();
    mut(d);
    const r = D.parseData(d);
    assert.equal(r.ok, false, '第 ' + (i + 1) + ' 种坏数据没有被拒绝');
    assert.equal(r.data, null);
  });
  const many = base();
  many.boxes = Array.from({ length: 30 }, (_, i) => ({ id: 'x' + i, code: '', status: 'in' }));
  assert.equal(D.parseData(many).errors.length, 20);
});

test('安全：__proto__ 等危险键被拒绝，不会污染原型；未知字段不会带进来', () => {
  const evil = JSON.parse(
    '{"version":2,"staff":[{"id":"__proto__","name":"x"}],"shiftTypes":[{"id":"sw","name":"白班","color":"#fcd34d","kind":"work"}],"schedule":{},"boxes":[],"inspection":{"points":[],"slots":[],"records":{}}}'
  );
  assert.equal(D.parseData(evil).ok, false);
  const evil2 = roundTrip(D.emptyData('zh-CN'));
  evil2.schedule = JSON.parse('{"2026-12":{"__proto__":{"1":"sw"}}}');
  assert.equal(D.parseData(evil2).ok, false);
  const evil3 = JSON.parse(
    JSON.stringify(D.emptyData('zh-CN')).replace('{', '{"__proto__":{"polluted":"yes"},"extra":1,')
  );
  const r = D.parseData(evil3);
  assert.equal(r.ok, true);
  assert.equal({}.polluted, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(r.data, 'extra'), false);
  assert.equal(Object.getPrototypeOf(r.data), Object.prototype);
});

test('预设套用：替换设置、点位与时间段；班次可选替换；可保留单位名称', () => {
  const d = D.demoData('2026-12', 'zh-CN', 'mall-security', '2026-12-30', 1);
  d.settings.orgName = '示例物业';
  D.applyPreset(d, 'cleaning', 'zh-CN', { keepOrg: true });
  assert.equal(d.settings.preset, 'cleaning');
  assert.equal(d.settings.orgName, '示例物业');
  assert.equal(d.settings.inspectionTitle, '保洁检查');
  assert.equal(d.settings.nightCutoff, 0);
  assert.deepEqual(d.inspection.slots, ['08:00', '11:00', '14:00', '17:00']);
  assert.equal(d.shiftTypes[0].id, 'sw'); // 没勾替换班次
  D.applyPreset(d, 'cleaning', 'zh-CN', { replaceShifts: true });
  assert.deepEqual(
    d.shiftTypes.map((t) => t.id),
    ['se', 'sv', 'sr', 'sl']
  );
  assert.equal(d.settings.orgName, '示例公司');
  assert.equal(d.staff.length, 6); // 人员和记录不动
});

test('设置文件：导出再导入（不含人员和记录）', () => {
  const d = D.demoData('2026-12', 'zh-CN', 'office-building', '2026-12-30', 1);
  d.settings.orgName = '示例物业';
  const file = roundTrip(D.exportSettings(d));
  assert.equal(file.kind, D.SETTINGS_KIND);
  assert.equal(file.staff, undefined);
  assert.equal(file.boxes, undefined);
  const r = D.parseSettingsFile(file);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.value.settings.orgName, '示例物业');
  assert.equal(r.value.shiftTypes.length, 5);
  assert.equal(D.parseSettingsFile(roundTrip(d)).errors[0].key, 'err.settingsFile.kind'); // 备份文件不能当设置文件
  const bad = roundTrip(file);
  bad.shiftTypes[0].kind = 'x';
  assert.equal(D.parseSettingsFile(bad).ok, false);
});

test('设置表单校验与签字栏解析', () => {
  const s = D.defaultSettings('zh-CN');
  assert.deepEqual(D.validateSettings(s), []);
  const k = (patch) =>
    D.validateSettings(Object.assign({}, s, patch)).map((e) => e.key + ':' + (e.params && e.params.field));
  assert.deepEqual(k({ orgName: '名'.repeat(41) }), ['err.settings.tooLong:orgName']);
  assert.deepEqual(k({ inspectionTitle: ' ' }), ['err.settings.required:inspectionTitle']);
  assert.deepEqual(k({ templates: Object.assign({}, s.templates, { schedule: '' }) }), [
    'err.settings.required:template.schedule'
  ]);
  assert.deepEqual(k({ loanDays: 1.5 }), ['err.settings.range:loanDays']);
  assert.deepEqual(k({ nightCutoff: 13 }), ['err.settings.range:nightCutoff']);
  assert.deepEqual(k({ signers: ['a', 'b', 'c', 'd', 'e'] }), ['err.settings.signers:undefined']);
  assert.deepEqual(D.parseSigners('制表人、审核人，负责人;  '), ['制表人', '审核人', '负责人']);
  assert.deepEqual(D.parseSigners('Prepared by, Reviewed by'), ['Prepared by', 'Reviewed by']);
});

test('打印表头：按设置生成（不再写死「安全部」）', () => {
  const s = Object.assign(D.defaultSettings('zh-CN'), { orgName: '示例广场', deptName: '安全部' });
  assert.equal(D.docTitle(s, 'schedule', { year: 2026, month: 12 }), '示例广场 安全部 2026 年 12 月排班表');
  assert.equal(D.docTitle(s, 'inspection', { date: '2026-12-29' }), '示例广场 安全部 夜间抽查表（2026-12-29）');
  const s2 = Object.assign(D.defaultSettings('zh-CN', 'cleaning'), { orgName: '示例公司', deptName: '保洁班组' });
  assert.equal(D.docTitle(s2, 'issues', { year: 2027, month: 1 }), '示例公司 保洁班组 2027 年 1 月保洁检查异常汇总');
  const en = Object.assign(D.defaultSettings('en'), { orgName: 'Sample Plaza', deptName: 'Security' });
  assert.equal(D.docTitle(en, 'schedule', { year: 2026, month: 12 }), 'Sample Plaza Security Duty Roster 2026-12');
  assert.equal(
    D.docTitle(Object.assign({}, s, { orgName: '', deptName: '' }), 'schedule', { year: 2026, month: 12 }),
    '2026 年 12 月排班表'
  );
});

test('设置跟随界面语言：没改过的默认表头、签字栏、抽查名称换成当前语言，改过的保持原样', () => {
  const zh = Object.assign(D.defaultSettings('zh-CN'), { orgName: '示例广场', deptName: '安全部' });
  const en = D.localizeSettings(zh, 'en');
  assert.equal(D.docTitle(en, 'schedule', { year: 2026, month: 12 }), '示例广场 安全部 Duty Roster 2026-12');
  assert.deepEqual(en.signers, ['Prepared by', 'Reviewed by']);
  assert.equal(en.inspectionTitle, 'Night Check');
  assert.equal(en.orgName, '示例广场'); // 单位名称是用户数据，不翻译
  assert.equal(zh.templates.schedule, '{org} {dept} {year} 年 {month} 月排班表'); // 原对象不变
  // 英文默认值切回中文
  const back = D.localizeSettings(D.defaultSettings('en', 'cleaning'), 'zh-CN');
  assert.equal(back.inspectionTitle, '保洁检查');
  assert.equal(back.templates.issues, '{org} {dept} {year} 年 {month} 月{inspection}异常汇总');
  assert.deepEqual(back.signers, ['制表人', '审核人']);
  // 写字楼和小区预设都叫「夜间巡查」，都换成 Night Patrol
  assert.equal(D.localizeSettings(D.defaultSettings('zh-CN', 'residential'), 'en').inspectionTitle, 'Night Patrol');
  // 自己改过的不动
  const custom = Object.assign(D.defaultSettings('zh-CN'), {
    inspectionTitle: '夜查',
    signers: ['值班长', '经理'],
    templates: Object.assign({}, D.defaultSettings('zh-CN').templates, { schedule: '{org}排班（{year}.{month}）' })
  });
  const c = D.localizeSettings(custom, 'en');
  assert.equal(c.inspectionTitle, '夜查');
  assert.deepEqual(c.signers, ['值班长', '经理']);
  assert.equal(c.templates.schedule, '{org}排班（{year}.{month}）');
  assert.equal(c.templates.attendance, '{org} {dept} Attendance {year}-{month}'); // 没改的那几项照样跟随语言
  // 不认识的语言按中文
  assert.equal(D.localizeSettings(D.defaultSettings('en'), 'fr').inspectionTitle, '夜间抽查');
});

test('备份提醒：有改动且超过 7 天没备份', () => {
  const day = 86400000;
  const now = 100 * day;
  assert.equal(D.needBackupReminder({ lastChangeAt: null, lastBackupAt: null }, now), false);
  assert.equal(D.needBackupReminder({ lastChangeAt: now, lastBackupAt: null }, now), true);
  assert.equal(D.needBackupReminder({ lastChangeAt: now - day, lastBackupAt: now - 3 * day }, now), false);
  assert.equal(D.needBackupReminder({ lastChangeAt: now - day, lastBackupAt: now - 8 * day }, now), true);
  assert.equal(D.needBackupReminder({ lastChangeAt: now - 9 * day, lastBackupAt: now - 8 * day }, now), false);
});
