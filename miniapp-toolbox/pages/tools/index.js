// 工具箱首页：宫格入口 + 搜索
const { createPage } = require('../../utils/page');
const { TOOLS } = require('../../config/tools');
const L = require('./logic');

createPage({
  tabIndex: 3,
  i18n: ['tl'],
  data: { keyword: '', list: TOOLS },

  // 切换语言：列表里的工具名称和说明重新取词
  onLangChange() {
    this.setData({ list: L.filterTools(this.data.keyword) });
  },

  // 输入时实时过滤
  onSearch(e) {
    const keyword = e.detail.value;
    this.setData({ keyword, list: L.filterTools(keyword) });
  },

  // 清除搜索，恢复全部
  onClear() {
    this.setData({ keyword: '', list: TOOLS });
  },

  // 打开工具子页（$go 自带 200ms 防抖）
  onOpenTool(e) {
    this.$go(e.currentTarget.dataset.path);
  }
});
