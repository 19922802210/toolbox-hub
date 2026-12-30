/* global Component */
/** 搜索框：<dl-search value="{{kw}}" placeholder="搜索工具" bind:input="onKw" bind:confirm="onSearch" /> */
Component({
  properties: {
    value: { type: String, value: '' },
    placeholder: { type: String, value: '搜索' },
    focus: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false }
  },
  data: { inner: '' },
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
