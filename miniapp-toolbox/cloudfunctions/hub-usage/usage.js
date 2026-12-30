// hub-usage 业务逻辑：用量按日、按模型聚合（原子自增），查询我的用量与每日上限。
//
// 动作（event.action）：
//   ping    连通性自检，不访问数据库
//   report  上报一批增量（小程序端直接调用 AI 产生的用量）。reportId 幂等：同一个 ID 重复上报只算一次
//   mine    我最近 N 天（1~31）的用量、今天的合计、每日上限与是否超限
//   export  导出我的全部用量记录（按天倒序分页）
//
// 小程序端直接调用 AI 时，服务端没法拦截，所以 client.* 的上限只用于「超限提示」；
// 需要强制上限时让请求走 hub-ai（服务端先检查上限再调用）。
'use strict';

const { ok, fail, toResponse, toHubError } = require('./shared/errors');
const { resolveCaller } = require('./shared/caller');
const V = require('./shared/validate');
const { dayKey, addDays, DAY_RE } = require('./shared/day');
const { readLimits, publicLimits } = require('./shared/limits');
const { consume, readUsage, USAGE, getPath } = require('./shared/quota');
const { createBurstLimiter } = require('./shared/burst');
const { createLogger } = require('./shared/log');
const { knownModelIds, isImageModel, modelKey } = require('./shared/models');

const FN = 'hub-usage';
const REPORT_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_ROWS = 20;
const KEEP_REPORT_IDS = 50;
// 单次上报的合理上限：防止改过的客户端一次写进离谱的数字
const ROW_MAX = { calls: 500, promptTokens: 20000000, completionTokens: 20000000, images: 200, estimatedCalls: 500 };

const n0 = (v) => Number(v) || 0;

/** 一天的文档 → 展示用的合计 */
function summarizeDay(doc) {
  const c = (doc && doc.client) || {};
  const s = (doc && doc.server) || {};
  const models = (doc && doc.models) || {};
  return {
    day: doc ? doc.day : '',
    client: {
      calls: n0(c.calls),
      promptTokens: n0(c.promptTokens),
      completionTokens: n0(c.completionTokens),
      tokens: n0(c.promptTokens) + n0(c.completionTokens),
      images: n0(c.images),
      estimatedCalls: n0(c.estimatedCalls)
    },
    server: {
      textCalls: n0(s.textCalls),
      imageCalls: n0(s.imageCalls),
      tokens: n0(s.tokens)
    },
    models: Object.keys(models).map((k) => ({
      key: k,
      calls: n0(models[k].calls),
      tokens: n0(models[k].tokens),
      images: n0(models[k].images)
    })),
    sync: {
      calls: n0(getPath(doc, 'sync.calls')),
      writes: n0(getPath(doc, 'sync.writes')),
      bytes: n0(getPath(doc, 'sync.bytes'))
    }
  };
}

/** 今天是否超过各项每日上限 */
function overFlags(today, limits) {
  return {
    clientCalls: today.client.calls >= limits.clientCalls,
    clientTokens: today.client.tokens >= limits.clientTokens,
    clientImages: today.client.images >= limits.clientImages,
    aiText: today.server.textCalls >= limits.aiText,
    aiImage: today.server.imageCalls >= limits.aiImage,
    aiTokens: today.server.tokens >= limits.aiTokens
  };
}

/**
 * @param {object} deps 同 hub-sync：db、now、env、logSink
 */
function createHandler(deps) {
  const db = deps.db;
  const _ = db.command;
  const now = deps.now || Date.now;
  const limits = readLimits(deps.env || {});
  const log = createLogger(FN, deps.logSink);
  const burst = createBurstLimiter({ perMinute: limits.burstPerMinute, now });
  const known = knownModelIds();

  function normalizeRow(raw) {
    if (!V.isObj(raw)) throw fail('E_INVALID', { field: 'rows' });
    const model = V.oneOf(raw.model, known, 'model');
    const row = { model };
    Object.keys(ROW_MAX).forEach((f) => {
      row[f] = V.int(raw[f], { field: f, min: 0, max: ROW_MAX[f], optional: true, def: 0 });
    });
    if (row.estimatedCalls > row.calls) throw fail('E_INVALID', { field: 'estimatedCalls' });
    // 生图只计张数，不计 Token
    if (isImageModel(model) && (row.promptTokens || row.completionTokens))
      throw fail('E_INVALID', { field: 'promptTokens' });
    return row;
  }

  async function report(ev, caller) {
    const reportId = V.str(ev.reportId, { field: 'reportId', pattern: REPORT_ID_RE });
    const today = dayKey(now());
    // 允许补报昨天的（跨零点时离线的情况），更早的不收
    const day = ev.day === undefined ? today : V.str(ev.day, { field: 'day', pattern: DAY_RE });
    if (day !== today && day !== addDays(today, -1)) throw fail('E_INVALID', { field: 'day', reason: 'range' });
    if (!Array.isArray(ev.rows) || !ev.rows.length) throw fail('E_INVALID', { field: 'rows' });
    if (ev.rows.length > MAX_ROWS) throw fail('E_TOO_LARGE', { field: 'rows', max: MAX_ROWS });
    const rows = ev.rows.map(normalizeRow);
    if (new Set(rows.map((r) => r.model)).size !== rows.length)
      throw fail('E_INVALID', { field: 'rows', reason: 'duplicate' });

    const inc = { 'usage.reports': 1 };
    const addTo = (field, v) => {
      if (v) inc[field] = (inc[field] || 0) + v;
    };
    rows.forEach((r) => {
      const mk = 'models.' + modelKey(r.model);
      addTo('client.calls', r.calls);
      addTo('client.estimatedCalls', r.estimatedCalls);
      addTo(mk + '.calls', r.calls);
      if (isImageModel(r.model)) {
        addTo('client.images', r.images || r.calls);
        addTo(mk + '.images', r.images || r.calls);
      } else {
        addTo('client.promptTokens', r.promptTokens);
        addTo('client.completionTokens', r.completionTokens);
        addTo(mk + '.tokens', r.promptTokens + r.completionTokens);
      }
    });
    const res = await consume(db, {
      openid: caller.openid,
      day,
      now: now(),
      inc,
      checks: [{ field: 'usage.reports', max: limits.usageReports }],
      push: { reports: { value: reportId, keep: KEEP_REPORT_IDS } },
      // 幂等：同一个 reportId 已经记过就不再累加
      guard: { reports: _.neq(reportId) }
    });
    let duplicate = false;
    let doc = null;
    if (!res.ok) {
      const reports = (res.doc && res.doc.reports) || [];
      if (reports.includes(reportId)) {
        // 重试或网络重发：已经记过，直接返回成功
        duplicate = true;
        doc = res.doc;
      } else if (res.exceeded) throw fail('E_DAILY_LIMIT', { limit: 'usageReports' });
      else throw fail('E_DB');
    }
    // 返回今天的合计，客户端据此提示是否超限（多 1 次读；上报的是昨天时也返回今天）
    if (!doc || doc.day !== today) doc = await readUsage(db, caller.openid, today);
    const sum = summarizeDay(doc || { day: today });
    sum.day = today;
    return { duplicate, today: sum, over: overFlags(sum, limits), limits: publicLimits(limits), serverTime: now() };
  }

  async function mine(ev, caller) {
    const days = V.int(ev.days, { field: 'days', min: 1, max: 31, optional: true, def: 7 });
    const today = dayKey(now());
    const from = addDays(today, -(days - 1));
    const res = await db
      .collection(USAGE)
      .where({ _openid: caller.openid, day: _.gte(from) })
      .orderBy('day', 'desc')
      .limit(31)
      .get();
    const list = (res.data || []).map(summarizeDay);
    const todayRow = list.find((d) => d.day === today) || summarizeDay({ day: today });
    return {
      days: list,
      today: todayRow,
      over: overFlags(todayRow, limits),
      limits: publicLimits(limits),
      serverTime: now()
    };
  }

  async function exportUsage(ev, caller) {
    const before = ev.before === undefined ? '' : V.str(ev.before, { field: 'before', pattern: DAY_RE });
    const cond = { _openid: caller.openid };
    if (before) cond.day = _.lt(before);
    const res = await db.collection(USAGE).where(cond).orderBy('day', 'desc').limit(101).get();
    const docs = res.data || [];
    const list = docs.slice(0, 100).map(summarizeDay);
    return {
      days: list,
      next: list.length ? list[list.length - 1].day : before,
      hasMore: docs.length > 100,
      serverTime: now()
    };
  }

  function ping() {
    return { fn: FN, serverTime: now(), today: dayKey(now()), limits: publicLimits(limits) };
  }

  const ACTIONS = { ping, report, mine, export: exportUsage };

  return async function handle(event, ctx) {
    const started = now();
    let action = '';
    let caller = null;
    try {
      const ev = V.isObj(event) ? event : {};
      action = typeof ev.action === 'string' && ev.action.length <= 20 ? ev.action : '';
      const getCtx = ctx && typeof ctx.getWXContext === 'function' ? ctx.getWXContext : () => null;
      caller = resolveCaller(getCtx(), { allowedSources: limits.allowedSources });
      if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) throw fail('E_BAD_ACTION');
      if (!burst.hit(caller.userKey)) throw fail('E_RATE_LIMITED', { retryAfter: 60 });
      const data = await ACTIONS[action](ev, caller);
      log({
        action,
        code: 'OK',
        ms: now() - started,
        user: caller.logKey,
        n: data && data.days ? data.days.length : 0
      });
      return ok(data);
    } catch (e) {
      const res = toResponse(toHubError(e));
      log({ action, code: res.code, ms: now() - started, user: caller ? caller.logKey : '' });
      return res;
    }
  };
}

module.exports = { createHandler, summarizeDay, overFlags, ROW_MAX };
