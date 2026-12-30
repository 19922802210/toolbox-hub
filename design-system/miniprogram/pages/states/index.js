/* global Page, wx */
// 状态与反馈：三态切换演示（加载 / 空 / 错误 / 断网 / 正常）、下拉刷新，以及 toast、确认框、操作菜单、底部面板、遮罩加载
// States & feedback: loading / empty / error / offline / ready, pull to refresh, toasts, confirm, action menu, sheet, overlay
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');
const demoLang = require('../../behaviors/demo-lang');
const i18n = require('../../data/i18n');
const demo = require('../../data/demo');

const STATUS = ['loading', 'empty', 'error', 'offline', 'ready'];
const FILTERS = ['all', 'todo', 'done'];

Page({
  behaviors: [dlTheme, demoLang],
  data: {
    i18n: 'states',
    statusItems: [],
    status: 'loading',
    todos: demo.TODOS,
    retries: 0,
    sheetOpen: false,
    filter: 'all',
    filters: []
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

  // 语言变了：分段文字、筛选项和待办换成对应语言（demo-lang 行为会调用）
  onLangChange(lang, L) {
    this.setData({
      statusItems: STATUS.map((value, i) => ({ text: L.status[i], value })),
      filters: FILTERS.map((value, i) => ({ text: L.filters[i], value })),
      todos: demo.localized(lang).TODOS
    });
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
      ui.toast(this, this.data.L.refreshed, 'success');
    }, 900);
  },

  onCreate() {
    this.setData({ status: 'ready' });
    ui.toast(this, this.data.L.created, 'success');
  },

  onRetry() {
    const retries = this.data.retries + 1;
    this.setData({ status: 'loading', retries });
    this._t = setTimeout(() => {
      this.setData({ status: 'ready' });
      ui.toast(this, i18n.fmt(this.data.L.retried, { n: retries }), 'success');
    }, 900);
  },

  onToastSuccess() {
    ui.toast(this, this.data.L.common.saved, 'success');
  },

  onToastError() {
    ui.toast(this, this.data.L.exportFailed, 'error');
  },

  onToastLoading() {
    const L = this.data.L;
    const toast = this.selectComponent('#dl-toast');
    toast.show({ text: L.exporting, type: 'loading' });
    setTimeout(() => toast.show({ text: L.exported, type: 'success' }), 1500);
  },

  onConfirm() {
    const L = this.data.L;
    ui.confirm(this, { title: L.clearTitle, content: L.clearContent, confirmText: L.clearOk, danger: true }).then(
      (ok) => ui.toast(this, ok ? L.cleared : L.common.cancelled, ok ? 'success' : 'info')
    );
  },

  onMenu() {
    const L = this.data.L;
    this.selectComponent('#dl-menu')
      .open({
        title: L.menuTitle,
        items: [
          { key: 'done', text: L.menuDone, icon: 'check-circle' },
          { key: 'remind', text: L.menuRemind, icon: 'alarm' },
          { key: 'share', text: L.menuShare, icon: 'share', desc: L.menuShareDesc },
          { key: 'delete', text: L.menuDelete, icon: 'trash', danger: true }
        ]
      })
      .then((key) => {
        if (!key) return;
        const text = {
          done: L.menuDoneToast,
          remind: L.menuRemindToast,
          share: L.menuShareToast,
          delete: L.menuDeleteToast
        }[key];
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
    ui.toast(this, i18n.fmt(this.data.L.filtered, { label }), 'success');
  },

  onOverlay() {
    const L = this.data.L;
    const loading = this.selectComponent('#dl-loading');
    loading.open(L.syncing);
    setTimeout(() => {
      loading.close();
      ui.toast(this, L.synced, 'success');
    }, 1600);
  }
});
