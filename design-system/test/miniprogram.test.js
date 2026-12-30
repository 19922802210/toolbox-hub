'use strict';
// 小程序组件库与示例小程序的静态检查（只用 Node 内置模块）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const MP = path.join(__dirname, '..', 'miniprogram');
const read = (p) => fs.readFileSync(path.join(MP, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(MP, p));
const app = JSON.parse(read('app.json'));

function walk(dir, out = []) {
  for (const name of fs.readdirSync(path.join(MP, dir))) {
    const rel = dir ? dir + '/' + name : name;
    if (fs.statSync(path.join(MP, rel)).isDirectory()) walk(rel, out);
    else out.push(rel);
  }
  return out;
}
const files = walk('');

function resolveRef(fromFile, ref) {
  if (ref.startsWith('/')) return ref.slice(1);
  return path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), ref));
}

// 一个 wxml 对应的组件表：app.json 全局 + 自己 json 的
function usingOf(wxml) {
  const json = wxml.replace(/\.wxml$/, '.json');
  const map = {};
  for (const [k, v] of Object.entries(app.usingComponents || {})) map[k] = resolveRef('app.json', v);
  if (exists(json)) {
    const local = JSON.parse(read(json)).usingComponents || {};
    for (const [k, v] of Object.entries(local)) map[k] = resolveRef(json, v);
  }
  return map;
}

// 解析 wxml 的标签与属性（够检查事件绑定用）
function tagsOf(text) {
  const out = [];
  const tagRe = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let m;
  while ((m = tagRe.exec(text))) {
    const attrs = [];
    const attrRe = /([\w:.-]+)(?:\s*=\s*("([^"]*)"|'([^']*)'))?/g;
    let a;
    while ((a = attrRe.exec(m[2]))) attrs.push({ name: a[1], value: a[3] !== undefined ? a[3] : a[4] });
    out.push({ tag: m[1], attrs });
  }
  return out;
}

const EVENT_RE = /^(?:capture-bind|capture-catch|mut-bind|bind|catch):?([\w-]+)$/;
const NATIVE_EVENTS = new Set([
  'tap',
  'longpress',
  'longtap',
  'touchstart',
  'touchmove',
  'touchend',
  'touchcancel',
  'transitionend',
  'animationend'
]);

test('app.json 里的页面四个文件齐全', () => {
  for (const p of app.pages)
    for (const ext of ['js', 'json', 'wxml', 'wxss']) assert.ok(exists(`${p}.${ext}`), `${p}.${ext}`);
});

test('所有 usingComponents 路径都存在（含自定义 tabBar）', () => {
  for (const f of files.filter(
    (x) => x.endsWith('.json') && !['project.config.json', 'sitemap.json', 'theme.json'].includes(x)
  )) {
    const data = JSON.parse(read(f));
    for (const [name, ref] of Object.entries(data.usingComponents || {})) {
      const base = resolveRef(f, ref);
      for (const ext of ['js', 'json', 'wxml', 'wxss'])
        assert.ok(exists(`${base}.${ext}`), `${f} 的 ${name} 缺 ${base}.${ext}`);
    }
  }
});

test('无假按钮：WXML 的每个事件绑定都有同名方法，绑定值不为空', () => {
  const problems = [];
  for (const wxml of files.filter((f) => f.endsWith('.wxml'))) {
    const js = read(wxml.replace(/\.wxml$/, '.js'));
    for (const t of tagsOf(read(wxml))) {
      for (const a of t.attrs) {
        const m = EVENT_RE.exec(a.name);
        if (!m) continue;
        const handler = (a.value || '').trim();
        if (!handler) problems.push(`${wxml}: <${t.tag} ${a.name}> 没有处理函数`);
        else if (!handler.includes('{{') && !new RegExp(`(^|[\\s,{])(async\\s+)?${handler}\\s*[(:]`, 'm').test(js)) {
          problems.push(`${wxml}: ${handler} 在 js 里没有定义`);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('组件事件：页面里 bind 的自定义事件，组件确实会 triggerEvent', () => {
  const problems = [];
  for (const wxml of files.filter((f) => f.endsWith('.wxml'))) {
    const using = usingOf(wxml);
    for (const t of tagsOf(read(wxml))) {
      if (!using[t.tag]) continue;
      const compJs = read(using[t.tag] + '.js');
      for (const a of t.attrs) {
        const m = EVENT_RE.exec(a.name);
        if (!m || (NATIVE_EVENTS.has(m[1]) && !/triggerEvent\(\s*['"]tap['"]/.test(compJs))) continue;
        if (
          !new RegExp(`triggerEvent\\(\\s*['"]${m[1]}['"]`).test(compJs) &&
          !/triggerEvent\(\s*e\.type/.test(compJs)
        ) {
          problems.push(`${wxml}: <${t.tag}> 绑定了 ${m[1]}，组件没有 triggerEvent('${m[1]}')`);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('组件 WXSS 只用类选择器（微信组件样式不支持标签、ID、属性选择器）', () => {
  const problems = [];
  const compWxss = files.filter(
    (f) =>
      (f.startsWith('components/') || f.startsWith('custom-tab-bar/')) &&
      f.endsWith('.wxss') &&
      !f.endsWith('icons.wxss')
  );
  for (const f of compWxss) {
    const css = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
    // 去掉 @keyframes 块（from / to / 百分比不是选择器）
    const body = css.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
    const selectors = body.match(/[^{}]+(?=\{)/g) || [];
    for (const raw of selectors) {
      const sel = raw.trim();
      if (!sel || sel.startsWith('@')) continue;
      for (const part of sel.split(/[\s,>+~]+/).filter(Boolean)) {
        if (part.startsWith(':host')) continue;
        if (/^[a-zA-Z]/.test(part) || part.includes('#') || part.includes('[')) problems.push(`${f}: ${sel}`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('所有 JS 语法正确', () => {
  for (const f of files.filter((x) => x.endsWith('.js'))) {
    assert.doesNotThrow(() => new vm.Script(`(function(require,module,exports){${read(f)}\n})`, { filename: f }), f);
  }
});

test('与 dinglaoban-toolbox 组件接口兼容（属性、方法、事件名）', () => {
  const expect = {
    'dl-empty': { props: ['icon', 'title', 'desc', 'actionText', 'theme'], events: ['action'] },
    'dl-error': { props: ['icon', 'title', 'code', 'desc', 'retryText', 'showRetry', 'theme'], events: ['retry'] },
    'dl-loading': { props: ['show', 'text', 'mode', 'theme'], methods: ['open', 'close'] },
    'dl-skeleton': { props: ['rows', 'image', 'ratio', 'theme'] },
    'dl-toast': { methods: ['show', 'hide'] },
    'dl-menu': { props: ['title', 'items', 'theme'], methods: ['open'], events: ['select', 'close'] },
    'dl-icon': { props: ['name', 'size', 'color', 'theme'] }
  };
  for (const [name, e] of Object.entries(expect)) {
    const js = read(`components/${name}/index.js`);
    for (const p of e.props || []) assert.match(js, new RegExp(`\\b${p}:\\s*\\{`), `${name} 缺属性 ${p}`);
    for (const m of e.methods || []) assert.match(js, new RegExp(`\\b${m}\\(`), `${name} 缺方法 ${m}`);
    for (const ev of e.events || []) assert.match(js, new RegExp(`triggerEvent\\('${ev}'`), `${name} 缺事件 ${ev}`);
  }
});

// 在沙箱里加载一个小程序模块（CommonJS），require 只认 deps 里给出的路径
function loadModule(file, sandbox, deps) {
  const mod = { exports: {} };
  const req = (p) => {
    if (p in deps) return deps[p];
    throw new Error('意外的 require：' + p);
  };
  vm.runInNewContext(`(function(require,module,exports){${read(file)}\n})`, sandbox)(req, mod, mod.exports);
  return mod.exports;
}

// 模拟 wx：系统主题深色，存储放在 store 里
function fakeWx(store) {
  return {
    getAppBaseInfo: () => ({ theme: 'dark' }),
    getStorageSync: (k) => store[k] || '',
    setStorageSync: (k, v) => (store[k] = v),
    onThemeChange: () => {}
  };
}
const loadUi = (sandbox) =>
  loadModule('utils/dl-ui.js', sandbox, { './dl-tokens': require(path.join(MP, 'utils', 'dl-tokens.js')) });

test('dl-ui.js：主题解析、内置文案中英 key 一致、throttle', () => {
  const store = {};
  const ui = loadUi({ wx: fakeWx(store), getCurrentPages: () => [] });
  assert.equal(ui.resolveTheme('system', 'dark'), 'dark');
  assert.equal(ui.resolveTheme('light', 'dark'), 'light');
  assert.equal(ui.currentTheme(), 'dark');
  assert.equal(ui.setThemePref('light'), 'light');
  assert.equal(store['dl-theme'], 'light');
  assert.match(ui.themeStyle('dark'), /--c-bg-page:#121010/);
  assert.deepEqual(Object.keys(ui.MESSAGES.zh).sort(), Object.keys(ui.MESSAGES.en).sort());
  ui.setLocale('en_US');
  assert.equal(ui.t('cancel'), 'Cancel');
  let n = 0;
  const f = ui.throttle(() => (n += 1), 1000);
  f();
  f();
  assert.equal(n, 1);
});

test('dl-theme 行为：第一次同步和每次换主题调用 onDlThemeChange，主题没变不调用，卸载后不再调用', () => {
  const sandbox = { wx: fakeWx({}), getCurrentPages: () => [] };
  const ui = loadUi(sandbox);
  const def = loadModule('behaviors/dl-theme.js', Object.assign({ Behavior: (d) => d }, sandbox), {
    '../utils/dl-ui': ui
  });
  const calls = [];
  const page = {
    route: 'pages/demo/index',
    data: JSON.parse(JSON.stringify(def.data)),
    setData(d) {
      Object.assign(this.data, d);
    },
    onDlThemeChange(theme) {
      calls.push(theme);
    }
  };
  Object.assign(page, def.methods);
  def.lifetimes.attached.call(page);
  assert.deepEqual(calls, ['dark'], '系统是深色，第一次同步就调用');
  assert.equal(page.data.dlThemeClass, 'theme-dark');
  def.pageLifetimes.show.call(page);
  assert.deepEqual(calls, ['dark'], '回到页面但主题没变，不重画');
  ui.setThemePref('light');
  assert.deepEqual(calls, ['dark', 'light']);
  assert.match(page.data.dlThemeStyle, /color-scheme:light/);
  def.lifetimes.detached.call(page);
  ui.setThemePref('dark');
  assert.deepEqual(calls, ['dark', 'light'], '页面卸载后不再收到通知');
});

test('趋势图：示例页用到的颜色令牌在两个主题里都存在', () => {
  const tokens = require(path.join(MP, 'utils', 'dl-tokens.js'));
  const demo = require(path.join(MP, 'data', 'demo.js'));
  for (const k of demo.KPIS) {
    for (const theme of ['light', 'dark']) {
      assert.match(
        tokens.color[theme][k.tone] || '',
        /^#[0-9A-F]{6}$/i,
        `${k.key} 的 ${k.tone} 在 ${theme} 主题缺色值`
      );
    }
  }
  assert.equal(demo.REVENUE, demo.REVENUE_TREND[demo.REVENUE_TREND.length - 1]);
});
