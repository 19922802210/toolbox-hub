/* global Component */
/**
 * 底部面板：<dl-sheet show="{{open}}" title="筛选" bind:close="onClose">…内容…</dl-sheet>
 * 点遮罩或右上角关闭都会触发 close；由页面把 show 设回 false（受控）。mask-closable="{{false}}" 时点遮罩不关。
 * 关闭时先播放下滑动画再卸载。大屏上限宽居中。
 */
const ui = require('../../utils/dl-ui');

Component({
  options: { multipleSlots: true },
  properties: {
    show: { type: Boolean, value: false },
    title: { type: String, value: '' },
    closable: { type: Boolean, value: true },
    maskClosable: { type: Boolean, value: true }
  },
  data: { mounted: false, leaving: false, dlt: ui.messages() },
  observers: {
    show(v) {
      clearTimeout(this._t);
      if (v) this.setData({ mounted: true, leaving: false });
      else if (this.data.mounted) {
        this.setData({ leaving: true });
        this._t = setTimeout(() => this.setData({ mounted: false, leaving: false }), 240);
      }
    }
  },
  lifetimes: {
    attached() {
      this._offLocale = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      clearTimeout(this._t);
      if (this._offLocale) this._offLocale();
    }
  },
  methods: {
    onMask() {
      if (this.data.maskClosable) this.triggerEvent('close', { from: 'mask' });
    },
    onClose() {
      this.triggerEvent('close', { from: 'button' });
    },
    noop() {}
  }
});
