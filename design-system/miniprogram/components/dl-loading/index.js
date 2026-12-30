/* global Component */
/**
 * 加载中：
 *   内联：<dl-loading show text="加载中" />
 *   遮罩：<dl-loading id="dl-loading" mode="overlay" />，在页面里 this.selectComponent('#dl-loading').open('保存中')，结束 close()
 * 接口与 dinglaoban-toolbox 的 dl-loading 一致（show / text / mode / theme，方法 open / close）。
 * 遮罩模式拦截点击和滑动，防止处理中重复操作；超过 10 秒自动补一句「仍在处理」。
 */
const ui = require('../../utils/dl-ui');

Component({
  properties: {
    show: { type: Boolean, value: false },
    text: { type: String, value: '' },
    mode: { type: String, value: 'inline' },
    theme: { type: String, value: '' }
  },
  data: { visible: false, label: '', slow: false, dlt: ui.messages() },
  observers: {
    'show, text': function (show, text) {
      this.setData({ visible: show, label: text });
      this.watchSlow(show);
    }
  },
  lifetimes: {
    attached() {
      this._off = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      clearTimeout(this._slow);
      if (this._off) this._off();
    }
  },
  methods: {
    open(text) {
      this.setData({ visible: true, label: text || ui.t('loading'), slow: false });
      this.watchSlow(true);
    },
    close() {
      this.setData({ visible: false, slow: false });
      this.watchSlow(false);
    },
    watchSlow(on) {
      clearTimeout(this._slow);
      if (on) this._slow = setTimeout(() => this.setData({ slow: true }), 10000);
    },
    noop() {}
  }
});
