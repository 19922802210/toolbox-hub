// 自定义组件的语言混入：给组件注入 data.t，并在切换语言时刷新（与页面的监听同一模式）
const i18n = require('./i18n');

function i18nBehavior(sections = []) {
  const def = {
    data: { t: i18n.dict(sections) },
    lifetimes: {
      attached() {
        this._langSync = () => this.setData({ t: i18n.dict(sections) });
        this._langSync();
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.langListeners) app.langListeners.push(this._langSync);
      },
      detached() {
        const app = typeof getApp === 'function' ? getApp() : null;
        if (app && app.langListeners) app.langListeners = app.langListeners.filter((fn) => fn !== this._langSync);
      }
    }
  };
  // Node 单测里没有全局 Behavior，直接返回定义
  return typeof Behavior === 'function' ? Behavior(def) : def;
}

module.exports = { i18nBehavior };
