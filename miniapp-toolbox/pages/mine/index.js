// 我的页：入口列表与主题快捷切换
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const { t } = require('../../utils/i18n');
const L = require('./logic');

createPage({
  tabIndex: 4,
  i18n: ['mine'],
  data: {
    entries: L.entries(),
    themes: L.themeRows('system'),
    version: ''
  },

  onLangChange() {
    this.setData({ entries: L.entries(), themes: L.themeRows(storage.getSettings().theme) });
  },

  onShow() {
    this.setData({ themes: L.themeRows(storage.getSettings().theme), version: getApp().globalData.version });
  },

  onOpenEntry(e) {
    this.$go(e.currentTarget.dataset.path);
  },

  // 主题快捷切换：与设置页同一个 app.setTheme
  onPickTheme(e) {
    const key = e.currentTarget.dataset.key;
    const res = getApp().setTheme(key);
    if (res && res.ok === false) return this.$toast(res.message || t('common.saveFailed'), 'error');
    this.setData({ themes: L.themeRows(key) });
  }
});
