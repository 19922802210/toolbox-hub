'use strict';
/* Excel 导出：用 SheetJS 写出，再用 SheetJS 读回逐格核对；检查班次颜色、冻结窗格、A4 横向 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const XLSX = require('../lib/xlsx.full.min.js');
const Xlsx = require('../js/core/xlsx-export.js');
const Samples = require('../js/core/samples.js');
const Solver = require('../js/core/solver.js');
const Dg = require('../js/core/diagnose.js');
const I18N = require('../js/i18n/i18n.js');

const packs = { 'zh-CN': require('../js/i18n/zh-CN.js'), en: require('../js/i18n/en.js') };

function build(lang) {
  const i18n = I18N.create(packs, lang);
  const p = Samples.build('security-12', lang);
  const r = Solver.runSync(Solver.solve(p, { effort: 'quick' }));
  return { p, r, i18n };
}

function unzipText(bytes, name) {
  const cfb = XLSX.CFB.read(bytes, { type: 'array' });
  const e = XLSX.CFB.find(cfb, '/' + name);
  return e ? new TextDecoder().decode(e.content) : null;
}

test('SheetJS 版本是 0.20.3，并带有许可证文件', () => {
  assert.equal(XLSX.version, '0.20.3');
  const lic = fs.readFileSync(path.join(__dirname, '..', 'lib', 'SheetJS.LICENSE.txt'), 'utf8');
  assert.match(lic, /Apache License/);
  assert.match(lic, /Version 2\.0/);
});

test('写出后读回：至少三张表，每个单元格与生成的内容一致（中文）', () => {
  const { p, r, i18n } = build('zh-CN');
  const sheets = Xlsx.buildSheets(p, r.masks, i18n, { exportedAt: '2027-01-01T00:00:00Z' });
  const bytes = Xlsx.writeXlsx(XLSX, p, r.masks, i18n, { exportedAt: '2027-01-01T00:00:00Z' });
  const wb = XLSX.read(bytes, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['排班表', '统计', '规则与冲突说明', '人员与班次']);
  sheets.forEach((sh, i) => {
    const back = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[i]], { header: 1, defval: null, blankrows: true });
    for (let rr = 0; rr < sh.aoa.length; rr++) {
      const row = sh.aoa[rr];
      for (let c = 0; c < row.length; c++) {
        // 空字符串单元格会原样写出（读回也是空字符串）；数组里缺的位置读回是 null
        const want = row[c] === undefined || row[c] === null ? null : row[c];
        const got = back[rr] ? back[rr][c] : null;
        assert.equal(got === undefined ? null : got, want, sh.name + ' ' + Xlsx.addr(rr, c));
      }
    }
  });
  // 排班表：第 4 行起是人员，班次格子是班次简称
  const ws = wb.Sheets['排班表'];
  assert.equal(ws.A4.v, p.people[0].name);
  const code = r.rows.p01[0] ? p.shifts.find((s) => s.id === r.rows.p01[0]).code : '休';
  assert.equal(ws.C4.v, code);
});

test('样式：班次颜色写进 styles.xml，格子带样式编号，冻结窗格，A4 横向', () => {
  const { p, r, i18n } = build('zh-CN');
  const bytes = Xlsx.writeXlsx(XLSX, p, r.masks, i18n, {});
  const styles = unzipText(bytes, 'xl/styles.xml');
  for (const s of p.shifts) assert.ok(styles.includes('FF' + Xlsx.tint(s.color, 0.45)), '缺少班次颜色 ' + s.name);
  assert.match(styles, /<cellXfs count="(\d+)"/);
  const count = Number(/<cellXfs count="(\d+)"/.exec(styles)[1]);
  assert.equal((styles.match(/<xf [^>]*xfId="0"/g) || []).length, count, 'cellXfs 的 count 要和实际数量一致');
  const sheet1 = unzipText(bytes, 'xl/worksheets/sheet1.xml');
  assert.match(sheet1, /<c r="C4" s="\d+"/);
  assert.match(sheet1, /<pane xSplit="2" ySplit="3" topLeftCell="C4" activePane="bottomRight" state="frozen"\/>/);
  assert.match(sheet1, /<pageSetup paperSize="9" orientation="landscape"\/>/);
  // pageSetup 必须在 pageMargins 之后（OOXML 元素顺序）
  assert.ok(sheet1.indexOf('<pageMargins') < sheet1.indexOf('<pageSetup'));
  // 每个 c 元素最多一个 s 属性
  assert.ok(!/<c [^>]*s="\d+"[^>]*s="\d+"/.test(sheet1));
});

test('规则与冲突说明：无解项目导出时写入诊断原因和建议（英文）', () => {
  const i18n = I18N.create(packs, 'en');
  const p = Samples.build('understaffed-8', 'en');
  const dg = Solver.runSync(Dg.diagnose(p, { timeLimitMs: 20000 }));
  const masks = new Uint16Array(p.people.length * p.period.days);
  const bytes = Xlsx.writeXlsx(XLSX, p, masks, i18n, { diagnosis: dg });
  const wb = XLSX.read(bytes, { type: 'array' });
  assert.deepEqual(wb.SheetNames, ['Roster', 'Statistics', 'Rules & conflicts', 'People & shifts']);
  const rows = XLSX.utils.sheet_to_json(wb.Sheets['Rules & conflicts'], { header: 1, defval: '' });
  const flat = rows.map((r) => r.join(' | ')).join('\n');
  assert.match(flat, /Infeasibility diagnosis/);
  assert.match(flat, /Jan 8/);
  assert.match(flat, /Suggestion/);
  assert.match(flat, /Verified: solvable after applying/);
});

test('工作表名：去掉 Excel 不允许的字符并截到 31 个字符', () => {
  assert.equal(Xlsx.sheetName('a/b?c*d[e]f:g\\h'), 'a_b_c_d_e_f_g_h');
  assert.equal(Xlsx.sheetName('x'.repeat(40)).length, 31);
});

test('浅色混合与单元格地址', () => {
  assert.equal(Xlsx.tint('#000000', 0.5), '808080');
  assert.equal(Xlsx.tint('#ffffff', 0.3), 'FFFFFF');
  assert.equal(Xlsx.addr(0, 0), 'A1');
  assert.equal(Xlsx.addr(3, 27), 'AB4');
});
