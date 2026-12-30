// 轻提示
const ICON = { success: 'check', error: 'alert', warn: 'alert', info: 'info' };
const COLOR = { success: 'success', error: 'danger', warn: 'primary', info: 'primary' };

Component({
  data: { visible: false, text: '', icon: 'info', color: 'primary', theme: 'light' },
  lifetimes: {
    detached() {
      clearTimeout(this.timer);
    }
  },
  methods: {
    show({ text, type = 'info', duration = 2000, theme = 'light' } = {}) {
      clearTimeout(this.timer);
      this.setData({ visible: true, text, theme, icon: ICON[type] || 'info', color: COLOR[type] || 'primary' });
      this.timer = setTimeout(() => this.hide(), duration);
    },
    hide() {
      this.setData({ visible: false });
    }
  }
});
