'use strict';
// 模块规范检查（scripts/check-modules.js）的单测：每条规则都有「该报」和「不该报」两类样例。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const checker = require('../check-modules');

const README_ZH = [
  '# 示例',
  '## 快速开始',
  '## 常见问题',
  '## 路线图',
  '## 已知问题',
  '## 自测结果',
  '## 许可证',
  ''
].join('\n');
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:">`;
const PAGE = `<!doctype html>\n<html><head>${CSP}<link rel="stylesheet" href="css/app.css"></head>\n<body><script src="js/app.js"></script></body></html>\n`;

/** 一个完全符合约定的模块 */
function goodModule(name = 'demo-tool') {
  return {
    'README.md': README_ZH,
    'README.en.md': '# Demo\n',
    'package.json': JSON.stringify({
      name,
      version: '0.1.0',
      private: true,
      license: 'MIT',
      scripts: { test: 'node --test "test/*.test.js"' }
    }),
    'index.html': PAGE,
    'css/app.css': 'body { background: url("../assets/bg.png"); }\n',
    'js/app.js': '// app\n',
    'test/core.test.js': '// test\n'
  };
}

function withRepo(modules, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-modules-'));
  try {
    for (const [mod, files] of Object.entries(modules)) {
      for (const [rel, content] of Object.entries(files)) {
        const abs = path.join(root, mod, rel);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, content);
      }
    }
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** 检查单个模块，返回 [rule, message] 列表 */
function problemsOf(files, name = 'demo-tool') {
  return withRepo({ [name]: files }, (root) =>
    checker.checkModule(root, name).problems.map((p) => [p.rule, p.message])
  );
}

const rulesOf = (problems) => problems.map(([rule]) => rule).sort();

function run(argv, root) {
  const out = [];
  const err = [];
  const code = checker.main(argv, { root, out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

test('符合约定的模块没有任何问题', () => {
  assert.deepStrictEqual(problemsOf(goodModule()), []);
});

test('只把根目录下的普通文件夹当模块，跳过 docs、scripts、tools、node_modules 与隐藏目录', () => {
  withRepo(
    { 'a-mod': { 'x.txt': '' }, docs: { 'x.md': '' }, scripts: { 'x.js': '' }, tools: { 'p/x': '' } },
    (root) => {
      fs.mkdirSync(path.join(root, 'node_modules', 'dep'), { recursive: true });
      fs.mkdirSync(path.join(root, '.github'));
      fs.writeFileSync(path.join(root, 'README.md'), '');
      assert.deepStrictEqual(checker.discoverModules(root), ['a-mod']);
    }
  );
});

test('缺少中英文 README、package.json 时报错', () => {
  const files = goodModule();
  delete files['README.md'];
  delete files['README.en.md'];
  delete files['package.json'];
  assert.deepStrictEqual(rulesOf(problemsOf(files)), ['package-json', 'readme-en', 'readme-zh']);
});

test('package.json 写坏、字段不全时报错，并列出缺哪些字段', () => {
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'package.json': '{ "name": ' })), ['package-json']);
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'package.json': '[]' })), ['package-json']);
  const problems = problemsOf({
    ...goodModule(),
    'package.json': JSON.stringify({
      name: 'Demo Tool',
      version: '1.0',
      license: 'ISC',
      scripts: { test: 'node --test' }
    })
  });
  assert.deepStrictEqual(rulesOf(problems), ['package-fields']);
  assert.match(problems[0][1], /name.*version.*private: true.*license: "MIT"/);
});

test('name 不要求与文件夹名相同（约定里没有这条），带前缀或 scope 都可以', () => {
  const pkg = (name) => JSON.stringify({ ...JSON.parse(goodModule()['package.json']), name });
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'package.json': pkg('toolbox-hub-demo-tool') }), []);
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'package.json': pkg('@toolbox-hub/demo-tool') }), []);
});

test('scripts.test 必须直接用 node 运行，不能依赖 npm install 后才有的命令', () => {
  const pkg = (scripts) =>
    JSON.stringify({ name: 'demo-tool', version: '0.1.0', private: true, license: 'MIT', scripts });
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'package.json': pkg({}) })), ['test-script']);
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'package.json': pkg({ test: 'jest' }) })), [
    'test-script'
  ]);
  assert.deepStrictEqual(
    problemsOf({ ...goodModule(), 'package.json': pkg({ test: 'node test/run.js' }), 'test/run.js': '' }),
    []
  );
});

test('声明运行时 dependencies 报错，devDependencies 可以有', () => {
  const base = JSON.parse(goodModule()['package.json']);
  const withDeps = JSON.stringify({ ...base, dependencies: { lodash: '^4.0.0' } });
  const withDev = JSON.stringify({ ...base, devDependencies: { playwright: '^1.0.0' } });
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'package.json': withDeps })), ['runtime-deps']);
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'package.json': withDev }), []);
});

test('test/ 下没有 *.test.js 时报错；子目录里的单测也算', () => {
  const files = goodModule();
  delete files['test/core.test.js'];
  // scripts.test 的 glob 也对不上任何文件，两条一起报
  assert.deepStrictEqual(rulesOf(problemsOf({ ...files, 'test/helper.js': '' })), ['test-script', 'tests-exist']);
  const nested = {
    ...files,
    'package.json': JSON.stringify({
      ...JSON.parse(files['package.json']),
      scripts: { test: 'node --test "test/**/*.test.js"' }
    })
  };
  assert.deepStrictEqual(problemsOf({ ...nested, 'test/unit/a.test.js': '' }), []);
});

test('HTML 从网络加载脚本、样式、字体、图片时报错，并给出行号', () => {
  const html = [
    '<!doctype html>',
    `<html><head>${CSP}`,
    '<script src="https://cdn.example.com/vue.js"></script>',
    '<link rel="stylesheet" href="//fonts.example.com/css?family=x">',
    "<link rel='preload' href='https://cdn.example.com/font.woff2' as='font'>",
    '<style>@import "https://cdn.example.com/a.css"; .x { background: url(https://img.example.com/a.png) }</style>',
    '</head><body>',
    '<img src="https://img.example.com/logo.png" alt="">',
    '<img srcset="a.png 1x, https://img.example.com/b.png 2x" alt="">',
    '<div style="background-image: url(\'https://img.example.com/c.png\')"></div>',
    '<iframe src="https://example.com/embed"></iframe>',
    '</body></html>'
  ].join('\n');
  const problems = problemsOf({ ...goodModule(), 'index.html': html });
  assert.ok(
    problems.every(([rule]) => rule === 'remote-resource'),
    JSON.stringify(problems)
  );
  const lines = problems.map(([, msg]) => Number(/index\.html:(\d+)/.exec(msg)[1]));
  assert.deepStrictEqual(lines, [3, 4, 5, 8, 9, 10, 11, 6, 6]);
});

test('外部超链接、被动的 <link>、HTML 注释里的内容、本地资源都不算', () => {
  const html = [
    '<!doctype html>',
    `<html><head>${CSP}`,
    '<link rel="canonical" href="https://example.com/page">',
    '<link rel="license" href="https://opensource.org/licenses/MIT">',
    '<link rel="icon" href="assets/icon.png">',
    '<!-- <script src="https://cdn.example.com/old.js"></script> -->',
    '</head><body><a href="https://example.com">官网</a>',
    '<img src="data:image/png;base64,AAAA" alt=""><script src="./js/app.js"></script>',
    '</body></html>'
  ].join('\n');
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'index.html': html }), []);
});

test('<link rel="icon"> 指向网络地址也算远程资源（浏览器会去下载）', () => {
  const html = `<!doctype html><head>${CSP}<link rel="icon" href="https://example.com/favicon.ico"></head>`;
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'index.html': html })), ['remote-resource']);
});

test('<script type="module"> 报错（双击打开会被拦截），普通脚本和 JSON 数据块不算', () => {
  const html = (type) =>
    `<!doctype html><head>${CSP}</head><body><script type="${type}" src="js/a.js"></script></body>`;
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'index.html': html('module') })), ['module-script']);
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'index.html': html(' Module ') })), ['module-script']);
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'index.html': html('text/javascript') }), []);
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'index.html': html('application/json') }), []);
});

test('页面缺少 CSP 或 CSP 没有 default-src 时报错；放开 unsafe-eval 只警告', () => {
  const noCsp = '<!doctype html><html><head></head><body></body></html>';
  const noDefault = `<!doctype html><head><meta http-equiv="content-security-policy" content="img-src 'self'"></head>`;
  const unsafeEval = `<!doctype html><head><meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-eval'"></head>`;
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'index.html': noCsp })), ['csp']);
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'pages/print.html': noCsp })), ['csp']);
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'index.html': noDefault })), ['csp']);
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'index.html': unsafeEval })), ['csp-unsafe-eval']);
});

test('docs/、test/、lib/ 里的 HTML 不是用户页面，不要求 CSP，但仍不能加载远程资源', () => {
  const noCsp = '<!doctype html><html><body>x</body></html>';
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'docs/preview.html': noCsp, 'test/fixture.html': noCsp }), []);
  const remote = '<!doctype html><script src="https://cdn.example.com/x.js"></script>';
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'test/fixture.html': remote })), ['remote-resource']);
});

test('网页的 .css 从网络加载时报错；注释里的不算；小程序 .wxss 不查', () => {
  const css = [
    '/* @import url(https://fonts.example.com/a.css); */',
    'a { color: red }',
    "@import url('https://fonts.example.com/b.css');"
  ].join('\n');
  const problems = problemsOf({ ...goodModule(), 'css/app.css': css });
  assert.deepStrictEqual(rulesOf(problems), ['remote-resource']);
  assert.match(problems[0][1], /css\/app\.css:3 /);
  assert.deepStrictEqual(
    problemsOf({ ...goodModule(), 'pages/a.wxss': '.x { background: url(https://example.com/bg.png) }' }),
    []
  );
});

test('lib/ 有第三方文件但没有许可证时警告；有 LICENSE 或 xxx.LICENSE.txt 就不警告', () => {
  assert.deepStrictEqual(rulesOf(problemsOf({ ...goodModule(), 'lib/chart.min.js': '' })), ['lib-license']);
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'lib/chart.min.js': '', 'lib/chart.LICENSE.txt': '' }), []);
  assert.deepStrictEqual(problemsOf({ ...goodModule(), 'lib/chart/chart.js': '', 'lib/chart/LICENSE': '' }), []);
});

test('截图超过 300KB 时警告', () => {
  const big = Buffer.alloc(301 * 1024);
  const small = Buffer.alloc(10 * 1024);
  const problems = problemsOf({ ...goodModule(), 'docs/screenshots/home.png': big, 'docs/screenshots/s.png': small });
  assert.deepStrictEqual(rulesOf(problems), ['screenshot-size']);
  assert.match(problems[0][1], /home\.png 有 301KB/);
});

test('README.md 缺少约定章节时警告，代码块里的伪标题不算', () => {
  const readme = '# 示例\n## 快速开始\n```\n## 自测结果\n```\n## 许可证\n';
  const problems = problemsOf({ ...goodModule(), 'README.md': readme });
  assert.deepStrictEqual(rulesOf(problems), ['readme-sections']);
  assert.match(problems[0][1], /常见问题、路线图、已知问题、自测结果/);
});

test('属性解析：支持单双引号、无引号、无值属性，属性名不分大小写', () => {
  assert.deepStrictEqual(checker.parseAttrs('<script SRC=a.js defer type=\'module\' data-x="1 2">'), {
    src: 'a.js',
    defer: '',
    type: 'module',
    'data-x': '1 2'
  });
});

test('命令行：错误时退出码 1，--strict 时警告也算；--json 输出结构化结果', () => {
  const warnOnly = { ...goodModule('warn-only'), 'lib/x.js': '' };
  withRepo({ 'demo-tool': goodModule(), 'warn-only': warnOnly }, (root) => {
    const normal = run([], root);
    assert.strictEqual(normal.code, 0);
    assert.match(normal.out, /2 个模块，错误 0 处，警告 1 处。 \/ 2 modules, 0 errors, 1 warning\./);
    assert.match(normal.out, /警告 \/ warning \[lib-license\] lib\/ 里有第三方文件.* \/ lib\/ has third-party files/);
    assert.strictEqual(run(['--strict'], root).code, 1);
    const json = JSON.parse(run(['--json', 'demo-tool'], root).out);
    assert.deepStrictEqual(json, { results: [{ module: 'demo-tool', problems: [] }], errors: 0, warnings: 0 });
  });
  const broken = goodModule('broken');
  delete broken['README.en.md'];
  withRepo({ broken }, (root) => {
    const res = run([], root);
    assert.strictEqual(res.code, 1);
    assert.match(
      res.out,
      /^broken\n {2}错误 \/ error \[readme-en\] 缺少英文说明 README\.en\.md \/ the English README/m
    );
  });
});

test('命令行：参数写错、模块不存在时退出码 2；没有模块时提示并返回 0', () => {
  withRepo({ 'demo-tool': goodModule() }, (root) => {
    assert.strictEqual(run(['--stirct'], root).code, 2);
    const res = run(['demo-tol'], root);
    assert.strictEqual(res.code, 2);
    assert.match(
      res.err,
      /^模块规范检查 \/ module check: 不是模块文件夹 \/ not a module folder: demo-tol（现有 \/ available: demo-tool）$/
    );
    assert.strictEqual(run(['demo-tool/'], root).code, 0, '允许结尾带斜杠');
    assert.strictEqual(run(['--help'], root).code, 0);
  });
  withRepo({}, (root) => {
    const res = run([], root);
    assert.strictEqual(res.code, 0);
    assert.match(res.out, /还没有模块/);
    assert.match(res.out, /no modules yet/);
  });
});
