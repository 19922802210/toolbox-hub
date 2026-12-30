/* global Component */
/**
 * 图标：<dl-icon name="home" size="24px" color="primary" />
 *
 * size：带单位的字符串原样使用（"24px"、"48rpx"）；纯数字按 rpx 处理（兼容 dinglaoban-toolbox 的写法，size="44" 即 44rpx）。
 * color：令牌名（text / text-2 / text-3 / primary / danger / success / warning / info / on-primary / white），
 *        或任意 CSS 颜色；不填则跟随父元素文字颜色。
 * theme：旧接口的参数，保留但不再需要（颜色由 CSS 变量决定，深浅主题自动适配）。
 */
const COLOR_VARS = {
  text: 'var(--c-text-1)',
  'text-1': 'var(--c-text-1)',
  'text-2': 'var(--c-text-2)',
  'text-3': 'var(--c-text-3)',
  'text-4': 'var(--c-text-4)',
  primary: 'var(--c-primary-vivid)',
  'primary-text': 'var(--c-primary-text)',
  danger: 'var(--c-danger)',
  success: 'var(--c-success)',
  warning: 'var(--c-warning)',
  warn: 'var(--c-warning)',
  info: 'var(--c-info)',
  'on-primary': 'var(--c-text-on-primary)',
  white: '#fff',
  inherit: 'inherit'
};

function sizeOf(size) {
  if (size === null || size === undefined || size === '') return '20px';
  if (typeof size === 'number' || /^\d+(\.\d+)?$/.test(String(size))) return size + 'rpx';
  return String(size);
}

function colorOf(color) {
  if (!color) return '';
  return COLOR_VARS[color] || String(color);
}

Component({
  options: { virtualHost: false },
  properties: {
    name: { type: String, value: '' },
    size: { type: null, value: '' },
    color: { type: String, value: '' },
    spin: { type: Boolean, value: false },
    theme: { type: String, value: '' }
  },
  data: { style: 'width:20px;height:20px' },
  observers: {
    'size, color': function (size, color) {
      const s = sizeOf(size);
      const c = colorOf(color);
      this.setData({ style: `width:${s};height:${s}` + (c ? `;color:${c}` : '') });
    }
  }
});
