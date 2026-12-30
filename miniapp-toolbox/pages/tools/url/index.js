// URL 编解码：编码 / 解码
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

createPage({
  i18n: ['tl', 'tool_url'],
  navTitleKey: 'tools.url.name',
  data: {
    input: '',
    output: '',
    error: '',
    mode: 'component', // 仅 URL 页使用：component 分量模式 / full 整串模式
    modes: []
  },

  onLangChange() {
    this.setData({
      modes: [
        { id: 'component', name: t('tool_url.modeComponent') },
        { id: 'full', name: t('tool_url.modeFull') }
      ]
    });
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('url'));
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  onPickMode(e) {
    this.setData({ mode: e.currentTarget.dataset.id });
  },

  // 执行：action 为 encode / decode
  run(action) {
    const r = L.run(this.data.input, action, this.data.mode);
    if (!r.ok) {
      this.setData({ error: r.message, output: '' });
      return;
    }
    this.setData({ error: '', output: r.text });
  },

  onEncode() {
    this.run('encode');
  },
  onDecode() {
    this.run('decode');
  },

  // 把结果放回输入框，方便反向验证
  onUseOutput() {
    if (!this.data.output) {
      this.$toast(t('tool_url.noResult'), 'warn');
      return;
    }
    this.setData({ input: this.data.output, output: '' });
  },

  onCopy() {
    if (!this.data.output) {
      this.$toast(t('tool_url.copyEmpty'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.data.output, t('common.copied')));
  },

  onClear() {
    this.setData({ input: '', output: '', error: '' });
  }
});
