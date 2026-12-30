/* global Page, wx */
// 状态与反馈：三态切换演示（加载 / 空 / 错误 / 断网 / 正常）、下拉刷新，以及 toast、确认框、操作菜单、底部面板、遮罩加载
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');
const demo = require('../../data/demo');

const STATUS = [
  { text: '加载', value: 'loading' },
  { text: '空', value: 'empty' },
  { text: '出错', value: 'error' },
  { text: '断网', value: 'offline' },
  { text: '正常', value: 'ready' }
];

Page({
  behaviors: [dlTheme],
  data: {
    statusItems: STATUS,
    status: 'loading',
    todos: demo.TODOS,
    retries: 0,
    sheetOpen: false,
    filter: 'all',
    filters: [
      { text: '全部', value: 'all' },
      { text: '待办', value: 'todo' },
      { text: '已完成', value: 'done' }
    ]
  },

  onLoad() {
    // 进来先演示一次真实的「加载 → 正常」
    this._t = setTimeout(() => this.setData({ status: 'ready' }), 1200);
  },

  onShow() {
    // 第一次打开后去掉 tab 上的「新」红点
    try {
      wx.setStorageSync('dl-demo-seen-states', 1);
    } catch (e) {
      /* 存不了只影响红点 */
    }
    const bar = ui.selectTab(this, 2);
    if (bar && bar.sync) bar.sync();
  },

  onUnload() {
    clearTimeout(this._t);
  },

  onStatus(e) {
    clearTimeout(this._t);
    this.setData({ status: e.detail.value });
  },

  // 下拉刷新：列表回到加载状态（骨架屏），0.9 秒后恢复并收起下拉动画；窗口底色和下拉文字颜色由 theme.json 跟随主题
  onPullDownRefresh() {
    clearTimeout(this._t);
    this.setData({ status: 'loading' });
    this._t = setTimeout(() => {
      this.setData({ status: 'ready' });
      wx.stopPullDownRefresh();
      ui.toast(this, '已刷新', 'success');
    }, 900);
  },

  onCreate() {
    this.setData({ status: 'ready' });
    ui.toast(this, '已新建一条待办（演示）', 'success');
  },

  onRetry() {
    const retries = this.data.retries + 1;
    this.setData({ status: 'loading', retries });
    this._t = setTimeout(() => {
      this.setData({ status: 'ready' });
      ui.toast(this, `第 ${retries} 次重试成功`, 'success');
    }, 900);
  },

  onToastSuccess() {
    ui.toast(this, '已保存到本机', 'success');
  },

  onToastError() {
    ui.toast(this, '导出失败：存储空间不足', 'error');
  },

  onToastLoading() {
    const toast = this.selectComponent('#dl-toast');
    toast.show({ text: '正在导出…', type: 'loading' });
    setTimeout(() => toast.show({ text: '导出完成', type: 'success' }), 1500);
  },

  onConfirm() {
    ui.confirm(this, {
      title: '清空全部巡检记录？',
      content: '清空后无法恢复，建议先导出备份。',
      confirmText: '清空',
      danger: true
    }).then((ok) => ui.toast(this, ok ? '已清空（演示，不会真的删除）' : '已取消', ok ? 'success' : 'info'));
  },

  onMenu() {
    this.selectComponent('#dl-menu')
      .open({
        title: '这条待办要怎么处理？',
        items: [
          { key: 'done', text: '标记完成', icon: 'check-circle' },
          { key: 'remind', text: '明天提醒我', icon: 'alarm' },
          { key: 'share', text: '转给李四', icon: 'share', desc: '对方会收到通知（演示）' },
          { key: 'delete', text: '删除', icon: 'trash', danger: true }
        ]
      })
      .then((key) => {
        if (!key) return;
        const text = { done: '已标记完成', remind: '明天 09:00 提醒你', share: '已转给李四', delete: '已删除（演示）' }[
          key
        ];
        ui.toast(this, text, key === 'delete' ? 'info' : 'success');
      });
  },

  onSheet() {
    this.setData({ sheetOpen: true });
  },

  onCloseSheet() {
    this.setData({ sheetOpen: false });
  },

  onFilter(e) {
    this.setData({ filter: e.detail.value });
  },

  onApplyFilter() {
    const label = this.data.filters.find((f) => f.value === this.data.filter).text;
    this.setData({ sheetOpen: false });
    ui.toast(this, '已筛选：' + label, 'success');
  },

  onOverlay() {
    const loading = this.selectComponent('#dl-loading');
    loading.open('正在同步…');
    setTimeout(() => {
      loading.close();
      ui.toast(this, '同步完成', 'success');
    }, 1600);
  }
});
