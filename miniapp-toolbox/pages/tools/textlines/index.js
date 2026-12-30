// 文本去重 / 排序：按行处理
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

createPage({
  i18n: ['tl', 'tool_textlines'],
  navTitleKey: 'tools.textlines.name',
  data: {
    input: '',
    output: '',
    error: '',
    note: '',
    opts: { trim: true, removeEmpty: true, dedupe: true, ignoreCase: false, sort: 'none' },
    switches: [],
    sorts: []
  },

  // 选项名称随语言变化（onLoad 时 createPage 也会调用一次）
  onLangChange() {
    this.setData({
      switches: [
        { key: 'trim', name: t('tool_textlines.optTrim') },
        { key: 'removeEmpty', name: t('tool_textlines.optRemoveEmpty') },
        { key: 'dedupe', name: t('tool_textlines.optDedupe') },
        { key: 'ignoreCase', name: t('tool_textlines.optIgnoreCase') }
      ],
      sorts: [
        { key: 'none', name: t('tool_textlines.sortNone') },
        { key: 'asc', name: t('tool_textlines.sortAsc') },
        { key: 'desc', name: t('tool_textlines.sortDesc') }
      ]
    });
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('textlines'));
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  // 开关类选项
  onToggle(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ ['opts.' + key]: !this.data.opts[key] });
  },

  onPickSort(e) {
    this.setData({ 'opts.sort': e.currentTarget.dataset.key });
  },

  onRun() {
    const r = L.process(this.data.input, this.data.opts);
    if (!r.ok) {
      this.setData({ error: r.message, note: '', output: '' });
      return;
    }
    this.setData({
      error: '',
      output: r.text,
      note: t('tool_textlines.note', { before: r.before, after: r.after, removed: r.removed })
    });
  },

  onCopy() {
    if (!this.data.output) {
      this.$toast(t('tool_textlines.copyEmpty'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.data.output, t('common.copied')));
  },

  onClear() {
    this.setData({ input: '', output: '', error: '', note: '' });
  }
});
