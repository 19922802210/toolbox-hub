/* global App */
// 设计系统示例小程序：不连云开发，全部是示例数据（演示模式常开）
// Design system demo app: no CloudBase calls, sample data only (demo mode is always on).
const ui = require('./utils/dl-ui');
const lang = require('./data/lang');

App({
  globalData: { demo: true },
  onLaunch() {
    // 语言：用户在「我的 → 语言」里选过就用保存的，否则跟随微信语言（只读，不写存储）；页面文案和组件内置文案一起切
    ui.setLocale(lang.savedLang());
  }
});
