/* global Page, wx */
// 我的：资料头、主题切换（跟随系统 / 浅色 / 深色）、语言（中文 / English）、关于、清除本地设置
// Me: profile, appearance (system / light / dark), language (Chinese / English), about, reset local settings
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');
const demoLang = require('../../behaviors/demo-lang');
const i18n = require('../../data/i18n');
const lang = require('../../data/lang');

// 语言选项用各自的语言写，切到看不懂的语言时也能找回来
const LANG_NAMES = { zh: '中文', en: 'English' };
const LANG_MENU_TITLE = '语言 / Language';

Page({
  behaviors: [dlTheme, demoLang],
  data: { i18n: 'mine', scrollTop: 0, themePref: 'system', themeText: '', langText: '' },

  onShow() {
    ui.selectTab(this, 3);
    this.refresh();
  },

  onLangChange() {
    this.refresh();
  },

  themeName(pref) {
    const L = this.data.L;
    return { system: L.themeSystem, light: L.themeLight, dark: L.themeDark }[pref];
  },

  refresh() {
    const pref = ui.getThemePref();
    this.setData({
      themePref: pref,
      themeText: this.themeName(pref),
      langText: LANG_NAMES[i18n.normalize(ui.getLocale())]
    });
  },

  onPageScroll(e) {
    if (e.scrollTop > 40 !== this.data.scrollTop > 40) this.setData({ scrollTop: e.scrollTop });
  },

  onTheme() {
    const pref = this.data.themePref;
    const L = this.data.L;
    const mark = (k) => (pref === k ? L.common.current : '');
    this.selectComponent('#dl-menu')
      .open({
        title: L.appearance,
        items: [
          { key: 'system', text: L.themeSystem + mark('system'), icon: 'monitor' },
          { key: 'light', text: L.themeLight + mark('light'), icon: 'sun' },
          { key: 'dark', text: L.themeDark + mark('dark'), icon: 'moon' }
        ]
      })
      .then((key) => {
        if (!key || key === pref) return;
        ui.setThemePref(key);
        this.refresh();
        ui.toast(this, i18n.fmt(this.data.L.appearanceToast, { name: this.themeName(key) }), 'success');
      });
  },

  // 页面文案和组件内置文案一起切换，并记住选择
  onLanguage() {
    const cur = i18n.normalize(ui.getLocale());
    const mark = (k) => (cur === k ? this.data.L.common.current : '');
    this.selectComponent('#dl-menu')
      .open({
        title: LANG_MENU_TITLE,
        items: [
          { key: 'zh', text: LANG_NAMES.zh + mark('zh'), icon: 'translate' },
          { key: 'en', text: LANG_NAMES.en + mark('en'), icon: 'translate' }
        ]
      })
      .then((key) => {
        if (!key || key === cur) return;
        lang.setLang(key);
        ui.toast(this, this.data.L.languageToast, 'success');
      });
  },

  onAbout() {
    wx.navigateTo({ url: '/pages/detail/index?key=about' });
  },

  onReset() {
    const L = this.data.L;
    ui.confirm(this, { title: L.resetTitle, content: L.resetContent, confirmText: L.resetOk, danger: true }).then(
      (ok) => {
        if (!ok) return;
        try {
          wx.removeStorageSync('dl-theme');
        } catch (e) {
          /* 存储不可用时忽略 */
        }
        ui.setThemePref('system');
        lang.setLang(null);
        this.refresh();
        ui.toast(this, this.data.L.resetDone, 'success');
      }
    );
  }
});
