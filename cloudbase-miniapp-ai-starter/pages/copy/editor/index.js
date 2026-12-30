// 文案工坊编辑页：填表单 → 流式生成 → 可编辑结果 → 复制 / 收藏 / 重新生成
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const ai = require('../../../services/ai');
const { DEFAULT_MODEL, getModel } = require('../../../config/models');
const { t } = require('../../../utils/i18n');
const L = require('../logic');

const DRAFT_DELAY = 500;

createPage({
  i18n: ['editor'],
  data: {
    state: 'loading', // loading | ready | error
    errorInfo: { code: '', message: '' },
    tplName: '',
    tplDesc: '',
    fields: [],
    generating: false,
    result: '',
    hasResult: false,
    faved: false,
    genError: '', // 生成失败的提示（保留已生成的内容）
    notice: '' // 已停止、已降级等说明
  },

  onLoad(query) {
    this.values = {};
    this.templateId = (query && query.id) || '';
    this.init();
  },

  onUnload() {
    this._dead = true;
  },

  // 页面卸载或小程序进后台：停止生成、立刻保存草稿
  onLeave() {
    if (this.task) this.task.stop();
    this.flushDraft();
  },

  // ---------- 初始化 ----------

  init() {
    const tpl = L.getTemplate(this.templateId);
    if (!tpl) {
      this.setData({ state: 'error', errorInfo: { code: 'E_NOT_FOUND', message: t('editor.notFound') } });
      return;
    }
    this.tpl = tpl;
    wx.setNavigationBarTitle({ title: tpl.name });
    // 先放下拉默认值，再用草稿覆盖
    this.values = Object.assign(L.defaultValues(tpl), L.restoreDraft(tpl, storage.getDraft(L.draftName(tpl.id))));
    storage.pushRecent(L.recentEntry(tpl));
    this.setData({ state: 'ready', tplName: tpl.name, tplDesc: tpl.desc, fields: L.fieldRows(tpl, this.values) });
  },

  // 切换语言：模板名称、字段标签、选项都换成当前语言；下拉值按序号换成对应选项
  onLangChange() {
    if (!this.tpl) return;
    this.values = L.normalizeSelects(this.tpl, this.values);
    wx.setNavigationBarTitle({ title: this.tpl.name });
    this.setData({ tplName: this.tpl.name, tplDesc: this.tpl.desc, fields: L.fieldRows(this.tpl, this.values) });
  },

  // 找不到模板时「返回」：有上一页就返回，否则回文案列表
  onBack() {
    if (getCurrentPages().length > 1) wx.navigateBack();
    else wx.redirectTo({ url: '/pages/copy/index' });
  },

  // ---------- 表单 ----------

  onFieldInput(e) {
    this.setValue(e.currentTarget.dataset.key, e.detail.value);
  },

  onPickChoice(e) {
    const { key, name } = e.currentTarget.dataset;
    this.setValue(key, name);
    this.setData({ fields: L.fieldRows(this.tpl, this.values) });
  },

  setValue(key, value) {
    this.values[key] = value;
    this.scheduleDraft();
  },

  // 清空表单：下拉回到默认，同时删除草稿
  onResetForm() {
    return this.$lock('reset', async () => {
      const yes = await this.$confirm({
        title: t('editor.resetTitle'),
        content: t('editor.resetBody'),
        confirmText: t('editor.resetBtn'),
        danger: true
      });
      if (!yes) return;
      this.values = L.defaultValues(this.tpl);
      this.saveDraft();
      this.setData({ fields: L.fieldRows(this.tpl, this.values) });
    });
  },

  // ---------- 草稿 ----------

  scheduleDraft() {
    if (this._draftTimer) clearTimeout(this._draftTimer);
    this._draftTimer = setTimeout(() => this.saveDraft(), DRAFT_DELAY);
  },

  flushDraft() {
    if (this._draftTimer) {
      clearTimeout(this._draftTimer);
      this._draftTimer = null;
    }
    if (this.tpl) this.saveDraft();
  },

  saveDraft() {
    this._draftTimer = null;
    const name = L.draftName(this.tpl.id);
    if (L.hasValues(this.values)) storage.setDraft(name, this.values);
    else storage.remove('draft:' + name);
  },

  // ---------- 生成 ----------

  onGenerate() {
    return this.$lock('generate', async () => {
      const check = L.validate(this.tpl, this.values);
      if (!check.ok) {
        this.$toast(check.message, 'warn');
        return;
      }
      this.flushDraft();
      this.setData({ generating: true, result: '', hasResult: false, faved: false, genError: '', notice: '' });
      let text = '';
      try {
        this.task = L.startGenerate({
          ai,
          model: storage.getSettings().model,
          template: this.tpl,
          values: this.values,
          onText: (delta, full) => {
            text = full;
            if (!this._dead) this.setData({ result: full, hasResult: true });
          },
          onModelReplaced: () =>
            this.$toast(t('editor.modelReplaced', { model: getModel(DEFAULT_MODEL).name }), 'warn', 3000)
        });
        const res = await this.task.done;
        text = res.text || text;
        if (this._dead) return;
        const notes = [];
        if (res.stopped) notes.push(t('editor.stoppedNote'));
        if (res.degraded) notes.push(t('editor.degradedNote'));
        this.setData({
          result: text,
          hasResult: !!text,
          faved: storage.isFav('copy', text),
          notice: notes.join(t('common.sep')),
          genError: res.error ? t('editor.interrupted', { msg: res.error.message, code: res.error.code }) : ''
        });
      } catch (e) {
        if (this._dead) return;
        // 失败时保留已经生成出来的内容，方便用户继续用
        this.setData({
          genError:
            e && e.message
              ? e.code
                ? t('common.withCode', { msg: e.message, code: e.code })
                : e.message
              : t('editor.genFailed'),
          hasResult: !!text,
          result: text
        });
      } finally {
        this.task = null;
        if (!this._dead) this.setData({ generating: false });
      }
    });
  },

  onStop() {
    if (this.task) this.task.stop();
  },

  // ---------- 结果 ----------

  // 用户直接在结果框里改字
  onResultInput(e) {
    const result = e.detail.value;
    this.setData({ result, hasResult: !!result.trim(), faved: storage.isFav('copy', result) });
  },

  onCopy() {
    return this.$lock('copy', async () => {
      if (!this.data.result.trim()) {
        this.$toast(t('editor.nothingToCopy'), 'warn');
        return;
      }
      await this.$copy(this.data.result, t('common.copied'));
    });
  },

  onFav() {
    return this.$lock('fav', async () => {
      const text = this.data.result;
      if (this.data.faved) {
        const fav = storage.listFavs('copy').find((f) => String(f.content).trim() === text.trim());
        if (fav) storage.removeFav(fav.id);
        this.setData({ faved: false });
        this.$toast(t('editor.favRemoved'), 'success');
        return;
      }
      const res = storage.addFav(L.favPayload(this.tpl, text));
      if (res.ok || res.code === 'E_DUP') this.setData({ faved: true });
      if (res.ok) this.$toast(t('editor.favDone'), 'success');
      else this.$toast(res.message || t('editor.favFailed'), res.code === 'E_DUP' ? 'info' : 'error');
    });
  }
});
