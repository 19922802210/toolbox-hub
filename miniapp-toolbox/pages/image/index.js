// AI 生图页：提示词 + 风格 + 尺寸 → 生成 → 画廊（预览/保存相册/复用/收藏/删除）
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const ai = require('../../services/ai');
const { ERRORS } = require('../../services/ai-core');
const { t } = require('../../utils/i18n');
const L = require('./logic');

const DEFAULT_RATIO = '1:1';

// 把 wx 的回调式接口包成 Promise。失败时 reject 出 {errMsg}
const call = (fn, opts) =>
  new Promise((resolve, reject) => {
    fn(Object.assign({}, opts, { success: resolve, fail: (e) => reject(e || {}) }));
  });

createPage({
  i18n: ['image', 'demoUi'],
  tabIndex: 2,
  data: {
    state: 'loading', // loading | ready | error（error 用于基础库太旧或读取失败）
    errorInfo: { code: '', message: '' },
    prompt: '',
    canGenerate: false,
    maxChars: L.MAX_PROMPT_CHARS,
    styleKey: '',
    styles: L.styleRows(''),
    ratio: DEFAULT_RATIO,
    sizes: L.sizeRows(DEFAULT_RATIO),
    generating: false,
    slow: false,
    genError: null, // {text, retryable}
    skeletonRatio: DEFAULT_RATIO,
    gallery: []
  },

  // 切换语言：重算风格名、画廊提示文案
  onLangChange() {
    this.setData({ styles: L.styleRows(this.data.styleKey) });
    if (this.data.state === 'ready') this.refreshGallery();
  },

  onLoad() {
    this.init();
  },

  onShow() {
    if (this.data.state !== 'ready') return;
    this.refreshGallery(); // 导入备份、别处删除后回到本页要刷新
    this.takePendingPrompt();
  },

  // 生图请求无法中途取消：离开页面后结果仍会入库，只是不再刷新界面
  onUnload() {
    this._dead = true;
  },

  // ---------- 初始化 ----------

  init() {
    this.setData({ state: 'loading' });
    try {
      const support = ai.support();
      if (!support.image) {
        this.setData({
          state: 'error',
          errorInfo: { code: 'E_SDK_MISSING', message: support.reason || ERRORS.E_SDK_MISSING[0] }
        });
        return;
      }
      this.setData({ state: 'ready', gallery: L.decorateGallery(storage.listGallery()) });
      this.takePendingPrompt();
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_LOAD', message: t('image.loadFailed') } });
    }
  },

  onReload() {
    this.init();
  },

  refreshGallery() {
    this.setData({ gallery: L.decorateGallery(storage.listGallery()) });
  },

  // 首页/收藏带来的提示词放进输入框
  takePendingPrompt() {
    const app = getApp();
    const p = app.globalData.pendingPrompt;
    if (!p || p.target !== 'image') return;
    app.globalData.pendingPrompt = null;
    this.setPrompt(String(p.text || ''));
  },

  setPrompt(text) {
    const value = L.clampPrompt(text);
    this.setData({ prompt: value, canGenerate: !!value.trim() });
  },

  // ---------- 输入区 ----------

  onInput(e) {
    this.setPrompt(e.detail.value);
  },

  onClearPrompt() {
    this.setPrompt('');
  },

  onPickStyle(e) {
    const styleKey = L.toggleStyle(this.data.styleKey, e.currentTarget.dataset.key);
    this.setData({ styleKey, styles: L.styleRows(styleKey) });
  },

  onPickSize(e) {
    const ratio = e.currentTarget.dataset.ratio;
    this.setData({ ratio, sizes: L.sizeRows(ratio) });
  },

  // ---------- 生成（失败后点同一个按钮即重试） ----------

  onGenerate() {
    return this.$lock('generate', async () => {
      const v = L.validatePrompt(this.data.prompt);
      if (!v.ok) {
        this.$toast(v.message, 'warn');
        return;
      }
      const { ratio, styleKey } = this.data;
      this.setData({ generating: true, slow: false, genError: null, skeletonRatio: ratio });
      try {
        const { saved } = await L.generate({
          ai,
          storage,
          removeFile: (p) => this.removeFile(p),
          prompt: L.composePrompt(v.text, styleKey),
          size: L.sizeFor(ratio),
          onSlow: () => {
            if (!this._dead) this.setData({ slow: true });
          }
        });
        if (this._dead) return;
        this.refreshGallery();
        if (saved.persisted) this.$toast(t('image.done'), 'success');
        else this.$toast(this.unsavedText(saved), 'warn', 4000);
      } catch (e) {
        if (this._dead) return;
        this.setData({
          genError: {
            text:
              e && e.message
                ? e.code
                  ? t('common.withCode', { msg: e.message, code: e.code })
                  : e.message
                : t('image.genFailed'),
            retryable: !e || e.retryable !== false
          }
        });
      } finally {
        if (!this._dead) this.setData({ generating: false, slow: false });
      }
    });
  },

  // 图片没存进本机时的说明
  unsavedText(saved) {
    if (saved.reason === 'domain')
      return t('image.unsavedDomain', { host: saved.host || t('image.unsavedHostFallback') });
    if (saved.reason === 'quota') return t('image.unsavedQuota');
    return t('image.unsavedOther');
  },

  // ---------- 画廊 ----------

  findItem(id) {
    return this.data.gallery.find((g) => g.id === id);
  },

  onTapItem(e) {
    const g = this.findItem(e.currentTarget.dataset.id);
    if (!g) return;
    if (!g.usable) {
      this.$toast(t('image.unusable', { notice: g.notice }), 'info');
      return;
    }
    wx.previewImage({ urls: [g.src], current: g.src, fail: () => this.$toast(t('image.previewFailed'), 'error') });
  },

  // 点「更多」和长按都打开同一个菜单
  onItemMore(e) {
    return this.openItemMenu(e.currentTarget.dataset.id);
  },

  onLongPressItem(e) {
    return this.openItemMenu(e.currentTarget.dataset.id);
  },

  async openItemMenu(id) {
    const g = this.findItem(id);
    if (!g) return;
    const fav = this.findFav(g.prompt);
    const key = await this.$menu({ title: t('image.menuTitle'), items: L.menuItems(g, !!fav) });
    if (key === 'reuse') this.reuse(g);
    else if (key === 'copy') this.$copy(g.prompt, t('image.promptCopied'));
    else if (key === 'fav') await this.addFavorite(g);
    else if (key === 'unfav') await this.removeFavorite(fav);
    else if (key === 'save') await this.saveToAlbum(g);
    else if (key === 'delete') await this.removeItem(g);
  },

  findFav(prompt) {
    return storage.listFavs('image-prompt').find((f) => String(f.content).trim() === String(prompt).trim());
  },

  reuse(g) {
    // 已含风格词的完整提示词放回输入框，风格选择清空，避免重复拼接
    this.setPrompt(g.prompt);
    this.setData({ styleKey: '', styles: L.styleRows('') });
    this.$toast(t('image.putInInput'), 'success');
  },

  addFavorite(g) {
    return this.$lock('fav', async () => {
      const res = storage.addFav(L.favPayload(g));
      if (res.ok) this.$toast(t('image.favDone'), 'success');
      else this.$toast(res.message || t('chat.favFailed'), res.code === 'E_DUP' ? 'info' : 'error');
    });
  },

  removeFavorite(fav) {
    return this.$lock('fav', async () => {
      if (!fav) return;
      const res = storage.removeFav(fav.id);
      this.$toast(res.ok ? t('image.favRemoved') : res.message || t('common.opFailed'), res.ok ? 'success' : 'error');
    });
  },

  // 删除记录，并删除本机图片文件
  removeItem(g) {
    return this.$lock('delete', async () => {
      const yes = await this.$confirm({
        title: t('image.deleteTitle'),
        content: t('image.deleteBody'),
        confirmText: t('common.delete'),
        danger: true
      });
      if (!yes) return;
      const res = storage.removeGallery(g.id);
      if (!res.ok) {
        this.$toast(res.message || t('common.deleteFailed'), 'error');
        return;
      }
      const file = L.savedFilePath(res.data);
      if (file) this.removeFile(file);
      this.refreshGallery();
      this.$toast(t('common.deleted'), 'success');
    });
  },

  removeFile(filePath) {
    try {
      wx.getFileSystemManager().removeSavedFile({ filePath, fail() {} });
    } catch (e) {
      /* 文件已不存在时忽略 */
    }
  },

  // ---------- 保存到相册 ----------

  saveToAlbum(g) {
    return this.$lock('save', async () => {
      const plan = L.albumPlan(g);
      if (plan === 'unavailable') {
        this.$toast(t('image.noFile'), 'warn');
        return;
      }
      let path = g.src;
      if (plan === 'download') {
        // 远程图：先下载成临时文件才能存相册
        try {
          const res = await call(wx.downloadFile, { url: g.src });
          if (res.statusCode !== 200) {
            const msg = 'download status ' + res.statusCode;
            throw Object.assign(new Error(msg), { errMsg: msg });
          }
          path = res.tempFilePath;
        } catch (e) {
          this.$toast(L.downloadFailText(e && e.errMsg, g.src), 'error', 5000);
          return;
        }
      }
      if (plan === 'package') {
        // 包内图片不能直接存相册，getImageInfo 会给出临时路径
        try {
          path = (await call(wx.getImageInfo, { src: g.src })).path;
        } catch (e) {
          this.$toast(t('image.saveFailed'), 'error');
          return;
        }
      }
      try {
        await call(wx.saveImageToPhotosAlbum, { filePath: path });
        this.$toast(t('image.savedAlbum'), 'success');
      } catch (e) {
        const msg = e && e.errMsg;
        if (L.isUserCancel(msg)) return;
        if (L.isAuthDenied(msg)) {
          const go = await this.$confirm({
            title: t('image.permTitle'),
            content: t('image.permBody'),
            confirmText: t('image.goSettings')
          });
          if (go) wx.openSetting({});
          return;
        }
        this.$toast(t('image.saveFailed'), 'error');
      }
    });
  }
});
