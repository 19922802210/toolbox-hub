// 自定义 tabBar
const guard = require('../utils/guard');
const i18n = require('../utils/i18n');

// 底部标签：文案按界面语言取词，切换语言时刷新
const tabList = () => [
  { path: '/pages/home/index', text: i18n.t('common.tabHome'), icon: 'home' },
  { path: '/pages/chat/index', text: i18n.t('common.tabChat'), icon: 'chat' },
  { path: '/pages/image/index', text: i18n.t('common.tabImage'), icon: 'image' },
  { path: '/pages/tools/index', text: i18n.t('common.tabTools'), icon: 'toolbox' },
  { path: '/pages/mine/index', text: i18n.t('common.tabMine'), icon: 'user' }
];

Component({
  data: {
    selected: 0,
    theme: 'light',
    list: tabList()
  },
  lifetimes: {
    attached() {
      this.go = guard.throttle((url) => wx.switchTab({ url }), 200);
      const app = getApp();
      this.setData({ theme: app.globalData.theme, list: tabList() });
      this.listener = (theme) => this.setData({ theme });
      app.themeListeners.push(this.listener);
      // 切换语言后立即刷新标签文字
      this.langListener = () => this.setData({ list: tabList() });
      if (app.langListeners) app.langListeners.push(this.langListener);
    },
    detached() {
      const app = getApp();
      app.themeListeners = app.themeListeners.filter((fn) => fn !== this.listener);
      if (app.langListeners) app.langListeners = app.langListeners.filter((fn) => fn !== this.langListener);
    }
  },
  methods: {
    onTap(e) {
      this.go(e.currentTarget.dataset.path);
    }
  }
});
