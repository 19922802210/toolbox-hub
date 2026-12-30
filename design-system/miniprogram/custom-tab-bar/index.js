/* global Component, wx */
/**
 * 自定义 tabBar：外观在 components/dl-tabbar，这里只放列表和跳转。
 * 每个 tab 页在 onShow 里调用 ui.selectTab(this, 下标)（见 utils/dl-ui.js）。
 */
const ui = require('../utils/dl-ui');

const LIST = [
  { pagePath: '/pages/overview/index', text: '总览', textEn: 'Home', icon: 'home' },
  { pagePath: '/pages/components/index', text: '组件', textEn: 'Kit', icon: 'apps' },
  { pagePath: '/pages/states/index', text: '状态', textEn: 'States', icon: 'lightning', dot: true },
  { pagePath: '/pages/mine/index', text: '我的', textEn: 'Me', icon: 'user' }
];

Component({
  data: { selected: 0, list: [] },
  lifetimes: {
    attached() {
      this.sync();
      this._off = ui.onLocaleChange(() => this.sync());
    },
    detached() {
      if (this._off) this._off();
    }
  },
  methods: {
    sync() {
      const en = ui.getLocale() === 'en';
      this.setData({ list: LIST.map((it) => Object.assign({}, it, { text: en ? it.textEn : it.text })) });
    },
    onChange(e) {
      ui.haptic();
      wx.switchTab({ url: e.detail.item.pagePath });
    },
    onReselect() {
      wx.pageScrollTo({ scrollTop: 0, duration: 300 });
    }
  }
});
