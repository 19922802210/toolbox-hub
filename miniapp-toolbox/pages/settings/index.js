// 设置页：主题、默认模型、上下文轮数、温度、清空数据、云同步（实验）入口
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const { t, getPref } = require('../../utils/i18n');
const prefs = require('../../utils/prefs');
const L = require('./logic');
const cloudSync = require('../../services/cloud-sync');
const cloudLogic = require('../cloud/logic');

createPage({
  i18n: ['settings', 'cloudEntry'],
  data: {
    state: 'loading', // loading | ready | error
    errorInfo: { code: '', message: '' },
    themes: L.themeRows('system'),
    langs: L.langRows('auto'),
    models: [],
    rounds: 6,
    tempInt: 7,
    tempText: '0.7',
    clearItems: L.CLEAR_ITEMS.map((x) => ({ key: x.key, name: x.name, desc: x.desc })),
    packsSummary: '',
    homeSummary: '',
    cloudStatus: '' // 云同步（实验）入口的状态文字
  },

  // 切换语言后重算 JS 里生成的文案（模型说明、清空项等）
  onLangChange() {
    this.refresh();
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    try {
      const s = storage.getSettings();
      const temp = L.clampTemperature(s.temperature);
      this.setData({
        state: 'ready',
        themes: L.themeRows(s.theme),
        langs: L.langRows(s.lang),
        clearItems: L.CLEAR_ITEMS.map((x) => ({ key: x.key, name: x.name, desc: x.desc })),
        models: L.modelRows(s.model),
        rounds: L.clampRounds(s.rounds),
        tempInt: Math.round(temp * 10),
        tempText: temp.toFixed(1),
        packsSummary: L.packsSummary(prefs.read(s)),
        homeSummary: L.homeSummary(prefs.read(s))
      });
      this.refreshCloud();
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('settings.readFailed') } });
    }
  },

  // 云同步入口只读本机状态，不调用云端
  refreshCloud() {
    try {
      this.setData({ cloudStatus: cloudLogic.entryStatus(cloudSync.view()) });
    } catch (e) {
      this.setData({ cloudStatus: '' });
    }
  },

  onOpenCloud() {
    this.$go('/pages/cloud/index');
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.refresh();
  },

  // 主题三选一：app.setTheme 负责保存、通知所有页面和导航栏
  onPickTheme(e) {
    const res = getApp().setTheme(e.currentTarget.dataset.key);
    if (res && res.ok === false) this.$toast(res.message || t('common.saveFailed'), 'error');
    this.setData({ themes: L.themeRows(e.currentTarget.dataset.key) });
  },

  // 语言三选一：app.setLang 负责保存并通知所有页面、组件和 tabBar，立即生效
  onPickLang(e) {
    const res = getApp().setLang(e.currentTarget.dataset.key);
    if (res && res.ok === false) this.$toast(res.message || t('common.saveFailed'), 'error');
    this.setData({ langs: L.langRows(getPref()) });
  },

  // 综合工具箱：个性化入口
  onOpenPacks() {
    this.$go('/pages/packs/index');
  },

  onOpenPersonalize() {
    this.$go('/pages/personalize/index');
  },

  onPickModel(e) {
    const { id, disabled, note } = e.currentTarget.dataset;
    if (disabled)
      return this.$toast(note ? t('settings.modelUnavailable', { note }) : t('settings.modelRetired'), 'warn');
    const res = storage.patchSettings({ model: id });
    if (!res.ok) return this.$toast(res.message || t('common.saveFailed'), 'error');
    this.setData({ models: L.modelRows(id) });
  },

  onRoundsChanging(e) {
    this.setData({ rounds: e.detail.value });
  },

  onRoundsChange(e) {
    const rounds = L.clampRounds(e.detail.value);
    const res = storage.patchSettings({ rounds });
    if (!res.ok) this.$toast(res.message || t('common.saveFailed'), 'error');
    this.setData({ rounds });
  },

  onTempChanging(e) {
    this.setData({ tempText: (e.detail.value / 10).toFixed(1) });
  },

  onTempChange(e) {
    const temperature = L.clampTemperature(e.detail.value / 10);
    const res = storage.patchSettings({ temperature });
    if (!res.ok) this.$toast(res.message || t('common.saveFailed'), 'error');
    this.setData({ tempInt: Math.round(temperature * 10), tempText: temperature.toFixed(1) });
  },

  // 清空：二次确认后执行，设置不受影响
  onClear(e) {
    const item = L.findClearItem(e.currentTarget.dataset.key);
    if (!item) return;
    return this.$lock('clear', async () => {
      const ok = await this.$confirm({
        title: t('settings.clearConfirmTitle', { name: item.name }),
        content: t('settings.clearConfirm', { desc: item.desc }),
        confirmText: t('common.clear'),
        danger: true
      });
      if (!ok) return;
      const res = L.runClear(storage, item.key, (filePath) => this.removeFile(filePath));
      if (!res.ok) return this.$toast(res.message || t('settings.clearFailed'), 'error');
      this.$toast(t('settings.clearDone', { name: item.name }), 'success');
    });
  },

  // 删除已保存的图片文件，失败忽略（文件可能已被系统清掉）
  removeFile(filePath) {
    try {
      wx.getFileSystemManager().removeSavedFile({ filePath, fail() {} });
    } catch (e) {
      /* 忽略 */
    }
  }
});
