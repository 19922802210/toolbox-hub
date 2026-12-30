// 云同步纯逻辑（二期，可选功能）：不调用 wx、不发请求，Node 里可直接单测。
//
//   本机数据 → 同步条目（规范化 + 指纹）→ 与「上次同步状态」比较，算出待上传的变化（这就是离线队列：
//   待上传的内容随时能从本机数据和同步状态重新算出来，断网、退出小程序都不会丢）→ 分批；
//   云端条目 → 写回本机（会话按消息窗口合并、画廊保留本机图片文件、设置只合并允许的字段）；
//   冲突（最后写入者胜）、失败退避、用量增量、北京时间日期。
//
// 同步哪些：会话（含最近约 100KB 的消息）、收藏、画廊元数据（不含图片文件）、文案工坊草稿、设置（不含主题）。
// 不同步：图片文件、最近使用、对话输入框草稿、演示数据（演示模式的本地模拟除外）、云同步自身的状态。
const { LIMITS, DEFAULT_SETTINGS, byteSize } = require('../utils/storage');

const KINDS = ['session', 'fav', 'gallery', 'draft', 'settings'];
// 与 hub-sync 的键格式一致
const KEY_RE = {
  session: /^s_[A-Za-z0-9_]{1,60}$/,
  fav: /^f_[A-Za-z0-9_]{1,60}$/,
  gallery: /^g_[A-Za-z0-9_]{1,60}$/,
  draft: /^[A-Za-z0-9_][A-Za-z0-9_:.-]{0,79}$/,
  settings: /^settings$/
};
const SESSION_WINDOW_BYTES = 100 * 1024; // 云端每个会话最多保留最近这么多字节的消息
const ITEM_BYTES = 120 * 1024; // 单条上限（服务端 128KB，留余量）
const BATCH_ITEMS = 50;
const BATCH_BYTES = 240 * 1024; // 单次推送（服务端 256KB，留余量给请求外层）
const MESSAGE_CHARS = 20000;
const TEXT_CHARS = 20000;
const META_BYTES = 2048;
const SETTINGS_SKIP = ['v', 'theme', 'demoSeeded']; // 主题跟着设备走；演示标记只在本机有意义
const DRAFT_SYNC = /^copy:/; // 只同步文案工坊的草稿
const REWIND_MS = 10 * 1000; // 拉取游标回退 10 秒，兜底不同实例之间的时钟误差（多拿到的条目按版本号跳过）
const DELETE_CONFIRM = 10; // 一次要同步删除 10 条及以上时先问用户，防止误删扩散到所有设备
const MSG_FIELDS = {
  id: 'string',
  role: 'string',
  content: 'string',
  ts: 'number',
  model: 'string',
  degraded: 'boolean',
  stopped: 'boolean',
  error: 'string'
};

// ---------- 指纹 ----------

/** 键排序后的 JSON，保证同样的数据得到同样的文本 */
function stable(v) {
  if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
  if (v && typeof v === 'object') {
    return (
      '{' +
      Object.keys(v)
        .filter((k) => v[k] !== undefined)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + stable(v[k]))
        .join(',') +
      '}'
    );
  }
  return JSON.stringify(v === undefined ? null : v);
}

/** 64 位指纹（FNV-1a 与 djb2 各 32 位拼接），只用于判断「变没变」 */
function hash(text) {
  let a = 0x811c9dc5;
  let b = 5381;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a ^= c;
    a = Math.imul(a, 0x01000193) >>> 0;
    b = (Math.imul(b, 33) + c) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

const hashData = (data) => hash(stable(data));

// ---------- 规范化 ----------

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** 纯 JSON 且不超过 maxBytes 时原样返回，否则返回 undefined */
function jsonSafe(v, maxBytes) {
  if (v === undefined) return undefined;
  try {
    const text = JSON.stringify(v);
    if (text === undefined || byteSize(v) > maxBytes) return undefined;
    return JSON.parse(text);
  } catch (e) {
    return undefined;
  }
}

function cleanMessage(m) {
  if (!m || typeof m !== 'object' || typeof m.content !== 'string') return null;
  if (!['user', 'assistant', 'system'].includes(m.role)) return null;
  const out = {};
  Object.keys(MSG_FIELDS).forEach((k) => {
    if (typeof m[k] === MSG_FIELDS[k]) out[k] = m[k];
  });
  out.content = out.content.slice(0, MESSAGE_CHARS);
  if (out.error) out.error = out.error.slice(0, 200);
  else if (m.error && typeof m.error === 'object') out.error = str(String(m.error.code || 'error'), 40);
  return out;
}

/** 会话：元信息 + 最近一段消息（窗口）。windowStart>0 表示更早的消息只留在各自设备上 */
function sessionData(meta, messages) {
  const msgs = (messages || []).map(cleanMessage).filter(Boolean);
  let start = msgs.length;
  let size = 0;
  while (start > 0) {
    const b = byteSize(msgs[start - 1]);
    if (size + b > SESSION_WINDOW_BYTES && start < msgs.length) break;
    size += b;
    start -= 1;
  }
  const windowList = msgs.slice(start);
  return {
    meta: {
      id: meta.id,
      title: str(meta.title, 60),
      model: str(meta.model, 64),
      promptId: str(meta.promptId, 64),
      updatedAt: num(meta.updatedAt),
      count: msgs.length
    },
    messages: windowList,
    windowStart: start > 0 && windowList.length ? num(windowList[0].ts) : 0
  };
}

function favData(f) {
  const out = {
    id: f.id,
    type: str(f.type, 32),
    title: str(f.title, 100),
    content: str(f.content, TEXT_CHARS),
    ts: num(f.ts)
  };
  const meta = jsonSafe(f.meta, META_BYTES);
  if (meta !== undefined) out.meta = meta;
  return out;
}

/** 画廊只同步元数据：本机文件路径因设备而异，远程地址 12 小时后失效，都不上传 */
function galleryData(g) {
  return {
    id: g.id,
    prompt: str(g.prompt, 1000),
    size: str(g.size, 16),
    width: num(g.width),
    height: num(g.height),
    ts: num(g.ts)
  };
}

function settingsData(s) {
  const out = {};
  Object.keys(s || {})
    .filter((k) => !SETTINGS_SKIP.includes(k) && !k.startsWith('_'))
    .sort()
    .forEach((k) => {
      const v = jsonSafe(s[k], 16 * 1024);
      if (v !== undefined) out[k] = v;
    });
  return out;
}

/** 设置与默认值完全相同（用户没改过）：首次同步时不拿默认值覆盖别的设备上的自定义 */
const isDefaultSettings = (data) => stable(data) === stable(settingsData(DEFAULT_SETTINGS));

function isEmptyDraft(v) {
  if (v === null || v === undefined || v === '') return true;
  if (typeof v === 'object' && !Array.isArray(v)) return Object.values(v).every((x) => x === '' || x === null);
  return false;
}

function entry(kind, key, data, natural) {
  return { kind, key, data, natural: num(natural), hash: hashData(data), size: byteSize(data) };
}

/**
 * 本机全部可同步数据的快照。
 * @param {object} storage utils/storage.js 的实例
 * @param {{includeDemo?: boolean}} [opts] 演示模式的本地模拟里也同步演示数据
 * @returns {{items: Map<string, object>, tooBig: number}} items 的键为 `${kind}:${key}`
 */
function snapshot(storage, opts = {}) {
  const items = new Map();
  let tooBig = 0;
  const put = (e) => {
    if (!KEY_RE[e.kind].test(e.key)) return;
    if (e.size > ITEM_BYTES) {
      tooBig += 1;
      return;
    }
    items.set(e.kind + ':' + e.key, e);
  };
  storage.listSessions().forEach((s) => {
    if (s.demo && !opts.includeDemo) return;
    put(entry('session', s.id, sessionData(s, storage.getMessages(s.id)), s.updatedAt));
  });
  storage.listFavs().forEach((f) => put(entry('fav', f.id, favData(f), f.ts)));
  storage.listGallery().forEach((g) => {
    if (g.demo && !opts.includeDemo) return;
    put(entry('gallery', g.id, galleryData(g), g.ts));
  });
  storage
    .allKeys()
    .filter((k) => k.startsWith('draft:'))
    .forEach((k) => {
      const name = k.slice(6);
      if (!DRAFT_SYNC.test(name)) return;
      const value = jsonSafe(storage.get(k, null), LIMITS.draft);
      if (isEmptyDraft(value)) return;
      put(entry('draft', name, { value }, 0));
    });
  put(entry('settings', 'settings', settingsData(storage.getSettings()), 0));
  return { items, tooBig };
}

/** 只取一条（写回云端条目后重新计算指纹用） */
function snapshotOne(storage, kind, key, opts = {}) {
  let e = null;
  if (kind === 'session') {
    const s = storage.listSessions().find((x) => x.id === key);
    if (s && (!s.demo || opts.includeDemo))
      e = entry('session', key, sessionData(s, storage.getMessages(key)), s.updatedAt);
  } else if (kind === 'fav') {
    const f = storage.listFavs().find((x) => x.id === key);
    if (f) e = entry('fav', key, favData(f), f.ts);
  } else if (kind === 'gallery') {
    const g = storage.listGallery().find((x) => x.id === key);
    if (g && (!g.demo || opts.includeDemo)) e = entry('gallery', key, galleryData(g), g.ts);
  } else if (kind === 'draft') {
    const value = jsonSafe(storage.get('draft:' + key, null), LIMITS.draft);
    if (DRAFT_SYNC.test(key) && !isEmptyDraft(value)) e = entry('draft', key, { value }, 0);
  } else if (kind === 'settings') {
    e = entry('settings', 'settings', settingsData(storage.getSettings()), 0);
  }
  return e && e.size <= ITEM_BYTES ? e : null;
}

// ---------- 变化检测 ----------

/**
 * 本机这条数据的修改时间（用于冲突时的「最后写入者胜」）。
 * 有自带时间戳（会话 updatedAt、收藏与画廊 ts）且比上次同步时新就用它；否则用第一次发现它变化的时间。
 */
function changeTime(local, prev, dirtyAt, now) {
  if (!local) return dirtyAt || now; // 本机删除：删除时间未知，用发现的时间
  if (local.kind === 'settings' && !prev && isDefaultSettings(local.data)) return 1;
  if (local.natural && local.natural > ((prev && prev.u) || 0)) return local.natural;
  return dirtyAt || now;
}

/** 本机相对上次同步是否有未上传的变化 */
function isDirty(local, prev) {
  if (local) return !prev || !!prev.d || prev.h !== local.hash;
  return !!(prev && !prev.d);
}

/**
 * 比较快照与同步状态，得到待上传的操作。
 * @param {Map} items snapshot().items
 * @param {Object<string, {h: string, v: number, u: number, d?: boolean}>} known 上次同步状态
 * @param {Object<string, number>} dirtyAt 第一次发现各条变化的时间
 * @param {number} now
 */
function collectChanges(items, known, dirtyAt, now) {
  const ops = [];
  items.forEach((e, id) => {
    const prev = known[id];
    if (!isDirty(e, prev)) return;
    ops.push({
      id,
      kind: e.kind,
      key: e.key,
      deleted: false,
      data: e.data,
      hash: e.hash,
      size: e.size,
      updatedAt: changeTime(e, prev, dirtyAt[id], now),
      baseVersion: (prev && prev.v) || 0
    });
  });
  Object.keys(known).forEach((id) => {
    const prev = known[id];
    if (prev.d || items.has(id)) return;
    const cut = id.indexOf(':');
    ops.push({
      id,
      kind: id.slice(0, cut),
      key: id.slice(cut + 1),
      deleted: true,
      data: null,
      hash: '',
      size: 0,
      updatedAt: changeTime(null, prev, dirtyAt[id], now),
      baseVersion: prev.v || 0
    });
  });
  return ops;
}

/** 按条数与字节分批 */
function planBatches(ops, maxItems = BATCH_ITEMS, maxBytes = BATCH_BYTES) {
  const batches = [];
  let cur = [];
  let bytes = 0;
  ops.forEach((op) => {
    const size = (op.size || 0) + 200;
    if (cur.length && (cur.length >= maxItems || bytes + size > maxBytes)) {
      batches.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(op);
    bytes += size;
  });
  if (cur.length) batches.push(cur);
  return batches;
}

/** 发给 hub-sync 的格式 */
const toWire = (op) =>
  op.deleted
    ? { kind: op.kind, key: op.key, baseVersion: op.baseVersion, updatedAt: op.updatedAt, deleted: true }
    : { kind: op.kind, key: op.key, baseVersion: op.baseVersion, updatedAt: op.updatedAt, data: op.data };

/** 云端这条比本机新吗（冲突时） */
const remoteWins = (remote, localTime, deviceId) =>
  remote.updatedAt > localTime || (remote.updatedAt === localTime && String(remote.device || '') > String(deviceId));

// ---------- 写回本机 ----------

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** 会话消息合并：保留本机比云端窗口更早的消息，窗口内以云端为准 */
function mergeMessages(localMsgs, data) {
  const remote = (data.messages || []).map(cleanMessage).filter(Boolean);
  let merged = remote;
  if (data.windowStart > 0) {
    const older = (localMsgs || []).filter((m) => m && num(m.ts) < data.windowStart);
    merged = older.concat(remote);
  }
  return merged.slice(-LIMITS.messages);
}

function lastPreview(list) {
  const last = list[list.length - 1];
  return last ? String(last.content).slice(0, 40) : '';
}

function applySession(storage, item) {
  const list = storage.get('sessions', []);
  const idx = list.findIndex((s) => s.id === item.key);
  if (item.deleted) {
    if (idx < 0) return { ok: true };
    const res = storage.set(
      'sessions',
      list.filter((s) => s.id !== item.key)
    );
    if (!res.ok) return { ok: false, reason: 'storage' };
    storage.remove('s:' + item.key);
    return { ok: true };
  }
  const d = item.data;
  if (!isObj(d) || !isObj(d.meta) || !Array.isArray(d.messages)) return { ok: false, reason: 'invalid' };
  if (idx < 0 && list.length >= LIMITS.sessions) return { ok: false, reason: 'full' };
  let msgs = mergeMessages(storage.getMessages(item.key), d);
  while (msgs.length > 1 && byteSize(msgs) > 800 * 1024) msgs = msgs.slice(1);
  const meta = {
    id: item.key,
    title: str(d.meta.title, 60) || (idx >= 0 ? list[idx].title : ''),
    model: str(d.meta.model, 64) || 'hy4-flash',
    promptId: str(d.meta.promptId, 64) || 'general',
    updatedAt: num(d.meta.updatedAt) || item.updatedAt,
    count: msgs.length,
    preview: lastPreview(msgs)
  };
  if (!storage.set('s:' + item.key, msgs).ok) return { ok: false, reason: 'storage' };
  const next = list.slice();
  if (idx >= 0) next[idx] = Object.assign({}, list[idx], meta);
  else next.push(meta);
  return storage.set('sessions', next).ok ? { ok: true } : { ok: false, reason: 'storage' };
}

function applyFav(storage, item) {
  const list = storage.get('favs', []);
  if (item.deleted) {
    return storage.set(
      'favs',
      list.filter((f) => f.id !== item.key)
    ).ok
      ? { ok: true }
      : { ok: false, reason: 'storage' };
  }
  const d = item.data;
  if (!isObj(d) || typeof d.content !== 'string') return { ok: false, reason: 'invalid' };
  const idx = list.findIndex((f) => f.id === item.key);
  // 本机已有内容相同、ID 不同的收藏（两台设备各自收藏了同一句）：保留本机那条，不重复
  const dupKey = (f) => f.type + '\u0000' + String(f.content).trim();
  if (idx < 0 && list.some((f) => dupKey(f) === dupKey(d))) return { ok: false, reason: 'dup' };
  if (idx < 0 && list.length >= LIMITS.favs) return { ok: false, reason: 'full' };
  const fav = favData(Object.assign({}, d, { id: item.key }));
  const next = list.slice();
  if (idx >= 0) next[idx] = Object.assign({}, list[idx], fav);
  else next.push(fav);
  return storage.set('favs', next).ok ? { ok: true } : { ok: false, reason: 'storage' };
}

function applyGallery(storage, item, opts) {
  const list = storage.get('gallery', []);
  const idx = list.findIndex((g) => g.id === item.key);
  if (item.deleted) {
    if (idx < 0) return { ok: true };
    const old = list[idx];
    const res = storage.set(
      'gallery',
      list.filter((g) => g.id !== item.key)
    );
    if (!res.ok) return { ok: false, reason: 'storage' };
    // 本机保存过的图片文件一起删掉，避免留下孤儿文件
    if (old.persisted && /^wxfile:\/\//.test(old.path || '') && opts.removeFile) opts.removeFile(old.path);
    return { ok: true };
  }
  const d = item.data;
  if (!isObj(d) || typeof d.prompt !== 'string') return { ok: false, reason: 'invalid' };
  const meta = galleryData(Object.assign({}, d, { id: item.key }));
  const next = list.slice();
  if (idx >= 0) {
    // 本机已有这张图（多半就是从本机同步上去的）：只更新元数据，保留文件路径
    next[idx] = Object.assign({}, list[idx], meta);
  } else {
    if (list.length >= LIMITS.gallery) return { ok: false, reason: 'full' };
    // 别的设备生成的图：本机没有文件，显示为占位（可复用提示词重新生成）
    next.push(Object.assign(meta, { missingFile: true, persisted: false }));
  }
  next.sort((a, b) => b.ts - a.ts);
  return storage.set('gallery', next).ok ? { ok: true } : { ok: false, reason: 'storage' };
}

function applyDraft(storage, item) {
  if (!DRAFT_SYNC.test(item.key)) return { ok: false, reason: 'invalid' };
  if (item.deleted) {
    storage.remove('draft:' + item.key);
    return { ok: true };
  }
  if (!isObj(item.data) || !('value' in item.data)) return { ok: false, reason: 'invalid' };
  const res = storage.setDraft(item.key, item.data.value);
  return res.ok ? { ok: true } : { ok: false, reason: 'storage' };
}

function applySettings(storage, item, opts) {
  if (item.deleted) return { ok: true };
  if (!isObj(item.data)) return { ok: false, reason: 'invalid' };
  const incoming = settingsData(item.data);
  const before = storage.getSettings();
  const res = storage.patchSettings(incoming);
  if (!res.ok) return { ok: false, reason: 'storage' };
  const changed = Object.keys(incoming).filter((k) => stable(before[k]) !== stable(incoming[k]));
  if (changed.length && opts.onSettings) opts.onSettings(changed);
  return { ok: true };
}

/**
 * 把一条云端条目写回本机。
 * @param {object} storage
 * @param {{kind: string, key: string, deleted: boolean, data: *, updatedAt: number}} item
 * @param {{removeFile?: Function, onSettings?: Function}} [opts]
 * @returns {{ok: boolean, reason?: string}} reason：full 本机已满、dup 重复收藏、invalid 数据不合法、storage 写入失败
 */
function applyRemote(storage, item, opts = {}) {
  if (!item || !KINDS.includes(item.kind) || !KEY_RE[item.kind].test(String(item.key)))
    return { ok: false, reason: 'invalid' };
  if (item.kind === 'session') return applySession(storage, item);
  if (item.kind === 'fav') return applyFav(storage, item);
  if (item.kind === 'gallery') return applyGallery(storage, item, opts);
  if (item.kind === 'draft') return applyDraft(storage, item);
  return applySettings(storage, item, opts);
}

/** 冲突提示里显示的名字（只存在本机） */
function labelOf(kind, data) {
  const d = isObj(data) ? data : {};
  if (kind === 'session') return str(d.meta && d.meta.title, 20);
  if (kind === 'fav') return str(d.title || d.content, 20);
  if (kind === 'gallery') return str(d.prompt, 20);
  return '';
}

// ---------- 退避、游标、日期 ----------

/** 第 n 次连续失败后的等待：30 秒起翻倍，最多 30 分钟，±20% 抖动避免大家同时重试 */
function nextDelay(failures, random = Math.random) {
  const base = Math.min(30 * 60 * 1000, 30 * 1000 * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.8 + 0.4 * random()));
}

const rewind = (next) => ({ t: Math.max(0, ((next && next.t) || 0) - REWIND_MS), id: '' });

const pad = (n) => String(n).padStart(2, '0');
/** 北京时间日期键 YYYYMMDD（与云函数的切日规则一致） */
function dayKey(ts) {
  const d = new Date(Number(ts) + 8 * 3600 * 1000);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

// ---------- 用量增量 ----------

const USAGE_FIELDS = ['calls', 'promptTokens', 'completionTokens', 'images', 'estimatedCalls'];
// 与 hub-usage 的单次上报上限一致；超出的部分截断（只影响统计，不影响使用）
const ROW_MAX = { calls: 500, promptTokens: 20000000, completionTokens: 20000000, images: 200, estimatedCalls: 500 };

/** 本地用量（services/usage.js 的记录）的基线快照 */
function usageSnapshot(local) {
  const by = (local && local.byModel) || {};
  const out = { since: (local && local.since) || 0, byModel: {} };
  Object.keys(by).forEach((m) => {
    out.byModel[m] = {};
    USAGE_FIELDS.forEach((f) => {
      out.byModel[m][f] = num(by[m][f]);
    });
  });
  return out;
}

/**
 * 相对基线的增量，按模型一行。本地用量被重置过（since 变了或数字变小）时，从 0 重新算。
 * @param {object} local storage 里的 usage
 * @param {object} snap usageSnapshot() 的结果
 * @param {string[]} models 允许上报的模型
 * @param {string} imageModel 生图模型（只计张数）
 */
function usageRows(local, snap, models, imageModel) {
  const cur = usageSnapshot(local);
  const sameEra = snap && snap.since === cur.since;
  const rows = [];
  Object.keys(cur.byModel).forEach((model) => {
    if (!models.includes(model)) return;
    const now = cur.byModel[model];
    let base = (sameEra && snap.byModel[model]) || {};
    if (USAGE_FIELDS.some((f) => now[f] < num(base[f]))) base = {};
    const row = { model };
    USAGE_FIELDS.forEach((f) => {
      row[f] = Math.min(ROW_MAX[f], Math.max(0, now[f] - num(base[f])));
    });
    if (model === imageModel) {
      row.promptTokens = 0;
      row.completionTokens = 0;
      row.images = row.images || row.calls;
    }
    row.estimatedCalls = Math.min(row.estimatedCalls, row.calls);
    if (row.calls > 0) rows.push(row);
  });
  return rows.slice(0, 20);
}

module.exports = {
  KINDS,
  KEY_RE,
  SESSION_WINDOW_BYTES,
  ITEM_BYTES,
  BATCH_ITEMS,
  BATCH_BYTES,
  REWIND_MS,
  DELETE_CONFIRM,
  SETTINGS_SKIP,
  stable,
  hash,
  hashData,
  cleanMessage,
  sessionData,
  favData,
  galleryData,
  settingsData,
  isDefaultSettings,
  snapshot,
  snapshotOne,
  changeTime,
  isDirty,
  collectChanges,
  planBatches,
  toWire,
  remoteWins,
  mergeMessages,
  applyRemote,
  labelOf,
  nextDelay,
  rewind,
  dayKey,
  usageSnapshot,
  usageRows
};
