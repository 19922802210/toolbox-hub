/**
 * 接口类型与模板：地址规范化、请求体构造、响应与流式事件解析。
 *
 * 支持三种接口类型：
 * - openai：OpenAI 兼容的 Chat Completions（POST {base}/chat/completions，GET {base}/models）
 * - anthropic：Anthropic Messages（POST {base}/v1/messages，GET {base}/v1/models）
 * - ollama：Ollama 原生接口（POST {base}/api/chat，NDJSON 流；GET {base}/api/tags）
 *
 * 模板里的地址和模型名来自各家官方公开文档，来源与核对日期见 docs/providers.md。
 * 模板一律不含 Key。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.AIWBCore = root.AIWBCore || {}).providers = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TYPES = ['openai', 'anthropic', 'ollama'];

  /** Anthropic 从这个 API 版本起移除了 temperature / top_p（官方 versioning 文档） */
  const ANTHROPIC_NO_SAMPLING_SINCE = '2026-10-21';
  const ANTHROPIC_DEFAULT_VERSION = '2023-06-01';
  const ANTHROPIC_DEFAULT_MAX_TOKENS = 4096;

  /**
   * 接口模板（不含 Key）。核对日期：2026-12-30。
   * nameKey 用于界面翻译；name 是专有名词或兜底显示名。
   */
  const TEMPLATES = [
    { id: 'openai-compatible', type: 'openai', nameKey: 'tpl.generic', name: 'OpenAI Compatible', baseUrl: '' },
    {
      id: 'openai',
      type: 'openai',
      name: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      models: [],
      maxTokensField: 'max_completion_tokens'
    },
    {
      id: 'anthropic',
      type: 'anthropic',
      name: 'Anthropic (Claude)',
      baseUrl: 'https://api.anthropic.com',
      models: ['claude-sonnet-5-6', 'claude-haiku-5-5'],
      anthropicVersion: '2026-10-21'
    },
    {
      id: 'deepseek',
      type: 'openai',
      name: 'DeepSeek',
      baseUrl: 'https://api.deepseek.com',
      models: ['deepseek-flash', 'deepseek-v4-pro']
    },
    {
      id: 'moonshot',
      type: 'openai',
      nameKey: 'tpl.moonshot',
      name: 'Moonshot (Kimi)',
      baseUrl: 'https://api.moonshot.cn/v1',
      models: ['kimi-k3.2-flash', 'kimi-k3.1-pro']
    },
    {
      id: 'zhipu',
      type: 'openai',
      nameKey: 'tpl.zhipu',
      name: 'Zhipu GLM',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      models: ['glm-5.4', 'glm-5.3-flash']
    },
    {
      id: 'dashscope',
      type: 'openai',
      nameKey: 'tpl.dashscope',
      name: 'Qwen (DashScope compatible mode)',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      models: ['qwen4-max']
    },
    {
      id: 'ollama',
      type: 'ollama',
      nameKey: 'tpl.ollama',
      name: 'Ollama (local)',
      baseUrl: 'http://localhost:11434',
      models: [],
      keyOptional: true
    },
    {
      id: 'lmstudio',
      type: 'openai',
      nameKey: 'tpl.lmstudio',
      name: 'LM Studio (local)',
      baseUrl: 'http://localhost:1234/v1',
      models: [],
      keyOptional: true
    }
  ];

  const HEADER_NAME_RE = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

  /** 名字里带这些词的请求头视为敏感：不导出、界面掩码、和 Key 存在一起 */
  const SENSITIVE_HEADER_RE = /key|token|auth|secret|password|passwd|cookie|session|signature|credential/i;

  function isSensitiveHeader(name) {
    return SENSITIVE_HEADER_RE.test(String(name || ''));
  }

  function getTemplate(id) {
    return TEMPLATES.find((t) => t.id === id) || null;
  }

  /**
   * 规范化 Base URL：去掉首尾空白和结尾斜杠，去掉误填的接口路径，给出提示。
   * @param {string} type 接口类型
   * @param {string} input 用户填写的地址
   * @returns {{url: string, error: string|null, warnings: string[]}}
   *   error 取值：'empty' | 'scheme' | 'invalid'；warnings 取值见代码
   */
  function normalizeBaseUrl(type, input) {
    const warnings = [];
    const raw = String(input == null ? '' : input).trim();
    if (!raw) return { url: '', error: 'empty', warnings };
    if (!/^https?:\/\//i.test(raw)) return { url: raw, error: 'scheme', warnings };
    let u;
    try {
      u = new URL(raw);
    } catch (e) {
      return { url: raw, error: 'invalid', warnings };
    }
    if (u.username || u.password) warnings.push('credentialsInUrl');
    let path = u.pathname.replace(/\/+$/, '');
    if (type === 'openai' && /\/chat\/completions$/i.test(path)) {
      path = path.replace(/\/chat\/completions$/i, '');
      warnings.push('strippedPath');
    } else if (type === 'anthropic' && /(\/v1)?\/messages$/i.test(path)) {
      path = path.replace(/\/messages$/i, '');
      warnings.push('strippedPath');
    } else if (type === 'ollama') {
      if (/\/api(\/chat|\/tags)?$/i.test(path)) {
        path = path.replace(/\/api(\/chat|\/tags)?$/i, '');
        warnings.push('strippedPath');
      }
      if (/\/v1$/i.test(path)) warnings.push('ollamaV1');
    }
    u.pathname = path || '/';
    u.hash = '';
    let url = u.toString();
    // URL 对象会给空路径补一个斜杠，这里去掉，保持「Base URL 不以斜杠结尾」
    if (!u.search) url = url.replace(/\/+$/, '');
    if (u.protocol === 'http:' && !isLocalHost(u.hostname)) warnings.push('httpRemote');
    return { url, error: null, warnings };
  }

  /** 页面 CSP 放行的本机 http 主机（CSP 不支持 IPv6 字面量，[::1] 不在其中） */
  function isLocalHost(hostname) {
    const h = String(hostname || '').toLowerCase();
    return h === 'localhost' || h === '127.0.0.1';
  }

  /** 在 Base URL 的路径后面拼接口路径，保留查询参数（例如某些服务要求的 api-version） */
  function joinPath(base, path) {
    const u = new URL(base);
    u.pathname = u.pathname.replace(/\/+$/, '') + path;
    return u.toString();
  }

  /**
   * 接口完整地址。
   * @param {object} provider
   * @param {'chat'|'models'} kind
   * @returns {string}
   */
  function endpoint(provider, kind) {
    const norm = normalizeBaseUrl(provider.type, provider.baseUrl);
    if (norm.error) throw new Error('invalid base url: ' + norm.error);
    const base = norm.url;
    if (provider.type === 'anthropic') {
      const hasV1 = /\/v1$/i.test(new URL(base).pathname);
      return joinPath(base, (hasV1 ? '' : '/v1') + (kind === 'chat' ? '/messages' : '/models'));
    }
    if (provider.type === 'ollama') return joinPath(base, kind === 'chat' ? '/api/chat' : '/api/tags');
    return joinPath(base, kind === 'chat' ? '/chat/completions' : '/models');
  }

  /** 去掉换行，防止请求头注入；fetch 遇到非法值会直接抛错 */
  function cleanHeaderValue(v) {
    return String(v == null ? '' : v)
      .replace(/[\r\n]+/g, ' ')
      .trim();
  }

  /**
   * 认证与自定义请求头。
   * @returns {{headers: Object<string,string>, warnings: string[]}}
   */
  function buildHeaders(provider, withBody) {
    const headers = {};
    const warnings = [];
    if (withBody) headers['Content-Type'] = 'application/json';
    const key = cleanHeaderValue(provider.key);
    if (provider.type === 'anthropic') {
      if (key) {
        if (provider.authScheme === 'bearer') headers.Authorization = 'Bearer ' + key;
        else headers['x-api-key'] = key;
      }
      headers['anthropic-version'] = cleanHeaderValue(provider.anthropicVersion) || ANTHROPIC_DEFAULT_VERSION;
      // Anthropic 要求浏览器直连时显式带上这个头，否则 CORS 预检会被拒绝
      headers['anthropic-dangerous-direct-browser-access'] = 'true';
    } else if (key) {
      headers.Authorization = 'Bearer ' + key;
    }
    (provider.headers || []).forEach((h) => {
      const name = String((h && h.name) || '').trim();
      if (!name) return;
      if (!HEADER_NAME_RE.test(name)) {
        warnings.push('badHeader:' + name);
        return;
      }
      if (/^content-type$/i.test(name)) return;
      const value = cleanHeaderValue(h.value);
      if (!value) return;
      headers[name] = value;
    });
    return { headers, warnings };
  }

  /** 会话参数覆盖接口默认参数；null / undefined / '' 表示「不发送，用服务商默认值」 */
  function mergeParams(base, override) {
    const out = { temperature: null, topP: null, maxTokens: null };
    [base, override].forEach((src) => {
      if (!src) return;
      ['temperature', 'topP', 'maxTokens'].forEach((k) => {
        const v = src[k];
        if (v !== null && v !== undefined && v !== '' && isFinite(Number(v))) out[k] = Number(v);
      });
    });
    return out;
  }

  function nonEmpty(m) {
    return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim();
  }

  /**
   * OpenAI 格式的消息数组（Ollama 原生接口同格式）。
   * @param {string} system 系统提示词
   * @param {Array<{role: string, content: string}>} messages
   */
  function toOpenAIMessages(system, messages) {
    const out = [];
    if (system && String(system).trim()) out.push({ role: 'system', content: String(system) });
    (messages || []).filter(nonEmpty).forEach((m) => out.push({ role: m.role, content: m.content }));
    return out;
  }

  /**
   * Anthropic 格式：系统提示词单独放；相邻同角色的消息合并；开头的 assistant 去掉。
   */
  function toAnthropicMessages(messages) {
    const out = [];
    (messages || []).filter(nonEmpty).forEach((m) => {
      const last = out[out.length - 1];
      if (last && last.role === m.role) last.content += '\n\n' + m.content;
      else out.push({ role: m.role, content: m.content });
    });
    while (out.length && out[0].role !== 'user') out.shift();
    return out;
  }

  /**
   * 构造聊天请求。
   * @param {object} args
   * @param {object} args.provider 接口配置（运行时带上 key）
   * @param {string} args.model 模型名
   * @param {Array<{role: string, content: string}>} args.messages 已裁剪好的上下文
   * @param {string} [args.system] 系统提示词
   * @param {object} [args.params] 会话参数 {temperature, topP, maxTokens}
   * @param {boolean} [args.stream] 是否流式
   * @param {boolean} [args.streamUsage] 流式时是否请求用量（仅 openai，默认取接口配置）
   * @returns {{url: string, method: string, headers: Object<string,string>, body: object, warnings: string[]}}
   */
  function buildChatRequest(args) {
    const p = args.provider;
    const stream = !!args.stream;
    const params = mergeParams(p.params, args.params);
    const { headers, warnings } = buildHeaders(p, true);
    let body;
    if (p.type === 'anthropic') {
      body = {
        model: args.model,
        max_tokens: params.maxTokens != null ? Math.max(1, Math.round(params.maxTokens)) : ANTHROPIC_DEFAULT_MAX_TOKENS,
        messages: toAnthropicMessages(args.messages)
      };
      if (args.system && String(args.system).trim()) body.system = String(args.system);
      const version = headers['anthropic-version'];
      const samplingRemoved = version >= ANTHROPIC_NO_SAMPLING_SINCE;
      if (params.temperature != null || params.topP != null) {
        if (samplingRemoved) warnings.push('anthropicSamplingRemoved');
        else {
          if (params.temperature != null) body.temperature = params.temperature;
          if (params.topP != null) body.top_p = params.topP;
        }
      }
      body.stream = stream;
    } else if (p.type === 'ollama') {
      body = { model: args.model, messages: toOpenAIMessages(args.system, args.messages), stream };
      const options = {};
      if (params.temperature != null) options.temperature = params.temperature;
      if (params.topP != null) options.top_p = params.topP;
      if (params.maxTokens != null) options.num_predict = Math.round(params.maxTokens);
      if (Object.keys(options).length) body.options = options;
    } else {
      body = { model: args.model, messages: toOpenAIMessages(args.system, args.messages), stream };
      const wantUsage = args.streamUsage !== undefined ? args.streamUsage : p.streamUsage !== false;
      if (stream && wantUsage) body.stream_options = { include_usage: true };
      if (params.temperature != null) body.temperature = params.temperature;
      if (params.topP != null) body.top_p = params.topP;
      if (params.maxTokens != null) {
        const field = p.maxTokensField === 'max_completion_tokens' ? 'max_completion_tokens' : 'max_tokens';
        body[field] = Math.round(params.maxTokens);
      }
    }
    return { url: endpoint(p, 'chat'), method: 'POST', headers, body, warnings };
  }

  /**
   * 构造「获取模型列表」请求。
   * @param {object} provider
   * @returns {{url: string, method: string, headers: Object<string,string>}}
   */
  function buildModelsRequest(provider) {
    const { headers } = buildHeaders(provider, false);
    return { url: endpoint(provider, 'models'), method: 'GET', headers };
  }

  /**
   * 解析模型列表响应，返回去重排序后的模型 ID。
   * @param {string} type
   * @param {*} json
   * @returns {string[]}
   */
  function parseModelsResponse(type, json) {
    let list = [];
    if (json && Array.isArray(json.data)) list = json.data;
    else if (json && Array.isArray(json.models)) list = json.models;
    else if (Array.isArray(json)) list = json;
    const ids = list
      .map((m) => (typeof m === 'string' ? m : m && (m.id || m.name || m.model)))
      .filter((s) => typeof s === 'string' && s.trim())
      .map((s) => s.trim());
    return Array.from(new Set(ids)).sort((a, b) => a.localeCompare(b));
  }

  function num(v) {
    return typeof v === 'number' && isFinite(v) ? v : null;
  }

  /**
   * 统一用量字段：{input, output, total}，没有任何数字时返回 null。
   * @param {string} type
   * @param {object} raw 接口返回的 usage（Ollama 传整个响应对象）
   */
  function normalizeUsage(type, raw) {
    if (!raw || typeof raw !== 'object') return null;
    let input;
    let output;
    let total = null;
    if (type === 'anthropic') {
      const base = num(raw.input_tokens);
      const cache = (num(raw.cache_creation_input_tokens) || 0) + (num(raw.cache_read_input_tokens) || 0);
      input = base != null ? base + cache : null;
      output = num(raw.output_tokens);
    } else if (type === 'ollama') {
      input = num(raw.prompt_eval_count);
      output = num(raw.eval_count);
    } else {
      input = num(raw.prompt_tokens);
      output = num(raw.completion_tokens);
      total = num(raw.total_tokens);
      if (input == null) input = num(raw.input_tokens);
      if (output == null) output = num(raw.output_tokens);
    }
    if (total == null && (input != null || output != null)) total = (input || 0) + (output || 0);
    if (input == null && output == null && total == null) return null;
    return { input, output, total };
  }

  /** content 可能是字符串，也可能是 [{type:'text', text}] 数组 */
  function textOf(content) {
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => (typeof part === 'string' ? part : part && typeof part.text === 'string' ? part.text : ''))
        .join('');
    }
    return '';
  }

  /**
   * 解析非流式（整段）响应。
   * @param {string} type
   * @param {object} json
   * @returns {{text: string, reasoning: string, usage: object|null, finishReason: string|null, model: string|null, error: *}}
   */
  function parseChatResponse(type, json) {
    const out = { text: '', reasoning: '', usage: null, finishReason: null, model: null, error: null };
    if (!json || typeof json !== 'object') return out;
    if (json.error) {
      out.error = json.error;
      return out;
    }
    out.model = typeof json.model === 'string' ? json.model : null;
    if (type === 'anthropic') {
      const blocks = Array.isArray(json.content) ? json.content : [];
      out.text = blocks
        .filter((b) => b && b.type === 'text')
        .map((b) => b.text || '')
        .join('');
      out.reasoning = blocks
        .filter((b) => b && b.type === 'thinking')
        .map((b) => b.thinking || '')
        .join('');
      out.usage = normalizeUsage('anthropic', json.usage);
      out.finishReason = json.stop_reason || null;
    } else if (type === 'ollama') {
      const m = json.message || {};
      out.text = textOf(m.content);
      out.reasoning = typeof m.thinking === 'string' ? m.thinking : '';
      out.usage = normalizeUsage('ollama', json);
      out.finishReason = json.done_reason || null;
    } else {
      const choice = Array.isArray(json.choices) ? json.choices[0] : null;
      if (choice) {
        const m = choice.message || {};
        out.text = textOf(m.content) || (typeof choice.text === 'string' ? choice.text : '');
        out.reasoning = m.reasoning_content || m.reasoning || '';
        if (typeof out.reasoning !== 'string') out.reasoning = '';
        out.finishReason = choice.finish_reason || null;
      }
      out.usage = normalizeUsage('openai', json.usage);
    }
    return out;
  }

  /**
   * 流式事件解码器：把 SSE 事件（openai / anthropic）或 NDJSON 对象（ollama）
   * 转成统一的增量：text / reasoning / usage / finish / model / done / error / invalid。
   * @param {string} type
   */
  function createStreamDecoder(type) {
    let anthropicUsage = null;

    function fromOpenAI(evt) {
      const deltas = [];
      const data = evt.data;
      if (data.trim() === '[DONE]') return [{ type: 'done' }];
      let obj;
      try {
        obj = JSON.parse(data);
      } catch (e) {
        return evt.type === 'error' ? [{ type: 'error', raw: data }] : [{ type: 'invalid', raw: data }];
      }
      if (evt.type === 'error' || (obj && obj.error)) return [{ type: 'error', raw: obj.error || obj }];
      if (obj && typeof obj.model === 'string') deltas.push({ type: 'model', model: obj.model });
      const choice = obj && Array.isArray(obj.choices) ? obj.choices[0] : null;
      if (choice) {
        const d = choice.delta || choice.message || {};
        const reasoning = d.reasoning_content || d.reasoning;
        if (typeof reasoning === 'string' && reasoning) deltas.push({ type: 'reasoning', text: reasoning });
        const text = textOf(d.content) || (typeof choice.text === 'string' ? choice.text : '');
        if (text) deltas.push({ type: 'text', text });
        if (choice.finish_reason) deltas.push({ type: 'finish', reason: choice.finish_reason });
      }
      if (obj && obj.usage) {
        const usage = normalizeUsage('openai', obj.usage);
        if (usage) deltas.push({ type: 'usage', usage });
      }
      return deltas;
    }

    function fromAnthropic(evt) {
      let obj;
      try {
        obj = JSON.parse(evt.data);
      } catch (e) {
        return evt.type === 'error' ? [{ type: 'error', raw: evt.data }] : [{ type: 'invalid', raw: evt.data }];
      }
      const kind = (obj && obj.type) || evt.type;
      const deltas = [];
      switch (kind) {
        case 'message_start': {
          const msg = obj.message || {};
          if (typeof msg.model === 'string') deltas.push({ type: 'model', model: msg.model });
          anthropicUsage = normalizeUsage('anthropic', msg.usage) || anthropicUsage;
          if (anthropicUsage) deltas.push({ type: 'usage', usage: anthropicUsage });
          break;
        }
        case 'content_block_start': {
          const b = obj.content_block || {};
          if (b.type === 'text' && b.text) deltas.push({ type: 'text', text: b.text });
          if (b.type === 'thinking' && b.thinking) deltas.push({ type: 'reasoning', text: b.thinking });
          break;
        }
        case 'content_block_delta': {
          const d = obj.delta || {};
          if (d.type === 'text_delta' && d.text) deltas.push({ type: 'text', text: d.text });
          else if (d.type === 'thinking_delta' && d.thinking) deltas.push({ type: 'reasoning', text: d.thinking });
          break;
        }
        case 'message_delta': {
          const d = obj.delta || {};
          if (d.stop_reason) deltas.push({ type: 'finish', reason: d.stop_reason });
          if (obj.usage) {
            // message_delta 里的用量是累计值；输入 token 一般只在 message_start 给出
            const u = obj.usage;
            const merged = {
              input_tokens: num(u.input_tokens) != null ? u.input_tokens : anthropicUsage && anthropicUsage.input,
              output_tokens: u.output_tokens
            };
            anthropicUsage = normalizeUsage('anthropic', merged) || anthropicUsage;
            if (anthropicUsage) deltas.push({ type: 'usage', usage: anthropicUsage });
          }
          break;
        }
        case 'message_stop':
          deltas.push({ type: 'done' });
          break;
        case 'error':
          deltas.push({ type: 'error', raw: obj.error || obj });
          break;
        default:
          // ping 和以后新增的事件类型：按官方建议忽略
          break;
      }
      return deltas;
    }

    function fromOllama(obj) {
      if (!obj || typeof obj !== 'object') return [{ type: 'invalid', raw: String(obj) }];
      if (obj.error) return [{ type: 'error', raw: obj.error }];
      const deltas = [];
      if (typeof obj.model === 'string') deltas.push({ type: 'model', model: obj.model });
      const m = obj.message || {};
      if (typeof m.thinking === 'string' && m.thinking) deltas.push({ type: 'reasoning', text: m.thinking });
      const text = textOf(m.content);
      if (text) deltas.push({ type: 'text', text });
      if (obj.done) {
        const usage = normalizeUsage('ollama', obj);
        if (usage) deltas.push({ type: 'usage', usage });
        deltas.push({ type: 'finish', reason: obj.done_reason || 'stop' });
        deltas.push({ type: 'done' });
      }
      return deltas;
    }

    return {
      /** 处理一个 SSE 事件 */
      pushEvent(evt) {
        return type === 'anthropic' ? fromAnthropic(evt) : fromOpenAI(evt);
      },
      /** 处理一个 NDJSON 对象（ollama） */
      pushObject(obj) {
        return fromOllama(obj);
      }
    };
  }

  /** 模型引用的字符串键：接口 ID + 模型名 */
  function modelRefKey(ref) {
    return ref ? ref.providerId + '::' + ref.model : '';
  }

  function parseModelRefKey(key) {
    const s = String(key || '');
    const idx = s.indexOf('::');
    if (idx <= 0) return null;
    return { providerId: s.slice(0, idx), model: s.slice(idx + 2) };
  }

  return {
    TYPES,
    TEMPLATES,
    ANTHROPIC_DEFAULT_VERSION,
    ANTHROPIC_NO_SAMPLING_SINCE,
    ANTHROPIC_DEFAULT_MAX_TOKENS,
    getTemplate,
    isSensitiveHeader,
    normalizeBaseUrl,
    endpoint,
    buildHeaders,
    mergeParams,
    toOpenAIMessages,
    toAnthropicMessages,
    buildChatRequest,
    buildModelsRequest,
    parseModelsResponse,
    parseChatResponse,
    normalizeUsage,
    createStreamDecoder,
    modelRefKey,
    parseModelRefKey
  };
});
