'use strict';
// run-tests.js 的参数解析：写错参数或子项目名时必须报错，不能「什么都没跑就通过」
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');

const { parseArgs } = require('../run-tests');

const found = ['app-a', 'tools/preview'];

test('不带参数时运行全部子项目', () => {
  assert.deepStrictEqual(parseArgs([], found), { list: false, projects: found });
});

test('--only 支持逗号分隔、--only= 写法，并容忍结尾的斜杠', () => {
  assert.deepStrictEqual(parseArgs(['--only', 'app-a'], found).projects, ['app-a']);
  assert.deepStrictEqual(parseArgs(['--only=tools/preview/,app-a'], found).projects, found);
});

test('--only 指定了不存在的子项目时报错，并列出现有子项目', () => {
  assert.throws(() => parseArgs(['--only', 'app-b'], found), /app-b.*现有：app-a, tools\/preview/);
  assert.throws(() => parseArgs(['--only', 'app-a,typo'], found), /typo/);
  assert.throws(() => parseArgs(['--only', 'x'], []), /现有：无/);
});

test('--only 缺少值、不认识的参数都报错', () => {
  assert.throws(() => parseArgs(['--only'], found), /--only 后面要跟/);
  assert.throws(() => parseArgs(['--only', ','], found), /--only 后面要跟/);
  assert.throws(() => parseArgs(['--onyl', 'app-a'], found), /不认识的参数/);
});

test('命令行：参数错误时退出码为 2', () => {
  const script = path.join(__dirname, '..', 'run-tests.js');
  const r = spawnSync(process.execPath, [script, '--only', 'no-such-project'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /no-such-project/);
});

test('汇总：子项目失败或 package.json 写坏时退出码为 1，全部通过时为 0', () => {
  const fs = require('fs');
  const os = require('os');
  const { main } = require('../run-tests');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runtests-main-'));
  const pkg = (dir, body) => {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'package.json'), body);
  };
  try {
    pkg('pass', JSON.stringify({ scripts: { test: 'node -e "process.exit(0)"' } }));
    pkg('fail', JSON.stringify({ scripts: { test: 'node -e "process.exit(3)"' } }));
    pkg('broken', '{ "scripts": ');
    const lines = [];
    const io = { root, out: (s) => lines.push(s), err: (s) => lines.push(s) };

    assert.strictEqual(main(['--list'], io), 0);
    assert.deepStrictEqual(lines.splice(0), ['broken', 'fail', 'pass']);

    assert.strictEqual(main([], io), 1);
    const summary = lines.join('\n');
    assert.match(summary, /失败 {2}broken/);
    assert.match(summary, /失败 {2}fail/);
    assert.match(summary, /通过 {2}pass/);
    assert.match(summary, /2 个子项目测试失败/);

    lines.length = 0;
    assert.strictEqual(main(['--only', 'pass'], io), 0);
    assert.match(lines.join('\n'), /全部 1 个子项目测试通过/);

    lines.length = 0;
    assert.strictEqual(main(['--only', 'nope'], io), 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('没有任何子项目时提示并返回 0', () => {
  const fs = require('fs');
  const os = require('os');
  const { main } = require('../run-tests');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runtests-empty-'));
  try {
    const lines = [];
    assert.strictEqual(main([], { root, out: (s) => lines.push(s), err: (s) => lines.push(s) }), 0);
    assert.deepStrictEqual(lines, ['没有发现带测试的子项目。']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
