// 演示模式提示条：仅演示模式显示，点击进入配置说明页。文案在 locales 的 demoUi 分区，随界面语言切换
const { i18nBehavior } = require('../../utils/i18n-behavior');

Component({
  behaviors: [i18nBehavior(['demoUi'])],
  properties: {
    theme: { type: String, value: 'light' }
  },
  data: { show: false },
  lifetimes: {
    attached() {
      const app = getApp();
      const isDemo = !!(app && app.globalData && app.globalData.demo);
      this.setData({ show: isDemo });
    }
  },
  methods: {
    onTap() {
      wx.navigateTo({ url: '/pages/setup/index' });
    }
  }
});
