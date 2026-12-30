// 错误状态
const { i18nBehavior } = require('../../utils/i18n-behavior');

Component({
  behaviors: [i18nBehavior([])],
  properties: {
    icon: { type: String, value: 'alert' },
    title: { type: String, value: '' },
    code: { type: String, value: '' },
    desc: { type: String, value: '' },
    retryText: { type: String, value: '' },
    showRetry: { type: Boolean, value: true },
    theme: { type: String, value: 'light' }
  },
  methods: {
    onRetry() {
      this.triggerEvent('retry');
    }
  }
});
