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

// 顶层规则（跳过 @keyframes，@media 里的规则带上条件）：[{ sel, body, media }]
function cssRules(css, media = '') {
  const out = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0;
  let head = 0;
  let open = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '{') {
      if (depth === 0) open = i;
      depth += 1;
    } else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) {
        const sel = text.slice(head, open).trim();
        const body = text.slice(open + 1, i);
        if (sel.startsWith('@media')) out.push(...cssRules(body, sel));
        else if (!sel.startsWith('@')) out.push({ sel, body, media });
        head = i + 1;
      }
    }
  }
  return out;
}
// 选择器最后一段里的类名和伪元素，例如 '.leaving .panel' → ['panel']，'.a .b::after' → ['b::after']
const lastParts = (sel) =>
  sel
    .split(',')
    .map((s) =>
      s
        .trim()
        .split(/[\s>+~]+/)
        .pop()
    )
    .map((last) => {
      const pseudo = (last.match(/::?[\w-]+$/) || [''])[0];
      return (last.match(/\.[\w-]+/g) || []).map((c) => c.slice(1) + pseudo);
    });

test('减少动态效果：组件里每个动画 / 过渡都有 1ms 覆盖，页面靠基础样式的标签选择器兜底', () => {
  const REDUCE = /prefers-reduced-motion:\s*reduce/;
  const MOVES = /(^|[;\s])(animation|animation-name|transition|transition-property)\s*:/;
  const problems = [];
  const compWxss = files.filter(
    (f) => /^(components|custom-tab-bar)\//.test(f) && f.endsWith('.wxss') && !f.endsWith('icons.wxss')
  );
  for (const f of compWxss) {
    const rules = cssRules(read(f));
    const covered = new Set(rules.filter((r) => REDUCE.test(r.media)).flatMap((r) => lastParts(r.sel).flat()));
    for (const r of rules.filter((x) => !REDUCE.test(x.media) && MOVES.test(x.body))) {
      for (const classes of lastParts(r.sel)) {
        if (!classes.some((c) => covered.has(c))) problems.push(`${f}: ${r.sel}`);
      }
    }
  }
  assert.deepEqual(problems, [], '这些选择器有动画但没有「减少动态效果」覆盖');

  const base = cssRules(read('styles/dl-base.wxss')).filter((r) => REDUCE.test(r.media));
  const tags = base.flatMap((r) => r.sel.split(',').map((s) => s.trim()));
  for (const t of ['page', 'view', 'text', 'image', 'view::after']) assert.ok(tags.includes(t), 'dl-base.wxss 缺 ' + t);
  assert.ok(
    base.some((r) => /animation-delay:\s*0ms !important/.test(r.body)),
    '错峰延迟也要去掉'
  );
});

test('宽屏媒体查询不会把写了列数的宫格改回 6 列', () => {
  const rules = cssRules(read('styles/dl-base.wxss'));
  const columns = (sel, wide) =>
    rules
      .filter((r) => r.sel === sel && /min-width/.test(r.media) === wide)
      .map((r) => (r.body.match(/repeat\((\d+)/) || [])[1])
      .pop();
  for (const [sel, phone, wide] of [
    ['.dl-grid', '4', '6'],
    ['.dl-grid--2', '2', '2'],
    ['.dl-grid--3', '3', '3'],
    ['.dl-grid--8', undefined, '8']
  ]) {
    assert.equal(columns(sel, false), phone, sel + ' 手机列数');
    assert.equal(columns(sel, true), wide, sel + ' 宽屏列数');
  }
  // 优先级相同，修饰类要写在 .dl-grid 后面才生效
  const at = (sel) => rules.findIndex((r) => r.sel === sel && /min-width/.test(r.media));
  for (const sel of ['.dl-grid--2', '.dl-grid--3', '.dl-grid--8'])
    assert.ok(at(sel) > at('.dl-grid'), sel + ' 要在后面');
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

test('dl-tabbar：选中态用实心图标，图标集里没有实心版时退回线性图标（不会显示成空白）', () => {
  let def = null;
  loadModule(
    'components/dl-tabbar/index.js',
    { Component: (d) => (def = d), setTimeout, clearTimeout },
    {
      '../../utils/dl-tokens': require(path.join(MP, 'utils', 'dl-tokens.js'))
    }
  );
  let items = null;
  const inst = {
    data: {},
    setData(d) {
      if (d.items) items = d.items;
    }
  };
  def.observers['list, selected'].call(
    inst,
    [
      { pagePath: '/a', icon: 'home' },
      { pagePath: '/b', icon: 'image' },
      { pagePath: '/c', icon: 'calendar' },
      { pagePath: '/d', icon: 'chat', iconActive: 'chat-text' }
    ],
    0
  );
  assert.deepEqual(
    items.map((it) => it.iconActive),
    ['home-fill', 'image-fill', 'calendar', 'chat-text']
  );
});

const CJK = /[\u4e00-\u9fff]/;

test('示例页面文案：中英 key 一一对应，占位符一致，英文里没有漏翻的中文', () => {
  const i18n = require(path.join(MP, 'data', 'i18n.js'));
  const problems = [];
  const walkPair = (zh, en, at) => {
    if (Array.isArray(zh)) {
      if (!Array.isArray(en) || en.length !== zh.length) problems.push(at + '：数组长度不同');
      else zh.forEach((v, i) => walkPair(v, en[i], `${at}[${i}]`));
    } else if (zh && typeof zh === 'object') {
      const a = Object.keys(zh).sort();
      const b = Object.keys(en || {}).sort();
      if (a.join() !== b.join()) problems.push(`${at}：key 不同（中文 ${a.length} / 英文 ${b.length}）`);
      for (const k of a) if (en && k in en) walkPair(zh[k], en[k], at + '.' + k);
    } else {
      const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
      // 日期格式两种语言用的字段本来就不同（英文用月份缩写 {monthName}），单独放过
      if (holes(zh) !== holes(en) && at !== 'STRINGS.overview.date') problems.push(`${at}：占位符不同`);
      if (CJK.test(String(en))) problems.push(`${at}：英文里有中文「${en}」`);
    }
  };
  walkPair(i18n.STRINGS.zh, i18n.STRINGS.en, 'STRINGS');
  assert.deepEqual(problems, []);
});

test('示例页面：WXML 里没有写死的中文，{{L.xxx}} 引用的文案都存在', () => {
  const i18n = require(path.join(MP, 'data', 'i18n.js'));
  const problems = [];
  for (const page of app.pages) {
    const wxml = read(page + '.wxml');
    if (CJK.test(wxml.replace(/<!--[\s\S]*?-->/g, ''))) problems.push(page + '.wxml 里有写死的中文');
    const group = (read(page + '.js').match(/i18n:\s*'(\w+)'/) || [])[1];
    if (!group) {
      problems.push(page + '.js 没有声明 i18n 文案分组');
      continue;
    }
    const L = i18n.strings('zh', group);
    for (const m of wxml.matchAll(/\bL\.([\w.]+)/g)) {
      const value = m[1].split('.').reduce((o, k) => (o && k in o ? o[k] : undefined), L);
      if (value === undefined) problems.push(`${page}.wxml：L.${m[1]} 不存在`);
    }
  }
  assert.deepEqual(problems, []);
});

test('组件 WXML 不写死中文：内置文案（返回、关闭、清除、加载中…）都走 dlt，跟着 setLocale 切换', () => {
  const offenders = files
    .filter((f) => /^(components|custom-tab-bar)\/.+\.wxml$/.test(f))
    .filter((f) => CJK.test(read(f).replace(/<!--[\s\S]*?-->/g, '')));
  assert.deepEqual(offenders, []);
});

test('示例数据与对话回复：英文版和中文版结构一致、英文里没有中文（翻译示例除外）', () => {
  const demo = require(path.join(MP, 'data', 'demo.js'));
  const zh = demo.localized('zh');
  const en = demo.localized('en');
  for (const k of Object.keys(zh)) {
    assert.equal(en[k].length, zh[k].length, k);
    en[k].forEach((it, i) => {
      assert.equal(it.key || it.id || i, zh[k][i].key || zh[k][i].id || i, k);
      for (const f of ['name', 'desc', 'title', 'tag', 'label', 'role', 'status', 'initial']) {
        if (f in it) assert.doesNotMatch(String(it[f]), CJK, `${k}[${i}].${f}`);
      }
      (it.features || []).forEach((s) => assert.doesNotMatch(s, CJK, `${k}[${i}].features`));
    });
  }
  const replies = require(path.join(MP, 'pages', 'chat', 'replies.js'));
  assert.deepEqual(Object.keys(replies.en).sort(), Object.keys(replies.zh).sort());
  for (const [key, blocks] of Object.entries(replies.en)) {
    if (key === 'translate') continue; // 翻译示例本来就带中文原文
    blocks.forEach((b) => assert.doesNotMatch(b.s, CJK, 'replies.en.' + key));
  }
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
