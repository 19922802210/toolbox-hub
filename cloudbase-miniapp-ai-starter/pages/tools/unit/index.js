// 单位换算：上下两个输入框双向实时换算
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

// 每个类型默认选中的一对单位
const DEFAULT_PAIR = { length: ['m', 'cm'], weight: ['kg', 'jin'], temperature: ['C', 'F'] };

function indexOfUnit(cat, id) {
  return cat.units.findIndex((u) => u.id === id);
}

createPage({
  i18n: ['tl', 'tool_unit'],
  navTitleKey: 'tools.unit.name',
  data: {
    cats: [],
    catId: 'length',
    units: [],
    fromIdx: indexOfUnit(L.CATEGORIES[0], 'm'),
    toIdx: indexOfUnit(L.CATEGORIES[0], 'cm'),
    aText: '',
    bText: '',
    last: 'a', // 最近编辑的是哪一边：a 上 / b 下
    error: ''
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('unit'));
  },

  // 类别和单位名称随语言变化（onLoad 时 createPage 也会调用一次）
  onLangChange() {
    const cat = L.getCategory(this.data.catId);
    this.setData({
      cats: L.CATEGORIES.map((c) => ({ id: c.id, name: c.name })),
      units: cat.units.map((u) => ({ id: u.id, name: u.name }))
    });
  },

  onPickCat(e) {
    const cat = L.getCategory(e.currentTarget.dataset.id);
    const pair = DEFAULT_PAIR[cat.id];
    this.setData({
      catId: cat.id,
      units: cat.units.map((u) => ({ id: u.id, name: u.name })),
      fromIdx: indexOfUnit(cat, pair[0]),
      toIdx: indexOfUnit(cat, pair[1])
    });
    this.recalc();
  },

  onPickFrom(e) {
    this.setData({ fromIdx: Number(e.detail.value) });
    this.recalc();
  },

  onPickTo(e) {
    this.setData({ toIdx: Number(e.detail.value) });
    this.recalc();
  },

  onInputA(e) {
    this.setData({ aText: e.detail.value, last: 'a' });
    this.recalc();
  },

  onInputB(e) {
    this.setData({ bText: e.detail.value, last: 'b' });
    this.recalc();
  },

  // 以最近编辑的一边为准，算出另一边
  recalc() {
    const { catId, units, fromIdx, toIdx, aText, bText, last } = this.data;
    const from = units[fromIdx].id;
    const to = units[toIdx].id;
    const source = last === 'a' ? aText : bText;
    if (!String(source).trim()) {
      this.setData(last === 'a' ? { bText: '', error: '' } : { aText: '', error: '' });
      return;
    }
    const r = last === 'a' ? L.convertText(catId, from, to, source) : L.convertText(catId, to, from, source);
    if (!r.ok) {
      this.setData(last === 'a' ? { bText: '', error: r.message } : { aText: '', error: r.message });
      return;
    }
    this.setData(last === 'a' ? { bText: r.text, error: '' } : { aText: r.text, error: '' });
  },

  // 交换上下两个单位和数值
  onSwap() {
    const { fromIdx, toIdx, aText, bText, last } = this.data;
    this.setData({ fromIdx: toIdx, toIdx: fromIdx, aText: bText, bText: aText, last: last === 'a' ? 'b' : 'a' });
    this.recalc();
  },

  onCopy() {
    const { units, fromIdx, toIdx, aText, bText } = this.data;
    if (!String(aText).trim() || !String(bText).trim()) {
      this.$toast(t('tool_unit.copyEmpty'), 'warn');
      return undefined;
    }
    const text = `${aText} ${units[fromIdx].name} = ${bText} ${units[toIdx].name}`;
    return this.$lock('copy', () => this.$copy(text, t('common.copied')));
  },

  onClear() {
    this.setData({ aText: '', bText: '', error: '', last: 'a' });
  }
});
