'use strict';
// 静态检查：引用文件齐全、CSP、断网可用（无外链）、不拼 HTML、不用 style 属性、没有假按钮、脚本加载顺序、打印样式
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const html = read('index.html');
const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
const ownJs = fs
  .readdirSync(path.join(root, 'js'))
  .map((f) => 'js/' + f)
  .concat(fs.readdirSync(path.join(root, 'i18n')).map((f) => 'i18n/' + f));

test('index.html 引用的本地文件都存在，所有自己的脚本都被引用', () => {
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
  for (const r of refs) assert.ok(fs.existsSync(path.join(root, r)), '缺少文件 ' + r);
  for (const f of ownJs) assert.ok(scripts.indexOf(f) >= 0, f + ' 没有在 index.html 引用');
});

test('有 CSP：默认只允许本地资源，不允许内联脚本和 eval', () => {
  const m = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);
  assert.ok(m, '缺少 CSP');
  const csp = m[1];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'(;|$)/);
  assert.match(csp, /style-src 'self'(;|$)/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /connect-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
  assert.doesNotMatch(html, /<script>|<script\s+(?!src=)/); // 没有内联脚本
  assert.doesNotMatch(html, /\sstyle="/); // 没有内联样式
  assert.doesNotMatch(html, /\son[a-z]+="/); // 没有内联事件
});

test('断网可用：页面、样式、脚本里没有外链资源', () => {
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//);
  for (const f of ['css/style.css', 'css/print.css'].concat(ownJs)) {
    // SVG 的 XML 命名空间只是标识符，不会发起请求
    const s = read(f).split('http://www.w3.org/2000/svg').join('');
    assert.doesNotMatch(s, /https?:\/\//, f + ' 含外链');
    assert.doesNotMatch(s, /@import|url\(\s*['"]?(?:https?:)?\/\//, f);
  }
});

test('不拼接 HTML、不用 eval，样式只通过 CSSOM 设置（符合 CSP）', () => {
  for (const f of ownJs) {
    const s = read(f);
    assert.doesNotMatch(s, /\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write/, f + ' 拼接了 HTML');
    assert.doesNotMatch(s, /\beval\(|new Function\(/, f + ' 用了 eval');
    assert.doesNotMatch(
      s,
      /setAttribute\(\s*'style'|\.style\.cssText\s*=|style:\s*'/,
      f + ' 写了 style 属性（会被 CSP 拦截）'
    );
  }
});

/** 取出从 start 处的「{」开始、括号配对的整段对象字面量 */
function objectAt(s, start) {
  let depth = 0;
  for (let i = start; i < s.length; i++) {
    if (s[i] === '{') depth++;
    else if (s[i] === '}' && --depth === 0) return s.slice(start, i + 1);
  }
  return s.slice(start);
}

test('没有假按钮：直接创建的按钮都带 onclick；按钮工厂缺处理函数会报错', () => {
  let n = 0;
  for (const f of ownJs.filter((x) => x.startsWith('js/'))) {
    const s = read(f);
    // ui.js 里的按钮工厂本身：创建后用 guard(b, handler) 绑定，没传处理函数直接抛错（下面单独断言）
    const fStart = f === 'js/ui.js' ? s.indexOf('function button(') : -1;
    const fEnd = fStart >= 0 ? s.indexOf('\n  function ', fStart + 10) : -1;
    for (const m of s.matchAll(/h\(\s*'button',\s*\{/g)) {
      if (m.index > fStart && m.index < fEnd) continue;
      n++;
      const attrs = objectAt(s, m.index + m[0].length - 1);
      assert.match(attrs, /\bonclick:/, f + ' 有没绑定处理函数的按钮：' + attrs.slice(0, 80));
    }
  }
  assert.ok(n >= 4);
  const ui = read('js/ui.js');
  assert.match(ui, /if \(typeof handler !== 'function'\) throw new Error\('button without handler/);
  assert.doesNotMatch(html, /href="#"/); // 没有占位链接
});

test('脚本加载顺序：每个文件用到的全局模块都在它前面加载', () => {
  const defined = {};
  scripts.forEach((src, i) => {
    if (!src.startsWith('js/')) return;
    const s = read(src);
    for (const m of s.matchAll(/root\.(PM[A-Za-z0-9]+)\s*=/g)) defined[m[1]] = i;
  });
  scripts.forEach((src, i) => {
    if (!src.startsWith('js/')) return;
    const s = read(src);
    const g = s.match(/\/\* global ([^*]+?) --/);
    if (!g) return;
    g[1].split(',').forEach((name) => {
      const n = name.trim();
      assert.ok(defined[n] !== undefined, src + ' 用到的 ' + n + ' 没有定义');
      assert.ok(defined[n] < i, src + ' 用到的 ' + n + ' 加载得比它晚');
    });
  });
  assert.equal(scripts[0], 'lib/xlsx.full.min.js');
  assert.equal(scripts[scripts.length - 1], 'js/app.js');
});

test('导航目标都有页面', () => {
  const app = read('js/app.js');
  const routes = [...app.matchAll(/route: '([a-z]*)'/g)].map((m) => m[1]);
  assert.deepEqual(routes, ['', 'schedule', 'attendance', 'boxes', 'inspection', 'settings']);
  const pages = ownJs.map(read).join('\n');
  for (const r of routes)
    assert.ok(r === '' ? /PMPages\[''\]/.test(pages) : new RegExp('PMPages\\.' + r + '\\b').test(pages), r);
});

test('打印样式：A4 横向、单独文件、深色主题也是白底、表头重复、行不断开', () => {
  const p = read('css/print.css');
  assert.match(p, /@page\s*\{[^}]*size:\s*A4 landscape/);
  assert.match(html, /href="css\/print\.css" media="print"/);
  assert.match(p, /:root\[data-theme='dark'\]/);
  assert.match(p, /--c-surface:\s*#ffffff/);
  assert.match(p, /\.tbl thead\s*\{\s*display:\s*table-header-group/);
  assert.match(p, /break-inside:\s*avoid/);
  assert.match(p, /print-color-adjust:\s*exact/);
  // 响应式断点只对屏幕生效，打印时不会因为纸张窄而切成手机布局
  const s = read('css/style.css');
  for (const m of s.matchAll(/@media\s*\(max-width/g))
    assert.fail('style.css 里的 max-width 断点要写成 screen and ...：' + m[0]);
});

test('第三方库：SheetJS 0.20.3 原文与许可证都在 lib/，README 写明来源', () => {
  const lib = fs.readFileSync(path.join(root, 'lib/xlsx.full.min.js'), 'utf8');
  assert.match(lib.slice(0, 200), /SheetJS/);
  assert.ok(fs.existsSync(path.join(root, 'lib/SheetJS.LICENSE.txt')));
  assert.match(read('lib/SheetJS.LICENSE.txt'), /Apache License/);
  for (const f of ['README.md', 'README.en.md']) {
    const r = read(f);
    assert.match(r, /0\.20\.3/);
    assert.match(r, /cdn\.sheetjs\.com\/xlsx-0\.20\.3/);
    assert.match(r, /Apache-2\.0/);
  }
});

test('模块约定：package.json、中英文 README 互相链接、截图存在且不超过 300KB', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'property-office-desk');
  assert.equal(pkg.version, '0.1.0');
  assert.equal(pkg.private, true);
  assert.equal(pkg.license, 'MIT');
  assert.equal(pkg.scripts.test, 'node --test "test/*.test.js"');
  assert.ok(pkg.scripts['test:e2e']);
  assert.equal(pkg.dependencies, undefined);
  assert.match(read('README.md'), /README\.en\.md/);
  assert.match(read('README.en.md'), /README\.md/);
  assert.ok(!fs.existsSync(path.join(root, '进度.md')), '进度.md 应并入 README 和 docs 后删除');
  const shots = path.join(root, 'docs/screenshots');
  const pngs = fs.readdirSync(shots).filter((f) => f.endsWith('.png'));
  assert.ok(pngs.length >= 4);
  for (const f of pngs) assert.ok(fs.statSync(path.join(shots, f)).size < 300 * 1024, f + ' 超过 300KB');
  for (const m of (read('README.md') + read('README.en.md')).matchAll(/\]\((docs\/screenshots\/[^)]+)\)/g))
    assert.ok(fs.existsSync(path.join(root, m[1])), 'README 引用的截图不存在：' + m[1]);
});
