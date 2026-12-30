// 收藏页：类型筛选、复制、带入对话/生图、删除、长按菜单
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const { t } = require('../../utils/i18n');
const L = require('./logic');

createPage({
  i18n: ['favorites'],
  data: {
    state: 'loading', // loading | ready | empty | error
    errorInfo: { code: '', message: '' },
    type: 'all',
    filters: L.filterRows('all'),
    list: []
  },

  onLangChange() {
    this.setData({ filters: L.filterRows(this.data.type) });
    this.refresh();
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    try {
      const list = L.toRows(storage.listFavs(), this.data.type);
      this.setData({ list, state: list.length ? 'ready' : 'empty' });
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('favorites.readFailed') } });
    }
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.refresh();
  },

  onPickType(e) {
    const type = e.currentTarget.dataset.key;
    this.setData({ type, filters: L.filterRows(type) });
    this.refresh();
  },

  // 空状态的按钮：去对话页，从那里收藏
  onGoChat() {
    this.$go('/pages/chat/index');
  },

  findRow(id) {
    return this.data.list.find((x) => x.id === id);
  },

  onCopy(e) {
    const row = this.findRow(e.currentTarget.dataset.id);
    if (row) return this.$lock('copy', () => this.$copy(row.content, t('common.copied')));
  },

  onCarry(e) {
    const fav = storage.listFavs().find((x) => x.id === e.currentTarget.dataset.id);
    this.carry(fav);
  },

  carry(fav) {
    const plan = L.carryPlan(fav);
    if (!plan) return;
    getApp().globalData.pendingPrompt = plan.pending;
    this.$go(plan.path);
  },

  onDelete(e) {
    return this.remove(e.currentTarget.dataset.id);
  },

  remove(id) {
    return this.$lock('delete', async () => {
      const ok = await this.$confirm({
        title: t('favorites.deleteTitle'),
        content: t('favorites.deleteContent'),
        confirmText: t('common.delete'),
        danger: true
      });
      if (!ok) return;
      const res = storage.removeFav(id);
      if (!res.ok) return this.$toast(res.message || t('common.deleteFailed'), 'error');
      this.$toast(t('common.deleted'), 'success');
      this.refresh();
    });
  },

  async onLongPress(e) {
    const id = e.currentTarget.dataset.id;
    const row = this.findRow(id);
    if (!row) return;
    const pick = await this.$menu({ title: row.title, items: L.menuItems(row) });
    if (pick === 'copy') await this.$copy(row.content, t('common.copied'));
    else if (pick === 'carry') this.carry(storage.listFavs().find((x) => x.id === id));
    else if (pick === 'delete') await this.remove(id);
  }
});
