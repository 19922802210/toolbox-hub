/**
 * 聊天视图：消息列表（分段渲染 + 渲染缓存）、流式刷新、输入框、重新生成、编辑重发、复制、会话菜单与导出。
 */
(function (root) {
  'use strict';
  const AIWB = root.AIWB;
  const core = root.AIWBCore;
  const { util, tokens: T, markdown: MD, exporter: X } = core;
  const { $, esc, toast } = AIWB.dom;
  const icon = AIWB.icon;
  const t = (k, p) => AIWB.i18n.t(k, p);
  const app = () => AIWB.app;
  const act = AIWB.act;

  /** 长会话默认只渲染最后这么多条，其余点「显示更早的消息」再展开 */
  const WINDOW = 60;
  const mdCache = new Map();
  const expanded = new Set();
  const coarse = root.matchMedia ? root.matchMedia('(pointer: coarse)') : null;
  let editingId = null;
  let stick = true;
  const paintQueue = new Map();
  let paintPending = false;
  let ctxTimer = null;

  function mdOptions() {
    return {
      labels: { copy: t('chat.copy'), copyCode: t('chat.copyCode'), image: t('chat.image'), text: 'text' },
      copyIcon: icon('copy')
    };
  }

  function renderMd(text) {
    return MD.render(text, mdOptions());
  }

  /** 已完成的消息按内容哈希缓存渲染结果，切换会话、重绘列表时不用重新解析 */
  function cachedMd(msg) {
    const key = msg.id + '|' + AIWB.i18n.getLang();
    const h = util.hashString(msg.content);
    const c = mdCache.get(key);
    if (c && c.h === h) return c.html;
    const html = renderMd(msg.content);
    mdCache.set(key, { h, html });
    if (mdCache.size > 1000) mdCache.delete(mdCache.keys().next().value);
    return html;
  }

  function sel(id) {
    return '[data-msg="' + (root.CSS && root.CSS.escape ? root.CSS.escape(id) : id) + '"]';
  }

  function runKey(conv) {
    return 'chat:' + conv.id;
  }

  function lastIndex(list, pred) {
    for (let i = list.length - 1; i >= 0; i--) if (pred(list[i])) return i;
    return -1;
  }

  /* ---------- 消息 HTML（对比视图也复用） ---------- */

  function statsParts(m) {
    const s = m.stats;
    if (!s) return [];
    const parts = [];
    if (s.ttftMs != null) parts.push(t('chat.statTtft', { v: util.formatDuration(s.ttftMs) }));
    if (s.totalMs != null) parts.push(t('chat.statTotal', { v: util.formatDuration(s.totalMs) }));
    parts.push(t('chat.statChars', { n: util.formatNumber(s.chars != null ? s.chars : util.countChars(m.content)) }));
    if (s.usage) {
      const p = {
        in: s.usage.input != null ? util.formatNumber(s.usage.input) : '?',
        out: s.usage.output != null ? util.formatNumber(s.usage.output) : '?'
      };
      parts.push(t(s.usageEstimated ? 'chat.statUsageEst' : 'chat.statUsage', p));
    }
    return parts;
  }

  function errorHtml(m, retryAction) {
    if (m.status !== 'error' || !m.error) return '';
    const e = m.error;
    const prov = m.model ? app().providerById(m.model.providerId) : null;
    const local = e.kind === 'network' && !!prov && util.isLocalUrl(prov.baseUrl);
    const text = t(local ? 'err.networkLocal' : 'err.' + e.kind, { status: e.status || '—' });
    return (
      '<div class="msg-error" role="alert">' +
      icon('alert') +
      '<div class="msg-error-text"><strong>' +
      esc(text) +
      '</strong>' +
      (e.detail ? '<span class="err-detail">' + esc(t('err.detail', { detail: e.detail })) + '</span>' : '') +
      '</div>' +
      (retryAction
        ? '<button type="button" class="btn btn-sm" data-action="' +
          /* dynamic-action：retry-msg / retry-col */ retryAction +
          '" data-id="' +
          esc(m.id) +
          '">' +
          icon('refresh') +
          '<span>' +
          esc(t('chat.retry')) +
          '</span></button>'
        : '') +
      '</div>'
    );
  }

  function noteHtml(m) {
    if (m.status === 'stopped')
      return '<div class="msg-note">' + esc(t(m.interrupted ? 'chat.interrupted' : 'chat.stopped')) + '</div>';
    if (m.status === 'done' && m.stats && /^(length|max_tokens)$/.test(m.stats.finishReason || ''))
      return '<div class="msg-note">' + esc(t('chat.truncated')) + '</div>';
    return '';
  }

  function reasoningHtml(m) {
    if (!m.reasoning) return '';
    const open = m.status === 'streaming' && !m.content;
    return (
      '<details class="reasoning"' +
      (open ? ' open' : '') +
      '><summary>' +
      esc(t('chat.thinkingChars', { n: util.formatNumber(util.countChars(m.reasoning)) })) +
      '</summary><div class="md md-reasoning">' +
      renderMd(m.reasoning) +
      '</div></details>'
    );
  }

  /**
   * 助手消息主体（模型名、思考过程、正文、状态、统计），聊天和对比共用。
   * @param {object} m
   * @param {{showModel?: boolean, retryAction?: string}} opts
   */
  function assistantBodyHtml(m, opts) {
    const o = opts || {};
    const streaming = m.status === 'streaming';
    return (
      (o.showModel !== false
        ? '<div class="msg-head"><span class="msg-model">' +
          esc(app().modelLabelOf(m.model)) +
          '</span>' +
          (m.demo ? '<span class="tag tag-demo">' + esc(t('chat.demoBadge')) + '</span>' : '') +
          '</div>'
        : '') +
      reasoningHtml(m) +
      '<div class="md msg-content">' +
      (m.content ? (streaming ? renderMd(m.content) : cachedMd(m)) : '') +
      '</div>' +
      (streaming && !m.content && !m.reasoning
        ? '<div class="typing" role="status" aria-label="' + esc(t('chat.waiting')) + '"><i></i><i></i><i></i></div>'
        : '') +
      noteHtml(m) +
      errorHtml(m, o.retryAction)
    );
  }

  function userMsgHtml(m, canEdit) {
    if (editingId === m.id) {
      return (
        '<article class="msg msg-user is-editing" data-msg="' +
        esc(m.id) +
        '"><div class="msg-body"><label class="sr-only" for="edit-box">' +
        esc(t('chat.edit')) +
        '</label><textarea id="edit-box" class="input edit-box" rows="3">' +
        esc(m.content) +
        '</textarea><div class="edit-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="cancel-edit">' +
        esc(t('chat.editCancel')) +
        '</button><button type="button" class="btn btn-primary btn-sm" data-action="save-edit" data-id="' +
        esc(m.id) +
        '">' +
        esc(t('chat.editSave')) +
        '</button></div></div></article>'
      );
    }
    return (
      '<article class="msg msg-user" data-msg="' +
      esc(m.id) +
      '"><div class="msg-body"><div class="bubble">' +
      esc(m.content) +
      '</div><div class="msg-actions">' +
      (m.edited ? '<span class="msg-flag">' + esc(t('chat.edited')) + '</span>' : '') +
      '<button type="button" class="icon-btn icon-btn-sm" data-action="copy-msg" data-id="' +
      esc(m.id) +
      '" aria-label="' +
      esc(t('chat.copy')) +
      '" title="' +
      esc(t('chat.copy')) +
      '">' +
      icon('copy') +
      '</button>' +
      (canEdit
        ? '<button type="button" class="icon-btn icon-btn-sm" data-action="edit-msg" data-id="' +
          esc(m.id) +
          '" aria-label="' +
          esc(t('chat.edit')) +
          '" title="' +
          esc(t('chat.edit')) +
          '">' +
          icon('edit') +
          '</button>'
        : '') +
      '</div></div></article>'
    );
  }

  function assistantMsgHtml(m, canRegenerate) {
    const streaming = m.status === 'streaming';
    const stats = statsParts(m);
    return (
      '<article class="msg msg-assistant' +
      (m.status === 'error' ? ' is-error' : '') +
      '" data-msg="' +
      esc(m.id) +
      '"' +
      (streaming ? ' aria-busy="true"' : '') +
      '><div class="avatar" aria-hidden="true">' +
      icon('bot') +
      '</div><div class="msg-body">' +
      assistantBodyHtml(m, { retryAction: canRegenerate ? 'retry-msg' : '' }) +
      (streaming
        ? ''
        : '<div class="msg-meta"><span class="stats">' +
          stats.map((s) => '<span class="stat">' + esc(s) + '</span>').join('') +
          '</span><span class="msg-actions">' +
          (m.content
            ? '<button type="button" class="icon-btn icon-btn-sm" data-action="copy-msg" data-id="' +
              esc(m.id) +
              '" aria-label="' +
              esc(t('chat.copy')) +
              '" title="' +
              esc(t('chat.copy')) +
              '">' +
              icon('copy') +
              '</button>'
            : '') +
          (canRegenerate && m.status !== 'error'
            ? '<button type="button" class="icon-btn icon-btn-sm" data-action="regenerate" data-id="' +
              esc(m.id) +
              '" aria-label="' +
              esc(t('chat.regenerate')) +
              '" title="' +
              esc(t('chat.regenerate')) +
              '">' +
              icon('refresh') +
              '</button>'
            : '') +
          '</span></div>') +
      '</div></article>'
    );
  }

  function welcomeHtml() {
    // 顶部演示提示条还在时不重复显示
    const demo = app().isDemoMode() && app().state.demoBannerHidden;
    const sugg = [1, 2, 3, 4]
      .map((i) => {
        const text = t('chat.suggest' + i);
        return (
          '<button type="button" class="suggestion" data-action="use-suggestion" data-text="' +
          esc(text) +
          '"><span>' +
          esc(text) +
          '</span>' +
          icon('send') +
          '</button>'
        );
      })
      .join('');
    return (
      '<div class="welcome"><div class="welcome-mark" aria-hidden="true">' +
      icon('sparkle') +
      '</div><h2>' +
      esc(t('chat.welcomeTitle')) +
      '</h2><p class="welcome-text">' +
      esc(t('chat.welcomeText')) +
      '</p>' +
      (demo
        ? '<div class="welcome-demo">' +
          icon('info') +
          '<span>' +
          esc(t('chat.welcomeDemo')) +
          '</span><button type="button" class="btn btn-sm btn-primary" data-action="open-provider-settings">' +
          esc(t('chat.welcomeConfigure')) +
          '</button></div>'
        : '') +
      '<div class="suggestions" role="group" aria-label="' +
      esc(t('chat.suggestAria')) +
      '">' +
      sugg +
      '</div><button type="button" class="btn btn-ghost" data-action="new-compare">' +
      icon('columns') +
      '<span>' +
      esc(t('chat.welcomeCompare')) +
      '</span></button></div>'
    );
  }

  /* ---------- 视图骨架 ---------- */

  function shellHtml(conv) {
    return (
      '<section class="view view-chat" data-conv="' +
      esc(conv.id) +
      '" data-lang="' +
      esc(AIWB.i18n.getLang()) +
      '" aria-labelledby="chat-title"><div class="view-head"><div class="head-title"><h1 id="chat-title" class="title-text"></h1>' +
      '<button type="button" class="icon-btn icon-btn-sm" data-action="rename-current" aria-label="' +
      esc(t('chat.rename')) +
      '" title="' +
      esc(t('chat.rename')) +
      '">' +
      icon('edit') +
      '</button></div><div class="head-tools"><label class="select-chip" title="' +
      esc(t('chat.modelAria')) +
      '">' +
      icon('bot') +
      '<span class="sr-only">' +
      esc(t('chat.modelAria')) +
      '</span><select id="conv-model" data-change="set-conv-model"></select>' +
      icon('chevronDown', 'chev') +
      '</label><button type="button" class="chip" id="params-chip" data-action="open-params" aria-label="' +
      esc(t('chat.paramsAria')) +
      '">' +
      icon('sliders') +
      '<span class="chip-text"></span></button><button type="button" class="icon-btn" data-action="export-current-md" aria-label="' +
      esc(t('chat.exportMd')) +
      '" title="' +
      esc(t('chat.exportMd')) +
      '">' +
      icon('download') +
      '</button><button type="button" class="icon-btn" data-action="conv-menu-current" aria-haspopup="menu" aria-expanded="false" aria-label="' +
      esc(t('chat.more')) +
      '" title="' +
      esc(t('chat.more')) +
      '">' +
      icon('more') +
      '</button></div></div>' +
      '<div class="chat-scroll" id="chat-scroll"><div class="chat-inner"><div class="msg-list" id="msg-list" role="log" aria-label="' +
      esc(t('a11y.messages')) +
      '"></div></div></div>' +
      '<button type="button" class="to-bottom" data-action="scroll-bottom" hidden aria-label="' +
      esc(t('chat.toBottom')) +
      '">' +
      icon('arrowDown') +
      '</button>' +
      '<div class="composer"><div class="composer-box"><label class="sr-only" for="composer">' +
      esc(t('chat.inputAria')) +
      '</label><textarea id="composer" class="composer-input" rows="1" placeholder="' +
      esc(coarse && coarse.matches ? t('chat.placeholderTouch') : t('chat.placeholder')) +
      '"></textarea><button type="button" class="send-btn" id="send-btn" data-action="send" aria-label="' +
      esc(t('chat.send')) +
      '" title="' +
      esc(t('chat.send')) +
      '">' +
      icon('send') +
      '</button><button type="button" class="send-btn is-stop" id="stop-btn" data-action="stop-chat" hidden aria-label="' +
      esc(t('chat.stop')) +
      '" title="' +
      esc(t('chat.stop')) +
      '">' +
      icon('stop') +
      '</button></div><div class="composer-foot"><span id="ctx-info" class="ctx-info"></span><span class="composer-hint">' +
      esc(t('chat.hint')) +
      '</span></div></div></section>'
    );
  }

  function autosize(box) {
    box.style.height = 'auto';
    const max = Math.max(120, Math.round(root.innerHeight * 0.4));
    box.style.height = Math.min(box.scrollHeight, max) + 'px';
    box.style.overflowY = box.scrollHeight > max ? 'auto' : 'hidden';
  }

  function bindShell(section) {
    const box = $('#composer', section);
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
      if (coarse && coarse.matches && !(e.ctrlKey || e.metaKey)) return; // 触屏：回车换行，点按钮发送
      e.preventDefault();
      send();
    });
    box.addEventListener('input', () => {
      autosize(box);
      clearTimeout(ctxTimer);
      ctxTimer = setTimeout(() => updateCtxInfo(app().activeConv()), 150);
    });
    const scroller = $('#chat-scroll', section);
    scroller.addEventListener(
      'scroll',
      () => {
        stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
        const btn = $('.to-bottom', section);
        if (btn) btn.hidden = stick;
      },
      { passive: true }
    );
  }

  function scrollToBottom() {
    const s = $('#chat-scroll');
    if (s) s.scrollTop = s.scrollHeight;
  }

  function render(main) {
    const conv = app().ensureActiveConv();
    let section = main.querySelector('.view-chat');
    if (
      !section ||
      section.getAttribute('data-conv') !== conv.id ||
      section.getAttribute('data-lang') !== AIWB.i18n.getLang()
    ) {
      const draft = section ? ($('#composer', section) || {}).value : '';
      const sameConv = section && section.getAttribute('data-conv') === conv.id;
      main.innerHTML = shellHtml(conv);
      section = main.querySelector('.view-chat');
      bindShell(section);
      if (sameConv && draft) $('#composer', section).value = draft;
      stick = true;
      editingId = null;
    }
    renderHead(conv);
    renderMessages(conv);
    updateComposer(conv);
  }

  function renderHead(conv) {
    const title = $('#chat-title');
    if (!title) return;
    title.textContent = conv.title || t('chat.untitled');
    const running = AIWB.runner.isRunning(runKey(conv));
    const select = $('#conv-model');
    select.innerHTML = app().modelOptionsHtml(conv.modelKey);
    select.disabled = running;
    const chip = $('#params-chip .chip-text');
    const p = conv.params || {};
    const extra = p.temperature != null ? ' · T ' + p.temperature : '';
    chip.textContent = app().presetLabelOf(conv) + extra;
  }

  function renderMessages(conv) {
    const list = $('#msg-list');
    if (!list) return;
    if (!conv.messages.length) {
      list.innerHTML = welcomeHtml();
      return;
    }
    const running = AIWB.runner.isRunning(runKey(conv));
    const msgs = conv.messages;
    const start = expanded.has(conv.id) || msgs.length <= WINDOW ? 0 : msgs.length - WINDOW;
    const lastUser = lastIndex(msgs, (m) => m.role === 'user');
    const lastAsst = lastIndex(msgs, (m) => m.role === 'assistant');
    let html = '';
    if (start > 0)
      html +=
        '<div class="show-earlier"><button type="button" class="btn btn-ghost btn-sm" data-action="show-earlier">' +
        esc(t('chat.showEarlier', { n: start })) +
        '</button></div>';
    for (let i = start; i < msgs.length; i++) {
      const m = msgs[i];
      if (m.role === 'user') html += userMsgHtml(m, i === lastUser && !running);
      else html += assistantMsgHtml(m, i === lastAsst && i === msgs.length - 1 && !running);
    }
    list.innerHTML = html;
    const edit = $('#edit-box');
    if (edit) {
      edit.focus();
      edit.setSelectionRange(edit.value.length, edit.value.length);
    }
    if (stick) scrollToBottom();
  }

  function updateCtxInfo(conv) {
    const info = $('#ctx-info');
    const box = $('#composer');
    if (!info || !box || !conv) return;
    const draft = box.value.trim();
    if (!draft && !conv.messages.length) {
      info.textContent = conv.contextLimit ? t('chat.ctxIdle', { n: conv.contextLimit }) : t('chat.ctxIdleAll');
      return;
    }
    const history = draft ? conv.messages.concat([{ role: 'user', content: draft }]) : conv.messages;
    const ctx = T.selectContext(history, {
      limit: conv.contextLimit,
      tokenLimit: conv.contextTokenLimit,
      system: app().systemPromptOf(conv)
    });
    info.textContent =
      t('chat.ctxInfo', { n: ctx.messages.length, tokens: util.formatNumber(ctx.tokens) }) +
      (ctx.dropped ? t('chat.ctxDropped', { n: ctx.dropped }) : '');
  }

  function updateComposer(conv) {
    const running = AIWB.runner.isRunning(runKey(conv));
    const send = $('#send-btn');
    const stop = $('#stop-btn');
    if (!send || !stop) return;
    send.hidden = running;
    stop.hidden = !running;
    updateCtxInfo(conv);
  }

  /** 流式刷新：只更新正在生成的那条消息，按帧合并 */
  function paint(conv, msg) {
    const s = app().state;
    if (s.view !== 'chat' || s.activeConvId !== conv.id) return;
    paintQueue.set(msg.id, msg);
    if (paintPending) return;
    paintPending = true;
    const raf = root.requestAnimationFrame || ((fn) => setTimeout(fn, 16));
    raf(() => {
      paintPending = false;
      paintQueue.forEach((m) => {
        // 生成已经结束的消息已由 renderMessages 完整重绘（含统计和按钮），不能再用流式片段覆盖
        if (m.status !== 'streaming') return;
        const el = document.querySelector(sel(m.id));
        if (!el) return;
        const body = el.querySelector('.msg-body');
        if (body) body.innerHTML = assistantBodyHtml(m, {});
      });
      paintQueue.clear();
      if (stick) scrollToBottom();
    });
  }

  /* ---------- 发送与生成 ---------- */

  function notifyWarnings(msg) {
    // fellBack 有两种：改成了整段请求（streamed=false），或只是去掉了 stream_options、仍然流式
    if (msg.stats && msg.stats.fellBack) toast(t(msg.stats.streamed ? 'chat.usageDropped' : 'chat.fellBack'));
    if ((msg.warnings || []).includes('anthropicSamplingRemoved')) toast(t('chat.warnSampling'));
  }

  async function runAssistant(conv, opts) {
    const msg = { id: util.uid('m'), role: 'assistant', content: '', createdAt: Date.now(), status: 'streaming' };
    const history = conv.messages.slice();
    conv.messages.push(msg);
    conv.updatedAt = Date.now();
    stick = true;
    if (isShown(conv)) {
      renderHead(conv);
      renderMessages(conv);
      updateComposer(conv);
    }
    app().renderSidebar();
    await AIWB.runner.generate({
      key: runKey(conv),
      modelKey: conv.modelKey,
      history,
      msg,
      entity: conv,
      params: conv.params,
      variant: opts && opts.variant,
      onStart: () => {
        if (!isShown(conv)) return;
        renderHead(conv);
        updateComposer(conv);
      },
      onUpdate: () => {
        paint(conv, msg);
        app().saveConv(conv, false);
      }
    });
    app().saveConv(conv);
    notifyWarnings(msg);
    delete msg.warnings;
    if (isShown(conv)) {
      renderHead(conv);
      renderMessages(conv);
      updateComposer(conv);
    }
    app().renderSidebar();
  }

  function isShown(conv) {
    const s = app().state;
    return s.view === 'chat' && s.activeConvId === conv.id;
  }

  async function send() {
    const conv = app().ensureActiveConv();
    if (AIWB.runner.isRunning(runKey(conv))) {
      toast(t('chat.busy'));
      return;
    }
    const box = $('#composer');
    const text = box ? box.value.trim() : '';
    if (!text) {
      toast(t('chat.empty'));
      if (box) box.focus();
      return;
    }
    if (!app().resolveModel(conv.modelKey)) {
      toast(t('chat.modelUnavailable'), 'error');
      return;
    }
    conv.messages.push({ id: util.uid('m'), role: 'user', content: text, createdAt: Date.now() });
    if (!conv.title) conv.title = util.titleFromText(text, 24) || t('chat.untitled');
    box.value = '';
    autosize(box);
    editingId = null;
    await runAssistant(conv);
  }

  function findMsg(conv, id) {
    return conv.messages.find((m) => m.id === id) || null;
  }

  function regenerateLast(conv) {
    if (AIWB.runner.isRunning(runKey(conv))) return;
    const last = conv.messages[conv.messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    conv.messages.pop();
    conv.regenCount = (conv.regenCount || 0) + 1;
    runAssistant(conv, { variant: conv.regenCount });
  }

  /* ---------- 导出 ---------- */

  /** 导出需要的上下文（文案、模型名、系统提示词） */
  function exportCtx(entity) {
    return {
      t,
      lang: AIWB.i18n.getLang(),
      now: Date.now(),
      modelLabel: entity.modelKey ? app().modelLabel(entity.modelKey) : '',
      modelLabelOf: (m) => app().modelLabelOf(m),
      modelLabelOfKey: (key) => app().modelLabel(key),
      systemPrompt: app().systemPromptOf(entity),
      presetName: app().presetLabelOf(entity),
      render: (md) => MD.render(md, { labels: mdOptions().labels, copyButton: false })
    };
  }

  function exportConv(conv, kind) {
    if (!conv.messages.length) {
      toast(t('chat.nothingToExport'));
      return;
    }
    const ctx = exportCtx(conv);
    const title = conv.title || t('chat.untitled');
    const file = X.safeFileName(title, kind === 'html' ? 'html' : 'md');
    if (kind === 'html') AIWB.dom.download(file, X.conversationToHtml(conv, ctx), 'text/html');
    else AIWB.dom.download(file, X.conversationToMarkdown(conv, ctx), 'text/markdown');
    toast(t('chat.exported', { file }), 'success');
  }

  /* ---------- 会话菜单 ---------- */

  function convById(id) {
    return app().state.conversations.get(id) || null;
  }

  function openConvMenu(anchor, conv) {
    AIWB.dom.openMenu(anchor, [
      { action: 'conv-rename', label: t('chat.rename'), icon: 'edit', data: { id: conv.id } },
      { action: 'conv-pin', label: t(conv.pinned ? 'chat.unpin' : 'chat.pin'), icon: 'pin', data: { id: conv.id } },
      { action: 'conv-export-md', label: t('chat.exportMd'), icon: 'download', data: { id: conv.id } },
      { action: 'conv-export-html', label: t('chat.exportHtml'), icon: 'file', data: { id: conv.id } },
      { action: 'conv-delete', label: t('chat.delete'), icon: 'trash', danger: true, data: { id: conv.id } }
    ]);
  }

  async function renameConv(conv) {
    const v = await AIWB.dom.promptDialog({
      title: t('chat.renameTitle'),
      label: t('chat.renameLabel'),
      value: conv.title || '',
      maxLength: 120
    });
    if (v === null) return;
    conv.title = v;
    app().saveConv(conv, false);
    app().renderSidebar();
    if (isShown(conv)) renderHead(conv);
  }

  async function deleteConv(conv) {
    const ok = await AIWB.dom.confirmDialog({
      title: t('chat.deleteConfirmTitle'),
      message: t('chat.deleteConfirm', { title: conv.title || t('chat.untitled') }),
      okText: t('chat.delete'),
      danger: true
    });
    if (!ok) return;
    AIWB.runner.stop(runKey(conv));
    const s = app().state;
    s.conversations.delete(conv.id);
    AIWB.persist.deleteConversation(conv.id);
    if (s.activeConvId === conv.id) {
      const next = Array.from(s.conversations.values())
        .filter((c) => c.messages.length)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0];
      s.activeConvId = next ? next.id : null;
    }
    toast(t('chat.deleted'), 'success');
    app().renderAll();
  }

  /* ---------- 参数对话框 ---------- */

  function numField(name, label, value, attrs) {
    return (
      '<label class="field"><span class="field-label">' +
      esc(label) +
      '</span><input class="input" type="number" inputmode="decimal" name="' +
      name +
      '" ' +
      attrs +
      ' value="' +
      esc(value == null ? '' : value) +
      '" placeholder="' +
      esc(t('params.default')) +
      '"></label>'
    );
  }

  /** 参数表单（聊天参数对话框、对比栏参数共用） */
  function paramsFormHtml(entity, params, withModel) {
    const p = params || {};
    const preset = entity.presetId;
    return (
      (withModel
        ? '<label class="field"><span class="field-label">' +
          esc(t('params.model')) +
          '</span><select class="input" name="modelKey">' +
          app().modelOptionsHtml(entity.modelKey) +
          '</select></label>'
        : '') +
      (entity.presetId !== undefined
        ? '<label class="field"><span class="field-label">' +
          esc(t('params.preset')) +
          '</span><select class="input" name="presetId" data-change="params-preset">' +
          app().presetOptionsHtml(preset, true) +
          '</select></label><div class="preset-preview" id="preset-preview"' +
          (preset === 'custom' ? ' hidden' : '') +
          '>' +
          esc(app().systemPromptOf(entity) || t('params.presetEmpty')) +
          '</div><label class="field" id="custom-prompt"' +
          (preset === 'custom' ? '' : ' hidden') +
          '><span class="field-label">' +
          esc(t('params.systemPrompt')) +
          '</span><textarea class="input" name="systemPrompt" rows="4" maxlength="20000">' +
          esc(entity.systemPrompt || '') +
          '</textarea></label>'
        : '') +
      '<div class="field-grid">' +
      numField('temperature', t('params.temperature'), p.temperature, 'min="0" max="2" step="0.1"') +
      numField('topP', t('params.topP'), p.topP, 'min="0" max="1" step="0.05"') +
      numField('maxTokens', t('params.maxTokens'), p.maxTokens, 'min="1" step="1"') +
      '</div><div class="field-grid">' +
      '<label class="field"><span class="field-label">' +
      esc(t('params.context')) +
      '</span><input class="input" type="number" name="contextLimit" min="0" max="500" step="1" value="' +
      esc(entity.contextLimit) +
      '"></label>' +
      (entity.contextTokenLimit !== undefined
        ? '<label class="field"><span class="field-label">' +
          esc(t('params.contextTokens')) +
          '</span><input class="input" type="number" name="contextTokenLimit" min="0" step="100" value="' +
          esc(entity.contextTokenLimit) +
          '"></label>'
        : '') +
      '</div><p class="field-hint">' +
      esc(t('params.hint')) +
      '</p>'
    );
  }

  AIWB.onChange('params-preset', (el) => {
    const dlg = el.closest('dialog') || document;
    const custom = dlg.querySelector('#custom-prompt');
    const preview = dlg.querySelector('#preset-preview');
    const isCustom = el.value === 'custom';
    if (custom) custom.hidden = !isCustom;
    if (preview) {
      preview.hidden = isCustom;
      preview.textContent = app().systemPromptOf({ presetId: el.value }) || t('params.presetEmpty');
    }
  });

  /** 解析参数表单；数字非法时返回 null 并提示 */
  function readParams(fields) {
    const S = core.storage;
    const out = {};
    let bad = false;
    ['temperature', 'topP', 'maxTokens'].forEach((k) => {
      const raw = String(fields[k] == null ? '' : fields[k]).trim();
      if (raw === '') out[k] = null;
      else if (!isFinite(Number(raw))) bad = true;
      else out[k] = Number(raw);
    });
    if (bad) return null;
    return S.normalizeParams(out);
  }

  function intField(v, min, max, fallback) {
    const n = Number(v);
    if (String(v).trim() === '' || !isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  async function openParams(conv) {
    const r = await AIWB.dom.openDialog({
      title: t('params.title'),
      size: 'wide',
      bodyHtml: paramsFormHtml(conv, conv.params, true),
      buttons: [
        { value: 'cancel', label: t('common.cancel') },
        { value: 'save', label: t('params.save'), kind: 'primary' }
      ]
    });
    if (r.value !== 'save') return;
    const params = readParams(r.fields);
    if (!params) {
      toast(t('params.invalid'), 'error');
      return;
    }
    if (r.fields.modelKey && app().resolveModel(r.fields.modelKey)) conv.modelKey = r.fields.modelKey;
    conv.params = params;
    conv.presetId = r.fields.presetId === undefined ? conv.presetId : r.fields.presetId;
    conv.systemPrompt = String(r.fields.systemPrompt || '');
    conv.contextLimit = intField(r.fields.contextLimit, 0, 500, conv.contextLimit);
    conv.contextTokenLimit = intField(r.fields.contextTokenLimit, 0, 2000000, conv.contextTokenLimit);
    app().saveConv(conv, false);
    toast(t('params.saved'), 'success');
    if (isShown(conv)) {
      renderHead(conv);
      updateComposer(conv);
    }
  }

  /* ---------- 动作 ---------- */

  act('send', () => send());
  act('stop-chat', () => {
    const conv = app().activeConv();
    if (conv) AIWB.runner.stop(runKey(conv));
  });
  act('regenerate', () => regenerateLast(app().activeConv()));
  act('retry-msg', () => regenerateLast(app().activeConv()));
  act('use-suggestion', (el) => {
    const box = $('#composer');
    if (!box) return;
    box.value = el.getAttribute('data-text') || '';
    autosize(box);
    box.focus();
    updateCtxInfo(app().activeConv());
  });
  act('show-earlier', () => {
    const conv = app().activeConv();
    expanded.add(conv.id);
    stick = false;
    renderMessages(conv);
  });
  act('scroll-bottom', () => {
    stick = true;
    scrollToBottom();
  });
  act('copy-msg', async (el) => {
    const conv = app().activeConv();
    const m = conv && findMsg(conv, el.getAttribute('data-id'));
    if (!m) return;
    const ok = await AIWB.dom.copyText(m.content);
    toast(t(ok ? 'chat.copied' : 'chat.copyFail'), ok ? 'success' : 'error');
  });
  act('copy-code', async (el) => {
    const block = el.closest('.md-code');
    const code = block && block.querySelector('code');
    if (!code) return;
    const ok = await AIWB.dom.copyText(code.textContent);
    const label = el.querySelector('span');
    if (ok && label) {
      label.textContent = t('chat.copied');
      el.classList.add('is-done');
      setTimeout(() => {
        if (document.contains(el)) {
          label.textContent = t('chat.copy');
          el.classList.remove('is-done');
        }
      }, 1500);
    } else if (!ok) toast(t('chat.copyFail'), 'error');
  });
  act('edit-msg', (el) => {
    const conv = app().activeConv();
    if (!conv || AIWB.runner.isRunning(runKey(conv))) return;
    editingId = el.getAttribute('data-id');
    stick = false;
    renderMessages(conv);
  });
  act('cancel-edit', () => {
    editingId = null;
    renderMessages(app().activeConv());
  });
  act('save-edit', async (el) => {
    const conv = app().activeConv();
    const box = $('#edit-box');
    if (!conv || !box) return;
    // 同一个会话同时只能有一个生成任务，否则两个任务会抢同一个任务键
    if (AIWB.runner.isRunning(runKey(conv))) {
      toast(t('chat.busy'));
      return;
    }
    const text = box.value.trim();
    if (!text) {
      toast(t('chat.empty'));
      return;
    }
    const idx = conv.messages.findIndex((m) => m.id === el.getAttribute('data-id'));
    if (idx === -1) return;
    const m = conv.messages[idx];
    m.content = text;
    m.edited = true;
    conv.messages.splice(idx + 1);
    editingId = null;
    await runAssistant(conv);
  });
  act('rename-current', () => renameConv(app().ensureActiveConv()));
  act('open-params', () => openParams(app().ensureActiveConv()));
  act('export-current-md', () => exportConv(app().ensureActiveConv(), 'md'));
  act('conv-menu-current', (el) => openConvMenu(el, app().ensureActiveConv()));
  act('conv-menu', (el) => {
    const conv = convById(el.getAttribute('data-id'));
    if (conv) openConvMenu(el, conv);
  });
  act('conv-rename', (el) => {
    const conv = convById(el.getAttribute('data-id'));
    if (conv) renameConv(conv);
  });
  act('conv-pin', (el) => {
    const conv = convById(el.getAttribute('data-id'));
    if (!conv) return;
    conv.pinned = !conv.pinned;
    app().saveConv(conv, false);
    app().renderSidebar();
  });
  act('conv-export-md', (el) => {
    const conv = convById(el.getAttribute('data-id'));
    if (conv) exportConv(conv, 'md');
  });
  act('conv-export-html', (el) => {
    const conv = convById(el.getAttribute('data-id'));
    if (conv) exportConv(conv, 'html');
  });
  act('conv-delete', (el) => {
    const conv = convById(el.getAttribute('data-id'));
    if (conv) deleteConv(conv);
  });
  AIWB.onChange('set-conv-model', (el) => {
    const conv = app().activeConv();
    if (!conv || !el.value) return;
    conv.modelKey = el.value;
    app().saveConv(conv, false);
    renderHead(conv);
    app().renderSidebar();
  });

  AIWB.views.chat = {
    render,
    focusComposer() {
      const box = $('#composer');
      if (box && !(coarse && coarse.matches)) box.focus();
    }
  };
  AIWB.chatParts = {
    assistantBodyHtml,
    statsParts,
    renderMd,
    exportCtx,
    paramsFormHtml,
    readParams,
    intField,
    mdOptions
  };
})(typeof self !== 'undefined' ? self : this);
