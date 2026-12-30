/* global App, wx */
// 设计系统示例小程序：不连云开发，全部是示例数据（演示模式常开）
const ui = require('./utils/dl-ui');

App({
  globalData: { demo: true },
  onLaunch() {
    // 组件内置文案跟随系统语言；「我的」页可以手动切换
    try {
      const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : wx.getSystemInfoSync();
      ui.setLocale(info && String(info.language || '').startsWith('en') ? 'en' : 'zh');
    } catch (e) {
      ui.setLocale('zh');
    }
  }
});
