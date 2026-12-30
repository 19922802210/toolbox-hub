// 房贷 / 贷款计算：填金额、期数、年利率后自动计算，等额本息与等额本金可切换，并给出两种方式的利息对比和还款明细
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

const TERMS = [1, 5, 10, 20, 30]; // 快捷期限（年）
const COUNTS = [12, 60, 0]; // 明细显示前 N 期，0 为全部

createPage({
  i18n: ['tl', 'tool_loan'],
  navTitleKey: 'tools.loan.name',
  data: {
    method: 'ep', // ep 等额本息 | epr 等额本金
    amount: '',
    unit: 'wan',
    months: '360',
    rate: '',
    units: [],
    terms: [],
    counts: [],
    count: 12,
    summary: [],
    compare: '',
    schedule: [],
    scheduleNote: '',
    error: ''
  },

  onLoad() {
    this.res = null;
    storage.pushRecent(tools.recentEntry('loan'));
  },

  // 选项文字随语言变化（onLoad 时 createPage 也会调用一次）
  onLangChange() {
    this.setData({
      units: [
        { key: 'wan', name: t('tool_loan.unitWan') },
        { key: 'yuan', name: t('tool_loan.unitYuan') }
      ],
      terms: TERMS.map((y) => ({ months: String(y * 12), name: t('tool_loan.yearsV', { y }) }))
    });
    this.calc();
  },

  onPickMethod(e) {
    this.setData({ method: e.currentTarget.dataset.key });
    this.render();
  },

  onAmount(e) {
    this.setData({ amount: e.detail.value });
    this.calc();
  },

  onPickUnit(e) {
    this.setData({ unit: e.currentTarget.dataset.key });
    this.calc();
  },

  onMonths(e) {
    this.setData({ months: e.detail.value });
    this.calc();
  },

  onPickTerm(e) {
    this.setData({ months: e.currentTarget.dataset.months });
    this.calc();
  },

  onRate(e) {
    this.setData({ rate: e.detail.value });
    this.calc();
  },

  onPickCount(e) {
    this.setData({ count: Number(e.currentTarget.dataset.n) });
    this.render();
  },

  // 三项都填了才计算；有一项不合法就显示原因
  calc() {
    const { amount, unit, months, rate } = this.data;
    if (![amount, months, rate].every((v) => String(v || '').trim())) {
      this.res = null;
      this.setData({ error: '' });
      this.render();
      return;
    }
    const r = L.calc({ amount, unit, months, rate });
    this.res = r.ok ? r : null;
    this.setData({ error: r.ok ? '' : r.message });
    this.render();
  },

  // 按当前方式和明细条数刷新结果区
  render() {
    const res = this.res;
    const n = res ? res.input.n : 0;
    const counts = COUNTS.filter((c) => c === 0 || c < n).map((c) => ({
      n: c,
      name: c === 0 ? t('tool_loan.countAll', { n }) : t('tool_loan.countFirst', { n: c })
    }));
    if (!res) {
      this.setData({ summary: [], compare: '', schedule: [], scheduleNote: '', counts });
      return;
    }
    const count = this.data.count > 0 && this.data.count < n ? this.data.count : 0;
    const schedule = L.scheduleRows(res, this.data.method, count);
    this.setData({
      summary: L.summaryRows(res, this.data.method),
      compare: L.compareText(res),
      schedule,
      count,
      counts,
      scheduleNote: t('tool_loan.scheduleNote', { shown: schedule.length, n })
    });
  },

  onCopy() {
    if (!this.res) {
      this.$toast(t('tool_loan.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.toText(this.res), t('common.copied')));
  },

  onClear() {
    this.res = null;
    this.setData({ amount: '', rate: '', months: '360', count: 12, error: '' });
    this.render();
  }
});
