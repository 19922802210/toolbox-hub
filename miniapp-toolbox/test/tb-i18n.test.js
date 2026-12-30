// 综合工具箱 · 中英双语：新增文案的 key 一致、英文界面下的工具与页面文案、图标名都存在
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const i18n = require('../utils/i18n');
const { mergeLocale, deepMerge } = require('../locales/merge');
const { ICONS } = require('../utils/icons');
const { load, input, ev, cleanup, ROOT } = require('./tb-harness');

const CJK = /[\u3400-\u9fff]/;
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test.afterEach(() => {
  i18n.setLang('zh');
  cleanup();
});

test('扩展文案文件：中英 key 一一对应、无空值、英文无汉字', () => {
  ['toolbox-tools', 'toolbox-packs', 'toolbox-ui'].forEach((name) => {
    const zh = i18n.flatten(require('../locales/zh/' + name));
    const en = i18n.flatten(require('../locales/en/' + name));
    assert.deepStrictEqual(Object.keys(zh).sort(), Object.keys(en).sort(), name);
    Object.keys(en).forEach((k) => {
      assert.ok(String(zh[k]).trim() && String(en[k]).trim(), name + ' ' + k);
      assert.ok(!CJK.test(String(en[k])), name + ' 英文含汉字 ' + k);
    });
  });
});

test('合并规则：同名分区逐层合并、扩展层优先、数组整体替换，不修改参数', () => {
  const base = { a: { x: 1, y: { p: 1 } }, list: [1, 2], s: 'base' };
  const out = mergeLocale(base, { a: { y: { q: 2 } }, list: [3] }, { s: 'ext', b: { z: 1 } });
  assert.deepStrictEqual(out, { a: { x: 1, y: { p: 1, q: 2 } }, list: [3], s: 'ext', b: { z: 1 } });
  assert.deepStrictEqual(base, { a: { x: 1, y: { p: 1 } }, list: [1, 2], s: 'base' });
  assert.deepStrictEqual(deepMerge({ a: 1 }, { a: { b: 2 } }), { a: { b: 2 } });
  // 底座文案保留，工具箱覆盖的只有声明过的 key
  const zh = require('../locales/zh');
  assert.strictEqual(zh.home.overviewTitle, '额度概览');
  assert.strictEqual(zh.home.toolsTitle, '常用工具');
  assert.strictEqual(zh.tpl.weekly.name, '工作周报');
  assert.strictEqual(zh.tpl.safety.name, '安全检查报告');
  assert.strictEqual(zh.tools.timestamp.name, '时间戳转换');
  assert.strictEqual(zh.tools.rmb.name, '人民币大写');
});

test('英文界面：8 个工具的结果与提示是英文（人民币大写的结果本身是中文，属于例外）', () => {
  i18n.setLang('en');
  const rmb = require('../pages/tools/rmb/logic');
  assert.match(rmb.parse('abc').message, /^Numbers only/);
  assert.match(rmb.toText(rmb.analyze('12')), /^In words: 壹拾贰元整\nWith commas: 12\nMoney format: ¥12\.00$/);
  const loan = require('../pages/tools/loan/logic');
  const r = loan.calc({ amount: '100', unit: 'wan', months: '12', rate: '3' });
  assert.ok(loan.summaryRows(r, 'ep').every((x) => !CJK.test(x.label + x.value)));
  assert.ok(!CJK.test(loan.toText(r)));
  const cd = require('../pages/tools/countdown/logic');
  const rows = cd.rows(
    { v: 1, items: [{ id: 'cd_1', title: 'Launch', date: '2027-01-11', repeat: 'none' }] },
    '2026-12-30'
  );
  assert.strictEqual(rows[0].copy, 'Launch: in 12 days (2027-01-11)');
  const diff = require('../pages/tools/diff/logic');
  assert.strictEqual(
    diff.statsText({ added: 1, removed: 2, same: 3 }),
    '1 added, 2 removed, 3 unchanged (3 changed in total)'
  );
  const radix = require('../pages/tools/radix/logic');
  assert.strictEqual(radix.convert('9', 8).message, 'Character 1 "9" is not a valid base 8 digit');
  const color = require('../pages/tools/color/logic');
  assert.strictEqual(color.analyze('#000').white.level.text, 'AAA');
  assert.match(color.analyze('nope').message, /^Unknown color/);
  const regex = require('../pages/tools/regex/logic');
  assert.match(regex.analyzeRisk('(a+)+').message, /^Blocked:/);
  const random = require('../pages/tools/random/logic');
  assert.match(random.checkDraw(['a'], '2'), /only 1 names/);
  // 工具名称
  const { TOOLS } = require('../config/tools');
  TOOLS.slice(11).forEach((t) => assert.ok(!CJK.test(t.name + t.desc), t.id));
});

test('英文界面：切换语言后工具页、模板包页、首页个性化页的文案跟着变', () => {
  const env = load('pages/tools/loan/index');
  env.inst.onAmount(input('100'));
  env.inst.onRate(input('3.1'));
  assert.strictEqual(env.inst.data.summary[0].label, '每月月供');
  i18n.setLang('en');
  env.inst.$syncLang();
  assert.strictEqual(env.inst.data.summary[0].label, 'Monthly payment');
  assert.strictEqual(env.inst.data.units[0].name, '10k yuan');
  assert.strictEqual(env.inst.data.t.scheduleTitle, 'Repayment schedule');
  cleanup();
  const packsPage = load('pages/packs/index');
  assert.strictEqual(packsPage.inst.data.rows[1].name, 'Property & security');
  assert.strictEqual(packsPage.inst.data.t.always, 'Always on');
  cleanup();
  const pers = load('pages/personalize/index');
  assert.deepStrictEqual(
    pers.inst.data.tabs.map((x) => x.name),
    ['Tools', 'Templates']
  );
  pers.inst.onNameInput(input('Zhang San'));
  assert.match(pers.inst.data.preview, /, Zhang San$/);
  cleanup();
  const regexPage = load('pages/tools/regex/index');
  assert.deepStrictEqual(
    regexPage.inst.data.examples.map((x) => x.key),
    ['date', 'amount', 'word'],
    '英文界面不给「连续汉字」示例'
  );
  regexPage.inst.onExample(ev({ key: 'word' }));
  assert.ok(!CJK.test(regexPage.inst.data.text));
});

test('新页面和改过的页面里写死的图标名都在图标表里', () => {
  const files = [
    'pages/home/index.wxml',
    'pages/copy/index.wxml',
    'pages/settings/index.wxml',
    'pages/about/index.wxml',
    'pages/packs/index.wxml',
    'pages/personalize/index.wxml'
  ].concat(
    ['rmb', 'loan', 'countdown', 'diff', 'radix', 'color', 'regex', 'random'].map(
      (id) => `pages/tools/${id}/index.wxml`
    )
  );
  let n = 0;
  files.forEach((f) => {
    for (const m of read(f).matchAll(/<dl-icon[^>]*\bname="([a-z-]+)"/g)) {
      n += 1;
      assert.ok(ICONS[m[1]], `${f}: ${m[1]}`);
    }
    for (const m of read(f).matchAll(/<dl-empty[^>]*\bicon="([a-z-]+)"/g)) assert.ok(ICONS[m[1]], `${f}: ${m[1]}`);
  });
  assert.ok(n > 10);
  [
    'yuan',
    'percent',
    'hourglass',
    'diff',
    'hash',
    'regex',
    'dice',
    'shield',
    'cart',
    'video',
    'grid',
    'layers',
    'arrow-up',
    'arrow-down'
  ].forEach((k) => assert.ok(ICONS[k], k));
});
