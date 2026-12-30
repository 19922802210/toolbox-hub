'use strict';
// run-tests.js 的子项目发现逻辑
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { discover } = require('../run-tests');

test('只发现带 scripts.test 的子项目，包含 tools/ 下一层，跳过 node_modules 与隐藏目录', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runtests-'));
  const pkg = (dir, scripts) => {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'package.json'), JSON.stringify({ name: dir, scripts }));
  };
  pkg('app-a', { test: 'node --test' });
  pkg('app-b', { start: 'node x.js' });
  pkg('tools/preview', { test: 'node --test' });
  pkg('node_modules/dep', { test: 'x' });
  pkg('.hidden', { test: 'x' });
  fs.mkdirSync(path.join(root, 'docs'));
  assert.deepStrictEqual(discover(root), ['app-a', 'tools/preview']);
  fs.rmSync(root, { recursive: true, force: true });
});
