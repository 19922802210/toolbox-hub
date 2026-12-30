// 加载中
Component({
  properties: {
    show: { type: Boolean, value: false },
    text: { type: String, value: '' },
    mode: { type: String, value: 'inline' },
    theme: { type: String, value: 'light' }
  },
  data: { visible: false, label: '' },
  observers: {
    'show, text': function (show, text) {
      this.setData({ visible: show, label: text });
    }
  },
  methods: {
    open(text = '') {
      this.setData({ visible: true, label: text });
    },
    close() {
      this.setData({ visible: false });
    },
    noop() {}
  }
});
