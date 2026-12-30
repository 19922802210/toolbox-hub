'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('vm');
const { build, resolvePath } = require('../lib/bundle');

const FIXTURE = path.join(__dirname, '..', 'fixtures', 'mini');

test('resolvePath：相对路径与根路径', () => {
  assert.equal(resolvePath('pages/a/index.js', '../../util'), 'util');
  assert.equal(resolvePath('pages/a/index.js', '/components/x/index'), 'components/x/index');
  assert.equal(resolvePath('pages/a/index.wxml', './tpl.wxml'), 'pages/a/tpl.wxml');
});

test('打包：每种文件都注册，生成的代码语法正确', () => {
  const out = build(FIXTURE);
  assert.deepEqual(out.warnings, []);
  for (const f of [
    'app.js',
    'app.json',
    'app.wxss',
    'pages/index/index.wxml',
    'components/hello/index.wxss',
    'util.js'
  ]) {
    assert.ok(out.files.includes(f), '缺少 ' + f);
    assert.ok(out.code.includes(JSON.stringify(f)), '没注册 ' + f);
  }
  assert.doesNotThrow(() => new vm.Script(out.code));
});

test('打包：样式里的 @import 被展开，page 换成 wx-page', () => {
  const out = build(FIXTURE);
  const m = /__wx\.wxss\("app\.wxss", ("(?:[^"\\]|\\.)*")\);/.exec(out.code);
  assert.ok(m);
  const css = JSON.parse(m[1]);
  assert.match(css, /wx-view\.box/);
  assert.match(css, /wx-page \{/);
});

test('打包后在假环境里执行：模块、页面与组件都能注册', () => {
  const out = build(FIXTURE);
  const reg = { modules: {}, jsons: {}, wxmls: {}, wxsss: {} };
  const sandbox = {
    __wx: {
      def: (p, fn) => (reg.modules[p] = fn),
      json: (p, d) => (reg.jsons[p] = d),
      wxml: (p, f) => (reg.wxmls[p] = f),
      wxss: (p, c) => (reg.wxsss[p] = c),
      warn() {}
    }
  };
  vm.runInNewContext(out.code, sandbox);
  assert.equal(typeof reg.modules['pages/index/index.js'], 'function');
  assert.deepEqual(Array.from(reg.jsons['app.json'].pages), ['pages/index/index']);
  assert.equal(typeof reg.wxmls['components/hello/index.wxml'], 'function');
  // 执行页面脚本，确认 require 与 Page 的参数位置对得上
  let pageDef = null;
  const req = (p) => (p === '../../util' ? { greet: (n) => '你好，' + n } : {});
  reg.modules['pages/index/index.js'](req, { exports: {} }, {}, null, (d) => (pageDef = d));
  assert.equal(typeof pageDef.onAdd, 'function');
  assert.equal(pageDef.data.list.length, 2);
});
