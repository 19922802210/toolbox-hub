// 页面混入：主题、语言、tabBar、提示、菜单、防重复点击
const theme = require('./theme');
const i18n = require('./i18n');
const guard = require('./guard');
const clipboard = require('./clipboard');

const TAB_PATHS = [
  '/pages/home/index',
  '/pages/chat/index',
  '/pages/image/index',
  '/pages/tools/index',
  '/pages/mine/index'
];

function createPage(options) {
  const own = {
    onLoad: options.onLoad,
    onShow: options.onShow,
    onUnload: options.onUnload,
    onLangChange: options.onLangChange
  };
  // options.i18n：本页用到的文案分区（common 始终包含），WXML 里用 {{t.xxx}}；导航栏标题取分区里的 navTitle，
  // 或由 options.navTitleKey 指定 key（工具页用工具名称）
  const sections = options.i18n || [];
  const page = Object.assign({}, options);
  delete page.onLangChange;
  page.data = Object.assign(
    { theme: 'light', themeClass: 'theme-light', locks: {}, lang: i18n.getLang(), t: i18n.dict(sections) },
    options.data
  );

  // 刷新本页文案和导航栏标题；页面自己的 onLangChange 负责重算 JS 里拼出来的文案
  page.$syncLang = function () {
    const t = i18n.dict(sections);
    this.setData({ lang: i18n.getLang(), t });
    const title = options.navTitleKey ? i18n.t(options.navTitleKey) : t.navTitle;
    if (title && wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title, fail() {} });
    if (own.onLangChange) own.onLangChange.call(this, i18n.getLang());
  };

  page.$syncTheme = function () {
    const app = getApp();
    const t = app.globalData.theme;
    this.setData({ theme: t, themeClass: 'theme-' + t });
    return t;
  };

  page.onLoad = function (query) {
    this._locker = guard.createLocker((key, on) => this.setData({ ['locks.' + key]: on }));
    this._go = guard.throttle((url) => {
      const path = url.split('?')[0];
      if (TAB_PATHS.includes(path)) wx.switchTab({ url: path });
      else wx.navigateTo({ url });
    }, 200);
    this._themeListener = () => this.$syncTheme();
    getApp().themeListeners.push(this._themeListener);
    // 语言切换监听，与主题监听同一模式
    this._langListener = () => this.$syncLang();
    const appForLang = getApp();
    if (appForLang.langListeners) appForLang.langListeners.push(this._langListener);
    // 小程序进后台：让页面停掉生成并保存
    this._hideListener = () => {
      if (this.onLeave) this.onLeave();
    };
    if (wx.onAppHide) wx.onAppHide(this._hideListener);
    this.$syncTheme();
    this.$syncLang();
    if (own.onLoad) own.onLoad.call(this, query);
  };

  page.onShow = function () {
    getApp().refreshTheme();
    const t = this.$syncTheme();
    theme.apply(t);
    if (options.tabIndex !== undefined && this.getTabBar) {
      const bar = this.getTabBar();
      if (bar) bar.setData({ selected: options.tabIndex, theme: t });
    }
    // 语言可能在别的页面里改过：回到本页时补一次同步
    if (this.data.lang !== i18n.getLang()) this.$syncLang();
    if (own.onShow) own.onShow.call(this);
  };

  page.onUnload = function () {
    const app = getApp();
    app.themeListeners = app.themeListeners.filter((fn) => fn !== this._themeListener);
    if (app.langListeners) app.langListeners = app.langListeners.filter((fn) => fn !== this._langListener);
    if (wx.offAppHide) wx.offAppHide(this._hideListener);
    if (this.onLeave) this.onLeave();
    if (own.onUnload) own.onUnload.call(this);
  };

  page.$toast = function (text, type = 'info', duration = 2000) {
    const el = this.selectComponent('#dl-toast');
    if (el) el.show({ text, type, duration, theme: this.data.theme });
    else wx.showToast({ title: text, icon: 'none', duration });
  };
  page.$loading = function (show, text = '') {
    const el = this.selectComponent('#dl-loading');
    if (!el) return;
    if (show) el.open(text);
    else el.close();
  };
  page.$menu = function ({ title, items }) {
    const el = this.selectComponent('#dl-menu');
    return el ? el.open({ title, items, theme: this.data.theme }) : Promise.resolve(null);
  };
  page.$confirm = function ({
    title = i18n.t('common.confirmTitle'),
    content = '',
    confirmText = i18n.t('common.ok'),
    danger = false
  } = {}) {
    return new Promise((resolve) => {
      wx.showModal({
        title,
        content,
        confirmText: String(confirmText).slice(0, i18n.getLang() === 'zh' ? 4 : 8), // 超长接口会失败：中文 4 字，英文按 8 个字符截取（未在真机验证）
        confirmColor: danger ? '#E5484D' : '#E8650B',
        success: (res) => resolve(!!res.confirm),
        fail: () => resolve(false)
      });
    });
  };
  page.$copy = function (text, okText) {
    return clipboard.copy(text).then((done) => {
      if (!done) this.$toast(i18n.t('common.copyFailed'), 'error');
      else if (okText) this.$toast(okText, 'success');
      return done;
    });
  };
  page.$lock = function (key, asyncFn) {
    return this._locker(key, asyncFn);
  };
  page.$go = function (url) {
    this._go(url);
  };
  page.$fail = function (error, fallback = i18n.t('common.opFailed')) {
    const e = error || {};
    const text = e.message && e.code ? i18n.t('common.withCode', { msg: e.message, code: e.code }) : fallback;
    this.$toast(text, 'error', 3500);
  };

  Page(page);
  return page;
}

module.exports = { createPage };
