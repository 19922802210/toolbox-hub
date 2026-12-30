/* global Page, wx */
// 我的：资料头、主题切换（跟随系统 / 浅色 / 深色）、组件文案语言、关于、清除本地设置
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');

const THEME_TEXT = { system: '跟随系统', light: '浅色', dark: '深色' };

Page({
  behaviors: [dlTheme],
  data: { scrollTop: 0, themePref: 'system', themeText: THEME_TEXT.system, localeText: '中文' },

  onShow() {
    ui.selectTab(this, 3);
    this.refresh();
  },

  refresh() {
    const pref = ui.getThemePref();
    this.setData({
      themePref: pref,
      themeText: THEME_TEXT[pref],
      localeText: ui.getLocale() === 'en' ? 'English' : '中文'
    });
  },

  onPageScroll(e) {
    if (e.scrollTop > 40 !== this.data.scrollTop > 40) this.setData({ scrollTop: e.scrollTop });
  },

  onTheme() {
    const pref = this.data.themePref;
    this.selectComponent('#dl-menu')
      .open({
        title: '外观',
        items: [
          { key: 'system', text: '跟随系统' + (pref === 'system' ? '（当前）' : ''), icon: 'monitor' },
          { key: 'light', text: '浅色' + (pref === 'light' ? '（当前）' : ''), icon: 'sun' },
          { key: 'dark', text: '深色' + (pref === 'dark' ? '（当前）' : ''), icon: 'moon' }
        ]
      })
      .then((key) => {
        if (!key || key === pref) return;
        ui.setThemePref(key);
        this.refresh();
        ui.toast(this, '外观：' + THEME_TEXT[key], 'success');
      });
  },

  onLocale() {
    const next = ui.getLocale() === 'en' ? 'zh' : 'en';
    ui.setLocale(next);
    this.refresh();
    ui.toast(this, next === 'en' ? 'Built-in texts: English' : '组件内置文案：中文', 'success');
  },

  onAbout() {
    wx.navigateTo({ url: '/pages/detail/index?key=about' });
  },

  onReset() {
    ui.confirm(this, {
      title: '清除本地设置？',
      content: '外观和语言恢复默认，不影响其他数据。',
      confirmText: '清除',
      danger: true
    }).then((ok) => {
      if (!ok) return;
      try {
        wx.removeStorageSync('dl-theme');
      } catch (e) {
        /* 存储不可用时忽略 */
      }
      ui.setThemePref('system');
      ui.setLocale('zh');
      this.refresh();
      ui.toast(this, '已恢复默认设置', 'success');
    });
  }
});
