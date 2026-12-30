/**
 * 生成调度：为一条助手消息选择演示模型或真实接口，流式写入内容，记录耗时 / 首字 / 用量，处理停止和错误。
 * 聊天和并排对比共用；每个任务用一个键（chat:<会话ID>、cmp:<对比ID>:<栏ID>）登记，便于单独或批量停止。
 */
(function (root) {
  'use strict';
  const AIWB = root.AIWB;
  const core = root.AIWBCore;
  const { util, client, demo: D, tokens: T, errors, providers: P } = core;

  const running = new Map();

  function secretsOf(provider) {
    const list = [];
    if (provider && provider.key) list.push(provider.key);
    ((provider && provider.headers) || []).forEach((h) => {
      if (P.isSensitiveHeader(h.name) && h.value) list.push(h.value);
    });
    return list;
  }

  /**
   * 生成一条回复。
   * @param {object} job
   * @param {string} job.key 任务键
   * @param {string} job.modelKey 模型键
   * @param {object[]} job.history 这条回复之前的全部消息
   * @param {object} job.msg 助手消息对象（会被原地更新）
   * @param {object} job.entity 会话或对比（取系统提示词、上下文限制）
   * @param {object} job.params 参数（temperature 等，空值 = 默认）
   * @param {number} [job.variant] 重新生成时换一段演示回复
   * @param {(msg: object) => void} [job.onStart] 任务登记完成（可以显示「停止」按钮）后调用
   * @param {(msg: object) => void} [job.onUpdate] 每收到一段内容调用
   * @returns {Promise<object>} 更新后的 msg
   */
  async function generate(job) {
    const app = AIWB.app;
    const msg = job.msg;
    const resolved = app.resolveModel(job.modelKey);
    const system = app.systemPromptOf(job.entity);
    msg.status = 'streaming';
    msg.content = '';
    msg.reasoning = '';
    msg.error = null;
    msg.stats = null;
    msg.demo = !!resolved && resolved.kind === 'demo';
    msg.systemPrompt = system;
    msg.params = P.mergeParams(resolved && resolved.provider ? resolved.provider.params : null, job.params);
    const ref = P.parseModelRefKey(job.modelKey) || { providerId: '', model: '' };
    msg.model = {
      providerId: ref.providerId,
      providerName: resolved && resolved.provider ? resolved.provider.name : '',
      model: ref.model,
      type: resolved && resolved.provider ? resolved.provider.type : resolved ? 'demo' : ''
    };
    if (!resolved) {
      msg.status = 'error';
      msg.error = { kind: 'config', status: 0, detail: '' };
      return msg;
    }
    const ctx = T.selectContext(job.history, {
      limit: job.entity.contextLimit,
      tokenLimit: job.entity.contextTokenLimit,
      system
    });
    const controller = new AbortController();
    running.set(job.key, { controller, startedAt: Date.now() });
    if (job.onStart) job.onStart(msg);
    const t0 = Date.now();
    const onDelta = (d) => {
      if (d.type === 'text') msg.content += d.text;
      else if (d.type === 'reasoning') msg.reasoning += d.text;
      if (job.onUpdate) job.onUpdate(msg);
    };
    try {
      let r;
      if (resolved.kind === 'demo') {
        r = await D.streamDemo({
          modelId: resolved.model,
          messages: ctx.messages,
          system,
          lang: AIWB.i18n.getLang(),
          variant: job.variant,
          signal: controller.signal,
          onDelta
        });
      } else {
        r = await client.sendChat({
          provider: resolved.provider,
          model: resolved.model,
          messages: ctx.messages,
          system,
          params: job.params,
          signal: controller.signal,
          onDelta,
          online: () => !(root.navigator && root.navigator.onLine === false),
          isCspBlocked: app.isCspBlocked
        });
      }
      msg.content = r.text;
      msg.reasoning = r.reasoning || '';
      msg.status = r.stopped ? 'stopped' : 'done';
      let usage = r.usage;
      let estimated = !!r.usageEstimated;
      if (!usage) {
        usage = { input: ctx.tokens, output: T.estimateTokens(r.text) + T.estimateTokens(r.reasoning || '') };
        usage.total = usage.input + usage.output;
        estimated = true;
      }
      msg.stats = {
        ttftMs: r.ttftMs,
        totalMs: r.totalMs,
        chars: util.countChars(r.text),
        usage,
        usageEstimated: estimated,
        finishReason: r.finishReason || null,
        streamed: r.streamed !== false,
        fellBack: !!r.fellBack
      };
      msg.warnings = r.warnings || [];
    } catch (e) {
      const secrets = secretsOf(resolved.provider);
      const ce =
        e instanceof errors.ChatError
          ? e
          : new errors.ChatError({ kind: 'unknown', detail: util.maskSecrets(String((e && e.message) || e), secrets) });
      if (ce.partial) {
        msg.content = ce.partial.text || msg.content;
        msg.reasoning = ce.partial.reasoning || msg.reasoning;
      }
      msg.status = 'error';
      msg.error = { kind: ce.kind, status: ce.status || 0, detail: util.maskSecrets(ce.detail || '', secrets) };
      msg.stats = {
        ttftMs: null,
        totalMs: Date.now() - t0,
        chars: util.countChars(msg.content),
        usage: null,
        usageEstimated: false,
        finishReason: null,
        streamed: true,
        fellBack: false
      };
    } finally {
      running.delete(job.key);
    }
    return msg;
  }

  function stop(key) {
    const r = running.get(key);
    if (!r) return false;
    r.controller.abort();
    return true;
  }

  function stopPrefix(prefix) {
    let n = 0;
    running.forEach((r, k) => {
      if (k.indexOf(prefix) === 0) {
        r.controller.abort();
        n++;
      }
    });
    return n;
  }

  function isRunning(key) {
    return running.has(key);
  }

  function anyRunning(prefix) {
    for (const k of running.keys()) if (k.indexOf(prefix) === 0) return true;
    return false;
  }

  AIWB.runner = { generate, stop, stopPrefix, isRunning, anyRunning, count: () => running.size };
})(typeof self !== 'undefined' ? self : this);
