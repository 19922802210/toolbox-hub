/* global Page */
// 详情：透明导航栏 + 头图，滚动后导航栏变毛玻璃；底部固定操作栏（收藏、分享）
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');
const demo = require('../../data/demo');

const ABOUT = {
  key: 'about',
  name: '丁老板设计系统',
  icon: 'lightning-duo',
  tone: 'orange',
  desc: '一份令牌，网页与小程序两套产物：暖橙主题、深浅双色、4px 间距栅格、统一的三态与动效。',
  features: ['设计令牌与对比度自动校验', '小程序组件 19 个，接口兼容旧项目', '网页组件经典脚本，双击可用', 'MIT 许可证']
};

Page({
  behaviors: [dlTheme],
  data: { scrollTop: 0, mod: null, starred: false },

  onLoad(query) {
    const mod = query.key === 'about' ? ABOUT : demo.MODULES.find((m) => m.key === query.key) || demo.MODULES[0];
    this.setData({ mod });
  },

  onPageScroll(e) {
    if (e.scrollTop > 120 !== this.data.scrollTop > 120) this.setData({ scrollTop: e.scrollTop });
  },

  onStar() {
    const starred = !this.data.starred;
    this.setData({ starred });
    ui.haptic();
    ui.toast(this, starred ? '已收藏' : '已取消收藏', starred ? 'success' : 'info');
  },

  onShareAppMessage() {
    const m = this.data.mod || {};
    return { title: m.name || '丁老板设计系统', path: '/pages/detail/index?key=' + (m.key || '') };
  }
});
