/* global Component */
/**
 * 操作菜单（底部弹出）：页面放 <dl-menu id="dl-menu" />，
 *   const key = await this.selectComponent('#dl-menu').open({ title, items: [{ key, text, icon, danger, disabled, desc }] })
 * 选中返回 key，取消返回 null。接口与 dinglaoban-toolbox 的 dl-menu 一致（open / select / close 事件）。
 */
const ui = require('../../utils/dl-ui');

Component({
  properties: {
    title: { type: String, value: '' },
    items: { type: Array, value: [] },
    theme: { type: String, value: '' }
  },
  data: { visible: false, leaving: false, dlt: ui.messages() },
  lifetimes: {
    attached() {
      this._off = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      if (this._off) this._off();
      clearTimeout(this._t);
      this.finish(null);
    }
  },
  methods: {
    open(opts) {
      const o = opts || {};
      this.finish(null);
      clearTimeout(this._t);
      this.setData({ visible: true, leaving: false, title: o.title || '', items: o.items || [], dlt: ui.messages() });
      return new Promise((resolve) => {
        this._resolve = resolve;
      });
    },
    finish(key) {
      const r = this._resolve;
      this._resolve = null;
      if (r) r(key);
    },
    hide() {
      this.setData({ leaving: true });
      this._t = setTimeout(() => this.setData({ visible: false, leaving: false }), 220);
    },
    onSelect(e) {
      const item = this.data.items[e.currentTarget.dataset.index];
      if (!item || item.disabled) return;
      this.hide();
      this.triggerEvent('select', { key: item.key });
      this.finish(item.key);
    },
    onClose() {
      this.hide();
      this.triggerEvent('close');
      this.finish(null);
    },
    noop() {}
  }
});
