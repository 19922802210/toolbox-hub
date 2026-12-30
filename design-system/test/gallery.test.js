'use strict';
// 组件展示页：每个 data-i18n 文案都有英文，页面不写内联样式（CSP style-src 'self'）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'gallery');
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(DIR, 'gallery.js'), 'utf8');

test('展示页每个 data-i18n 都有英文翻译', () => {
  const en = js.slice(js.indexOf('en: {'), js.indexOf('\n    }\n  };'));
  assert.ok(en.length > 100, '找到英文文案表');
  const keys = [...html.matchAll(/data-i18n="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 20);
  const missing = keys.filter((k) => !en.includes(`'${k}':`) && !new RegExp(`\\b${k}:`).test(en));
  assert.deepEqual(missing, []);
});

test('展示页的属性文案（aria-label、placeholder）和标题也有英文；写了中文 aria-label 的元素都登记了翻译', () => {
  const en = js.slice(js.indexOf('en: {'), js.indexOf('\n    }\n  };'));
  const keys = [...html.matchAll(/data-i18n-attr="([^"]+)"/g)].flatMap((m) =>
    m[1].split(';').map((pair) => pair.split('=')[1].trim())
  );
  assert.ok(keys.length >= 10);
  const missing = keys.concat(['doc.title']).filter((k) => !en.includes(`'${k}':`));
  assert.deepEqual(missing, []);
  // 带中文的 aria-label / placeholder 必须同时有 data-i18n-attr，否则英文界面会读出中文
  const untranslated = [...html.matchAll(/<[^>]*(?:aria-label|placeholder)="[^"]*[\u4e00-\u9fff][^"]*"[^>]*>/g)]
    .map((m) => m[0])
    .filter((tag) => !/data-i18n-attr=/.test(tag));
  assert.deepEqual(untranslated, []);
});

test('展示页不写内联 style 属性', () => {
  assert.doesNotMatch(html, /\sstyle="/);
});
