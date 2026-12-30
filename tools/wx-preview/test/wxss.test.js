'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { transform, transformSelector, stripComments } = require('../lib/wxss');

test('选择器：内置组件标签加 wx- 前缀，类名 / id / 属性不动', () => {
  assert.equal(transformSelector('view .preview > text'), 'wx-view .preview > wx-text');
  assert.equal(transformSelector('page'), 'wx-page');
  assert.equal(transformSelector('button::after'), 'wx-button::after');
  assert.equal(transformSelector('.view#text[data-x="view"]'), '.view#text[data-x="view"]');
  assert.equal(transformSelector('scroll-view, swiper-item'), 'wx-scroll-view, wx-swiper-item');
});

test('选择器：:not() 等嵌套伪类里的标签也处理，:nth-child 参数不动', () => {
  assert.equal(transformSelector(':not(view) image'), ':not(wx-view) wx-image');
  assert.equal(transformSelector('.a:nth-child(2n+1)'), '.a:nth-child(2n+1)');
});

test('选择器：自定义组件标签名原样保留', () => {
  assert.equal(transformSelector('dl-icon .x'), 'dl-icon .x');
});

test('注释被去掉，字符串里的 /* 保留', () => {
  assert.equal(stripComments('a{b:"/*x*/"}/* c */'), 'a{b:"/*x*/"}');
});

test('@import 展开、@media 递归处理、@keyframes 不动', () => {
  const files = { 'p/base.wxss': 'view.box { padding: 8rpx; }' };
  const res = transform(
    '@import "./base.wxss";\n@media (min-width: 600px) { text { color: red } }\n@keyframes k { from { opacity: 0 } to { opacity: 1 } }',
    'p/index.wxss',
    (from, rel) => 'p/' + rel.replace('./', ''),
    (p) => (p in files ? files[p] : null)
  );
  assert.match(res.css, /wx-view\.box \{ padding: 8rpx; \}/);
  assert.match(res.css, /@media \(min-width: 600px\) \{\nwx-text \{ color: red \}/);
  assert.match(res.css, /@keyframes k \{ from \{ opacity: 0 \} to \{ opacity: 1 \} \}/);
  assert.deepEqual(res.warnings, []);
});

test('@import 找不到文件时给警告，不中断', () => {
  const res = transform(
    '@import "missing";\n.a{}',
    'x.wxss',
    () => 'missing.wxss',
    () => null
  );
  assert.equal(res.warnings.length, 1);
  assert.match(res.css, /\.a \{\}/);
});

test('循环 @import 不会死循环', () => {
  const files = { 'a.wxss': '@import "b.wxss"; .a{}', 'b.wxss': '@import "a.wxss"; .b{}' };
  const res = transform(
    files['a.wxss'],
    'a.wxss',
    (from, rel) => rel,
    (p) => files[p]
  );
  assert.match(res.css, /\.b \{\}/);
  assert.match(res.css, /\.a \{\}/);
});
