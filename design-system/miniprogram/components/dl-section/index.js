/* global Component, wx */
/** 分组标题：<dl-section title="最近使用" more="全部" url="/pages/recent/index" />；右侧自定义内容用 slot="extra" */
Component({
  options: { multipleSlots: true },
  properties: {
    title: { type: String, value: '' },
    desc: { type: String, value: '' },
    more: { type: String, value: '' },
    url: { type: String, value: '' },
    linkType: { type: String, value: 'navigateTo' }
  },
  methods: {
    onMore() {
      this.triggerEvent('more', {});
      if (this.data.url) (wx[this.data.linkType] || wx.navigateTo)({ url: this.data.url });
    }
  }
});
