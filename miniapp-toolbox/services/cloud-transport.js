// 云同步的调用通道（二期，可选功能）：
//   createWxTransport   真实模式：wx.cloud.callFunction 调用本环境的云函数（只有这一处发请求）
//   createDemoTransport 演示模式：在本机模拟一个「云端」，接口和返回格式与云函数一致，不发任何网络请求
// 两者都返回 { call(name, data) }，成功时返回云函数响应里的 data，失败时抛出带 code 的 CloudError。

/** @returns {Error & {code: string, retryable: boolean, detail?: object}} */
function cloudError(code, retryable = false, detail) {
  const e = new Error(code);
  e.name = 'CloudError';
  e.code = code;
  e.retryable = !!retryable;
  if (detail) e.detail = detail;
  return e;
}

/** 云函数的统一响应 {ok, data} / {ok:false, code, retryable, detail} */
function fromResult(r) {
  if (r && r.ok === true) return r.data;
  if (r && r.ok === false && typeof r.code === 'string') throw cloudError(r.code, r.retryable, r.detail);
  throw cloudError('E_BAD_RESPONSE', true);
}

/** wx.cloud.callFunction 的 fail 回调 → 错误码 */
function fromFail(err) {
  const msg = String((err && (err.errMsg || err.message)) || '');
  const code = err && err.errCode;
  if (
    code === -501000 ||
    /FunctionName|function.{0,20}not.{0,10}(found|exist)|FUNCTION_NOT_FOUND|ResourceNotFound/i.test(msg)
  )
    return cloudError('E_NOT_DEPLOYED', false);
  if (/time.?out/i.test(msg)) return cloudError('E_TIMEOUT', true);
  if (/cloud\.init|not init|env.{0,20}(invalid|not found|not exist)/i.test(msg))
    return cloudError('E_CLOUD_INIT', false);
  if (/request:fail|network|offline|ERR_/i.test(msg)) return cloudError('E_NETWORK', true);
  return cloudError('E_CLOUD_FAILED', true);
}

function withTimeout(promise, ms, later, cancel) {
  return new Promise((resolve, reject) => {
    const timer = later(() => reject(cloudError('E_TIMEOUT', true)), ms);
    promise.then(
      (v) => {
        cancel(timer);
        resolve(v);
      },
      (e) => {
        cancel(timer);
        reject(e);
      }
    );
  });
}

// 小程序端等待云函数返回的时间：比各云函数的执行超时略长
const TIMEOUTS = { 'hub-sync': 20000, 'hub-usage': 10000, 'hub-ai': 75000, 'hub-ai:image': 165000 };

/**
 * 真实模式。
 * @param {{getWx?: Function, setTimeout?: Function, clearTimeout?: Function}} [deps]
 */
function createWxTransport(deps = {}) {
  const getWx = deps.getWx || (() => (typeof wx !== 'undefined' ? wx : null));
  const later = deps.setTimeout || ((fn, ms) => setTimeout(fn, ms));
  const cancel = deps.clearTimeout || ((t) => clearTimeout(t));
  async function call(name, data) {
    const w = getWx();
    if (!w || !w.cloud || typeof w.cloud.callFunction !== 'function') throw cloudError('E_CLOUD_UNAVAILABLE');
    const ms =
      (name === 'hub-ai' && data && data.action === 'image' ? TIMEOUTS['hub-ai:image'] : TIMEOUTS[name]) || 20000;
    const res = await withTimeout(
      new Promise((resolve, reject) => {
        w.cloud.callFunction({ name, data, success: resolve, fail: (e) => reject(fromFail(e)) });
      }),
      ms,
      later,
      cancel
    );
    return fromResult(res && res.result);
  }
  return { kind: 'wx', call };
}

// ---------------------------------------------------------------------------
// 演示模式：本机模拟云端。数据存在本机 storage 的 cloudDemo 键里，写不下时只留在内存。
// 规则是云函数的简化版（版本号、最后写入者胜、墓碑、分页、每日用量），足够展示界面效果。

const DEMO_KEY = 'cloudDemo';
const DEMO_DEVICE = 'demo-phone';

function createDemoTransport(deps) {
  const storage = deps.storage;
  const now = deps.now || Date.now;
  const later = deps.setTimeout || ((fn, ms) => setTimeout(fn, ms));
  const delay = deps.delay === undefined ? 350 : deps.delay;
  const dayKey = deps.dayKey;
  let mem = null;

  const empty = () => ({ v: 1, items: {}, usage: {}, seeded: false });
  function db() {
    if (!mem) {
      const raw = storage.get(DEMO_KEY, null);
      mem = raw && raw.v === 1 && raw.items ? raw : empty();
    }
    return mem;
  }
  const save = () => storage.set(DEMO_KEY, mem); // 写不下也不影响演示（内存里还有）
  const wait = () => (delay ? new Promise((r) => later(r, delay)) : Promise.resolve());
  const list = () =>
    Object.keys(db().items)
      .map((id) => db().items[id])
      .sort((a, b) => a.serverAt - b.serverAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const after = (c) => (x) => !c || x.serverAt > c.t || (x.serverAt === c.t && x.id > (c.id || ''));
  const out = (x) => ({
    kind: x.kind,
    key: x.key,
    version: x.version,
    updatedAt: x.updatedAt,
    serverAt: x.serverAt,
    deleted: x.deleted,
    device: x.device,
    data: x.deleted ? null : JSON.parse(JSON.stringify(x.data))
  });
  function page(rows, c) {
    const items = rows.slice(0, 100);
    const last = items[items.length - 1];
    return {
      items: items.map(out),
      next: last ? { t: last.serverAt, id: last.id } : c || { t: 0, id: '' },
      hasMore: rows.length > 100
    };
  }
  // 演示用的「最近 7 天用量」示例数字（明确标记为示例）
  function seedUsage() {
    const d = db();
    if (d.seeded) return;
    d.seeded = true;
    const base = now();
    [6, 5, 4, 3, 2, 1].forEach((i, n) => {
      d.usage[dayKey(base - i * 86400000)] = {
        calls: 3 + ((n * 5) % 7),
        tokens: 1800 + n * 650,
        images: n % 3,
        textCalls: 0,
        imageCalls: 0
      };
    });
  }
  function usageView() {
    seedUsage();
    const today = dayKey(now());
    const u = db().usage;
    const day = (k) => {
      const x = u[k] || { calls: 0, tokens: 0, images: 0, textCalls: 0, imageCalls: 0 };
      return {
        day: k,
        client: {
          calls: x.calls,
          tokens: x.tokens,
          images: x.images,
          promptTokens: 0,
          completionTokens: 0,
          estimatedCalls: 0
        },
        server: { textCalls: x.textCalls || 0, imageCalls: x.imageCalls || 0, tokens: 0 },
        models: [],
        sync: { calls: 0, writes: 0, bytes: 0 }
      };
    };
    const days = Object.keys(u).sort().reverse().slice(0, 7).map(day);
    const todayRow = day(today);
    const limits = DEMO_LIMITS;
    return {
      days,
      today: todayRow,
      limits,
      over: {
        clientCalls: todayRow.client.calls >= limits.clientCalls,
        clientTokens: todayRow.client.tokens >= limits.clientTokens,
        clientImages: todayRow.client.images >= limits.clientImages,
        aiText: false,
        aiImage: false,
        aiTokens: false
      },
      demo: true
    };
  }

  const sync = {
    ping: () => ({ fn: 'hub-sync', serverTime: now(), limits: DEMO_LIMITS, demo: true }),
    pull: (d) => page(list().filter(after(d.since)), d.since),
    export: (d) =>
      page(
        list()
          .filter((x) => !x.deleted)
          .filter(after(d.cursor)),
        d.cursor
      ),
    push(d) {
      const t = now();
      const results = (d.items || []).map((it) => {
        const id = it.kind + ':' + it.key;
        const cur = db().items[id];
        const body = it.deleted ? '' : JSON.stringify(it.data);
        const same = cur && (cur.deleted ? '' : JSON.stringify(cur.data)) === body && cur.deleted === !!it.deleted;
        if (same) return { kind: it.kind, key: it.key, status: 'ok', version: cur.version, serverAt: cur.serverAt };
        let status = 'ok';
        if (cur && it.baseVersion !== cur.version) {
          const wins =
            it.updatedAt > cur.updatedAt || (it.updatedAt === cur.updatedAt && String(d.device) > cur.device);
          if (!wins)
            return {
              kind: it.kind,
              key: it.key,
              status: 'conflict-lose',
              version: cur.version,
              serverAt: cur.serverAt,
              server: out(cur)
            };
          status = 'conflict-win';
        }
        const version = cur ? cur.version + 1 : 1;
        db().items[id] = {
          id,
          kind: it.kind,
          key: it.key,
          version,
          updatedAt: it.updatedAt,
          serverAt: t,
          deleted: !!it.deleted,
          device: String(d.device || ''),
          data: it.deleted ? null : JSON.parse(body)
        };
        return { kind: it.kind, key: it.key, status, version, serverAt: t };
      });
      save();
      return { results, serverTime: t, storage: sync.stats() };
    },
    stats() {
      const rows = list();
      const live = rows.filter((x) => !x.deleted);
      const kinds = {};
      live.forEach((x) => {
        kinds[x.kind] = (kinds[x.kind] || 0) + 1;
      });
      const bytes = rows.reduce((s, x) => s + (x.deleted ? 0 : JSON.stringify(x.data).length), 0);
      return {
        items: rows.length,
        live: live.length,
        bytes,
        kinds,
        limits: DEMO_LIMITS,
        maxBytes: DEMO_LIMITS.userBytes,
        demo: true
      };
    },
    deleteAll(d) {
      if (d.confirm !== 'DELETE_ALL') throw cloudError('E_CONFIRM_REQUIRED');
      const n = Object.keys(db().items).length;
      const u = Object.keys(db().usage).length;
      mem = empty();
      mem.seeded = true;
      save();
      return { removed: { hub_items: n, hub_usage: u, hub_meta: n ? 1 : 0 }, demo: true };
    }
  };

  const usage = {
    ping: () => ({ fn: 'hub-usage', serverTime: now(), demo: true }),
    report(d) {
      seedUsage();
      const k = dayKey(now());
      const x = db().usage[k] || (db().usage[k] = { calls: 0, tokens: 0, images: 0, textCalls: 0, imageCalls: 0 });
      (d.rows || []).forEach((r) => {
        x.calls += r.calls || 0;
        x.tokens += (r.promptTokens || 0) + (r.completionTokens || 0);
        x.images += r.images || 0;
      });
      save();
      return Object.assign({ duplicate: false }, usageView());
    },
    mine: () => usageView(),
    export: () => ({ days: usageView().days, next: '', hasMore: false, demo: true })
  };

  const ai = {
    ping: () => ({ fn: 'hub-ai', serverTime: now(), models: [], demo: true }),
    text: () => ({
      text: '',
      model: 'demo',
      usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, estimated: true },
      demo: true
    }),
    image: () => ({ url: '/assets/demo/demo-1.png', width: 1024, height: 1024, demo: true })
  };

  const handlers = { 'hub-sync': sync, 'hub-usage': usage, 'hub-ai': ai };

  async function call(name, data) {
    await wait();
    const group = handlers[name];
    const fn = group && data && Object.prototype.hasOwnProperty.call(group, data.action) ? group[data.action] : null;
    if (!fn) throw cloudError('E_BAD_ACTION');
    return JSON.parse(JSON.stringify(fn(data || {})));
  }

  /** 演示：模拟另一台设备在云端新增了一条收藏，下次同步时会拉到本机 */
  function simulateRemoteChange({ title, content }) {
    const t = now();
    const key = 'f_demo_' + t.toString(36);
    db().items['fav:' + key] = {
      id: 'fav:' + key,
      kind: 'fav',
      key,
      version: 1,
      updatedAt: t,
      serverAt: t,
      deleted: false,
      device: DEMO_DEVICE,
      data: { id: key, type: 'prompt', title, content, ts: t }
    };
    save();
    return key;
  }

  function reset() {
    mem = empty();
    storage.remove(DEMO_KEY);
  }

  return { kind: 'demo', call, simulateRemoteChange, reset };
}

// 演示模式展示用的上限（与云函数默认值一致）
const DEMO_LIMITS = {
  syncCalls: 200,
  syncWrites: 1500,
  syncBytes: 8 * 1024 * 1024,
  userBytes: 10 * 1024 * 1024,
  userItems: 2000,
  aiText: 50,
  aiImage: 10,
  aiTokens: 300000,
  clientCalls: 300,
  clientTokens: 1000000,
  clientImages: 30
};

module.exports = {
  cloudError,
  fromResult,
  fromFail,
  createWxTransport,
  createDemoTransport,
  DEMO_KEY,
  DEMO_LIMITS,
  TIMEOUTS
};
