'use strict';
// 内核质量线第四轮审查的回归测试 / regression tests from review round 4。纯 Node，runtime/core.js 放进带假 window 的 vm 上下文里加载。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');
const { parse, compile } = require('../lib/wxml');
const { transform } = require('../lib/wxss');
const { build, resolvePath } = require('../lib/bundle');

function loadCore() {
  const win = {};
  const errors = [];
  const ctx = vm.createContext({
    window: win,
    console: { warn() {}, error: (m) => errors.push(String(m)), log() {} },
    queueMicrotask: () => {},
    setTimeout: () => {}
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../runtime/core.js'), 'utf8'), ctx);
  const W = win.__wx;
  W.globals = { Component: W.globalsBase.Component, Page: W.globalsBase.Page };
  W.device = { width: 375, safe: {} };
  return { W, ctx, errors };
}
// 用真实运行时的 __h 渲染一段 wxml，返回虚拟节点树拼起来的文本
function renderText(src, data) {
  const { W, ctx, errors } = loadCore();
  W.wxmls['p/i.wxml'] = vm.runInContext('(' + compile(src, 'p/i.wxml', null) + ')', ctx);
  const t = W.getTemplate('p/i.wxml');
  const text = (list) =>
    list.map((v) => (Array.isArray(v) ? text(v) : !v ? '' : v.k === 't' ? v.text : text(v.children))).join('');
  return { text: text([t.render(W.makeScope(data, t.wxsModules))]), errors };
}
// 不带 DOM 的组件控制器（root 为 null 时 render() 什么都不做）
function makeComponent(def) {
  const { W } = loadCore();
  W.modules['c/x.js'] = { fn: (require, module, exports, App, Page, Component) => Component(def) };
  const ctl = new W.Ctl(W.getDef('c/x', 'component'), { root: null });
  return { ctl, inst: ctl.instance };
}
function tmpApp(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wxp-'));
  for (const [f, s] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), s);
  }
  return dir;
}

test('parse：<!DOCTYPE> 和 <!- 笔误 --> 不能死循环 / parse must not loop forever on <!DOCTYPE> or <!- typo -->', () => {
  for (const src of ['<!DOCTYPE html><view>a</view>', '<view>a</view><!- TODO -->']) {
    const r = spawnSync(
      process.execPath,
      ['-e', `require(${JSON.stringify(path.join(__dirname, '../lib/wxml'))}).parse(${JSON.stringify(src)})`],
      { timeout: 3000 }
    );
    assert.equal(r.status, 0, 'parse 卡死或崩溃 / parse hung or crashed: ' + src);
  }
});

test('parse：大文件的行号计算保持线性时间 / line numbers stay linear-time on large files', () => {
  const src = Array.from(
    { length: 16000 },
    (_, i) => `<view class="r${i}">\n  <text>{{item.name}}</text>\n</view>`
  ).join('\n');
  const t = Date.now();
  const ast = parse(src);
  assert.ok(Date.now() - t < 3000, `parse 用时 / took ${Date.now() - t}ms`);
  assert.equal(ast.children[15999].line, 15999 * 3 + 1);
});

test('表达式：成员访问自动可选链化（a 为 undefined 时 a.b 是 undefined） / member access is auto optional-chained', () => {
  assert.equal(renderText('<view wx:if="{{ !user.vip }}">open VIP</view>', {}).text, 'open VIP');
  assert.equal(renderText('<view>{{ user.name || "guest" }}</view>', {}).text, 'guest');
  assert.equal(renderText('<view>{{ list.length > 0 ? "has" : "empty" }}</view>', {}).text, 'empty');
});

test('表达式：WXS 函数里抛出的错误要报出来，不能悄悄吞掉 / errors thrown in WXS functions are reported, not swallowed', () => {
  const r = renderText(
    '<wxs module="u">module.exports = { yuan: function (v) { return fmtMoney(v); } };</wxs><view>{{ u.yuan(1) }}</view>',
    {}
  );
  assert.ok(
    r.errors.some((e) => /fmtMoney/.test(e)),
    '没有报错 / no error reported'
  );
});

test('打包：一个写错的 WXML 表达式不会让整个 bundle 失效 / one malformed WXML expression does not break the whole bundle', () => {
  const dir = tmpApp({
    'app.json': '{"pages":["pages/a/index","pages/b/index"]}',
    'app.js': 'App({})',
    'pages/a/index.js': 'Page({})',
    'pages/a/index.wxml': '<view>a</view>',
    'pages/b/index.js': 'Page({})',
    'pages/b/index.wxml': '<view>{{ count + }}</view>'
  });
  const out = build(dir);
  assert.doesNotThrow(() => new vm.Script(out.code));
  assert.ok(out.code.includes('"pages/a/index.wxml"'));
});

test('打包：test 目录里的页面也要打进来 / pages inside a directory named test are bundled', () => {
  const dir = tmpApp({
    'app.json': '{"pages":["pages/test/index"]}',
    'pages/test/index.js': 'Page({})',
    'pages/test/index.wxml': '<view/>'
  });
  assert.ok(build(dir).files.includes('pages/test/index.wxml'));
});

test('wxss：文件末尾没写分号的 @import 也要展开 / @import at end of file without a semicolon is still inlined', () => {
  const res = transform('@import "/styles/common.wxss"', 'pages/a/index.wxss', resolvePath, (p) =>
    p === 'styles/common.wxss' ? '.card{padding:8rpx}' : null
  );
  assert.match(res.css, /\.card \{padding:8rpx\}/);
});

test('wxss：被两个兄弟文件各自 import 的文件两处都展开（只切断循环） / a file imported by two siblings is inlined at both places', () => {
  const files = {
    'a.wxss': '@import "base.wxss"; .btn{color:red}',
    'b.wxss': '@import "base.wxss";',
    'base.wxss': '.btn{color:blue}'
  };
  const res = transform('@import "a.wxss"; @import "b.wxss";', 'p.wxss', resolvePath, (p) => files[p] ?? null);
  assert.equal((res.css.match(/color:blue/g) || []).length, 2);
});

test('convertCss：rpx / vh 只换属性值，不动选择器、url() 和字符串 / rpx and vh are converted only in values', () => {
  const { W } = loadCore();
  assert.equal(W.convertCss('.mt-20rpx{margin-top:20rpx}'), '.mt-20rpx{margin-top:10px}');
  assert.equal(W.convertCss('.h-100vh{height:100vh}'), '.h-100vh{height:calc(100 * var(--wxp-vh, 1vh))}');
  assert.equal(W.convertCss('.bg{background:url(/img/bg-750rpx.png)}'), '.bg{background:url(/img/bg-750rpx.png)}');
  assert.equal(W.convertCss('.a{margin:-20rpx .5rpx}'), '.a{margin:-10px 0.25px}');
  const t = Date.now();
  W.convertCss('.x{background:url(data:x,' + '1'.repeat(4000) + ')}');
  assert.ok(Date.now() - t < 500, '正则多项式回溯 / polynomial regex backtracking');
});

test('属性：初始值不同于默认值、以及组件自己 setData 属性时 observer 都要触发 / property observer fires for initial values and this.setData', () => {
  const calls = [];
  const { ctl, inst } = makeComponent({
    properties: { value: { type: Number, value: 0, observer: (v) => calls.push(v) } }
  });
  ctl.setProps({ value: 5 }, true); // 与 createComponent() 处理 <x value="{{5}}"/> 的调用一致
  inst.setData({ value: 9 });
  assert.deepEqual(calls, [5, 9]);
});

test('属性：对象按值传递，子组件按路径 setData 不改父级 data / object properties are passed by value', () => {
  const parentTodo = { title: 'milk', done: false };
  const { ctl, inst } = makeComponent({ properties: { todo: Object } });
  ctl.setProps({ todo: parentTodo }, true);
  inst.setData({ 'todo.done': true });
  assert.equal(parentTodo.done, false);
});

test('数据监听器：不带 ** 的字段监听不因更深的子字段写入触发 / observers without ** do not fire for deeper writes', () => {
  const calls = [];
  const { inst } = makeComponent({
    data: { list: [{ checked: false }] },
    observers: { list: () => calls.push('list'), 'list.**': () => calls.push('list.**') }
  });
  inst.setData({ 'list[0].checked': true });
  assert.deepEqual(calls, ['list.**']);
});
