/* global Component */
/**
 * 确认框：页面放 <dl-dialog id="dl-dialog" />，
 *   const ok = await this.selectComponent('#dl-dialog').open({ title, content, confirmText, cancelText, danger, icon, alert })
 * 危险操作（清空、删除、覆盖导入）传 danger: true：红色按钮，点遮罩视为取消。alert: true 只有一个按钮。
 * 也可以用 utils/dl-ui.js 的 confirm(page, opts)，页面里没有本组件时退回 wx.showModal。
 */
const ui = require('../../utils/dl-ui');

Component({
  data: { visible: false, leaving: false, o: {}, dlt: ui.messages() },
  lifetimes: {
    detached() {
      clearTimeout(this._t);
      this.finish(false);
    }
  },
  methods: {
    open(opts) {
      const o = Object.assign(
        { title: '', content: '', confirmText: '', cancelText: '', danger: false, icon: '', alert: false },
        opts || {}
      );
      if (!o.content && o.message) o.content = o.message;
      if (!o.icon) o.icon = o.danger ? 'warning' : 'info';
      this.finish(false);
      clearTimeout(this._t);
      this.setData({ visible: true, leaving: false, o, dlt: ui.messages() });
      return new Promise((resolve) => {
        this._resolve = resolve;
      });
    },
    finish(v) {
      const r = this._resolve;
      this._resolve = null;
      if (r) r(v);
    },
    close(v) {
      this.setData({ leaving: true });
      this._t = setTimeout(() => this.setData({ visible: false, leaving: false }), 180);
      this.finish(v);
    },
    onOk() {
      this.close(true);
    },
    onCancel() {
      this.close(false);
    },
    noop() {}
  }
});
