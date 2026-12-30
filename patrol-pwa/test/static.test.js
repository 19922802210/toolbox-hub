'use strict';
/**
 * 静态检查：不留假按钮、CSP、不加载外部资源、经典脚本、清单与图标、第三方库许可证。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function walk(dir, filter) {
  const out = [];
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const name of fs.readdirSync(abs)) {
    const rel = path.join(dir, name);
    if (fs.statSync(path.join(ROOT, rel)).isDirectory()) out.push(...walk(rel, filter));
    else if (!filter || filter(name)) out.push(rel.split(path.sep).join('/'));
  }
  return out;
}

const jsFiles = walk('js', (n) => n.endsWith('.js'));
const uiSources = [['index.html', read('index.html')]].concat(jsFiles.map((f) => [f, read(f)]));

/** 取出每个 <button ...> 开始标签（跳过模板插值 ${...} 里的 >） */
function buttonTags(src) {
  const tags = [];
  let i = 0;
  while ((i = src.indexOf('<button', i)) !== -1) {
    let depth = 0;
    let j = i + 7;
    for (; j < src.length; j++) {
      if (src[j] === '$' && src[j + 1] === '{') {
        depth++;
        j++;
      } else if (src[j] === '}' && depth > 0) depth--;
      else if (src[j] === '>' && depth === 0 && src[j - 1] !== '=') break;
    }
    tags.push(src.slice(i, j + 1));
    i = j;
  }
  return tags;
}

function registeredHandlers() {
  const names = new Set();
  for (const f of jsFiles) {
    const s = read(f);
    for (const block of s.matchAll(/App\.on\(\{([\s\S]*?)\n\s{2,4}\}\);/g)) {
      for (const m of block[1].matchAll(/'([a-z]+:[A-Za-z]+)'\s*:/g)) names.add(m[1]);
    }
  }
  return names;
}

function usedHandlers() {
  const used = { action: new Set(), change: new Set(), input: new Set(), submit: new Set() };
  for (const [, s] of uiSources) {
    for (const kind of Object.keys(used)) {
      for (const m of s.matchAll(new RegExp('data-' + kind + '="([a-z]+:[A-Za-z]+)"', 'g'))) used[kind].add(m[1]);
    }
    // 通过参数传入的动作名（例如缩略图的删除按钮）
    for (const m of s.matchAll(/removeAction:\s*'([a-z]+:[A-Za-z]+)'/g)) used.action.add(m[1]);
  }
  return used;
}

test('不留假按钮：每个按钮都绑定了处理函数、提交表单或关闭弹窗', () => {
  const bad = [];
  let count = 0;
  for (const [file, src] of uiSources) {
    for (const tag of buttonTags(src)) {
      count++;
      const ok = /data-action="/.test(tag) || /type="submit"/.test(tag) || /data-dialog="close"/.test(tag);
      if (!ok) bad.push(file + ': ' + tag.slice(0, 120));
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(count > 60, '按钮数量 ' + count);
});

test('处理函数：用到的都已注册，注册的都有用到（没有死代码）', () => {
  const reg = registeredHandlers();
  const used = usedHandlers();
  const all = new Set([...used.action, ...used.change, ...used.input, ...used.submit]);
  const missing = Array.from(all).filter((n) => !reg.has(n));
  const unused = Array.from(reg).filter((n) => !all.has(n));
  assert.deepEqual(missing, [], '用到但没注册');
  assert.deepEqual(unused, [], '注册了但没用到');
  assert.ok(reg.size > 70, '处理函数数量 ' + reg.size);
});

test('弹窗取消按钮由 openDialog 统一处理；data-submit 表单由全局委托处理', () => {
  const ui = read('js/ui/ui.js');
  assert.match(ui, /closest\('\[data-dialog="close"\]'\)/);
  const app = read('js/app.js');
  assert.match(app, /form\[data-submit\]/);
  assert.match(app, /dispatch\('change'/);
  assert.match(app, /dispatch\('input'/);
});

test('链接不用 href="#" 冒充按钮', () => {
  for (const [file, src] of uiSources) assert.doesNotMatch(src, /href="#"/, file);
});

test('CSP：限制 default-src self，没有 unsafe-inline / unsafe-eval', () => {
  const html = read('index.html');
  const m = /<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
  assert.ok(m, '有 CSP meta');
  const csp = m[1];
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'/);
  assert.match(csp, /img-src 'self' data: blob:/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.doesNotMatch(csp, /frame-ancestors/, 'meta 里的 frame-ancestors 会被忽略并在控制台报错');
});

test('不加载外部资源；经典脚本；没有内联脚本和内联样式', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /<script[^>]+src="(?:https?:)?\/\//);
  assert.doesNotMatch(html, /<link[^>]+href="(?:https?:)?\/\//);
  assert.doesNotMatch(html, /type="module"/);
  assert.doesNotMatch(html, /<script>(?!\s*<\/script>)/, '没有内联脚本');
  for (const [file, src] of uiSources) {
    assert.doesNotMatch(src, /\sstyle="/, file + ' 不写 style 属性（CSP 不允许内联样式）');
    assert.doesNotMatch(src, /\son(click|load|error|change|input|submit)="/, file + ' 不写内联事件');
  }
  for (const f of jsFiles.concat(['sw.js'])) {
    const s = read(f);
    assert.doesNotMatch(s, /\beval\s*\(/, f);
    assert.doesNotMatch(s, /new Function\s*\(/, f);
    assert.doesNotMatch(s, /https?:\/\/(?!www\.w3\.org)/, f + ' 不引用外部网址');
  }
  const css = read('css/app.css');
  assert.doesNotMatch(css, /@import|url\(\s*['"]?https?:/);
});

test('index.html 引用的脚本都存在，且依赖顺序正确', () => {
  const html = read('index.html');
  const scripts = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
  for (const s of scripts) assert.ok(fs.existsSync(path.join(ROOT, s)), s);
  const pos = (s) => scripts.indexOf(s);
  assert.ok(pos('js/core/util.js') < pos('js/core/schedule.js'));
  assert.ok(pos('js/core/store.js') < pos('js/core/backup.js'));
  assert.ok(pos('js/core/backup.js') < pos('js/core/service.js'));
  assert.ok(pos('js/core/service.js') < pos('js/core/demo.js'));
  assert.ok(pos('js/core/chart-math.js') < pos('js/charts.js'));
  assert.ok(pos('js/ui/ui.js') < pos('js/ui/view-today.js'));
  assert.equal(scripts[scripts.length - 1], 'js/app.js');
  assert.equal(pos('js/boot.js'), 0, 'boot.js 在 head 里最先执行');
  // 所有 js 文件都被页面引用（SheetJS 与二维码库按需加载）
  for (const f of jsFiles) assert.ok(scripts.includes(f), '页面没有引用 ' + f);
});

function pngSize(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  assert.equal(buf.toString('ascii', 1, 4), 'PNG', rel + ' 是 PNG');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), bytes: buf.length };
}

test('清单：名称、启动地址、显示模式、192 / 512 / maskable 图标尺寸正确', () => {
  const mf = JSON.parse(read('manifest.webmanifest'));
  assert.ok(mf.name && mf.short_name);
  assert.equal(mf.display, 'standalone');
  assert.equal(mf.scope, './');
  assert.match(mf.start_url, /^\.\/index\.html/);
  assert.ok(mf.theme_color && mf.background_color);
  const purposes = mf.icons.map((i) => i.purpose);
  assert.ok(purposes.includes('maskable'));
  for (const ic of mf.icons) {
    const [w, h] = ic.sizes.split('x').map(Number);
    const s = pngSize(ic.src);
    assert.deepEqual([s.w, s.h], [w, h], ic.src);
  }
  assert.deepEqual(Object.values(pngSize('icons/apple-touch-icon.png')).slice(0, 2), [180, 180]);
  assert.deepEqual(Object.values(pngSize('icons/favicon-32.png')).slice(0, 2), [32, 32]);
  const html = read('index.html');
  assert.match(html, /<meta name="theme-color"/);
  assert.match(read('js/boot.js'), /link\.rel = 'manifest'/, '清单在 http(s) 下由 boot.js 挂载');
});

test('第三方库：文件与许可证都在 lib/，版本符合要求', () => {
  const xlsx = read('lib/xlsx.full.min.js');
  assert.match(xlsx, /version="0\.20\.3"/, 'SheetJS 0.20.3');
  assert.match(read('lib/SheetJS.LICENSE.txt'), /Apache License/);
  const qr = read('lib/qrcode.js');
  assert.match(qr, /QR Code Generator for JavaScript/);
  assert.match(read('lib/qrcode-generator.LICENSE.txt'), /MIT License/);
});

test('package.json 字段齐全，npm test 零依赖', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'patrol-pwa');
  assert.equal(pkg.version, '0.1.0');
  assert.equal(pkg.private, true);
  assert.equal(pkg.license, 'MIT');
  assert.ok(pkg.description);
  assert.equal(pkg.scripts.test, 'node --test "test/*.test.js"');
  assert.ok(pkg.scripts['test:e2e'] && pkg.scripts.serve);
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

test('截图不超过 300KB（docs/screenshots）', () => {
  for (const f of walk('docs/screenshots', (n) => n.endsWith('.png'))) {
    const s = pngSize(f);
    assert.ok(s.bytes < 300 * 1024, f + ' ' + s.bytes);
    assert.ok([1280, 390].includes(s.w), f + ' 宽度 ' + s.w);
  }
});
