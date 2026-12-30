'use strict';
// Excel 读写：用与网页相同的 lib/xlsx.full.min.js（SheetJS 0.20.3）写出再读回，逐格核对；
// 检查补写的冻结窗格 / A4 横向 / 打印标题；导入文件的限制与编码识别。
const test = require('node:test');
const assert = require('node:assert/strict');
const XLSX = require('../lib/xlsx.full.min.js');
const C = require('../js/core.js');
const D = require('../js/data.js');
const X = require('../js/xlsx-io.js');
const { createI18n } = require('../js/i18n.js');
const packs = { 'zh-CN': require('../i18n/zh-CN.js'), en: require('../i18n/en.js') };

const tZh = createI18n(packs, 'zh-CN').t;
const tEn = createI18n(packs, 'en').t;

function demo(lang) {
  const d = D.demoData('2026-12', lang || 'zh-CN', 'mall-security', '2026-12-30', 1);
  d.settings.orgName = lang === 'en' ? 'Sample Plaza' : '示例广场';
  d.settings.deptName = lang === 'en' ? 'Security' : '安全部';
  return d;
}

/** 写出 xlsx 字节并用 SheetJS 读回，同时返回压缩包里的 XML 方便检查 */
function write(sheets) {
  const bytes = X.writeXlsx(XLSX, sheets);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), 'PK'); // xlsx 是 zip
  const wb = XLSX.read(bytes, { type: 'array' });
  const zip = XLSX.CFB.read(bytes, { type: 'array' });
  const xml = (name) => {
    const i = zip.FullPaths.findIndex((p) => p.endsWith('/' + name));
    return i < 0 ? null : new TextDecoder().decode(zip.FileIndex[i].content);
  };
  return { bytes, wb, xml };
}

const rowsOf = (wb, i) => XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i || 0]], { header: 1, defval: '' });

test('使用的是 SheetJS 0.20.3（修复了 CVE-2023-30533 与 CVE-2024-22363）', () => {
  assert.equal(XLSX.version, '0.20.3');
});

test('排班表：标题、日号、星期、节假日行、班次、统计列、签字栏', () => {
  const d = demo();
  d.holidays['2026-12-25'] = { name: '示例活动日', off: true };
  d.staff[5].archived = true; // 停用但本月有排班：照样导出，名字后加标注
  const sheet = X.scheduleSheet(d, '2026-12', tZh);
  const { wb, xml } = write([sheet]);
  assert.equal(wb.SheetNames[0], '排班 2026-12');
  const rows = rowsOf(wb);
  assert.equal(rows[0][0], '示例广场 安全部 2026 年 12 月排班表');
  assert.equal(rows[1][0], '姓名');
  assert.equal(rows[1][1], 1);
  assert.equal(rows[1][31], 31);
  assert.equal(rows[2][1], '二'); // 2026-12-01 周二
  assert.equal(rows[3][0], '节假日');
  assert.equal(rows[3][25], '示例活动日');
  assert.deepEqual(rows[1].slice(32), [
    '白班天数',
    '夜班天数',
    '休息天数',
    '请假天数',
    '出勤天数',
    '夜班次数',
    '未排天数'
  ]);
  const z = rows[4];
  assert.equal(z[0], '张三');
  const c = C.countShifts(d.schedule['2026-12'], 's1', d.shiftTypes, '2026-12');
  for (let day = 1; day <= 31; day++)
    assert.equal(z[day], C.shiftById(d.shiftTypes, d.schedule['2026-12'].s1[day]).name);
  assert.deepEqual(z.slice(32), [c.byShift.sw, c.byShift.sn, c.byShift.sr, c.byShift.sl, c.attend, c.night, c.empty]);
  assert.equal(rows[9][0], '孙八（已停用）');
  const last = rows[rows.length - 1][0];
  assert.match(last, /^制表人：_+ +审核人：_+ +日期：_+$/);
  assert.match(rows[rows.length - 3][0], /^统计类别：白班=白班类/);
  // 补写的打印与视图设置
  const s1 = xml('xl/worksheets/sheet1.xml');
  assert.match(s1, /<pane xSplit="1" ySplit="4" topLeftCell="B5" activePane="bottomRight" state="frozen"\/>/);
  assert.match(s1, /<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"\/>/);
  assert.match(s1, /<sheetPr><pageSetUpPr fitToPage="1"\/><\/sheetPr>/);
  assert.match(s1, /<mergeCell ref="A1:AM1"\/>/);
  assert.match(
    xml('xl/workbook.xml'),
    /<definedName name="_xlnm.Print_Titles" localSheetId="0">&apos;排班 2026-12&apos;!\$2:\$4<\/definedName>/
  );
});

test('排班表：2 月（闰年 29 天）列数正确', () => {
  const d = demo();
  d.schedule['2028-02'] = { s1: { 29: 'sn' } };
  const rows = rowsOf(write([X.scheduleSheet(d, '2028-02', tZh)]).wb);
  assert.equal(rows[1][29], 29);
  assert.equal(rows[1][30], '白班天数');
  assert.equal(rows[3][29], '夜班');
});

test('考勤表：自动、微调、最终、标注，合并的分组表头', () => {
  const d = demo();
  const { wb, xml } = write([X.attendanceSheet(d, '2026-12', tZh)]);
  const rows = rowsOf(wb);
  assert.equal(rows[0][0], '示例广场 安全部 2026 年 12 月考勤统计表');
  assert.deepEqual(rows[1].slice(0, 2), ['姓名', '排班自动统计']);
  assert.deepEqual(rows[2].slice(1, 7), ['白班类', '夜班', '出勤', '休息', '请假', '未排']);
  const att = C.attendance(d, '2026-12')[0];
  const z = rows[3];
  assert.equal(z[0], '张三');
  assert.deepEqual(z.slice(1, 7), [
    att.auto.work,
    att.auto.night,
    att.auto.attend,
    att.auto.rest,
    att.auto.leave,
    att.auto.empty
  ]);
  assert.deepEqual(z.slice(7, 11), [1, 0, -1, 0]);
  assert.deepEqual(z.slice(11, 16), [
    att.final.work,
    att.final.night,
    att.final.attend,
    att.final.rest,
    att.final.leave
  ]);
  assert.equal(z[11], z[1] + 1);
  assert.equal(z[16], '15 日顶班一天，补记白班');
  assert.equal(rows[4][16], ''); // 没微调的人不写标注
  const s1 = xml('xl/worksheets/sheet1.xml');
  assert.match(s1, /<mergeCell ref="B2:G2"\/>/);
  assert.match(s1, /<mergeCell ref="A2:A3"\/>/);
  assert.match(s1, /ySplit="3"/);
});

test('档案盒：按筛选导出、状态文字、逾期天数、借还记录表；导出的文件能原样导回', () => {
  const d = demo();
  for (const [t, lang] of [
    [tZh, 'zh-CN'],
    [tEn, 'en']
  ]) {
    const dd = lang === 'en' ? demo('en') : d;
    const sheets = X.boxesSheets(dd, dd.boxes, '2026-12-30', t, t('box.exportFilter', { f: 'x', n: dd.boxes.length }));
    const { wb, bytes } = write(sheets);
    assert.equal(wb.SheetNames.length, 2);
    const rows = rowsOf(wb, 0);
    assert.equal(rows[2][0], t('box.col.code'));
    assert.equal(rows.length, 3 + 8);
    const overdue = rows.find((r) => r[0] === 'DA-005');
    assert.equal(overdue[3], t('box.status.out'));
    assert.equal(overdue[7], 6); // 应还日期 12-24，到 12-30 逾期 6 天
    const loans = rowsOf(wb, 1);
    assert.equal(loans[1][0], t('box.hist.code'));
    assert.equal(loans.length, 2 + 3); // DA-001 一条已还、DA-002 和 DA-005 各一条未还
    // 把导出的文件当成导入文件读回来，走导入解析
    const back = X.readImportFile(XLSX, bytes, 'export.xlsx');
    assert.equal(back.ok, true);
    assert.deepEqual(back.sheets, wb.SheetNames);
    const parsed = require('../js/boxes.js').parseBoxRows(back.rows);
    assert.equal(parsed.fatal, null, lang);
    assert.equal(parsed.errors.length, 0, JSON.stringify(parsed.errors));
    assert.equal(parsed.valid.length, 8);
    assert.deepEqual(
      parsed.valid.map((b) => b.status),
      dd.boxes.map((b) => b.status)
    );
  }
});

test('安全：以 = + - @ 开头的文字按文本写出，不会变成公式', () => {
  const d = demo();
  d.boxes[0].name = '=HYPERLINK("http://example.com","x")';
  d.boxes[1].remark = '@SUM(A1:A2)';
  const { xml, wb } = write(X.boxesSheets(d, d.boxes, '2026-12-30', tZh, ''));
  assert.doesNotMatch(xml('xl/worksheets/sheet1.xml'), /<f>/);
  assert.equal(rowsOf(wb)[2][1], '=HYPERLINK("http://example.com","x")');
});

test('抽查表与异常汇总', () => {
  const d = demo();
  const date = '2026-12-29';
  const { wb } = write([X.inspectionSheet(d, date, d.inspection.records[date], tZh), X.issuesSheet(d, '2026-12', tZh)]);
  const ins = rowsOf(wb, 0);
  assert.equal(ins[0][0], '示例广场 安全部 夜间抽查表（2026-12-29）');
  assert.deepEqual(ins[1], ['时间段', '点位', '结果', '情况', '处理', '抽查人']);
  assert.equal(ins.length, 2 + 20 + 4); // 20 行 + 小结 + 签字栏（各带一个空行）
  const issueRow = ins.find((r) => r[2] === '异常');
  assert.equal(issueRow[3], '通道有杂物堆放');
  assert.match(ins[ins.length - 3][0], /已填 20 \/ 20 行，异常 1 条/);
  const iss = rowsOf(wb, 1);
  assert.equal(iss[0][0], '示例广场 安全部 2026 年 12 月夜间抽查异常汇总');
  assert.deepEqual(
    iss.slice(2, 4).map((r) => [r[0], r[6]]),
    [
      ['2026-12-28', '已处理'],
      ['2026-12-29', '待处理']
    ]
  );
});

test('签字栏可以关闭；英文表头跟随语言', () => {
  const d = demo('en');
  d.settings.showSigners = false;
  const rows = rowsOf(write([X.scheduleSheet(d, '2026-12', tEn)]).wb);
  assert.equal(rows[0][0], 'Sample Plaza Security Duty Roster 2026-12');
  assert.equal(rows[1][0], 'Name');
  assert.equal(rows[2][1], 'Tu');
  assert.ok(!rows.some((r) => /Prepared by/.test(String(r[0]))));
});

test('中文界面建的数据用英文界面导出：默认表头、签字栏跟随语言，单位名称和人员不翻译', () => {
  const d = demo('zh-CN');
  const rows = rowsOf(write([X.scheduleSheet(d, '2026-12', tEn)]).wb);
  assert.equal(rows[0][0], '示例广场 安全部 Duty Roster 2026-12');
  assert.equal(rows[1][0], 'Name');
  assert.equal(rows[3][0], '张三');
  assert.match(String(rows[rows.length - 1][0]), /^Prepared by: _+ +Reviewed by: _+ +Date: _+$/);
  const ins = X.inspectionSheet(d, '2026-12-29', d.inspection.records['2026-12-29'], tEn);
  assert.equal(ins.aoa[0][0], '示例广场 安全部 Night Check Sheet 2026-12-29');
  // 同一份数据用中文导出不变
  assert.equal(
    X.inspectionSheet(d, '2026-12-29', d.inspection.records['2026-12-29'], tZh).aoa[0][0],
    '示例广场 安全部 夜间抽查表（2026-12-29）'
  );
  assert.equal(X.signLine(d.settings, tZh).indexOf('制表人'), 0);
});

test('工作表名与列字母', () => {
  assert.equal(X.sheetName('a/b:c?[d]'), 'a_b_c__d_');
  assert.equal(X.sheetName('x'.repeat(40)).length, 31);
  assert.equal(X.sheetName(''), 'Sheet1');
  assert.deepEqual(['A', 'Z', 'AA', 'AM', 'ZZ', 'AAA'], [0, 25, 26, 38, 701, 702].map(X.colLetter));
  assert.equal(X.textWidth('张三ab'), 6);
});

test('导入文件：类型、大小、行数限制', () => {
  const k = (r) => r.error && r.error.key;
  assert.equal(k(X.readImportFile(XLSX, new Uint8Array([1, 2]), 'a.pdf')), 'err.import.fileType');
  assert.equal(k(X.readImportFile(XLSX, new Uint8Array(0), 'a.csv')), 'err.import.empty');
  assert.equal(k(X.readImportFile(XLSX, new Uint8Array(2000), 'a.xlsx', { maxBytes: 1000 })), 'err.import.fileTooBig');
  assert.equal(k(X.readImportFile(XLSX, new TextEncoder().encode('不是表格'), 'a.xlsx')), 'err.import.unreadable');
  // 行数：用 sheetRows 只解析前面若干行，并根据 !fullref 报出实际行数
  const aoa = [['编号', '名称']];
  for (let i = 0; i < 80; i++) aoa.push(['A' + i, 'n']);
  const bytes = X.writeXlsx(XLSX, [{ name: 'S', aoa: aoa, cols: [], merges: [], freeze: null, printTitles: null }]);
  const r = X.readImportFile(XLSX, bytes, 'big.xlsx', { maxRows: 50 });
  assert.equal(k(r), 'err.import.tooManyRows');
  assert.equal(r.error.params.count, 81);
  assert.equal(X.readImportFile(XLSX, bytes, 'big.xlsx', { maxRows: 100 }).rows.length, 81);
});

test('导入文件：CSV 编码识别（UTF-8 带 BOM、UTF-8、GBK）', () => {
  const utf8 = new TextEncoder().encode('\uFEFF编号,名称\n001,合同\n');
  const a = X.readImportFile(XLSX, utf8, 'a.csv');
  assert.equal(a.encoding, 'utf-8');
  assert.deepEqual(a.rows, [
    ['编号', '名称'],
    ['001', '合同']
  ]); // CSV 按文本读，001 的前导零保留
  // 「编号,名称,状态\nGB-1,示例公司合同,在库\n」的 GBK 编码（Windows 中文版 Excel 另存 CSV 的默认编码）
  const gbk = Buffer.from('b1e0bac52cc3fbb3c62cd7b4ccac0a47422d312ccabec0fdb9abcbbebacfcdac2cd4dabfe20a', 'hex');
  const b = X.readImportFile(XLSX, new Uint8Array(gbk), 'gbk.csv');
  assert.equal(b.encoding, 'gb18030');
  assert.deepEqual(b.rows[1], ['GB-1', '示例公司合同', '在库']);
  const utf16 = new Uint8Array(
    Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('编号\t名称\nT1\t合同\n', 'utf16le')])
  );
  assert.equal(X.readImportFile(XLSX, utf16, 'a.txt').rows[1][1], '合同');
});

test('导入单元格取值：日期格式保留序列号、001 这类编号保留前导零、长数字不变成科学计数', () => {
  assert.equal(X.cellValue(XLSX, { t: 'n', v: 46359, z: 'yyyy/m/d', w: '2026/12/3' }), 46359);
  assert.equal(X.cellValue(XLSX, { t: 'n', v: 1, z: '000', w: '001' }), '001');
  assert.equal(X.cellValue(XLSX, { t: 'n', v: 123456789012, z: 'General', w: '1.23457E+11' }), '123456789012');
  assert.equal(X.cellValue(XLSX, { t: 's', v: 'DA-1' }), 'DA-1');
  assert.equal(X.cellValue(XLSX, { t: 'b', v: true }), 'TRUE');
  assert.equal(X.cellValue(XLSX, { t: 'e', v: 7 }), '');
  assert.equal(X.cellValue(XLSX, undefined), '');
  // 真实的 xlsx：日期单元格、带格式的编号
  const ws = XLSX.utils.aoa_to_sheet([
    ['编号', '名称', '状态', '借出人', '借出日期'],
    [{ t: 'n', v: 7, z: '000' }, '合同', '借出', '张三', { t: 'n', v: 46359, z: 'yyyy-mm-dd' }]
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'S');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  const r = X.readImportFile(XLSX, out, 'fmt.xlsx');
  const parsed = require('../js/boxes.js').parseBoxRows(r.rows);
  assert.equal(parsed.valid[0].code, '007');
  assert.equal(parsed.valid[0].borrowDate, '2026-12-03');
});
