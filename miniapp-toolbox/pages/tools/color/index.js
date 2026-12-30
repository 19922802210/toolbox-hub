// 颜色转换：HEX / RGB / HSL 任意一种输入，实时给出另外两种写法、预览色块和与白色 / 黑色的对比度
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

// 示例色：本应用的主题橙、深蓝、成功绿、深灰
const SAMPLES = ['#FF7A1A', '#1E40AF', '#2EA36B', '#6F5F50'];

createPage({
  i18n: ['tl', 'tool_color'],
  navTitleKey: 'tools.color.name',
  data: {
    input: '',
    samples: SAMPLES,
    hex: '',
    rows: [],
    contrast: [],
    better: '',
    note: '',
    error: ''
  },

  onLoad() {
    this.res = null;
    storage.pushRecent(tools.recentEntry('color'));
  },

  onLangChange() {
    this.calc();
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
    this.calc();
  },

  onSample(e) {
    this.setData({ input: e.currentTarget.dataset.value });
    this.calc();
  },

  calc() {
    const input = this.data.input;
    if (!String(input || '').trim()) {
      this.res = null;
      this.setData({ hex: '', rows: [], contrast: [], better: '', note: '', error: '' });
      return;
    }
    const r = L.analyze(input);
    if (!r.ok) {
      this.res = null;
      this.setData({ hex: '', rows: [], contrast: [], better: '', note: '', error: r.message });
      return;
    }
    this.res = r;
    this.setData({
      error: '',
      hex: r.hex,
      rows: [
        { key: 'hex', label: 'HEX', value: r.hex },
        { key: 'rgb', label: 'RGB', value: r.rgb },
        { key: 'hsl', label: 'HSL', value: r.hsl }
      ],
      contrast: [
        {
          key: 'white',
          label: t('tool_color.vsWhite'),
          ratio: r.white.ratioText,
          level: r.white.level.text,
          pass: r.white.level.pass
        },
        {
          key: 'black',
          label: t('tool_color.vsBlack'),
          ratio: r.black.ratioText,
          level: r.black.level.text,
          pass: r.black.level.pass
        }
      ],
      better: r.better === 'white' ? t('tool_color.betterWhite') : t('tool_color.betterBlack'),
      note: r.note
    });
  },

  onCopyRow(e) {
    const value = e.currentTarget.dataset.value;
    if (!value) {
      this.$toast(t('tool_color.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(value, t('common.copied')));
  },

  onCopy() {
    if (!this.res) {
      this.$toast(t('tool_color.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.toText(this.res), t('common.copied')));
  },

  onClear() {
    this.res = null;
    this.setData({ input: '', hex: '', rows: [], contrast: [], better: '', note: '', error: '' });
  }
});
