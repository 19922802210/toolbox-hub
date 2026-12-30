// AI 对话：纯函数与生成流程（不访问 wx，Node 里可直接测试）
const { listModels, modelInfo, isUsable } = require('../../config/models');
const { DEFAULT_PROMPT_ID } = require('../../config/chat-presets');
// 综合工具箱：预设按模板包分组，关闭的包里的预设不出现在列表里，用到它的会话回落到通用助手（重新开启后恢复）
const { presetsFor } = require('../../config/template-packs');
const { buildMessages } = require('../../services/ai-core');
const { t } = require('../../utils/i18n');

const MAX_SESSIONS = 50;
const MAX_MESSAGES = 200;
const MAX_CUSTOM_PROMPTS = 5;
const MAX_PROMPT_CHARS = 2000;
const MAX_PROMPT_NAME = 10;
const TITLE_CHARS = 16;
const LINE_RPX = 48; // 输入框单行高度（30rpx 字号 × 1.6 行高）

let seq = 0;
const newMessageId = () =>
  `m_${Date.now().toString(36)}_${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// ---------- 标题与消息列表 ----------

// 存进会话的默认标题是创建时那种语言的「新对话」，显示时按当前语言换成对应文案
const isDefaultTitle = (title) =>
  !title || title === t('chat.newTitle', null, 'zh') || title === t('chat.newTitle', null, 'en');
const displayTitle = (title) => (isDefaultTitle(title) ? t('chat.newTitle') : title);

// 会话标题取首句前若干字，空内容用「新对话」
function deriveTitle(text) {
  const s = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return t('chat.newTitle');
  const chars = Array.from(s);
  return chars.length > TITLE_CHARS ? chars.slice(0, TITLE_CHARS).join('') + '…' : s;
}

function createMessage(role, content, extra) {
  return Object.assign({ id: newMessageId(), role, content: String(content || ''), ts: Date.now() }, extra);
}

// 旧版本预置的演示消息没有 id：读取时补上稳定的 id，避免 wx:key 重复、复制 / 收藏找错消息
function ensureIds(list) {
  let changed = false;
  const out = (list || []).map((m, i) => {
    if (m && m.id) return m;
    changed = true;
    return Object.assign({}, m, { id: `m_fix_${i}_${(m && m.ts) || 0}` });
  });
  return { list: out, changed };
}

const appendMessage = (list, msg) => list.concat(msg);
const replaceMessage = (list, id, patch) => list.map((m) => (m.id === id ? Object.assign({}, m, patch) : m));
const removeMessage = (list, id) => list.filter((m) => m.id !== id);

// 超出上限时丢最旧的，返回丢掉的条数
function trimMessages(list, max = MAX_MESSAGES) {
  const trimmed = Math.max(0, list.length - max);
  return { list: trimmed ? list.slice(trimmed) : list, trimmed };
}

// 只保留需要持久化的字段（界面用的 fav、streaming 等不入库）
function toStored(msg) {
  const out = { id: msg.id, role: msg.role, content: msg.content, ts: msg.ts };
  ['model', 'degraded', 'stopped', 'error'].forEach((k) => {
    if (msg[k]) out[k] = msg[k];
  });
  return out;
}

// 重新生成：丢掉这条助手回复及其后的消息，返回保留部分与要重发的提问
function trimForRegenerate(list, assistantId) {
  const idx = list.findIndex((m) => m.id === assistantId);
  if (idx < 0 || list[idx].role !== 'assistant') return null;
  let userIdx = -1;
  for (let i = idx - 1; i >= 0; i--) {
    if (list[i].role === 'user') {
      userIdx = i;
      break;
    }
  }
  if (userIdx < 0) return null;
  return {
    kept: list.slice(0, userIdx + 1),
    history: list.slice(0, userIdx),
    userText: list[userIdx].content,
    userMsg: list[userIdx]
  };
}

const canSend = (text, generating) => !generating && !!String(text || '').trim();

// ---------- 会话 ----------

const canCreateSession = (sessions) => sessions.length < MAX_SESSIONS;

// 删除会话后应当切到哪个会话：删的不是当前会话则不变；删当前则取最近更新的，没有则为空串
function pickAfterDelete(sessions, deletedId, currentId) {
  if (deletedId !== currentId) return currentId;
  const rest = sessions.filter((s) => s.id !== deletedId).sort((a, b) => b.updatedAt - a.updatedAt);
  return rest.length ? rest[0].id : '';
}

// 抽屉里显示的会话行
function sessionRows(sessions, currentId) {
  return sessions.map((s) => ({
    id: s.id,
    title: displayTitle(s.title),
    preview: s.preview || t('chat.noMessages'),
    count: s.count || 0,
    current: s.id === currentId
  }));
}

// ---------- 模型 ----------

// 北京时间的「Y年M月D日」
function retireDate(retireAt) {
  const d = new Date(Date.parse(retireAt) + 8 * 3600 * 1000);
  return t('chat.dateFmt', { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() });
}

// 模型状态对应的提示文案（选择器与设置页共用同一套判断，文案分区不同）
function modelNote(info, section = 'chat') {
  const date = info.deadline ? retireDate(info.deadline) : '';
  if (info.status === 'retired') return t(section + '.noteRetired');
  if (info.status === 'upcoming') return t(section + '.noteUpcoming', { date });
  if (info.status === 'noquota') return t(section + '.noteNoQuota');
  if (info.status === 'soon')
    return t(info.kind === 'quota' ? section + '.noteQuotaEnding' : section + '.noteSoon', { date });
  return '';
}

// 选择器里的模型行：只有当前可抵扣赠送额度的模型可选，其余置灰并说明原因
function modelOptions(selectedId, now = Date.now()) {
  return listModels(now).map((m) => {
    const info = modelInfo(m.id, now);
    const usable = info.status === 'ok' || info.status === 'soon';
    return {
      id: m.id,
      name: m.name,
      tag: m.tag || '',
      desc: m.desc,
      status: info.status,
      disabled: !usable,
      note: modelNote(info, 'chat'),
      selected: m.id === selectedId && usable
    };
  });
}

// 兼容旧名字：不可用（下线、未到期、已不抵扣）都算
const isRetired = (id, now = Date.now()) => !isUsable(id, now);

// ---------- 系统提示词 ----------

// packIds：生效的模板包（含通用办公包），不传时只有通用办公包
function promptList(customPrompts, selectedId, packIds) {
  const presets = presetsFor(packIds).map((p) => ({
    id: p.id,
    name: p.name,
    custom: false,
    selected: p.id === selectedId
  }));
  const customs = (customPrompts || []).map((p) => ({
    id: p.id,
    name: p.name,
    custom: true,
    selected: p.id === selectedId
  }));
  return presets.concat(customs);
}

// 找不到（比如自定义被删了）就回落到通用助手
function resolvePromptId(promptId, customPrompts, packIds) {
  if (presetsFor(packIds).some((p) => p.id === promptId)) return promptId;
  if ((customPrompts || []).some((p) => p.id === promptId)) return promptId;
  return DEFAULT_PROMPT_ID;
}

function systemPromptText(promptId, customPrompts, packIds) {
  const id = resolvePromptId(promptId, customPrompts, packIds);
  const preset = presetsFor(packIds).find((p) => p.id === id);
  if (preset) return preset.text;
  return customPrompts.find((p) => p.id === id).text;
}

// 新增自定义提示词：最多 5 个，每个最多 2000 字
function addCustomPrompt(list, { name, text }, id) {
  const body = String(text || '').trim();
  if (!body) return { ok: false, code: 'E_EMPTY', message: t('chat.promptEmpty') };
  if (body.length > MAX_PROMPT_CHARS)
    return { ok: false, code: 'E_TOO_LONG', message: t('chat.promptTooLong', { n: MAX_PROMPT_CHARS }) };
  if ((list || []).length >= MAX_CUSTOM_PROMPTS)
    return { ok: false, code: 'E_LIMIT', message: t('chat.promptLimit', { n: MAX_CUSTOM_PROMPTS }) };
  const title =
    Array.from(String(name || '').trim())
      .slice(0, MAX_PROMPT_NAME)
      .join('') || t('chat.customName', { n: (list || []).length + 1 });
  const item = { id: id || `c_${Date.now().toString(36)}${(seq++).toString(36)}`, name: title, text: body };
  return { ok: true, list: (list || []).concat(item), item };
}

const removeCustomPrompt = (list, id) => (list || []).filter((p) => p.id !== id);

// ---------- 参数 ----------

function clampRounds(n) {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) return 6;
  return Math.min(20, Math.max(1, v));
}

function clampTemperature(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0.7;
  return Math.round(Math.min(1, Math.max(0, v)) * 10) / 10;
}

// 输入框 1 到 5 行自适应
function inputHeight(lines) {
  const n = Math.min(5, Math.max(1, Math.round(Number(lines)) || 1));
  return n * LINE_RPX;
}

// ---------- 消息操作 ----------

// 助手回复收藏为 reply，用户消息收藏为 prompt（spec-review #3）
const favType = (msg) => (msg.role === 'user' ? 'prompt' : 'reply');
const favPayload = (msg) => ({
  type: favType(msg),
  title: Array.from(msg.content).slice(0, 20).join(''),
  content: msg.content
});

function menuItems(msg, faved) {
  const favText = faved ? t('chat.menuUnfav') : msg.role === 'user' ? t('chat.menuFavPrompt') : t('chat.menuFav');
  return [
    { key: 'copy', text: t('chat.menuCopy'), icon: 'copy' },
    { key: faved ? 'unfav' : 'fav', text: favText, icon: faved ? 'star-fill' : 'star' },
    { key: 'delete', text: t('chat.menuDelete'), icon: 'trash', danger: true }
  ];
}

const errorText = (error) => (error ? t('common.withCode', { msg: error.message, code: error.code }) : '');

// 给界面用的消息：补上收藏状态、是否正在生成、错误文案
function decorateMessages(list, { streamingId = '', isFav = () => false } = {}) {
  return list.map((m) =>
    Object.assign({}, m, {
      fav: isFav(m),
      streaming: m.id === streamingId,
      errText: errorText(m.error),
      trimText: m.trimmed ? t('chat.trimmedNote', { n: m.trimmed }) : ''
    })
  );
}

// ---------- 生成流程 ----------

const plainError = (e) => ({
  code: (e && e.code) || 'E_UNKNOWN',
  message: (e && e.message) || t('chat.genFailed'),
  retryable: !e || e.retryable !== false
});

// 把 ai.stream 的结果整理成消息补丁
function resultToPatch(res) {
  const patch = {
    content: res.text || '',
    model: res.model,
    degraded: !!res.degraded,
    stopped: !!res.stopped,
    trimmed: res.trimmed || 0
  };
  if (res.error) patch.error = plainError(res.error);
  return patch;
}

// 发起一次生成。result 永远 resolve（失败时带 error），页面据此更新气泡
function generateReply({
  ai,
  model,
  systemPrompt,
  history,
  userText,
  rounds,
  temperature,
  onText,
  onDegrade,
  onModelReplaced
}) {
  const messages = buildMessages({ systemPrompt, history, userText, rounds });
  let task;
  try {
    task = ai.stream({ model, messages, temperature, onText, onDegrade, onModelReplaced });
  } catch (e) {
    task = { done: Promise.reject(e), stop() {} };
  }
  const result = task.done.then(resultToPatch, (e) => ({
    content: '',
    model,
    degraded: false,
    stopped: false,
    error: plainError(e)
  }));
  return { stop: () => task.stop(), result };
}

module.exports = {
  MAX_SESSIONS,
  MAX_MESSAGES,
  MAX_CUSTOM_PROMPTS,
  MAX_PROMPT_CHARS,
  displayTitle,
  deriveTitle,
  createMessage,
  ensureIds,
  appendMessage,
  replaceMessage,
  removeMessage,
  trimMessages,
  toStored,
  trimForRegenerate,
  canSend,
  canCreateSession,
  pickAfterDelete,
  sessionRows,
  retireDate,
  modelNote,
  modelOptions,
  isRetired,
  promptList,
  resolvePromptId,
  systemPromptText,
  addCustomPrompt,
  removeCustomPrompt,
  clampRounds,
  clampTemperature,
  inputHeight,
  favType,
  favPayload,
  menuItems,
  errorText,
  decorateMessages,
  resultToPatch,
  generateReply
};
