/* global Component */
/**
 * 浮动底部 tab（给 custom-tab-bar 用）：
 *   <dl-tabbar list="{{list}}" selected="{{selected}}" bind:change="onChange" />
 * list：[{ pagePath, text, icon, iconActive, badge, dot }]；icon 线性、iconActive 实心（不填自动用 icon + '-fill'）。
 * 每个 tab 页都有自己的 tabBar 实例，切换时新实例从上一个选中位置滑到当前位置（位置记在模块变量里）。
 * 事件：change { index, item }；点当前项触发 reselect（页面可以用来回到顶部 / 刷新）。
 */
let lastSelected = -1;

Component({
  properties: {
    list: { type: Array, value: [] },
    selected: { type: Number, value: 0 },
    haptic: { type: Boolean, value: true }
  },
  data: { pos: 0, animate: false, count: 1, items: [] },
  observers: {
    'list, selected': function (list, selected) {
      const items = (list || []).map((it) =>
        Object.assign({}, it, { iconActive: it.iconActive || (it.icon ? it.icon + '-fill' : '') })
      );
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
