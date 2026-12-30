// 进制转换：选原进制、输入数字，实时给出 2 / 8 / 10 / 16 / 36 进制，支持大整数和负数
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

createPage({
  i18n: ['tl', 'tool_radix'],
  navTitleKey: 'tools.radix.name',
  data: {
    from: 10,
    input: '',
    upper: true,
    bases: [],
    placeholder: '',
    rows: [],
    bitsText: '',
    error: ''
  },

  onLoad() {
    this.res = null;
    storage.pushRecent(tools.recentEntry('radix'));
  },

  onLangChange() {
    this.setData({
      bases: L.BASES.map((b) => ({ base: b, name: t('tool_radix.b' + b) })),
      placeholder: t('tool_radix.ph' + this.data.from)
    });
    this.calc();
  },

  onPickFrom(e) {
    const from = Number(e.currentTarget.dataset.base);
    this.setData({ from, placeholder: t('tool_radix.ph' + from) });
    this.calc();
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
    this.calc();
  },

  onToggleUpper() {
    this.setData({ upper: !this.data.upper });
    this.calc();
  },

  calc() {
    const { input, from, upper } = this.data;
    if (!String(input || '').trim()) {
      this.res = null;
      this.setData({ rows: [], bitsText: '', error: '' });
      return;
    }
    const r = L.convert(input, from, { upper });
    if (!r.ok) {
      this.res = null;
      this.setData({ rows: [], bitsText: '', error: r.message });
      return;
    }
    this.res = r;
    this.setData({
      rows: L.resultRows(r),
      bitsText: t(r.negative ? 'tool_radix.bitsNeg' : 'tool_radix.bits', { n: r.bits }),
      error: ''
    });
  },

  onCopyRow(e) {
    const value = e.currentTarget.dataset.value;
    if (!value) {
      this.$toast(t('tool_radix.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(value, t('common.copied')));
  },

  onCopy() {
    if (!this.res) {
      this.$toast(t('tool_radix.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.copyAll(this.res), t('common.copied')));
  },

  onClear() {
    this.res = null;
    this.setData({ input: '', rows: [], bitsText: '', error: '' });
  }
});
