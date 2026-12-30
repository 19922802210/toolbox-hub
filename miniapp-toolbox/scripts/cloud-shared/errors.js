// 云函数共享模块（权威版本在 scripts/cloud-shared/，各云函数目录下的 shared/ 是复制品，
// 改动后运行 node scripts/sync-cloud-shared.js 同步；单测会检查两边一致）。
//
// 统一错误码与响应格式。原则：返回给小程序的只有错误码、是否可重试和一句固定的英文短语，
// 不带内部异常信息、堆栈、数据库报错原文或任何用户内容；界面文案由小程序按错误码翻译。
'use strict';

const CODES = {
  E_SOURCE_DENIED: { retryable: false, message: 'caller source not allowed' },
  E_NO_USER: { retryable: false, message: 'user identity missing' },
  E_CROSS_ACCOUNT: { retryable: false, message: 'cross-account call not supported' },
  E_BAD_ACTION: { retryable: false, message: 'unknown action' },
  E_INVALID: { retryable: false, message: 'invalid request' },
  E_TOO_LARGE: { retryable: false, message: 'payload too large' },
  E_RATE_LIMITED: { retryable: true, message: 'too many requests' },
  E_DAILY_LIMIT: { retryable: false, message: 'daily limit reached' },
  E_STORAGE_FULL: { retryable: false, message: 'cloud space limit reached' },
  E_CONFIRM_REQUIRED: { retryable: false, message: 'confirmation required' },
  E_MODEL_NOT_ALLOWED: { retryable: false, message: 'model not allowed' },
  E_INPUT_TOO_LONG: { retryable: false, message: 'input too long' },
  E_CONTENT_RISK: { retryable: false, message: 'content check failed' },
  E_AI_BUSY: { retryable: true, message: 'ai service busy' },
  E_AI_QUOTA: { retryable: false, message: 'ai quota exhausted' },
  E_AI_IDENTITY: { retryable: false, message: 'cannot call ai as current user' },
  E_AI_FAILED: { retryable: true, message: 'ai call failed' },
  E_TIMEOUT: { retryable: true, message: 'timeout' },
  E_DB: { retryable: true, message: 'database unavailable' },
  E_INTERNAL: { retryable: true, message: 'internal error' }
};

// detail 只允许这些键，值只能是短字符串或数字：防止有人把用户内容或异常原文塞进响应
const DETAIL_KEYS = ['field', 'reason', 'limit', 'max', 'suggest', 'retryAfter'];

function cleanDetail(detail) {
  if (!detail || typeof detail !== 'object') return undefined;
  const out = {};
  DETAIL_KEYS.forEach((k) => {
    const v = detail[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string' && v.length <= 64) out[k] = v;
  });
  return Object.keys(out).length ? out : undefined;
}

class HubError extends Error {
  /**
   * @param {string} code CODES 里的错误码，未知码按 E_INTERNAL 处理
   * @param {object} [detail] 结构化补充信息（字段名、上限等），见 DETAIL_KEYS
   */
  constructor(code, detail) {
    const known = Object.prototype.hasOwnProperty.call(CODES, code) ? code : 'E_INTERNAL';
    super(CODES[known].message);
    this.name = 'HubError';
    this.code = known;
    this.detail = cleanDetail(detail);
  }
}

/** 创建一个业务错误（throw fail('E_INVALID', { field: 'items' })） */
const fail = (code, detail) => new HubError(code, detail);

/** 成功响应 */
const ok = (data) => ({ ok: true, data: data === undefined ? null : data });

/**
 * 把任意异常转成响应。不是 HubError 的一律算 E_INTERNAL，原始信息只留在服务端（且日志也不记原文）。
 * @returns {{ok: false, code: string, message: string, retryable: boolean, detail?: object}}
 */
function toResponse(err) {
  const e = toHubError(err);
  const out = { ok: false, code: e.code, message: CODES[e.code].message, retryable: CODES[e.code].retryable };
  if (e.detail) out.detail = e.detail;
  return out;
}

/** 数据库「主键重复」错误（并发创建同一文档时出现），兼容错误码和报错文字两种判断 */
function isDuplicateError(e) {
  if (!e) return false;
  if (e.errCode === -502001 || e.code === 'DATABASE_DUPLICATE_WRITE') return true;
  return /duplicate|E11000|already exists/i.test(String(e.message || e.errMsg || ''));
}

/**
 * 把未知异常归类：数据库报错算 E_DB（集合不存在时带 reason=collection，提示按部署文档建集合），
 * 其余算 E_INTERNAL。原始信息不外传。
 */
function toHubError(e) {
  if (e instanceof HubError) return e;
  const text = String((e && (e.message || e.errMsg)) || '') + ' ' + String((e && e.code) || '');
  const collection = /collection/i.test(text) && /not.?exist|NOT_EXIST/i.test(text);
  if (collection) return new HubError('E_DB', { reason: 'collection' });
  const isDb = (e && typeof e.errCode === 'number') || /database|DATABASE_/i.test(text);
  return new HubError(isDb ? 'E_DB' : 'E_INTERNAL');
}

module.exports = { CODES, HubError, fail, ok, toResponse, toHubError, isDuplicateError, cleanDetail };
