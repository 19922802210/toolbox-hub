// 模板包设置：通用办公包始终开启，物业安保 / 电商运营 / 自媒体包可开关；
// 开关后文案工坊、首页「功能入口」、首页常用、对话预设立刻跟着变（回到那些页面时重读设置）
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const prefs = require('../../utils/prefs');
const { t } = require('../../utils/i18n');
const L = require('./logic');

createPage({
  i18n: ['packsPage'],
  data: {
    state: 'loading', // loading | ready | error
    errorInfo: { code: '', message: '' },
    rows: []
  },

  onShow() {
    this.refresh();
  },

  onLangChange() {
    if (this.data.state === 'ready') this.refresh();
  },

  refresh() {
    try {
      this.setData({ state: 'ready', rows: L.packRows(prefs.read(storage.getSettings()).packs) });
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('common.readLocalFailed') } });
    }
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.refresh();
  },

  // switch 的 change 事件：detail.value 为新的开关状态
  onToggle(e) {
    const id = e.currentTarget.dataset.id;
    const on = !!e.detail.value;
    return this.$lock('toggle', async () => {
      const s = storage.getSettings();
      const p = prefs.read(s);
      const r = L.toggle(p.packs, id, on);
      if (!r.ok) {
        this.$toast(r.message, 'warn');
        this.refresh();
        return;
      }
      const res = storage.patchSettings({ packs: r.packs });
      if (!res.ok) {
        this.$toast(res.message || t('common.saveFailed'), 'error');
        this.refresh(); // 开关回到保存前的状态
        return;
      }
      this.refresh();
      this.$toast(L.toggleToast(id, on, on ? 0 : L.hiddenPinCount(p.pins, id)), 'success', 2500);
    });
  },

  onOpenCopy() {
    this.$go('/pages/copy/index');
  }
});
