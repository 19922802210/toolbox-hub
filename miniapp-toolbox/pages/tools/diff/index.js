// 文本对比：按行比较原文和新文本，新增 / 删除 / 不变分色显示，统计变化行数
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

const AUTO_FOLD = 80; // 结果超过这么多行时默认只看差异

createPage({
  i18n: ['tl', 'tool_diff'],
  navTitleKey: 'tools.diff.name',
  data: {
    a: '',
    b: '',
    opts: { ignoreSpace: false, ignoreCase: false },
    switches: [],
    error: '',
    done: false,
    onlyChanges: false,
    stats: { added: 0, removed: 0, same: 0 },
    identical: false,
    approx: false,
    rows: [],
    more: 0,
    moreText: ''
  },

  onLoad() {
    this.res = null;
    storage.pushRecent(tools.recentEntry('diff'));
  },

  onLangChange() {
    this.setData({
      switches: [
        { key: 'ignoreSpace', name: t('tool_diff.ignoreSpace') },
        { key: 'ignoreCase', name: t('tool_diff.ignoreCase') }
      ]
    });
    if (this.res) this.render();
  },

  onInputA(e) {
    this.setData({ a: e.detail.value });
  },

  onInputB(e) {
    this.setData({ b: e.detail.value });
  },

  onToggle(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ ['opts.' + key]: !this.data.opts[key] });
    if (this.res) this.run();
  },

  onRun() {
    return this.$lock('run', async () => this.run());
  },

  run() {
    const r = L.diffLines(this.data.a, this.data.b, this.data.opts);
    if (!r.ok) {
      this.res = null;
      this.setData({ error: r.message, done: false, rows: [] });
      return;
    }
    this.res = r;
    this.setData({ error: '', done: true, onlyChanges: r.rows.length > AUTO_FOLD });
    this.render();
  },

  render() {
    const r = this.res;
    const view = L.viewRows(r.rows, { onlyChanges: this.data.onlyChanges && !r.identical });
    this.setData({
      stats: r.stats,
      identical: r.identical,
      approx: r.approx,
      rows: view.list,
      more: view.more,
      moreText: view.more ? t('tool_diff.more', { n: view.more }) : ''
    });
  },

  onToggleOnly() {
    this.setData({ onlyChanges: !this.data.onlyChanges });
    if (this.res) this.render();
  },

  // 交换原文和新文本
  onSwap() {
    this.setData({ a: this.data.b, b: this.data.a });
    if (this.res) this.run();
  },

  onCopy() {
    if (!this.res) {
      this.$toast(t('tool_diff.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.toText(this.res), t('common.copied')));
  },

  onCopyStats() {
    if (!this.res) {
      this.$toast(t('tool_diff.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.statsText(this.res.stats), t('common.copied')));
  },

  onClear() {
    this.res = null;
    this.setData({ a: '', b: '', error: '', done: false, rows: [], more: 0, moreText: '' });
  }
});
