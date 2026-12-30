// 文案工坊列表页：分类 + 搜索，点模板进入填写页
// 综合工具箱：按模板包分组显示，关闭的包不显示；从首页的模板包入口进来（?pack=xxx）时只看这个包
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const prefs = require('../../utils/prefs');
const packs = require('../../config/template-packs');
const { t } = require('../../utils/i18n');
const L = require('./logic');

createPage({
  i18n: ['copy'],
  data: {
    state: 'ready', // ready | empty（模板是内置配置，没有加载过程和读取失败）
    keyword: '',
    category: L.ALL,
    categories: L.categoryRows(L.ALL),
    list: [],
    groups: [],
    focus: '', // 只看某个模板包时的包 id
    focusName: '',
    packSummary: ''
  },

  onLoad(query) {
    this.readPacks();
    const focus = query && query.pack;
    if (focus && this.enabled.includes(focus) && focus !== packs.GENERAL) this.setData({ focus });
    this.refresh();
  },

  // 从「模板包」设置页回来时，开关可能变了
  onShow() {
    const before = (this.enabled || []).join(',');
    this.readPacks();
    if (before !== this.enabled.join(',')) {
      if (this.data.focus && !this.enabled.includes(this.data.focus)) this.setData({ focus: '' });
      this.refresh();
    }
  },

  // 切换语言：分类名和模板文案重算
  onLangChange() {
    this.setData({ categories: L.categoryRows(this.data.category) });
    if (this.enabled) this.refresh();
  },

  readPacks() {
    this.enabled = prefs.read(storage.getSettings()).enabled;
  },

  refresh() {
    const focus = this.data.focus;
    const list = L.filterTemplates(
      { category: this.data.category, keyword: this.data.keyword },
      L.sourceTemplates(this.enabled, focus)
    );
    const pack = focus ? packs.getPack(focus) : null;
    this.setData({
      list,
      groups: L.groupRows(list, this.enabled, focus),
      state: list.length ? 'ready' : 'empty',
      focusName: pack ? pack.name : '',
      packSummary: t('copy.packSummary', { n: this.enabled.length, total: packs.PACKS.length })
    });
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

  // 只看某个包时「查看全部」
  onClearFocus() {
    this.setData({ focus: '' });
    this.refresh();
  },

  onManagePacks() {
    this.$go('/pages/packs/index');
  },

  onOpen(e) {
    this.$go(`/pages/copy/editor/index?id=${e.currentTarget.dataset.id}`);
  }
});
