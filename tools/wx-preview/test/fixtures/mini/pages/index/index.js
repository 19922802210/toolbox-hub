/* global Page */
const util = require('../../util');
Page({
  data: {
    count: 0,
    list: [
      { id: 'a', name: '张三' },
      { id: 'b', name: '李四' }
    ],
    show: true
  },
  onLoad() {
    this.setData({ greet: util.greet('丁老板') });
  },
  onAdd() {
    this.setData({ count: this.data.count + 1 });
  },
  onHello(e) {
    this.setData({ last: e.detail.name });
  }
});
