'use strict';
// 模块规范检查第三轮审查的回归测试：CSP 的取值、远程资源的各种写法、HTML 分词、
// scripts.test 对不上文件、文件系统边界、长文件性能。每一组对应独立审查时复现过的一个问题。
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
const csp = (content) => `<meta http-equiv="Content-Security-Policy" content="${content}">`;
const CSP = csp("default-src 'self'; img-src 'self' data: blob:");
const page = (head, body = '') => `<!doctype html>\n<html><head>${CSP}${head}</head><body>${body}</body></html>\n`;

function goodModule() {
  return {
    'README.md': README_ZH,
    'README.en.md': '# Demo\n',
    'package.json': JSON.stringify({
      name: 'demo-tool',
      version: '0.1.0',
      private: true,
      license: 'MIT',
      scripts: { test: 'node --test "test/*.test.js"' }
    }),
    'index.html': page(''),
    'test/core.test.js': '// test\n'
  };
}

function withModule(files, fn, name = 'demo-tool') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'check-html-'));
  try {
    for (const [rel, content] of Object.entries(files)) {
      const abs = path.join(root, name, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
    return fn(root, path.join(root, name));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const problemsOf = (files) =>
  withModule({ ...goodModule(), ...files }, (root) =>
    checker.checkModule(root, 'demo-tool').problems.map((p) => [p.rule, p.message])
  );
const rulesOf = (files) =>
  problemsOf(files)
    .map(([rule]) => rule)
    .sort();
const htmlRules = (html) => rulesOf({ 'index.html': html });

// ---------------------------------------------------------------------------
// CSP
// ---------------------------------------------------------------------------

test('default-src 只能是 self / none：放开 *、https:、具体域名都报错', () => {
  for (const c of [
    "default-src * 'unsafe-inline'",
    "default-src 'self' https:",
    "default-src 'self' https://cdn.example.com"
  ]) {
    assert.ok(htmlRules(`<!doctype html><head>${csp(c)}</head>`).includes('csp'), c);
  }
  assert.deepStrictEqual(htmlRules(`<!doctype html><head>${csp("default-src 'none'; img-src data:")}</head>`), []);
});

test('connect-src 可以写外部接口；其他会加载资源的指令放开网络来源时报错', () => {
  const ok = csp("default-src 'self'; connect-src https://api.example.com; img-src 'self' data: blob:");
  assert.deepStrictEqual(htmlRules(`<!doctype html><head>${ok}</head>`), []);
  for (const d of [
    'script-src https://cdn.example.com',
    'style-src *',
    'font-src https:',
    'img-src https://img.example.com'
  ]) {
    const problems = problemsOf({ 'index.html': `<!doctype html><head>${csp(`default-src 'self'; ${d}`)}</head>` });
    assert.deepStrictEqual(
      problems.map(([r]) => r),
      ['csp'],
      d
    );
    assert.match(problems[0][1], new RegExp(d.split(' ')[0]));
  }
});

test('多个 CSP 同时生效：default-src 和 img-src 分开写不算缺；任何一条放开 unsafe-eval 都警告', () => {
  const two = `<!doctype html><head>${csp("default-src 'self'")}${csp('img-src data:')}</head>`;
  assert.deepStrictEqual(htmlRules(two), []);
  const evalFirst = `<!doctype html><head>${csp("default-src 'self' 'unsafe-eval'")}${csp("default-src 'self'")}</head>`;
  assert.deepStrictEqual(htmlRules(evalFirst), ['csp-unsafe-eval']);
  // 其中一条已经收紧，另一条放开也没用：浏览器要每条都允许才放行
  const tightened = `<!doctype html><head>${csp("default-src 'self' https:")}${csp("default-src 'self'")}</head>`;
  assert.deepStrictEqual(htmlRules(tightened), []);
});

test('写在 <body> 里的 CSP 浏览器不认，按没写处理', () => {
  assert.deepStrictEqual(htmlRules(`<!doctype html><head></head><body>${csp("default-src 'self'")}</body>`), ['csp']);
});

test('CSP 解析：同名指令只认第一个', () => {
  assert.deepStrictEqual(checker.parsePolicy("default-src 'self'; default-src *; img-src data:"), {
    'default-src': ["'self'"],
    'img-src': ['data:']
  });
});

// ---------------------------------------------------------------------------
// 远程资源的各种写法
// ---------------------------------------------------------------------------

test('<base href> 指向网络地址时报错（页面里的相对路径都会从网络加载）', () => {
  assert.deepStrictEqual(
    htmlRules(page('<base href="https://cdn.example.com/app/"><script src="js/app.js"></script>')),
    ['remote-resource']
  );
  assert.deepStrictEqual(htmlRules(page('<base href="./">')), []);
});

test('CSS：@import 不带空格、image-set() 里的字符串、属性里转义过的引号都能识别', () => {
  assert.deepStrictEqual(
    rulesOf({ 'lib/theme.min.css': '@import"https://fonts.example.com/a.css";', 'lib/LICENSE': 'MIT' }),
    ['remote-resource']
  );
  assert.deepStrictEqual(
    rulesOf({ 'css/a.css': '.x{background-image:image-set("https://img.example.com/a.png" 1x)}' }),
    ['remote-resource']
  );
  assert.deepStrictEqual(rulesOf({ 'css/a.css': ".x{background:-webkit-image-set('//img.example.com/a.png' 2x)}" }), [
    'remote-resource'
  ]);
  const encoded = '<div style="background-image: url(&quot;https://img.example.com/a.png&quot;)"></div>';
  assert.deepStrictEqual(htmlRules(page('', encoded)), ['remote-resource']);
});

test('SVG 的 <image href> / xlink:href、<link imagesrcset>、<body background>、<noscript> 里的图片', () => {
  const cases = [
    page('', '<svg><image href="https://img.example.com/a.png"/></svg>'),
    page('', '<svg><use xlink:href="https://img.example.com/s.svg#i"/></svg>'),
    page('<link rel="preload" as="image" imagesrcset="https://img.example.com/a.png 1x">'),
    `<!doctype html><head>${CSP}</head><body background="https://img.example.com/bg.png"></body>`,
    page('', '<noscript><img src="https://stats.example.com/p.gif"></noscript>')
  ];
  for (const html of cases) assert.deepStrictEqual(htmlRules(html), ['remote-resource'], html);
});

test('不算远程资源：@namespace、非加载类的 <link rel>、textarea / title 里的示例代码', () => {
  assert.deepStrictEqual(rulesOf({ 'css/a.css': '@namespace svg url(http://www.w3.org/2000/svg);' }), []);
  assert.deepStrictEqual(htmlRules(page('<link rel="privacy-policy" href="https://example.com/privacy">')), []);
  assert.deepStrictEqual(htmlRules(page('<title>用 <script src="https://x"> 加载</title>')), []);
  assert.deepStrictEqual(
    htmlRules(page('', '<textarea><script src="https://cdn.example.com/x.js"></script></textarea>')),
    []
  );
});

// ---------------------------------------------------------------------------
// HTML 分词与浏览器一致
// ---------------------------------------------------------------------------

test('注释按浏览器的规则结束：<!--> 与 --!> 后面的标签照常检查', () => {
  assert.deepStrictEqual(htmlRules(page('<!-->\n<script src="https://cdn.example.com/x.js"></script>\n<!-- end -->')), [
    'remote-resource'
  ]);
  assert.deepStrictEqual(htmlRules(page('<!-- a --!>\n<script src="https://cdn.example.com/x.js"></script>')), [
    'remote-resource'
  ]);
  assert.deepStrictEqual(htmlRules(page('<!-- <script src="https://cdn.example.com/old.js"></script> -->')), []);
});

test('<style> 里的 <!-- --> 不是注释（CSS 照样生效）；</style > 也是合法的结束标签', () => {
  assert.deepStrictEqual(htmlRules(page('<style>\n<!--\n@import "https://fonts.example.com/a.css";\n-->\n</style>')), [
    'remote-resource'
  ]);
  assert.deepStrictEqual(htmlRules(page('<style>@import "https://fonts.example.com/a.css";</style >')), [
    'remote-resource'
  ]);
});

test('行内脚本里的引号、比较符号不会吞掉后面真实的 <script src>', () => {
  const html = page(
    '',
    '<script>if (width<limit) { msg = "doesn\'t fit"; }</script>\n<p>It\'s ok</p>\n<script src="https://cdn.example.com/lib.js"></script>'
  );
  const problems = problemsOf({ 'index.html': html });
  assert.deepStrictEqual(
    problems.map(([r]) => r),
    ['remote-resource']
  );
  assert.match(
    problems[0][1],
    /^index\.html:4 <script> 从网络加载 \/ loads from the network: https:\/\/cdn\.example\.com\/lib\.js$/
  );
});

test('属性解析：不带引号的值里出现引号时按浏览器的读法处理', () => {
  assert.deepStrictEqual(checker.parseAttrs('<img src=https://x.example/a"b.png alt=x>'), {
    src: 'https://x.example/a"b.png',
    alt: 'x'
  });
});

// ---------------------------------------------------------------------------
// scripts.test 对不上文件
// ---------------------------------------------------------------------------

test('scripts.test 的 glob 或文件对不上任何文件时报错（node --test 找不到测试也显示通过）', () => {
  const pkg = (test) => JSON.stringify({ ...JSON.parse(goodModule()['package.json']), scripts: { test } });
  const wrongDir = problemsOf({ 'package.json': pkg('node --test "tests/*.test.js"') });
  assert.deepStrictEqual(
    wrongDir.map(([r]) => r),
    ['test-script']
  );
  assert.match(wrongDir[0][1], /"tests\/\*\.test\.js" 没有对上任何文件/);
  assert.deepStrictEqual(rulesOf({ 'package.json': pkg('node test/missing.js') }), ['test-script']);
  assert.deepStrictEqual(rulesOf({ 'package.json': pkg('node --test --test-reporter spec "test/*.test.js"') }), []);
  assert.deepStrictEqual(rulesOf({ 'package.json': pkg('node --test test/') }), []);
  assert.deepStrictEqual(rulesOf({ 'package.json': pkg('node --test') }), []);
});

test('scripts.test 不是字符串时报错', () => {
  const pkg = JSON.stringify({
    ...JSON.parse(goodModule()['package.json']),
    scripts: { test: { cmd: 'node --test' } }
  });
  assert.deepStrictEqual(rulesOf({ 'package.json': pkg }), ['test-script']);
});

// ---------------------------------------------------------------------------
// 文件系统与编码
// ---------------------------------------------------------------------------

test('package.json、README 带 UTF-8 BOM、页面是 UTF-16 编码时照常检查', () => {
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  assert.deepStrictEqual(
    rulesOf({ 'package.json': Buffer.concat([bom, Buffer.from(goodModule()['package.json'])]) }),
    []
  );
  const utf16 = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from(page('<script src="https://cdn.example.com/x.js"></script>'), 'utf16le')
  ]);
  assert.deepStrictEqual(rulesOf({ 'index.html': utf16 }), ['remote-resource']);
});

test('符号链接：链接过来的页面照常检查；指向文件夹的模块也算模块；坏链接报 check-error', () => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'check-outside-'));
  try {
    fs.writeFileSync(
      path.join(outside, 'page.html'),
      '<!doctype html><script src="https://cdn.example.com/x.js"></script>'
    );
    withModule(goodModule(), (root, dir) => {
      fs.symlinkSync(path.join(outside, 'page.html'), path.join(dir, 'page.html'));
      fs.symlinkSync(path.join(dir, 'nope.html'), path.join(dir, 'broken.html'));
      fs.symlinkSync('.', path.join(dir, 'loop'));
      const rules = checker
        .checkModule(root, 'demo-tool')
        .problems.map((p) => p.rule)
        .sort();
      assert.deepStrictEqual(rules, ['check-error', 'csp', 'remote-resource']);
      fs.symlinkSync(dir, path.join(root, 'linked-mod'));
      assert.deepStrictEqual(checker.discoverModules(root), ['demo-tool', 'linked-mod']);
    });
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('README.md 是个目录时按缺少处理，不会崩溃', () => {
  withModule(goodModule(), (root, dir) => {
    fs.rmSync(path.join(dir, 'README.md'));
    fs.mkdirSync(path.join(dir, 'README.md'));
    assert.deepStrictEqual(
      checker.checkModule(root, 'demo-tool').problems.map((p) => p.rule),
      ['readme-zh']
    );
  });
});

test('性能：1.7MB、16 万个标签的页面也能很快检查完（之前是平方级，要 89 秒）', () => {
  const rows = Array.from({ length: 40000 }, (_, i) => `<tr><td>${i}</td><td>a</td><td>b</td></tr>`).join('\n');
  const html = page('', `<table>${rows}</table>\n<script src="https://cdn.example.com/x.js"></script>`);
  const started = Date.now();
  const problems = problemsOf({ 'index.html': html });
  const elapsed = Date.now() - started;
  assert.deepStrictEqual(
    problems.map(([r]) => r),
    ['remote-resource']
  );
  const expectedLine = html.slice(0, html.indexOf('<script src="https')).split('\n').length;
  assert.match(problems[0][1], new RegExp(`index\\.html:${expectedLine} `));
  assert.ok(elapsed < 5000, `用了 ${elapsed}ms`);
});
