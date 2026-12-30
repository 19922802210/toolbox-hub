// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 按用户按日的计数器（集合 hub_usage，每用户每天一条文档）。用量统计和每日上限共用这条文档：
//   client.*  小程序端直接调用 AI 的用量（由 hub-usage 上报累加）
//   server.*  hub-ai 在服务端以用户身份调用 AI 的用量
//   models.*  按模型拆分（模型 ID 里的点号换成下划线，避免被当成字段路径）
//   sync.*    hub-sync 的调用次数、写入条数、写入字节（每日配额）
//   usage.*   hub-usage 的上报次数
//
// consume() 用「带条件的更新」实现原子的「检查未超限并累加」：数据库对单条文档的更新是原子的，
// 条件不满足时更新 0 条，不需要事务，也不会出现两个并发请求都通过检查的情况。
'use strict';

const { isDuplicateError } = require('./errors');
const { usageId } = require('./ids');

const USAGE = 'hub_usage';

const COUNTERS = {
  client: ['calls', 'promptTokens', 'completionTokens', 'images', 'estimatedCalls'],
  server: ['textCalls', 'imageCalls', 'promptTokens', 'completionTokens', 'tokens'],
  sync: ['calls', 'writes', 'bytes'],
  usage: ['reports']
};

/** 新的一天的空文档（所有计数器为 0，避免「字段不存在」导致条件判断失效） */
function emptyUsageDoc(openid, day, now) {
  const doc = {
    _id: usageId(openid, day),
    _openid: openid,
    day,
    schema: 1,
    createdAt: now,
    updatedAt: now,
    models: {},
    reports: []
  };
  Object.keys(COUNTERS).forEach((group) => {
    doc[group] = {};
    COUNTERS[group].forEach((f) => {
      doc[group][f] = 0;
    });
  });
  return doc;
}

function getPath(obj, path) {
  return path.split('.').reduce((cur, k) => (cur && typeof cur === 'object' ? cur[k] : undefined), obj);
}

function addPath(obj, path, amount) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  const last = parts[parts.length - 1];
  cur[last] = (Number(cur[last]) || 0) + amount;
}

const updated = (r) => (r && r.stats && Number(r.stats.updated)) || 0;

/** 读出某用户某天的用量文档；不存在时返回 null（不用 doc().get()，避免依赖「不存在即抛错」的行为） */
async function readUsage(db, openid, day) {
  const res = await db
    .collection(USAGE)
    .where({ _id: usageId(openid, day), _openid: openid })
    .limit(1)
    .get();
  return (res && res.data && res.data[0]) || null;
}

/**
 * 原子地检查上限并累加。
 * @param {object} db 云数据库（cloud.database()）
 * @param {object} o
 * @param {string} o.openid 调用者（来自 getWXContext）
 * @param {string} o.day 'YYYYMMDD'
 * @param {number} o.now 当前时间戳
 * @param {Object<string, number>} o.inc 要累加的字段（点路径）→ 增量
 * @param {Array<{field: string, max: number}>} [o.checks] 累加后不能超过 max 的字段
 * @param {Object<string, {value: string, keep: number}>} [o.push] 往数组字段追加一个值，只保留最后 keep 个
 * @param {object} [o.guard] 额外的条件（例如上报 ID 不能重复）
 * @returns {Promise<{ok: boolean, created?: boolean, exceeded?: string, doc?: object}>}
 *   ok=false 时 exceeded 为超限的字段；都没超限说明 guard 不满足，doc 为当前文档
 */
async function consume(db, o) {
  const _ = db.command;
  const col = db.collection(USAGE);
  const id = usageId(o.openid, o.day);
  const inc = o.inc || {};
  const checks = o.checks || [];
  // 本次增量本身就超过上限：不用访问数据库
  for (const c of checks) {
    if ((inc[c.field] || 0) > c.max) return { ok: false, exceeded: c.field };
  }
  const conds = [{ _id: id, _openid: o.openid }];
  checks.forEach((c) => {
    const room = c.max - (inc[c.field] || 0);
    conds.push(_.or([{ [c.field]: _.lte(room) }, { [c.field]: _.exists(false) }]));
  });
  if (o.guard) conds.push(o.guard);
  const where = conds.length === 1 ? conds[0] : _.and(conds);
  const data = { updatedAt: o.now };
  Object.keys(inc).forEach((f) => {
    data[f] = _.inc(inc[f]);
  });
  const push = o.push || {};
  Object.keys(push).forEach((f) => {
    data[f] = _.push({ each: [push[f].value], slice: -push[f].keep });
  });

  if (updated(await col.where(where).update({ data })) > 0) return { ok: true };

  // 没更新到：可能是今天的文档还没建，先尝试新建（新建时同样要满足上限）
  const doc = emptyUsageDoc(o.openid, o.day, o.now);
  Object.keys(inc).forEach((f) => addPath(doc, f, inc[f]));
  Object.keys(push).forEach((f) => {
    doc[f] = [push[f].value];
  });
  try {
    await col.add({ data: doc });
    return { ok: true, created: true };
  } catch (e) {
    if (!isDuplicateError(e)) throw e;
  }
  // 文档已存在（之前就有，或刚被并发请求建好）：再试一次条件更新
  if (updated(await col.where(where).update({ data })) > 0) return { ok: true };

  // 仍然失败：读出来判断是哪一项超限
  const cur = await readUsage(db, o.openid, o.day);
  const hit = checks.find((c) => (Number(getPath(cur, c.field)) || 0) + (inc[c.field] || 0) > c.max);
  return { ok: false, exceeded: hit ? hit.field : '', doc: cur };
}

/** 退还之前占用的额度（AI 调用失败时用）。只做条件更新，不新建文档 */
async function refund(db, o) {
  const _ = db.command;
  const data = { updatedAt: o.now };
  Object.keys(o.inc).forEach((f) => {
    data[f] = _.inc(-Math.abs(o.inc[f]));
  });
  const res = await db
    .collection(USAGE)
    .where({ _id: usageId(o.openid, o.day), _openid: o.openid })
    .update({ data });
  return updated(res) > 0;
}

/** 只累加、不检查上限（记录实际用量） */
async function add(db, o) {
  return consume(db, { openid: o.openid, day: o.day, now: o.now, inc: o.inc });
}

module.exports = { USAGE, COUNTERS, emptyUsageDoc, readUsage, consume, refund, add, getPath, addPath };
