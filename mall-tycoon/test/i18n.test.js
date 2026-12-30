'use strict';
/**
 * 语言包一致性：zh.js 与 en.js 的 key 一一对应、没有空值、占位符相同、英文包里没有中文；
 * 代码里写死的 key（t('…')、data-i18n="…"）和按枚举拼出来的 key（业态、部门、事件、错误码、日志……）都要存在。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const I18n = require('../js/core/i18n.js');
const zh = require('../js/i18n/zh.js');
const en = require('../js/i18n/en.js');
const { BALANCE: B, PARAM_DOCS, E } = require('./helpers/play.js');
const SaveLib = require('../js/core/save.js');
const Store = require('../js/core/store.js');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sources = ['index.html']
  .concat(fs.readdirSync(path.join(ROOT, 'js/ui')).map((f) => 'js/ui/' + f))
  .concat(fs.readdirSync(path.join(ROOT, 'js/core')).map((f) => 'js/core/' + f))
  .filter((f) => /\.(js|html)$/.test(f));

test('两种语言的 key 完全相同', () => {
  const kz = Object.keys(zh);
  const ke = Object.keys(en);
  assert.deepEqual(
    kz.filter((k) => !(k in en)),
    [],
    '只在 zh.js 里有'
  );
  assert.deepEqual(
    ke.filter((k) => !(k in zh)),
    [],
    '只在 en.js 里有'
  );
  assert.ok(kz.length > 800, '语言包应有完整的界面文案，现在只有 ' + kz.length + ' 条');
});

test('没有空值，值都是字符串', () => {
  for (const [name, pack] of [
    ['zh', zh],
    ['en', en]
  ]) {
    for (const [k, v] of Object.entries(pack)) {
      assert.equal(typeof v, 'string', name + ' ' + k);
      assert.ok(v.trim().length > 0, name + ' ' + k + ' 是空的');
    }
  }
});

test('占位符两边一致', () => {
  for (const k of Object.keys(zh)) assert.deepEqual(I18n.placeholders(en[k]), I18n.placeholders(zh[k]), k);
});

test('英文包里没有中文字符和中文标点', () => {
  const leaks = Object.entries(en)
    .filter(([, v]) => /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/.test(v))
    .map(([k]) => k);
  assert.deepEqual(leaks, []);
});

test('代码里写死的 key 都在语言包里', () => {
  const missing = new Set();
  for (const rel of sources) {
    const src = read(rel);
    for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_.]+)'\s*[,)]/g))
      if (!(m[1] in zh)) missing.add(rel + ': ' + m[1]);
    for (const m of src.matchAll(/data-i18n(?:-aria|-title)?="([^"$]+)"/g))
      if (!(m[1] in zh)) missing.add(rel + ': ' + m[1]);
  }
  assert.deepEqual([...missing], []);
});

test('按枚举拼出来的 key 齐全', () => {
  const need = [];
  const add = (prefix, list, suffixes) =>
    list.forEach((x) => (suffixes || ['']).forEach((s) => need.push(prefix + x + s)));
  add('format.', E.FORMATS);
  add('dept.', E.DEPTS);
  add('equip.', E.EQUIP);
  add('channel.', E.CHANNELS, ['', '.desc']);
  add('ins.', E.INSURANCE_TIERS);
  add('maint.', E.MAINT_MODES);
  add('diff.', Object.keys(B.difficulty), ['', '.desc']);
  add('funds.', Object.keys(B.funds));
  add('cond.', Object.keys(B.trafficCond));
  add('floor.', B.mall.floors);
  add('unitType.', [...new Set(B.mall.units.map((u) => u.type))]);
  add('decor.', [...new Set(B.mall.decor.map((d) => d.kind))]);
  add('reno.', ['refurb', 'kitchen']);
  add('income.', E.INCOME_CATS);
  add('expense.', E.EXPENSE_CATS);
  add('score.', Object.keys(B.score.weights));
  add('end.reason.', ['completed', 'bankrupt', 'accident']);
  add('end.comment.', B.game.grades.map((g) => g[0]).concat('F'));
  add('logType.', ['all', 'system', 'leasing', 'ops', 'finance', 'safety', 'event']);
  add('top.theme.', Store.THEMES);
  const mk = E.marketingEffect(E.newGame({ seed: 'k' }), 1);
  const tm = E.trafficModel(E.newGame({ seed: 'k' }), { m: 1, cal: 1, mk });
  add('factor.', Object.keys(tm.factors));
  for (const f of Object.keys(E.NAME_NOUNS))
    for (let i = 0; i < E.NAME_NOUNS[f]; i++) need.push('name.noun.' + f + '.' + i);
  for (let i = 0; i < E.NAME_PERSONS; i++) need.push('name.person.' + i);
  for (const id of Object.keys(B.events)) {
    need.push('event.' + id + '.title', 'event.' + id + '.desc', 'event.' + id + '.trigger');
    for (const o of B.events[id].options) need.push('event.' + id + '.opt.' + o.id);
  }
  add('event.kind.', ['good', 'bad']);
  for (const g of PARAM_DOCS) {
    need.push('paramGroup.' + g.group);
    for (const it of g.items) need.push('param.' + it.path, 'unit.' + it.unit);
  }
  assert.deepEqual(
    need.filter((k) => !(k in zh)),
    []
  );
});

test('引擎的日志 key、错误码、存档错误码都有文案', () => {
  const engine = read('js/core/engine.js');
  const need = new Set();
  for (const m of engine.matchAll(/'(log\.[A-Za-z.]+)'/g)) if (!m[1].endsWith('.')) need.add(m[1]);
  for (const r of ['completed', 'bankrupt', 'accident']) need.add('log.gameOver.' + r);
  for (const m of engine.matchAll(/err\('([A-Za-z]+)'/g)) need.add('err.' + m[1]);
  for (const m of engine.matchAll(/reason: '([A-Za-z]+)'/g)) need.add('err.' + m[1]);
  need.add('ui.branch.then').add('ui.branch.else');
  const save = read('js/core/save.js') + read('js/core/store.js');
  for (const m of save.matchAll(/new SaveError\('([A-Za-z]+)'/g)) need.add('save.err.' + m[1]);
  for (const m of save.matchAll(/error: '([A-Za-z]+)'/g)) need.add('save.err.' + m[1]);
  need.add('save.err.corrupt');
  assert.ok(need.size > 60);
  assert.deepEqual(
    [...need].filter((k) => !(k in zh)),
    []
  );
  assert.equal(SaveLib.VERSION, 1);
});

test('帮助页、引导、快捷键用到的 key 齐全', () => {
  const dialogs = read('js/ui/dialogs.js');
  const need = [];
  for (const m of dialogs.matchAll(/\{ key: '([a-z]+)', tab:/g))
    need.push('tour.' + m[1] + '.title', 'tour.' + m[1] + '.body');
  for (const m of dialogs.matchAll(/\['[^']+', '([A-Za-z]+)'\]/g)) need.push('shortcuts.' + m[1]);
  const rulesBlock = dialogs.slice(dialogs.indexOf("if (tab === 'rules')"), dialogs.indexOf("if (tab === 'formulas')"));
  for (const m of rulesBlock.matchAll(/^ {8}([a-z]+): \{/gm))
    need.push('help.rules.' + m[1] + '.title', 'help.rules.' + m[1] + '.body');
  const fBlock = dialogs.slice(dialogs.indexOf("if (tab === 'formulas')"), dialogs.indexOf("if (tab === 'params')"));
  for (const m of fBlock.matchAll(/^ {8}([a-z]+): \{/gm)) need.push('help.f.' + m[1]);
  for (const k of ['rules', 'formulas', 'params', 'events', 'score']) need.push('help.tab.' + k);
  assert.ok(need.length > 40, '解析不到内容：' + need.length);
  assert.deepEqual(
    need.filter((k) => !(k in zh)),
    []
  );
});

test('i18n：缺词回退到中文再回退到 key，占位符替换', () => {
  const i = I18n.create({ zh: { a: '甲 {n}', b: '乙' }, en: { a: 'A {n}' } }, 'en');
  assert.equal(i.t('a', { n: 2 }), 'A 2');
  assert.equal(i.t('b'), '乙');
  assert.equal(i.t('c'), 'c');
  assert.equal(i.setLang('fr'), 'en');
  assert.equal(i.setLang('zh'), 'zh');
  assert.equal(i.t('a', {}), '甲 {n}');
});
