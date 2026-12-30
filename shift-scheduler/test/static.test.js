'use strict';
/* 静态检查：本地文件引用、断网可用（无外链）、CSP、无 eval、所有按钮都有处理函数、打印样式、包信息 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html');

function listJs(dir) {
  const out = [];
  for (const f of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = dir + '/' + f.name;
    if (f.isDirectory()) out.push(...listJs(rel));
    else if (f.name.endsWith('.js')) out.push(rel);
  }
  return out;
}
const ownJs = listJs('js');

test('index.html 引用的本地文件都存在，且全部用经典脚本', () => {
  const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length >= 20);
  for (const r of refs) assert.ok(fs.existsSync(path.join(root, r)), '缺少文件 ' + r);
  assert.doesNotMatch(html, /type="module"/);
  // 每个 js 文件都被页面或 Worker 加载
  const worker = read('js/worker.js');
  for (const f of ownJs) {
    if (f === 'js/worker.js') continue;
    const inHtml = html.includes('src="' + f + '"');
    const inWorker = worker.includes("'" + f.replace(/^js\//, '') + "'");
    assert.ok(inHtml || inWorker, f + ' 没有被加载');
  }
});

test('Worker 加载的纯逻辑文件都存在', () => {
  const worker = read('js/worker.js');
  const files = [...worker.matchAll(/'(core\/[a-z-]+\.js)'/g)].map((m) => m[1]);
  assert.ok(files.length >= 6);
  for (const f of files) assert.ok(fs.existsSync(path.join(root, 'js', f)), f);
});

test('断网可用：页面、脚本、样式里没有外链资源', () => {
  assert.doesNotMatch(html, /(?:src|href)="(?:https?:)?\/\//);
  for (const f of ownJs.concat(['css/style.css', 'css/print.css'])) {
    const s = read(f);
    // SVG 命名空间和本机地址（说明文字里提到 npm run serve 的 127.0.0.1）不是外部资源
    assert.doesNotMatch(s, /https?:\/\/(?!www\.w3\.org\/2000\/svg|127\.0\.0\.1|localhost)/, f + ' 含外链');
    assert.doesNotMatch(s, /@import|url\(\s*['"]?https?/, f);
  }
});

test('CSP：限制为本地资源、禁止联网和插件', () => {
  const m = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
  assert.ok(m, '缺少 CSP');
  const csp = m[1];
  for (const part of [
    "default-src 'self'",
    "script-src 'self'",
    "connect-src 'none'",
    "object-src 'none'",
    "worker-src 'self'"
  ])
    assert.ok(csp.includes(part), part);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
});

test('不用 eval / new Function / innerHTML / document.write', () => {
  for (const f of ownJs.concat(['cli.js'])) {
    const s = read(f);
    assert.doesNotMatch(s, /\beval\s*\(/, f);
    assert.doesNotMatch(s, /new Function\s*\(/, f);
    assert.doesNotMatch(s, /\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write/, f);
  }
});

test('没有假按钮：index.html 里的按钮都在 app.js 绑定了处理函数', () => {
  const app = read('js/ui/app.js');
  const ids = [...html.matchAll(/<button[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.length >= 3);
  for (const id of ids)
    assert.match(
      app,
      new RegExp("getElementById\\('" + id + "'\\)\\s*\\.addEventListener\\('click'"),
      id + ' 没有绑定点击'
    );
  assert.equal((html.match(/<button/g) || []).length, ids.length, 'index.html 里每个按钮都要有 id 以便绑定');
});

test('没有假按钮：界面代码里每个按钮都带处理函数', () => {
  for (const f of ownJs.filter((x) => x.startsWith('js/ui/'))) {
    const s = read(f);
    // 1) button({...}) 工厂：同一个对象里必须有 onClick（工厂本身在缺少时会抛异常）
    let count = 0;
    for (const m of s.matchAll(/\bbutton\(\{/g)) {
      count++;
      let depth = 0;
      let i = m.index + 'button('.length;
      let body = '';
      for (; i < s.length; i++) {
        const ch = s[i];
        if (ch === '{') depth++;
        if (ch === '}') depth--;
        body += ch;
        if (depth === 0) break;
      }
      assert.match(body, /onClick\s*:/, f + ' 有不带 onClick 的 button()：' + body.slice(0, 80));
    }
    // 2) 直接 h('button', {...})：属性里必须有 onClick
    for (const m of s.matchAll(/h\(\s*'button',\s*\{/g)) {
      let depth = 0;
      let i = m.index + s.slice(m.index).indexOf('{');
      let body = '';
      for (; i < s.length; i++) {
        const ch = s[i];
        if (ch === '{') depth++;
        if (ch === '}') depth--;
        body += ch;
        if (depth === 0) break;
      }
      const delegated = /class: cls\.join\(' '\)/.test(body) || /class: 'cell'|cls\.join/.test(body);
      assert.ok(/onClick\s*:/.test(body) || delegated, f + ' 有不带处理函数的按钮：' + body.slice(0, 80));
    }
    if (f.endsWith('dom.js')) assert.match(s, /button without handler/);
    else if (/views|app/.test(f)) assert.ok(count > 0 || f.endsWith('engine.js'));
  }
  // 3) 日历格子按钮用事件委托：表格上必须挂了 click 监听
  assert.match(read('js/ui/views-results.js'), /table\.addEventListener\('click'/);
});

test('导航里的每个页面都有实现', () => {
  const app = read('js/ui/app.js');
  const ids = [...app.matchAll(/\{ id: '([a-z]+)', icon: '[a-z]+' \}/g)].map((m) => m[1]);
  assert.equal(ids.length, 8);
  const views = read('js/ui/views-setup.js') + read('js/ui/views-results.js');
  for (const id of ids) assert.match(views, new RegExp('App\\.views\\.' + id + ' = \\{'), id);
});

test('打印样式：A4 横向，只打印排班内容', () => {
  const p = read('css/print.css');
  assert.match(p, /@page\s*\{[^}]*size:\s*A4 landscape/);
  assert.match(p, /print-color-adjust:\s*exact/);
  assert.match(html, /href="css\/print\.css" media="print"/);
});

test('样式：深浅主题、跟随系统、减少动效', () => {
  const s = read('css/style.css');
  assert.match(s, /prefers-color-scheme:\s*dark/);
  assert.match(s, /\[data-theme='dark'\]/);
  assert.match(s, /prefers-reduced-motion:\s*reduce/);
  assert.match(s, /:focus-visible/);
});

test('package.json：名称、版本、私有、许可证、脚本', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'shift-scheduler');
  assert.equal(pkg.version, '0.1.0');
  assert.equal(pkg.private, true);
  assert.equal(pkg.license, 'MIT');
  assert.ok(pkg.description);
  assert.equal(pkg.scripts.test, 'node --test "test/*.test.js"');
  assert.ok(pkg.scripts['test:e2e']);
  assert.ok(!pkg.dependencies, '运行时不能有依赖');
});

test('第三方库：只有 SheetJS 0.20.3，带许可证并写进 README', () => {
  const libs = fs.readdirSync(path.join(root, 'lib')).sort();
  assert.deepEqual(libs, ['SheetJS.LICENSE.txt', 'xlsx.full.min.js']);
  const head = read('lib/xlsx.full.min.js').slice(0, 200);
  assert.match(head, /SheetJS/);
  for (const f of ['README.md', 'README.en.md']) {
    const r = read(f);
    assert.match(r, /0\.20\.3/);
    assert.match(r, /Apache-2\.0/);
    assert.match(r, /cdn\.sheetjs\.com\/xlsx-0\.20\.3/);
  }
});
