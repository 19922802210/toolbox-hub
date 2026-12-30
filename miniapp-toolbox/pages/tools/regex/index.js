// 正则测试：表达式 + 标志位 + 测试文本，列出全部匹配与分组，并高亮预览
// 防卡死见 logic.js 开头的说明：执行前静态检查高风险写法，文本、匹配数、耗时都有上限
const { createPage } = require('../../../utils/page');
const { storage } = require('../../../utils/storage');
const tools = require('../logic');
const L = require('./logic');
const { t, getLang } = require('../../../utils/i18n');

// 快捷示例：日期、金额，第三个按界面语言给（中文界面找连续汉字，英文界面找首字母大写的单词）
const EXAMPLES = [
  { key: 'date', pattern: '(\\d{4})-(\\d{2})-(\\d{2})' },
  { key: 'amount', pattern: '-?\\d+(?:\\.\\d+)?' },
  { key: 'cjk', pattern: '[\\u4e00-\\u9fa5]+', lang: 'zh' },
  { key: 'word', pattern: '\\b[A-Z][a-z]+\\b', lang: 'en' }
];
const examplesFor = (lang) => EXAMPLES.filter((x) => !x.lang || x.lang === lang);

createPage({
  i18n: ['tl', 'tool_regex'],
  navTitleKey: 'tools.regex.name',
  data: {
    pattern: '',
    flags: 'g',
    text: '',
    flagRows: [],
    examples: [],
    lengthText: '',
    error: '',
    done: false,
    countText: '',
    limitNote: '',
    matches: [],
    segments: [],
    cutNote: ''
  },

  onLoad() {
    this.res = null;
    storage.pushRecent(tools.recentEntry('regex'));
  },

  onLangChange() {
    this.setData({
      examples: examplesFor(getLang()).map((x) => ({ key: x.key, name: t('tool_regex.ex_' + x.key) })),
      lengthText: t('tool_regex.length', { n: this.data.text.length, max: L.MAX_TEXT })
    });
    this.syncFlags();
    if (this.res) this.render();
  },

  syncFlags() {
    const flags = this.data.flags;
    this.setData({
      flagRows: L.FLAGS.map((f) => ({ key: f, name: t('tool_regex.flag_' + f), on: flags.includes(f) }))
    });
  },

  onPattern(e) {
    this.setData({ pattern: e.detail.value, error: '' });
  },

  onText(e) {
    const text = e.detail.value;
    this.setData({ text, lengthText: t('tool_regex.length', { n: text.length, max: L.MAX_TEXT }) });
  },

  onToggleFlag(e) {
    const key = e.currentTarget.dataset.key;
    const set = new Set(this.data.flags.split(''));
    if (set.has(key)) set.delete(key);
    else set.add(key);
    this.setData({ flags: L.normalizeFlags([...set].join('')) });
    this.syncFlags();
  },

  // 示例：填入表达式；测试文本为空时一并填入示例文本
  onExample(e) {
    const ex = EXAMPLES.find((x) => x.key === e.currentTarget.dataset.key);
    if (!ex) return;
    const patch = { pattern: ex.pattern, error: '' };
    if (!this.data.text.trim()) {
      patch.text = t('tool_regex.sampleText');
      patch.lengthText = t('tool_regex.length', { n: patch.text.length, max: L.MAX_TEXT });
    }
    this.setData(patch);
  },

  onRun() {
    return this.$lock('run', async () => {
      const r = L.run({ pattern: this.data.pattern, flags: this.data.flags, text: this.data.text });
      if (!r.ok) {
        this.res = null;
        this.setData({ error: r.message, done: false, matches: [], segments: [] });
        return;
      }
      this.res = r;
      this.setData({ error: '', done: true });
      this.render();
    });
  },

  render() {
    const r = this.res;
    const notes = [];
    if (!r.global && r.matches.length) notes.push(t('tool_regex.firstOnly'));
    if (r.truncated) notes.push(t('tool_regex.truncated', { n: L.MAX_MATCHES }));
    if (r.timedOut) notes.push(t('tool_regex.timedOut'));
    const seg = L.segments(this.data.text, r.matches);
    this.setData({
      countText: t('tool_regex.count', { n: r.matches.length }),
      limitNote: notes.join(t('common.sep')),
      matches: L.matchRows(r.matches),
      segments: seg.segments,
      cutNote: seg.cut ? t('tool_regex.previewCut') : ''
    });
  },

  onCopy() {
    if (!this.res || !this.res.matches.length) {
      this.$toast(t('tool_regex.copyFirst'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(L.toText(this.res.matches), t('common.copied')));
  },

  // 复制成 /表达式/标志 的字面量写法
  onCopyPattern() {
    if (!this.data.pattern) {
      this.$toast(t('tool_regex.patternEmpty'), 'warn');
      return undefined;
    }
    return this.$lock('copy', () => this.$copy(`/${this.data.pattern}/${this.data.flags}`, t('common.copied')));
  },

  onClear() {
    this.res = null;
    this.setData({
      pattern: '',
      text: '',
      error: '',
      done: false,
      matches: [],
      segments: [],
      lengthText: t('tool_regex.length', { n: 0, max: L.MAX_TEXT })
    });
  }
});
