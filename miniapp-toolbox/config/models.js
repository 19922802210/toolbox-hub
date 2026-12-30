// 文本模型清单：只列小程序成长计划赠送 Token 可以抵扣的模型，并写明每个模型可抵扣的日期区间。
//
// 来源（核对日期 2026-12-30）：
//   期次模型表 https://docs.cloudbase.net/ai/ai-inspire-plan
//   下线时间   https://docs.cloudbase.net/ai/deprecated-models
// 官方规则变化时只需要改这个文件：
//   quotaFrom / quotaUntil：赠送额度可抵扣的区间（北京时间，左闭右开），不写表示不限；
//   retireAt：模型下线时间；replacement：不可用时优先改用的模型（必须也在本清单里）。
// 不在可抵扣区间的模型一律置灰、不发请求，避免在用户不知情时从云开发套餐扣费。
const { localized } = require('../utils/i18n');

const PHASE3_START = '2027-01-01T00:00:00+08:00'; // 成长计划三期开始
const DS_RETIRE = '2027-01-22T00:00:00+08:00'; // deepseek-v4.1-flash 与 -1017 下线
const SOON_MS = 30 * 24 * 3600 * 1000; // 距离截止 30 天内显示提醒
const HIDE_AFTER_RETIRE_MS = 60 * 24 * 3600 * 1000; // 下线 60 天后不再出现在列表里
const DEFAULT_MODEL = 'hy4-flash';

// 名称、标签、说明按界面语言取词（locales 的 models 分区）；key 为语言包里的键（id 含点号时另取）
const model = (base, fields, key = base.id) => localized(base, 'models.' + key, fields);
const MODELS = [
  model({ id: 'hy4-flash', default: true }, ['name', 'tag', 'desc']),
  model({ id: 'hy4' }, ['name', 'tag', 'desc']),
  model({ id: 'deepseek-v4.1-flash-1214', tag: '', quotaFrom: PHASE3_START }, ['name', 'desc'], 'dsFlash1214'),
  model(
    {
      id: 'deepseek-v4.1-flash',
      tag: '',
      quotaUntil: PHASE3_START,
      retireAt: DS_RETIRE,
      replacement: 'deepseek-v4.1-flash-1214'
    },
    ['name', 'desc'],
    'dsFlash'
  ),
  model(
    {
      id: 'deepseek-v4.1-flash-1017',
      tag: '',
      quotaUntil: PHASE3_START,
      retireAt: DS_RETIRE,
      replacement: 'deepseek-v4.1-flash-1214'
    },
    ['name', 'desc'],
    'dsFlash1017'
  )
];

const getModel = (id) => MODELS.find((m) => m.id === id);
const time = (iso) => (iso ? Date.parse(iso) : NaN);

/**
 * 模型在某个时刻的状态。
 * - ok：可用；soon：可用，但 30 天内将停止抵扣或下线（deadline 为截止时间）；
 * - upcoming：还没进入可抵扣区间；noquota：已不在可抵扣区间但尚未下线；retired：已下线或未知模型。
 * 只有 ok 与 soon 可以发请求。
 * @returns {{status: string, deadline: string, kind: string}} kind：'quota' 表示截止的是赠送额度，'retire' 表示下线
 */
function modelInfo(id, now = Date.now()) {
  const m = getModel(id);
  if (!m) return { status: 'retired', deadline: '', kind: 'retire' };
  if (m.retireAt && now >= time(m.retireAt)) return { status: 'retired', deadline: m.retireAt, kind: 'retire' };
  if (m.quotaFrom && now < time(m.quotaFrom)) return { status: 'upcoming', deadline: m.quotaFrom, kind: 'quota' };
  if (m.quotaUntil && now >= time(m.quotaUntil))
    return { status: 'noquota', deadline: m.retireAt || '', kind: 'retire' };
  // 先到的截止时间决定提醒内容
  const ends = [
    m.quotaUntil && { at: time(m.quotaUntil), iso: m.quotaUntil, kind: 'quota' },
    m.retireAt && { at: time(m.retireAt), iso: m.retireAt, kind: 'retire' }
  ]
    .filter(Boolean)
    .sort((a, b) => a.at - b.at);
  const next = ends[0];
  if (next && next.at - now <= SOON_MS) return { status: 'soon', deadline: next.iso, kind: next.kind };
  return { status: 'ok', deadline: next ? next.iso : '', kind: next ? next.kind : '' };
}

/** 兼容旧调用：只返回状态字符串 */
const modelStatus = (id, now = Date.now()) => modelInfo(id, now).status;

/** 是否可以用来发请求 */
function isUsable(id, now = Date.now()) {
  const s = modelStatus(id, now);
  return s === 'ok' || s === 'soon';
}

/** 模型选择器要显示的模型：去掉下线超过 60 天的 */
function listModels(now = Date.now()) {
  return MODELS.filter((m) => !(m.retireAt && now - time(m.retireAt) > HIDE_AFTER_RETIRE_MS));
}

/**
 * 发请求前调用：不可用的模型换成同系列的替代模型，替代也不可用时换回默认模型。
 * @returns {{model: string, replaced: boolean, reason: string}} reason 为原模型的状态
 */
function resolveModel(id, now = Date.now()) {
  const status = modelStatus(id, now);
  if (status === 'ok' || status === 'soon') return { model: id, replaced: false, reason: status };
  const m = getModel(id);
  const next = m && m.replacement && isUsable(m.replacement, now) ? m.replacement : DEFAULT_MODEL;
  return { model: next, replaced: true, reason: status };
}

/** 当前可抵扣的模型 id（用于说明文案与静态检查） */
const usableModelIds = (now = Date.now()) => MODELS.filter((m) => isUsable(m.id, now)).map((m) => m.id);

module.exports = {
  MODELS,
  DEFAULT_MODEL,
  PHASE3_START,
  getModel,
  modelInfo,
  modelStatus,
  isUsable,
  listModels,
  resolveModel,
  usableModelIds
};
