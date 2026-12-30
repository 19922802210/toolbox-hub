/* global Page */
// 详情：透明导航栏 + 头图，滚动后导航栏变毛玻璃；底部固定操作栏（收藏、分享）
// Detail: transparent nav bar + hero that turns frosted on scroll; fixed bottom action bar (star, share)
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');
const demoLang = require('../../behaviors/demo-lang');
const demo = require('../../data/demo');

Page({
  behaviors: [dlTheme, demoLang],
  data: { i18n: 'detail', scrollTop: 0, key: '', mod: null, starred: false },

  onLoad(query) {
    this.setData({ key: query.key || '' });
    this.pick();
  },

  // 语言变了：模块介绍换成对应语言（demo-lang 行为会调用）
  onLangChange() {
    if (this.data.key) this.pick();
  },

  pick() {
    const L = this.data.L;
    const key = this.data.key;
    const mod =
      key === 'about'
        ? {
            key: 'about',
            name: L.aboutName,
            icon: 'lightning-duo',
            tone: 'orange',
            desc: L.aboutDesc,
            features: L.aboutFeatures
          }
        : demo.localized(this.data.lang).MODULES.find((m) => m.key === key) ||
          demo.localized(this.data.lang).MODULES[0];
    this.setData({ mod });
  },

  onPageScroll(e) {
    if (e.scrollTop > 120 !== this.data.scrollTop > 120) this.setData({ scrollTop: e.scrollTop });
  },

  onStar() {
    const starred = !this.data.starred;
    const C = this.data.L.common;
    this.setData({ starred });
    ui.haptic();
    ui.toast(this, starred ? C.starred : C.unstarred, starred ? 'success' : 'info');
  },

  onShareAppMessage() {
    const m = this.data.mod || {};
    return { title: m.name || this.data.L.aboutName, path: '/pages/detail/index?key=' + (m.key || '') };
  }
});
