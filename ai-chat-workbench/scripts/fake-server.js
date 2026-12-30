#!/usr/bin/env node
'use strict';
/**
 * 本地假接口服务器：只用 Node 内置模块，返回固定内容，用于端到端测试和离线体验「真实接口」流程。
 * 不转发任何请求，不连接任何外部服务。
 *
 * 支持：
 *   GET  /v1/models              OpenAI 兼容模型列表
 *   POST /v1/chat/completions    OpenAI 兼容聊天（stream=true 时返回 SSE，含 usage 与 [DONE]）
 *   POST /v1/messages            Anthropic Messages（事件流）
 *   GET  /api/tags、POST /api/chat  Ollama 原生（NDJSON）
 * 模型 fake-slow 输出更慢（测试停止），fake-error 返回 HTTP 500。
 *
 * 命令行：node scripts/fake-server.js [--port 0] [--key 任意字符串]
 *   不传 --key 时不检查认证；传了以后请求必须带上这个 Key。
 */

const http = require('http');

// 固定回复（中英双语，方便两种界面语言下体验）
const REPLY =
  '你好！这是**本地假服务器**返回的固定内容，用于测试流式输出。\n' +
  'Hello! This is fixed content from the **local fake server**, used to test streaming.\n\n' +
  '- 流式分块到达 / Arrives in streamed chunks\n' +
  '- 结束时返回用量 / Usage is returned at the end\n\n' +
  '```js\nconsole.log("fake server");\n```';
const MODELS = ['fake-chat', 'fake-slow', 'fake-error'];

function chunksOf(text, size) {
  const chars = Array.from(text);
  const out = [];
  for (let i = 0; i < chars.length; i += size) out.push(chars.slice(i, i + size).join(''));
  return out;
}

function cors(req, res) {
  // file:// 页面的 Origin 是 "null"，这里统一放行（只监听 127.0.0.1，仅供本机测试）
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    req.headers['access-control-request-headers'] ||
      'authorization, content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access'
  );
  res.setHeader('Access-Control-Max-Age', '600');
}

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => {
      data += c;
      if (data.length > 2 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch (e) {
        resolve(null);
      }
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 启动假服务器。
 * @param {{port?: number, key?: string, host?: string}} [opts]
 * @returns {Promise<{url: string, port: number, requests: object[], close: () => Promise<void>}>}
 */
function startFakeServer(opts) {
  const o = opts || {};
  const requests = [];
  const sockets = new Set();

  const authorized = (req) => {
    if (!o.key) return true;
    const auth = req.headers.authorization || '';
    return auth === 'Bearer ' + o.key || req.headers['x-api-key'] === o.key;
  };

  const server = http.createServer(async (req, res) => {
    cors(req, res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const url = new URL(req.url, 'http://127.0.0.1');
    const body = req.method === 'POST' ? await readBody(req) : undefined;
    requests.push({
      method: req.method,
      path: url.pathname,
      // 只记录「有没有」认证信息，不记录原文
      headers: {
        authorization: req.headers.authorization ? 'present' : '',
        'x-api-key': req.headers['x-api-key'] ? 'present' : '',
        'anthropic-version': req.headers['anthropic-version'] || '',
        'anthropic-dangerous-direct-browser-access': req.headers['anthropic-dangerous-direct-browser-access'] || '',
        cookie: req.headers.cookie || '',
        origin: req.headers.origin || '',
        referer: req.headers.referer || '',
        'content-type': req.headers['content-type'] || ''
      },
      authOk: authorized(req),
      body
    });
    if (body === null) return json(res, 400, { error: { message: 'invalid JSON body' } });
    if (!authorized(req))
      return json(res, 401, {
        error: { message: 'Invalid API key provided.', type: 'invalid_request_error', code: 'invalid_api_key' }
      });

    if (req.method === 'GET' && (url.pathname === '/v1/models' || url.pathname === '/models'))
      return json(res, 200, { object: 'list', data: MODELS.map((id) => ({ id, object: 'model', owned_by: 'local' })) });
    if (req.method === 'GET' && url.pathname === '/api/tags')
      return json(res, 200, { models: MODELS.map((name) => ({ name, model: name })) });

    const model = (body && body.model) || 'fake-chat';
    if (model === 'fake-error') return json(res, 500, { error: { message: 'fake internal error' } });
    const delay = model === 'fake-slow' ? 120 : 25;
    const pieces = chunksOf(REPLY, 6);
    const usage = { prompt_tokens: 21, completion_tokens: pieces.length * 3, total_tokens: 21 + pieces.length * 3 };

    if (req.method === 'POST' && (url.pathname === '/v1/chat/completions' || url.pathname === '/chat/completions')) {
      if (!body.stream)
        return json(res, 200, {
          id: 'fake-1',
          object: 'chat.completion',
          model,
          choices: [{ index: 0, message: { role: 'assistant', content: REPLY }, finish_reason: 'stop' }],
          usage
        });
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.write(': fake server keep-alive\n\n');
      for (const p of pieces) {
        if (res.destroyed) return;
        res.write(
          'data: ' +
            JSON.stringify({ model, choices: [{ index: 0, delta: { content: p }, finish_reason: null }] }) +
            '\n\n'
        );
        await sleep(delay);
      }
      res.write(
        'data: ' + JSON.stringify({ model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\n'
      );
      if (body.stream_options && body.stream_options.include_usage)
        res.write('data: ' + JSON.stringify({ model, choices: [], usage }) + '\n\n');
      res.end('data: [DONE]\n\n');
      return;
    }

    if (req.method === 'POST' && url.pathname === '/v1/messages') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      const ev = (name, data) => res.write('event: ' + name + '\ndata: ' + JSON.stringify(data) + '\n\n');
      ev('message_start', { type: 'message_start', message: { model, usage: { input_tokens: 21, output_tokens: 1 } } });
      ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
      for (const p of pieces) {
        if (res.destroyed) return;
        ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: p } });
        await sleep(delay);
      }
      ev('content_block_stop', { type: 'content_block_stop', index: 0 });
      ev('message_delta', {
        type: 'message_delta',
        delta: { stop_reason: 'end_turn' },
        usage: { output_tokens: pieces.length * 3 }
      });
      ev('message_stop', { type: 'message_stop' });
      res.end();
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/chat') {
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      for (const p of pieces) {
        if (res.destroyed) return;
        res.write(JSON.stringify({ model, message: { role: 'assistant', content: p }, done: false }) + '\n');
        await sleep(delay);
      }
      res.end(
        JSON.stringify({
          model,
          message: { role: 'assistant', content: '' },
          done: true,
          done_reason: 'stop',
          prompt_eval_count: 21,
          eval_count: pieces.length * 3
        }) + '\n'
      );
      return;
    }

    json(res, 404, { error: { message: 'not found: ' + url.pathname } });
  });

  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port || 0, o.host || '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: 'http://127.0.0.1:' + port,
        port,
        requests,
        close: () =>
          new Promise((r) => {
            sockets.forEach((s) => s.destroy());
            server.close(() => r());
          })
      });
    });
  });
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  startFakeServer({ port: Number(arg('--port')) || 0, key: arg('--key') }).then(
    (s) => {
      console.log('本地假接口已启动 / Fake API server running');
      console.log('  OpenAI 兼容 / OpenAI-compatible Base URL: ' + s.url + '/v1');
      console.log('  Anthropic Base URL: ' + s.url);
      console.log('  Ollama Base URL:    ' + s.url);
      console.log('  模型 / Models: ' + MODELS.join(', '));
      console.log(
        '  ' +
          (arg('--key')
            ? '需要 Key：填启动时 --key 传入的值 / Key required: use the value passed with --key'
            : '不检查 Key，可以留空 / No key check: leave the key empty')
      );
      console.log('  只监听本机，不转发任何请求 / Listens on 127.0.0.1 only and forwards nothing');
      console.log('按 Ctrl+C 停止 / Press Ctrl+C to stop');
    },
    (e) => {
      console.error('启动失败 / Failed to start: ' + e.message);
      process.exitCode = 1;
    }
  );
}

module.exports = { startFakeServer, REPLY, MODELS };
