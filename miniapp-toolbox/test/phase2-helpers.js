// 二期单测公共工具：内存数据库、假调用上下文、可控时钟、假 AI（都不是真实环境）
const { createFakeDb } = require('./phase2-fake-db');

// 测试用的假 OPENID（运行时拼出来，不是真实用户）
const USER_A = 'user' + '_a_' + 'demo0001';
const USER_B = 'user' + '_b_' + 'demo0002';

/** 可控时钟：默认 2026-12-30 10:00（北京时间） */
function clock(start = Date.parse('2026-12-30T10:00:00+08:00')) {
  let t = start;
  const now = () => t;
  now.set = (v) => {
    t = typeof v === 'string' ? Date.parse(v) : v;
  };
  now.add = (ms) => {
    t += ms;
  };
  return now;
}

/** 模拟 getWXContext 的返回值 */
function wxContext(openid, source = 'wx_client', extra = {}) {
  return Object.assign({ OPENID: openid, APPID: 'touristappid', SOURCE: source, ENV: 'test-env' }, extra);
}

/** 静默日志（记录下来供断言用） */
function logSink() {
  const lines = [];
  return { lines, log: (s) => lines.push(s) };
}

/**
 * 用内存数据库创建某个云函数的处理函数。
 * @param {Function} createHandler 云函数逻辑模块导出的 createHandler
 * @param {object} [extra] 额外依赖（createUserAI、openapi、env…）
 */
function server(createHandler, extra = {}) {
  const fake = extra.fake || createFakeDb();
  const now = extra.now || clock();
  const sink = logSink();
  const handler = createHandler(
    Object.assign({ db: fake.db, now, logSink: sink, env: {} }, extra, { fake: undefined })
  );
  const call = (openid, event, source, ctxExtra) =>
    handler(event, { getWXContext: () => wxContext(openid, source, ctxExtra), context: { requestId: 'req-test' } });
  return { fake, now, handler, call, logs: sink.lines };
}

/**
 * 假 AI：记录每次创建实例时传入的 user（证明是以用户身份调用），可设定返回或报错。
 */
function fakeAi() {
  const calls = { instances: [], text: [], image: [] };
  const behavior = { text: null, image: null, delay: 0 };
  const createUserAI = (event, context, timeout) => {
    const inst = { event, context, timeout };
    calls.instances.push(inst);
    return {
      createModel(group) {
        return {
          async generateText(input, opts) {
            calls.text.push({ group, input, opts, inst });
            if (behavior.delay) await new Promise((r) => setTimeout(r, behavior.delay));
            if (typeof behavior.text === 'function') return behavior.text(input);
            return { text: '示例回复：张三的周报已整理。', usage: { prompt_tokens: 20, completion_tokens: 12 } };
          }
        };
      },
      createImageModel(provider) {
        return {
          async generateImage(input) {
            calls.image.push({ provider, input, inst });
            if (typeof behavior.image === 'function') return behavior.image(input);
            return {
              choices: [{ delta: { image: { url: 'https://img.example.com/a.png', width: 1024, height: 1024 } } }]
            };
          }
        };
      }
    };
  };
  return { calls, behavior, createUserAI };
}

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/**
 * 一个「云端」：同一个内存数据库上的三个真实云函数处理逻辑。transportFor(openid) 得到某个用户的调用通道，
 * 小程序端的 cloud-sync 通过它调用（数据经过 JSON 序列化，模拟 callFunction）。
 */
function cloudEnv(opts = {}) {
  const fake = createFakeDb();
  const now = opts.now || clock();
  const ai = fakeAi();
  const env = Object.assign({ HUB_LIMIT_BURST_PER_MINUTE: '600', HUB_LIMIT_AI_BURST_PER_MINUTE: '600' }, opts.env);
  const quiet = { log() {} };
  const handlers = {
    'hub-sync': require('../cloudfunctions/hub-sync/sync').createHandler({ db: fake.db, now, env, logSink: quiet }),
    'hub-usage': require('../cloudfunctions/hub-usage/usage').createHandler({ db: fake.db, now, env, logSink: quiet }),
    'hub-ai': require('../cloudfunctions/hub-ai/ai').createHandler({
      db: fake.db,
      now,
      env,
      logSink: quiet,
      createUserAI: ai.createUserAI
    })
  };
  const { cloudError } = require('../services/cloud-transport');
  function transportFor(openid) {
    const calls = [];
    const faults = [];
    return {
      kind: 'local',
      calls,
      /** 注入一次故障：mode=before 请求没到云端；mode=after 云端已处理但响应丢了 */
      fault(error, mode = 'before', match) {
        faults.push({ error, mode, match });
      },
      async call(name, data) {
        calls.push({ name, action: data && data.action });
        const idx = faults.findIndex((f) => !f.match || f.match(name, data));
        const f = idx >= 0 ? faults.splice(idx, 1)[0] : null;
        if (f && f.mode === 'before') throw f.error;
        const ctx = { getWXContext: () => wxContext(openid), context: { requestId: 'req' } };
        const res = await handlers[name](clone(data), ctx);
        if (f && f.mode === 'after') throw f.error;
        if (res.ok) return clone(res.data);
        throw cloudError(res.code, res.retryable, res.detail);
      }
    };
  }
  return { fake, now, ai, handlers, transportFor };
}

module.exports = { USER_A, USER_B, clock, wxContext, logSink, server, fakeAi, createFakeDb, cloudEnv, clone };
