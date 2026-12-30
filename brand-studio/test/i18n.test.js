'use strict';
/**
 * 语言包一致性：zh.js 与 en.js 的 key 一一对应、没有空值、占位符相同；
 * 代码里写死的 key（t('…')、data-i18n="…"）和按枚举拼出来的 key 都要存在。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const I18n = require('../js/core/i18n.js');
const zh = require('../js/i18n/zh.js');
const en = require('../js/i18n/en.js');
const Doc = require('../js/core/doc.js');
const Palette = require('../js/core/palette.js');
const Templates = require('../js/core/templates.js');
const Fonts = require('../js/core/fonts.js');
const Icons = require('../js/core/icons.js');

const ROOT = path.join(__dirname, '..');

function sourceFiles() {
  const out = [path.join(ROOT, 'index.html')];
  for (const dir of ['js/core', 'js/ui']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) if (f.endsWith('.js')) out.push(path.join(ROOT, dir, f));
  }
  return out;
}

test('两种语言的 key 完全相同', () => {
  const kz = Object.keys(zh).sort();
  const ke = Object.keys(en).sort();
  assert.deepEqual(
    kz.filter((k) => !(k in en)),
    [],
    '只在 zh.js 里有的 key'
  );
  assert.deepEqual(
    ke.filter((k) => !(k in zh)),
    [],
    '只在 en.js 里有的 key'
  );
  assert.ok(kz.length > 300, '语言包应有完整的界面文案，现在只有 ' + kz.length + ' 条');
});

test('没有空值，值都是字符串', () => {
  for (const [name, pack] of [
    ['zh', zh],
    ['en', en]
  ]) {
    for (const [k, v] of Object.entries(pack)) {
      assert.equal(typeof v, 'string', name + ' ' + k + ' 不是字符串');
      assert.ok(v.trim().length > 0, name + ' ' + k + ' 是空的');
    }
  }
});

test('占位符两边一致', () => {
  for (const k of Object.keys(zh)) {
    assert.deepEqual(I18n.placeholders(en[k]), I18n.placeholders(zh[k]), k + ' 的占位符不一致');
  }
});

test('英文包里没有漏翻的中文', () => {
  const leaks = Object.entries(en)
    .filter(([, v]) => /[\u4e00-\u9fff]/.test(v))
    .map(([k]) => k);
  assert.deepEqual(leaks, []);
});

test('代码里写死的 key 都在语言包里', () => {
  const missing = new Set();
  for (const file of sourceFiles()) {
    const src = fs.readFileSync(file, 'utf8');
    const rel = path.relative(ROOT, file);
    // t('a.b') / App.t('a.b') / o.t('a.b')；拼接出来的 key（t('op.' + x)）不在这里检查
    for (const m of src.matchAll(/\bt\(\s*'([A-Za-z0-9_.]+)'\s*[,)]/g)) {
      if (!(m[1] in zh)) missing.add(rel + ': ' + m[1]);
    }
    for (const m of src.matchAll(/data-i18n(?:-title|-aria|-tip)?="([^"$]+)"/g)) {
      if (!(m[1] in zh)) missing.add(rel + ': ' + m[1]);
    }
  }
  assert.deepEqual(Array.from(missing), []);
});

test('按枚举拼出来的 key 齐全：尺寸预设、配色方案、版式、字重、图标分类', () => {
  const need = [];
  Doc.PRESETS.forEach((p) => need.push('preset.' + p.id));
  need.push('preset.custom');
  Palette.SCHEMES.forEach((s) => need.push('scheme.' + s, 'scheme.' + s + '.desc'));
  Palette.CORE_ROLES.forEach((r) => need.push('palette.role.' + r));
  Templates.LAYOUT_IDS.forEach((id) => need.push('layout.' + id));
  Fonts.WEIGHTS.forEach((w) => need.push('weight.' + w));
  ['all'].concat(Icons.CATEGORIES).forEach((c) => need.push('iconCat.' + c));
  Doc.ROLES.forEach((r) => need.push('role.' + r));
  ['system', 'light', 'dark'].forEach((m) => need.push('theme.' + m));
  [16, 32, 48, 180, 192, 512].forEach((s) => need.push('export.iconUse' + s));
  assert.deepEqual(
    need.filter((k) => !(k in zh)),
    []
  );
});

test('快捷键面板与引导用到的 key 齐全', () => {
  // tour.js 是界面脚本，这里只读源码取出分组名和条目名
  const src = fs.readFileSync(path.join(ROOT, 'js/ui/tour.js'), 'utf8');
  const block = src.slice(src.indexOf('const SHORTCUTS'), src.indexOf('function init'));
  const groups = Array.from(block.matchAll(/^\s{4}\[\s*'([a-z]+)',/gm)).map((m) => m[1]);
  const items = Array.from(block.matchAll(/\['[^']+',\s*'([A-Za-z0-9]+)'\]/g)).map((m) => m[1]);
  assert.ok(groups.length >= 4 && items.length >= 20, '快捷键表解析不到内容');
  const steps = Array.from(src.matchAll(/key:\s*'([a-z]+)'/g)).map((m) => m[1]);
  assert.ok(steps.length >= 5, '引导步骤解析不到内容');
  const need = groups
    .map((g) => 'shortcuts.g.' + g)
    .concat(items.map((k) => 'shortcuts.k.' + k))
    .concat(steps.flatMap((s) => ['tour.' + s + '.title', 'tour.' + s + '.body']));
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
