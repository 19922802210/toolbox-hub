// 文案工坊列表页：分类 + 搜索，点模板进入填写页
const { createPage } = require('../../utils/page');
const L = require('./logic');

createPage({
  i18n: ['copy'],
  data: {
    state: 'ready', // ready | empty（模板是内置配置，没有加载过程和读取失败）
    keyword: '',
    category: L.ALL,
    categories: L.categoryRows(L.ALL),
    list: []
  },

  onLoad() {
    this.refresh();
  },

  // 切换语言：分类名和模板文案重算
  onLangChange() {
    this.setData({ categories: L.categoryRows(this.data.category) });
    this.refresh();
  },

  refresh() {
    const list = L.filterTemplates({ category: this.data.category, keyword: this.data.keyword });
    this.setData({ list, state: list.length ? 'ready' : 'empty' });
  },

  onSearch(e) {
    this.setData({ keyword: e.detail.value });
    this.refresh();
  },

  onClearSearch() {
    this.setData({ keyword: '' });
    this.refresh();
  },

  onPickCategory(e) {
    const category = e.currentTarget.dataset.key;
    this.setData({ category, categories: L.categoryRows(category) });
    this.refresh();
  },

  // 搜不到时「清除条件」：关键词和分类一起复位
  onResetFilter() {
    this.setData({ keyword: '', category: L.ALL, categories: L.categoryRows(L.ALL) });
    this.refresh();
  },

  onOpen(e) {
    this.$go(`/pages/copy/editor/index?id=${e.currentTarget.dataset.id}`);
  }
});
