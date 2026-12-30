/* global Component, wx */
/**
 * 自定义 tabBar：外观在 components/dl-tabbar，这里只放列表和跳转。
 * 每个 tab 页在 onShow 里调用 ui.selectTab(this, 下标)（见 utils/dl-ui.js）。
 */
const ui = require('../utils/dl-ui');

// newKey：这个 tab 还没打开过时显示红点（打开一次后记在本地存储里，红点消失）
const LIST = [
  { pagePath: '/pages/overview/index', text: '总览', textEn: 'Home', icon: 'home' },
  { pagePath: '/pages/components/index', text: '组件', textEn: 'Kit', icon: 'apps' },
  { pagePath: '/pages/states/index', text: '状态', textEn: 'States', icon: 'lightning', newKey: 'dl-demo-seen-states' },
  { pagePath: '/pages/mine/index', text: '我的', textEn: 'Me', icon: 'user' }
];

function seen(key) {
  try {
    return !!wx.getStorageSync(key);
  } catch (e) {
    return true;
  }
}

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
  // 每个 tab 页有自己的 tabBar 实例，页面重新显示时刷新红点
  pageLifetimes: {
    show() {
      this.sync();
    }
  },
  methods: {
    sync() {
      const en = ui.getLocale() === 'en';
      this.setData({
        list: LIST.map((it) =>
          Object.assign({}, it, { text: en ? it.textEn : it.text, dot: !!it.newKey && !seen(it.newKey) })
        )
      });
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
