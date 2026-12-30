// 内联 SVG 图标
const { iconUri } = require('../../utils/icons');

// 色值和 styles/theme.wxss 一致，取自 design-system/tokens.js / Same colors as styles/theme.wxss (design-system tokens)
const COLORS = {
  light: {
    text: '#1E1A16',
    'text-2': '#5A524B',
    'text-3': '#776E66',
    primary: '#F2620D',
    danger: '#E2383E',
    success: '#1F9D5B',
    'on-primary': '#FFFFFF'
  },
  dark: {
    text: '#F3EEE8',
    'text-2': '#BBB1A7',
    'text-3': '#8E847B',
    primary: '#F56A16',
    danger: '#F2555A',
    success: '#3FCB82',
    'on-primary': '#FFFFFF'
  }
};

Component({
  properties: {
    name: { type: String, value: '' },
    size: { type: Number, value: 40 },
    color: { type: String, value: 'text' },
    theme: { type: String, value: 'light' }
  },
  data: { uri: '' },
  observers: {
    'name, color, theme': function (name, color, theme) {
      const palette = COLORS[theme] || COLORS.light;
      this.setData({ uri: iconUri(name, color.startsWith('#') ? color : palette[color] || palette.text) });
    }
  }
});
