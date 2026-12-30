'use strict';
// 批量截图的参数处理（纯函数，不启动浏览器）
const test = require('node:test');
const assert = require('node:assert/strict');
const { matchOnly, shootAll } = require('../shoot');

test('--only 支持逗号分隔多个名称片段，不传时全部截', () => {
  const all = matchOnly(undefined);
  assert.equal(all('mp-overview'), true);
  const some = matchOnly('mp-overview, components');
  assert.equal(some('mp-overview'), true);
  assert.equal(some('mp-components'), true);
  assert.equal(some('mp-chat'), false);
  assert.equal(matchOnly(' , ')('mp-chat'), true, '只有空片段等于没传');
});

test('--only 一个都没匹配上时报错，不启动浏览器也不显示成功', async () => {
  const config = { root: '.', out: '.', shots: [{ name: 'mp-overview', page: 'pages/overview/index' }] };
  await assert.rejects(shootAll(config, 'mp-overveiw'), (e) => e.code === 'NO_MATCH' && /mp-overview/.test(e.message));
});
