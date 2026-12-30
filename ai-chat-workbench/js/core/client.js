/**
 * 聊天客户端：浏览器直接请求用户填写的接口（不经过任何代理），处理流式读取、超时、停止和降级。
 *
 * - fetch、计时器、时钟都可以注入，单元测试用假的 fetch / ReadableStream，不发真实网络请求；
 * - 超时是「空闲超时」：等待响应头、以及流式输出中两段数据之间的最长间隔，长回复不会因为总时长被掐断；
 * - 降级：服务器拒绝 stream_options 时去掉它重试；拒绝 stream 时改用整段请求；
 *   请求了流式但服务器返回整段 JSON 时直接按整段解析；
 * - 用户点停止：返回已经收到的部分（stopped: true），不当作错误；
 * - 所有错误信息里的 Key 都做了掩码。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(
      require('./util.js'),
      require('./sse.js'),
      require('./providers.js'),
      require('./errors.js')
    );
  else {
    const ns = (root.AIWBCore = root.AIWBCore || {});
    ns.client = factory(ns.util, ns.sse, ns.providers, ns.errors);
  }
})(typeof self !== 'undefined' ? self : this, function (util, sse, providers, errors) {
  'use strict';

  const { ChatError } = errors;
  const MAX_ERROR_BODY = 64 * 1024;

  function secretsOf(provider) {
    const list = [];
    if (provider && provider.key) list.push(provider.key);
    ((provider && provider.headers) || []).forEach((h) => {
      if (providers.isSensitiveHeader(h.name) && h.value) list.push(h.value);
    });
    return list;
  }

  function defaultFetch() {
    if (typeof fetch !== 'function') throw new Error('fetch is not available');
    return fetch.bind(typeof self !== 'undefined' ? self : globalThis);
  }

  /** 把用户的停止信号和超时合在一个 AbortController 上 */
  function createAbortScope(signal, timeoutMs, timers) {
    const ctrl = new AbortController();
    // 浏览器里 setTimeout 必须以 window 为 this 调用，不能直接放进对象里当方法用（会报 Illegal invocation）
    const t = timers || { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id) };
    const scope = { signal: ctrl.signal, timedOut: false, userAborted: false };
    let timer = null;
    scope.arm = () => {
      scope.disarm();
      if (timeoutMs > 0)
        timer = t.setTimeout(() => {
          scope.timedOut = true;
          ctrl.abort();
        }, timeoutMs);
    };
    scope.disarm = () => {
      if (timer !== null) t.clearTimeout(timer);
      timer = null;
    };
    const onAbort = () => {
      scope.userAborted = true;
      ctrl.abort();
    };
    if (signal) {
      if (signal.aborted) onAbort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    scope.dispose = () => {
      scope.disarm();
      if (signal) signal.removeEventListener('abort', onAbort);
    };
    /** 出错时主动中断，避免还在下载的响应体继续占用连接 */
    scope.abort = () => {
      if (!ctrl.signal.aborted) ctrl.abort();
    };
    return scope;
  }

  async function readErrorBody(res) {
    try {
      const text = await res.text();
      return text.length > MAX_ERROR_BODY ? text.slice(0, MAX_ERROR_BODY) : text;
    } catch (e) {
      return '';
    }
  }

  function fetchFailure(err, scope, args, url) {
    const info = errors.classifyFetchError(err, {
      aborted: scope.userAborted,
      timedOut: scope.timedOut,
      online: typeof args.online === 'function' ? args.online() : undefined,
      cspBlocked: typeof args.isCspBlocked === 'function' ? args.isCspBlocked(url) : false
    });
    info.detail = util.maskSecrets(info.detail, secretsOf(args.provider));
    return new ChatError(info);
  }

  function requestInit(req, scope) {
    return {
      method: req.method,
      headers: req.headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: scope.signal,
      // 不带 Cookie、不带来源页地址：只把必要的信息发给用户填写的接口
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store'
    };
  }

  /**
   * 读取响应体：SSE、NDJSON 或整段 JSON。没有 Content-Type 时按开头几个字符判断。
   */
  async function readResponse(res, ctx) {
    const { provider, scope, result, now, t0, onDelta } = ctx;
    const decoder = providers.createStreamDecoder(provider.type);
    const ct = String((res.headers && res.headers.get && res.headers.get('content-type')) || '').toLowerCase();
    let mode = ct.includes('event-stream')
      ? 'sse'
      : ct.includes('ndjson')
        ? 'ndjson'
        : ct.includes('json')
          ? 'json'
          : '';
    let jsonText = '';
    let parser = null;
    let invalid = 0;

    const handle = (deltas) => {
      deltas.forEach((d) => {
        if (d.type === 'text' || d.type === 'reasoning') {
          if (result.ttftMs === null) result.ttftMs = now() - t0;
          if (d.type === 'text') result.text += d.text;
          else result.reasoning += d.text;
          if (onDelta) onDelta(d);
        } else if (d.type === 'usage') result.usage = d.usage;
        else if (d.type === 'finish') result.finishReason = d.reason;
        else if (d.type === 'model') result.model = d.model;
        else if (d.type === 'done') result.done = true;
        else if (d.type === 'invalid') invalid++;
        else if (d.type === 'error') {
          throw new ChatError({
            kind: 'stream',
            detail: errors.extractServerMessage(d.raw, secretsOf(provider)),
            partial: { text: result.text, reasoning: result.reasoning }
          });
        }
      });
    };

    const ensureParser = () => {
      if (parser || mode === 'json') return;
      if (mode === 'ndjson')
        parser = sse.createNDJSONParser(
          (obj) => handle(decoder.pushObject(obj)),
          () => invalid++
        );
      else parser = sse.createSSEParser((evt) => handle(decoder.pushEvent(evt)));
    };

    const consume = (text) => {
      if (!mode) {
        const head = text.replace(/^\uFEFF/, '').trimStart();
        if (!head) {
          jsonText += text;
          return;
        }
        if (/^(data|event|id|retry)?:/.test(head) || /^(data|event)\b/.test(head)) mode = 'sse';
        else if (head[0] === '{' || head[0] === '[') mode = provider.type === 'ollama' ? 'ndjson' : 'json';
        else mode = 'json';
        text = jsonText + text;
        jsonText = '';
      }
      if (mode === 'json') {
        jsonText += text;
        return;
      }
      ensureParser();
      parser.feed(text);
    };

    const body = res.body;
    if (body && typeof body.getReader === 'function') {
      const reader = body.getReader();
      const td = new TextDecoder('utf-8');
      try {
        for (;;) {
          scope.arm();
          const { value, done } = await reader.read();
          if (done) break;
          consume(td.decode(value, { stream: true }));
        }
        consume(td.decode());
      } finally {
        scope.disarm();
        try {
          reader.releaseLock();
        } catch (e) {
          // 读取被中断时锁可能已经释放，忽略
        }
      }
    } else {
      scope.arm();
      const text = await res.text();
      scope.disarm();
      consume(text);
    }

    if (mode === 'json' || !mode) {
      const parsed = util.safeJsonParse(jsonText || '');
      if (!parsed.ok) throw new ChatError({ kind: 'parse', detail: util.maskSecrets(jsonText.slice(0, 200)) });
      const r = providers.parseChatResponse(provider.type, parsed.value);
      if (r.error)
        throw new ChatError({ kind: 'stream', detail: errors.extractServerMessage(r.error, secretsOf(provider)) });
      if ((r.text || r.reasoning) && result.ttftMs === null) result.ttftMs = now() - t0;
      result.text += r.text;
      result.reasoning += r.reasoning;
      if (r.text && onDelta) onDelta({ type: 'text', text: r.text });
      result.usage = r.usage || result.usage;
      result.finishReason = r.finishReason || result.finishReason;
      result.model = r.model || result.model;
      if (result.streamed) result.fellBack = true;
      result.streamed = false;
    } else if (parser) parser.end();

    if (!result.text && !result.reasoning && invalid > 0) throw new ChatError({ kind: 'parse', detail: '' });
  }

  /**
   * 发送一次聊天请求。
   * @param {object} args
   * @param {object} args.provider 接口配置（带 key）
   * @param {string} args.model
   * @param {Array<{role: string, content: string}>} args.messages 已裁剪的上下文
   * @param {string} [args.system]
   * @param {object} [args.params]
   * @param {boolean} [args.stream] 覆盖接口的流式设置
   * @param {boolean} [args.allowEmpty] 允许空回复（测试连接用）
   * @param {AbortSignal} [args.signal] 用户停止
   * @param {(delta: {type: string, text: string}) => void} [args.onDelta]
   * @param {Function} [args.fetchImpl]
   * @param {() => number} [args.now]
   * @param {{setTimeout: Function, clearTimeout: Function}} [args.timers]
   * @param {() => boolean} [args.online]
   * @param {(url: string) => boolean} [args.isCspBlocked]
   * @returns {Promise<object>} {text, reasoning, usage, finishReason, model, ttftMs, totalMs, streamed, fellBack, stopped, warnings}
   * @throws {ChatError}
   */
  async function sendChat(args) {
    const provider = args.provider;
    const now = args.now || (() => Date.now());
    const fetchImpl = args.fetchImpl || defaultFetch();
    if (!provider || !providers.TYPES.includes(provider.type)) throw new ChatError({ kind: 'config', detail: 'type' });
    if (!args.model) throw new ChatError({ kind: 'config', detail: 'model' });
    const norm = providers.normalizeBaseUrl(provider.type, provider.baseUrl);
    if (norm.error) throw new ChatError({ kind: 'config', detail: 'baseUrl' });
    if (typeof args.online === 'function' && args.online() === false) throw new ChatError({ kind: 'offline' });

    const timeoutMs = Math.max(1, Number(provider.timeoutSec) || 60) * 1000;
    const scope = createAbortScope(args.signal, timeoutMs, args.timers);
    const t0 = now();
    const result = {
      text: '',
      reasoning: '',
      usage: null,
      finishReason: null,
      model: null,
      ttftMs: null,
      totalMs: 0,
      streamed: args.stream !== undefined ? !!args.stream : provider.stream !== false,
      fellBack: false,
      stopped: false,
      done: false,
      warnings: []
    };
    let attempt = {
      stream: result.streamed,
      streamUsage: provider.type === 'openai' && provider.streamUsage !== false
    };
    try {
      for (let tries = 0; tries < 3; tries++) {
        const req = providers.buildChatRequest({
          provider,
          model: args.model,
          messages: args.messages,
          system: args.system,
          params: args.params,
          stream: attempt.stream,
          streamUsage: attempt.streamUsage
        });
        result.warnings = req.warnings;
        result.streamed = attempt.stream;
        let res;
        scope.arm();
        try {
          res = await fetchImpl(req.url, requestInit(req, scope));
        } catch (e) {
          throw fetchFailure(e, scope, args, req.url);
        } finally {
          scope.disarm();
        }
        if (!res.ok) {
          const detail = errors.extractServerMessage(await readErrorBody(res), secretsOf(provider));
          if ((res.status === 400 || res.status === 422) && attempt.stream && tries < 2) {
            if (attempt.streamUsage && errors.rejectsStreamOptions(detail)) {
              attempt = { stream: true, streamUsage: false };
              result.fellBack = true;
              continue;
            }
            if (errors.rejectsStream(detail)) {
              attempt = { stream: false, streamUsage: false };
              result.fellBack = true;
              continue;
            }
          }
          throw new ChatError(errors.classifyHttp(res.status, detail));
        }
        try {
          await readResponse(res, { provider, scope, result, now, t0, onDelta: args.onDelta });
        } catch (e) {
          if (e instanceof ChatError) throw e;
          if (scope.userAborted) {
            result.stopped = true;
            break;
          }
          if (scope.timedOut)
            throw new ChatError({ kind: 'timeout', partial: { text: result.text, reasoning: result.reasoning } });
          const info = errors.classifyFetchError(e, { online: args.online ? args.online() : undefined });
          info.partial = { text: result.text, reasoning: result.reasoning };
          info.detail = util.maskSecrets(info.detail, secretsOf(provider));
          throw new ChatError(info);
        }
        if (scope.userAborted) result.stopped = true;
        break;
      }
    } catch (e) {
      if (e instanceof ChatError && e.kind === 'aborted') {
        result.stopped = true;
      } else {
        scope.abort();
        if (e instanceof ChatError && e.partial === null && (result.text || result.reasoning))
          e.partial = { text: result.text, reasoning: result.reasoning };
        throw e;
      }
    } finally {
      scope.dispose();
      result.totalMs = now() - t0;
    }
    if (!result.stopped && !args.allowEmpty && !result.text && !result.reasoning)
      throw new ChatError({ kind: 'empty', detail: result.finishReason || '' });
    return result;
  }

  /**
   * 获取模型列表。
   * @returns {Promise<string[]>}
   * @throws {ChatError}
   */
  async function fetchModels(args) {
    const provider = args.provider;
    const fetchImpl = args.fetchImpl || defaultFetch();
    const norm = providers.normalizeBaseUrl(provider.type, provider.baseUrl);
    if (norm.error) throw new ChatError({ kind: 'config', detail: 'baseUrl' });
    if (typeof args.online === 'function' && args.online() === false) throw new ChatError({ kind: 'offline' });
    const req = providers.buildModelsRequest(provider);
    const scope = createAbortScope(args.signal, Math.max(1, Number(provider.timeoutSec) || 60) * 1000, args.timers);
    try {
      scope.arm();
      let res;
      try {
        res = await fetchImpl(req.url, requestInit(req, scope));
      } catch (e) {
        throw fetchFailure(e, scope, args, req.url);
      }
      if (!res.ok) {
        const detail = errors.extractServerMessage(await readErrorBody(res), secretsOf(provider));
        throw new ChatError(errors.classifyHttp(res.status, detail));
      }
      let text;
      try {
        text = await res.text();
      } catch (e) {
        throw fetchFailure(e, scope, args, req.url);
      }
      const parsed = util.safeJsonParse(text);
      if (!parsed.ok) throw new ChatError({ kind: 'parse', detail: '' });
      return providers.parseModelsResponse(provider.type, parsed.value);
    } finally {
      scope.dispose();
    }
  }

  /** 这些错误说明 /models 接口本身不可用，值得再用一次极小的聊天请求确认 */
  const INCONCLUSIVE = ['not_found', 'bad_request', 'parse', 'server', 'unknown'];

  /**
   * 测试连接：先免费地请求模型列表；列表不可用、或配置的模型不在列表里时，
   * 再用第一个模型发一次极小的请求（max tokens 16、非流式、内容 ping）。
   * @returns {Promise<{ok: true, method: 'models'|'chat', ms: number, count: number|null, missing: string[], model?: string}>}
   * @throws {ChatError}
   */
  async function testConnection(args) {
    const provider = args.provider;
    const now = args.now || (() => Date.now());
    const t0 = now();
    let list = null;
    let listError = null;
    try {
      list = await fetchModels(args);
    } catch (e) {
      listError = e;
      if (!(e instanceof ChatError) || !INCONCLUSIVE.includes(e.kind)) throw e;
    }
    const configured = provider.models || [];
    const missing = list ? configured.filter((m) => !list.includes(m)) : [];
    if (list && (!configured.length || !missing.length))
      return { ok: true, method: 'models', ms: now() - t0, count: list.length, missing: [] };
    if (!configured.length) throw listError || new ChatError({ kind: 'config', detail: 'model' });
    const model = missing.length ? missing[0] : configured[0];
    await sendChat(
      Object.assign({}, args, {
        model,
        messages: [{ role: 'user', content: 'ping' }],
        system: '',
        params: { maxTokens: 16 },
        stream: false,
        allowEmpty: true,
        onDelta: null
      })
    );
    return {
      ok: true,
      method: 'chat',
      ms: now() - t0,
      count: list ? list.length : null,
      missing: list ? missing.slice(1) : [],
      model
    };
  }

  return { sendChat, fetchModels, testConnection, createAbortScope };
});
