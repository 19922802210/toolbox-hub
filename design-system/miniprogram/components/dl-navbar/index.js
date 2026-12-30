/* global Component, wx, getCurrentPages */
/**
 * 自定义导航栏（页面 json 设 "navigationStyle": "custom"）：
 *   <dl-navbar title="详情" />                         返回按钮自动判断（页面栈大于 1 时显示）
 *   <dl-navbar title="详情" background="transparent" scroll-top="{{scrollTop}}" />   头图页：滚动后变成毛玻璃底
 *
 * 高度按胶囊按钮对齐：导航内容高 = (胶囊 top - 状态栏高) * 2 + 胶囊高；标题在胶囊左侧的区域里居中。
 * background：page（默认，跟页面同色）/ card / glass（毛玻璃）/ transparent（透明，配合 scroll-top 渐变）/ 任意 CSS 颜色
 * home-url：栈里只有当前页且不是首页时显示「首页」按钮，点了 reLaunch 到这里；不填就不显示。
 * 事件：back（返回前触发；custom-back 为 true 时不自动返回，由页面处理）
 */
const ui = require('../../utils/dl-ui');

const MODES = ['page', 'card', 'glass', 'transparent'];

Component({
  options: { multipleSlots: true },
  properties: {
    title: { type: String, value: '' },
    back: { type: null, value: 'auto' },
    customBack: { type: Boolean, value: false },
    homeUrl: { type: String, value: '' },
    background: { type: String, value: 'page' },
    color: { type: String, value: '' },
    fixed: { type: Boolean, value: true },
    placeholder: { type: Boolean, value: true },
    scrollTop: { type: Number, value: 0 },
    fadeAt: { type: Number, value: 64 },
    loading: { type: Boolean, value: false },
    border: { type: Boolean, value: false }
  },
  data: {
    statusBar: 20,
    navH: 44,
    side: 96,
    showBack: false,
    showHome: false,
    mode: 'page',
    bgStyle: '',
    solid: true,
    dlt: ui.messages()
  },
  lifetimes: {
    detached() {
      if (this._offLocale) this._offLocale();
    },
    attached() {
      this._offLocale = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
      let win;
      try {
        win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      } catch (e) {
        win = {};
      }
      const statusBar = win.statusBarHeight || 20;
      let navH = 44;
      let side = 96;
      try {
        const cap = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
        if (cap && cap.height && cap.top >= statusBar) {
          navH = (cap.top - statusBar) * 2 + cap.height;
          side = (win.windowWidth || 375) - cap.left + 8;
        }
      } catch (e) {
        /* 取不到胶囊位置时用默认值 */
      }
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
      const auto = pages.length > 1;
      const back = this.data.back;
      const showBack = back === 'auto' || back === '' || back === null ? auto : !!back && back !== 'false';
      const cur = pages[pages.length - 1];
      const route = cur ? '/' + cur.route : '';
      const showHome = !showBack && !!this.data.homeUrl && this.data.homeUrl.split('?')[0] !== route;
      this.setData({ statusBar, navH, side, showBack, showHome });
    }
  },
  observers: {
    'background, scrollTop, fadeAt, color': function (background, scrollTop, fadeAt, color) {
      const mode = MODES.includes(background) ? background : 'custom';
      const solid = mode !== 'transparent' || scrollTop > fadeAt;
      let bgStyle = mode === 'custom' ? `background:${background};` : '';
      if (color) bgStyle += `color:${color};`;
      this.setData({ mode, solid, bgStyle });
    }
  },
  methods: {
    onBack() {
      this.triggerEvent('back');
      if (this.data.customBack) return;
      wx.navigateBack({
        fail: () => {
          if (this.data.homeUrl) wx.reLaunch({ url: this.data.homeUrl });
        }
      });
    },
    onHome() {
      wx.reLaunch({ url: this.data.homeUrl });
    }
  }
});
