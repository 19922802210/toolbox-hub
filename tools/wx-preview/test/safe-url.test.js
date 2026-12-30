'use strict';
// rich-text 链接 / 图片地址白名单（审查 U-11）：和浏览器同一套 URL 解析规则
const test = require('node:test');
const assert = require('node:assert/strict');
const safeUrl = require('../runtime/safe-url');

const BASE = 'http://127.0.0.1:5178/?page=pages/index/index';

/* eslint-disable no-script-url -- 测试样例故意写成 javascript: 地址，验证它们被拦住 */

test('拦住正则拦不住的写法：制表符、换行、开头的控制字符、大小写、空白', () => {
  const blocked = [
    'javascript:alert(1)',
    'JAVASCRIPT:alert(1)',
    ' javascript:alert(1)',
    '\tjavascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'java\rscript:alert(1)',
    'jav\r\nascript:alert(1)',
    '\u0001javascript:alert(1)',
    '\u0000javascript:alert(1)',
    '\u001fjavascript:alert(1)',
    '\u0001\u0002 java\tscript:alert(1)',
    'vbscript:msgbox(1)',
    'vb\tscript:msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
    'da\tta:text/html,x',
    'DATA:text/html;base64,PHNjcmlwdD4=',
    'blob:http://127.0.0.1/uuid',
    'file:///etc/passwd',
    'filesystem:http://x/temporary/a'
  ];
  for (const v of blocked) {
    assert.equal(safeUrl(v, 'href', BASE), false, 'href ' + JSON.stringify(v));
    assert.equal(safeUrl(v, 'src', BASE), false, 'src ' + JSON.stringify(v));
  }
});

test('图片 data URL 只放行 png / jpeg / gif / webp，而且只用于 src；svg 一律不放行', () => {
  for (const v of [
    'data:image/png;base64,iVBORw0KGgo=',
    'data:image/jpeg;base64,/9j/',
    'data:image/jpg,x',
    'data:image/gif,x',
    'data:image/webp;base64,UklG'
  ]) {
    assert.equal(safeUrl(v, 'src', BASE), true, v);
    assert.equal(safeUrl(v, 'href', BASE), false, 'href ' + v);
  }
  for (const v of [
    'data:image/svg+xml,<svg onload=alert(1)>',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'da\nta:image/svg+xml,x',
    'data:image/png-not,x'
  ]) {
    assert.equal(safeUrl(v, 'src', BASE), false, v);
  }
});

test('正常地址照常放行：外链、相对地址、锚点、协议相对地址', () => {
  for (const v of [
    'https://example.com/a?b=1',
    'http://example.com',
    '/images/a.png',
    'images/a.png',
    '../a.png',
    '#top',
    '?q=1',
    '//example.com/x.png'
  ]) {
    assert.equal(safeUrl(v, 'href', BASE), true, v);
    assert.equal(safeUrl(v, 'src', BASE), true, v);
  }
});

test('解析失败的地址不放行', () => {
  assert.equal(safeUrl('http://[::1', 'href', BASE), false);
  assert.equal(safeUrl('x', 'href', 'not a base'), false);
});
