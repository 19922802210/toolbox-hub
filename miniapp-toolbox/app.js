// 应用入口：初始化云开发（演示模式除外）、管理主题
const theme = require('./utils/theme');
const { storage } = require('./utils/storage');
const config = require('./utils/config');
const demoService = require('./services/demo');
const i18n = require('./utils/i18n');
const cloudSync = require('./services/cloud-sync');

App({
  globalData: {
    envId: config.getEnvId(), // 演示模式下为空串
    demo: config.isDemo(),
    version: '0.1.0',
    theme: 'light',
    pendingPrompt: null // {target:'chat'|'image', text}：首页/收藏写入，目标页 onShow 读取后清空
  },
  themeListeners: [],
  langListeners: [], // 页面和组件注册，切换语言时统一通知

  onLaunch() {
    // 先确定界面语言（设置里的偏好，默认跟随系统），后面的文案都依赖它
    i18n.setLang(storage.getSettings().lang);
    // 演示模式不调用 wx.cloud.init
    if (!this.globalData.demo && wx.cloud) wx.cloud.init({ env: this.globalData.envId, traceUser: true });
    // 演示模式首次启动：预置示例会话和示例图片（已有数据时不会覆盖）
    if (this.globalData.demo) {
      try {
        demoService.seed(storage, i18n.getLang());
      } catch (e) {
        /* 预置失败不影响使用 */
      }
    }
    this.refreshTheme();
    if (wx.onThemeChange) wx.onThemeChange(() => this.refreshTheme());
  },

  // 云同步（二期，实验）：只有用户开启后才会自动同步；未开启时只读一次本地状态，不调用云端
  onShow() {
    cloudSync.maybeAutoSync('app-show');
  },

  onHide() {
    cloudSync.maybeAutoSync('app-hide');
  },

  // 按设置重新计算主题并通知所有页面
  refreshTheme() {
    const next = theme.resolve(storage.getSettings().theme, theme.systemTheme());
    this.globalData.theme = next;
    this.themeListeners.forEach((fn) => fn(next));
    return next;
  },

  // 按设置重新计算语言并通知所有页面、组件和 tabBar（导入备份后也要调用）
  refreshLang() {
    i18n.setLang(storage.getSettings().lang);
    this.langListeners.slice().forEach((fn) => fn(i18n.getLang()));
    return i18n.getLang();
  },

  // pref: 'auto' | 'zh' | 'en'，保存后立即生效
  setLang(pref) {
    const res = storage.patchSettings({ lang: i18n.normalizePref(pref) });
    this.refreshLang();
    return res;
  },

  // pref: 'system' | 'light' | 'dark'
  setTheme(pref) {
    const res = storage.patchSettings({ theme: pref });
    const next = this.refreshTheme();
    theme.apply(next);
    return res;
  }
});
