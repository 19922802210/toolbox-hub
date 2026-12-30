/* global Component */
/**
 * 错误状态：<dl-error title="巡检记录加载失败" desc="本机存储空间已满，先导出备份" code="E_QUOTA" bind:retry="onRetry" />
 * 接口与 dinglaoban-toolbox 的 dl-error 一致（icon / title / code / desc / retryText / showRetry / theme，事件 retry）。
 * type="offline" 用断网样式。重试按钮 1 秒内只响应一次。
 */
const ui = require('../../utils/dl-ui');

Component({
  properties: {
    type: { type: String, value: 'error' },
    icon: { type: String, value: '' },
    title: { type: String, value: '' },
    code: { type: String, value: '' },
    desc: { type: String, value: '' },
    retryText: { type: String, value: '' },
    showRetry: { type: Boolean, value: true },
    compact: { type: Boolean, value: false },
    theme: { type: String, value: '' }
  },
  data: { dlt: ui.messages() },
  lifetimes: {
    attached() {
      this._off = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      if (this._off) this._off();
    }
  },
  methods: {
    onRetry() {
      const now = Date.now();
      if (this._last && now - this._last < 1000) return;
      this._last = now;
      this.triggerEvent('retry');
    }
  }
});
