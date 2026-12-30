/* global Component, wx, getApp */
/**
 * 演示模式提示条：<dl-demo-banner url="/pages/setup/index" />
 * show 不填时读 getApp().globalData.demo；填了 url 或 action-text 才显示右侧入口（不留点了没反应的入口）。
 * 兼容 dinglaoban-toolbox 的 demo-banner（同样按 globalData.demo 自动显示）。
 */
const ui = require('../../utils/dl-ui');

function resolveShow(v) {
  if (v === 'auto' || v === '' || v === null || v === undefined) {
    const app = typeof getApp === 'function' ? getApp() : null;
    return !!(app && app.globalData && app.globalData.demo);
  }
  return !!v && v !== 'false';
}

Component({
  properties: {
    show: { type: null, value: 'auto' },
    title: { type: String, value: '' },
    text: { type: String, value: '' },
    actionText: { type: String, value: '' },
    url: { type: String, value: '' },
    theme: { type: String, value: '' }
  },
  data: { visible: false, dlt: ui.messages() },
  observers: {
    show(v) {
      this.setData({ visible: resolveShow(v) });
    }
  },
  lifetimes: {
    attached() {
      this.setData({ visible: resolveShow(this.data.show) });
      this._off = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      if (this._off) this._off();
    }
  },
  methods: {
    onAction() {
      this.triggerEvent('action');
      const url = this.data.url;
      if (url) wx.navigateTo({ url, fail: () => wx.switchTab({ url, fail() {} }) });
    }
  }
});
