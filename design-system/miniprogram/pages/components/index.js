/* global Page */
// 组件：按钮、分段控件、数据卡片、搜索、列表行、标签、头像、表单
const ui = require('../../utils/dl-ui');
const chart = require('../../utils/dl-chart');
const dlTheme = require('../../behaviors/dl-theme');
const demo = require('../../data/demo');

Page({
  behaviors: [dlTheme],
  data: {
    size: 'md',
    sizes: [
      { text: '小', value: 'sm' },
      { text: '中', value: 'md' },
      { text: '大', value: 'lg' }
    ],
    saving: false,
    kpis: [],
    keyword: '',
    people: demo.PEOPLE,
    shown: demo.PEOPLE,
    remind: true,
    switchColor: ui.color('primary', 'light'),
    form: { name: '', area: 0 },
    areas: ['A 区 · 一楼', 'B 区 · 二楼', 'C 区 · 地下车库'],
    nameError: ''
  },

  onShow() {
    ui.selectTab(this, 1);
  },

  // 趋势图和 switch 只认色值，主题变了重新取色（dl-theme 行为会调用）
  onDlThemeChange(theme) {
    this.setData({
      switchColor: ui.color('primary', theme),
      kpis: demo.KPIS.map((k) =>
        Object.assign({}, k, {
          // 卡片宽度随屏幕变，stretch 让线条横向铺满且线宽不变
          spark: chart.sparklineUri(k.trend, { width: 140, height: 36, color: ui.color(k.tone, theme), stretch: true })
        })
      )
    });
  },

  onSize(e) {
    this.setData({ size: e.detail.value });
  },

  onPrimary() {
    ui.toast(this, '主按钮：每屏只放一个最重要的操作', 'info');
  },

  onSoft() {
    ui.toast(this, '浅色按钮：次要但常用的操作', 'info');
  },

  onSecondary() {
    ui.toast(this, '描边按钮：取消、返回这类中性操作', 'info');
  },

  onGhost() {
    ui.toast(this, '文字按钮：放在卡片角落的轻操作', 'info');
  },

  // 模拟保存 1.2 秒：处理中按钮转圈且不能重复点
  onSave() {
    if (this.data.saving) return;
    this.setData({ saving: true });
    setTimeout(() => {
      this.setData({ saving: false });
      ui.toast(this, '已保存到本机', 'success');
    }, 1200);
  },

  onDelete() {
    ui.confirm(this, { title: '删除这条记录？', content: '删除后无法恢复。', confirmText: '删除', danger: true }).then(
      (ok) => {
        ui.toast(this, ok ? '已删除（演示，不会真的删除）' : '已取消', ok ? 'success' : 'info');
      }
    );
  },

  onKeyword(e) {
    const kw = String(e.detail.value || '').trim();
    this.setData({
      keyword: kw,
      shown: kw ? this.data.people.filter((p) => (p.name + p.role).includes(kw)) : this.data.people
    });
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
    ui.toast(this, on ? '已开启提前提醒' : '已关闭提前提醒', 'info');
  },

  onName(e) {
    this.setData({ 'form.name': e.detail.value, nameError: '' });
  },

  onArea(e) {
    this.setData({ 'form.area': Number(e.detail.value) });
  },

  onSubmit() {
    const name = this.data.form.name.trim();
    if (!name || name.length > 10) {
      this.setData({ nameError: '请填写值班人（最多 10 个字）' });
      return;
    }
    ui.toast(this, `已保存：${name} · ${this.data.areas[this.data.form.area]}`, 'success');
  }
});
