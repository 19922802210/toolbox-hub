/* global Page, wx */
// 总览：首页模板（问候、头图指标、常用功能宫格、今日待办）
const ui = require('../../utils/dl-ui');
const chart = require('../../utils/dl-chart');
const dlTheme = require('../../behaviors/dl-theme');
const demo = require('../../data/demo');

// 头图是橙色渐变，深浅主题都用白色趋势线
const SPARK = chart.sparklineUri(demo.REVENUE_TREND, { width: 104, height: 40, color: '#FFFFFF' });

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

function greetingOf(h) {
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 13) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function money(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

Page({
  behaviors: [dlTheme],
  data: {
    scrollTop: 0,
    greeting: '你好',
    dateText: '',
    revenueText: '0',
    sparkUri: SPARK,
    stats: demo.STATS,
    modules: demo.MODULES.slice(0, 8),
    allModules: demo.MODULES,
    todos: demo.TODOS,
    doneCount: demo.TODOS.filter((t) => t.done).length,
    sheetOpen: false
  },

  onLoad() {
    const now = new Date();
    this.setData({
      greeting: greetingOf(now.getHours()),
      dateText: `${now.getMonth() + 1}月${now.getDate()}日 星期${WEEK[now.getDay()]}`
    });
    this.countUp(demo.REVENUE);
  },

  onShow() {
    ui.selectTab(this, 0);
  },

  onUnload() {
    clearInterval(this._count);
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
    ui.confirm(this, {
      title: '演示模式',
      content: '这是设计系统的示例小程序：所有数据都是本地示例，不调用云开发，也不会保存到任何服务器。',
      confirmText: '知道了',
      alert: true
    });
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
    this.setData({ todos, doneCount: todos.filter((t) => t.done).length });
    ui.haptic();
    ui.toast(this, item.done ? '已完成：' + item.title : '已恢复为待办', item.done ? 'success' : 'info');
  },

  onAllTodos() {
    wx.switchTab({ url: '/pages/states/index' });
  },

  onShareAppMessage() {
    return { title: '丁老板设计系统 · 小程序示例', path: '/pages/overview/index' };
  }
});
