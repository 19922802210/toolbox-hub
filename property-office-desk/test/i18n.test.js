'use strict';
// 语言包：中英文 key 一一对应、没有空值、占位符一致；代码里用到的 key 都存在
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createI18n } = require('../js/i18n.js');
const zh = require('../i18n/zh-CN.js');
const en = require('../i18n/en.js');
const C = require('../js/core.js');
const B = require('../js/boxes.js');
const D = require('../js/data.js');

const root = path.join(__dirname, '..');
const placeholders = (s) =>
  [...String(s).matchAll(/\{(\w+)\}/g)]
    .map((m) => m[1])
    .sort()
    .join(',');
const jsFiles = fs
  .readdirSync(path.join(root, 'js'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({ name: f, text: fs.readFileSync(path.join(root, 'js', f), 'utf8') }));

test('中英文语言包 key 完全一致', () => {
  const a = Object.keys(zh).sort();
  const b = Object.keys(en).sort();
  assert.deepEqual(
    a.filter((k) => !(k in en)),
    []
  );
  assert.deepEqual(
    b.filter((k) => !(k in zh)),
    []
  );
  assert.ok(a.length > 500);
});

test('没有空值，占位符两边一致', () => {
  for (const k of Object.keys(zh)) {
    assert.equal(typeof zh[k], 'string', k);
    assert.ok(zh[k].trim(), 'zh 空值 ' + k);
    assert.ok(en[k].trim(), 'en 空值 ' + k);
    assert.equal(placeholders(zh[k]), placeholders(en[k]), '占位符不一致 ' + k);
  }
});

test('英文包里没有漏翻的中文，中文包的界面文字是中文', () => {
  // 英文包只允许语言切换按钮本身写中文
  const allowZhInEn = ['lang.switchTo', 'lang.switchTitle'];
  for (const k of Object.keys(en)) {
    if (allowZhInEn.indexOf(k) >= 0) continue;
    assert.doesNotMatch(en[k], /[\u4e00-\u9fff]/, 'en 里有中文：' + k);
  }
});

test("代码里直接写的 t('key') 都存在", () => {
  const missing = [];
  for (const f of jsFiles) {
    for (const m of f.text.matchAll(/\bt\(\s*'([a-zA-Z0-9_.]+)'/g)) {
      if (m[1].endsWith('.')) continue; // 前缀拼接，见下一个测试
      if (!(m[1] in zh)) missing.push(f.name + ': ' + m[1]);
    }
  }
  assert.deepEqual(missing, []);
});

test('纯逻辑返回的错误 key 都存在', () => {
  const missing = [];
  for (const f of jsFiles) {
    for (const m of f.text.matchAll(/\b(?:err|Core\.err|fail)\(\s*'((?:err|warn)\.[a-zA-Z0-9_.]+)'/g))
      if (!(m[1] in zh)) missing.push(f.name + ': ' + m[1]);
    for (const m of f.text.matchAll(/key:\s*'((?:err|warn)\.[a-zA-Z0-9_.]+)'/g))
      if (!(m[1] in zh)) missing.push(f.name + ': ' + m[1]);
  }
  assert.deepEqual(missing, []);
});

test('拼接出来的 key 家族齐全', () => {
  const need = [];
  B.STATUS.forEach((s) => need.push('box.status.' + s));
  C.KINDS.forEach((k) => need.push('kind.' + k));
  C.STAT_KEYS.concat(['attend', 'empty']).forEach((k) => need.push('stat.' + k));
  C.STAT_KEYS.forEach((k) => need.push('field.' + k));
  for (let i = 0; i < 7; i++) need.push('week.short.' + i, 'week.long.' + i);
  ['none', 'ok', 'issue'].forEach((r) => need.push('insp.result.' + r));
  ['auto', 'light', 'dark'].forEach((x) => need.push('theme.' + x));
  ['unavailable', 'readFailed', 'corrupt', 'writeFailed'].forEach((x) => need.push('storage.' + x));
  D.TEMPLATE_KEYS.forEach((k) => need.push('set.tpl.' + k, 'field.template.' + k));
  ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate', 'overdue', 'remark'].forEach((k) =>
    need.push('box.col.' + k)
  );
  ['code', 'name', 'borrower', 'outDate', 'dueDate', 'returnDate', 'overdue', 'note'].forEach((k) =>
    need.push('box.hist.' + k)
  );
  ['slot', 'point', 'result', 'situation', 'action', 'inspector'].forEach((k) => need.push('insp.col.' + k));
  ['date', 'slot', 'point', 'situation', 'action', 'inspector', 'handled'].forEach((k) => need.push('issues.col.' + k));
  ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate', 'remark'].forEach((k) =>
    need.push('field.' + k)
  );
  ['orgName', 'deptName', 'appTitle', 'inspectionTitle', 'signers', 'loanDays', 'nightCutoff'].forEach((k) =>
    need.push('field.' + k)
  );
  assert.deepEqual(
    need.filter((k) => !(k in zh)),
    []
  );
});

test('引擎：占位符替换、缺词回退中文、错误对象翻译字段名', () => {
  const i = createI18n({ 'zh-CN': zh, en: en }, 'en');
  assert.equal(i.t('common.pageOf', { page: 2, pages: 5 }), 'Page 2 of 5');
  assert.equal(i.t('no.such.key'), 'no.such.key');
  assert.equal(i.te({ key: 'err.adjust.integer', params: { field: 'work' } }), '“Day-type” must be a whole number');
  assert.equal(
    i.te({ key: 'err.import.missingColumns', params: { fields: ['code', 'name'] } }),
    'Required columns not found in the header: Code, Name'
  );
  const partial = createI18n({ 'zh-CN': zh, en: { 'nav.home': 'Home' } }, 'en');
  assert.equal(partial.t('nav.boxes'), '档案盒'); // 缺词回退中文
  assert.equal(partial.setLang('fr'), 'en');
  const z = createI18n({ 'zh-CN': zh, en: en }, 'xx');
  assert.equal(z.lang(), 'zh-CN');
  assert.equal(z.te({ key: 'err.box.tooLong', params: { field: 'name', max: 60 } }), '「名称」最多 60 个字');
});
