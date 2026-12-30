// 空状态
const { i18nBehavior } = require('../../utils/i18n-behavior');

Component({
  behaviors: [i18nBehavior([])],
  properties: {
    icon: { type: String, value: 'inbox' },
    title: { type: String, value: '' },
    desc: { type: String, value: '' },
    actionText: { type: String, value: '' },
    theme: { type: String, value: 'light' }
  },
  methods: {
    onAction() {
      this.triggerEvent('action');
    }
  }
});
