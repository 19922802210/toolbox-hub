'use strict';
// 巡检结果分类与报告生成（纯函数，不需要浏览器）
const test = require('node:test');
const assert = require('node:assert/strict');
const { classify, toMarkdown } = require('../audit');

const fx = (type, info) => ({ type, info: info || {} });

test('有 setData、跳转或弹窗时算有效果', () => {
  assert.equal(classify([fx('handler'), fx('setData', { keys: ['a'] })], []).status, 'ok');
  assert.equal(classify([fx('handler'), fx('navigate')], []).status, 'ok');
  assert.equal(classify([fx('handler'), fx('modal')], []).note, 'modal');
});

test('处理函数执行了但什么都没发生：无效果', () => {
  assert.equal(classify([fx('handler')], []).status, 'noop');
  assert.equal(classify([], []).status, 'unhandled');
});

test('缺方法与报错优先报出', () => {
  assert.equal(classify([fx('missingHandler', { handler: 'onGo' })], []).status, 'missing');
  assert.equal(classify([fx('handler'), fx('setData')], ['pages/a/index onGo: TypeError: x']).status, 'error');
});

test('报告：按页面列表格，汇总计数正确', () => {
  const { md, count, total } = toMarkdown([
    {
      route: 'pages/a/index',
      placeholder: '敬请期待',
      results: [
        { tag: 'view', cls: 'btn', text: '保存', handlers: 'tap:onSave', status: 'ok', note: 'setData' },
        { tag: 'view', cls: '', text: '更多 | 选项', handlers: 'tap:onMore', status: 'noop', note: '没有效果' }
      ]
    },
    { route: 'pages/b/index', placeholder: '', results: [] }
  ]);
  assert.equal(total, 2);
  assert.equal(count.ok, 1);
  assert.equal(count.noop, 1);
  assert.match(md, /## pages\/a\/index/);
  assert.match(md, /占位词「敬请期待」/);
  assert.match(md, /更多 \\\| 选项/);
  assert.match(md, /没有可点击的元素/);
});
