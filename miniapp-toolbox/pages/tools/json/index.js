// JSON 格式化 / 压缩 / 校验
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

createPage({
  i18n: ['tl', 'tool_json'],
  navTitleKey: 'tools.json.name',
  data: {
    input: '',
    output: '',
    indent: 2,
    error: '',
    note: ''
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('json'));
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  onPickIndent(e) {
    this.setData({ indent: Number(e.currentTarget.dataset.n) });
  },

  // 统一执行：mode 为 format / minify / check
  run(mode) {
    const r = L.run(this.data.input, mode, this.data.indent);
    if (!r.ok) {
      this.setData({ error: r.message, note: '', output: '' });
      return;
    }
    this.setData({ error: '', note: r.message, output: r.text });
  },

  onFormat() {
    this.run('format');
  },
  onMinify() {
    this.run('minify');
  },
  onCheck() {
    this.run('check');
  },

  // 把结果放回输入框，方便连续处理
  onUseOutput() {
    if (!this.data.output) {
      this.$toast(t('tool_json.noResult'), 'warn');
      return;
    }
    this.setData({ input: this.data.output });
  },

  onCopy() {
    if (!this.data.output) {
      this.$toast(t('tool_json.copyEmpty'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.data.output, t('common.copied')));
  },

  onClear() {
    this.setData({ input: '', output: '', error: '', note: '' });
  }
});
