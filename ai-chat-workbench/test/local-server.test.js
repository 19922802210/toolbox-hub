'use strict';
/**
 * 本机回环集成测试：客户端代码 + Node 自带 fetch + scripts/fake-server.js（只监听 127.0.0.1，端口由系统分配）。
 * 不访问外网。用来确认真实的 HTTP 分块传输下，流式解析、停止、认证错误都正常。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startFakeServer, REPLY } = require('../scripts/fake-server.js');
const { resolveFile } = require('../scripts/serve.js');
const { sendChat, fetchModels, testConnection } = require('../js/core/client.js');
const S = require('../js/core/storage.js');

// 本机回环地址永远不走代理：开了 NODE_USE_ENV_PROXY（或 --use-env-proxy）的机器上，Node 自带的 fetch 会按 HTTP(S)_PROXY
// 转发请求，NO_PROXY 里没有 127.0.0.1 时连本机假服务器的请求也被送去代理，测试就失败了（和代码无关）。Node 每次请求都会
// 重新读 NO_PROXY，所以在这里补上回环地址即可，只影响本测试进程。
// Loopback never goes through a proxy. With NODE_USE_ENV_PROXY (or --use-env-proxy) Node's fetch follows HTTP(S)_PROXY,
// and if NO_PROXY lacks 127.0.0.1 even requests to the local fake server are sent to the proxy and fail for reasons that
// have nothing to do with the code. Node re-reads NO_PROXY per request, so adding loopback here is enough; it only
// affects this test process.
for (const k of ['NO_PROXY', 'no_proxy']) {
  const have = (process.env[k] || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  process.env[k] = [...new Set(have.concat(['127.0.0.1', 'localhost', '::1']))].join(',');
}

function provider(base, over) {
  return S.normalizeProvider(
    Object.assign({ id: 'p1', name: 'fake', type: 'openai', baseUrl: base + '/v1', models: ['fake-chat'] }, over || {})
  );
}

test('本机假服务器：OpenAI 兼容流式、用量、模型列表、测试连接', async (t) => {
  const key = 'local-' + Date.now().toString(36);
  const srv = await startFakeServer({ port: 0, key });
  t.after(() => srv.close());
  const p = Object.assign(provider(srv.url), { key });
  const pieces = [];
  const r = await sendChat({
    provider: p,
    model: 'fake-chat',
    messages: [{ role: 'user', content: 'hi' }],
    onDelta: (d) => pieces.push(d.text)
  });
  assert.equal(r.text, REPLY);
  assert.ok(pieces.length > 5, '应该分多块到达');
  assert.equal(r.usage.input, 21);
  assert.equal(r.streamed, true);
  const last = srv.requests[srv.requests.length - 1];
  assert.equal(last.headers.authorization, 'present');
  assert.equal(last.headers.cookie, '', '不带 Cookie');
  assert.deepEqual(last.body.stream_options, { include_usage: true });
  assert.deepEqual(await fetchModels({ provider: p }), ['fake-chat', 'fake-error', 'fake-slow']);
  const tc = await testConnection({ provider: p });
  assert.equal(tc.method, 'models');
});

test('本机假服务器：错误 Key 得到 401、fake-error 得到 500、停止慢模型', async (t) => {
  const srv = await startFakeServer({ port: 0, key: 'right-key-value' });
  t.after(() => srv.close());
  await assert.rejects(
    sendChat({
      provider: Object.assign(provider(srv.url), { key: 'wrong-key-value' }),
      model: 'fake-chat',
      messages: [{ role: 'user', content: 'x' }]
    }),
    (e) => e.kind === 'auth' && e.status === 401
  );
  const p = Object.assign(provider(srv.url), { key: 'right-key-value' });
  await assert.rejects(
    sendChat({ provider: p, model: 'fake-error', messages: [{ role: 'user', content: 'x' }] }),
    (e) => e.kind === 'server'
  );
  const ctrl = new AbortController();
  let n = 0;
  const r = await sendChat({
    provider: p,
    model: 'fake-slow',
    messages: [{ role: 'user', content: 'x' }],
    signal: ctrl.signal,
    onDelta: () => {
      if (++n === 2) ctrl.abort();
    }
  });
  assert.equal(r.stopped, true);
  assert.ok(r.text.length > 0 && r.text.length < REPLY.length);
});

test('本机假服务器：Anthropic 事件流与 Ollama NDJSON', async (t) => {
  const srv = await startFakeServer({ port: 0 });
  t.after(() => srv.close());
  const a = await sendChat({
    provider: provider(srv.url, { type: 'anthropic', baseUrl: srv.url }),
    model: 'fake-chat',
    messages: [{ role: 'user', content: 'x' }]
  });
  assert.equal(a.text, REPLY);
  assert.equal(a.finishReason, 'end_turn');
  const o = await sendChat({
    provider: provider(srv.url, { type: 'ollama', baseUrl: srv.url }),
    model: 'fake-chat',
    messages: [{ role: 'user', content: 'x' }]
  });
  assert.equal(o.text, REPLY);
  assert.equal(o.usage.input, 21);
});

test('静态服务器不会越界读取文件、不提供隐藏文件和本机配置', () => {
  assert.ok(resolveFile('/').endsWith('index.html'));
  assert.ok(resolveFile('/css/app.css'));
  assert.equal(resolveFile('/../package.json'), null);
  assert.equal(resolveFile('/%2e%2e/%2e%2e/etc/passwd'), null);
  assert.equal(resolveFile('/.tmp/x'), null);
  assert.equal(resolveFile('/config.local.json'), null);
  assert.equal(resolveFile('/nope.html'), null);
  assert.equal(resolveFile('/%00'), null);
});
