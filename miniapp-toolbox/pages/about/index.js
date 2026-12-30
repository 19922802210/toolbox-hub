// 关于页：环境 ID、版本、基础库、额度说明、第三方库、隐私说明
const { createPage } = require('../../utils/page');
const { t } = require('../../utils/i18n');
const L = require('./logic');

// 基础库版本：优先新接口，旧版本回退
function readSdkVersion() {
  try {
    if (wx.getAppBaseInfo) return wx.getAppBaseInfo().SDKVersion || '';
    return wx.getSystemInfoSync().SDKVersion || '';
  } catch (e) {
    return '';
  }
}

createPage({
  i18n: ['about'],
  data: {
    rows: [],
    quota: [],
    limitNote: '',
    libs: [],
    privacy: []
  },

  onLoad() {
    this.render();
  },

  // 环境 ID 只读 globalData，不在页面里写字符串；文案按当前语言生成，切换语言后重新调用
  render() {
    const g = getApp().globalData;
    this.setData({
      rows: L.infoRows({ envId: g.envId, version: g.version, sdkVersion: readSdkVersion() }),
      quota: L.quotaParagraphs(),
      limitNote: L.limitNote(),
      libs: L.libs(),
      privacy: L.privacy()
    });
  },

  onLangChange() {
    this.render();
  },

  onCopyValue(e) {
    const value = e.currentTarget.dataset.value;
    if (value) return this.$lock('copy', () => this.$copy(value, t('common.copied')));
  }
});
