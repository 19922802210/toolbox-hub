// 人民币大写：输入金额，实时给出大写、千分位和 ¥ 金额写法，每一行都能单独复制
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

// 示例：前三个来自《正确填写票据和结算凭证的基本规定》里的例子
const EXAMPLES = ['1680.32', '107000.53', '325.04', '100010000'];

createPage({
  i18n: ['tl', 'tool_rmb'],
  navTitleKey: 'tools.rmb.name',
  data: {
    input: '',
    negative: false,
    prefix: false,
    examples: EXAMPLES,
    rows: [],
    upperError: '',
    error: ''
  },

  onLoad() {
    this.result = null;
    storage.pushRecent(tools.recentEntry('rmb'));
  },

  // 切换语言：结果行的标签重新取词
  onLangChange() {
    this.calc();
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
    this.calc();
  },

  // 数字键盘没有负号，用开关表示负数
  onToggleSign() {
    this.setData({ negative: !this.data.negative });
    this.calc();
  },

  onTogglePrefix() {
    this.setData({ prefix: !this.data.prefix });
    this.calc();
  },

  onExample(e) {
    this.setData({ input: e.currentTarget.dataset.value, negative: false });
    this.calc();
  },

  calc() {
    const { input, negative, prefix } = this.data;
    if (!String(input || '').trim()) {
      this.result = null;
      this.setData({ rows: [], upperError: '', error: '' });
      return;
    }
    const text = negative && !/^\s*[-−]/.test(input) ? '-' + input : input;
    const r = L.analyze(text, { prefix });
    if (!r.ok) {
      this.result = null;
      this.setData({ rows: [], upperError: '', error: r.message });
      return;
    }
    this.result = r;
    const rows = [];
    if (r.upper) rows.push({ key: 'upper', label: t('tool_rmb.upperLabel'), value: r.upper, big: true });
    rows.push({ key: 'grouped', label: t('tool_rmb.groupedLabel'), value: r.grouped, big: false });
    if (r.money) rows.push({ key: 'money', label: t('tool_rmb.moneyLabel'), value: r.money, big: false });
    this.setData({ rows, upperError: r.upperError, error: '' });
  },

  onCopyRow(e) {
    const value = e.currentTarget.dataset.value;
    if (!value) {
      this.$toast(t('tool_rmb.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(value, t('common.copied')));
  },

  onCopy() {
    if (!this.result) {
      this.$toast(t('tool_rmb.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.toText(this.result), t('common.copied')));
  },

  onClear() {
    this.result = null;
    this.setData({ input: '', negative: false, rows: [], upperError: '', error: '' });
  }
});
