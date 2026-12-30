// 时间戳转换：时间戳 <-> 日期时间，含「现在」
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

createPage({
  i18n: ['tl', 'tool_timestamp'],
  navTitleKey: 'tools.timestamp.name',
  data: {
    tsInput: '',
    tsError: '',
    tsRows: [],
    dtInput: '',
    dtError: '',
    dtRows: []
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('timestamp'));
  },

  // 时间戳输入：实时转换，空输入不报错只清空结果
  onTsInput(e) {
    this.convertTs(e.detail.value);
  },

  convertTs(text) {
    if (!String(text).trim()) {
      this.setData({ tsInput: text, tsError: '', tsRows: [] });
      return;
    }
    const r = L.parseTimestamp(text);
    if (!r.ok) {
      this.setData({ tsInput: text, tsError: r.message, tsRows: [] });
      return;
    }
    const d = L.describe(r.ms);
    this.setData({
      tsInput: text,
      tsError: '',
      tsRows: [
        {
          label: t('tool_timestamp.recognized'),
          value: r.unit === 's' ? t('tool_timestamp.unitSec') : t('tool_timestamp.unitMs'),
          copyable: false
        },
        { label: t('tool_timestamp.local'), value: d.local, copyable: true },
        { label: t('tool_timestamp.utc'), value: d.utc, copyable: true },
        { label: t('tool_timestamp.unitSec'), value: d.seconds, copyable: true },
        { label: t('tool_timestamp.unitMs'), value: d.milliseconds, copyable: true }
      ]
    });
  },

  // 「现在」：当前时间的毫秒时间戳，同时填到日期框
  onNowTs() {
    const now = Date.now();
    this.convertTs(String(now));
    this.convertDt(L.formatLocal(now));
  },

  onDtInput(e) {
    this.convertDt(e.detail.value);
  },

  convertDt(text) {
    if (!String(text).trim()) {
      this.setData({ dtInput: text, dtError: '', dtRows: [] });
      return;
    }
    const r = L.parseDateTime(text);
    if (!r.ok) {
      this.setData({ dtInput: text, dtError: r.message, dtRows: [] });
      return;
    }
    this.setData({
      dtInput: text,
      dtError: '',
      dtRows: [
        { label: t('tool_timestamp.unitSec'), value: String(Math.floor(r.ms / 1000)), copyable: true },
        { label: t('tool_timestamp.unitMs'), value: String(r.ms), copyable: true }
      ]
    });
  },

  onClear() {
    this.setData({ tsInput: '', tsError: '', tsRows: [], dtInput: '', dtError: '', dtRows: [] });
  },

  // 复制某一行的值
  onCopyRow(e) {
    const value = e.currentTarget.dataset.value;
    if (!value) return undefined;
    return this.$lock('copy', () => this.$copy(value, t('common.copied')));
  }
});
