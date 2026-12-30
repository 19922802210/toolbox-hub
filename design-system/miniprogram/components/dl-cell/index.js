/* global Component, wx */
/**
 * 列表行：<dl-cell icon="gear" tone="slate" title="设置" desc="主题、语言" value="跟随系统" arrow url="/pages/settings/index" />
 *
 * 有 url 时点击自动跳转（link-type：navigateTo / redirectTo / switchTab / reLaunch）。
 * 只有设置了 arrow、url 或 clickable 的行才响应点击并触发 tap 事件；纯展示的行不绑定点击（不做假按钮）。
 * 右侧放开关等控件用 slot="right"；标题区自定义用默认 slot。
 * tone：图标底色（orange / amber / green / teal / blue / violet / pink / slate），不填就不画底块。
 */
const ui = require('../../utils/dl-ui');

Component({
  options: { multipleSlots: true },
  properties: {
    title: { type: String, value: '' },
    desc: { type: String, value: '' },
    value: { type: String, value: '' },
    icon: { type: String, value: '' },
    tone: { type: String, value: '' },
    arrow: { type: Boolean, value: false },
    url: { type: String, value: '' },
    linkType: { type: String, value: 'navigateTo' },
    clickable: { type: Boolean, value: false },
    danger: { type: Boolean, value: false },
    border: { type: Boolean, value: true }
  },
  data: { tappable: false },
  observers: {
    'arrow, url, clickable': function (arrow, url, clickable) {
      this.setData({ tappable: !!(arrow || url || clickable) });
    }
  },
  methods: {
    onTap() {
      const { url, linkType } = this.data;
      this.triggerEvent('tap', {});
      if (!url) return;
      const go = wx[linkType] || wx.navigateTo;
      go({ url, fail: () => wx.showToast({ title: ui.t('pageError'), icon: 'none' }) });
    }
  }
});
