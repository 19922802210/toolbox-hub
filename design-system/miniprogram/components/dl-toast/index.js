/* global Component */
/**
 * 轻提示：页面放 <dl-toast id="dl-toast" />，调用 this.selectComponent('#dl-toast').show({ text, type, duration })
 * 或用 utils/dl-ui.js 的 toast(page, text, type)。
 * type：info / success / error / warning（兼容旧写法 warn）/ loading（不自动消失，hide() 关闭）
 * 接口与 dinglaoban-toolbox 的 dl-toast 一致（show({ text, type, duration, theme }) / hide()）。
 */
const ICON = {
  success: 'check-circle-fill',
  error: 'x-circle-fill',
  warning: 'warning-fill',
  warn: 'warning-fill',
  info: 'info-fill'
};

Component({
  data: { visible: false, leaving: false, text: '', type: 'info', icon: 'info-fill' },
  lifetimes: {
    detached() {
      clearTimeout(this._timer);
      clearTimeout(this._leave);
    }
  },
  methods: {
    show(opts) {
      const o = opts || {};
      const type = o.type === 'loading' || ICON[o.type] ? o.type : 'info';
      clearTimeout(this._timer);
      clearTimeout(this._leave);
      this.setData({
        visible: true,
        leaving: false,
        text: String(o.text == null ? '' : o.text),
        type: type === 'warn' ? 'warning' : type,
        icon: ICON[type] || ''
      });
      const duration = o.duration == null ? (type === 'error' ? 3000 : 2000) : o.duration;
      if (type !== 'loading' && duration > 0) this._timer = setTimeout(() => this.hide(), duration);
    },
    hide() {
      if (!this.data.visible) return;
      this.setData({ leaving: true });
      this._leave = setTimeout(() => this.setData({ visible: false, leaving: false }), 160);
    }
  }
});
