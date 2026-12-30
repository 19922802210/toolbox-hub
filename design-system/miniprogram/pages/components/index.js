/* global Page */
// 组件：按钮、分段控件、数据卡片、搜索、列表行、标签、头像、表单
// Components: buttons, segmented control, data cards, search, list rows, tags, avatars, form
const ui = require('../../utils/dl-ui');
const chart = require('../../utils/dl-chart');
const dlTheme = require('../../behaviors/dl-theme');
const demoLang = require('../../behaviors/demo-lang');
const i18n = require('../../data/i18n');
const demo = require('../../data/demo');

const SIZES = ['sm', 'md', 'lg'];

Page({
  behaviors: [dlTheme, demoLang],
  data: {
    i18n: 'components',
    size: 'md',
    sizes: [],
    saving: false,
    kpis: [],
    keyword: '',
    noMatch: '',
    people: demo.PEOPLE,
    shown: demo.PEOPLE,
    remind: true,
    switchColor: ui.color('primary', 'light'),
    form: { name: '', area: 0 },
    nameError: ''
  },

  onShow() {
    ui.selectTab(this, 1);
  },

  // 趋势图和 switch 只认色值，主题变了重新取色（dl-theme 行为会调用）
  onDlThemeChange(theme) {
    this._theme = theme;
    this.buildKpis();
    this.setData({ switchColor: ui.color('primary', theme) });
  },

  // 语言变了：分段文字、人员、数据卡片换成对应语言（demo-lang 行为会调用）
  onLangChange(lang, L) {
    this._lang = lang;
    const people = demo.localized(lang).PEOPLE;
    this.setData({
      sizes: SIZES.map((value, i) => ({ text: L.sizes[i], value })),
      people,
      nameError: this.data.nameError ? L.onDutyError : ''
    });
    this.filter(this.data.keyword);
    this.buildKpis();
  },

  buildKpis() {
    const theme = this._theme || ui.currentTheme();
    this.setData({
      kpis: demo.localized(this._lang).KPIS.map((k) =>
        Object.assign({}, k, {
          // 卡片宽度随屏幕变，stretch 让线条横向铺满且线宽不变
          spark: chart.sparklineUri(k.trend, { width: 140, height: 36, color: ui.color(k.tone, theme), stretch: true })
        })
      )
    });
  },

  // 搜索不分大小写（英文人名）
  filter(keyword) {
    const kw = String(keyword || '').trim();
    const low = kw.toLowerCase();
    this.setData({
      keyword: kw,
      noMatch: i18n.fmt(this.data.L.noMatch, { keyword: kw }),
      shown: kw ? this.data.people.filter((p) => (p.name + p.role).toLowerCase().includes(low)) : this.data.people
    });
  },

  onSize(e) {
    this.setData({ size: e.detail.value });
  },

  onPrimary() {
    ui.toast(this, this.data.L.primaryToast, 'info');
  },

  onSoft() {
    ui.toast(this, this.data.L.softToast, 'info');
  },

  onSecondary() {
    ui.toast(this, this.data.L.secondaryToast, 'info');
  },

  onGhost() {
    ui.toast(this, this.data.L.ghostToast, 'info');
  },

  // 模拟保存 1.2 秒：处理中按钮转圈且不能重复点
  onSave() {
    if (this.data.saving) return;
    this.setData({ saving: true });
    setTimeout(() => {
      this.setData({ saving: false });
      ui.toast(this, this.data.L.common.saved, 'success');
    }, 1200);
  },

  onDelete() {
    const L = this.data.L;
    ui.confirm(this, { title: L.deleteTitle, content: L.deleteContent, confirmText: L.deleteOk, danger: true }).then(
      (ok) => {
        ui.toast(this, ok ? L.deleted : L.common.cancelled, ok ? 'success' : 'info');
      }
    );
  },

  onKeyword(e) {
    this.filter(e.detail.value);
  },

  onPerson(e) {
    const p = this.data.people.find((x) => x.id === e.currentTarget.dataset.id);
    ui.toast(this, p.name + ' · ' + p.status, 'info');
  },

  onRemind(e) {
    this.setRemind(e.detail.value);
  },

  // 点整行也能切换开关（点击区域比开关本身大，更好按）
  onRemindRow() {
    this.setRemind(!this.data.remind);
  },

  setRemind(on) {
    this.setData({ remind: on });
    ui.toast(this, on ? this.data.L.remindOn : this.data.L.remindOff, 'info');
  },

  onName(e) {
    this.setData({ 'form.name': e.detail.value, nameError: '' });
  },

  onArea(e) {
    this.setData({ 'form.area': Number(e.detail.value) });
  },

  onSubmit() {
    const L = this.data.L;
    const name = this.data.form.name.trim();
    if (!name || name.length > 10) {
      this.setData({ nameError: L.onDutyError });
      return;
    }
    ui.toast(this, i18n.fmt(L.submitted, { name, area: L.areas[this.data.form.area] }), 'success');
  }
});
