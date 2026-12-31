const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { ICONS } = require('../utils/icons');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// 用假 Component 取出组件定义
function load(name) {
  let def = null;
  global.Component = (d) => {
    def = d;
  };
  const file = path.join(root, 'components', name, 'index.js');
  delete require.cache[file];
  require(file);
  delete global.Component;
  return def;
}
// 简易组件实例：setData 合并，triggerEvent 记录
function instance(def, props = {}) {
  const events = [];
  const data = {};
  Object.keys(def.properties || {}).forEach((k) => {
    data[k] = def.properties[k].value;
  });
  Object.assign(data, def.data || {}, props);
  const self = {
    data,
    events,
    setData(p) {
      Object.assign(data, p);
    },
    triggerEvent(n, d) {
      events.push([n, d]);
    }
  };
  Object.assign(self, def.methods);
  return self;
}

// design.md §5 的属性表（名称 → 默认值）
const SPEC = {
  'dl-icon': { name: '', size: 40, color: 'text', theme: 'light' },
  'dl-loading': { show: false, text: '', mode: 'inline', theme: 'light' },
  'dl-empty': { icon: 'inbox', title: '', desc: '', actionText: '', theme: 'light' },
  'dl-error': { icon: 'alert', title: '', code: '', desc: '', retryText: '', showRetry: true, theme: 'light' },
  'dl-menu': { title: '', items: [], theme: 'light' },
  'dl-markdown': { content: '', streaming: false, theme: 'light' },
  'dl-skeleton': { rows: 3, image: false, ratio: '1:1', theme: 'light' }
};

test('组件文件齐全，属性与默认值和 design §5 一致，且都有 theme 属性', () => {
  for (const [dir, props] of Object.entries(SPEC)) {
    for (const ext of ['js', 'json', 'wxml', 'wxss'])
      assert.ok(fs.existsSync(path.join(root, 'components', dir, `index.${ext}`)), `${dir}/index.${ext}`);
    const def = load(dir);
    for (const [k, v] of Object.entries(props)) {
      assert.ok(def.properties[k], `${dir}.${k} 缺失`);
      assert.deepStrictEqual(def.properties[k].value, v, `${dir}.${k} 默认值`);
    }
    assert.ok(def.properties.theme, `${dir} 缺 theme`);
  }
  assert.ok(fs.existsSync(path.join(root, 'components/dl-toast/index.wxml')));
});

test('事件：dl-empty action、dl-error retry、dl-menu select/close', async () => {
  const empty = instance(load('dl-empty'));
  empty.onAction();
  assert.deepStrictEqual(empty.events, [['action', undefined]]);
  const err = instance(load('dl-error'));
  err.onRetry();
  assert.strictEqual(err.events[0][0], 'retry');

  const menu = instance(load('dl-menu'));
  const p = menu.open({
    title: 't',
    items: [
      { key: 'copy', text: '复制' },
      { key: 'x', text: '禁用', disabled: true }
    ],
    theme: 'dark'
  });
  assert.strictEqual(menu.data.visible, true);
  assert.strictEqual(menu.data.theme, 'dark');
  menu.onSelect({ currentTarget: { dataset: { index: 1 } } }); // 禁用项不响应
  assert.strictEqual(menu.data.visible, true);
  menu.onSelect({ currentTarget: { dataset: { index: 0 } } });
  assert.strictEqual(await p, 'copy');
  assert.deepStrictEqual(menu.events[0], ['select', { key: 'copy' }]);
  const p2 = menu.open({ items: [] });
  menu.onClose();
  assert.strictEqual(await p2, null);
});

test('dl-toast：show/hide，新提示替换旧提示，带 theme', () => {
  const def = load('dl-toast');
  const t = instance(def);
  t.show({ text: 'a', type: 'success', theme: 'dark' });
  assert.deepStrictEqual([t.data.visible, t.data.text, t.data.icon, t.data.theme], [true, 'a', 'check', 'dark']);
  t.show({ text: 'b', type: 'error' });
  assert.strictEqual(t.data.text, 'b');
  assert.strictEqual(t.data.icon, 'alert');
  t.hide();
  assert.strictEqual(t.data.visible, false);
  clearTimeout(t.timer);
});

test('dl-loading：open/close', () => {
  const l = instance(load('dl-loading'));
  l.open('加载中');
  assert.deepStrictEqual([l.data.visible, l.data.label], [true, '加载中']);
  l.close();
  assert.strictEqual(l.data.visible, false);
});

test('dl-icon：按主题取色，切换主题后 uri 变化（spec-review #8）', () => {
  const def = load('dl-icon');
  const obs = def.observers['name, color, theme'];
  const i = instance(def);
  obs.call(i, 'home', 'text', 'light');
  const light = i.data.uri;
  obs.call(i, 'home', 'text', 'dark');
  assert.notStrictEqual(i.data.uri, light);
  obs.call(i, 'home', '#112233', 'dark');
  assert.ok(i.data.uri.startsWith('data:image/svg+xml;base64,'));
  assert.ok(ICONS.home);
});

test('dl-skeleton：行数与比例', () => {
  const def = load('dl-skeleton');
  const s = instance(def);
  def.observers.rows.call(s, 5);
  def.observers.ratio.call(s, '4:3');
  assert.strictEqual(s.data.list.length, 5);
  assert.strictEqual(s.data.pad, 75);
});

test('页面里使用组件时 wxml 都传了 theme，且 dl-* 已在 app.json 全局注册', () => {
  const app = JSON.parse(read('app.json'));
  for (const name of Object.keys(SPEC).concat('dl-toast')) assert.ok(app.usingComponents[name], name);
  for (const file of ['pages/home/index.wxml', 'pages/about/index.wxml']) {
    const tags = read(file).match(/<dl-(empty|error|skeleton|icon|markdown)\b[^>]*>/g) || [];
    tags.forEach((t) => assert.ok(/theme=/.test(t), `${file}: ${t}`));
  }
});

test('自定义 tabBar：根节点带 theme 类，样式自带变量，图标传 theme（spec-review #7）', () => {
  assert.match(read('custom-tab-bar/index.wxml'), /class="bar theme-\{\{theme\}\}"/);
  assert.match(read('custom-tab-bar/index.wxss'), /@import ["']\.\.\/styles\/theme\.wxss["']/);
  assert.match(read('custom-tab-bar/index.wxml'), /dl-icon[^>]*theme="\{\{theme\}\}"/);
  const theme = read('styles/theme.wxss');
  assert.match(theme, /\.theme-light/);
  assert.match(theme, /\.theme-dark/);
});

test('app.json：darkmode、tabBar custom、5 个 tab、全部页面 4 文件齐全', () => {
  const app = JSON.parse(read('app.json'));
  assert.strictEqual(app.darkmode, true);
  assert.strictEqual(app.tabBar.custom, true);
  assert.strictEqual(app.tabBar.list.length, 5);
  assert.strictEqual(app.pages.length, new Set(app.pages).size);
  for (const page of app.pages) {
    for (const ext of ['js', 'json', 'wxml', 'wxss'])
      assert.ok(fs.existsSync(path.join(root, `${page}.${ext}`)), `${page}.${ext}`);
    assert.match(read(`${page}.wxml`), /themeClass/, `${page} 缺 themeClass`);
  }
  app.tabBar.list.forEach((t, i) =>
    assert.match(read(`${t.pagePath}.js`), new RegExp(`tabIndex:\\s*${i}`), t.pagePath)
  );
});

test('project.config.json 为占位 appid，源码不含真实环境 ID', () => {
  const cfg = JSON.parse(read('project.config.json'));
  assert.strictEqual(cfg.appid, ''); // 不写死游客号，导入时填自己的 AppID
  assert.strictEqual(cfg.projectname, 'cloudbase-miniapp-ai-starter');
  assert.strictEqual(cfg.libVersion, '3.17.4');
  assert.ok(!/ENV_ID\s*=/.test(read('app.js')), 'app.js 不应再硬编码环境 ID');
  assert.match(read('app.js'), /utils\/config/);
});
