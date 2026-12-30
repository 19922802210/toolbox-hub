/* global Component */
/**
 * 分段控件：<dl-segmented items="{{['按周', '按月']}}" value="{{view}}" bind:change="onView" />
 * items 可以是字符串数组，也可以是 [{ text, value }]；value 不填时用下标。change 事件给出 { value, index }。
 * 选中块用位移动画滑动；block 时等分整行。
 */
function normalize(items) {
  return (items || []).map((it, i) =>
    it && typeof it === 'object'
      ? { text: String(it.text), value: it.value === undefined ? i : it.value }
      : { text: String(it), value: i }
  );
}

Component({
  properties: {
    items: { type: Array, value: [] },
    value: { type: null, value: 0 },
    block: { type: Boolean, value: false },
    size: { type: String, value: 'md' }
  },
  data: { list: [], index: 0, count: 1 },
  observers: {
    'items, value': function (items, value) {
      const list = normalize(items);
      let index = list.findIndex((it) => it.value === value || String(it.value) === String(value));
      if (index < 0) index = 0;
      this.setData({ list, index, count: Math.max(1, list.length) });
    }
  },
  methods: {
    onTap(e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = this.data.list[index];
      if (!item || index === this.data.index) return;
      this.setData({ index });
      this.triggerEvent('change', { value: item.value, index });
    }
  }
});
