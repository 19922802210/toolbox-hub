'use strict';
// 截图脚本的步骤表（不启动浏览器）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { steps, GALLERY_SHOTS } = require('../scripts/shots');

test('npm run shots 覆盖 README 引用的展示页截图，深色按选择器滚动，社交预览图最后生成', () => {
  const readme = ['README.md', 'README.en.md']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))
    .join('\n');
  for (const s of GALLERY_SHOTS) {
    assert.ok(readme.includes(`docs/screenshots/${s.name}.png`), s.name + ' 在 README 里');
    if (s.scroll) assert.match(s.scroll, /^#/, s.name + ' 用选择器而不是像素');
  }
  const labels = steps().map(([label]) => label);
  assert.equal(labels[labels.length - 1], '社交预览图');
  assert.ok(labels.includes('示例小程序'));
});
