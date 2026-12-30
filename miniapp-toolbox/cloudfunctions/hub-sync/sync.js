// hub-sync 业务逻辑：纯逻辑，数据库、身份、时间都由入口 index.js 注入，可在 Node 里直接单测。
//
// 动作（event.action）：
//   ping       连通性自检，不访问数据库
//   pull       增量拉取：按 (serverAt, _id) 游标分页，返回墓碑
//   push       批量推送：每条带 baseVersion，比较并交换写入；冲突时最后写入者胜，并告诉客户端结果
//   stats      我的云端占用（条数、字节、各类数量）
//   export     导出我的全部数据（分页，不含墓碑）
//   deleteAll  删除我的全部云端数据（hub_items、hub_usage、hub_meta），需要 confirm: 'DELETE_ALL'
//
// 隔离：所有读写都带 _openid = getWXContext().OPENID 条件；文档 ID 也由该 OPENID 派生（见 shared/ids.js）。
// 客户端传来的任何身份字段都不读。
'use strict';

const { ok, fail, toResponse, toHubError, isDuplicateError } = require('./shared/errors');
const { resolveCaller } = require('./shared/caller');
const { itemId, metaId } = require('./shared/ids');
const V = require('./shared/validate');
const { dayKey } = require('./shared/day');
const { readLimits, publicLimits } = require('./shared/limits');
const { consume, USAGE } = require('./shared/quota');
const { createBurstLimiter } = require('./shared/burst');
const { createLogger } = require('./shared/log');

const FN = 'hub-sync';
const SCHEMA = 1;
const ITEMS = 'hub_items';
const META = 'hub_meta';

// 同步的数据种类与键的格式（与小程序端 storage.js 生成的 ID 前缀一致）
const KINDS = {
  session: /^s_[A-Za-z0-9_]{1,60}$/,
  fav: /^f_[A-Za-z0-9_]{1,60}$/,
  gallery: /^g_[A-Za-z0-9_]{1,60}$/,
  draft: /^[A-Za-z0-9_][A-Za-z0-9_:.-]{0,79}$/,
  settings: /^settings$/
};
const DEVICE_RE = /^[A-Za-z0-9_-]{1,40}$/;
const CURSOR_ID_RE = /^i_[0-9a-f]{40}$/;

// 大小与条数限制（单位：字节、条）。callFunction 的请求 / 响应上限官方文档没有写明，这里保守取值
const SIZE = {
  itemBytes: 128 * 1024, // 单条数据（一个会话的消息等）
  batchItems: 50, // 单次推送条数
  batchBytes: 256 * 1024, // 单次推送总字节
  pageItems: 100, // 单页拉取条数
  pageBytes: 512 * 1024, // 单页拉取总字节（近似）
  futureSkewMs: 5 * 60 * 1000, // 设备时钟最多允许超前 5 分钟，超出部分截断
  writeConcurrency: 8 // 一批写入的并发数：并发写缩短云函数运行时间（按时长计费）
};

const BUDGET_NAMES = { 'sync.calls': 'syncCalls', 'sync.writes': 'syncWrites', 'sync.bytes': 'syncBytes' };
const updatedCount = (r) => (r && r.stats && Number(r.stats.updated)) || 0;
const removedCount = (r) => (r && r.stats && Number(r.stats.removed)) || 0;

/** 并发数受限的 map，保持结果顺序 */
async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  async function worker() {
    while (next < list.length) {
      const i = next++;
      out[i] = await fn(list[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

function parseBody(body) {
  try {
    return JSON.parse(body);
  } catch (e) {
    return null;
  }
}

/** 返回给小程序的条目格式 */
function toClient(doc) {
  return {
    kind: doc.kind,
    key: doc.key,
    version: doc.version,
    updatedAt: doc.updatedAt,
    serverAt: doc.serverAt,
    deleted: !!doc.deleted,
    device: doc.device || '',
    data: doc.deleted ? null : parseBody(doc.body)
  };
}

/** 游标 {t: serverAt, id: _id}；id 为空表示「serverAt >= t 的全部」 */
function parseCursor(v) {
  if (v === undefined || v === null) return { t: 0, id: '' };
  if (!V.isObj(v)) throw fail('E_INVALID', { field: 'since' });
  const t = V.int(v.t, { field: 'since.t', min: 0, max: Number.MAX_SAFE_INTEGER });
  const id = v.id === undefined || v.id === '' ? '' : V.str(v.id, { field: 'since.id', pattern: CURSOR_ID_RE });
  return { t, id };
}

/**
 * 创建处理函数。
 * @param {object} deps
 * @param {object} deps.db cloud.database()
 * @param {Function} [deps.now] 当前时间（毫秒）
 * @param {object} [deps.env] 环境变量（读取上限覆盖值）
 * @param {{log: Function}} [deps.logSink] 日志输出（默认 console）
 * @returns {(event: object, ctx: {getWXContext: Function}) => Promise<object>}
 */
function createHandler(deps) {
  const db = deps.db;
  const _ = db.command;
  const now = deps.now || Date.now;
  const limits = readLimits(deps.env || {});
  const log = createLogger(FN, deps.logSink);
  const burst = createBurstLimiter({ perMinute: limits.burstPerMinute, now });

  // ---------- 公共 ----------

  async function budget(caller, inc) {
    const checks = Object.keys(inc).map((field) => ({ field, max: limits[BUDGET_NAMES[field]] }));
    const r = await consume(db, { openid: caller.openid, day: dayKey(now()), now: now(), inc, checks });
    if (!r.ok) throw fail('E_DAILY_LIMIT', { limit: BUDGET_NAMES[r.exceeded] || 'syncCalls' });
  }

  function afterCursor(openid, c, extra) {
    const base = Object.assign({ _openid: openid }, extra);
    if (!c.id) return Object.assign(base, { serverAt: _.gte(c.t) });
    return _.and([base, _.or([{ serverAt: _.gt(c.t) }, { serverAt: c.t, _id: _.gt(c.id) }])]);
  }

  /** 按字节预算切一页；至少返回一条，保证游标能前进 */
  function page(docs, limit, since) {
    const items = [];
    let bytes = 0;
    for (const d of docs) {
      if (items.length >= limit) break;
      const size = (Number(d.size) || 0) + 256;
      if (items.length && bytes + size > SIZE.pageBytes) break;
      items.push(d);
      bytes += size;
    }
    const last = items[items.length - 1];
    return {
      items: items.map(toClient),
      next: last ? { t: last.serverAt, id: last._id } : since,
      hasMore: docs.length > items.length,
      serverTime: now()
    };
  }

  async function readOne(caller, id) {
    const res = await db.collection(ITEMS).where({ _id: id, _openid: caller.openid }).limit(1).get();
    return (res.data && res.data[0]) || null;
  }

  async function readMeta(caller) {
    const res = await db
      .collection(META)
      .where({ _id: metaId(caller.openid), _openid: caller.openid })
      .limit(1)
      .get();
    const doc = res.data && res.data[0];
    return {
      exists: !!doc,
      bytes: (doc && doc.bytes) || 0,
      items: (doc && doc.items) || 0,
      live: (doc && doc.live) || 0,
      kinds: (doc && doc.kinds) || {},
      lastPushAt: (doc && doc.lastPushAt) || 0
    };
  }

  /** 原子累加云端占用；没有变化时不访问数据库 */
  async function updateMeta(caller, meta, delta, t) {
    const kinds = Object.keys(delta.kinds).filter((k) => delta.kinds[k]);
    const changed = delta.bytes || delta.items || delta.live || kinds.length;
    const after = {
      bytes: meta.bytes + delta.bytes,
      items: meta.items + delta.items,
      live: meta.live + delta.live,
      kinds: Object.assign({}, meta.kinds)
    };
    kinds.forEach((k) => {
      after.kinds[k] = (after.kinds[k] || 0) + delta.kinds[k];
    });
    if (!changed) return after;
    const col = db.collection(META);
    const id = metaId(caller.openid);
    const data = {
      bytes: _.inc(delta.bytes),
      items: _.inc(delta.items),
      live: _.inc(delta.live),
      updatedAt: t,
      lastPushAt: t
    };
    kinds.forEach((k) => {
      data['kinds.' + k] = _.inc(delta.kinds[k]);
    });
    const where = { _id: id, _openid: caller.openid };
    if (meta.exists && updatedCount(await col.where(where).update({ data })) > 0) return after;
    try {
      await col.add({
        data: {
          _id: id,
          _openid: caller.openid,
          schema: SCHEMA,
          createdAt: t,
          updatedAt: t,
          lastPushAt: t,
          bytes: after.bytes,
          items: after.items,
          live: after.live,
          kinds: after.kinds
        }
      });
    } catch (e) {
      if (!isDuplicateError(e)) throw e;
      await col.where(where).update({ data });
    }
    return after;
  }

  // ---------- push ----------

  function normalizeItem(caller, raw, t, device) {
    if (!V.isObj(raw)) throw fail('E_INVALID', { field: 'items' });
    const kind = V.oneOf(raw.kind, Object.keys(KINDS), 'kind');
    const key = V.str(raw.key, { field: 'key', pattern: KINDS[kind] });
    const baseVersion = V.int(raw.baseVersion, {
      field: 'baseVersion',
      min: 0,
      max: 1000000000,
      optional: true,
      def: 0
    });
    const updatedAtRaw = V.int(raw.updatedAt, { field: 'updatedAt', min: 1, max: Number.MAX_SAFE_INTEGER });
    const deleted = V.bool(raw.deleted, { field: 'deleted' });
    let body = '';
    if (!deleted) {
      if (raw.data === undefined || raw.data === null) throw fail('E_INVALID', { field: 'data', reason: 'required' });
      body = V.jsonText(raw.data, { field: 'data' });
    } else if (raw.data !== undefined && raw.data !== null) {
      throw fail('E_INVALID', { field: 'data', reason: 'tombstone' });
    }
    const size = V.utf8Bytes(body);
    if (size > SIZE.itemBytes) throw fail('E_TOO_LARGE', { field: 'data', max: SIZE.itemBytes });
    return {
      id: itemId(caller.openid, kind, key),
      kind,
      key,
      baseVersion,
      // 设备时钟超前太多时截断，防止一台时钟错误的设备在冲突里永远获胜
      updatedAt: Math.min(updatedAtRaw, t + SIZE.futureSkewMs),
      deleted,
      body,
      size,
      device
    };
  }

  const liveOf = (doc) => (doc && !doc.deleted ? 1 : 0);

  function outcome(it, status, version, serverAt, cur, wrote, extra) {
    const res = {
      out: Object.assign({ kind: it.kind, key: it.key, status, version, serverAt }, extra),
      bytes: 0,
      items: 0,
      live: 0,
      kind: it.kind
    };
    if (wrote) {
      res.bytes = it.size - (cur ? Number(cur.size) || 0 : 0);
      res.items = cur ? 0 : 1;
      res.live = (it.deleted ? 0 : 1) - liveOf(cur);
    }
    return res;
  }

  /**
   * 写一条。冲突规则：
   *   - 云端没有：新建（并发新建撞主键时重读后再判断一次）；
   *   - 云端版本 == baseVersion：正常更新，版本 +1；
   *   - 云端版本 != baseVersion（别的设备改过）：最后写入者胜，比较客户端修改时间 updatedAt，
   *     相同再比较设备 ID，保证不同设备得出同样的结论；输了就把云端版本返回给客户端。
   * 写入用「where 版本号 = 读到的版本号」做比较并交换，防止两个并发请求互相覆盖。
   */
  async function writeOne(caller, it, cur, t, attempt) {
    const col = db.collection(ITEMS);
    // 内容与云端相同（重试、或两台设备做了同样的修改）：不写库，直接确认
    if (cur && cur.body === it.body && !!cur.deleted === it.deleted) {
      return outcome(it, 'ok', cur.version, cur.serverAt, cur, false);
    }
    let status = 'ok';
    if (cur && it.baseVersion !== cur.version) {
      const wins = it.updatedAt > cur.updatedAt || (it.updatedAt === cur.updatedAt && it.device > (cur.device || ''));
      if (!wins) return outcome(it, 'conflict-lose', cur.version, cur.serverAt, cur, false, { server: toClient(cur) });
      status = 'conflict-win';
    }
    const fields = {
      kind: it.kind,
      key: it.key,
      body: it.body,
      size: it.size,
      deleted: it.deleted,
      updatedAt: it.updatedAt,
      serverAt: t,
      device: it.device,
      schema: SCHEMA
    };
    if (!cur) {
      try {
        await col.add({
          data: Object.assign({ _id: it.id, _openid: caller.openid, version: 1, createdAt: t }, fields)
        });
        return outcome(it, status, 1, t, null, true);
      } catch (e) {
        if (!isDuplicateError(e) || attempt > 0) throw e;
        return writeOne(caller, it, await readOne(caller, it.id), t, attempt + 1);
      }
    }
    const where = { _id: it.id, _openid: caller.openid, version: cur.version };
    const res = await col.where(where).update({ data: Object.assign({ version: cur.version + 1 }, fields) });
    if (updatedCount(res) > 0) return outcome(it, status, cur.version + 1, t, cur, true);
    // 读到之后被别的请求改了：重读再判断一次，还不行就让客户端稍后重试
    if (attempt > 0) return outcome(it, 'retry', cur.version, cur.serverAt, cur, false);
    return writeOne(caller, it, await readOne(caller, it.id), t, attempt + 1);
  }

  async function push(ev, caller) {
    const device = ev.device === undefined ? 'unknown' : V.str(ev.device, { field: 'device', pattern: DEVICE_RE });
    if (!Array.isArray(ev.items) || !ev.items.length) throw fail('E_INVALID', { field: 'items' });
    if (ev.items.length > SIZE.batchItems) throw fail('E_TOO_LARGE', { field: 'items', max: SIZE.batchItems });
    const t = now();
    const items = ev.items.map((raw) => normalizeItem(caller, raw, t, device));
    const seen = new Set();
    items.forEach((it) => {
      if (seen.has(it.id)) throw fail('E_INVALID', { field: 'items', reason: 'duplicate' });
      seen.add(it.id);
    });
    const total = items.reduce((s, it) => s + it.size, 0);
    if (total > SIZE.batchBytes) throw fail('E_TOO_LARGE', { field: 'items', max: SIZE.batchBytes });

    await budget(caller, { 'sync.calls': 1, 'sync.writes': items.length, 'sync.bytes': total });

    // 一次查询读出这批条目在云端的现状
    const existing = await db
      .collection(ITEMS)
      .where({ _openid: caller.openid, _id: _.in(items.map((it) => it.id)) })
      .limit(SIZE.batchItems)
      .get();
    const byId = new Map((existing.data || []).map((d) => [d._id, d]));
    const meta = await readMeta(caller);

    // 云端空间上限：按「这批全部写入」估算增长
    let grow = 0;
    let fresh = 0;
    items.forEach((it) => {
      const cur = byId.get(it.id);
      grow += it.size - (cur ? Number(cur.size) || 0 : 0);
      if (!cur) fresh += 1;
    });
    if (grow > 0 && meta.bytes + grow > limits.userBytes)
      throw fail('E_STORAGE_FULL', { limit: 'userBytes', max: limits.userBytes });
    if (fresh > 0 && meta.items + fresh > limits.userItems)
      throw fail('E_STORAGE_FULL', { limit: 'userItems', max: limits.userItems });

    // 单条失败不影响其他条：失败的标记为 retry，客户端留在队列里稍后再推
    const results = await mapLimit(items, SIZE.writeConcurrency, (it) =>
      writeOne(caller, it, byId.get(it.id) || null, t, 0).catch(() =>
        outcome(it, 'retry', (byId.get(it.id) || {}).version || 0, 0, null, false)
      )
    );
    const delta = { bytes: 0, items: 0, live: 0, kinds: {} };
    results.forEach((r) => {
      delta.bytes += r.bytes;
      delta.items += r.items;
      delta.live += r.live;
      if (r.live) delta.kinds[r.kind] = (delta.kinds[r.kind] || 0) + r.live;
    });
    const after = await updateMeta(caller, meta, delta, t);
    return {
      results: results.map((r) => r.out),
      serverTime: t,
      storage: { bytes: after.bytes, items: after.items, maxBytes: limits.userBytes, maxItems: limits.userItems }
    };
  }

  // ---------- 其他动作 ----------

  async function pull(ev, caller) {
    const since = parseCursor(ev.since);
    const limit = V.int(ev.limit, { field: 'limit', min: 1, max: SIZE.pageItems, optional: true, def: SIZE.pageItems });
    await budget(caller, { 'sync.calls': 1 });
    const res = await db
      .collection(ITEMS)
      .where(afterCursor(caller.openid, since))
      .orderBy('serverAt', 'asc')
      .orderBy('_id', 'asc')
      .limit(limit + 1)
      .get();
    return page(res.data || [], limit, since);
  }

  async function exportItems(ev, caller) {
    const since = parseCursor(ev.cursor);
    await budget(caller, { 'sync.calls': 1 });
    const res = await db
      .collection(ITEMS)
      .where(afterCursor(caller.openid, since, { deleted: false }))
      .orderBy('serverAt', 'asc')
      .orderBy('_id', 'asc')
      .limit(SIZE.pageItems + 1)
      .get();
    return page(res.data || [], SIZE.pageItems, since);
  }

  async function stats(ev, caller) {
    await budget(caller, { 'sync.calls': 1 });
    const meta = await readMeta(caller);
    return {
      items: meta.items,
      live: meta.live,
      bytes: meta.bytes,
      kinds: meta.kinds,
      lastPushAt: meta.lastPushAt,
      limits: publicLimits(limits),
      serverTime: now()
    };
  }

  // 删除我的全部云端数据：不受每日配额限制（删除自己的数据必须随时可用）
  async function deleteAll(ev, caller) {
    if (ev.confirm !== 'DELETE_ALL') throw fail('E_CONFIRM_REQUIRED');
    const removed = {};
    for (const name of [ITEMS, USAGE, META]) {
      let total = 0;
      // 单次 remove 的条数上限官方没有写明，循环到删不出东西为止（最多 20 轮）
      for (let round = 0; round < 20; round++) {
        const n = removedCount(await db.collection(name).where({ _openid: caller.openid }).remove());
        total += n;
        if (n === 0) break;
      }
      removed[name] = total;
    }
    return { removed, serverTime: now() };
  }

  function ping() {
    return { fn: FN, schema: SCHEMA, serverTime: now(), limits: publicLimits(limits) };
  }

  const ACTIONS = { ping, pull, push, stats, export: exportItems, deleteAll };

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
      const n = data && (data.items || data.results) ? (data.items || data.results).length : 0;
      log({ action, code: 'OK', ms: now() - started, user: caller.logKey, n });
      return ok(data);
    } catch (e) {
      const res = toResponse(toHubError(e));
      log({ action, code: res.code, ms: now() - started, user: caller ? caller.logKey : '' });
      return res;
    }
  };
}

module.exports = { createHandler, KINDS, SIZE, ITEMS, META, toClient, parseCursor };
