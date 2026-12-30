/* global Component */
Component({
  options: { multipleSlots: true },
  properties: { name: { type: String, value: '' } },
  data: { times: 0 },
  methods: {
    onTap() {
      this.setData({ times: this.data.times + 1 });
      this.triggerEvent('hello', { name: this.data.name });
    }
  }
});
