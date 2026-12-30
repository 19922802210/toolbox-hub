// 二期 hub-ai 云函数逻辑：以用户身份调用（实例带 user: {event, context}）、模型白名单与日期、每日上限与退还、
// 错误码映射、输入长度、可选内容安全、并发。用假 AI 与内存数据库模拟，不是真实云环境，没有真的调用模型。
const test = require('node:test');
const assert = require('node:assert');
const { createHandler, mapAiError, extractImage } = require('../cloudfunctions/hub-ai/ai');
const { USER_A, USER_B, server, fakeAi, wxContext } = require('./phase2-helpers');

// 单测里调用很密集，默认把「每分钟突发上限」放宽；突发限制本身有单独的用例
function make(opts = {}) {
  const ai = fakeAi();
  const env = Object.assign({ HUB_LIMIT_AI_BURST_PER_MINUTE: '120' }, opts.env);
  const s = server(createHandler, Object.assign({ createUserAI: ai.createUserAI }, opts, { env }));
  return Object.assign(s, { ai });
}
const ask = (text, extra = {}) =>
  Object.assign({ action: 'text', model: 'hy4-flash', messages: [{ role: 'user', content: text }] }, extra);

async function okData(p) {
  const res = await p;
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  return res.data;
}
async function failCode(p, code) {
  const res = await p;
  assert.strictEqual(res.ok, false, JSON.stringify(res));
  assert.strictEqual(res.code, code, JSON.stringify(res));
  return res;
}

test('生文：用带 user 的实例调用，event / context 原样传入；返回整段文本与官方 usage；记入当天用量', async () => {
  const s = make();
  const event = ask('帮张三写周报');
  const context = { requestId: 'req-1' };
  const res = await s.handler(event, { getWXContext: () => wxContext(USER_A), context });
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  assert.match(res.data.text, /周报/);
  assert.deepStrictEqual(res.data.usage, { promptTokens: 20, completionTokens: 12, totalTokens: 32, estimated: false });
  assert.strictEqual(s.ai.calls.instances.length, 1);
  assert.strictEqual(s.ai.calls.instances[0].event, event, '传给 createNewInstance 的是原始 event');
  assert.strictEqual(s.ai.calls.instances[0].context, context, '传给 createNewInstance 的是原始 context');
  assert.strictEqual(s.ai.calls.text[0].group, 'cloudbase');
  assert.strictEqual(s.ai.calls.text[0].input.model, 'hy4-flash');
  assert.strictEqual(s.ai.calls.text[0].inst, s.ai.calls.instances[0], '用的就是这个用户身份实例');
  const doc = s.fake.dump('hub_usage')[0];
  assert.strictEqual(doc._openid, USER_A);
  assert.strictEqual(doc.server.textCalls, 1);
  assert.strictEqual(doc.server.tokens, 32);
  assert.deepStrictEqual(doc.models['hy4-flash'], { calls: 1, tokens: 32 });
});

test('每次调用都新建用户身份实例，不复用上一个用户的实例', async () => {
  const s = make();
  await okData(s.call(USER_A, ask('一')));
  await okData(s.call(USER_B, ask('二')));
  assert.strictEqual(s.ai.calls.instances.length, 2);
  assert.notStrictEqual(s.ai.calls.instances[0], s.ai.calls.instances[1]);
});

test('模型白名单与日期：未知模型拒绝；二期可用 deepseek-v4.1-flash，三期改用 1214；下线后建议替代', async () => {
  const s = make();
  const r1 = await failCode(s.call(USER_A, ask('x', { model: 'gpt-x' })), 'E_MODEL_NOT_ALLOWED');
  assert.strictEqual(r1.detail.suggest, 'hy4-flash');
  await okData(s.call(USER_A, ask('x', { model: 'deepseek-v4.1-flash' })));
  const early = await failCode(s.call(USER_A, ask('x', { model: 'deepseek-v4.1-flash-1214' })), 'E_MODEL_NOT_ALLOWED');
  assert.strictEqual(early.detail.suggest, 'hy4-flash');
  s.now.set('2027-01-01T00:00:00+08:00');
  const after = await failCode(s.call(USER_A, ask('x', { model: 'deepseek-v4.1-flash' })), 'E_MODEL_NOT_ALLOWED');
  assert.strictEqual(after.detail.suggest, 'deepseek-v4.1-flash-1214');
  await okData(s.call(USER_A, ask('x', { model: 'deepseek-v4.1-flash-1214' })));
  s.now.set('2027-02-01T00:00:00+08:00');
  const retired = await failCode(
    s.call(USER_A, ask('x', { model: 'deepseek-v4.1-flash-1017' })),
    'E_MODEL_NOT_ALLOWED'
  );
  assert.strictEqual(retired.detail.suggest, 'deepseek-v4.1-flash-1214');
  // 被拒绝的请求没有调用 AI
  assert.strictEqual(s.ai.calls.text.length, 2);
  const ping = await okData(s.call(USER_A, { action: 'ping' }));
  assert.deepStrictEqual(ping.models, ['hy4-flash', 'hy4', 'deepseek-v4.1-flash-1214']);
  assert.deepStrictEqual(ping.imageModels, ['hy-image-v3.5-preview']);
});

test('每日上限：超过生文次数或 Token 返回 E_DAILY_LIMIT，不调用 AI；按用户分开计', async () => {
  const s = make({ env: { HUB_LIMIT_AI_TEXT: '2' } });
  await okData(s.call(USER_A, ask('1')));
  await okData(s.call(USER_A, ask('2')));
  const r = await failCode(s.call(USER_A, ask('3')), 'E_DAILY_LIMIT');
  assert.strictEqual(r.detail.limit, 'aiText');
  await okData(s.call(USER_B, ask('4')));
  assert.strictEqual(s.ai.calls.text.length, 3);
  const t = make({ env: { HUB_LIMIT_AI_TOKENS: '100' } });
  await okData(t.call(USER_A, ask('短')));
  const big = await failCode(t.call(USER_A, ask('字'.repeat(200))), 'E_DAILY_LIMIT');
  assert.strictEqual(big.detail.limit, 'aiTokens');
});

test('调用失败退还额度，并按错误类型返回错误码（不带原始报错）', async () => {
  const s = make({ env: { HUB_LIMIT_AI_TEXT: '1' } });
  const cases = [
    [Object.assign(new Error('Request failed with status code 429'), { statusCode: 429 }), 'E_AI_BUSY'],
    [Object.assign(new Error('EXCEED_CONCURRENT_REQUEST_LIMIT'), {}), 'E_AI_BUSY'],
    [Object.assign(new Error('Token usage exceeded quota limit.'), { code: 'EXCEED_TOKEN_QUOTA_LIMIT' }), 'E_AI_QUOTA'],
    [Object.assign(new Error('INVALID_PARAM'), { code: 'INVALID_PARAM' }), 'E_AI_IDENTITY'],
    [new Error('ESOCKETTIMEDOUT at 10.1.2.3'), 'E_TIMEOUT'],
    [new Error('model xyz not found'), 'E_MODEL_NOT_ALLOWED'],
    [new Error('content moderation rejected'), 'E_CONTENT_RISK'],
    [new Error('socket hang up'), 'E_AI_FAILED']
  ];
  for (const [err, code] of cases) {
    s.ai.behavior.text = () => {
      throw err;
    };
    const res = await failCode(s.call(USER_A, ask('x')), code);
    assert.strictEqual(JSON.stringify(res).includes('10.1.2.3'), false);
    // 额度已退还：上限是 1 次，失败后还能继续调用
    assert.strictEqual(s.fake.dump('hub_usage')[0].server.textCalls, 0, code);
    assert.strictEqual(s.fake.dump('hub_usage')[0].server.tokens, 0, code);
  }
  // 返回体里带 error 字段也算失败
  s.ai.behavior.text = () => ({ error: { message: 'EXCEED_TOKEN_QUOTA_LIMIT' } });
  await failCode(s.call(USER_A, ask('x')), 'E_AI_QUOTA');
  // 空回复
  s.ai.behavior.text = () => ({ text: '' });
  await failCode(s.call(USER_A, ask('x')), 'E_AI_FAILED');
  s.ai.behavior.text = null;
  await okData(s.call(USER_A, ask('x')));
  await failCode(s.call(USER_A, ask('x')), 'E_DAILY_LIMIT');
});

test('超时：超过设定时间按 E_TIMEOUT 失败并退还额度', async () => {
  const s = make({ timeouts: { text: 20 } });
  s.ai.behavior.delay = 200;
  await failCode(s.call(USER_A, ask('慢')), 'E_TIMEOUT');
  assert.strictEqual(s.fake.dump('hub_usage')[0].server.textCalls, 0);
});

test('没有官方 usage 时按保守规则估算并标记 estimated', async () => {
  const s = make();
  s.ai.behavior.text = () => ({ choices: [{ message: { content: '好的' } }] });
  const data = await okData(s.call(USER_A, ask('你好')));
  assert.strictEqual(data.text, '好的');
  assert.strictEqual(data.usage.estimated, true);
  assert.strictEqual(data.usage.completionTokens, 2);
});

test('输入校验：消息为空、最后一条不是用户、角色非法、条数或长度超限、温度越界；估算超过 32k 拒绝', async () => {
  const s = make();
  await failCode(s.call(USER_A, ask('x', { messages: [] })), 'E_INVALID');
  await failCode(s.call(USER_A, ask('x', { messages: [{ role: 'assistant', content: 'a' }] })), 'E_INVALID');
  await failCode(s.call(USER_A, ask('x', { messages: [{ role: 'tool', content: 'a' }] })), 'E_INVALID');
  await failCode(s.call(USER_A, ask('x', { messages: [{ role: 'user', content: '' }] })), 'E_INVALID');
  await failCode(s.call(USER_A, ask('x', { messages: [{ role: 'user', content: 'a'.repeat(20001) }] })), 'E_INVALID');
  const many = Array.from({ length: 41 }, () => ({ role: 'user', content: 'a' }));
  await failCode(s.call(USER_A, ask('x', { messages: many })), 'E_TOO_LARGE');
  await failCode(s.call(USER_A, ask('x', { temperature: 3 })), 'E_INVALID');
  await failCode(s.call(USER_A, ask('x', { model: 123 })), 'E_INVALID');
  const long = [
    { role: 'user', content: '字'.repeat(17000) },
    { role: 'assistant', content: '答' },
    { role: 'user', content: '字'.repeat(17000) }
  ];
  const r = await failCode(s.call(USER_A, ask('x', { messages: long })), 'E_INPUT_TOO_LONG');
  assert.strictEqual(r.detail.max, 32000);
  assert.strictEqual(s.ai.calls.text.length, 0);
  assert.strictEqual(s.fake.dump('hub_usage').length, 0, '校验失败不占用额度');
});

test('生图：用户身份实例 + 白名单模型 + 允许的尺寸；两种返回结构都能解析；地址 12 小时有效', async () => {
  const s = make();
  const data = await okData(s.call(USER_A, { action: 'image', prompt: '示例广场的海报', size: '720x1280' }));
  assert.strictEqual(data.url, 'https://img.example.com/a.png');
  assert.strictEqual(data.model, 'hy-image-v3.5-preview');
  assert.strictEqual(data.expiresAt, s.now() + 12 * 3600 * 1000);
  const call = s.ai.calls.image[0];
  assert.strictEqual(call.provider, 'cloudbase');
  assert.strictEqual(call.input.model, 'hy-image-v3.5-preview');
  assert.strictEqual(call.input.size, '720x1280');
  assert.deepStrictEqual(call.input.messages, [{ role: 'user', content: [{ type: 'text', text: '示例广场的海报' }] }]);
  assert.strictEqual(call.inst.event.prompt, '示例广场的海报');
  s.ai.behavior.image = () => ({ data: [{ url: 'https://img.example.com/b.png' }] });
  const second = await okData(s.call(USER_A, { action: 'image', prompt: '猫' }));
  assert.strictEqual(second.url, 'https://img.example.com/b.png');
  assert.strictEqual(second.size, '1024x1024');
  const doc = s.fake.dump('hub_usage')[0];
  assert.strictEqual(doc.server.imageCalls, 2);
  assert.deepStrictEqual(doc.models['hy-image-v3_5-preview'], { calls: 2, images: 2 });
  await failCode(s.call(USER_A, { action: 'image', prompt: '猫', size: '4096x4096' }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'image', prompt: '猫', model: 'other-image' }), 'E_MODEL_NOT_ALLOWED');
  await failCode(s.call(USER_A, { action: 'image', prompt: '   ' }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'image', prompt: '长'.repeat(501) }), 'E_INVALID');
  s.ai.behavior.image = () => ({ choices: [{ delta: {} }] });
  await failCode(s.call(USER_A, { action: 'image', prompt: '猫' }), 'E_AI_FAILED');
  assert.strictEqual(s.fake.dump('hub_usage')[0].server.imageCalls, 2, '失败已退还');
  // 运行时拼出脚本协议地址（避免源码里出现字面量），确认非 http(s) 地址一律拒绝
  const scriptUrl = ['java', 'script:alert(1)'].join('');
  assert.strictEqual(extractImage({ data: [{ url: scriptUrl }] }), null);
});

test('生图每日上限', async () => {
  const s = make({ env: { HUB_LIMIT_AI_IMAGE: '1' } });
  await okData(s.call(USER_A, { action: 'image', prompt: '猫' }));
  const r = await failCode(s.call(USER_A, { action: 'image', prompt: '狗' }), 'E_DAILY_LIMIT');
  assert.strictEqual(r.detail.limit, 'aiImage');
  assert.strictEqual(s.ai.calls.image.length, 1);
});

test('可选内容安全检查：开启后不通过的内容不调用 AI、不占额度；接口不可用时拒绝而不是放行', async () => {
  const checks = [];
  const openapi = {
    security: {
      async msgSecCheck(p) {
        checks.push(p);
        return { errCode: 0, result: { suggest: /违规/.test(p.content) ? 'risky' : 'pass' } };
      }
    }
  };
  const s = make({ env: { HUB_AI_CONTENT_CHECK: '1' }, openapi });
  await failCode(s.call(USER_A, ask('一段违规内容')), 'E_CONTENT_RISK');
  assert.strictEqual(s.ai.calls.text.length, 0);
  assert.strictEqual(s.fake.dump('hub_usage').length, 0);
  await okData(s.call(USER_A, ask('正常内容')));
  assert.strictEqual(checks[1].openid, USER_A);
  assert.strictEqual(checks[1].version, 2);
  await failCode(s.call(USER_A, { action: 'image', prompt: '违规图片' }), 'E_CONTENT_RISK');
  const noApi = make({ env: { HUB_AI_CONTENT_CHECK: '1' } });
  await failCode(noApi.call(USER_A, ask('x')), 'E_INTERNAL');
  assert.strictEqual(noApi.ai.calls.text.length, 0);
  // 默认关闭：不调用检查接口
  const off = make({ openapi });
  await okData(off.call(USER_A, ask('x')));
  assert.strictEqual(checks.length, 3);
});

test('同一用户同时进行的 AI 请求数受限（默认 2，这里设为 1）', async () => {
  const s = make({ env: { HUB_LIMIT_AI_CONCURRENT: '1' } });
  s.ai.behavior.delay = 30;
  const [a, b] = await Promise.all([s.call(USER_A, ask('1')), s.call(USER_A, ask('2'))]);
  assert.strictEqual(a.ok, true);
  assert.strictEqual(b.code, 'E_RATE_LIMITED');
  assert.strictEqual(b.detail.reason, 'concurrent');
  // 结束后释放
  await okData(s.call(USER_A, ask('3')));
});

test('突发限制：默认每用户每分钟 6 次，超出返回 E_RATE_LIMITED 且不调用 AI', async () => {
  const s = make({ env: { HUB_LIMIT_AI_BURST_PER_MINUTE: '6' } });
  for (let i = 0; i < 6; i++) await okData(s.call(USER_A, { action: 'ping' }));
  await failCode(s.call(USER_A, ask('x')), 'E_RATE_LIMITED');
  assert.strictEqual(s.ai.calls.text.length, 0);
  s.now.add(60 * 1000);
  await okData(s.call(USER_A, ask('x')));
});

test('来源与身份：HTTP API 来源、没有 OPENID 时不会调用 AI', async () => {
  const s = make();
  await failCode(s.call(USER_A, ask('x'), 'wx_http'), 'E_SOURCE_DENIED');
  await failCode(s.call('', ask('x')), 'E_NO_USER');
  await failCode(s.call(USER_A, { action: 'chat' }), 'E_BAD_ACTION');
  assert.strictEqual(s.ai.calls.instances.length, 0);
});

test('错误映射：未知异常归为 E_AI_FAILED，已是业务错误的原样返回', () => {
  assert.strictEqual(mapAiError(null).code, 'E_AI_FAILED');
  assert.strictEqual(mapAiError({ error: { code: 'EXCEED_TOKEN_QUOTA_LIMIT' } }).code, 'E_AI_QUOTA');
  assert.strictEqual(mapAiError({ message: 'bad request 400' }).code, 'E_INVALID');
  const own = mapAiError(new (require('../cloudfunctions/hub-ai/shared/errors').HubError)('E_TIMEOUT'));
  assert.strictEqual(own.code, 'E_TIMEOUT');
});
