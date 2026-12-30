'use strict';
// run-tests.js 的参数解析：写错参数或子项目名时必须报错，不能「什么都没跑就通过」
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');

const { parseArgs } = require('../run-tests');

const found = ['app-a', 'tools/preview'];

test('不带参数时运行全部子项目，默认超时 300 秒', () => {
  assert.deepStrictEqual(parseArgs([], found), { list: false, projects: found, timeoutSeconds: 300 });
});

test('--only 可以写多次，--timeout 只接受正整数', () => {
  assert.deepStrictEqual(parseArgs(['--only', 'app-a', '--only', 'tools/preview'], found).projects, found);
  assert.strictEqual(parseArgs(['--timeout', '30'], found).timeoutSeconds, 30);
  assert.strictEqual(parseArgs(['--timeout=5'], found).timeoutSeconds, 5);
  for (const bad of [['--timeout'], ['--timeout', '0'], ['--timeout', '1.5'], ['--timeout', 'abc']]) {
    assert.throws(
      () => parseArgs(bad, found),
      /--timeout 后面要跟正整数.* \/ --timeout needs a positive/,
      bad.join(' ')
    );
  }
});

test('--only 支持逗号分隔、--only= 写法，并容忍结尾的斜杠', () => {
  assert.deepStrictEqual(parseArgs(['--only', 'app-a'], found).projects, ['app-a']);
  assert.deepStrictEqual(parseArgs(['--only=tools/preview/,app-a'], found).projects, found);
});

test('--only 指定了不存在的子项目时报错，并列出现有子项目', () => {
  assert.throws(
    () => parseArgs(['--only', 'app-b'], found),
    /不存在或没有 scripts\.test \/ subprojects in --only not found .*: app-b（现有 \/ available: app-a, tools\/preview）/
  );
  assert.throws(() => parseArgs(['--only', 'app-a,typo'], found), /typo/);
  assert.throws(() => parseArgs(['--only', 'x'], []), /（现有 \/ available: 无 \/ none）/);
});

test('--only 缺少值、不认识的参数都报错', () => {
  assert.throws(() => parseArgs(['--only'], found), /--only 后面要跟/);
  assert.throws(() => parseArgs(['--only', ','], found), /--only 后面要跟/);
  assert.throws(() => parseArgs(['--onyl', 'app-a'], found), /不认识的参数 \/ unknown argument: --onyl$/);
});

test('命令行：参数错误时退出码为 2', () => {
  const script = path.join(__dirname, '..', 'run-tests.js');
  const r = spawnSync(process.execPath, [script, '--only', 'no-such-project'], { encoding: 'utf8' });
  assert.strictEqual(r.status, 2);
  assert.match(r.stderr, /no-such-project/);
});

test('汇总：子项目失败或 package.json 写坏时退出码为 1，全部通过时为 0', async () => {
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

    assert.strictEqual(await main(['--list'], io), 0);
    assert.deepStrictEqual(lines.splice(0), ['broken', 'fail', 'pass']);

    assert.strictEqual(await main([], io), 1);
    const summary = lines.join('\n');
    assert.match(summary, /失败 \/ failed {2}broken/);
    assert.match(summary, /失败 \/ failed {2}fail/);
    assert.match(summary, /通过 \/ passed {2}pass/);
    assert.match(summary, /2 个子项目测试失败。 \/ 2 subprojects failed\./);

    lines.length = 0;
    assert.strictEqual(await main(['--only', 'pass'], io), 0);
    assert.match(lines.join('\n'), /全部 1 个子项目测试通过。 \/ all 1 subproject passed\./);

    lines.length = 0;
    assert.strictEqual(await main(['--only', 'nope'], io), 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('没有任何子项目时提示并返回 0', async () => {
  const fs = require('fs');
  const os = require('os');
  const { main } = require('../run-tests');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runtests-empty-'));
  try {
    const lines = [];
    assert.strictEqual(await main([], { root, out: (s) => lines.push(s), err: (s) => lines.push(s) }), 0);
    assert.strictEqual(lines.length, 1);
    assert.match(lines[0], /没有发现带测试的子项目/);
    assert.match(lines[0], /no subprojects with tests/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('子项目卡住时按超时终止并算失败，后面的子项目照常运行', async () => {
  const fs = require('fs');
  const os = require('os');
  const { main } = require('../run-tests');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runtests-timeout-'));
  const pkg = (dir, test) => {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'package.json'), JSON.stringify({ scripts: { test } }));
  };
  try {
    pkg('a-stuck', 'node -e "setInterval(() => {}, 1000)"');
    pkg('b-after', 'node -e "process.exit(0)"');
    const lines = [];
    const started = Date.now();
    const code = await main(['--timeout', '2'], { root, out: (s) => lines.push(s), err: (s) => lines.push(s) });
    assert.strictEqual(code, 1);
    assert.ok(Date.now() - started < 30000, '超时后要继续往下跑');
    const text = lines.join('\n');
    assert.match(text, /a-stuck 的测试超过 2 秒没有结束/);
    assert.match(text, /the tests of a-stuck did not finish within 2 seconds/);
    assert.match(text, /失败 \/ failed {2}a-stuck/);
    assert.match(text, /通过 \/ passed {2}b-after/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('子项目留下的后台进程（孙进程）不会让汇总卡住：超时时整组结束，正常结束时也清理', async () => {
  const fs = require('fs');
  const os = require('os');
  const { main } = require('../run-tests');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'runtests-orphan-'));
  // 启动一个继承输出的孙进程后自己也挂住：只结束直接子进程的话，孙进程占着输出管道，外层会一直等
  const spawnGrandchild =
    "require('child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'inherit' })";
  const pkg = (dir, test) => {
    fs.mkdirSync(path.join(root, dir), { recursive: true });
    fs.writeFileSync(path.join(root, dir, 'package.json'), JSON.stringify({ scripts: { test } }));
  };
  try {
    pkg('a-hang', `node -e "${spawnGrandchild}; setInterval(() => {}, 1000)"`);
    pkg('b-leak', `node -e "${spawnGrandchild}.unref(); process.exit(0)"`);
    const lines = [];
    const started = Date.now();
    const code = await main(['--timeout', '2'], { root, out: (s) => lines.push(s), err: (s) => lines.push(s) });
    assert.strictEqual(code, 1);
    assert.ok(Date.now() - started < 30000, `用了 ${Date.now() - started}ms`);
    const text = lines.join('\n');
    assert.match(text, /失败 \/ failed {2}a-hang/);
    assert.match(text, /通过 \/ passed {2}b-leak/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
