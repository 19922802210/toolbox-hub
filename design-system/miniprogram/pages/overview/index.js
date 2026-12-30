/* global Page, wx */
// 总览：首页模板（问候、头图指标、常用功能宫格、今日待办）
// Overview: home page template (greeting, hero metrics, shortcut grid, to-dos)
const ui = require('../../utils/dl-ui');
const chart = require('../../utils/dl-chart');
const dlTheme = require('../../behaviors/dl-theme');
const demoLang = require('../../behaviors/demo-lang');
const i18n = require('../../data/i18n');
const demo = require('../../data/demo');

// 头图是橙色渐变，深浅主题都用白色趋势线
const SPARK = chart.sparklineUri(demo.REVENUE_TREND, { width: 104, height: 40, color: '#FFFFFF' });

function money(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

Page({
  behaviors: [dlTheme, demoLang],
  data: {
    i18n: 'overview',
    scrollTop: 0,
    hello: '',
    dateText: '',
    todosDesc: '',
    revenueText: '0',
    sparkUri: SPARK,
    stats: demo.STATS,
    modules: demo.MODULES.slice(0, 8),
    allModules: demo.MODULES,
    todos: demo.TODOS,
    sheetOpen: false
  },

  onLoad() {
    this.countUp(demo.REVENUE);
  },

  onShow() {
    ui.selectTab(this, 0);
  },

  onUnload() {
    clearInterval(this._count);
  },

  // 语言变了：问候语、日期和示例数据换成对应语言，待办的完成状态保留（demo-lang 行为会调用）
  onLangChange(lang, L) {
    const now = new Date();
    const data = demo.localized(lang);
    const done = {};
    (this.data.todos || []).forEach((t) => (done[t.id] = t.done));
    const todos = data.TODOS.map((t) => Object.assign({}, t, { done: t.id in done ? done[t.id] : t.done }));
    this.setData({
      hello: i18n.fmt(L.hello, { greeting: i18n.greeting(lang, now.getHours()), name: L.common.boss }),
      dateText: i18n.dateText(lang, now),
      stats: data.STATS,
      modules: data.MODULES.slice(0, 8),
      allModules: data.MODULES,
      todos
    });
    this.updateTodosDesc();
  },

  updateTodosDesc() {
    const todos = this.data.todos;
    this.setData({
      todosDesc: i18n.fmt(this.data.L.todosDesc, { done: todos.filter((t) => t.done).length, total: todos.length })
    });
  },

  // 金额从 0 滚动到目标值（约 0.6 秒）
  countUp(target) {
    let step = 0;
    const steps = 12;
    clearInterval(this._count);
    this._count = setInterval(() => {
      step += 1;
      const p = 1 - Math.pow(1 - step / steps, 3);
      this.setData({ revenueText: money(target * p) });
      if (step >= steps) clearInterval(this._count);
    }, 50);
  },

  // 只在越过阈值时更新，避免滚动时频繁 setData
  onPageScroll(e) {
    const top = e.scrollTop;
    if (top > 64 !== this.data.scrollTop > 64) this.setData({ scrollTop: top });
  },

  onAvatar() {
    wx.switchTab({ url: '/pages/mine/index' });
  },

  onDemoInfo() {
    const C = this.data.L.common;
    ui.confirm(this, { title: C.demoTitle, content: C.demoContent, confirmText: C.gotIt, alert: true });
  },

  onHero() {
    wx.navigateTo({ url: '/pages/detail/index?key=data' });
  },

  onModule(e) {
    const key = e.currentTarget.dataset.key;
    // AI 助手打开对话页模板，其余打开详情页
    wx.navigateTo({ url: key === 'ai' ? '/pages/chat/index' : '/pages/detail/index?key=' + key });
  },

  onAllModules() {
    this.setData({ sheetOpen: true });
  },

  onCloseSheet() {
    this.setData({ sheetOpen: false });
  },

  onSheetModule(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ sheetOpen: false });
    wx.navigateTo({ url: key === 'ai' ? '/pages/chat/index' : '/pages/detail/index?key=' + key });
  },

  onTodo(e) {
    const id = e.currentTarget.dataset.id;
    const todos = this.data.todos.map((t) => (t.id === id ? Object.assign({}, t, { done: !t.done }) : t));
    const item = todos.find((t) => t.id === id);
    const L = this.data.L;
    this.setData({ todos });
    this.updateTodosDesc();
    ui.haptic();
    ui.toast(
      this,
      item.done ? i18n.fmt(L.doneToast, { title: item.title }) : L.undoneToast,
      item.done ? 'success' : 'info'
    );
  },

  onAllTodos() {
    wx.switchTab({ url: '/pages/states/index' });
  },

  onShareAppMessage() {
    return { title: this.data.L.common.shareTitle, path: '/pages/overview/index' };
  }
});
