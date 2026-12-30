// 大小写与命名风格转换
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

createPage({
  i18n: ['tl', 'tool_case'],
  navTitleKey: 'tools.case.name',
  data: { input: '', output: '', error: '', mode: 'upper', modes: [] },

  onLangChange() {
    this.setData({ modes: L.modeRows() });
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('case'));
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  // 选择转换方式后，如果已有输入就立即转换
  onPickMode(e) {
    this.setData({ mode: e.currentTarget.dataset.id });
    if (this.data.input.trim()) this.onRun();
  },

  onRun() {
    const r = L.convert(this.data.input, this.data.mode);
    if (!r.ok) {
      this.setData({ error: r.message, output: '' });
      return;
    }
    this.setData({ error: '', output: r.text });
  },

  onCopy() {
    if (!this.data.output) {
      this.$toast(t('tool_case.copyEmpty'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.data.output, t('common.copied')));
  },

  onClear() {
    this.setData({ input: '', output: '', error: '' });
  }
});
