/* global Component */
/**
 * 浮动底部 tab（给 custom-tab-bar 用）：
 *   <dl-tabbar list="{{list}}" selected="{{selected}}" bind:change="onChange" />
 * list：[{ pagePath, text, icon, iconActive, badge, dot }]；icon 线性、iconActive 实心
 *（不填时自动用 icon + '-fill'；图标集里没有这个实心图标就继续用线性，不会显示成空白）。
 * 每个 tab 页都有自己的 tabBar 实例，切换时新实例从上一个选中位置滑到当前位置（位置记在模块变量里）。
 * 事件：change { index, item }；点当前项触发 reselect（页面可以用来回到顶部 / 刷新）。
 */
const tokens = require('../../utils/dl-tokens');

const ICONS = new Set(tokens.icons || []);
let lastSelected = -1;

function activeIcon(it) {
  if (it.iconActive) return it.iconActive;
  if (!it.icon) return '';
  return ICONS.has(it.icon + '-fill') ? it.icon + '-fill' : it.icon;
}

Component({
  properties: {
    list: { type: Array, value: [] },
    selected: { type: Number, value: 0 },
    haptic: { type: Boolean, value: true }
  },
  data: { pos: 0, animate: false, count: 1, items: [] },
  observers: {
    'list, selected': function (list, selected) {
      const items = (list || []).map((it) => Object.assign({}, it, { iconActive: activeIcon(it) }));
      const from = lastSelected < 0 || lastSelected >= items.length ? selected : lastSelected;
      lastSelected = selected;
      this.setData({ items, count: Math.max(1, items.length), pos: from, animate: false }, () => {
        if (from === selected) return;
        clearTimeout(this._t);
        this._t = setTimeout(() => this.setData({ pos: selected, animate: true }), 30);
      });
    }
  },
  lifetimes: {
    detached() {
      clearTimeout(this._t);
    }
  },
  methods: {
    onTap(e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = this.data.items[index];
      if (!item) return;
      if (index === this.data.selected) {
        this.triggerEvent('reselect', { index, item });
        return;
      }
      this.triggerEvent('change', { index, item });
    }
  }
});
