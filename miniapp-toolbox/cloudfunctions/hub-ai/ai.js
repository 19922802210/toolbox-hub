// hub-ai 业务逻辑（可选能力）：小程序需要服务端生成时（例如长文案批量生成、需要落库的生成），
// 以「本次调用的用户身份」调用生文 / 生图。
//
// 成长计划来源规则（https://docs.cloudbase.net/ai/ai-inspire-plan-guide）：云函数必须由小程序发起调用，
// 并用 cloud.createNewInstance({ env, user: { event, context } }) 创建带用户身份的实例，再用它的 ai()。
// 不带 user 的 cloud.ai() 是管理员身份，不算小程序来源，所以本文件只通过注入的 createUserAI 调用 AI。
//
// 动作（event.action）：
//   ping   自检：返回当前可用的模型、上限，不调用 AI、不访问数据库
//   text   生文（整段返回，不支持流式）
//   image  生图（返回 12 小时有效的图片地址）
// 顺序：校验 → 模型白名单与日期 → 可选内容安全检查 → 原子地占用当日额度 → 以用户身份调用 → 记账（失败退还额度）
'use strict';

const { ok, fail, toResponse, toHubError, HubError } = require('./shared/errors');
const { resolveCaller } = require('./shared/caller');
const V = require('./shared/validate');
const { dayKey } = require('./shared/day');
const { readLimits, publicLimits } = require('./shared/limits');
const { consume, refund, add } = require('./shared/quota');
const { createBurstLimiter, createConcurrency } = require('./shared/burst');
const { createLogger } = require('./shared/log');
const M = require('./shared/models');
const { INPUT_TOKEN_LIMIT, estimateMessagesSafe, estimateTokensSafe } = require('./shared/tokens');

const FN = 'hub-ai';
const TEXT_TIMEOUT_MS = 60000;
const IMAGE_TIMEOUT_MS = 150000;
const IMAGE_TTL_MS = 12 * 3600 * 1000; // 官方：生图地址 12 小时有效
const MAX_MESSAGES = 40;
const MAX_CONTENT = 20000;
const MAX_PROMPT = 500; // 与小程序端生图页的提示词上限一致
const ROLES = ['system', 'user', 'assistant'];
const CHECK_MAX_CHARS = 2500; // 内容安全接口单次文本上限（按官方文档取值，以官方为准）

/** 超时包装：到点按 E_TIMEOUT 失败（AI 服务端可能仍在生成，额度以控制台为准） */
function withTimeout(promise, ms) {
  let timer = null;
  const guard = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(fail('E_TIMEOUT')), ms);
  });
  return Promise.race([Promise.resolve(promise), guard]).finally(() => clearTimeout(timer));
}

/** 把 SDK / 模型服务的报错归类成错误码，原文不外传 */
function mapAiError(e) {
  if (e instanceof HubError) return e;
  const src = e || {};
  const nested = src.error || {};
  const text = [src.message, src.errMsg, src.code, src.errCode, src.statusCode, nested.message, nested.code]
    .filter((x) => x !== undefined && x !== null)
    .join(' ');
  if (/timeout|timed out|ETIMEDOUT|ESOCKETTIMEDOUT/i.test(text)) return fail('E_TIMEOUT');
  if (/EXCEED_CONCURRENT|\b429\b|too many requests|rate.?limit/i.test(text)) return fail('E_AI_BUSY');
  if (/EXCEED_TOKEN_QUOTA|quota|insufficient/i.test(text)) return fail('E_AI_QUOTA');
  // 官方：带 user 但取不到用户身份时返回 INVALID_PARAM，不会回退管理员身份
  if (/INVALID_PARAM/.test(text)) return fail('E_AI_IDENTITY');
  if (/moderation|sensitive|\b422\b/i.test(text)) return fail('E_CONTENT_RISK');
  if (/model.{0,40}(not found|not exist|offline|disabled)/i.test(text)) return fail('E_MODEL_NOT_ALLOWED');
  if (/invalid|bad request|\b400\b/i.test(text)) return fail('E_INVALID', { field: 'ai' });
  return fail('E_AI_FAILED');
}

function extractText(res) {
  if (!res) return '';
  if (res.error) throw mapAiError(res.error);
  if (typeof res.text === 'string') return res.text;
  const c = res.choices && res.choices[0];
  const content = c && c.message && c.message.content;
  return typeof content === 'string' ? content : '';
}

/** 生图结果：兼容 choices[0].delta.image 与 data[0] 两种返回结构（官方两篇文档写法不同） */
function extractImage(res) {
  if (!res) return null;
  if (res.error) throw mapAiError(res.error);
  const c = res.choices && res.choices[0];
  const img = (c && c.delta && c.delta.image) || (Array.isArray(res.data) && res.data[0]) || null;
  if (!img || typeof img.url !== 'string' || !/^https?:\/\//.test(img.url)) return null;
  return { url: img.url, width: Number(img.width) || 0, height: Number(img.height) || 0 };
}

function normalizeUsage(u, estimate, text) {
  if (u && Number.isFinite(u.prompt_tokens) && Number.isFinite(u.completion_tokens)) {
    const promptTokens = Math.max(0, Math.round(u.prompt_tokens));
    const completionTokens = Math.max(0, Math.round(u.completion_tokens));
    return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, estimated: false };
  }
  const completionTokens = estimateTokensSafe(text);
  return { promptTokens: estimate, completionTokens, totalTokens: estimate + completionTokens, estimated: true };
}

function normalizeMessages(list) {
  if (!Array.isArray(list) || !list.length) throw fail('E_INVALID', { field: 'messages' });
  if (list.length > MAX_MESSAGES) throw fail('E_TOO_LARGE', { field: 'messages', max: MAX_MESSAGES });
  const out = list.map((m) => {
    if (!V.isObj(m)) throw fail('E_INVALID', { field: 'messages' });
    const role = V.oneOf(m.role, ROLES, 'role');
    const content = V.str(m.content, { field: 'content', min: 1, max: MAX_CONTENT });
    return { role, content };
  });
  if (out[out.length - 1].role !== 'user') throw fail('E_INVALID', { field: 'messages', reason: 'last' });
  return out;
}

/**
 * @param {object} deps
 * @param {object} deps.db cloud.database()
 * @param {(event: object, context: object, timeout: number) => object} deps.createUserAI
 *        以用户身份创建 AI 实例：入口里是 cloud.createNewInstance({ env, user: { event, context } }).ai()
 * @param {object} [deps.openapi] cloud.openapi（可选的内容安全检查用）
 * @param {Function} [deps.now]
 * @param {object} [deps.env] 环境变量：HUB_LIMIT_*、HUB_AI_CONTENT_CHECK=1
 * @param {{log: Function}} [deps.logSink]
 * @param {{text?: number, image?: number}} [deps.timeouts] 超时（毫秒），默认生文 60 秒、生图 150 秒；单测用
 */
function createHandler(deps) {
  const db = deps.db;
  const now = deps.now || Date.now;
  const textTimeout = (deps.timeouts && deps.timeouts.text) || TEXT_TIMEOUT_MS;
  const imageTimeout = (deps.timeouts && deps.timeouts.image) || IMAGE_TIMEOUT_MS;
  const env = deps.env || {};
  const limits = readLimits(env);
  const log = createLogger(FN, deps.logSink);
  const burst = createBurstLimiter({ perMinute: limits.aiBurstPerMinute, now });
  const running = createConcurrency(limits.aiConcurrent);
  const contentCheck = String(env.HUB_AI_CONTENT_CHECK || '') === '1';

  // 可选：微信内容安全接口（需要在 config.json 的 permissions.openapi 里声明 security.msgSecCheck）
  async function checkContent(caller, content) {
    const api = deps.openapi && deps.openapi.security;
    if (!api || typeof api.msgSecCheck !== 'function') throw fail('E_INTERNAL', { reason: 'content-check' });
    let r;
    try {
      r = await api.msgSecCheck({
        openid: caller.openid,
        scene: 2,
        version: 2,
        content: content.slice(0, CHECK_MAX_CHARS)
      });
    } catch (e) {
      throw fail('E_INTERNAL', { reason: 'content-check' });
    }
    const suggest = r && r.result && r.result.suggest;
    if (suggest !== 'pass') throw fail('E_CONTENT_RISK');
  }

  async function reserve(caller, day, inc, checks, limitName) {
    const r = await consume(db, { openid: caller.openid, day, now: now(), inc, checks });
    if (!r.ok) throw fail('E_DAILY_LIMIT', { limit: limitName(r.exceeded) });
  }

  async function giveBack(caller, day, inc) {
    try {
      await refund(db, { openid: caller.openid, day, now: now(), inc });
    } catch (e) {
      /* 退还失败只会让当日额度少一点，不影响用户 */
    }
  }

  async function text(ev, caller, raw) {
    const t = now();
    const model = V.str(ev.model, { field: 'model', max: 64 });
    if (!M.isTextModel(model)) throw fail('E_MODEL_NOT_ALLOWED', { suggest: M.DEFAULT_MODEL });
    if (!M.isUsable(model, t)) throw fail('E_MODEL_NOT_ALLOWED', { suggest: M.resolveModel(model, t).model });
    const messages = normalizeMessages(ev.messages);
    const temperature = V.num(ev.temperature, { field: 'temperature', min: 0, max: 2, optional: true });
    const estimate = estimateMessagesSafe(messages);
    if (estimate > INPUT_TOKEN_LIMIT) throw fail('E_INPUT_TOO_LONG', { max: INPUT_TOKEN_LIMIT });
    if (contentCheck) await checkContent(caller, messages[messages.length - 1].content);

    const day = dayKey(t);
    const held = { 'server.textCalls': 1, 'server.tokens': estimate };
    await reserve(
      caller,
      day,
      held,
      [
        { field: 'server.textCalls', max: limits.aiText },
        { field: 'server.tokens', max: limits.aiTokens }
      ],
      (f) => (f === 'server.tokens' ? 'aiTokens' : 'aiText')
    );

    let res;
    let out;
    try {
      // 每次调用新建带用户身份的实例（官方要求不能放在模块顶层复用）
      const ai = deps.createUserAI(raw.event, raw.context, textTimeout);
      const input = { model, messages };
      if (temperature !== undefined) input.temperature = temperature;
      res = await withTimeout(
        ai.createModel('cloudbase').generateText(input, { timeout: textTimeout }),
        textTimeout + Math.min(2000, textTimeout)
      );
      out = extractText(res);
    } catch (e) {
      await giveBack(caller, day, held);
      throw mapAiError(e);
    }
    if (!out) {
      await giveBack(caller, day, held);
      throw fail('E_AI_FAILED', { reason: 'empty' });
    }
    const usage = normalizeUsage(res && res.usage, estimate, out);
    const mk = 'models.' + M.modelKey(model);
    // 记账：把预占的估算换成实际值；记账失败不影响已经生成的结果
    await add(db, {
      openid: caller.openid,
      day,
      now: now(),
      inc: {
        'server.tokens': usage.totalTokens - estimate,
        'server.promptTokens': usage.promptTokens,
        'server.completionTokens': usage.completionTokens,
        [mk + '.calls']: 1,
        [mk + '.tokens']: usage.totalTokens
      }
    }).catch(() => {});
    return { text: out, model, usage };
  }

  async function image(ev, caller, raw) {
    const t = now();
    const model = ev.model === undefined ? M.DEFAULT_IMAGE_MODEL : V.str(ev.model, { field: 'model', max: 64 });
    if (!M.isImageModel(model) || !M.isImageUsable(model, t))
      throw fail('E_MODEL_NOT_ALLOWED', { suggest: M.DEFAULT_IMAGE_MODEL });
    const prompt = V.str(ev.prompt, { field: 'prompt', min: 1, max: MAX_PROMPT });
    if (!prompt.trim()) throw fail('E_INVALID', { field: 'prompt', reason: 'required' });
    const size = ev.size === undefined ? M.IMAGE_SIZES[0] : V.oneOf(ev.size, M.IMAGE_SIZES, 'size');
    if (contentCheck) await checkContent(caller, prompt);

    const day = dayKey(t);
    const held = { 'server.imageCalls': 1 };
    await reserve(caller, day, held, [{ field: 'server.imageCalls', max: limits.aiImage }], () => 'aiImage');

    let img;
    try {
      const ai = deps.createUserAI(raw.event, raw.context, imageTimeout);
      const res = await withTimeout(
        ai.createImageModel('cloudbase').generateImage({
          model,
          size,
          messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }]
        }),
        imageTimeout + Math.min(5000, imageTimeout)
      );
      img = extractImage(res);
    } catch (e) {
      await giveBack(caller, day, held);
      throw mapAiError(e);
    }
    if (!img) {
      await giveBack(caller, day, held);
      throw fail('E_AI_FAILED', { reason: 'empty' });
    }
    const mk = 'models.' + M.modelKey(model);
    await add(db, { openid: caller.openid, day, now: now(), inc: { [mk + '.calls']: 1, [mk + '.images']: 1 } }).catch(
      () => {}
    );
    return Object.assign(img, { model, size, expiresAt: t + IMAGE_TTL_MS });
  }

  function ping() {
    const t = now();
    return {
      fn: FN,
      serverTime: t,
      models: M.usableModelIds(t),
      imageModels: M.IMAGE_MODELS.map((m) => m.id).filter((id) => M.isImageUsable(id, t)),
      sizes: M.IMAGE_SIZES.slice(),
      inputTokenLimit: INPUT_TOKEN_LIMIT,
      contentCheck,
      limits: publicLimits(limits)
    };
  }

  const ACTIONS = { ping, text, image };
  const SLOW = { text: true, image: true };

  return async function handle(event, ctx) {
    const started = now();
    let action = '';
    let caller = null;
    let entered = false;
    try {
      const ev = V.isObj(event) ? event : {};
      action = typeof ev.action === 'string' && ev.action.length <= 20 ? ev.action : '';
      const getCtx = ctx && typeof ctx.getWXContext === 'function' ? ctx.getWXContext : () => null;
      caller = resolveCaller(getCtx(), { allowedSources: limits.allowedSources });
      if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) throw fail('E_BAD_ACTION');
      if (!burst.hit(caller.userKey)) throw fail('E_RATE_LIMITED', { retryAfter: 60 });
      if (SLOW[action]) {
        entered = running.enter(caller.userKey);
        if (!entered) throw fail('E_RATE_LIMITED', { reason: 'concurrent' });
      }
      // 原始 event / context 原样交给 createNewInstance，用于识别本次调用的用户身份
      const data = await ACTIONS[action](ev, caller, { event, context: ctx ? ctx.context : undefined });
      log({ action, code: 'OK', ms: now() - started, user: caller.logKey, model: data && data.model });
      return ok(data);
    } catch (e) {
      const res = toResponse(toHubError(e));
      log({ action, code: res.code, ms: now() - started, user: caller ? caller.logKey : '' });
      return res;
    } finally {
      if (entered) running.leave(caller.userKey);
    }
  };
}

module.exports = {
  createHandler,
  mapAiError,
  extractText,
  extractImage,
  normalizeUsage,
  TEXT_TIMEOUT_MS,
  IMAGE_TIMEOUT_MS
};
