'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const zh = require('../js/i18n/zh-CN.js');
const en = require('../js/i18n/en.js');
const errors = require('../js/core/errors.js');
const providers = require('../js/core/providers.js');
const storage = require('../js/core/storage.js');
const demo = require('../js/core/demo.js');

const ROOT = path.join(__dirname, '..');

function listJs(dir) {
  const out = [];
  for (const name of fs.readdirSync(path.join(ROOT, dir))) {
    const rel = dir + '/' + name;
    if (fs.statSync(path.join(ROOT, rel)).isDirectory()) out.push(...listJs(rel));
    else if (name.endsWith('.js') && !rel.startsWith('js/i18n/')) out.push(rel);
  }
  return out;
}

const placeholders = (s) =>
  (s.match(/\{(\w+)\}/g) || [])
    .map((x) => x.slice(1, -1))
    .sort()
    .join(',');

test('中英文语言包的 key 一一对应', () => {
  const a = Object.keys(zh).sort();
  const b = Object.keys(en).sort();
  assert.deepEqual(
    a.filter((k) => !b.includes(k)),
    [],
    '英文包缺少这些 key'
  );
  assert.deepEqual(
    b.filter((k) => !a.includes(k)),
    [],
    '中文包缺少这些 key'
  );
});

test('没有空值；占位符两边一致', () => {
  for (const [name, pack] of [
    ['zh-CN', zh],
    ['en', en]
  ]) {
    for (const [k, v] of Object.entries(pack)) {
      assert.equal(typeof v, 'string', name + ' ' + k);
      assert.ok(v.trim().length > 0, name + ' 的 ' + k + ' 是空值');
    }
  }
  for (const k of Object.keys(zh)) assert.equal(placeholders(zh[k]), placeholders(en[k]), '占位符不一致：' + k);
});

test('英文包里没有中文字符（语言名称和明确的中文提示除外）', () => {
  const allow = new Set(['nav.langSwitch', 'nav.langAria', 'preset.translator.name']);
  for (const [k, v] of Object.entries(en)) {
    if (allow.has(k)) continue;
    assert.ok(!/[\u4e00-\u9fff]/.test(v), 'en ' + k + ' 含中文：' + v);
  }
});

/** 从源码里找出用到的文案 key：t('x')、t(cond ? 'a' : 'b')、data-i18n、nameKey */
function usedKeys() {
  const keys = new Set();
  const prefixes = new Set();
  const files = listJs('js');
  files.forEach((f) => {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const callRe = /\bt\(\s*([^;]*?)\)/g;
    let m;
    while ((m = callRe.exec(src))) {
      // 后面紧跟 + 的字符串是动态 key 的前缀（例如 'err.' + kind、'chat.suggest' + i）
      const strRe = /'([a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9_]*)+)'(\s*\+)?/g;
      let s;
      while ((s = strRe.exec(m[1]))) {
        if (s[1].endsWith('.') || s[2]) prefixes.add(s[1]);
        else keys.add(s[1]);
      }
    }
    const nameKeyRe = /nameKey:\s*'([^']+)'/g;
    while ((m = nameKeyRe.exec(src))) keys.add(m[1]);
  });
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  let m;
  const i18nRe = /data-i18n="([^"]+)"/g;
  while ((m = i18nRe.exec(html))) keys.add(m[1]);
  const attrRe = /data-i18n-attr="([^"]+)"/g;
  while ((m = attrRe.exec(html))) m[1].split(';').forEach((pair) => keys.add(pair.split(':')[1].trim()));
  return { keys, prefixes };
}

test('代码和页面里用到的每个文案 key 都存在', () => {
  const { keys } = usedKeys();
  assert.ok(keys.size > 250, '扫描到的 key 太少，扫描规则可能失效：' + keys.size);
  const missing = Array.from(keys).filter((k) => !(k in zh));
  assert.deepEqual(missing, [], '语言包缺少这些 key');
});

test('动态拼接的 key（错误类型、接口类型、分组等）每个取值都有文案', () => {
  const need = [];
  errors.KINDS.forEach((k) => need.push('err.' + k));
  need.push('err.networkLocal');
  providers.TYPES.forEach((tp) => need.push('prov.type.' + tp, 'form.baseUrlHint.' + tp));
  ['providers', 'presets', 'general', 'data', 'about'].forEach((tab) => need.push('settings.tab.' + tab));
  ['pinned', 'today', 'yesterday', 'week', 'older'].forEach((g) => need.push('sidebar.' + g));
  ['idb', 'local', 'memory'].forEach((m) => need.push('sidebar.storage.' + m, 'data.mode.' + m));
  ['empty', 'scheme', 'invalid'].forEach((e) => need.push('form.err.baseUrl.' + e));
  ['strippedPath', 'ollamaV1', 'httpRemote', 'credentialsInUrl'].forEach((w) => need.push('form.warn.' + w));
  storage.BUILTIN_PRESETS.forEach((p) => need.push('preset.' + p + '.name', 'preset.' + p + '.content'));
  [
    'notObject',
    'notBackup',
    'isConfigFile',
    'badVersion',
    'futureVersion',
    'noData',
    'badSettings',
    'badConversations',
    'badCompares'
  ].forEach((e) => need.push('backupErr.' + e));
  ['notObject', 'isBackup', 'notConfig', 'futureVersion', 'nothingToImport'].forEach((e) =>
    need.push('configErr.' + e)
  );
  ['tooLarge', 'read', 'parse'].forEach((e) => need.push('fileErr.' + e));
  [1, 2, 3, 4].forEach((i) => need.push('chat.suggest' + i));
  demo.DEMO_MODELS.forEach((m) => need.push(m.nameKey));
  providers.TEMPLATES.filter((tp) => tp.nameKey).forEach((tp) => need.push(tp.nameKey));
  const missing = need.filter((k) => !(k in zh) || !(k in en));
  assert.deepEqual(missing, []);
  const { prefixes } = usedKeys();
  const covered = [
    'err.',
    'prov.type.',
    'form.baseUrlHint.',
    'settings.tab.',
    'sidebar.',
    'sidebar.storage.',
    'data.mode.',
    'form.err.baseUrl.',
    'form.warn.',
    'preset.',
    'backupErr.',
    'configErr.',
    'fileErr.',
    'chat.suggest'
  ];
  Array.from(prefixes).forEach((p) => assert.ok(covered.includes(p), '新的动态 key 前缀没有被测试覆盖：' + p));
});

test('浏览器里能加载两个语言包（UMD 写法挂到 AIWB_I18N）', () => {
  const vm = require('vm');
  const sandbox = { self: {} };
  vm.createContext(sandbox);
  for (const f of ['js/i18n/zh-CN.js', 'js/i18n/en.js'])
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), sandbox, { filename: f });
  assert.ok(sandbox.self.AIWB_I18N['zh-CN']['app.title']);
  assert.ok(sandbox.self.AIWB_I18N.en['app.title']);
});
