// 综合工具箱页面测试用的假 wx 与假 Page（Node 模拟，不是真机，不代表 WXML 渲染正确）
// 用法：const env = load('pages/tools/rmb/index', { storage: { settings: {...} } })
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// 'a.b.c' 写法的 setData
function setPath(obj, key, value) {
  const parts = key.split('.');
  let o = obj;
  parts.slice(0, -1).forEach((p) => {
    if (o[p] === undefined || o[p] === null) o[p] = {};
    o = o[p];
  });
  o[parts[parts.length - 1]] = value;
}

/**
 * 加载一个页面并执行 onLoad、onShow。
 * @param {string} file 页面路径（不带扩展名），例如 'pages/home/index'
 * @param {{storage?: object, wx?: object, query?: object, confirm?: boolean}} [opts]
 *   storage 的 key 不带 'dl:' 前缀，值会按 JSON 存
 */
function load(file, opts = {}) {
  const store = new Map();
  Object.keys(opts.storage || {}).forEach((k) => store.set('dl:' + k, JSON.stringify(opts.storage[k])));
  const log = {
    toasts: [],
    clip: null,
    nav: [],
    tab: [],
    confirm: opts.confirm !== false,
    modals: [],
    titles: [],
    scrolls: 0
  };
  const app = {
    globalData: { theme: 'light', envId: '', version: '0.1.0', demo: true, pendingPrompt: null },
    themeListeners: [],
    langListeners: [],
    refreshTheme: () => 'light',
    refreshLang: () => 'zh',
    setTheme: () => ({ ok: true }),
    setLang: () => ({ ok: true })
  };
  global.getApp = () => app;
  global.getCurrentPages = () => [{}];
  global.wx = Object.assign(
    {
      getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
      setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
      removeStorageSync: (k) => store.delete(k),
      getStorageInfoSync: () => ({ keys: [...store.keys()] }),
      setNavigationBarColor() {},
      setBackgroundColor() {},
      setBackgroundTextStyle() {},
      setNavigationBarTitle: (o) => log.titles.push(o.title),
      onAppHide() {},
      offAppHide() {},
      showModal: (o) => {
        log.modals.push(o);
        o.success({ confirm: log.confirm });
      },
      setClipboardData: (o) => {
        log.clip = o.data;
        o.success();
      },
      navigateTo: (o) => log.nav.push(o.url),
      switchTab: (o) => log.tab.push(o.url),
      redirectTo: (o) => log.nav.push('redirect:' + o.url),
      navigateBack() {},
      pageScrollTo: () => {
        log.scrolls += 1;
      }
    },
    opts.wx
  );
  let def = null;
  global.Page = (d) => {
    def = d;
  };
  ['utils/page', 'utils/storage', 'utils/clipboard', file].forEach((f) => {
    delete require.cache[require.resolve(path.join(ROOT, f))];
  });
  require(path.join(ROOT, file));
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(patch) {
      Object.keys(patch).forEach((k) => setPath(this.data, k, patch[k]));
    },
    getTabBar: () => ({ setData() {} }),
    selectComponent(sel) {
      return sel === '#dl-toast' ? { show: (o) => log.toasts.push(o.text) } : null;
    }
  });
  inst.onLoad(opts.query || {});
  inst.onShow();
  const get = (k) => (store.has('dl:' + k) ? JSON.parse(store.get('dl:' + k)) : undefined);
  const set = (k, v) => store.set('dl:' + k, JSON.stringify(v));
  return { inst, log, store, app, get, set };
}

// 事件对象
const ev = (dataset = {}, detail = {}) => ({ currentTarget: { dataset }, detail });
const input = (value) => ev({}, { value });
const lastToast = (env) => env.log.toasts[env.log.toasts.length - 1] || '';

function cleanup() {
  delete global.Page;
  delete global.getApp;
  delete global.getCurrentPages;
  delete global.wx;
}

module.exports = { ROOT, load, ev, input, lastToast, cleanup };
