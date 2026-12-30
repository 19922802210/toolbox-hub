// 云同步（二期，实验功能，默认关闭）：开关、同步、冲突处理、失败退避、用量上报、导出 / 删除云端数据。
//
// 规则：
//   - 只有用户在「云同步」页主动开启后才会调用云函数；关闭时不会自动发起任何云端调用（只有用户在页面上
//     手动点「导出 / 删除我的云端数据」时才调用一次，且只在曾经开启过时显示这两个按钮）。
//   - 演示模式（没有配置环境 ID）下用本机模拟的云端（services/cloud-transport.js），不发任何请求。
//   - 一次同步 = 先拉（增量游标）→ 再推（只推变化，分批）→ 上报用量增量。失败按退避时间自动重试。
//   - 待上传的变化由「本机数据 vs 上次同步状态」算出（见 cloud-sync-core.js），断网、退出都不会丢。
const core = require('./cloud-sync-core');
const T = require('./cloud-transport');
const { storage: sharedStorage } = require('../utils/storage');
const config = require('../utils/config');
const { MODELS, usableModelIds, DEFAULT_MODEL } = require('../config/models');
const { IMAGE_MODEL } = require('./ai-core');

const STATE_KEY = 'cloud'; // 真实模式的同步状态
const DEMO_STATE_KEY = 'cloudDemoState'; // 演示模式单独一份，切到真实模式时互不影响
const CORRUPT_KEY = 'cloud:corrupt'; // 读到损坏的状态时把原值留在这里
const STATE_V = 1;
const MAX_PAGES = 50; // 单次同步最多拉 50 页（5000 条），防止异常数据导致死循环
const AUTO_GAP_MS = 15 * 60 * 1000; // 回到小程序时，距上次同步超过 15 分钟才自动同步
const HIDE_GAP_MS = 2 * 60 * 1000; // 离开小程序时，距上次同步超过 2 分钟才自动推送
const MAX_CONFLICTS = 20;
const REPORT_MODELS = MODELS.map((m) => m.id).concat([IMAGE_MODEL]);
const DAY_MS = 24 * 3600 * 1000;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function defaultRemoveFile(filePath) {
  try {
    wx.getFileSystemManager().removeSavedFile({ filePath, fail() {} });
  } catch (e) {
    /* 文件可能已被系统清理 */
  }
}

// 云端的设置写回本机后：语言可能变了，通知页面刷新（主题不同步）
function defaultOnSettings(changed) {
  try {
    const app = typeof getApp === 'function' ? getApp() : null;
    if (app && changed.includes('lang') && app.refreshLang) app.refreshLang();
  } catch (e) {
    /* 没有 App 实例（单测）时忽略 */
  }
}

function randomId(random, n = 12) {
  let s = '';
  while (s.length < n) s += random().toString(36).slice(2);
  return s.slice(0, n);
}

/**
 * @param {object} [deps] 依赖注入（单测用）：storage、transport（真实模式）、demoTransport、demoDelay、isDemo、now、
 *                        random、removeFile、onSettings
 */
function createCloudSync(deps = {}) {
  const storage = deps.storage || sharedStorage;
  const now = deps.now || Date.now;
  const random = deps.random || Math.random;
  const isDemo = deps.isDemo || config.isDemo;
  const removeFile = deps.removeFile || defaultRemoveFile;
  const onSettings = deps.onSettings || defaultOnSettings;
  let wxTransport = deps.transport || null;
  let demoTransport = deps.demoTransport || null;
  let running = null;
  let saveFailed = false;

  const stateKey = () => (isDemo() ? DEMO_STATE_KEY : STATE_KEY);
  const snapOpts = () => ({ includeDemo: isDemo() });

  function transport() {
    if (isDemo()) {
      if (!demoTransport)
        demoTransport = T.createDemoTransport({ storage, now, dayKey: core.dayKey, delay: deps.demoDelay });
      return demoTransport;
    }
    if (!wxTransport) wxTransport = T.createWxTransport();
    return wxTransport;
  }

  const call = (name, data) => transport().call(name, data);

  function emptyState() {
    return {
      v: STATE_V,
      enabled: false,
      everEnabled: false,
      enabledAt: 0,
      deviceId: 'd' + randomId(random, 15),
      cursor: { t: 0, id: '' },
      items: {},
      dirty: {},
      lastSyncAt: 0,
      lastResult: null,
      failures: 0,
      nextRetryAt: 0,
      stopped: '',
      conflicts: [],
      pendingDeletes: 0,
      usageSnap: null,
      pendingReport: null,
      lastUsage: null,
      lastStats: null,
      notice: ''
    };
  }

  /** 读状态（带版本迁移）。读到损坏的数据：原值另存到 cloud:corrupt，从关闭状态重新开始并提示 */
  function load() {
    const raw = storage.get(stateKey(), null);
    if (raw === null || raw === undefined) return emptyState();
    if (!isObj(raw) || raw.v !== STATE_V || !isObj(raw.items) || !isObj(raw.cursor)) {
      storage.set(CORRUPT_KEY, { at: now(), raw });
      return Object.assign(emptyState(), { notice: 'reset' });
    }
    const st = Object.assign(emptyState(), raw);
    if (!isObj(st.dirty)) st.dirty = {};
    if (!Array.isArray(st.conflicts)) st.conflicts = [];
    return st;
  }

  function save(st) {
    const res = storage.set(stateKey(), st);
    saveFailed = !res.ok;
    return res;
  }

  function normalizeError(e) {
    if (e && e.name === 'CloudError') return e;
    return T.cloudError('E_CLOUD_FAILED', true);
  }

  function note(st, kind, data, winner) {
    st.conflicts.unshift({ at: now(), kind, label: core.labelOf(kind, data), winner });
    st.conflicts = st.conflicts.slice(0, MAX_CONFLICTS);
  }

  // ---------- 拉取：写回云端条目 ----------

  function record(st, id, item, localHash) {
    st.items[id] = item.deleted
      ? { h: '', v: item.version, u: item.updatedAt, d: true }
      : { h: localHash, v: item.version, u: item.updatedAt };
    delete st.dirty[id];
  }

  /** 处理一条云端条目；force=true 表示推送时输了冲突，必须采用云端版本 */
  function handleRemote(st, snap, r, summary, force) {
    const id = r.kind + ':' + r.key;
    const prev = st.items[id];
    if (!force && prev && r.version <= (prev.v || 0)) return; // 已经有了（回退窗口或自己推上去的）
    const local = snap.get(id);
    const remoteHash = r.deleted ? '' : core.hashData(r.data);
    if (local && !r.deleted && local.hash === remoteHash) return record(st, id, r, local.hash);
    if (!local && r.deleted) return record(st, id, r, '');
    if (!force && core.isDirty(local, prev)) {
      const localTime = core.changeTime(local, prev, st.dirty[id], now());
      if (!core.remoteWins(r, localTime, st.deviceId)) {
        // 本机较新：保留本机，记下云端版本号，稍后推送时就不会再冲突
        st.items[id] = { h: prev ? prev.h : '', v: r.version, u: prev ? prev.u : 0, d: false };
        summary.conflicts += 1;
        return note(st, r.kind, local ? local.data : r.data, 'local');
      }
      summary.conflicts += 1;
      note(st, r.kind, r.data || (local && local.data), 'remote');
    }
    const res = core.applyRemote(storage, r, { removeFile, onSettings });
    if (!res.ok) {
      summary.skipped += 1;
      if (res.reason === 'full') summary.full += 1;
      return;
    }
    const after = core.snapshotOne(storage, r.kind, r.key, snapOpts());
    if (after) snap.set(id, after);
    else snap.delete(id);
    record(st, id, r, after ? after.hash : remoteHash);
    summary.pulled += 1;
  }

  async function pullAll(st, summary) {
    const snap = core.snapshot(storage, snapOpts()).items;
    let cursor = st.cursor;
    for (let i = 0; i < MAX_PAGES; i++) {
      const data = await call('hub-sync', { action: 'pull', since: cursor, limit: 100 });
      (data.items || []).forEach((r) => handleRemote(st, snap, r, summary, false));
      cursor = data.next || cursor;
      // 每页处理完就记下进度（同样回退 10 秒）：中途失败（断网、突发限制）时下次从这里接着拉
      st.cursor = core.rewind(cursor);
      if (!data.hasMore) break;
    }
  }

  // ---------- 推送 ----------

  async function pushAll(st, summary, confirmDeletes) {
    const snapRes = core.snapshot(storage, snapOpts());
    summary.tooBig = snapRes.tooBig;
    let ops = core.collectChanges(snapRes.items, st.items, st.dirty, now());
    // 记下第一次发现变化的时间；已经恢复原样的条目去掉标记
    const ids = new Set(ops.map((o) => o.id));
    Object.keys(st.dirty).forEach((id) => {
      if (!ids.has(id)) delete st.dirty[id];
    });
    ops.forEach((o) => {
      if (!st.dirty[o.id]) st.dirty[o.id] = now();
    });
    const deletes = ops.filter((o) => o.deleted).length;
    if (deletes >= core.DELETE_CONFIRM && !confirmDeletes) {
      // 大批量删除先暂停，等用户确认（防止误删通过同步扩散到所有设备）
      ops = ops.filter((o) => !o.deleted);
      st.pendingDeletes = deletes;
      summary.deletesHeld = deletes;
    } else st.pendingDeletes = 0;

    for (const batch of core.planBatches(ops)) {
      const data = await call('hub-sync', { action: 'push', device: st.deviceId, items: batch.map(core.toWire) });
      const byKey = new Map(batch.map((o) => [o.kind + ':' + o.key, o]));
      (data.results || []).forEach((res) => {
        const op = byKey.get(res.kind + ':' + res.key);
        if (!op) return;
        if (res.status === 'ok' || res.status === 'conflict-win') {
          st.items[op.id] = op.deleted
            ? { h: '', v: res.version, u: op.updatedAt, d: true }
            : { h: op.hash, v: res.version, u: op.updatedAt };
          delete st.dirty[op.id];
          summary.pushed += 1;
          if (res.status === 'conflict-win') {
            summary.conflicts += 1;
            note(st, op.kind, op.data, 'local');
          }
        } else if (res.status === 'conflict-lose' && res.server) {
          const snap = new Map();
          const local = core.snapshotOne(storage, op.kind, op.key, snapOpts());
          if (local) snap.set(op.id, local);
          note(st, op.kind, res.server.data || op.data, 'remote');
          summary.conflicts += 1;
          handleRemote(st, snap, res.server, summary, true);
        } else summary.retry += 1;
      });
      if (data.storage) st.lastStats = Object.assign({}, st.lastStats, { storage: data.storage, at: now() });
      save(st); // 每批之后落盘，中途失败也不丢已完成的部分
    }
  }

  // ---------- 用量 ----------

  async function reportUsage(st, summary) {
    const local = storage.get('usage', null);
    if (!st.usageSnap) {
      // 第一次：只记基线，不上报开启前的历史用量
      st.usageSnap = core.usageSnapshot(local);
      return;
    }
    if (!st.pendingReport) {
      const rows = core.usageRows(local, st.usageSnap, REPORT_MODELS, IMAGE_MODEL);
      if (!rows.length) return;
      // 先落盘再上报：重试时用同一个 reportId，服务端只记一次
      st.pendingReport = {
        id: st.deviceId + '_' + now().toString(36) + randomId(random, 6),
        day: core.dayKey(now()),
        rows,
        snap: core.usageSnapshot(local)
      };
      save(st);
    }
    const p = st.pendingReport;
    const t = now();
    const day = p.day === core.dayKey(t) || p.day === core.dayKey(t - DAY_MS) ? p.day : undefined;
    try {
      const data = await call('hub-usage', { action: 'report', reportId: p.id, day, rows: p.rows });
      st.usageSnap = p.snap;
      st.pendingReport = null;
      st.lastUsage = Object.assign({}, st.lastUsage, {
        today: data.today,
        over: data.over,
        limits: data.limits,
        at: t
      });
      summary.reported = p.rows.reduce((n, r) => n + r.calls, 0);
      summary.over = Object.keys(data.over || {}).filter((k) => data.over[k]);
    } catch (e) {
      const err = normalizeError(e);
      summary.usageError = err.code;
      // 不能重试的（例如超过当天上报次数、数据不合法）：放弃这一次，避免永远卡住
      if (!err.retryable) {
        st.usageSnap = p.snap;
        st.pendingReport = null;
      }
    }
  }

  // ---------- 同步 ----------

  async function runSync(reason, confirmDeletes) {
    const st = load();
    if (!st.enabled) return { ok: false, code: 'E_DISABLED', skipped: true };
    const t = now();
    if (reason !== 'manual' && (st.stopped || st.nextRetryAt > t))
      return { ok: false, code: 'E_BACKOFF', skipped: true };
    const summary = {
      pulled: 0,
      pushed: 0,
      conflicts: 0,
      skipped: 0,
      full: 0,
      retry: 0,
      deletesHeld: 0,
      tooBig: 0,
      reported: 0,
      over: [],
      usageError: ''
    };
    try {
      await pullAll(st, summary);
      save(st);
      await pushAll(st, summary, confirmDeletes);
      await reportUsage(st, summary);
      st.lastSyncAt = now();
      st.failures = 0;
      st.nextRetryAt = 0;
      st.stopped = '';
      st.lastResult = Object.assign({ ok: true, at: st.lastSyncAt, reason }, summary);
      save(st);
      return Object.assign({ ok: true }, summary);
    } catch (e) {
      const err = normalizeError(e);
      st.failures += 1;
      if (err.code === 'E_DAILY_LIMIT') {
        // 今天的同步次数用完了：明天北京时间 0 点后再自动同步
        const tomorrow = core.dayKey(now() + DAY_MS);
        st.nextRetryAt =
          Date.UTC(+tomorrow.slice(0, 4), +tomorrow.slice(4, 6) - 1, +tomorrow.slice(6, 8)) - 8 * 3600 * 1000;
      } else if (err.retryable) st.nextRetryAt = now() + core.nextDelay(st.failures, random);
      else st.stopped = err.code;
      st.lastResult = Object.assign(
        { ok: false, at: now(), reason, code: err.code, retryable: !!err.retryable },
        summary
      );
      save(st);
      return Object.assign({ ok: false, code: err.code, retryable: !!err.retryable, detail: err.detail }, summary);
    }
  }

  /**
   * 同步一次。同一时间只会有一个同步在跑，重复调用拿到的是同一个 Promise。
   * @param {{reason?: string, confirmDeletes?: boolean}} [opts] reason：manual 手动 / auto 自动 / enable 刚开启
   */
  function sync(opts = {}) {
    if (running) return running;
    running = runSync(opts.reason || 'manual', !!opts.confirmDeletes).finally(() => {
      running = null;
    });
    return running;
  }

  /** 小程序显示 / 隐藏时调用：未开启时只读一次本地状态就返回，不调用云端 */
  function maybeAutoSync(reason) {
    let st;
    try {
      st = load();
    } catch (e) {
      return Promise.resolve({ skipped: true });
    }
    if (!st.enabled || running) return Promise.resolve({ skipped: true });
    const gap = reason === 'app-hide' ? HIDE_GAP_MS : AUTO_GAP_MS;
    const t = now();
    if (t - st.lastSyncAt < gap || st.stopped || st.nextRetryAt > t) return Promise.resolve({ skipped: true });
    return sync({ reason: 'auto' }).catch(() => ({ ok: false }));
  }

  // ---------- 开关与查看 ----------

  /** 开启：只改本地状态；页面随后调用 sync({reason: 'enable'}) 做第一次同步 */
  function enable() {
    const st = load();
    st.enabled = true;
    st.everEnabled = true;
    st.enabledAt = now();
    st.stopped = '';
    st.failures = 0;
    st.nextRetryAt = 0;
    st.notice = '';
    if (!st.usageSnap) st.usageSnap = core.usageSnapshot(storage.get('usage', null));
    return save(st);
  }

  /** 关闭：之后不再自动调用云端；本机与云端的数据都保留 */
  function disable() {
    const st = load();
    st.enabled = false;
    return save(st);
  }

  /** 本机还有多少变化没上传（只在开启时计算；顺便记下发现变化的时间） */
  function pending() {
    const st = load();
    if (!st.enabled) return { count: 0, deletes: 0, kinds: {} };
    const ops = core.collectChanges(core.snapshot(storage, snapOpts()).items, st.items, st.dirty, now());
    const kinds = {};
    let changed = false;
    ops.forEach((o) => {
      kinds[o.kind] = (kinds[o.kind] || 0) + 1;
      if (!st.dirty[o.id]) {
        st.dirty[o.id] = now();
        changed = true;
      }
    });
    if (changed) save(st);
    return { count: ops.length, deletes: ops.filter((o) => o.deleted).length, kinds };
  }

  /** 给页面展示的状态 */
  function view() {
    const st = load();
    const hasCloud =
      isDemo() || (typeof wx !== 'undefined' && !!(wx.cloud && wx.cloud.callFunction)) || !!deps.transport;
    return {
      demo: isDemo(),
      available: hasCloud,
      enabled: st.enabled,
      everEnabled: st.everEnabled,
      lastSyncAt: st.lastSyncAt,
      lastResult: st.lastResult,
      failures: st.failures,
      nextRetryAt: st.nextRetryAt,
      stopped: st.stopped,
      conflicts: st.conflicts.slice(),
      pendingDeletes: st.pendingDeletes,
      lastUsage: st.lastUsage,
      lastStats: st.lastStats,
      pendingReport: !!st.pendingReport,
      notice: st.notice,
      saveFailed,
      running: !!running
    };
  }

  function requireEver(st) {
    if (!st.everEnabled) throw T.cloudError('E_DISABLED');
  }

  /** 我的云端用量（最近 days 天） */
  async function fetchUsage(days = 7) {
    const st = load();
    requireEver(st);
    const data = await call('hub-usage', { action: 'mine', days });
    const next = load();
    next.lastUsage = Object.assign({}, data, { at: now() });
    save(next);
    return data;
  }

  /** 我的云端占用 */
  async function fetchStats() {
    const st = load();
    requireEver(st);
    const data = await call('hub-sync', { action: 'stats' });
    const next = load();
    next.lastStats = Object.assign({}, data, { at: now() });
    save(next);
    return data;
  }

  /** 导出我的全部云端数据（同步条目 + 每日用量），返回可直接保存的 JSON 对象 */
  async function exportAll() {
    requireEver(load());
    const items = [];
    let cursor = null;
    for (let i = 0; i < 100; i++) {
      const d = await call('hub-sync', { action: 'export', cursor });
      items.push(...(d.items || []));
      cursor = d.next;
      if (!d.hasMore) break;
    }
    const usage = [];
    let before;
    for (let i = 0; i < 50; i++) {
      const d = await call('hub-usage', before ? { action: 'export', before } : { action: 'export' });
      usage.push(...(d.days || []));
      before = d.next;
      if (!d.hasMore || !before) break;
    }
    return {
      app: 'cloudbase-miniapp-ai-starter',
      kind: 'cloud-export',
      schema: 1,
      exportedAt: now(),
      demo: isDemo(),
      items,
      usage
    };
  }

  /** 删除我的全部云端数据；成功后关闭同步并清空同步状态（本机数据不动） */
  async function deleteAll() {
    requireEver(load());
    const data = await call('hub-sync', { action: 'deleteAll', confirm: 'DELETE_ALL' });
    const st = load();
    const fresh = Object.assign(emptyState(), { deviceId: st.deviceId, everEnabled: true, notice: 'deleted' });
    save(fresh);
    return data;
  }

  /** 诊断：三个云函数是否部署、身份与来源是否被接受（只调 ping，不读写数据库、不调用 AI） */
  async function ping() {
    const st = load();
    if (!st.enabled) throw T.cloudError('E_DISABLED');
    const rows = [];
    for (const fn of ['hub-sync', 'hub-usage', 'hub-ai']) {
      const started = now();
      try {
        await call(fn, { action: 'ping' });
        rows.push({ fn, ok: true, code: '', ms: now() - started });
      } catch (e) {
        rows.push({ fn, ok: false, code: normalizeError(e).code, ms: now() - started });
      }
    }
    return rows;
  }

  /** 诊断：以用户身份在云端生成一句话（消耗少量 Token） */
  async function testAi(prompt) {
    const st = load();
    if (!st.enabled) throw T.cloudError('E_DISABLED');
    const usable = usableModelIds(now());
    const model = usable.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : usable[0];
    return call('hub-ai', { action: 'text', model, messages: [{ role: 'user', content: prompt }] });
  }

  function clearConflicts() {
    const st = load();
    st.conflicts = [];
    return save(st);
  }

  function clearNotice() {
    const st = load();
    st.notice = '';
    return save(st);
  }

  /** 大批量删除：用户确认同步删除 */
  const confirmDeletes = () => sync({ reason: 'manual', confirmDeletes: true });

  /** 大批量删除：用户选择从云端恢复（忘掉这些条目的同步记录，从头拉一遍，本机缺的会重新下载） */
  function restoreDeletes() {
    const st = load();
    const snap = core.snapshot(storage, snapOpts()).items;
    Object.keys(st.items).forEach((id) => {
      if (!st.items[id].d && !snap.has(id)) delete st.items[id];
    });
    st.cursor = { t: 0, id: '' };
    st.pendingDeletes = 0;
    save(st);
    return sync({ reason: 'manual' });
  }

  /** 演示模式：模拟另一台设备往云端加了一条收藏 */
  function simulateRemote(text) {
    if (!isDemo()) return '';
    return transport().simulateRemoteChange(text);
  }

  return {
    enable,
    disable,
    sync,
    maybeAutoSync,
    pending,
    view,
    fetchUsage,
    fetchStats,
    exportAll,
    deleteAll,
    ping,
    testAi,
    clearConflicts,
    clearNotice,
    confirmDeletes,
    restoreDeletes,
    simulateRemote,
    STATE_KEY,
    DEMO_STATE_KEY
  };
}

const shared = createCloudSync();
module.exports = Object.assign(shared, { createCloudSync, STATE_KEY, DEMO_STATE_KEY, CORRUPT_KEY });
