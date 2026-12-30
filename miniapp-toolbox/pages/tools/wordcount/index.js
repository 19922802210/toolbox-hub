// 字数统计：输入即统计
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

createPage({
  i18n: ['tl', 'tool_wordcount'],
  navTitleKey: 'tools.wordcount.name',
  data: { input: '', rows: [], empty: true },

  onLangChange() {
    this.setData({ rows: L.rows(L.count(this.data.input)) });
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('wordcount'));
  },

  onInput(e) {
    const input = e.detail.value;
    this.setData({ input, rows: L.rows(L.count(input)), empty: !input });
  },

  // 复制统计摘要；没有内容时提示
  onCopy() {
    if (!this.data.input) {
      this.$toast(t('tool_wordcount.copyEmpty'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.toText(L.count(this.data.input)), t('tool_wordcount.copied')));
  },

  onClear() {
    this.setData({ input: '', rows: L.rows(L.count('')), empty: true });
  }
});
