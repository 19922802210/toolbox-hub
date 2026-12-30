'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/core/providers.js');
const { parseSSEText } = require('../js/core/sse.js');
const { fakeKey } = require('./helpers.js');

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
      timeoutSec: 60
    },
    over || {}
  );
}

test('模板不含 Key，地址是 https 或本机', () => {
  P.TEMPLATES.forEach((t) => {
    assert.equal(t.key, undefined, t.id);
    assert.ok(P.TYPES.includes(t.type), t.id);
    if (t.baseUrl) assert.match(t.baseUrl, /^(https:\/\/|http:\/\/localhost:)/, t.id);
  });
  assert.ok(P.getTemplate('deepseek'));
  assert.equal(P.getTemplate('nope'), null);
  assert.ok(!P.TEMPLATES.some((t) => /tcb|cloudbase/i.test(t.baseUrl)), '不预置云开发 HTTP API');
});

test('Base URL 规范化：去掉结尾斜杠、误填的接口路径，给出提示', () => {
  assert.deepEqual(P.normalizeBaseUrl('openai', '  https://api.example.com/v1/  '), {
    url: 'https://api.example.com/v1',
    error: null,
    warnings: []
  });
  const r = P.normalizeBaseUrl('openai', 'https://api.example.com/v1/chat/completions');
  assert.equal(r.url, 'https://api.example.com/v1');
  assert.deepEqual(r.warnings, ['strippedPath']);
  assert.equal(
    P.normalizeBaseUrl('anthropic', 'https://api.example.com/v1/messages').url,
    'https://api.example.com/v1'
  );
  assert.equal(P.normalizeBaseUrl('ollama', 'http://localhost:11434/api/chat').url, 'http://localhost:11434');
  assert.deepEqual(P.normalizeBaseUrl('ollama', 'http://localhost:11434/v1').warnings, ['ollamaV1']);
  assert.equal(P.normalizeBaseUrl('openai', '').error, 'empty');
  assert.equal(P.normalizeBaseUrl('openai', 'api.example.com').error, 'scheme');
  assert.equal(P.normalizeBaseUrl('openai', 'ftp://x').error, 'scheme');
  assert.equal(P.normalizeBaseUrl('openai', 'https://').error, 'invalid');
  assert.deepEqual(P.normalizeBaseUrl('openai', 'http://192.168.1.10:8000/v1').warnings, ['httpRemote']);
  assert.deepEqual(P.normalizeBaseUrl('openai', 'http://127.0.0.1:8000/v1').warnings, []);
});

test('接口地址拼接：三种类型、带查询参数的地址', () => {
  assert.equal(P.endpoint(provider(), 'chat'), 'https://api.example.com/v1/chat/completions');
  assert.equal(P.endpoint(provider(), 'models'), 'https://api.example.com/v1/models');
  assert.equal(
    P.endpoint(provider({ type: 'anthropic', baseUrl: 'https://api.example.com' }), 'chat'),
    'https://api.example.com/v1/messages'
  );
  assert.equal(
    P.endpoint(provider({ type: 'anthropic', baseUrl: 'https://api.example.com/anthropic/v1' }), 'models'),
    'https://api.example.com/anthropic/v1/models'
  );
  assert.equal(
    P.endpoint(provider({ type: 'ollama', baseUrl: 'http://localhost:11434' }), 'chat'),
    'http://localhost:11434/api/chat'
  );
  assert.equal(
    P.endpoint(provider({ baseUrl: 'https://res.example.com/openai/deployments/d1?api-version=1' }), 'chat'),
    'https://res.example.com/openai/deployments/d1/chat/completions?api-version=1'
  );
});

test('OpenAI 请求体：只发送设置了的参数，流式时请求用量', () => {
  const key = fakeKey('o');
  const req = P.buildChatRequest({
    provider: provider({ key }),
    model: 'm1',
    system: '你是助手',
    messages: [
      { role: 'user', content: '你好' },
      { role: 'assistant', content: '' },
      { role: 'user', content: '再说一遍' }
    ],
    params: { temperature: 0.3 },
    stream: true
  });
  assert.equal(req.url, 'https://api.example.com/v1/chat/completions');
  assert.equal(req.headers.Authorization, 'Bearer ' + key);
  assert.equal(req.headers['Content-Type'], 'application/json');
  assert.deepEqual(req.body, {
    model: 'm1',
    messages: [
      { role: 'system', content: '你是助手' },
      { role: 'user', content: '你好' },
      { role: 'user', content: '再说一遍' }
    ],
    stream: true,
    stream_options: { include_usage: true },
    temperature: 0.3
  });
  const ns = P.buildChatRequest({
    provider: provider({ maxTokensField: 'max_completion_tokens', params: { maxTokens: 512, topP: 0.9 } }),
    model: 'm1',
    messages: [{ role: 'user', content: 'x' }],
    stream: false
  });
  assert.equal(ns.body.stream, false);
  assert.equal(ns.body.stream_options, undefined, '非流式不能带 stream_options');
  assert.equal(ns.body.max_completion_tokens, 512);
  assert.equal(ns.body.top_p, 0.9);
  assert.equal(ns.headers.Authorization, undefined, '没填 Key 时不发认证头');
});

test('会话参数覆盖接口默认参数；空值表示用默认', () => {
  assert.deepEqual(P.mergeParams({ temperature: 1, topP: 0.5, maxTokens: 100 }, { temperature: '', topP: 0.8 }), {
    temperature: 1,
    topP: 0.8,
    maxTokens: 100
  });
  assert.deepEqual(P.mergeParams(null, { maxTokens: 'abc' }), { temperature: null, topP: null, maxTokens: null });
});

test('Anthropic 请求：系统提示词单独放、相邻同角色合并、默认 max_tokens、浏览器直连头', () => {
  const key = fakeKey('a');
  const req = P.buildChatRequest({
    provider: provider({ type: 'anthropic', baseUrl: 'https://api.example.com', key }),
    model: 'claude-x',
    system: 'sys',
    messages: [
      { role: 'assistant', content: '开头的助手消息会被去掉' },
      { role: 'user', content: 'a' },
      { role: 'user', content: 'b' },
      { role: 'assistant', content: 'c' },
      { role: 'user', content: 'd' }
    ],
    params: { temperature: 0.5 },
    stream: true
  });
  assert.equal(req.url, 'https://api.example.com/v1/messages');
  assert.equal(req.headers['x-api-key'], key);
  assert.equal(req.headers['anthropic-version'], '2023-06-01');
  assert.equal(req.headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(req.headers.Authorization, undefined);
  assert.equal(req.body.system, 'sys');
  assert.equal(req.body.max_tokens, P.ANTHROPIC_DEFAULT_MAX_TOKENS);
  assert.equal(req.body.temperature, 0.5);
  assert.deepEqual(req.body.messages, [
    { role: 'user', content: 'a\n\nb' },
    { role: 'assistant', content: 'c' },
    { role: 'user', content: 'd' }
  ]);
});

test('Anthropic 新版 API（2026-10-21 起）不发 temperature / top_p，并给出提示；支持 Bearer 认证', () => {
  const req = P.buildChatRequest({
    provider: provider({ type: 'anthropic', anthropicVersion: '2026-10-21', authScheme: 'bearer', key: fakeKey('b') }),
    model: 'claude-x',
    messages: [{ role: 'user', content: 'hi' }],
    params: { temperature: 0.2, topP: 0.9, maxTokens: 100 }
  });
  assert.equal(req.body.temperature, undefined);
  assert.equal(req.body.top_p, undefined);
  assert.equal(req.body.max_tokens, 100);
  assert.deepEqual(req.warnings, ['anthropicSamplingRemoved']);
  assert.match(req.headers.Authorization, /^Bearer /);
  assert.equal(req.headers['x-api-key'], undefined);
});

test('Ollama 原生请求：参数放在 options 里', () => {
  const req = P.buildChatRequest({
    provider: provider({ type: 'ollama', baseUrl: 'http://localhost:11434' }),
    model: 'qwen',
    messages: [{ role: 'user', content: 'hi' }],
    params: { temperature: 0.1, maxTokens: 64 },
    stream: true
  });
  assert.equal(req.url, 'http://localhost:11434/api/chat');
  assert.deepEqual(req.body, {
    model: 'qwen',
    messages: [{ role: 'user', content: 'hi' }],
    stream: true,
    options: { temperature: 0.1, num_predict: 64 }
  });
});

test('自定义请求头：合法的才发送，去掉换行防注入，不能覆盖 Content-Type', () => {
  const { headers, warnings } = P.buildHeaders(
    provider({
      headers: [
        { name: 'X-Title', value: 'demo\r\nInjected: 1' },
        { name: 'bad header', value: 'x' },
        { name: 'Content-Type', value: 'text/plain' },
        { name: 'X-Empty', value: '' }
      ]
    }),
    true
  );
  assert.equal(headers['X-Title'], 'demo Injected: 1');
  assert.equal(headers['Content-Type'], 'application/json');
  assert.equal(headers['X-Empty'], undefined);
  assert.equal(headers['bad header'], undefined);
  assert.deepEqual(warnings, ['badHeader:bad header']);
  assert.ok(P.isSensitiveHeader('api-key'));
  assert.ok(P.isSensitiveHeader('X-Auth-Token'));
  assert.ok(!P.isSensitiveHeader('X-Title'));
});

test('模型列表解析：OpenAI / Anthropic / Ollama / 数组', () => {
  assert.deepEqual(P.parseModelsResponse('openai', { data: [{ id: 'b' }, { id: 'a' }, { id: 'a' }] }), ['a', 'b']);
  assert.deepEqual(P.parseModelsResponse('anthropic', { data: [{ id: 'claude-x', display_name: 'X' }] }), ['claude-x']);
  assert.deepEqual(P.parseModelsResponse('ollama', { models: [{ name: 'qwen:7b', model: 'qwen:7b' }] }), ['qwen:7b']);
  assert.deepEqual(P.parseModelsResponse('openai', ['x', { name: 'y' }, null]), ['x', 'y']);
  assert.deepEqual(P.parseModelsResponse('openai', { nothing: true }), []);
});

test('整段响应解析：三种类型 + 用量统一', () => {
  const o = P.parseChatResponse('openai', {
    model: 'm1',
    choices: [{ message: { content: '你好', reasoning_content: '想一想' }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }
  });
  assert.deepEqual(o, {
    text: '你好',
    reasoning: '想一想',
    usage: { input: 10, output: 5, total: 15 },
    finishReason: 'stop',
    model: 'm1',
    error: null
  });
  const a = P.parseChatResponse('anthropic', {
    content: [
      { type: 'thinking', thinking: 't' },
      { type: 'text', text: 'A' },
      { type: 'text', text: 'B' }
    ],
    usage: { input_tokens: 3, cache_read_input_tokens: 2, output_tokens: 4 },
    stop_reason: 'end_turn'
  });
  assert.equal(a.text, 'AB');
  assert.equal(a.reasoning, 't');
  assert.deepEqual(a.usage, { input: 5, output: 4, total: 9 });
  const l = P.parseChatResponse('ollama', {
    message: { content: 'hi' },
    done: true,
    prompt_eval_count: 7,
    eval_count: 2,
    done_reason: 'stop'
  });
  assert.deepEqual([l.text, l.usage, l.finishReason], ['hi', { input: 7, output: 2, total: 9 }, 'stop']);
  assert.deepEqual(P.parseChatResponse('openai', { error: { message: 'bad' } }).error, { message: 'bad' });
  assert.equal(
    P.parseChatResponse('openai', { choices: [{ message: { content: [{ type: 'text', text: 'p' }] } }] }).text,
    'p'
  );
});

test('OpenAI 流式解码：文本、思考、结束原因、单独的用量块、[DONE]、错误', () => {
  const d = P.createStreamDecoder('openai');
  const events = parseSSEText(
    [
      'data: {"model":"m1","choices":[{"delta":{"role":"assistant","content":""}}]}',
      'data: {"choices":[{"delta":{"reasoning_content":"思"}}]}',
      'data: {"choices":[{"delta":{"content":"答"}}]}',
      'data: {"choices":[{"delta":{},"finish_reason":"length"}]}',
      'data: {"choices":[],"usage":{"prompt_tokens":1,"completion_tokens":2,"total_tokens":3}}',
      'data: [DONE]'
    ].join('\n\n') + '\n\n'
  );
  const deltas = events.flatMap((e) => d.pushEvent(e));
  assert.deepEqual(deltas, [
    { type: 'model', model: 'm1' },
    { type: 'reasoning', text: '思' },
    { type: 'text', text: '答' },
    { type: 'finish', reason: 'length' },
    { type: 'usage', usage: { input: 1, output: 2, total: 3 } },
    { type: 'done' }
  ]);
  assert.deepEqual(d.pushEvent({ type: 'message', data: '{"error":{"message":"boom"}}' }), [
    { type: 'error', raw: { message: 'boom' } }
  ]);
  assert.deepEqual(d.pushEvent({ type: 'message', data: 'not json' }), [{ type: 'invalid', raw: 'not json' }]);
});

test('Anthropic 流式解码：message_start 用量 + message_delta 累计用量、思考、ping 忽略、error 事件', () => {
  const d = P.createStreamDecoder('anthropic');
  const sse = [
    'event: message_start\ndata: {"type":"message_start","message":{"model":"claude-x","usage":{"input_tokens":25,"output_tokens":1}}}',
    'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"thinking","thinking":""}}',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"嗯"}}',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"signature_delta","signature":"abc"}}',
    'event: ping\ndata: {"type": "ping"}',
    'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"Hello"}}',
    'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":15}}',
    'event: message_stop\ndata: {"type":"message_stop"}',
    'event: future_event\ndata: {"type":"future_event"}'
  ].join('\n\n');
  const deltas = parseSSEText(sse + '\n\n').flatMap((e) => d.pushEvent(e));
  assert.deepEqual(deltas, [
    { type: 'model', model: 'claude-x' },
    { type: 'usage', usage: { input: 25, output: 1, total: 26 } },
    { type: 'reasoning', text: '嗯' },
    { type: 'text', text: 'Hello' },
    { type: 'finish', reason: 'end_turn' },
    { type: 'usage', usage: { input: 25, output: 15, total: 40 } },
    { type: 'done' }
  ]);
  const err = parseSSEText(
    'event: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n'
  ).flatMap((e) => d.pushEvent(e));
  assert.deepEqual(err, [{ type: 'error', raw: { type: 'overloaded_error', message: 'Overloaded' } }]);
});

test('Ollama NDJSON 解码：内容、思考、最后一行的用量与结束', () => {
  const d = P.createStreamDecoder('ollama');
  assert.deepEqual(
    d.pushObject({ model: 'q', message: { role: 'assistant', content: '你', thinking: '想' }, done: false }),
    [
      { type: 'model', model: 'q' },
      { type: 'reasoning', text: '想' },
      { type: 'text', text: '你' }
    ]
  );
  assert.deepEqual(
    d.pushObject({ message: { content: '' }, done: true, done_reason: 'stop', prompt_eval_count: 3, eval_count: 4 }),
    [{ type: 'usage', usage: { input: 3, output: 4, total: 7 } }, { type: 'finish', reason: 'stop' }, { type: 'done' }]
  );
  assert.deepEqual(d.pushObject({ error: 'model not found' }), [{ type: 'error', raw: 'model not found' }]);
});

test('模型引用键', () => {
  const key = P.modelRefKey({ providerId: 'p1', model: 'a::b' });
  assert.equal(key, 'p1::a::b');
  assert.deepEqual(P.parseModelRefKey(key), { providerId: 'p1', model: 'a::b' });
  assert.equal(P.parseModelRefKey('bad'), null);
});
