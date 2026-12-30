/**
 * 数据结构、版本迁移、备份导入导出校验、密钥拆分。纯逻辑，不直接读写浏览器存储。
 *
 * 存储布局（由 js/ui/persist.js 负责读写）：
 * - localStorage `aiwb.prefs`：主题、语言等界面偏好（很小，启动时同步读取，避免主题闪烁）
 * - localStorage `aiwb.settings`：接口配置（不含 Key）、提示词预设、默认参数
 * - localStorage / sessionStorage `aiwb.secrets`：Key 和敏感请求头；按每个接口的「Key 保存方式」分开存
 * - IndexedDB `ai-chat-workbench` / records：会话（conv:<id>）和对比记录（cmp:<id>），每条一个键
 *
 * 所有结构都带版本号 v（当前 SCHEMA_VERSION）。v0 指没有版本号的数据：早期手写的配置文件、
 * 别的工具导出后手工改过的数据等；migrate* 函数把它们规范成当前版本。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./util.js'), require('./providers.js'));
  else {
    const ns = (root.AIWBCore = root.AIWBCore || {});
    ns.storage = factory(ns.util, ns.providers);
  }
})(typeof self !== 'undefined' ? self : this, function (util, providers) {
  'use strict';

  const SCHEMA_VERSION = 1;
  const BACKUP_KIND = 'ai-chat-workbench-backup';
  const CONFIG_KIND = 'ai-chat-workbench-config';
  const BUILTIN_PRESETS = ['general', 'translator', 'coder', 'writer', 'summarizer'];
  const MAX_CONTENT = 2 * 1024 * 1024; // 单条消息最多保留 2MB 文字
  const MAX_MESSAGES = 5000;
  const MAX_COLUMNS = 4;

  /** 结构版本不兼容（来自更新版本的数据） */
  class SchemaError extends Error {
    constructor(code, version) {
      super(code);
      this.name = 'SchemaError';
      this.code = code;
      this.version = version;
    }
  }

  const isObj = util.isPlainObject;
  const str = (v, max) => {
    const s = typeof v === 'string' ? v : v == null ? '' : String(v);
    return max ? s.slice(0, max) : s;
  };
  const numOr = (v, fallback) => (typeof v === 'number' && isFinite(v) ? v : fallback);

  function numOrNull(v, min, max) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    if (!isFinite(n)) return null;
    return util.clamp(n, min, max);
  }

  function intOr(v, min, max, fallback) {
    const n = Number(v);
    if (v === null || v === undefined || v === '' || !isFinite(n)) return fallback;
    return util.clamp(Math.round(n), min, max);
  }

  function defaultPrefs() {
    return { v: SCHEMA_VERSION, theme: 'system', lang: 'zh-CN', sidebarTab: 'chats' };
  }

  function normalizePrefs(raw) {
    const p = isObj(raw) ? raw : {};
    return {
      v: SCHEMA_VERSION,
      theme: ['system', 'light', 'dark'].includes(p.theme) ? p.theme : 'system',
      lang: p.lang === 'en' ? 'en' : 'zh-CN',
      sidebarTab: p.sidebarTab === 'compares' ? 'compares' : 'chats'
    };
  }

  /** 内置提示词预设：名称和内容从语言包取（builtin 字段），用户改过后变成自定义内容 */
  function defaultPresets() {
    return BUILTIN_PRESETS.map((key) => ({ id: 'preset-' + key, builtin: key, name: '', content: '' }));
  }

  function defaultSettings() {
    return {
      v: SCHEMA_VERSION,
      providers: [],
      presets: defaultPresets(),
      defaults: { modelKey: '', presetId: 'preset-general', contextLimit: 20, contextTokenLimit: 0 },
      ui: { title: '', showDemoModels: true }
    };
  }

  function normalizeModels(v) {
    let list = [];
    if (Array.isArray(v)) list = v;
    else if (typeof v === 'string') list = v.split(/[\n,，]/);
    const out = [];
    list.forEach((m) => {
      const s = str(typeof m === 'object' && m ? m.id || m.name : m, 200).trim();
      if (s && !out.includes(s)) out.push(s);
    });
    return out.slice(0, 200);
  }

  function normalizeHeaders(v) {
    let list = [];
    if (Array.isArray(v)) list = v;
    else if (isObj(v)) list = Object.keys(v).map((name) => ({ name, value: v[name] }));
    return list
      .filter((h) => isObj(h) && str(h.name).trim())
      .slice(0, 20)
      .map((h) => ({ name: str(h.name, 100).trim(), value: str(h.value, 4000) }));
  }

  function normalizeParams(v) {
    const p = isObj(v) ? v : {};
    return {
      temperature: numOrNull(p.temperature, 0, 2),
      topP: numOrNull(p.topP !== undefined ? p.topP : p.top_p, 0, 1),
      maxTokens: (() => {
        const raw = p.maxTokens !== undefined ? p.maxTokens : p.max_tokens;
        const n = numOrNull(raw, 1, 2000000);
        return n == null ? null : Math.round(n);
      })()
    };
  }

  /**
   * 规范化一个接口配置。兼容 v0 写法：baseURL / base_url、apiKey / api_key、逗号分隔的 models。
   * 返回对象可能带 key 字段（导入配置文件时），保存前要用 splitSecrets 拆出去。
   * @param {object} p
   * @param {number} [now]
   * @returns {object|null}
   */
  function normalizeProvider(p, now) {
    if (!isObj(p)) return null;
    const t = now || Date.now();
    const type = providers.TYPES.includes(p.type) ? p.type : 'openai';
    const out = {
      id: str(p.id, 80).trim() || util.uid('p'),
      name: str(p.name, 60).trim() || 'API',
      type,
      baseUrl: str(p.baseUrl !== undefined ? p.baseUrl : p.baseURL !== undefined ? p.baseURL : p.base_url, 500).trim(),
      models: normalizeModels(p.models),
      enabled: p.enabled !== false,
      keyPersist: p.keyPersist === 'session' ? 'session' : 'local',
      headers: normalizeHeaders(p.headers),
      timeoutSec: intOr(p.timeoutSec, 5, 600, 60),
      params: normalizeParams(p.params),
      stream: p.stream !== false,
      streamUsage: p.streamUsage !== false,
      maxTokensField: p.maxTokensField === 'max_completion_tokens' ? 'max_completion_tokens' : 'max_tokens',
      anthropicVersion: str(p.anthropicVersion, 40).trim() || providers.ANTHROPIC_DEFAULT_VERSION,
      authScheme: p.authScheme === 'bearer' ? 'bearer' : 'x-api-key',
      templateId: str(p.templateId, 40),
      createdAt: numOr(p.createdAt, t),
      updatedAt: numOr(p.updatedAt, t)
    };
    const key = p.key !== undefined ? p.key : p.apiKey !== undefined ? p.apiKey : p.api_key;
    if (typeof key === 'string' && key.trim()) out.key = key.trim();
    return out;
  }

  function normalizePreset(p) {
    if (!isObj(p)) return null;
    const builtin = BUILTIN_PRESETS.includes(p.builtin) ? p.builtin : '';
    const name = str(p.name, 60).trim();
    const content = str(p.content, 20000);
    if (!builtin && !name) return null;
    return { id: str(p.id, 80).trim() || util.uid('preset'), builtin, name, content };
  }

  function normalizeSettings(raw) {
    const s = isObj(raw) ? raw : {};
    const base = defaultSettings();
    const seen = new Set();
    const provs = (Array.isArray(s.providers) ? s.providers : [])
      .map((p) => normalizeProvider(p))
      .filter((p) => p && !seen.has(p.id) && seen.add(p.id));
    let presets = Array.isArray(s.presets) ? s.presets.map(normalizePreset).filter(Boolean) : base.presets;
    const presetIds = new Set();
    presets = presets.filter((p) => !presetIds.has(p.id) && presetIds.add(p.id));
    const d = isObj(s.defaults) ? s.defaults : {};
    const ui = isObj(s.ui) ? s.ui : {};
    return {
      v: SCHEMA_VERSION,
      providers: provs,
      presets,
      defaults: {
        modelKey: str(d.modelKey, 300),
        presetId: d.presetId === '' ? '' : str(d.presetId, 80) || base.defaults.presetId,
        contextLimit: intOr(d.contextLimit, 0, 500, base.defaults.contextLimit),
        contextTokenLimit: intOr(d.contextTokenLimit, 0, 2000000, 0)
      },
      ui: { title: str(ui.title, 40).trim(), showDemoModels: ui.showDemoModels !== false }
    };
  }

  /** v0 → v1：没有版本号的早期 / 手写数据 */
  function settingsV0toV1(s) {
    const out = Object.assign({}, s);
    if (!isObj(out.defaults)) out.defaults = {};
    if (typeof s.defaultModel === 'string' && !out.defaults.modelKey) out.defaults.modelKey = s.defaultModel;
    if (s.title && !isObj(out.ui)) out.ui = { title: s.title };
    out.v = 1;
    return out;
  }

  /**
   * 迁移设置数据到当前版本。
   * @param {*} raw 读到的原始数据（已 JSON.parse）
   * @returns {{value: object, from: number, migrated: boolean}}
   * @throws {SchemaError} code = 'invalid'（不是对象）| 'future'（来自更新的版本）
   */
  function migrateSettings(raw) {
    if (!isObj(raw)) throw new SchemaError('invalid', null);
    const from = typeof raw.v === 'number' ? raw.v : 0;
    if (from > SCHEMA_VERSION) throw new SchemaError('future', from);
    let s = util.clone(raw);
    if (from < 1) s = settingsV0toV1(s);
    return { value: normalizeSettings(s), from, migrated: from !== SCHEMA_VERSION };
  }

  /**
   * 迁移界面偏好。偏好坏了不要紧，直接用默认值。
   */
  function migratePrefs(raw) {
    if (!isObj(raw)) return defaultPrefs();
    if (typeof raw.v === 'number' && raw.v > SCHEMA_VERSION) return defaultPrefs();
    return normalizePrefs(raw);
  }

  function normalizeUsage(u) {
    if (!isObj(u)) return null;
    const pick = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.round(v) : null);
    const out = { input: pick(u.input), output: pick(u.output), total: pick(u.total) };
    return out.input == null && out.output == null && out.total == null ? null : out;
  }

  function normalizeStats(s) {
    if (!isObj(s)) return null;
    const pick = (v) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : null);
    return {
      ttftMs: pick(s.ttftMs),
      totalMs: pick(s.totalMs),
      chars: pick(s.chars),
      usage: normalizeUsage(s.usage),
      usageEstimated: !!s.usageEstimated,
      finishReason: str(s.finishReason, 40) || null,
      streamed: s.streamed !== false,
      fellBack: !!s.fellBack
    };
  }

  /**
   * 规范化一条消息。保存时还在生成中的消息（页面被关掉）标记为「已中断」。
   * @returns {object|null}
   */
  function normalizeMessage(m, now) {
    if (!isObj(m) || (m.role !== 'user' && m.role !== 'assistant')) return null;
    const t = now || Date.now();
    const out = {
      id: str(m.id, 80) || util.uid('m'),
      role: m.role,
      content: str(m.content, MAX_CONTENT),
      createdAt: numOr(m.createdAt, t)
    };
    if (m.role === 'assistant') {
      let status = ['done', 'stopped', 'error', 'streaming'].includes(m.status) ? m.status : 'done';
      if (status === 'streaming') {
        status = 'stopped';
        out.interrupted = true;
      } else if (m.interrupted) out.interrupted = true;
      out.status = status;
      out.reasoning = str(m.reasoning, MAX_CONTENT);
      const model = isObj(m.model) ? m.model : null;
      out.model = model
        ? {
            providerId: str(model.providerId, 80),
            providerName: str(model.providerName, 60),
            model: str(model.model, 200),
            type: str(model.type, 20)
          }
        : null;
      out.params = isObj(m.params) ? normalizeParams(m.params) : null;
      out.stats = normalizeStats(m.stats);
      out.error = isObj(m.error)
        ? {
            kind: str(m.error.kind, 30) || 'unknown',
            status: numOr(m.error.status, 0),
            detail: str(m.error.detail, 500)
          }
        : null;
      out.demo = !!m.demo;
      if (typeof m.systemPrompt === 'string' && m.systemPrompt) out.systemPrompt = str(m.systemPrompt, 20000);
    } else if (m.edited) out.edited = true;
    return out;
  }

  function normalizeMessages(list, now) {
    return (Array.isArray(list) ? list : [])
      .slice(-MAX_MESSAGES)
      .map((m) => normalizeMessage(m, now))
      .filter(Boolean);
  }

  /**
   * 校验并规范化一个会话。
   * @returns {{ok: boolean, value?: object, error?: string}}
   */
  /** 记录来自更新版本的工作台：读不懂新字段，不能按当前版本规范化后再写回去（会丢字段） */
  function isFutureRecord(c) {
    return typeof c.v === 'number' && c.v > SCHEMA_VERSION;
  }

  function normalizeConversation(c, now) {
    if (!isObj(c)) return { ok: false, error: 'notObject' };
    if (isFutureRecord(c)) return { ok: false, error: 'future' };
    if (typeof c.id !== 'string' || !c.id) return { ok: false, error: 'noId' };
    if (c.messages !== undefined && !Array.isArray(c.messages)) return { ok: false, error: 'badMessages' };
    const t = now || Date.now();
    return {
      ok: true,
      value: {
        v: SCHEMA_VERSION,
        id: str(c.id, 80),
        title: str(c.title, 120),
        pinned: !!c.pinned,
        createdAt: numOr(c.createdAt, t),
        updatedAt: numOr(c.updatedAt, numOr(c.createdAt, t)),
        modelKey: str(c.modelKey, 300),
        params: normalizeParams(c.params),
        presetId: c.presetId === undefined ? 'preset-general' : str(c.presetId, 80),
        systemPrompt: str(c.systemPrompt, 20000),
        contextLimit: intOr(c.contextLimit, 0, 500, 20),
        contextTokenLimit: intOr(c.contextTokenLimit, 0, 2000000, 0),
        messages: normalizeMessages(c.messages, t)
      }
    };
  }

  /**
   * 校验并规范化一条对比记录：1~4 栏，每栏有自己的模型、参数、消息、评分。
   * @returns {{ok: boolean, value?: object, error?: string}}
   */
  function normalizeCompare(c, now) {
    if (!isObj(c)) return { ok: false, error: 'notObject' };
    if (isFutureRecord(c)) return { ok: false, error: 'future' };
    if (typeof c.id !== 'string' || !c.id) return { ok: false, error: 'noId' };
    if (!Array.isArray(c.columns) || !c.columns.length) return { ok: false, error: 'noColumns' };
    const t = now || Date.now();
    let bestSeen = false;
    const columns = c.columns
      .filter(isObj)
      .slice(0, MAX_COLUMNS)
      .map((col) => {
        const best = !!col.best && !bestSeen;
        if (best) bestSeen = true;
        return {
          id: str(col.id, 80) || util.uid('col'),
          modelKey: str(col.modelKey, 300),
          params: normalizeParams(col.params),
          messages: normalizeMessages(col.messages, t),
          rating: intOr(col.rating, 0, 5, 0),
          best,
          width: typeof col.width === 'number' && col.width > 0 && col.width < 10 ? col.width : 1
        };
      });
    if (!columns.length) return { ok: false, error: 'noColumns' };
    return {
      ok: true,
      value: {
        v: SCHEMA_VERSION,
        id: str(c.id, 80),
        title: str(c.title, 120),
        pinned: !!c.pinned,
        createdAt: numOr(c.createdAt, t),
        updatedAt: numOr(c.updatedAt, numOr(c.createdAt, t)),
        presetId: c.presetId === undefined ? 'preset-general' : str(c.presetId, 80),
        systemPrompt: str(c.systemPrompt, 20000),
        contextLimit: intOr(c.contextLimit, 0, 500, 20),
        columns
      }
    };
  }

  /**
   * 把运行时设置拆成「可明文保存的设置」和「密钥」两部分。
   * 设置里去掉 key，敏感请求头的值清空；密钥按接口 ID 存 {key, headers}。
   * @param {object} settings 运行时设置（接口对象上可能带 key）
   * @returns {{settings: object, secrets: Object<string, {key?: string, headers?: Object<string,string>}>}}
   */
  function splitSecrets(settings) {
    const s = util.clone(settings);
    const secrets = {};
    (s.providers || []).forEach((p) => {
      const entry = {};
      if (typeof p.key === 'string' && p.key) entry.key = p.key;
      delete p.key;
      (p.headers || []).forEach((h) => {
        if (providers.isSensitiveHeader(h.name) && h.value) {
          entry.headers = entry.headers || {};
          entry.headers[h.name] = h.value;
          h.value = '';
        }
      });
      if (entry.key || entry.headers) secrets[p.id] = entry;
    });
    return { settings: s, secrets };
  }

  /**
   * 把密钥合并回设置（splitSecrets 的逆操作），返回新对象。
   */
  function mergeSecrets(settings, secrets) {
    const s = util.clone(settings);
    const sec = isObj(secrets) ? secrets : {};
    (s.providers || []).forEach((p) => {
      const entry = sec[p.id];
      if (!isObj(entry)) return;
      if (typeof entry.key === 'string' && entry.key) p.key = entry.key;
      if (isObj(entry.headers)) {
        (p.headers || []).forEach((h) => {
          if (!h.value && typeof entry.headers[h.name] === 'string') h.value = entry.headers[h.name];
        });
      }
    });
    return s;
  }

  /**
   * 按每个接口的保存方式把密钥分成两份：local（localStorage）和 session（sessionStorage）。
   */
  function partitionSecrets(secrets, providerList) {
    const local = {};
    const session = {};
    (providerList || []).forEach((p) => {
      const entry = secrets && secrets[p.id];
      if (!entry) return;
      if (p.keyPersist === 'session') session[p.id] = entry;
      else local[p.id] = entry;
    });
    return { local, session };
  }

  /** 规范化密钥表（读存储、导入备份时用），丢掉格式不对的项 */
  function normalizeSecrets(raw) {
    const out = {};
    if (!isObj(raw)) return out;
    Object.keys(raw).forEach((id) => {
      const e = raw[id];
      if (!isObj(e)) return;
      const entry = {};
      if (typeof e.key === 'string' && e.key) entry.key = e.key;
      if (isObj(e.headers)) {
        const h = {};
        Object.keys(e.headers).forEach((name) => {
          if (typeof e.headers[name] === 'string') h[name] = e.headers[name];
        });
        if (Object.keys(h).length) entry.headers = h;
      }
      if (entry.key || entry.headers) out[str(id, 80)] = entry;
    });
    return out;
  }

  /** 示例配置里的占位 Key（your-api-key、sk-xxx、<...> 等）当作没填 */
  function isPlaceholderKey(k) {
    const s = String(k == null ? '' : k).trim();
    return (
      !s ||
      /^(?:your[-_ ].*|.*[<>{}].*|x{3,}.*|.*placeholder.*|.*example.*|changeme|todo|none|null|undefined|\*+|.*\.\.\..*|.*….*|sk-x+|填.*|在这里.*)$/i.test(
        s
      )
    );
  }

  /**
   * 生成 JSON 备份。默认不含任何 Key；includeKeys 为 true 时把密钥放进 data.secrets。
   * @param {object} args
   * @returns {object}
   */
  function buildBackup(args) {
    const split = splitSecrets(args.settings || defaultSettings());
    const data = {
      settings: split.settings,
      prefs: normalizePrefs(args.prefs),
      conversations: (args.conversations || []).map((c) => util.clone(c)),
      compares: (args.compares || []).map((c) => util.clone(c))
    };
    const allSecrets = Object.assign({}, normalizeSecrets(args.secrets), split.secrets);
    if (args.includeKeys && Object.keys(allSecrets).length) data.secrets = allSecrets;
    return {
      kind: BACKUP_KIND,
      schemaVersion: SCHEMA_VERSION,
      appVersion: args.appVersion || '',
      exportedAt: new Date(typeof args.now === 'number' ? args.now : Date.now()).toISOString(),
      includesKeys: !!(args.includeKeys && data.secrets),
      data
    };
  }

  /**
   * 校验备份文件。校验不过时不返回 data，调用方不能改动现有数据。
   * @param {*} obj 已解析的 JSON
   * @returns {{ok: boolean, errors: string[], warnings: string[], summary: object, data?: object}}
   */
  function validateBackup(obj) {
    const errors = [];
    const warnings = [];
    const summary = {
      providers: 0,
      presets: 0,
      conversations: 0,
      compares: 0,
      includesKeys: false,
      schemaVersion: null
    };
    if (!isObj(obj)) return { ok: false, errors: ['notObject'], warnings, summary };
    if (obj.kind !== BACKUP_KIND) {
      errors.push(obj.kind === CONFIG_KIND ? 'isConfigFile' : 'notBackup');
      return { ok: false, errors, warnings, summary };
    }
    const version = obj.schemaVersion;
    summary.schemaVersion = version;
    if (typeof version !== 'number' || version < 0) errors.push('badVersion');
    else if (version > SCHEMA_VERSION) errors.push('futureVersion');
    if (!isObj(obj.data)) errors.push('noData');
    if (errors.length) return { ok: false, errors, warnings, summary };

    const d = obj.data;
    let settings;
    try {
      settings = d.settings === undefined ? defaultSettings() : migrateSettings(d.settings).value;
    } catch (e) {
      return { ok: false, errors: ['badSettings'], warnings, summary };
    }
    if (d.conversations !== undefined && !Array.isArray(d.conversations)) errors.push('badConversations');
    if (d.compares !== undefined && !Array.isArray(d.compares)) errors.push('badCompares');
    if (errors.length) return { ok: false, errors, warnings, summary };

    const conversations = [];
    let skippedConv = 0;
    (d.conversations || []).forEach((c) => {
      const r = normalizeConversation(c);
      if (r.ok) conversations.push(r.value);
      else skippedConv++;
    });
    const compares = [];
    let skippedCmp = 0;
    (d.compares || []).forEach((c) => {
      const r = normalizeCompare(c);
      if (r.ok) compares.push(r.value);
      else skippedCmp++;
    });
    if (skippedConv) warnings.push('skippedConversations:' + skippedConv);
    if (skippedCmp) warnings.push('skippedCompares:' + skippedCmp);

    // 配置里不应该直接带 key：带了就拆出来，按「含 Key 的备份」处理
    const split = splitSecrets(settings);
    let secrets = {};
    if (obj.includesKeys) secrets = Object.assign(normalizeSecrets(d.secrets), split.secrets);
    else if (d.secrets !== undefined || Object.keys(split.secrets).length) warnings.push('ignoredSecrets');

    summary.providers = split.settings.providers.length;
    summary.presets = split.settings.presets.length;
    summary.conversations = conversations.length;
    summary.compares = compares.length;
    summary.includesKeys = Object.keys(secrets).length > 0;
    return {
      ok: true,
      errors,
      warnings,
      summary,
      data: { settings: split.settings, secrets, prefs: migratePrefs(d.prefs), conversations, compares }
    };
  }

  function byId(list) {
    const m = new Map();
    (list || []).forEach((x) => m.set(x.id, x));
    return m;
  }

  /**
   * 合并导入。
   * - replace：用备份整体替换；备份不含 Key 时，同 ID 接口保留本机已有的 Key；
   * - merge：接口、预设按 ID 合并（备份覆盖配置，Key 同上）；会话、对比按 ID 合并，保留更新时间更晚的那份。
   * 返回值里的 changed 是需要写入存储的记录：merge 时只有新增和被更新的记录。
   * 不能把备份里的全部记录都写进去，否则比本机旧、已经被丢弃的版本会覆盖存储里较新的那份，刷新后数据就变旧了。
   * @param {{settings: object, secrets: object, conversations: object[], compares: object[], prefs: object}} current
   * @param {{settings: object, secrets: object, conversations: object[], compares: object[], prefs: object}} incoming
   * @param {'merge'|'replace'} mode
   * @returns {{settings: object, secrets: object, conversations: object[], compares: object[], prefs: object,
   *   changed: {conversations: object[], compares: object[]}, stats: object}}
   */
  function mergeImport(current, incoming, mode) {
    const stats = { conversationsAdded: 0, conversationsUpdated: 0, comparesAdded: 0, comparesUpdated: 0 };
    const changed = { conversations: [], compares: [] };
    const keepSecrets = (provList) => {
      const out = {};
      provList.forEach((p) => {
        if (incoming.secrets && incoming.secrets[p.id]) out[p.id] = incoming.secrets[p.id];
        else if (current.secrets && current.secrets[p.id]) out[p.id] = current.secrets[p.id];
      });
      return out;
    };
    if (mode === 'replace') {
      const settings = util.clone(incoming.settings);
      return {
        settings,
        secrets: keepSecrets(settings.providers),
        conversations: incoming.conversations.slice(),
        compares: incoming.compares.slice(),
        prefs: incoming.prefs || current.prefs,
        changed: { conversations: incoming.conversations.slice(), compares: incoming.compares.slice() },
        stats: Object.assign(stats, {
          conversationsAdded: incoming.conversations.length,
          comparesAdded: incoming.compares.length
        })
      };
    }
    const settings = util.clone(current.settings);
    const provMap = byId(settings.providers);
    incoming.settings.providers.forEach((p) => provMap.set(p.id, util.clone(p)));
    settings.providers = Array.from(provMap.values());
    const presetMap = byId(settings.presets);
    incoming.settings.presets.forEach((p) => presetMap.set(p.id, util.clone(p)));
    settings.presets = Array.from(presetMap.values());

    const mergeRecords = (cur, inc, kind, addKey, updKey) => {
      const map = byId(cur);
      inc.forEach((r) => {
        const existing = map.get(r.id);
        if (!existing) {
          map.set(r.id, r);
          changed[kind].push(r);
          stats[addKey]++;
        } else if ((r.updatedAt || 0) > (existing.updatedAt || 0)) {
          map.set(r.id, r);
          changed[kind].push(r);
          stats[updKey]++;
        }
      });
      return Array.from(map.values());
    };
    return {
      settings,
      secrets: keepSecrets(settings.providers),
      conversations: mergeRecords(
        current.conversations,
        incoming.conversations,
        'conversations',
        'conversationsAdded',
        'conversationsUpdated'
      ),
      compares: mergeRecords(current.compares, incoming.compares, 'compares', 'comparesAdded', 'comparesUpdated'),
      prefs: current.prefs,
      changed,
      stats
    };
  }

  /**
   * 解析「配置文件」（config.example.json 的格式）：接口列表、提示词预设、界面名称、默认值。
   * 示例里的占位 Key 当作没填。接口一律生成新 ID，避免覆盖已有接口。
   * @param {*} obj 已解析的 JSON
   * @returns {{ok: boolean, errors: string[], providers: object[], presets: object[], ui: object|null, defaults: object|null}}
   */
  function parseConfigFile(obj) {
    const empty = { ok: false, errors: [], providers: [], presets: [], ui: null, defaults: null };
    if (!isObj(obj)) return Object.assign(empty, { errors: ['notObject'] });
    if (obj.kind === BACKUP_KIND) return Object.assign(empty, { errors: ['isBackup'] });
    if (obj.kind !== undefined && obj.kind !== CONFIG_KIND) return Object.assign(empty, { errors: ['notConfig'] });
    const version = obj.version === undefined ? 0 : obj.version;
    if (typeof version !== 'number' || version > SCHEMA_VERSION)
      return Object.assign(empty, { errors: ['futureVersion'] });
    if (!Array.isArray(obj.providers) && !Array.isArray(obj.presets) && !isObj(obj.ui))
      return Object.assign(empty, { errors: ['nothingToImport'] });
    const now = Date.now();
    const provs = (Array.isArray(obj.providers) ? obj.providers : [])
      .map((p) => {
        const n = normalizeProvider(Object.assign({}, p, { id: '' }), now);
        if (n && n.key && isPlaceholderKey(n.key)) delete n.key;
        if (n) n.headers = n.headers.filter((h) => !(providers.isSensitiveHeader(h.name) && isPlaceholderKey(h.value)));
        return n;
      })
      .filter(Boolean)
      .slice(0, 50);
    const presets = (Array.isArray(obj.presets) ? obj.presets : [])
      .map((p) => normalizePreset(Object.assign({}, p, { id: '', builtin: '' })))
      .filter(Boolean)
      .slice(0, 100);
    const ui = isObj(obj.ui) ? { title: str(obj.ui.title, 40).trim() } : null;
    const defaults = isObj(obj.defaults)
      ? {
          contextLimit: intOr(obj.defaults.contextLimit, 0, 500, 20),
          contextTokenLimit: intOr(obj.defaults.contextTokenLimit, 0, 2000000, 0)
        }
      : null;
    return { ok: true, errors: [], providers: provs, presets, ui, defaults };
  }

  /**
   * 导出为配置文件（方便分享接口设置）：不含 Key 和敏感请求头的值，不含 ID 与时间戳。
   */
  function buildConfigExport(settings) {
    const split = splitSecrets(settings);
    return {
      kind: CONFIG_KIND,
      version: SCHEMA_VERSION,
      providers: split.settings.providers.map((p) => ({
        name: p.name,
        type: p.type,
        baseUrl: p.baseUrl,
        key: '',
        keyPersist: p.keyPersist,
        models: p.models,
        headers: p.headers.filter((h) => !providers.isSensitiveHeader(h.name)),
        timeoutSec: p.timeoutSec,
        params: p.params,
        stream: p.stream,
        streamUsage: p.streamUsage,
        maxTokensField: p.maxTokensField,
        anthropicVersion: p.anthropicVersion,
        authScheme: p.authScheme,
        enabled: p.enabled
      })),
      presets: split.settings.presets.filter((p) => !p.builtin).map((p) => ({ name: p.name, content: p.content })),
      ui: { title: split.settings.ui.title },
      defaults: {
        contextLimit: split.settings.defaults.contextLimit,
        contextTokenLimit: split.settings.defaults.contextTokenLimit
      }
    };
  }

  return {
    SCHEMA_VERSION,
    BACKUP_KIND,
    CONFIG_KIND,
    BUILTIN_PRESETS,
    MAX_COLUMNS,
    SchemaError,
    defaultPrefs,
    defaultSettings,
    defaultPresets,
    normalizePrefs,
    normalizeSettings,
    normalizeProvider,
    normalizePreset,
    normalizeParams,
    normalizeMessage,
    normalizeConversation,
    normalizeCompare,
    normalizeSecrets,
    migrateSettings,
    migratePrefs,
    splitSecrets,
    mergeSecrets,
    partitionSecrets,
    isPlaceholderKey,
    buildBackup,
    validateBackup,
    mergeImport,
    parseConfigFile,
    buildConfigExport
  };
});
