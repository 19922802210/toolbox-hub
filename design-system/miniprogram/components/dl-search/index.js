/* global Component */
/** 搜索框：<dl-search value="{{kw}}" placeholder="搜索工具" bind:input="onKw" bind:confirm="onSearch" />（不填 placeholder 时用内置的「搜索 / Search」） */
const ui = require('../../utils/dl-ui');

Component({
  properties: {
    value: { type: String, value: '' },
    placeholder: { type: String, value: '' },
    focus: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false }
  },
  data: { inner: '', dlt: ui.messages() },
  lifetimes: {
    attached() {
      this._offLocale = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      if (this._offLocale) this._offLocale();
    }
  },
  observers: {
    value(v) {
      if (v !== this.data.inner) this.setData({ inner: v });
    }
  },
  methods: {
    onInput(e) {
      this.setData({ inner: e.detail.value });
      this.triggerEvent('input', { value: e.detail.value });
    },
    onConfirm(e) {
      this.triggerEvent('confirm', { value: e.detail.value });
    },
    onClear() {
      this.setData({ inner: '' });
      this.triggerEvent('input', { value: '' });
      this.triggerEvent('clear', {});
    }
  }
});
