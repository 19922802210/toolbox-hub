// 倒数日 / 纪念日：本地列表增删改、每年重复、置顶到首页（最多 3 条）
// 数据存在 storage 的 'countdowns' 里，随数据备份导出；读到损坏的数据时先另存一份原值再覆盖
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t } = require('../../../utils/i18n');

const BROKEN_KEY = 'countdowns:broken';
const emptyForm = () => ({ title: '', date: '', repeat: 'none', pinned: false });

createPage({
  i18n: ['tl', 'tool_countdown'],
  navTitleKey: 'tools.countdown.name',
  data: {
    state: 'loading', // loading | ready | error
    errorInfo: { code: '', message: '' },
    form: emptyForm(),
    editingId: '',
    formError: '',
    list: [],
    countText: '',
    brokenNote: ''
  },

  onLoad() {
    storage.pushRecent(tools.recentEntry('countdown'));
    this.load();
  },

  // 从别的页面回来（例如导入了备份）时重读；跨过零点天数也会更新。第一次显示紧跟 onLoad，不重复读
  onShow() {
    if (this._shown) this.load();
    this._shown = true;
  },

  onLangChange() {
    if (this.store) this.render();
  },

  load() {
    try {
      const raw = storage.get(L.STORE_KEY, null);
      this.store = L.normalize(raw);
      // 原值存在但结构不对：标记一下，第一次保存前另存原值
      this.broken = raw !== null && L.validateStore(raw) !== '' ? raw : null;
      this.setData({
        state: 'ready',
        brokenNote: this.broken ? t('tool_countdown.brokenNote', { n: this.store.items.length }) : ''
      });
      this.render();
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_READ', message: t('common.readLocalFailed') } });
    }
  },

  onRetry() {
    this.setData({ state: 'loading' });
    this.load();
  },

  render() {
    const list = L.rows(this.store, L.todayText(new Date()));
    this.setData({
      list,
      countText: t('tool_countdown.countText', {
        n: list.length,
        max: L.MAX_ITEMS,
        p: list.filter((x) => x.pinned).length,
        pmax: L.MAX_PINNED
      })
    });
  },

  // 写入存储：失败时提示，内存里的数据回到写入前
  persist(next) {
    if (this.broken) {
      storage.set(BROKEN_KEY, this.broken);
      this.broken = null;
      this.setData({ brokenNote: '' });
    }
    const res = storage.set(L.STORE_KEY, next);
    if (!res.ok) {
      this.$toast(res.message || t('common.saveFailed'), 'error');
      return false;
    }
    this.store = next;
    this.render();
    return true;
  },

  // ---------- 表单 ----------

  onTitle(e) {
    this.setData({ 'form.title': e.detail.value, formError: '' });
  },

  onPickDate(e) {
    this.setData({ 'form.date': e.detail.value, formError: '' });
  },

  onToday() {
    this.setData({ 'form.date': L.todayText(new Date()), formError: '' });
  },

  onPickRepeat(e) {
    this.setData({ 'form.repeat': e.currentTarget.dataset.key });
  },

  onTogglePinForm() {
    this.setData({ 'form.pinned': !this.data.form.pinned });
  },

  onSave() {
    return this.$lock('save', async () => {
      const { form, editingId } = this.data;
      const r = editingId
        ? L.updateItem(this.store, editingId, form)
        : L.addItem(this.store, form, { id: L.newId(), now: Date.now() });
      if (!r.ok) {
        this.setData({ formError: r.message });
        return;
      }
      if (!this.persist(r.store)) return;
      this.setData({ form: emptyForm(), editingId: '', formError: '' });
      this.$toast(editingId ? t('tool_countdown.updated') : t('tool_countdown.added'), 'success');
    });
  },

  onCancelEdit() {
    this.setData({ form: emptyForm(), editingId: '', formError: '' });
  },

  // ---------- 列表 ----------

  findItem(id) {
    return this.store.items.find((x) => x.id === id) || null;
  },

  onEdit(e) {
    const item = this.findItem(e.currentTarget.dataset.id);
    if (!item) return;
    this.setData({
      editingId: item.id,
      form: { title: item.title, date: item.date, repeat: item.repeat, pinned: item.pinned },
      formError: ''
    });
    if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 200, fail() {} });
  },

  onTogglePin(e) {
    const id = e.currentTarget.dataset.id;
    return this.$lock('pin', async () => {
      const r = L.togglePin(this.store, id);
      if (!r.ok) {
        this.$toast(r.message, 'warn');
        return;
      }
      if (this.persist(r.store))
        this.$toast(r.pinned ? t('tool_countdown.pinned') : t('tool_countdown.unpinned'), 'success');
    });
  },

  onDelete(e) {
    const id = e.currentTarget.dataset.id;
    const item = this.findItem(id);
    if (!item) return undefined;
    return this.$lock('delete', async () => {
      const yes = await this.$confirm({
        title: t('tool_countdown.deleteTitle'),
        content: t('tool_countdown.deleteBody', { title: item.title }),
        confirmText: t('common.delete'),
        danger: true
      });
      if (!yes) return;
      const r = L.removeItem(this.store, id);
      if (!r.ok) {
        this.$toast(r.message, 'error');
        return;
      }
      if (!this.persist(r.store)) return;
      if (this.data.editingId === id) this.setData({ form: emptyForm(), editingId: '' });
      this.$toast(t('common.deleted'), 'success');
    });
  },

  onCopyItem(e) {
    const row = this.data.list.find((x) => x.id === e.currentTarget.dataset.id);
    if (!row) {
      this.$toast(t('tool_countdown.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(row.copy, t('common.copied')));
  },

  // 复制全部：每条一行
  onCopy() {
    if (!this.data.list.length) {
      this.$toast(t('tool_countdown.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(this.data.list.map((x) => x.copy).join('\n'), t('common.copied')));
  }
});
