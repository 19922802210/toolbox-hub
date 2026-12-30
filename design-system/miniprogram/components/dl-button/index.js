/* global Component */
/**
 * 按钮：<dl-button type="primary" icon="plus" loading="{{saving}}" bind:tap="onSave">保存</dl-button>
 *
 * type：primary（默认）/ secondary / soft / ghost / danger / danger-soft
 * size：sm / md（默认）/ lg；block 占满一行；round 胶囊形
 * loading、disabled 时不触发 tap；throttle 毫秒内重复点击只算一次（默认 500，防重复提交）
 * open-type / form-type 透传给原生 button（分享、选头像、表单提交等），对应事件原样转发。
 * 用了 virtualHost：组件本身不占布局，内部 button 直接参与父级排版；外部样式用 custom-class 或 custom-style。
 */
Component({
  options: { multipleSlots: true, virtualHost: true },
  externalClasses: ['custom-class'],
  properties: {
    customStyle: { type: String, value: '' },
    type: { type: String, value: 'primary' },
    size: { type: String, value: 'md' },
    block: { type: Boolean, value: false },
    round: { type: Boolean, value: false },
    icon: { type: String, value: '' },
    iconRight: { type: String, value: '' },
    text: { type: String, value: '' },
    loading: { type: Boolean, value: false },
    disabled: { type: Boolean, value: false },
    throttle: { type: Number, value: 500 },
    openType: { type: String, value: '' },
    formType: { type: String, value: '' }
  },
  methods: {
    onTap(e) {
      if (this.data.disabled || this.data.loading) return;
      const now = Date.now();
      if (this._last && now - this._last < this.data.throttle) return;
      this._last = now;
      this.triggerEvent('tap', e.detail || {});
    },
    forward(e) {
      this.triggerEvent(e.type, e.detail);
    }
  }
});
