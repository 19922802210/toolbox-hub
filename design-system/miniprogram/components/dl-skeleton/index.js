/* global Component */
/**
 * 骨架屏：<dl-skeleton preset="list" count="4" />
 * preset：text（默认，rows 行文字）/ list（头像 + 两行）/ card（大图 + 文字）/ grid（宫格）/ detail（头图 + 段落）/ chat（对话气泡）
 * 兼容 dinglaoban-toolbox 的 dl-skeleton：rows / image / ratio / theme。
 * 骨架要和真实布局一致，避免加载完成时跳动。
 */
const ui = require('../../utils/dl-ui');

Component({
  properties: {
    preset: { type: String, value: 'text' },
    rows: { type: Number, value: 3 },
    count: { type: Number, value: 3 },
    image: { type: Boolean, value: false },
    ratio: { type: String, value: '16:9' },
    animated: { type: Boolean, value: true },
    theme: { type: String, value: '' }
  },
  data: { rowList: [0, 1, 2], items: [0, 1, 2], pad: 56.25, dlt: ui.messages() },
  lifetimes: {
    attached() {
      this._offLocale = ui.onLocaleChange(() => this.setData({ dlt: ui.messages() }));
    },
    detached() {
      if (this._offLocale) this._offLocale();
    }
  },
  observers: {
    'rows, count, ratio': function (rows, count, ratio) {
      const [w, h] = String(ratio).split(':').map(Number);
      this.setData({
        rowList: Array.from({ length: Math.max(1, rows) }, (_, i) => i),
        items: Array.from({ length: Math.max(1, count) }, (_, i) => i),
        pad: w && h ? (h / w) * 100 : 56.25
      });
    }
  }
});
