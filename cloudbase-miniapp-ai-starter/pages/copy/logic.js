// 文案工坊：纯函数（不访问 wx，Node 里可直接测试）
const { TEMPLATES, CATEGORY_KEYS, getTemplate } = require('../../config/copy-templates');
const { t, LANGS } = require('../../utils/i18n');

const ALL = 'all'; // 分类筛选的「全部」，其余是分类 key
const MAX_FIELD_CHARS = 2000; // 单个表单字段上限
// 固定的写作要求，按界面语言取词：英文界面发给模型的是英文
const systemPrompt = () => t('copy.systemPrompt');

const chars = (s) => Array.from(String(s || ''));

// ---------- 列表页：分类与搜索 ----------

function categoryRows(selected) {
  return [ALL].concat(CATEGORY_KEYS).map((key) => ({
    key,
    name: key === ALL ? t('copy.all') : t('copy.categories.' + key),
    selected: key === selected
  }));
}

// 按分类和关键词筛选；关键词匹配名称、说明和分类，忽略大小写与首尾空格
function filterTemplates({ category = ALL, keyword = '' } = {}, list = TEMPLATES) {
  const kw = String(keyword).trim().toLowerCase();
  return list
    .filter((x) => category === ALL || x.categoryKey === category)
    .filter((x) => !kw || `${x.name} ${x.desc} ${x.category}`.toLowerCase().includes(kw))
    .map((x) => ({ id: x.id, name: x.name, desc: x.desc, category: x.category, icon: x.icon }));
}

// ---------- 编辑页：表单 ----------

// 界面用的字段：补上当前值和 select 的选中状态
function fieldRows(template, values = {}) {
  return template.fields.map((f) => {
    const value = String(values[f.key] || '');
    const row = Object.assign({}, f, { value });
    if (f.type === 'select') row.choices = f.options.map((name) => ({ name, selected: name === value }));
    return row;
  });
}

// 下拉项默认选第一个，其余字段留空
function defaultValues(template) {
  const out = {};
  template.fields.forEach((f) => {
    if (f.type === 'select') out[f.key] = f.options[0];
  });
  return out;
}

// 下拉值按选项序号换成当前语言：草稿或表单里存的是另一种语言的选项文字时，选到同一序号的选项；对不上就用默认项
function normalizeSelects(template, values = {}) {
  const out = Object.assign({}, values);
  template.fields
    .filter((f) => f.type === 'select')
    .forEach((f) => {
      const cur = f.options;
      if (!out[f.key] || cur.includes(out[f.key])) return; // 没有值的下拉项保持原样（默认值由 defaultValues 负责）
      let idx = -1;
      LANGS.forEach((lang) => {
        if (idx >= 0) return;
        idx = t(`tpl.${template.id}.opts.${f.key}`, null, lang).indexOf(out[f.key]);
      });
      if (idx >= 0 && cur[idx]) out[f.key] = cur[idx];
      else out[f.key] = cur[0];
    });
  return out;
}

// 必填校验：空白算没填；超长也拦下
function validate(template, values = {}) {
  const missing = template.fields.filter((f) => f.required && !String(values[f.key] || '').trim()).map((f) => f.label);
  if (missing.length)
    return { ok: false, missing, message: t('copy.fillFirst', { names: missing.join(t('copy.nameSep')) }) };
  const long = template.fields.find((f) => chars(values[f.key]).length > MAX_FIELD_CHARS);
  if (long)
    return { ok: false, missing: [], message: t('copy.fieldTooLong', { label: long.label, n: MAX_FIELD_CHARS }) };
  return { ok: true, missing: [], message: '' };
}

// 发给模型的消息：固定的写作要求 + 模板拼出的任务
function buildMessages(template, values) {
  return [
    { role: 'system', content: systemPrompt() },
    { role: 'user', content: template.buildPrompt(values) }
  ];
}

// ---------- 草稿 ----------

const draftName = (templateId) => `copy:${templateId}`;

// 取出能放进表单的草稿：只留模板里有的字段，值转成字符串
function restoreDraft(template, raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  template.fields.forEach((f) => {
    if (typeof raw[f.key] === 'string' && raw[f.key]) out[f.key] = raw[f.key];
  });
  return normalizeSelects(template, out);
}

const hasValues = (values) => Object.keys(values || {}).some((k) => String(values[k] || '').trim());

// ---------- 结果与收藏 ----------

function favPayload(template, text) {
  const body = String(text || '').trim();
  return {
    type: 'copy',
    title: t('copy.favTitle', { name: template.name, text: chars(body.replace(/\s+/g, ' ')).slice(0, 14).join('') }),
    content: body,
    meta: { templateId: template.id }
  };
}

function recentEntry(template) {
  return {
    key: `copy:${template.id}`,
    type: 'copy',
    title: template.name,
    path: `/pages/copy/editor/index?id=${template.id}`
  };
}

// 流式生成：返回 ai.stream 的任务，页面用 task.done / task.stop
function startGenerate({ ai, model, template, values, onText, onModelReplaced }) {
  return ai.stream({ model, messages: buildMessages(template, values), temperature: 0.7, onText, onModelReplaced });
}

module.exports = {
  ALL,
  MAX_FIELD_CHARS,
  systemPrompt,
  get SYSTEM_PROMPT() {
    return systemPrompt();
  },
  getTemplate,
  categoryRows,
  filterTemplates,
  fieldRows,
  defaultValues,
  normalizeSelects,
  validate,
  buildMessages,
  draftName,
  restoreDraft,
  hasValues,
  favPayload,
  recentEntry,
  startGenerate
};
