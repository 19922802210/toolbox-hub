// AI 对话页：多会话、流式回复、模型/提示词/参数设置
const { createPage } = require('../../utils/page');
const { storage } = require('../../utils/storage');
const ai = require('../../services/ai');
const { getModel, resolveModel } = require('../../config/models');
const { PROMPT_PRESETS, CHIPS } = require('../../config/chat-presets');
const prefs = require('../../utils/prefs');
const { t } = require('../../utils/i18n');
const L = require('./logic');

const DRAFT_NAME = 'chat';
const DRAFT_DELAY = 400;

createPage({
  tabIndex: 1,
  i18n: ['chat'],
  data: {
    state: 'loading', // loading | empty | ready | error
    errorInfo: { code: '', message: '' },
    sessions: [],
    currentId: '',
    title: '', // 空串表示还没有会话，界面显示当前语言的「新对话」
    messages: [],
    generating: false,
    input: '',
    inputH: 48,
    canSend: false,
    focus: false,
    scrollTop: 0,
    drawer: false,
    sheet: '', // '' | model | settings
    model: 'hy4-flash',
    modelName: '',
    models: [],
    promptId: 'general',
    prompts: [],
    promptPreview: '',
    customPrompts: [],
    packIds: ['general'], // 生效的模板包，决定预设列表里有哪些行业预设
    customFull: false,
    newPromptName: '',
    newPromptText: '',
    rounds: 6,
    tempInt: 7,
    tempText: '0.7',
    chips: []
  },

  // 切换语言：重算模型名、提示词名称与预览、快捷提问、会话列表和标题
  onLangChange() {
    const session = storage.listSessions().find((s) => s.id === this.data.currentId);
    this.setData({
      chips: this.chipRows(),
      title: session ? L.displayTitle(session.title) : '',
      sessions: L.sessionRows(storage.listSessions(), this.data.currentId)
    });
    this.syncDerived();
    if (this.data.sheet === 'model') this.setData({ models: L.modelOptions(this.data.model) });
  },

  chipRows() {
    return CHIPS.map((c) => ({ id: c.id, label: c.label }));
  },

  onLoad() {
    this.list = []; // 当前会话消息（存储格式），界面用的是 decorate 后的副本
    this.scrollSeq = 0;
    this.setData({ chips: this.chipRows() });
    this.init();
  },

  onShow() {
    if (this.data.state === 'loading' || this.data.state === 'error') return;
    this.reloadIfChanged();
    this.applySettings();
    this.takePendingPrompt();
  },

  // tab 页不会重新加载：在设置页清空对话、在备份页导入数据后回到这里，当前会话可能已被删除或内容已变。
  // 不重读的话，新消息会写进不存在的会话（提示「会话不存在」，问题和回复都没保存），或用旧内容覆盖导入的消息
  reloadIfChanged() {
    const sid = this.data.currentId;
    if (!sid || this.data.generating) return;
    const exists = storage.listSessions().some((s) => s.id === sid);
    if (!exists || storage.getMessages(sid).length !== this.list.length) this.loadSession(sid);
  },

  onUnload() {
    this._dead = true;
  },

  // 页面卸载或小程序进后台：停止消费流，已生成内容由生成流程保存
  onLeave() {
    if (this.task) this.task.stop();
    this.flushDraft();
  },

  // ---------- 初始化 ----------

  init() {
    this.setData({ state: 'loading' });
    try {
      this.applySettings(true);
      const sessions = storage.listSessions();
      const draft = storage.getDraft(DRAFT_NAME);
      const text = typeof draft === 'string' ? draft : '';
      this.setData({
        input: text,
        canSend: L.canSend(text, false),
        inputH: this.estimateHeight(text),
        sessions: L.sessionRows(sessions, '')
      });
      if (sessions.length) this.loadSession(sessions[0].id);
      else this.renderMessages();
      this.takePendingPrompt();
    } catch (e) {
      this.setData({ state: 'error', errorInfo: { code: 'E_LOAD', message: t('chat.loadFailed') } });
    }
  },

  onReload() {
    this.init();
  },

  // 读设置：参数、自定义提示词；没有当前会话时模型和提示词也跟随设置
  applySettings(force) {
    const s = storage.getSettings();
    const patch = {
      packIds: prefs.read(s).enabled,
      customPrompts: s.customPrompts,
      customFull: s.customPrompts.length >= L.MAX_CUSTOM_PROMPTS,
      rounds: L.clampRounds(s.rounds),
      tempInt: Math.round(L.clampTemperature(s.temperature) * 10),
      tempText: L.clampTemperature(s.temperature).toFixed(1)
    };
    if (force || !this.data.currentId) {
      patch.model = s.model;
      patch.promptId = L.resolvePromptId(s.promptId, s.customPrompts, patch.packIds);
    }
    this.setData(patch);
    this.syncDerived();
  },

  // 由模型 id、提示词 id 推出展示用字段
  syncDerived() {
    const { model, promptId, customPrompts, packIds } = this.data;
    const m = getModel(model);
    this.setData({
      modelName: m ? m.name : model,
      prompts: L.promptList(customPrompts, L.resolvePromptId(promptId, customPrompts, packIds), packIds),
      promptPreview: L.systemPromptText(promptId, customPrompts, packIds)
    });
  },

  // 首页/收藏带来的文本放进输入框
  takePendingPrompt() {
    const app = getApp();
    const p = app.globalData.pendingPrompt;
    if (!p || p.target !== 'chat') return;
    app.globalData.pendingPrompt = null;
    this.setInput(String(p.text || ''), true);
  },

  // ---------- 会话 ----------

  loadSession(id) {
    const session = storage.listSessions().find((s) => s.id === id);
    if (!session) {
      this.list = [];
      this.setData({ currentId: '' });
      this.applySettings(true);
      this.renderMessages();
      return;
    }
    const fixed = L.ensureIds(storage.getMessages(id));
    this.list = fixed.list;
    if (fixed.changed) storage.saveMessages(id, this.list);
    const customPrompts = this.data.customPrompts;
    this.setData({
      currentId: id,
      title: L.displayTitle(session.title),
      model: session.model,
      promptId: L.resolvePromptId(session.promptId, customPrompts, this.data.packIds)
    });
    this.syncDerived();
    this.renderMessages();
  },

  refreshSessions() {
    this.setData({ sessions: L.sessionRows(storage.listSessions(), this.data.currentId) });
  },

  // 按 this.list 重绘消息区
  renderMessages(streamingId) {
    const messages = L.decorateMessages(this.list, {
      streamingId,
      isFav: (m) => storage.isFav(L.favType(m), m.content)
    });
    this.setData({
      messages,
      state: messages.length ? 'ready' : 'empty',
      scrollTop: this.nextScroll()
    });
    this.refreshSessions();
  },

  nextScroll() {
    this.scrollSeq += 1;
    return 1000000 + this.scrollSeq;
  },

  // 停掉当前生成并等它保存完（切会话、删会话前调用）
  async stopAndWait() {
    if (this.task) this.task.stop();
    if (this.genPromise) await this.genPromise.catch(() => {});
  },

  onOpenDrawer() {
    this.refreshSessions();
    this.setData({ drawer: true });
  },

  onCloseDrawer() {
    this.setData({ drawer: false });
  },

  async onDrawerCreate() {
    await this.stopAndWait();
    // 当前已经是空会话，不再重复建
    if (this.data.currentId && this.list.length === 0) {
      this.setData({ drawer: false });
      return;
    }
    if (!L.canCreateSession(storage.listSessions())) {
      this.$toast(t('chat.sessionFull'), 'warn');
      return;
    }
    const res = storage.createSession({ model: this.data.model, promptId: this.data.promptId });
    if (!res.ok) {
      this.$toast(res.message || t('chat.createFailed'), 'error');
      return;
    }
    this.loadSession(res.data.id);
    this.setData({ drawer: false });
  },

  async onDrawerSelect(e) {
    const id = e.detail.id;
    if (id === this.data.currentId) {
      this.setData({ drawer: false });
      return;
    }
    await this.stopAndWait();
    this.loadSession(id);
    this.setData({ drawer: false });
  },

  onDrawerRename(e) {
    return this.renameSession(e.detail.id);
  },

  onDrawerRemove(e) {
    return this.removeSession(e.detail.id);
  },

  async onDrawerItemMenu(e) {
    const id = e.detail.id;
    const key = await this.$menu({
      title: t('chat.sessionMenu'),
      items: [
        { key: 'rename', text: t('chat.rename'), icon: 'edit' },
        { key: 'delete', text: t('common.delete'), icon: 'trash', danger: true }
      ]
    });
    if (key === 'rename') await this.renameSession(id);
    else if (key === 'delete') await this.removeSession(id);
  },

  // 用 wx.showModal 的输入框重命名
  askName(current) {
    return new Promise((resolve) => {
      wx.showModal({
        title: t('chat.rename'),
        editable: true,
        placeholderText: t('chat.renameHint'),
        content: current,
        success: (r) => resolve(r.confirm ? String(r.content || '') : null),
        fail: () => resolve(null)
      });
    });
  },

  renameSession(id) {
    return this.$lock('rename', async () => {
      const session = storage.listSessions().find((s) => s.id === id);
      if (!session) return;
      const name = await this.askName(L.displayTitle(session.title));
      if (name === null) return;
      if (!name.trim()) {
        this.$toast(t('chat.nameEmpty'), 'warn');
        return;
      }
      const res = storage.renameSession(id, name);
      if (!res.ok) {
        this.$toast(res.message || t('chat.renameFailed'), 'error');
        return;
      }
      if (id === this.data.currentId) this.setData({ title: res.data.title });
      this.refreshSessions();
    });
  },

  removeSession(id) {
    return this.$lock('delete', async () => {
      const ok = await this.$confirm({
        title: t('chat.deleteSession'),
        content: t('chat.deleteSessionBody'),
        confirmText: t('common.delete'),
        danger: true
      });
      if (!ok) return;
      if (id === this.data.currentId) await this.stopAndWait();
      const res = storage.deleteSession(id);
      if (!res.ok) {
        this.$toast(res.message || t('common.deleteFailed'), 'error');
        return;
      }
      const next = L.pickAfterDelete(storage.listSessions(), id, this.data.currentId);
      if (id === this.data.currentId) this.loadSession(next);
      else this.refreshSessions();
      this.$toast(t('common.deleted'), 'success');
    });
  },

  // ---------- 输入 ----------

  estimateHeight(text) {
    return L.inputHeight(String(text).split('\n').length);
  },

  setInput(text, focus) {
    this.setData({
      input: text,
      canSend: L.canSend(text, this.data.generating),
      inputH: this.estimateHeight(text),
      focus: !!focus
    });
    this.scheduleDraft();
  },

  onInput(e) {
    const text = e.detail.value;
    this.setData({ input: text, canSend: L.canSend(text, this.data.generating) });
    this.scheduleDraft();
  },

  onLineChange(e) {
    this.setData({ inputH: L.inputHeight(e.detail.lineCount) });
  },

  onInputBlur() {
    this.setData({ focus: false });
  },

  scheduleDraft() {
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.flushDraft(), DRAFT_DELAY);
  },

  flushDraft() {
    clearTimeout(this.draftTimer);
    storage.setDraft(DRAFT_NAME, this.data.input);
  },

  onChip(e) {
    const chip = CHIPS.find((c) => c.id === e.currentTarget.dataset.id);
    if (!chip) return;
    const cur = this.data.input;
    this.setInput(cur.trim() ? `${cur}\n${chip.text}` : chip.text, true);
  },

  // ---------- 发送与生成 ----------

  onSend() {
    const text = this.data.input;
    if (!L.canSend(text, this.data.generating)) return undefined; // 空内容或正在生成：忽略
    return this.$lock('send', async () => {
      const sid = this.ensureSession(text);
      if (!sid) return;
      const userMsg = L.createMessage('user', text.trim());
      this.setInput('', false);
      clearTimeout(this.draftTimer);
      storage.setDraft(DRAFT_NAME, '');
      await this.generate(sid, this.list, userMsg);
    });
  },

  // 没有当前会话就按首句建一个；空会话第一次发送时用首句改标题
  ensureSession(text) {
    let sid = this.data.currentId;
    if (!sid) {
      const res = storage.createSession({
        model: this.data.model,
        promptId: this.data.promptId,
        title: L.deriveTitle(text)
      });
      if (!res.ok) {
        this.$toast(res.message || t('chat.createSessionFailed'), 'error');
        return '';
      }
      sid = res.data.id;
      this.setData({ currentId: sid, title: res.data.title });
    } else if (this.list.length === 0) {
      const title = L.deriveTitle(text);
      storage.touchSession(sid, { title });
      this.setData({ title });
    }
    return sid;
  },

  // 重新生成/重试：只对最后一条助手回复开放
  onRegen(e) {
    if (this.data.generating) return undefined;
    const id = e.currentTarget.dataset.id;
    const r = L.trimForRegenerate(this.list, id);
    if (!r || id !== this.streamingId()) return undefined; // 只有最后一条助手回复能重新生成
    return this.$lock('send', async () => {
      await this.generate(this.data.currentId, r.history, r.userMsg);
    });
  },

  generate(sid, history, userMsg) {
    const p = this.runGenerate(sid, history, userMsg);
    this.genPromise = p;
    return p;
  },

  async runGenerate(sid, history, userMsg) {
    const placeholder = L.createMessage('assistant', '', { model: this.data.model });
    const base = history.concat(userMsg, placeholder);
    const idx = base.length - 1;
    this.list = base;
    this.setData({ generating: true, canSend: false });
    this.renderMessages(placeholder.id);
    this.persist(sid, history.concat(userMsg));

    // 已下线的模型换回默认模型并提示
    const picked = resolveModel(this.data.model);
    if (picked.replaced) {
      this.notifyReplaced(this.data.model, picked.model, sid);
    }
    const settings = storage.getSettings();
    const session = L.generateReply({
      ai,
      model: picked.model,
      systemPrompt: L.systemPromptText(this.data.promptId, settings.customPrompts, this.data.packIds),
      history,
      userText: userMsg.content,
      rounds: L.clampRounds(settings.rounds),
      temperature: L.clampTemperature(settings.temperature),
      onText: (delta, full) => {
        this.list = L.replaceMessage(this.list, placeholder.id, { content: full });
        if (!this._dead && this.data.currentId === sid) {
          this.setData({ ['messages[' + idx + '].content']: full, scrollTop: this.nextScroll() });
        }
      },
      onDegrade: () => {
        this.list = L.replaceMessage(this.list, placeholder.id, { degraded: true });
        if (!this._dead && this.data.currentId === sid) this.setData({ ['messages[' + idx + '].degraded']: true });
      },
      onModelReplaced: (from, to) => this.notifyReplaced(from, to, sid)
    });
    this.task = session;
    const patch = await session.result;
    this.task = null;

    const final = L.replaceMessage(base, placeholder.id, patch);
    this.persist(sid, final);
    if (this._dead) return;
    this.setData({ generating: false });
    if (this.data.currentId === sid) {
      this.list = final;
      this.setData({ canSend: L.canSend(this.data.input, false) });
      this.renderMessages();
    }
  },

  // 模型被换成默认模型：更新会话与设置并提示（同一次只提示一次）
  notifyReplaced(from, to, sid) {
    if (this.replacedNoted === from) return;
    this.replacedNoted = from;
    const fromName = (getModel(from) || {}).name || from;
    const toName = (getModel(to) || {}).name || to;
    this.$toast(t('chat.modelReplaced', { from: fromName, to: toName }), 'warn', 3500);
    this.applyModel(to, sid);
  },

  // 保存消息；超过 200 条丢最旧并提示
  persist(sid, list) {
    const { list: kept, trimmed } = L.trimMessages(list);
    const res = storage.saveMessages(sid, kept.map(L.toStored));
    if (!res.ok) {
      if (!this._dead) this.$toast(res.message || t('common.saveFailed'), 'error');
      return;
    }
    if (trimmed || res.trimmed) {
      this.list = kept;
      if (!this._dead) this.$toast(t('chat.msgTrimmed'), 'info');
    }
  },

  onStop() {
    if (this.task) this.task.stop();
  },

  // ---------- 消息操作 ----------

  findMessage(id) {
    return this.list.find((m) => m.id === id);
  },

  onCopy(e) {
    const m = this.findMessage(e.currentTarget.dataset.id);
    if (m) this.$copy(m.content, t('common.copied'));
  },

  onFav(e) {
    const m = this.findMessage(e.currentTarget.dataset.id);
    return m ? this.toggleFav(m) : undefined;
  },

  toggleFav(m) {
    return this.$lock('fav', async () => {
      const type = L.favType(m);
      if (storage.isFav(type, m.content)) {
        const found = storage.listFavs(type).find((f) => f.content.trim() === m.content.trim());
        if (found) storage.removeFav(found.id);
        this.$toast(t('chat.favRemoved'), 'info');
      } else {
        const res = storage.addFav(L.favPayload(m));
        if (!res.ok) {
          this.$toast(res.message || t('chat.favFailed'), res.code === 'E_DUP' ? 'info' : 'error');
        } else {
          this.$toast(type === 'prompt' ? t('chat.favPrompt') : t('common.faved'), 'success');
        }
      }
      this.renderMessages(this.data.generating ? this.streamingId() : '');
    });
  },

  // 最后一条消息的 id（生成中即占位的助手回复）
  streamingId() {
    const last = this.list[this.list.length - 1];
    return last ? last.id : '';
  },

  async onLongPress(e) {
    const m = this.findMessage(e.currentTarget.dataset.id);
    if (!m) return;
    const faved = storage.isFav(L.favType(m), m.content);
    const key = await this.$menu({
      title: m.role === 'user' ? t('chat.myMsg') : t('chat.assistantReply'),
      items: L.menuItems(m, faved)
    });
    if (key === 'copy') this.$copy(m.content, t('common.copied'));
    else if (key === 'fav' || key === 'unfav') this.toggleFav(m);
    else if (key === 'delete') this.deleteMessage(m);
  },

  deleteMessage(m) {
    if (this.data.generating) {
      this.$toast(t('chat.stopFirst'), 'warn');
      return undefined;
    }
    return this.$lock('delete', async () => {
      const ok = await this.$confirm({
        title: t('chat.deleteMsg'),
        content: t('chat.deleteMsgBody'),
        confirmText: t('common.delete'),
        danger: true
      });
      if (!ok) return;
      this.list = L.removeMessage(this.list, m.id);
      this.persist(this.data.currentId, this.list);
      this.renderMessages();
    });
  },

  onCopyCode() {
    this.$toast(t('chat.codeCopied'), 'success', 1200);
  },

  onTapLink() {
    this.$toast(t('chat.linkCopied'), 'info');
  },

  // ---------- 模型选择 ----------

  onOpenModel() {
    this.setData({ sheet: 'model', models: L.modelOptions(this.data.model) });
  },

  onPickModel(e) {
    const { id, disabled, note } = e.currentTarget.dataset;
    if (disabled) {
      // 提示具体原因：已下线 / 某日起可用 / 已不在赠送额度内
      this.$toast(note ? t('chat.modelUnavailable', { note }) : t('chat.modelRetired'), 'warn');
      return;
    }
    this.applyModel(id, this.data.currentId);
    this.setData({ sheet: '' });
  },

  // 切换模型：对下一次请求生效，写入会话和设置
  applyModel(id, sid) {
    this.saveSetting({ model: id });
    if (sid) storage.touchSession(sid, { model: id });
    this.setData({ model: id });
    this.syncDerived();
  },

  onCloseSheet() {
    this.setData({ sheet: '' });
  },

  // 写设置失败（例如存储已满）时要提示：界面上已经改了，不提示的话用户以为保存了，下次打开又变回去
  saveSetting(patch) {
    const res = storage.patchSettings(patch);
    if (!res.ok) this.$toast(res.message || t('common.saveFailed'), 'error');
    return res.ok;
  },

  // ---------- 提示词与参数 ----------

  onOpenSettings() {
    this.setData({ sheet: 'settings' });
  },

  onPickPrompt(e) {
    const id = e.currentTarget.dataset.id;
    this.applyPrompt(id);
  },

  applyPrompt(id) {
    this.saveSetting({ promptId: id });
    if (this.data.currentId) storage.touchSession(this.data.currentId, { promptId: id });
    this.setData({ promptId: id });
    this.syncDerived();
  },

  onPromptName(e) {
    this.setData({ newPromptName: e.detail.value });
  },

  onPromptText(e) {
    this.setData({ newPromptText: e.detail.value });
  },

  onSavePrompt() {
    return this.$lock('save', async () => {
      const r = L.addCustomPrompt(this.data.customPrompts, {
        name: this.data.newPromptName,
        text: this.data.newPromptText
      });
      if (!r.ok) {
        this.$toast(r.message, r.code === 'E_LIMIT' ? 'warn' : 'error');
        return;
      }
      const res = storage.patchSettings({ customPrompts: r.list });
      if (!res.ok) {
        this.$toast(res.message || t('common.saveFailed'), 'error');
        return;
      }
      this.setData({
        customPrompts: res.data.customPrompts,
        customFull: res.data.customPrompts.length >= L.MAX_CUSTOM_PROMPTS,
        newPromptName: '',
        newPromptText: ''
      });
      this.applyPrompt(r.item.id);
      this.$toast(t('chat.promptSaved'), 'success');
    });
  },

  onDeletePrompt(e) {
    const id = e.currentTarget.dataset.id;
    return this.$lock('delete', async () => {
      const ok = await this.$confirm({
        title: t('chat.deletePrompt'),
        content: t('chat.deletePromptBody'),
        confirmText: t('common.delete'),
        danger: true
      });
      if (!ok) return;
      const list = L.removeCustomPrompt(this.data.customPrompts, id);
      const res = storage.patchSettings({ customPrompts: list });
      if (!res.ok) {
        this.$toast(res.message || t('common.deleteFailed'), 'error');
        return;
      }
      this.setData({ customPrompts: list, customFull: false });
      if (this.data.promptId === id) this.applyPrompt(PROMPT_PRESETS[0].id);
      else this.syncDerived();
    });
  },

  onRoundsChanging(e) {
    this.setData({ rounds: e.detail.value });
  },

  onRoundsChange(e) {
    const rounds = L.clampRounds(e.detail.value);
    this.saveSetting({ rounds });
    this.setData({ rounds });
  },

  onTempChanging(e) {
    this.setData({ tempInt: e.detail.value, tempText: (e.detail.value / 10).toFixed(1) });
  },

  onTempChange(e) {
    const temperature = L.clampTemperature(e.detail.value / 10);
    this.saveSetting({ temperature });
    this.setData({ tempInt: Math.round(temperature * 10), tempText: temperature.toFixed(1) });
  },

  noop() {}
});
