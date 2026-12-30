'use strict';
// 仓库脚本的命令行输出中英双语（约定 §0）：帮助有中英两段，规则说明、模块规范检查的每条问题都带英文。
// 新增的规则或提示漏了英文时，这里会失败。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const scanner = require('../sanitize-scan');
const checker = require('../check-modules');

const HAN = /\p{Script=Han}/u;

function collect(fn) {
  const lines = [];
  const code = fn((s) => lines.push(s));
  return { code, text: lines.join('\n') };
}

test('帮助：中文一段、英文一段 / help: a Chinese block, then an English block', () => {
  const scan = collect((out) => scanner.main(['--help'], { cwd: os.tmpdir(), env: {}, out, err: out }));
  const check = collect((out) => checker.main(['--help'], { root: os.tmpdir(), out, err: out }));
  for (const { code, text } of [scan, check]) {
    assert.strictEqual(code, 0);
    assert.match(text, /^用法：[\s\S]*退出码：[\s\S]*\n\nUsage: [\s\S]*Exit codes: /);
    assert.ok(!HAN.test(text.slice(text.indexOf('Usage: '))), '英文一段里不夹中文');
  }
});

test('规则说明都有英文 / every rule label has an English part', () => {
  const { code, text } = collect((out) => scanner.main(['--list-rules'], { cwd: os.tmpdir(), env: {}, out, err: out }));
  assert.strictEqual(code, 0);
  const lines = text.split('\n');
  assert.strictEqual(lines.length, scanner.RULES.length + 1, '每条规则一行，外加 deny-list');
  for (const line of lines) {
    const label = line.slice(24);
    assert.ok(!label.includes('undefined'), line);
    // 最后一个「 / 」后面是英文；AWS Access Key 这类本来就是英文的说明只写一遍
    assert.ok(HAN.test(label) ? !HAN.test(label.split(' / ').pop()) : /^[\x20-\x7e]+$/.test(label), line);
  }
});

test('模块规范检查：每条问题都有中文和英文 / module check: every problem has Chinese and English', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-bilingual-'));
  const write = (rel, content) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  };
  const csp = (c) => `<meta http-equiv="Content-Security-Policy" content="${c}">`;
  try {
    write('bad-a/README.md', '# a\n## 快速开始\n');
    write('bad-a/package.json', '[]');
    write(
      'bad-a/index.html',
      `<!doctype html><head>${csp("default-src 'self' https:; script-src https://cdn.example.com 'unsafe-eval'")}` +
        '<script type="module" src="a.js"></script><link rel="stylesheet" href="https://cdn.example.com/a.css">' +
        '<base href="https://cdn.example.com/"><style>@import "https://cdn.example.com/b.css";</style></head>' +
        '<body background="https://cdn.example.com/bg.png"><img srcset="https://cdn.example.com/a.png 2x">' +
        '<video poster="https://cdn.example.com/p.png"></video><object data="https://cdn.example.com/x.swf"></object>' +
        '<div style="background:url(https://cdn.example.com/c.png)"></div><img src="https://cdn.example.com/d.png"></body>'
    );
    write('bad-a/print.html', '<!doctype html><head></head>');
    write('bad-a/plain.html', `<!doctype html><head>${csp('img-src data:')}</head>`);
    write('bad-a/css/app.css', '@import url("https://cdn.example.com/c.css");');
    write('bad-a/lib/x.min.js', '');
    write('bad-a/docs/screenshots/big.png', Buffer.alloc(301 * 1024));
    fs.symlinkSync('missing.html', path.join(root, 'bad-a', 'broken.html'));
    const pkg = (scripts, extra = {}) =>
      JSON.stringify({ name: 'Bad', version: '1', license: 'ISC', scripts, dependencies: { x: '1' }, ...extra });
    write('bad-b/README.en.md', '# b\n');
    write('bad-b/package.json', pkg({ test: 'jest' }));
    write('bad-c/package.json', pkg({ test: 'node --test "tests/*.test.js"' }));
    write('bad-d/package.json', pkg({}));
    write('bad-e/README.md', '# e\n');

    const problems = checker
      .discoverModules(root)
      .flatMap((m) => checker.checkModule(root, m).problems)
      .map((p) => `[${p.rule}] ${p.message}`);
    const rules = new Set(problems.map((p) => /^\[([^\]]+)\]/.exec(p)[1]));
    assert.deepStrictEqual([...rules].sort(), Object.keys(checker.RULE_LEVEL).sort(), '每条规则都要出现');
    for (const p of problems) assert.ok(HAN.test(p) && / \/ [a-z"]/i.test(p), p);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
