// 随机工具：抽签（不重复抽 N 个）、随机数（范围、个数、是否重复）、掷骰子
// 随机字节优先取 wx.getRandomValues，不支持时退回 Math.random 并在结果下方提示
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

const MODES = ['draw', 'number', 'dice'];
const DICE_COUNTS = [1, 2, 3, 4, 5, 6];

function getRandomBytes(n) {
  return new Promise((resolve) => {
    const fallback = () => resolve({ bytes: L.fallbackBytes(n), secure: false });
    if (typeof wx.getRandomValues !== 'function') {
      fallback();
      return;
    }
    wx.getRandomValues({
      length: n,
      success: (res) => resolve({ bytes: Array.from(new Uint8Array(res.randomValues)), secure: true }),
      fail: fallback
    });
  });
}

createPage({
  i18n: ['tl', 'tool_random'],
  navTitleKey: 'tools.random.name',
  data: {
    mode: 'draw',
    modes: [],
    names: '',
    dedupe: true,
    drawCount: '1',
    namesInfo: '',
    min: '1',
    max: '100',
    numCount: '1',
    unique: true,
    sort: false,
    dice: 1,
    sides: 6,
    diceCounts: DICE_COUNTS,
    sidesList: L.DICE_SIDES,
    error: '',
    result: [],
    resultKind: '',
    totalText: '',
    sourceNote: ''
  },

  onLoad() {
    this.resultText = '';
    storage.pushRecent(tools.recentEntry('random'));
  },

  onLangChange() {
    this.setData({ modes: MODES.map((key) => ({ key, name: t('tool_random.mode_' + key) })) });
    this.syncNames();
  },

  onPickMode(e) {
    this.resultText = '';
    this.setData({ mode: e.currentTarget.dataset.key, error: '', result: [], totalText: '', sourceNote: '' });
  },

  // ---------- 抽签 ----------

  onNames(e) {
    this.setData({ names: e.detail.value, error: '' });
    this.syncNames();
  },

  onToggleDedupe() {
    this.setData({ dedupe: !this.data.dedupe });
    this.syncNames();
  },

  onDrawCount(e) {
    this.setData({ drawCount: e.detail.value, error: '' });
  },

  // 名单统计：共几人、去掉了几个重复
  syncNames() {
    const p = L.parseNames(this.data.names, { dedupe: this.data.dedupe });
    let info = '';
    if (p.names.length) info = t('tool_random.namesInfo', { n: p.names.length });
    if (p.duplicates) info += t('tool_random.dupInfo', { n: p.duplicates });
    this.setData({ namesInfo: info });
  },

  // ---------- 随机数 ----------

  onMin(e) {
    this.setData({ min: e.detail.value, error: '' });
  },
  onMax(e) {
    this.setData({ max: e.detail.value, error: '' });
  },
  onNumCount(e) {
    this.setData({ numCount: e.detail.value, error: '' });
  },
  onToggleUnique() {
    this.setData({ unique: !this.data.unique, error: '' });
  },
  onToggleSort() {
    this.setData({ sort: !this.data.sort });
  },

  // ---------- 骰子 ----------

  onPickDice(e) {
    this.setData({ dice: Number(e.currentTarget.dataset.n), error: '' });
  },
  onPickSides(e) {
    this.setData({ sides: Number(e.currentTarget.dataset.n), error: '' });
  },

  // ---------- 执行 ----------

  // 先检查参数（不白白取随机数），再 await 随机字节，最后交给纯函数
  onGo() {
    return this.$lock('go', async () => {
      const d = this.data;
      let check = '';
      let params;
      if (d.mode === 'draw') {
        params = { names: L.parseNames(d.names, { dedupe: d.dedupe }).names, count: d.drawCount };
        check = L.checkDraw(params.names, params.count);
      } else if (d.mode === 'number') {
        params = { min: d.min, max: d.max, count: d.numCount, unique: d.unique, sort: d.sort };
        const c = L.checkNumbers(params);
        check = c.ok ? '' : c.message;
      } else params = { dice: d.dice, sides: d.sides };
      if (check) {
        this.setData({ error: check, result: [], totalText: '', sourceNote: '' });
        this.resultText = '';
        return;
      }
      const { bytes, secure } = await getRandomBytes(L.bytesNeeded(d.mode, params));
      let r;
      if (d.mode === 'draw') r = L.draw(params.names, params.count, bytes);
      else if (d.mode === 'number') r = L.numbers(params, bytes);
      else r = L.roll(params, bytes);
      if (!r.ok) {
        this.setData({ error: r.message, result: [], totalText: '', sourceNote: '' });
        this.resultText = '';
        return;
      }
      const list = d.mode === 'draw' ? r.picked : d.mode === 'number' ? r.values.map(String) : r.faces.map(String);
      const totalText = d.mode === 'dice' && list.length > 1 ? t('tool_random.total', { n: r.total }) : '';
      this.resultText = list.join(d.mode === 'draw' ? '\n' : ', ') + (totalText ? '\n' + totalText : '');
      this.setData({
        error: '',
        result: list,
        resultKind: d.mode,
        totalText,
        sourceNote: secure ? '' : t('tool_random.fallbackNote')
      });
    });
  },

  onCopy() {
    if (!this.resultText) {
      this.$toast(t('tool_random.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.resultText, t('common.copied')));
  },

  onClear() {
    this.resultText = '';
    this.setData({ names: '', namesInfo: '', error: '', result: [], totalText: '', sourceNote: '' });
  }
});
