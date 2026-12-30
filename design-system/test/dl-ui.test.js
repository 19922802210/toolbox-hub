'use strict';
// dl-ui.js 的纯函数部分（Node 里没有 DOM，界面函数安全地返回 null）
const test = require('node:test');
const assert = require('node:assert/strict');
const UI = require('../web/dl-ui.js');

test('escapeHtml 转义五个特殊字符', () => {
  assert.equal(
    UI.escapeHtml(`<a href="x" title='y'>&</a>`),
    '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;'
  );
  assert.equal(UI.escapeHtml(null), '');
});

test('resolveTheme：显式选择优先，其余跟随系统', () => {
  assert.equal(UI.resolveTheme('dark', false), 'dark');
  assert.equal(UI.resolveTheme('light', true), 'light');
  assert.equal(UI.resolveTheme('system', true), 'dark');
  assert.equal(UI.resolveTheme('奇怪的值', false), 'light');
});

test('formatNumber：千分位与小数位', () => {
  assert.equal(UI.formatNumber(1284600), '1,284,600');
  assert.equal(UI.formatNumber(96.456, 1), '96.5');
  assert.equal(UI.formatNumber(-12000.5, 2), '-12,000.50');
  assert.equal(UI.formatNumber('abc'), '--');
});

test('中英文案 key 一一对应', () => {
  assert.deepEqual(Object.keys(UI._messages.zh).sort(), Object.keys(UI._messages.en).sort());
  UI.setLocale('en');
  assert.equal(UI.t('retry'), 'Retry');
  UI.setLocale('xx');
  assert.equal(UI.t('retry'), '重试');
});

test('没有 DOM 时界面函数不抛错', () => {
  assert.equal(UI.themeSwitcher(null), null);
  assert.equal(typeof UI.offlineBanner(), 'function');
  assert.equal(UI.toast('x'), null);
  assert.equal(UI.state(null, { status: 'empty' }), null);
  assert.equal(UI.icon('home'), null);
  return UI.confirm({ title: 'x' }).then((v) => assert.equal(v, false));
});

test('busy：处理期间重复调用返回同一个 Promise', async () => {
  const fake = { setAttribute() {}, removeAttribute() {}, disabled: false };
  let runs = 0;
  const p1 = UI.busy(fake, () => new Promise((r) => setTimeout(() => r(++runs), 20)));
  const p2 = UI.busy(fake, () => ++runs);
  assert.equal(p1, p2);
  assert.equal(await p1, 1);
  assert.equal(fake.disabled, false);
});
