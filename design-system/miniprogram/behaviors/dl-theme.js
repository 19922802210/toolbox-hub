/* global Behavior */
/**
 * 主题行为：页面和组件都能用。
 *
 * 页面：
 *   const dlTheme = require('../../behaviors/dl-theme');
 *   Page({ behaviors: [dlTheme], ... })
 *   WXML 第一个节点写：<page-meta page-style="{{dlThemeStyle}}" />
 *
 * 提供的数据：dlTheme（'light' | 'dark'）、dlThemeClass（'theme-light' | 'theme-dark'）、
 *            dlThemeStyle（整套 CSS 变量，给 page-meta）、dlt（组件内置文案，随 setLocale 切换）。
 * 页面显示时会重新同步一次，并按主题设置导航栏颜色（也决定状态栏文字黑白）和窗口背景。
 * 页面要自定义状态栏颜色时，在 onShow 里自己再调一次 wx.setNavigationBarColor 即可。
 * 页面或组件定义了 onDlThemeChange(theme) 时，第一次同步和之后每次换主题都会调用它，
 * 用来重画只认色值、不认 CSS 变量的东西（趋势图、canvas、switch 的 color 属性）。
 * 基础库 2.9.2 起 Page 支持 behaviors。
 */
const ui = require('../utils/dl-ui');

module.exports = Behavior({
  data: {
    dlTheme: 'light',
    dlThemeClass: 'theme-light',
    dlThemeStyle: '',
    dlt: ui.messages()
  },
  lifetimes: {
    attached() {
      this.dlSyncTheme();
      this._dlOffTheme = ui.onThemeChange(() => this.dlSyncTheme(true));
      this._dlOffLocale = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      if (this._dlOffTheme) this._dlOffTheme();
      if (this._dlOffLocale) this._dlOffLocale();
    }
  },
  pageLifetimes: {
    show() {
      this.dlSyncTheme(true);
    }
  },
  methods: {
    /** 同步主题；applyWindow 为 true 时顺便设置导航栏与窗口背景（只对页面生效） */
    dlSyncTheme(applyWindow) {
      const theme = ui.currentTheme();
      if (theme !== this.data.dlTheme || !this.data.dlThemeStyle) {
        this.setData({ dlTheme: theme, dlThemeClass: 'theme-' + theme, dlThemeStyle: ui.themeStyle(theme) });
        if (typeof this.onDlThemeChange === 'function') this.onDlThemeChange(theme);
      }
      if (applyWindow && this.route) ui.applyWindow(theme);
      return theme;
    }
  }
});
