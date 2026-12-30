/* global Page, wx */
// AI 助手：对话页模板。演示模式下回复来自本地预置文本，用打字机效果模拟流式输出，可以中途停止。
const ui = require('../../utils/dl-ui');
const dlTheme = require('../../behaviors/dl-theme');
const REPLIES = require('./replies');

const PROMPTS = [
  { key: 'weekly', text: '写周报' },
  { key: 'notice', text: '改通知' },
  { key: 'translate', text: '翻译' },
  { key: 'title', text: '起标题' }
];
const MODELS = ['混元 4 Flash', '混元 4', 'DeepSeek V4.1'];

let seq = 0;
const nextId = () => 'm' + ++seq;
const textOf = (blocks) => blocks.map((b) => (b.t === 'li' ? '· ' : '') + b.s).join('\n');

Page({
  behaviors: [dlTheme],
  data: {
    messages: [],
    prompts: PROMPTS,
    input: '',
    generating: false,
    model: MODELS[0],
    scrollTop: 0
  },

  onLoad() {
    this.push({ role: 'ai', blocks: REPLIES.welcome, done: true });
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
    const p = PROMPTS.find((x) => x.key === e.currentTarget.dataset.key);
    this.ask(p.text, p.key);
  },

  onSend() {
    const text = this.data.input.trim();
    if (!text) {
      ui.toast(this, '先输入想问的内容', 'info');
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
    const reply = REPLIES[key] || REPLIES.fallback;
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
    if (!silent) ui.toast(this, '已停止生成', 'info');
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
    const reply = m.blocks.length ? m.blocks.map((b) => ({ t: b.t, s: b.s })) : REPLIES.fallback;
    this._t = setTimeout(() => this.stream(id, reply), 600);
  },

  onStar(e) {
    const id = e.currentTarget.dataset.id;
    const m = this.data.messages.find((x) => x.id === id);
    this.update(id, { starred: !m.starred });
    ui.haptic();
    ui.toast(this, m.starred ? '已取消收藏' : '已收藏', m.starred ? 'info' : 'success');
  },

  onModel() {
    this.selectComponent('#dl-menu')
      .open({
        title: '选择模型（演示）',
        items: MODELS.map((name) => ({
          key: name,
          text: name + (name === this.data.model ? '（当前）' : ''),
          icon: 'robot'
        }))
      })
      .then((key) => {
        if (!key || key === this.data.model) return;
        this.setData({ model: key });
        ui.toast(this, '已切换到 ' + key, 'success');
      });
  },

  onNew() {
    if (this.data.messages.length <= 1) {
      ui.toast(this, '已经是新对话了', 'info');
      return;
    }
    ui.confirm(this, {
      title: '开始新对话？',
      content: '当前对话会被清空（演示数据，不会保存）。',
      confirmText: '新对话'
    }).then((ok) => {
      if (!ok) return;
      this.stop(true);
      this.setData({ messages: [] });
      this.push({ role: 'ai', blocks: REPLIES.welcome, done: true });
    });
  }
});
