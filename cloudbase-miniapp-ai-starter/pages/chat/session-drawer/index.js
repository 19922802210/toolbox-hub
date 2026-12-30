// 会话抽屉：只负责展示和抛事件，重命名/删除的确认由页面处理
const { i18nBehavior } = require('../../../utils/i18n-behavior');

Component({
  behaviors: [i18nBehavior(['chat'])],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    visible: { type: Boolean, value: false },
    sessions: { type: Array, value: [] },
    theme: { type: String, value: 'light' }
  },
  methods: {
    onClose() {
      this.triggerEvent('close');
    },
    onCreate() {
      this.triggerEvent('create');
    },
    onSelect(e) {
      this.triggerEvent('select', { id: e.currentTarget.dataset.id });
    },
    onRename(e) {
      this.triggerEvent('rename', { id: e.currentTarget.dataset.id });
    },
    onRemove(e) {
      this.triggerEvent('remove', { id: e.currentTarget.dataset.id });
    },
    onLongPress(e) {
      this.triggerEvent('itemmenu', { id: e.currentTarget.dataset.id });
    },
    noop() {}
  }
});
