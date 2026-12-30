/* global Page, wx */
// AI 助手：对话页模板。演示模式下回复来自本地预置文本，用打字机效果模拟流式输出，可以中途停止。
// AI assistant: chat template. In demo mode replies are canned local text streamed with a typewriter effect; you can stop midway.
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');
const demoLang = require('../../behaviors/demo-lang');
const i18n = require('../../data/i18n');
const REPLIES = require('./replies');

const PROMPT_KEYS = ['weekly', 'notice', 'translate', 'title'];

let seq = 0;
const nextId = () => 'm' + ++seq;
const textOf = (blocks) => blocks.map((b) => (b.t === 'li' ? '· ' : '') + b.s).join('\n');

Page({
  behaviors: [dlTheme, demoLang],
  data: {
    i18n: 'chat',
    messages: [],
    prompts: [],
    input: '',
    generating: false,
    modelIndex: 0,
    scrollTop: 0
  },

  onLoad() {
    this.push({ role: 'ai', blocks: this.replies().welcome, done: true, welcome: true });
  },

  replies() {
    return REPLIES[i18n.normalize(this.data.lang)];
  },

  // 语言变了：快捷提问换成对应语言；对话还没开始时，欢迎语也换掉（已经聊过的内容保持原样）
  onLangChange(lang, L) {
    this.setData({ prompts: PROMPT_KEYS.map((key, i) => ({ key, text: L.prompts[i] })) });
    const msgs = this.data.messages;
    if (msgs.length === 1 && msgs[0].welcome) this.update(msgs[0].id, { blocks: REPLIES[lang].welcome });
  },

  onUnload() {
    this.stop(true);
  },

  push(msg) {
    const m = Object.assign({ id: nextId() }, msg);
    this.setData({ messages: this.data.messages.concat(m) }, () => this.toBottom(true));
    return m.id;
  },

  // 滚到底部：scroll-top 设成很大的数；同一个值重复设置不会触发滚动，所以在两个值之间交替。
  // 用户往上翻看历史时（离底部超过 120px）不强行拉回，新发消息时总是回到底部。
  toBottom(force) {
    if (!force && this._awayFromBottom) return;
    this._flip = !this._flip;
    this.setData({ scrollTop: this._flip ? 1000000 : 1000001 });
  },

  onScroll(e) {
    const d = e.detail;
    this._awayFromBottom = d.scrollHeight - d.scrollTop - this._viewH > 120;
  },

  onReady() {
    this.createSelectorQuery()
      .select('.list')
      .boundingClientRect((r) => (this._viewH = r ? r.height : 600))
      .exec();
  },

  update(id, patch) {
    const i = this.data.messages.findIndex((m) => m.id === id);
    if (i < 0) return;
    const set = {};
    for (const k of Object.keys(patch)) set[`messages[${i}].${k}`] = patch[k];
    this.setData(set);
  },

  onInput(e) {
    this.setData({ input: e.detail.value });
  },

  onPrompt(e) {
    const p = this.data.prompts.find((x) => x.key === e.currentTarget.dataset.key);
    this.ask(p.text, p.key);
  },

  onSend() {
    const text = this.data.input.trim();
    if (!text) {
      ui.toast(this, this.data.L.emptyInput, 'info');
      return;
    }
    this.ask(text, '');
  },

  ask(text, key) {
    if (this.data.generating) return;
    this.setData({ input: '' });
    this.push({ role: 'me', text });
    const id = this.push({ role: 'ai', blocks: [], typing: true, done: false });
    this.setData({ generating: true });
    const replies = this.replies();
    const reply = replies[key] || replies.fallback;
    // 先显示「正在输入」，再逐字输出
    this._t = setTimeout(() => this.stream(id, reply), 700);
  },

  stream(id, reply) {
    const full = reply.map((b) => Object.assign({}, b));
    const total = full.reduce((n, b) => n + b.s.length, 0);
    let shown = 0;
    this.update(id, { typing: false });
    this._timer = setInterval(() => {
      shown = Math.min(total, shown + 3);
      let left = shown;
      const blocks = [];
      for (const b of full) {
        if (left <= 0) break;
        blocks.push({ t: b.t, s: b.s.slice(0, left) });
        left -= b.s.length;
      }
      this.update(id, { blocks });
      this.toBottom(false);
      if (shown >= total) this.finish(id, false);
    }, 40);
    this._streaming = id;
  },

  finish(id, stopped) {
    clearInterval(this._timer);
    this._timer = null;
    this._streaming = null;
    this.update(id, { done: true, stopped });
    this.setData({ generating: false });
  },

  stop(silent) {
    clearTimeout(this._t);
    if (this._streaming) this.finish(this._streaming, true);
    else if (this.data.generating) {
      const last = this.data.messages[this.data.messages.length - 1];
      if (last) this.update(last.id, { typing: false, done: true, stopped: true });
      this.setData({ generating: false });
    }
    if (!silent) ui.toast(this, this.data.L.stoppedToast, 'info');
  },

  onStop() {
    this.stop(false);
  },

  onCopy(e) {
    const m = this.data.messages.find((x) => x.id === e.currentTarget.dataset.id);
    wx.setClipboardData({ data: textOf(m.blocks) });
  },

  onRegenerate(e) {
    if (this.data.generating) return;
    const id = e.currentTarget.dataset.id;
    const m = this.data.messages.find((x) => x.id === id);
    this.update(id, { blocks: [], typing: true, done: false, stopped: false });
    this.setData({ generating: true });
    const reply = m.blocks.length ? m.blocks.map((b) => ({ t: b.t, s: b.s })) : this.replies().fallback;
    this._t = setTimeout(() => this.stream(id, reply), 600);
  },

  onStar(e) {
    const id = e.currentTarget.dataset.id;
    const m = this.data.messages.find((x) => x.id === id);
    this.update(id, { starred: !m.starred });
    ui.haptic();
    const C = this.data.L.common;
    ui.toast(this, m.starred ? C.unstarred : C.starred, m.starred ? 'info' : 'success');
  },

  // 模型按序号记，切换语言后选中的还是同一个
  onModel() {
    const L = this.data.L;
    this.selectComponent('#dl-menu')
      .open({
        title: L.modelTitle,
        items: L.models.map((name, i) => ({
          key: String(i),
          text: name + (i === this.data.modelIndex ? L.common.current : ''),
          icon: 'robot'
        }))
      })
      .then((key) => {
        const i = Number(key);
        if (key === null || key === undefined || i === this.data.modelIndex) return;
        this.setData({ modelIndex: i });
        ui.toast(this, i18n.fmt(L.modelSwitched, { name: L.models[i] }), 'success');
      });
  },

  onNew() {
    const L = this.data.L;
    if (this.data.messages.length <= 1) {
      ui.toast(this, L.alreadyNew, 'info');
      return;
    }
    ui.confirm(this, { title: L.newTitle, content: L.newContent, confirmText: L.newChat }).then((ok) => {
      if (!ok) return;
      this.stop(true);
      this.setData({ messages: [] });
      this.push({ role: 'ai', blocks: this.replies().welcome, done: true, welcome: true });
    });
  }
});
