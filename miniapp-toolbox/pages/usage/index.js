// 用量页：总览 + 按模型列表，数据均为本地估算
const { createPage } = require('../../utils/page');
const usage = require('../../services/usage');
const { t } = require('../../utils/i18n');
const L = require('./logic');

createPage({
  i18n: ['usage'],
  data: {
    state: 'loading', // loading | ready | empty | error
    errorInfo: { code: '', message: '' },
    total: null,
    rows: [],
    sinceText: ''
  },

  onLangChange() {
    this.refresh();
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    try {
      const view = L.shapeSummary(usage.summary());
      this.setData({
        total: view.total,
        rows: view.rows,
        sinceText: view.sinceText,
        state: view.empty ? 'empty' : 'ready'
      });
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('usage.readFailed') } });
    }
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.refresh();
  },

  // 空状态的按钮：去对话页产生第一条记录
  onGoChat() {
    this.$go('/pages/chat/index');
  },

  // 重置：二次确认后清掉本地用量记录
  onReset() {
    return this.$lock('clear', async () => {
      const ok = await this.$confirm({
        title: t('usage.resetTitle'),
        content: t('usage.resetContent'),
        confirmText: t('usage.resetConfirm'),
        danger: true
      });
      if (!ok) return;
      const res = usage.reset();
      if (!res.ok) return this.$toast(res.message || t('usage.resetFailed'), 'error');
      this.$toast(t('usage.resetDone'), 'success');
      this.refresh();
    });
  }
});
