// 日期间隔：两个日期之间的天数、周数、月年差、工作日
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

const pad = (n) => String(n).padStart(2, '0');
// 今天（本地日期）YYYY-MM-DD
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

createPage({
  i18n: ['tl', 'tool_datediff'],
  navTitleKey: 'tools.datediff.name',
  data: {
    start: '',
    end: '',
    includeEnd: false,
    rows: [],
    text: '',
    error: '',
    reversedNote: ''
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('datediff'));
  },

  // 切换语言：结果行按当前语言重算（onLoad 时 createPage 也会调用一次，此时没有日期，什么都不做）
  onLangChange() {
    this.calc();
  },

  onPickStart(e) {
    this.setData({ start: e.detail.value });
    this.calc();
  },

  onPickEnd(e) {
    this.setData({ end: e.detail.value });
    this.calc();
  },

  // 快捷：把开始日期设为今天
  onStartToday() {
    this.setData({ start: today() });
    this.calc();
  },

  onEndToday() {
    this.setData({ end: today() });
    this.calc();
  },

  onToggleEnd() {
    this.setData({ includeEnd: !this.data.includeEnd });
    this.calc();
  },

  // 两个日期都选好后自动计算
  calc() {
    const { start, end, includeEnd } = this.data;
    if (!start || !end) {
      this.setData({ rows: [], text: '', error: '', reversedNote: '' });
      return;
    }
    const r = L.diff(start, end, { includeEnd });
    if (!r.ok) {
      this.setData({ rows: [], text: '', error: r.message, reversedNote: '' });
      return;
    }
    this.setData({
      error: '',
      reversedNote: r.reversed ? t('tool_datediff.reversed') : '',
      text: L.toText(r, start, end),
      rows: [
        { label: t('tool_datediff.days'), value: t('tool_datediff.daysV', { n: r.days }) },
        { label: t('tool_datediff.weeks'), value: t('tool_datediff.weeksV', { w: r.weeks, d: r.weekDays }) },
        { label: t('tool_datediff.ymd'), value: t('tool_datediff.ymdV', { y: r.years, m: r.months, d: r.remainDays }) },
        { label: t('tool_datediff.workdays'), value: t('tool_datediff.workdaysV', { n: r.workdays }) }
      ]
    });
  },

  onCopy() {
    if (!this.data.text) {
      this.$toast(t('tool_datediff.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.data.text, t('common.copied')));
  },

  onClear() {
    this.setData({ start: '', end: '', rows: [], text: '', error: '', reversedNote: '' });
  }
});
