// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 模型白名单（服务端副本）。数据与小程序端 config/models.js、services/ai-core.js 的 IMAGE_MODEL、
// config/image-options.js 的 SIZES 保持一致，单测 test/phase2-shared.test.js 会逐项比对，
// 并在多个时间点比较「能否调用」与「替代模型」的判断结果。官方规则变化时两边一起改。
//
// 来源（核对日期 2026-12-30）：
//   期次模型表 https://docs.cloudbase.net/ai/ai-inspire-plan
//   下线时间   https://docs.cloudbase.net/ai/deprecated-models
// quotaFrom / quotaUntil：赠送额度可抵扣的区间（北京时间，左闭右开）；retireAt：下线时间；
// replacement：不可用时建议改用的模型。不在可抵扣区间的模型一律拒绝，避免在用户不知情时从套餐扣费。
'use strict';

const PHASE3_START = '2027-01-01T00:00:00+08:00';
const DS_RETIRE = '2027-01-22T00:00:00+08:00';
const DEFAULT_MODEL = 'hy4-flash';

const TEXT_MODELS = [
  { id: 'hy4-flash', default: true },
  { id: 'hy4' },
  { id: 'deepseek-v4.1-flash-1214', quotaFrom: PHASE3_START },
  {
    id: 'deepseek-v4.1-flash',
    quotaUntil: PHASE3_START,
    retireAt: DS_RETIRE,
    replacement: 'deepseek-v4.1-flash-1214'
  },
  {
    id: 'deepseek-v4.1-flash-1017',
    quotaUntil: PHASE3_START,
    retireAt: DS_RETIRE,
    replacement: 'deepseek-v4.1-flash-1214'
  }
];

// 生图：与小程序端一致，只用一个模型；尺寸与小程序端的 5 种比例一致
const IMAGE_MODELS = [{ id: 'hy-image-v3.5-preview' }];
const IMAGE_SIZES = ['1024x1024', '960x1280', '1280x960', '720x1280', '1280x720'];
const DEFAULT_IMAGE_MODEL = IMAGE_MODELS[0].id;

const time = (iso) => (iso ? Date.parse(iso) : NaN);
const find = (list, id) => list.find((m) => m.id === id);

/** 模型在某时刻的状态：ok 可用；upcoming 还没开始抵扣；noquota 已不在抵扣区间；retired 下线或未知 */
function statusOf(m, now) {
  if (!m) return 'retired';
  if (m.retireAt && now >= time(m.retireAt)) return 'retired';
  if (m.quotaFrom && now < time(m.quotaFrom)) return 'upcoming';
  if (m.quotaUntil && now >= time(m.quotaUntil)) return 'noquota';
  return 'ok';
}

const textStatus = (id, now = Date.now()) => statusOf(find(TEXT_MODELS, id), now);
const isTextModel = (id) => !!find(TEXT_MODELS, id);
const isUsable = (id, now = Date.now()) => textStatus(id, now) === 'ok';

/** 不可用的模型换成同系列替代，替代也不可用时换成默认模型（与小程序端规则相同） */
function resolveModel(id, now = Date.now()) {
  const status = textStatus(id, now);
  if (status === 'ok') return { model: id, replaced: false, reason: status };
  const m = find(TEXT_MODELS, id);
  const next = m && m.replacement && isUsable(m.replacement, now) ? m.replacement : DEFAULT_MODEL;
  return { model: next, replaced: true, reason: status };
}

const usableModelIds = (now = Date.now()) => TEXT_MODELS.filter((m) => isUsable(m.id, now)).map((m) => m.id);

const isImageModel = (id) => !!find(IMAGE_MODELS, id);
const isImageUsable = (id, now = Date.now()) => statusOf(find(IMAGE_MODELS, id), now) === 'ok';

/** 用作数据库字段名的模型键：点号会被当成字段路径，换成下划线 */
const modelKey = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_');

/** 所有已知模型（含已下线的，用量上报允许迟到的旧模型记录） */
const knownModelIds = () => TEXT_MODELS.map((m) => m.id).concat(IMAGE_MODELS.map((m) => m.id));

module.exports = {
  PHASE3_START,
  DS_RETIRE,
  DEFAULT_MODEL,
  DEFAULT_IMAGE_MODEL,
  TEXT_MODELS,
  IMAGE_MODELS,
  IMAGE_SIZES,
  textStatus,
  isTextModel,
  isUsable,
  resolveModel,
  usableModelIds,
  isImageModel,
  isImageUsable,
  modelKey,
  knownModelIds
};
