// 首页个性化：问候里的称呼（可不填）、首页「常用工具」（最多 8 个工具或模板，可排序、移除、添加、恢复默认）
// 都存在本地设置里，随数据备份导出
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const prefs = require('../../utils/prefs');
const { t } = require('../../utils/i18n');
const L = require('./logic');

const TABS = ['tool', 'copy'];

createPage({
  i18n: ['personalize'],
  data: {
    state: 'loading', // loading | ready | error
    errorInfo: { code: '', message: '' },
    nickname: '',
    nameInput: '',
    preview: '',
    pins: [],
    countText: '',
    full: false,
    tab: 'tool',
    tabs: [],
    groups: []
  },

  onShow() {
    this.refresh();
  },

  onLangChange() {
    this.setData({ tabs: TABS.map((key) => ({ key, name: t('personalize.tab_' + key) })) });
    if (this.data.state === 'ready') this.refresh();
  },

  refresh() {
    try {
      const p = prefs.read(storage.getSettings());
      this.pins = p.pins;
      this.enabled = p.enabled;
      this.setData({
        state: 'ready',
        nickname: p.nickname,
        nameInput: this.nameDirty ? this.data.nameInput : p.nickname,
        preview: L.preview(this.nameDirty ? this.data.nameInput : p.nickname),
        pins: L.pinRows(p.pins, p.enabled),
        countText: L.countText(p.pins),
        full: p.pins.length >= prefs.MAX_PINS,
        groups: L.candidateGroups(this.data.tab, p.pins, p.enabled)
      });
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('common.readLocalFailed') } });
    }
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.refresh();
  },

  // 写设置；失败时提示并保持原样
  save(patch, okText) {
    const res = storage.patchSettings(patch);
    if (!res.ok) {
      this.$toast(res.message || t('common.saveFailed'), 'error');
      return false;
    }
    this.refresh();
    if (okText) this.$toast(okText, 'success');
    return true;
  },

  // ---------- 称呼 ----------

  onNameInput(e) {
    this.nameDirty = true;
    this.setData({ nameInput: e.detail.value, preview: L.preview(e.detail.value) });
  },

  onSaveName() {
    return this.$lock('name', async () => {
      const c = prefs.checkNickname(this.data.nameInput);
      if (!c.ok) {
        this.$toast(c.message, 'warn');
        return;
      }
      this.nameDirty = false;
      this.save({ nickname: c.value }, c.value ? t('personalize.nameSaved') : t('personalize.nameCleared'));
    });
  },

  onClearName() {
    return this.$lock('name', async () => {
      this.nameDirty = false;
      this.save({ nickname: '' }, t('personalize.nameCleared'));
    });
  },

  // ---------- 常用 ----------

  onMoveUp(e) {
    const r = prefs.movePin(this.pins, e.currentTarget.dataset.key, -1);
    if (r.moved) this.save({ pins: r.pins });
  },

  onMoveDown(e) {
    const r = prefs.movePin(this.pins, e.currentTarget.dataset.key, 1);
    if (r.moved) this.save({ pins: r.pins });
  },

  onRemove(e) {
    const r = prefs.removePin(this.pins, e.currentTarget.dataset.key);
    this.save({ pins: r.pins }, t('personalize.removed'));
  },

  onPickTab(e) {
    this.setData({
      tab: e.currentTarget.dataset.key,
      groups: L.candidateGroups(e.currentTarget.dataset.key, this.pins, this.enabled)
    });
  },

  // 候选 chip：已固定的再点一次就移除
  onToggleCandidate(e) {
    const key = e.currentTarget.dataset.key;
    if (this.pins.includes(key)) {
      this.save({ pins: prefs.removePin(this.pins, key).pins }, t('personalize.removed'));
      return;
    }
    const r = prefs.addPin(this.pins, key);
    if (!r.ok) {
      this.$toast(r.message, 'warn');
      return;
    }
    this.save({ pins: r.pins }, t('personalize.added'));
  },

  onReset() {
    return this.$lock('reset', async () => {
      const yes = await this.$confirm({
        title: t('personalize.resetTitle'),
        content: t('personalize.resetBody'),
        confirmText: t('personalize.resetBtn'),
        danger: true
      });
      if (!yes) return;
      this.save({ pins: prefs.DEFAULT_PINS.slice() }, t('personalize.resetDone'));
    });
  },

  onOpenPacks() {
    this.$go('/pages/packs/index');
  }
});
