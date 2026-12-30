'use strict';
/**
 * 静态检查：
 * - 不留假按钮：页面和渲染代码里的每个 data-action / data-change / data-input / data-submit 都有注册的处理函数，
 *   每个 <button> 都绑定了动作（或是表单的提交按钮）；
 * - 没有内联事件处理器（CSP 也会拦截）、没有 eval / new Function；
 * - CSP 配置正确，页面不加载任何外部资源；
 * - index.html 引用的脚本都存在，js/ 下的脚本都被引用，没有 ES 模块。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function listFiles(dir, ext) {
  const out = [];
  for (const name of fs.readdirSync(path.join(ROOT, dir))) {
    const rel = dir + '/' + name;
    if (fs.statSync(path.join(ROOT, rel)).isDirectory()) out.push(...listFiles(rel, ext));
    else if (name.endsWith(ext)) out.push(rel);
  }
  return out;
}

const uiFiles = listFiles('js/ui', '.js');
const coreFiles = listFiles('js/core', '.js');
const html = read('index.html');
const sources = uiFiles.concat(['js/core/markdown.js']).map((f) => ({ file: f, src: read(f) }));
sources.push({ file: 'index.html', src: html });

function registered(kind) {
  const names = new Set();
  const re =
    kind === 'click'
      ? /\bact\(\s*'([a-z0-9-]+)'/g
      : kind === 'change'
        ? /\bonChange\(\s*'([a-z0-9-]+)'/g
        : /\bonInput\(\s*'([a-z0-9-]+)'/g;
  uiFiles.forEach((f) => {
    const src = read(f);
    let m;
    while ((m = re.exec(src))) names.add(m[1]);
  });
  return names;
}

test('每个 data-action 都注册了处理函数（不留假按钮）', () => {
  const actions = registered('click');
  const used = new Set();
  sources.forEach(({ file, src }) => {
    let m;
    const re = /data-(?:action|submit)="([a-z0-9-]+)"/g;
    while ((m = re.exec(src))) used.add(m[1] + '@' + file);
    // 菜单项、提示条按钮通过 action: '名字' 传入
    const objRe = /\baction:\s*'([a-z0-9-]+)'/g;
    while ((m = objRe.exec(src))) used.add(m[1] + '@' + file);
  });
  assert.ok(used.size > 60, '扫描到的动作太少：' + used.size);
  const missing = Array.from(used).filter((u) => !actions.has(u.split('@')[0]));
  assert.deepEqual(missing, []);
});

test('每个 data-change / data-input 都注册了处理函数', () => {
  for (const kind of ['change', 'input']) {
    const reg = registered(kind);
    const missing = [];
    sources.forEach(({ file, src }) => {
      const re = new RegExp('data-' + kind + '="([a-z0-9-]+)"', 'g');
      let m;
      while ((m = re.exec(src))) if (!reg.has(m[1])) missing.push(m[1] + '@' + file);
    });
    assert.deepEqual(missing, [], kind);
  }
});

test('动态拼接的 data-action 只出现在登记过的位置，并写明了取值来源', () => {
  sources.forEach(({ file, src }) => {
    const lines = src.split('\n');
    lines.forEach((line, i) => {
      if (/data-action="'\s*\+/.test(line)) {
        const ctx = line + (lines[i + 1] || '') + (lines[i - 1] || '');
        assert.match(ctx, /dynamic-action/, file + ':' + (i + 1) + ' 动态 data-action 缺少说明');
      }
    });
  });
});

test('每个 <button> 都有 data-action，或者是带 data-submit 的表单里的提交按钮', () => {
  const bad = [];
  sources.forEach(({ file, src }) => {
    const re = /<button\b([^>]*)>/g;
    let m;
    while ((m = re.exec(src))) {
      const attrs = m[1];
      if (/data-action=/.test(attrs)) continue;
      if (/type="submit"/.test(attrs) && /data-submit=/.test(src)) continue;
      bad.push(file + '：' + m[0].slice(0, 80));
    }
  });
  assert.deepEqual(bad, []);
});

test('没有内联事件处理器、没有 eval / new Function / document.write', () => {
  const all = sources.concat(coreFiles.map((f) => ({ file: f, src: read(f) })));
  all.forEach(({ file, src }) => {
    assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=\s*["']/i.test(src.replace(/\/\/.*$/gm, '')), file + ' 有内联事件处理器');
    assert.ok(!/\beval\s*\(/.test(src), file + ' 用了 eval');
    assert.ok(!/new\s+Function\s*\(/.test(src), file + ' 用了 new Function');
    assert.ok(!/document\.write\s*\(/.test(src), file + ' 用了 document.write');
    assert.ok(!/setAttribute\(\s*'style'/.test(src), file + ' 设置了 style 属性（CSP 不允许）');
  });
  assert.ok(!/\sstyle="/.test(html), 'index.html 不能有内联样式');
  uiFiles.concat(['js/core/markdown.js', 'js/core/exporter.js']).forEach((f) => {
    const src = read(f).replace(/style-src 'unsafe-inline'/g, '');
    assert.ok(!/\sstyle="/.test(src), f + ' 模板里不能有内联 style 属性');
  });
});

test('CSP：默认只允许本地；不允许内联脚本；connect-src 放行 https 和本机地址', () => {
  const m = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
  assert.ok(m, '缺少 CSP');
  const csp = Object.fromEntries(
    m[1]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [k, ...v] = d.split(/\s+/);
        return [k, v];
      })
  );
  assert.deepEqual(csp['default-src'], ["'self'"]);
  assert.deepEqual(csp['script-src'], ["'self'"]);
  assert.deepEqual(csp['style-src'], ["'self'"]);
  assert.deepEqual(csp['object-src'], ["'none'"]);
  assert.deepEqual(csp['base-uri'], ["'none'"]);
  assert.ok(csp['connect-src'].includes('https:'));
  assert.ok(csp['connect-src'].includes('http://localhost:*'));
  assert.ok(csp['connect-src'].includes('http://127.0.0.1:*'));
  assert.ok(!csp['connect-src'].includes('http:'), '不放行任意 http 地址');
  assert.ok(!m[1].includes('unsafe-eval'));
  assert.ok(!/\[::1\]/.test(m[1]), 'CSP 不支持 IPv6 字面量');
  assert.ok(/name="referrer" content="no-referrer"/.test(html));
});

test('页面不加载任何外部资源（CDN、字体、统计脚本）', () => {
  assert.ok(!/(src|href)="(https?:)?\/\//i.test(html), 'index.html 引用了外部地址');
  const css = read('css/app.css');
  assert.ok(!/@import/i.test(css));
  assert.ok(!/url\(\s*['"]?(https?:)?\/\//i.test(css), 'CSS 引用了外部地址');
  assert.ok(!/fonts\.googleapis|cdn\.|unpkg|jsdelivr|googletagmanager|analytics/i.test(html + css));
});

test('index.html 引用的脚本都存在且是经典脚本；js/ 下没有未被引用的脚本', () => {
  const scripts = [];
  const re = /<script\b([^>]*)><\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    assert.ok(!/type="module"/.test(m[1]), '不能用 ES 模块（file:// 下会被拦截）');
    const src = /src="([^"]+)"/.exec(m[1]);
    assert.ok(src, '不能有内联脚本');
    scripts.push(src[1]);
  }
  scripts.forEach((s) => assert.ok(fs.existsSync(path.join(ROOT, s)), '脚本不存在：' + s));
  const all = listFiles('js', '.js');
  const orphans = all.filter((f) => !scripts.includes(f));
  assert.deepEqual(orphans, []);
  assert.ok(fs.existsSync(path.join(ROOT, 'css/app.css')));
  assert.ok(fs.existsSync(path.join(ROOT, 'assets/favicon.svg')));
});

test('核心逻辑文件不碰 DOM（纯逻辑与界面分离）', () => {
  coreFiles.forEach((f) => {
    // 去掉注释再查（注释里会提到存储布局）
    const src = read(f)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/\bdocument\.|\bwindow\.|localStorage|sessionStorage|indexedDB/.test(src), f + ' 直接访问了浏览器对象');
  });
});

test('图标只用内联 SVG，不引用图片文件或外链', () => {
  const icons = read('js/ui/icons.js');
  assert.ok(!/<img|url\((?!#)|https?:\/\/(?!www\.w3\.org)/.test(icons));
});
