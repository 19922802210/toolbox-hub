// 首页：问候、额度概览、入口宫格、最近使用、收藏提示词
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const usage = require('../../services/usage');
const { t } = require('../../utils/i18n');
const L = require('./logic');

createPage({
  tabIndex: 0,
  i18n: ['home'],
  data: {
    state: 'loading', // loading | ready | error
    errorInfo: { code: '', message: '' },
    greeting: '',
    dateText: '',
    overview: { tokens: '0', images: 0, calls: 0, note: '', estimateHint: '' },
    mainEntries: L.mainEntries(),
    tools: L.toolEntries(),
    recent: [],
    prompts: []
  },

  onLangChange() {
    this.refresh();
  },

  onShow() {
    this.refresh();
  },

  // 每次显示都重读：从其他页回来后最近使用和收藏会变
  refresh() {
    try {
      const info = L.greetingInfo(new Date());
      this.setData({
        state: 'ready',
        mainEntries: L.mainEntries(),
        tools: L.toolEntries(),
        greeting: info.greeting,
        dateText: info.dateText,
        overview: L.overviewFrom(usage.summary()),
        recent: L.recentRows(storage.listRecent(6)),
        prompts: L.promptRows(storage.listFavs())
      });
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('common.readLocalFailed') } });
    }
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.refresh();
  },

  // 宫格与最近使用共用：data-path 是真实页面路径
  onOpenEntry(e) {
    this.$go(e.currentTarget.dataset.path);
  },

  onOpenUsage() {
    this.$go('/pages/usage/index');
  },

  onOpenFavorites() {
    this.$go('/pages/favorites/index');
  },

  // 最近使用长按：从列表移除
  async onRecentLong(e) {
    const key = e.currentTarget.dataset.key;
    const pick = await this.$menu({
      title: t('home.recentTitle'),
      items: [{ key: 'delete', text: t('home.recentRemove'), icon: 'trash', danger: true }]
    });
    if (pick !== 'delete') return;
    await this.$lock('delete', async () => {
      const res = storage.removeRecent(key);
      if (!res.ok) return this.$toast(res.message || t('home.removeFailed'), 'error');
      this.setData({ recent: this.data.recent.filter((x) => x.key !== key) });
    });
  },

  // 收藏提示词：写入 pendingPrompt 后跳到对话或生图
  onUsePrompt(e) {
    const row = this.data.prompts.find((x) => x.id === e.currentTarget.dataset.id);
    if (!row) return;
    getApp().globalData.pendingPrompt = L.pendingFor(row);
    this.$go(L.targetPath(row));
  }
});
