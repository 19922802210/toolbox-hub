// 骨架屏
Component({
  properties: {
    rows: { type: Number, value: 3 },
    image: { type: Boolean, value: false },
    ratio: { type: String, value: '1:1' },
    theme: { type: String, value: 'light' }
  },
  data: { list: [0, 1, 2], pad: 100 },
  observers: {
    rows(rows) {
      this.setData({ list: Array.from({ length: rows }, (_, i) => i) });
    },
    ratio(ratio) {
      const [w, h] = String(ratio).split(':').map(Number);
      this.setData({ pad: w && h ? (h / w) * 100 : 100 });
    }
  }
});
