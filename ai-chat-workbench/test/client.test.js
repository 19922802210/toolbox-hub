'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sendChat, fetchModels, testConnection } = require('../js/core/client.js');
const { ChatError } = require('../js/core/errors.js');
const { streamResponse, jsonResponse, fakeFetch, openaiChunks, fakeKey } = require('./helpers.js');

function provider(over) {
  return Object.assign(
    {
      id: 'p1',
      name: 'Test',
      type: 'openai',
      baseUrl: 'https://api.example.com/v1',
      models: ['m1'],
      headers: [],
      params: { temperature: null, topP: null, maxTokens: null },
      stream: true,
      streamUsage: true,
      maxTokensField: 'max_tokens',
      anthropicVersion: '2023-06-01',
      authScheme: 'x-api-key',
      timeoutSec: 30
    },
    over || {}
  );
}

const msgs = [{ role: 'user', content: '你好' }];

test('OpenAI 流式：逐块回调、用量、首字时间、请求不带 Cookie', async () => {
  const f = fakeFetch((url, init) =>
    streamResponse(openaiChunks(['你', '好', '！'], { prompt_tokens: 5, completion_tokens: 3, total_tokens: 8 }), {
      signal: init.signal
    })
  );
  const deltas = [];
  const r = await sendChat({
    provider: provider({ key: fakeKey() }),
    model: 'm1',
    messages: msgs,
    fetchImpl: f,
    onDelta: (d) => deltas.push(d.text)
  });
  assert.equal(r.text, '你好！');
  assert.deepEqual(deltas, ['你', '好', '！']);
  assert.deepEqual(r.usage, { input: 5, output: 3, total: 8 });
  assert.equal(r.finishReason, 'stop');
  assert.equal(r.streamed, true);
  assert.equal(r.stopped, false);
  assert.ok(r.ttftMs >= 0 && r.totalMs >= r.ttftMs);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].init.credentials, 'omit');
  assert.equal(f.calls[0].init.referrerPolicy, 'no-referrer');
  assert.equal(f.calls[0].body.stream, true);
  assert.deepEqual(f.calls[0].body.stream_options, { include_usage: true });
});

test('跨块的多字节 UTF-8 字符和跨块的 SSE 行都能正确拼接', async () => {
  const text = 'data: {"choices":[{"delta":{"content":"汉字"}}]}\n\ndata: [DONE]\n\n';
  const bytes = new TextEncoder().encode(text);
  const cut = bytes.indexOf(0xe6) + 1; // 把「汉」的 3 个字节切开
  const chunks = [bytes.slice(0, cut), bytes.slice(cut, cut + 7), bytes.slice(cut + 7)];
  const f = fakeFetch((url, init) => streamResponse(chunks, { signal: init.signal }));
  const r = await sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f });
  assert.equal(r.text, '汉字');
});

test('Anthropic 流式：事件流 + 用量', async () => {
  const sse = [
    'event: message_start\ndata: {"type":"message_start","message":{"model":"c1","usage":{"input_tokens":9,"output_tokens":1}}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi"}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":2}}\n\n',
    'event: message_stop\ndata: {"type":"message_stop"}\n\n'
  ];
  const f = fakeFetch((url, init) => streamResponse(sse, { signal: init.signal }));
  const r = await sendChat({
    provider: provider({ type: 'anthropic', baseUrl: 'https://api.example.com', key: fakeKey('a') }),
    model: 'c1',
    messages: msgs,
    fetchImpl: f
  });
  assert.equal(r.text, 'Hi');
  assert.deepEqual(r.usage, { input: 9, output: 2, total: 11 });
  assert.equal(r.finishReason, 'end_turn');
  assert.equal(f.calls[0].url, 'https://api.example.com/v1/messages');
});

test('Ollama 原生：NDJSON 流', async () => {
  const lines = [
    JSON.stringify({ message: { content: '本' }, done: false }) + '\n',
    JSON.stringify({ message: { content: '机' }, done: false }) +
      '\n' +
      JSON.stringify({ message: { content: '' }, done: true, prompt_eval_count: 4, eval_count: 2 }) +
      '\n'
  ];
  const f = fakeFetch((url, init) =>
    streamResponse(lines, { signal: init.signal, headers: { 'content-type': 'application/x-ndjson' } })
  );
  const r = await sendChat({
    provider: provider({ type: 'ollama', baseUrl: 'http://localhost:11434' }),
    model: 'q',
    messages: msgs,
    fetchImpl: f
  });
  assert.equal(r.text, '本机');
  assert.deepEqual(r.usage, { input: 4, output: 2, total: 6 });
  assert.equal(f.calls[0].url, 'http://localhost:11434/api/chat');
});

test('请求了流式但服务器返回整段 JSON：自动按整段解析（降级）', async () => {
  const f = fakeFetch(() =>
    jsonResponse({
      choices: [{ message: { content: '整段回复' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 1, completion_tokens: 2 }
    })
  );
  const r = await sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f });
  assert.equal(r.text, '整段回复');
  assert.equal(r.streamed, false);
  assert.equal(r.fellBack, true);
  assert.deepEqual(r.usage, { input: 1, output: 2, total: 3 });
});

test('没有 Content-Type 时按内容判断是 SSE', async () => {
  const f = fakeFetch((url, init) =>
    streamResponse(openaiChunks(['ok']), { signal: init.signal, headers: { 'content-type': '' } })
  );
  const r = await sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f });
  assert.equal(r.text, 'ok');
});

test('服务器拒绝 stream_options：去掉后重试，仍然流式', async () => {
  const f = fakeFetch((url, init, i) =>
    i === 0
      ? jsonResponse({ error: { message: 'Unrecognized request argument: stream_options' } }, 400)
      : streamResponse(openaiChunks(['好']), { signal: init.signal })
  );
  const r = await sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f });
  assert.equal(r.text, '好');
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].body.stream, true);
  assert.equal(f.calls[1].body.stream_options, undefined);
  assert.equal(r.fellBack, true);
});

test('服务器不支持流式：自动改用整段请求', async () => {
  const f = fakeFetch((url, init, i) =>
    i === 0
      ? jsonResponse({ error: { message: 'stream mode is not supported' } }, 400)
      : jsonResponse({ choices: [{ message: { content: '整段' } }] })
  );
  const r = await sendChat({ provider: provider({ streamUsage: false }), model: 'm1', messages: msgs, fetchImpl: f });
  assert.equal(r.text, '整段');
  assert.equal(f.calls[1].body.stream, false);
  assert.equal(r.streamed, false);
  assert.equal(r.fellBack, true);
});

test('接口设置为非流式：直接发整段请求', async () => {
  const f = fakeFetch(() => jsonResponse({ choices: [{ message: { content: 'x' } }] }));
  const r = await sendChat({ provider: provider({ stream: false }), model: 'm1', messages: msgs, fetchImpl: f });
  assert.equal(f.calls[0].body.stream, false);
  assert.equal(r.streamed, false);
  assert.equal(r.fellBack, false);
});

test('停止：流式进行中中断，返回已收到的部分，不算错误', async () => {
  const ctrl = new AbortController();
  const f = fakeFetch((url, init) =>
    streamResponse(openaiChunks(['第一段', '第二段', '第三段']), { signal: init.signal, hangAfter: 1 })
  );
  const r = await sendChat({
    provider: provider(),
    model: 'm1',
    messages: msgs,
    fetchImpl: f,
    signal: ctrl.signal,
    onDelta: () => setTimeout(() => ctrl.abort(), 5)
  });
  assert.equal(r.stopped, true);
  assert.equal(r.text, '第一段');
});

test('停止：还没收到响应就中断', async () => {
  const ctrl = new AbortController();
  const f = fakeFetch(
    (url, init) =>
      new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })
  );
  setTimeout(() => ctrl.abort(), 10);
  const r = await sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f, signal: ctrl.signal });
  assert.equal(r.stopped, true);
  assert.equal(r.text, '');
});

test('超时：流式中途没有新数据，抛 timeout 并保留已收到的部分', async () => {
  const fastTimers = { setTimeout: (fn) => setTimeout(fn, 30), clearTimeout };
  const f = fakeFetch((url, init) => streamResponse(openaiChunks(['半句']), { signal: init.signal, hangAfter: 1 }));
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f, timers: fastTimers }),
    (e) => e instanceof ChatError && e.kind === 'timeout' && e.partial.text === '半句'
  );
});

test('超时：一直等不到响应头', async () => {
  const fastTimers = { setTimeout: (fn) => setTimeout(fn, 20), clearTimeout };
  const f = fakeFetch(
    (url, init) =>
      new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })
  );
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f, timers: fastTimers }),
    (e) => e.kind === 'timeout'
  );
});

test('HTTP 错误分类，服务器回显的 Key 被掩码', async () => {
  const key = fakeKey('leak');
  const f = fakeFetch(() =>
    jsonResponse({ error: { message: 'Incorrect API key provided: ' + key, code: 'invalid_api_key' } }, 401)
  );
  await assert.rejects(sendChat({ provider: provider({ key }), model: 'm1', messages: msgs, fetchImpl: f }), (e) => {
    assert.equal(e.kind, 'auth');
    assert.equal(e.status, 401);
    assert.ok(!e.detail.includes(key), 'detail 里不能有 Key 原文');
    assert.ok(!e.message.includes(key));
    assert.match(e.detail, /invalid_api_key/);
    return true;
  });
  const q = fakeFetch(() =>
    jsonResponse({ error: { message: 'You exceeded your current quota', type: 'insufficient_quota' } }, 429)
  );
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: q }),
    (e) => e.kind === 'quota'
  );
  const nf = fakeFetch(
    () =>
      new Response('<html><body><h1>404 Not Found</h1></body></html>', {
        status: 404,
        headers: { 'content-type': 'text/html' }
      })
  );
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: nf }),
    (e) => e.kind === 'not_found' && /404 Not Found/.test(e.detail) && !/</.test(e.detail)
  );
});

test('网络错误：CORS / 断网 / CSP 拦截分别识别', async () => {
  const failing = fakeFetch(() => {
    throw new TypeError('Failed to fetch');
  });
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: failing }),
    (e) => e.kind === 'network'
  );
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: failing, isCspBlocked: () => true }),
    (e) => e.kind === 'csp'
  );
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: failing, online: () => false }),
    (e) => e.kind === 'offline'
  );
  assert.equal(failing.calls.length, 2, '已知离线时不发请求');
});

test('流里的错误事件：抛 stream 错误并保留部分内容', async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"content":"前半"}}]}\n\n',
    'data: {"error":{"message":"server overloaded"}}\n\n'
  ];
  const f = fakeFetch((url, init) => streamResponse(chunks, { signal: init.signal }));
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f }),
    (e) => e.kind === 'stream' && e.partial.text === '前半' && /overloaded/.test(e.detail)
  );
});

test('空回复与无法识别的格式', async () => {
  const empty = fakeFetch((url, init) => streamResponse(['data: [DONE]\n\n'], { signal: init.signal }));
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: empty }),
    (e) => e.kind === 'empty'
  );
  const ok = await sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: empty, allowEmpty: true });
  assert.equal(ok.text, '');
  const junk = fakeFetch((url, init) => streamResponse(['data: <html>\n\n'], { signal: init.signal }));
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: junk }),
    (e) => e.kind === 'parse'
  );
  const notJson = fakeFetch(() => new Response('hello', { status: 200, headers: { 'content-type': 'text/plain' } }));
  await assert.rejects(
    sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: notJson }),
    (e) => e.kind === 'parse'
  );
});

test('响应没有可读流（旧浏览器）时整段读取后再解析', async () => {
  const text = openaiChunks(['a', 'b']).join('');
  const f = fakeFetch(() => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'text/event-stream' }),
    body: null,
    text: async () => text
  }));
  const r = await sendChat({ provider: provider(), model: 'm1', messages: msgs, fetchImpl: f });
  assert.equal(r.text, 'ab');
});

test('配置错误：缺模型、地址不对', async () => {
  const f = fakeFetch(() => jsonResponse({}));
  await assert.rejects(
    sendChat({ provider: provider(), model: '', messages: msgs, fetchImpl: f }),
    (e) => e.kind === 'config'
  );
  await assert.rejects(
    sendChat({ provider: provider({ baseUrl: 'api.example.com' }), model: 'm1', messages: msgs, fetchImpl: f }),
    (e) => e.kind === 'config'
  );
  assert.equal(f.calls.length, 0);
});

test('获取模型列表：成功 / 404', async () => {
  const f = fakeFetch((url) =>
    url.endsWith('/models') ? jsonResponse({ data: [{ id: 'b' }, { id: 'a' }] }) : jsonResponse({}, 404)
  );
  assert.deepEqual(await fetchModels({ provider: provider(), fetchImpl: f }), ['a', 'b']);
  assert.equal(f.calls[0].init.method, 'GET');
  const nf = fakeFetch(() => jsonResponse({ error: 'not found' }, 404));
  await assert.rejects(fetchModels({ provider: provider(), fetchImpl: nf }), (e) => e.kind === 'not_found');
});

test('测试连接：模型列表可用且包含配置的模型时不发聊天请求', async () => {
  const f = fakeFetch(() => jsonResponse({ data: [{ id: 'm1' }, { id: 'm2' }] }));
  const r = await testConnection({ provider: provider(), fetchImpl: f });
  assert.equal(r.method, 'models');
  assert.equal(r.count, 2);
  assert.equal(f.calls.length, 1);
});

test('测试连接：没有 /models 接口时，用极小的非流式请求确认', async () => {
  const f = fakeFetch((url) =>
    url.endsWith('/models')
      ? jsonResponse({ error: 'no such route' }, 404)
      : jsonResponse({ choices: [{ message: { content: '' } }] })
  );
  const r = await testConnection({ provider: provider({ params: { maxTokens: 4096 } }), fetchImpl: f });
  assert.equal(r.method, 'chat');
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].body.max_tokens, 16);
  assert.equal(f.calls[1].body.stream, false);
  assert.deepEqual(f.calls[1].body.messages, [{ role: 'user', content: 'ping' }]);
});

test('测试连接：认证失败时直接报错，不再发聊天请求', async () => {
  const f = fakeFetch(() => jsonResponse({ error: { message: 'invalid key' } }, 401));
  await assert.rejects(testConnection({ provider: provider(), fetchImpl: f }), (e) => e.kind === 'auth');
  assert.equal(f.calls.length, 1);
});

test('测试连接：配置的模型不在列表里时，用这个模型发一次确认', async () => {
  const f = fakeFetch((url) =>
    url.endsWith('/models')
      ? jsonResponse({ data: [{ id: 'other' }] })
      : jsonResponse({ choices: [{ message: { content: 'pong' } }] })
  );
  const r = await testConnection({ provider: provider({ models: ['m1'] }), fetchImpl: f });
  assert.equal(r.method, 'chat');
  assert.equal(r.model, 'm1');
  assert.equal(f.calls[1].body.model, 'm1');
});
