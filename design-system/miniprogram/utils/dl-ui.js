/* global wx, getCurrentPages */
/**
 * 工具箱中枢设计系统 · 小程序工具：主题、内置文案、提示。
 *
 *   const ui = require('../../utils/dl-ui');
 *   ui.setThemePref('dark')      // system / light / dark，会保存并通知所有页面和组件
 *   ui.currentTheme()            // 'light' | 'dark'
 *   ui.themeStyle('dark')        // 给 <page-meta page-style> 用的整套 CSS 变量
 *   ui.setLocale('en')           // 组件内置文案切英文
 *   ui.toast(page, '已保存', 'success')   // 页面里有 <dl-toast id="dl-toast"> 就用它，否则退回 wx.showToast
 *
 * 只依赖同目录的 dl-tokens.js（构建生成），不依赖业务代码，可整个目录复制进其他小程序。
 */
const tokens = require('./dl-tokens');

const THEME_KEY = 'dl-theme';
const PREFS = ['system', 'light', 'dark'];

/* ---------------- 内置文案 ---------------- */
const MESSAGES = {
  zh: {
    ok: '确定',
    cancel: '取消',
    retry: '重试',
    close: '关闭',
    loading: '加载中…',
    slow: '仍在处理，请稍候',
    emptyTitle: '这里还没有内容',
    emptyDesc: '',
    errorTitle: '出了点问题',
    errorDesc: '请稍后重试',
    errorCode: '错误码：',
    offlineTitle: '网络好像断开了',
    offlineDesc: '连上网络后点重试',
    demo: '演示模式',
    demoText: '示例数据，不连云端',
    demoAction: '如何配置',
    back: '返回',
    home: '首页',
    search: '搜索',
    clear: '清除',
    pageError: '页面打不开'
  },
  en: {
    ok: 'OK',
    cancel: 'Cancel',
    retry: 'Retry',
    close: 'Close',
    loading: 'Loading…',
    slow: 'Still working…',
    emptyTitle: 'Nothing here yet',
    emptyDesc: '',
    errorTitle: 'Something went wrong',
    errorDesc: 'Please try again later',
    errorCode: 'Error code: ',
    offlineTitle: 'You seem to be offline',
    offlineDesc: 'Reconnect and tap retry',
    demo: 'Demo mode',
    demoText: 'Sample data, offline',
    demoAction: 'Set up',
    back: 'Back',
    home: 'Home',
    search: 'Search',
    clear: 'Clear',
    pageError: "Couldn't open the page"
  }
};
let locale = 'zh';
const localeListeners = [];

function setLocale(lang) {
  const next = MESSAGES[lang] ? lang : String(lang || '').startsWith('en') ? 'en' : 'zh';
  if (next === locale) return locale;
  locale = next;
  localeListeners.slice().forEach((fn) => fn(locale));
  return locale;
}
function getLocale() {
  return locale;
}
function messages() {
  return MESSAGES[locale] || MESSAGES.zh;
}
function t(key) {
  return messages()[key] !== undefined ? messages()[key] : MESSAGES.zh[key] !== undefined ? MESSAGES.zh[key] : key;
}
function onLocaleChange(fn) {
  localeListeners.push(fn);
  return () => {
    const i = localeListeners.indexOf(fn);
    if (i >= 0) localeListeners.splice(i, 1);
  };
}

/* ---------------- 主题 ---------------- */
let pref = null;
const themeListeners = [];
let systemWatched = false;

/** 纯函数：偏好 + 系统主题 → 实际主题 */
function resolveTheme(p, system) {
  if (p === 'light' || p === 'dark') return p;
  return system === 'dark' ? 'dark' : 'light';
}

function systemTheme() {
  try {
    const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
    return info && info.theme === 'dark' ? 'dark' : 'light';
  } catch (e) {
    return 'light';
  }
}

function getThemePref() {
  if (pref === null) {
    try {
      const saved = wx.getStorageSync(THEME_KEY);
      pref = PREFS.includes(saved) ? saved : 'system';
    } catch (e) {
      pref = 'system';
    }
  }
  return pref;
}

function currentTheme() {
  return resolveTheme(getThemePref(), systemTheme());
}

/** page-meta 用的变量串；同时带上 color-scheme，原生控件跟着变 */
function themeStyle(theme) {
  return (
    (tokens.style[theme === 'dark' ? 'dark' : 'light'] || '') + ';color-scheme:' + (theme === 'dark' ? 'dark' : 'light')
  );
}

function color(name, theme) {
  const table = tokens.color[theme || currentTheme()] || tokens.color.light;
  return table[name];
}

function notifyTheme() {
  const theme = currentTheme();
  themeListeners.slice().forEach((fn) => {
    try {
      fn(theme);
    } catch (e) {
      /* 某个页面出错不影响其他页面 */
    }
  });
  return theme;
}

function watchSystem() {
  if (systemWatched || !wx.onThemeChange) return;
  systemWatched = true;
  wx.onThemeChange(() => {
    if (getThemePref() === 'system') notifyTheme();
  });
}

function onThemeChange(fn) {
  watchSystem();
  themeListeners.push(fn);
  return () => {
    const i = themeListeners.indexOf(fn);
    if (i >= 0) themeListeners.splice(i, 1);
  };
}

function setThemePref(p) {
  pref = PREFS.includes(p) ? p : 'system';
  try {
    wx.setStorageSync(THEME_KEY, pref);
  } catch (e) {
    /* 存不了就只在本次生效 */
  }
  return notifyTheme();
}

/**
 * 导航栏、窗口背景跟主题走（默认导航栏的页面需要；自定义导航栏的页面可以不调）。
 * @param {'light'|'dark'} theme
 * @param {{navBackground?: string}} [opts] navBackground 取令牌名，默认 bg-page
 */
function applyWindow(theme, opts) {
  const o = opts || {};
  const bg = color(o.navBackground || 'bg-page', theme);
  const noop = () => {};
  if (wx.setNavigationBarColor)
    wx.setNavigationBarColor({ frontColor: theme === 'dark' ? '#ffffff' : '#000000', backgroundColor: bg, fail: noop });
  if (wx.setBackgroundColor)
    wx.setBackgroundColor({ backgroundColor: bg, backgroundColorTop: bg, backgroundColorBottom: bg, fail: noop });
  if (wx.setBackgroundTextStyle)
    wx.setBackgroundTextStyle({ textStyle: theme === 'dark' ? 'light' : 'dark', fail: noop });
}

/* ---------------- 提示 ---------------- */
function currentPage() {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
  return pages[pages.length - 1] || null;
}

/** 轻提示：优先用页面里的 <dl-toast id="dl-toast">，没有就用 wx.showToast */
function toast(page, text, type, duration) {
  const p = page || currentPage();
  const el = p && p.selectComponent ? p.selectComponent('#dl-toast') : null;
  if (el && el.show) return el.show({ text, type: type || 'info', duration });
  wx.showToast({
    title: String(text || ''),
    icon: type === 'success' ? 'success' : type === 'error' ? 'error' : 'none',
    duration: duration || 2000
  });
  return undefined;
}

/** 确认框：优先用页面里的 <dl-dialog id="dl-dialog">，否则 wx.showModal。返回 Promise<boolean> */
function confirm(page, opts) {
  const p = page || currentPage();
  const el = p && p.selectComponent ? p.selectComponent('#dl-dialog') : null;
  if (el && el.open) return el.open(opts || {});
  const o = opts || {};
  return new Promise((resolve) => {
    wx.showModal({
      title: o.title || '',
      content: o.content || o.message || '',
      confirmText: o.confirmText || t('ok'),
      cancelText: o.cancelText || t('cancel'),
      confirmColor: o.danger ? color('danger') : color('primary-text'),
      success: (res) => resolve(!!res.confirm),
      fail: () => resolve(false)
    });
  });
}

/** tab 页 onShow 里调用：让自定义 tabBar 高亮当前项 */
function selectTab(page, index) {
  const bar = page && typeof page.getTabBar === 'function' ? page.getTabBar() : null;
  if (bar && bar.data.selected !== index) bar.setData({ selected: index });
  return bar;
}

/** 轻触反馈（不支持的机型静默） */
function haptic(type) {
  if (wx.vibrateShort) wx.vibrateShort({ type: type || 'light', fail() {} });
}

/** 节流：同一函数 wait 毫秒内只执行一次（防重复点击） */
/**
 * 节流：wait 毫秒内只执行第一次（默认 500；传 0 不节流）。
 * 系统时间被往回调（例如自动校时）时重新计时，不会因为「时间倒流」长时间点不动。
 * Throttle: only the first call within `wait` ms runs (default 500, 0 disables); a clock moved backwards resets the timer.
 */
function throttle(fn, wait) {
  const gap = wait == null ? 500 : Math.max(0, Number(wait) || 0);
  let last = null;
  return function () {
    const now = Date.now();
    if (last !== null && now >= last && now - last < gap) return undefined;
    last = now;
    return fn.apply(this, arguments);
  };
}

module.exports = {
  tokens,
  MESSAGES,
  setLocale,
  getLocale,
  messages,
  t,
  onLocaleChange,
  resolveTheme,
  systemTheme,
  getThemePref,
  setThemePref,
  currentTheme,
  themeStyle,
  color,
  onThemeChange,
  applyWindow,
  toast,
  confirm,
  selectTab,
  haptic,
  throttle
};
