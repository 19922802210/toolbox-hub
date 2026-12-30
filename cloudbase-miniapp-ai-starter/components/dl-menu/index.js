// 底部操作菜单
const { i18nBehavior } = require('../../utils/i18n-behavior');

Component({
  behaviors: [i18nBehavior([])],
  properties: {
    title: { type: String, value: '' },
    items: { type: Array, value: [] },
    theme: { type: String, value: 'light' }
  },
  data: { visible: false },
  lifetimes: {
    detached() {
      this.finish(null);
    }
  },
  methods: {
    open({ title = '', items = [], theme = 'light' } = {}) {
      this.finish(null);
      this.setData({ visible: true, title, items, theme });
      return new Promise((resolve) => {
        this.resolver = resolve;
      });
    },
    finish(key) {
      const resolve = this.resolver;
      this.resolver = null;
      if (resolve) resolve(key);
    },
    onSelect(e) {
      const item = this.data.items[e.currentTarget.dataset.index];
      if (!item || item.disabled) return;
      this.setData({ visible: false });
      this.triggerEvent('select', { key: item.key });
      this.finish(item.key);
    },
    onClose() {
      this.setData({ visible: false });
      this.triggerEvent('close');
      this.finish(null);
    },
    noop() {}
  }
});
