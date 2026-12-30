/* global Behavior, wx */
/**
 * 示例小程序自己的语言行为（不属于组件库，sync.js 不会复制它）。
 * Demo-app-only language behavior (not part of the kit; sync.js does not copy it).
 *
 *   Page({ behaviors: [dlTheme, demoLang], data: { i18n: 'overview' }, onLangChange(lang, L) { … } })
 *   WXML 里用 {{L.xxx}}，公共文案用 {{L.common.xxx}}。
 *
 * 当前语言以 utils/dl-ui.js 的 getLocale() 为准：「我的 → 语言」切换时页面文案和组件内置文案一起换。
 * 原生导航栏的标题在页面显示时按当前语言设置（文案里的 navTitle）。
 */
const ui = require('../utils/dl-ui');
const i18n = require('../data/i18n');

module.exports = Behavior({
  data: { lang: 'zh', L: {} },
  lifetimes: {
    attached() {
      this.demoApplyLang();
      this._offDemoLang = ui.onLocaleChange(() => this.demoApplyLang());
    },
    detached() {
      if (this._offDemoLang) this._offDemoLang();
    }
  },
  pageLifetimes: {
    show() {
      this.demoApplyLang();
      const title = this.data.L && this.data.L.navTitle;
      if (title && wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title, fail() {} });
    }
  },
  methods: {
    demoApplyLang() {
      const lang = i18n.normalize(ui.getLocale());
      if (lang === this._demoLang) return;
      this._demoLang = lang;
      const L = i18n.strings(lang, this.data.i18n);
      this.setData({ lang, L });
      if (typeof this.onLangChange === 'function') this.onLangChange(lang, L);
    }
  }
});
