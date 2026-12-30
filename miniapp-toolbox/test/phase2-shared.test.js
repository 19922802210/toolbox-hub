// 二期共享模块与工程约束：共享代码复制品一致、模型白名单与小程序端一致、入口懒加载与用户身份实例、
// config.json 不配置 HTTP 触发、依赖版本、安全规则、源码里没有密钥。Node 里的静态 / 模拟验证。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FN_ROOT = path.join(ROOT, 'cloudfunctions');
const FUNCTIONS = ['hub-sync', 'hub-usage', 'hub-ai'];
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(read(p));

test('共享模块：各云函数 shared/ 与 scripts/cloud-shared/ 一致（改动请运行 node scripts/sync-cloud-shared.js）', () => {
  const { check, pairs } = require('../scripts/sync-cloud-shared');
  assert.deepStrictEqual(check(), []);
  assert.ok(pairs().length >= 27);
});

test('模型白名单：云函数副本与小程序端 config/models.js 的数据逐项一致', () => {
  const client = require('../config/models');
  const server = require('../cloudfunctions/hub-ai/shared/models');
  const pick = (m) => ({
    id: m.id,
    default: !!m.default,
    quotaFrom: m.quotaFrom || '',
    quotaUntil: m.quotaUntil || '',
    retireAt: m.retireAt || '',
    replacement: m.replacement || ''
  });
  assert.deepStrictEqual(server.TEXT_MODELS.map(pick), client.MODELS.map(pick));
  assert.strictEqual(server.DEFAULT_MODEL, client.DEFAULT_MODEL);
  assert.strictEqual(server.PHASE3_START, client.PHASE3_START);
  // 生图模型与尺寸
  const core = require('../services/ai-core');
  const { SIZES } = require('../config/image-options');
  assert.deepStrictEqual(
    server.IMAGE_MODELS.map((m) => m.id),
    [core.IMAGE_MODEL]
  );
  assert.deepStrictEqual(
    server.IMAGE_SIZES,
    SIZES.map((s) => s.size)
  );
  // hub-usage 与 hub-ai 的副本相同
  assert.strictEqual(read('cloudfunctions/hub-usage/shared/models.js'), read('cloudfunctions/hub-ai/shared/models.js'));
});

test('模型日期判断：多个时间点上「能否调用」与「替代模型」两边结论相同', () => {
  const client = require('../config/models');
  const server = require('../cloudfunctions/hub-ai/shared/models');
  const moments = [
    '2026-07-01T00:00:00+08:00',
    '2026-12-02T12:00:00+08:00',
    '2026-12-30T10:00:00+08:00',
    '2026-12-31T23:59:59+08:00',
    '2027-01-01T00:00:00+08:00',
    '2027-01-21T23:59:59+08:00',
    '2027-01-22T00:00:00+08:00',
    '2027-03-01T00:00:00+08:00',
    '2027-06-30T23:59:59+08:00'
  ].map(Date.parse);
  const ids = client.MODELS.map((m) => m.id).concat(['unknown-model']);
  for (const t of moments) {
    for (const id of ids) {
      assert.strictEqual(server.isUsable(id, t), client.isUsable(id, t), `${id} @ ${new Date(t).toISOString()}`);
      // 小程序端把「30 天内到期」单独标成 soon（仍可调用），服务端不需要这个提示，按 ok 比较
      const c = client.resolveModel(id, t);
      assert.deepStrictEqual(
        server.resolveModel(id, t),
        Object.assign({}, c, { reason: c.reason === 'soon' ? 'ok' : c.reason }),
        `${id} @ ${t}`
      );
    }
    assert.deepStrictEqual(server.usableModelIds(t), client.usableModelIds(t));
  }
  // 模型键：点号换下划线后不撞车
  const keys = server.knownModelIds().map(server.modelKey);
  assert.strictEqual(new Set(keys).size, keys.length);
  assert.ok(keys.every((k) => /^[A-Za-z0-9_-]+$/.test(k)));
});

test('输入长度保护：云函数与小程序端的上限和估算规则一致', () => {
  const tokens = require('../cloudfunctions/hub-ai/shared/tokens');
  const core = require('../services/ai-core');
  const { estimateTokensSafe } = require('../utils/token');
  assert.strictEqual(tokens.INPUT_TOKEN_LIMIT, core.INPUT_TOKEN_LIMIT);
  ['', '你好', 'hello world', '混合 mixed テキスト 123', '😀 ไทย Привет 𠀀', [{ type: 'text', text: 'ab' }]].forEach(
    (s) => assert.strictEqual(tokens.estimateTokensSafe(s), estimateTokensSafe(s), JSON.stringify(s))
  );
});

test('上限配置：环境变量只能在允许范围内覆盖；来源只能收窄，不能放开 wx_http', () => {
  const { readLimits, DEFAULTS, envName } = require('../scripts/cloud-shared/limits');
  assert.strictEqual(envName('aiText'), 'HUB_LIMIT_AI_TEXT');
  assert.strictEqual(envName('syncBytes'), 'HUB_LIMIT_SYNC_BYTES');
  const l = readLimits({ HUB_LIMIT_AI_TEXT: '30', HUB_LIMIT_SYNC_CALLS: '-1', HUB_LIMIT_AI_IMAGE: 'abc' });
  assert.strictEqual(l.aiText, 30);
  assert.strictEqual(l.syncCalls, DEFAULTS.syncCalls);
  assert.strictEqual(l.aiImage, DEFAULTS.aiImage);
  assert.deepStrictEqual(readLimits({ HUB_ALLOWED_SOURCES: 'wx_client' }).allowedSources, ['wx_client']);
  assert.deepStrictEqual(readLimits({ HUB_ALLOWED_SOURCES: 'wx_http,wx_trigger' }).allowedSources, [
    'wx_client',
    'wx_devtools',
    'wx_localdebug'
  ]);
});

test('身份解析：只用 getWXContext；OPENID 格式、来源、跨账号逐项检查', () => {
  const { resolveCaller } = require('../scripts/cloud-shared/caller');
  const okCaller = resolveCaller({ OPENID: 'user_x_000001', SOURCE: 'wx_client' });
  assert.strictEqual(okCaller.openid, 'user_x_000001');
  assert.match(okCaller.userKey, /^[0-9a-f]{32}$/);
  assert.strictEqual(okCaller.logKey.length, 8);
  const code = (ctx) => {
    try {
      resolveCaller(ctx);
      return 'OK';
    } catch (e) {
      return e.code;
    }
  };
  assert.strictEqual(code({ OPENID: 'a b', SOURCE: 'wx_client' }), 'E_NO_USER');
  assert.strictEqual(code({ OPENID: 'x'.repeat(65), SOURCE: 'wx_client' }), 'E_NO_USER');
  assert.strictEqual(code({ OPENID: 123456789, SOURCE: 'wx_client' }), 'E_NO_USER');
  assert.strictEqual(code({ OPENID: 'user_x_000001', SOURCE: 'wx_crawler' }), 'E_SOURCE_DENIED');
  assert.strictEqual(code({ OPENID: 'user_x_000001', SOURCE: 'wx_client', FROM_OPENID: 'o' }), 'E_CROSS_ACCOUNT');
  assert.strictEqual(code(null), 'E_SOURCE_DENIED');
});

test('错误响应：只含错误码、固定短语与白名单里的细节，未知异常不外传原文', () => {
  const { toResponse, fail, cleanDetail, CODES } = require('../scripts/cloud-shared/errors');
  const r = toResponse(new Error('db password wrong at 10.0.0.8'));
  assert.deepStrictEqual(r, { ok: false, code: 'E_INTERNAL', message: 'internal error', retryable: true });
  const d = toResponse(fail('E_INVALID', { field: 'items', content: '用户内容', reason: 'x'.repeat(80) }));
  assert.deepStrictEqual(d.detail, { field: 'items' });
  assert.strictEqual(cleanDetail({ max: 3, suggest: 'hy4' }).max, 3);
  assert.strictEqual(fail('E_NOT_A_CODE').code, 'E_INTERNAL');
  Object.keys(CODES).forEach((c) => assert.match(CODES[c].message, /^[a-z -]+$/, c));
});

test('北京时间切日与日期加减', () => {
  const { dayKey, addDays, dayStart } = require('../scripts/cloud-shared/day');
  assert.strictEqual(dayKey(Date.parse('2026-12-31T15:59:59Z')), '20261231');
  assert.strictEqual(dayKey(Date.parse('2026-12-31T16:00:00Z')), '20270101');
  assert.strictEqual(addDays('20270101', -1), '20261231');
  assert.strictEqual(addDays('20261231', 1), '20270101');
  assert.strictEqual(dayStart('20270101'), Date.parse('2027-01-01T00:00:00+08:00'));
  assert.ok(Number.isNaN(dayStart('2027-01-01')));
});

test('突发限制与并发计数', () => {
  const { createBurstLimiter, createConcurrency } = require('../scripts/cloud-shared/burst');
  let t = 0;
  const b = createBurstLimiter({ perMinute: 2, now: () => t });
  assert.deepStrictEqual([b.hit('a'), b.hit('a'), b.hit('a'), b.hit('b')], [true, true, false, true]);
  t = 60001;
  assert.strictEqual(b.hit('a'), true);
  const c = createConcurrency(1);
  assert.strictEqual(c.enter('u'), true);
  assert.strictEqual(c.enter('u'), false);
  c.leave('u');
  assert.strictEqual(c.count('u'), 0);
});

// 假的 wx-server-sdk：记录 createNewInstance 的参数；管理员身份的 ai() 一旦被调用就报错
function fakeSdk(db, wxctx) {
  const calls = { init: [], instances: [] };
  const sdk = {
    DYNAMIC_CURRENT_ENV: Symbol('DYNAMIC_CURRENT_ENV'),
    init: (cfg) => calls.init.push(cfg),
    database: () => db,
    getWXContext: () => wxctx,
    openapi: {},
    ai() {
      throw new Error('不允许用管理员身份调用 AI');
    },
    createNewInstance(cfg) {
      calls.instances.push(cfg);
      return {
        ai: () => ({
          createModel: () => ({
            generateText: async () => ({ text: '好的', usage: { prompt_tokens: 1, completion_tokens: 1 } })
          }),
          createImageModel: () => ({
            generateImage: async () => ({ data: [{ url: 'https://img.example.com/c.png' }] })
          })
        })
      };
    }
  };
  return { sdk, calls };
}

test('入口：require 时不加载 wx-server-sdk（懒加载）；main 用注入的 SDK 取身份与数据库', async () => {
  const { createFakeDb, wxContext, USER_A } = require('./phase2-helpers');
  for (const fn of FUNCTIONS) {
    const mod = require(`../cloudfunctions/${fn}/index.js`);
    assert.strictEqual(typeof mod.main, 'function', fn);
    const fake = createFakeDb();
    const { sdk } = fakeSdk(fake.db, wxContext(USER_A));
    let loads = 0;
    const main = mod.createMain(() => {
      loads += 1;
      return sdk;
    });
    const res = await main({ action: 'ping' }, {});
    assert.strictEqual(res.ok, true, fn + JSON.stringify(res));
    await main({ action: 'ping' }, {});
    assert.strictEqual(loads, 1, fn + ' 只初始化一次');
  }
  // 测试环境里没有安装 wx-server-sdk：真正的 main 被调用时才会去 require
  assert.throws(() => require.resolve('wx-server-sdk'));
});

test('hub-ai 入口：以 createNewInstance({ env: DYNAMIC_CURRENT_ENV, user: { event, context } }) 调用 AI，不用管理员实例', async () => {
  const { createFakeDb, wxContext, USER_A } = require('./phase2-helpers');
  const fake = createFakeDb();
  const { sdk, calls } = fakeSdk(fake.db, wxContext(USER_A));
  const main = require('../cloudfunctions/hub-ai/index.js').createMain(() => sdk);
  const event = { action: 'text', model: 'hy4', messages: [{ role: 'user', content: '你好' }] };
  const context = { requestId: 'r1' };
  const res = await main(event, context);
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  assert.strictEqual(calls.instances.length, 1);
  const cfg = calls.instances[0];
  assert.strictEqual(cfg.env, sdk.DYNAMIC_CURRENT_ENV);
  assert.strictEqual(cfg.user.event, event);
  assert.strictEqual(cfg.user.context, context);
  assert.strictEqual(cfg.timeout, 60000);
  const img = await main({ action: 'image', prompt: '猫' }, context);
  assert.strictEqual(img.ok, true, JSON.stringify(img));
  assert.strictEqual(calls.instances[1].timeout, 150000);
  // 源码（去掉注释后）里不出现管理员身份的 cloud.ai()
  const code = (p) => read(p).replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(code('cloudfunctions/hub-ai/index.js'), /cloud\.ai\(/);
  assert.doesNotMatch(code('cloudfunctions/hub-ai/ai.js'), /cloud\.ai\(|\bsdk\.ai\(/);
});

test('config.json：不配置任何触发器（没有 HTTP 触发），超时与内存在官方范围内，默认不申请开放接口权限', () => {
  const expected = { 'hub-sync': [10, 256], 'hub-usage': [5, 128], 'hub-ai': [160, 128] };
  for (const fn of FUNCTIONS) {
    const cfg = json(`cloudfunctions/${fn}/config.json`);
    assert.deepStrictEqual(cfg.triggers, [], fn);
    assert.deepStrictEqual(cfg.permissions, { openapi: [] }, fn);
    assert.deepStrictEqual([cfg.timeout, cfg.memorySize], expected[fn], fn);
    assert.ok(cfg.timeout >= 1 && cfg.timeout <= 900, fn);
    assert.ok(cfg.memorySize >= 64 && cfg.memorySize <= 3072, fn);
    assert.doesNotMatch(JSON.stringify(cfg), /http/i, fn);
  }
});

test('package.json：私有、MIT、wx-server-sdk ^4.0.3；hub-ai 显式声明 @cloudbase/ai ^2.32.0；没有安装脚本', () => {
  for (const fn of FUNCTIONS) {
    const pkg = json(`cloudfunctions/${fn}/package.json`);
    assert.strictEqual(pkg.name, fn);
    assert.strictEqual(pkg.private, true);
    assert.strictEqual(pkg.license, 'MIT');
    assert.strictEqual(pkg.main, 'index.js');
    assert.strictEqual(pkg.dependencies['wx-server-sdk'], '^4.0.3');
    assert.strictEqual(pkg.scripts, undefined, fn + ' 不需要 scripts');
    const extra = Object.keys(pkg.dependencies).filter((d) => d !== 'wx-server-sdk');
    assert.deepStrictEqual(extra, fn === 'hub-ai' ? ['@cloudbase/ai'] : [], fn);
  }
  assert.strictEqual(json('cloudfunctions/hub-ai/package.json').dependencies['@cloudbase/ai'], '^2.32.0');
});

test('数据库安全规则：三个集合都禁止客户端直接读写', () => {
  for (const c of ['hub_items', 'hub_usage', 'hub_meta'])
    assert.deepStrictEqual(json(`cloudfunctions/database-rules/${c}.json`), { read: false, write: false }, c);
  assert.match(read('cloudfunctions/database-rules/README.md'), /不是云函数/);
});

test('云函数源码：只用 DYNAMIC_CURRENT_ENV，不出现环境 ID、密钥参数或 HTTP 服务代码', () => {
  const files = [];
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).forEach((d) => {
      const full = path.join(dir, d.name);
      if (d.isDirectory()) walk(full);
      else if (d.name.endsWith('.js')) files.push(full);
    });
  walk(FN_ROOT);
  assert.ok(files.length >= 30);
  // 关键词运行时拼接，避免本测试文件自己被扫描规则命中
  const banned = [
    ['sec', 'retId'],
    ['sec', 'retKey'],
    ['api', 'Key'],
    ['env', 'Id\\s*:'],
    ['createServer'],
    ['statusCode\\s*:\\s*200']
  ].map((p) => new RegExp(p.join('')));
  files.forEach((f) => {
    const text = fs.readFileSync(f, 'utf8');
    banned.forEach((re) => assert.doesNotMatch(text, re, path.relative(ROOT, f) + ' ' + re));
  });
  FUNCTIONS.forEach((fn) => assert.match(read(`cloudfunctions/${fn}/index.js`), /DYNAMIC_CURRENT_ENV/));
});
