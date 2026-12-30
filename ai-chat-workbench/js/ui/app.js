/**
 * 应用主体：全局状态、模型与预设的解析、顶栏 / 提示条 / 侧边栏渲染、快捷键、启动流程。
 * 三个主视图（聊天、对比、设置）分别在 chat.js、compare.js、settings.js。
 */
(function (root) {
  'use strict';
  const AIWB = root.AIWB;
  const core = root.AIWBCore;
  const { util, providers: P, storage: S, demo: D } = core;
  const { $, $$, esc } = AIWB.dom;
  const t = (k, p) => AIWB.i18n.t(k, p);
  const icon = AIWB.icon;

  const VERSION = '0.1.0';
  const DEMO = D.DEMO_PROVIDER_ID;
  const mqDark = root.matchMedia ? root.matchMedia('(prefers-color-scheme: dark)') : null;
  const mqMobile = root.matchMedia ? root.matchMedia('(max-width: 760px)') : null;

  const state = {
    ready: false,
    loadError: null,
    prefs: S.defaultPrefs(),
    settings: S.defaultSettings(),
    conversations: new Map(),
    compares: new Map(),
    view: 'chat',
    settingsTab: 'providers',
    activeConvId: null,
    activeCmpId: null,
    search: '',
    online: root.navigator ? root.navigator.onLine !== false : true,
    drawerOpen: false,
    storageMode: 'memory',
    storageWarning: null,
    settingsWarning: null,
    corrupt: 0,
    demoBannerHidden: false,
    cspViolations: []
  };

  /* ---------- 接口与模型 ---------- */

  function providerById(id) {
    return state.settings.providers.find((p) => p.id === id) || null;
  }

  function usableProvider(p) {
    return !!p && p.enabled && !P.normalizeBaseUrl(p.type, p.baseUrl).error;
  }

  function demoModelName(id) {
    const m = D.getDemoModel(id);
    return m ? t(m.nameKey) : id;
  }

  /** 可选的真实模型，按接口分组 */
  function realGroups() {
    return state.settings.providers.filter(usableProvider).map((p) => ({
      label: p.name,
      providerId: p.id,
      items: p.models.map((m) => ({ key: P.modelRefKey({ providerId: p.id, model: m }), label: m }))
    }));
  }

  function demoGroup() {
    return {
      label: t('demo.group'),
      providerId: DEMO,
      demo: true,
      items: D.DEMO_MODELS.map((m) => ({ key: P.modelRefKey({ providerId: DEMO, model: m.id }), label: t(m.nameKey) }))
    };
  }

  /** 没有任何可用的真实模型时就是演示模式 */
  function isDemoMode() {
    return !realGroups().some((g) => g.items.length);
  }

  function modelGroups() {
    const real = realGroups().filter((g) => g.items.length);
    return isDemoMode() || state.settings.ui.showDemoModels ? real.concat([demoGroup()]) : real;
  }

  /**
   * 解析模型键。返回 null 表示不可用（接口被删除、停用或地址不对）。
   * @returns {{kind: 'demo'|'real', key: string, model: string, label: string, provider?: object}|null}
   */
  function resolveModel(key) {
    const ref = P.parseModelRefKey(key);
    if (!ref) return null;
    if (ref.providerId === DEMO) {
      return D.getDemoModel(ref.model)
        ? { kind: 'demo', key, model: ref.model, label: demoModelName(ref.model) }
        : null;
    }
    const p = providerById(ref.providerId);
    if (!usableProvider(p)) return null;
    return { kind: 'real', key, model: ref.model, provider: p, label: p.name + ' · ' + ref.model };
  }

  function modelLabel(key) {
    const r = resolveModel(key);
    if (r) return r.label;
    const ref = P.parseModelRefKey(key);
    if (!ref) return t('chat.noModelChosen');
    const p = providerById(ref.providerId);
    return (p ? p.name + ' · ' : '') + ref.model + ' ' + t('chat.unavailable');
  }

  /** 消息里记录的模型（导出、列表显示用） */
  function modelLabelOf(m) {
    if (!m) return '';
    if (m.providerId === DEMO) return demoModelName(m.model);
    return (m.providerName ? m.providerName + ' · ' : '') + m.model;
  }

  function defaultModelKey() {
    const want = state.settings.defaults.modelKey;
    if (want && resolveModel(want)) return want;
    for (const g of modelGroups()) if (g.items.length) return g.items[0].key;
    return P.modelRefKey({ providerId: DEMO, model: D.DEMO_MODELS[0].id });
  }

  /** <select> 的选项；当前值不可用时在最前面放一个禁用项提示 */
  function modelOptionsHtml(selectedKey) {
    let html = '';
    if (selectedKey && !resolveModel(selectedKey))
      html += '<option value="" selected disabled>' + esc(modelLabel(selectedKey)) + '</option>';
    modelGroups().forEach((g) => {
      html +=
        '<optgroup label="' +
        esc(g.label) +
        '">' +
        g.items
          .map(
            (it) =>
              '<option value="' +
              esc(it.key) +
              '"' +
              (it.key === selectedKey ? ' selected' : '') +
              '>' +
              esc(it.label) +
              '</option>'
          )
          .join('') +
        '</optgroup>';
    });
    return html;
  }

  /* ---------- 提示词预设 ---------- */

  function presetById(id) {
    return state.settings.presets.find((p) => p.id === id) || null;
  }
  function presetName(p) {
    return p.builtin && !p.name ? t('preset.' + p.builtin + '.name') : p.name;
  }
  function presetContent(p) {
    return p.builtin && !p.content ? t('preset.' + p.builtin + '.content') : p.content;
  }
  /** 会话 / 对比使用的系统提示词原文 */
  function systemPromptOf(entity) {
    if (!entity) return '';
    if (entity.presetId === 'custom') return entity.systemPrompt || '';
    if (!entity.presetId) return '';
    const p = presetById(entity.presetId);
    return p ? presetContent(p) : '';
  }
  function presetLabelOf(entity) {
    if (!entity || !entity.presetId) return t('params.presetNone');
    if (entity.presetId === 'custom') return t('params.presetCustom');
    const p = presetById(entity.presetId);
    return p ? presetName(p) : t('params.presetMissing');
  }
  function presetOptionsHtml(selectedId, withCustom) {
    let html = '<option value=""' + (!selectedId ? ' selected' : '') + '>' + esc(t('params.presetNone')) + '</option>';
    state.settings.presets.forEach((p) => {
      html +=
        '<option value="' +
        esc(p.id) +
        '"' +
        (p.id === selectedId ? ' selected' : '') +
        '>' +
        esc(presetName(p)) +
        '</option>';
    });
    if (withCustom)
      html +=
        '<option value="custom"' +
        (selectedId === 'custom' ? ' selected' : '') +
        '>' +
        esc(t('params.presetCustom')) +
        '</option>';
    return html;
  }

  /* ---------- 会话与对比 ---------- */

  function newConversation() {
    const now = Date.now();
    const d = state.settings.defaults;
    return {
      v: S.SCHEMA_VERSION,
      id: util.uid('c'),
      title: '',
      pinned: false,
      createdAt: now,
      updatedAt: now,
      modelKey: defaultModelKey(),
      params: { temperature: null, topP: null, maxTokens: null },
      presetId: presetById(d.presetId) || d.presetId === '' ? d.presetId : '',
      systemPrompt: '',
      contextLimit: d.contextLimit,
      contextTokenLimit: d.contextTokenLimit,
      messages: []
    };
  }

  function activeConv() {
    return state.conversations.get(state.activeConvId) || null;
  }
  function activeCmp() {
    return state.compares.get(state.activeCmpId) || null;
  }

  /** 离开一个空会话时把它丢掉（空会话从不写入存储） */
  function dropEmptyConv(exceptId) {
    const c = activeConv();
    if (c && !c.messages.length && c.id !== exceptId) state.conversations.delete(c.id);
  }

  function ensureActiveConv() {
    let c = activeConv();
    if (!c) {
      c = newConversation();
      state.conversations.set(c.id, c);
      state.activeConvId = c.id;
    }
    return c;
  }

  function saveConv(conv, touch) {
    if (touch !== false) conv.updatedAt = Date.now();
    if (conv.messages.length) AIWB.persist.putConversation(conv);
  }
  function saveCmp(cmp, touch) {
    if (touch !== false) cmp.updatedAt = Date.now();
    AIWB.persist.putCompare(cmp);
  }
  function saveSettings() {
    AIWB.persist.saveSettings(state.settings);
  }
  function savePrefs() {
    AIWB.persist.savePrefs(state.prefs);
  }

  /* ---------- 视图切换 ---------- */

  function setView(view, opts) {
    const o = opts || {};
    if (view !== 'chat') dropEmptyConv();
    state.view = view;
    if (view === 'settings' && o.tab) state.settingsTab = o.tab;
    if (view === 'compare' && o.cmpId !== undefined) state.activeCmpId = o.cmpId;
    if (view === 'compare' && o.sidebar !== false) state.prefs.sidebarTab = 'compares';
    if (view === 'chat' && o.sidebar !== false) state.prefs.sidebarTab = 'chats';
    state.drawerOpen = false;
    savePrefs();
    renderAll();
    const main = $('#main');
    if (main && o.focusMain) main.focus();
  }

  function openConversation(id) {
    if (id !== state.activeConvId) dropEmptyConv(id);
    state.activeConvId = id;
    setView('chat');
    if (AIWB.views.chat) AIWB.views.chat.focusComposer();
  }

  function newChat() {
    const cur = activeConv();
    if (state.view === 'chat' && cur && !cur.messages.length) {
      // 当前就是空会话：模型跟随最新的默认值即可
      cur.modelKey = resolveModel(cur.modelKey) ? cur.modelKey : defaultModelKey();
      setView('chat');
    } else {
      dropEmptyConv();
      const c = newConversation();
      state.conversations.set(c.id, c);
      state.activeConvId = c.id;
      setView('chat');
    }
    if (AIWB.views.chat) AIWB.views.chat.focusComposer();
  }

  /* ---------- 主题与语言 ---------- */

  function effectiveDark() {
    const pref = state.prefs.theme;
    return pref === 'dark' || (pref === 'system' && !!(mqDark && mqDark.matches));
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', effectiveDark() ? 'dark' : 'light');
  }

  function setLang(lang) {
    state.prefs.lang = lang === 'en' ? 'en' : 'zh-CN';
    AIWB.i18n.setLang(state.prefs.lang);
    savePrefs();
    AIWB.i18n.apply(document);
    renderAll();
  }

  /* ---------- 渲染：顶栏、提示条、侧边栏 ---------- */

  function appTitle() {
    return state.settings.ui.title || t('app.title');
  }

  function renderHeader() {
    const title = appTitle();
    const titleEl = $('#app-title');
    if (titleEl) titleEl.textContent = title;
    document.title = title;
    $$('[data-nav]').forEach((el) => {
      const on = el.getAttribute('data-nav') === state.view;
      el.classList.toggle('is-active', on);
      if (on) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    const demo = $('#demo-badge');
    if (demo) demo.hidden = !(state.ready && isDemoMode());
    const off = $('#offline-badge');
    if (off) off.hidden = state.online;
    const themeBtn = $('#theme-btn');
    if (themeBtn) {
      const pref = ['light', 'dark'].includes(state.prefs.theme) ? state.prefs.theme : 'system';
      const names = { system: 'gen.themeSystem', light: 'gen.themeLight', dark: 'gen.themeDark' };
      themeBtn.innerHTML = icon({ system: 'monitor', light: 'sun', dark: 'moon' }[pref]);
      const label = t('nav.themeCycle', { name: t(names[pref]) });
      themeBtn.setAttribute('aria-label', label);
      themeBtn.setAttribute('title', label);
    }
    const langBtn = $('#lang-btn');
    if (langBtn) langBtn.querySelector('span').textContent = t('nav.langSwitch');
    document.body.classList.toggle('drawer-open', state.drawerOpen);
    const menuBtn = $('#drawer-btn');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(state.drawerOpen));
  }

  function bannerHtml(b) {
    return (
      '<div class="banner banner-' +
      b.kind +
      '" role="' +
      (b.kind === 'warn' || b.kind === 'error' ? 'alert' : 'status') +
      '">' +
      icon(b.icon) +
      '<span class="banner-text">' +
      esc(b.text) +
      '</span>' +
      (b.action
        ? '<button type="button" class="btn btn-sm btn-' +
          (b.kind === 'demo' ? 'primary' : 'ghost') +
          '" data-action="' /* dynamic-action：取值见 renderBanners 里的 action 字段 */ +
          esc(b.action) +
          '">' +
          esc(b.actionLabel) +
          '</button>'
        : '') +
      (b.dismiss
        ? '<button type="button" class="icon-btn icon-btn-sm" data-action="dismiss-demo-banner" aria-label="' +
          esc(t('banner.dismiss')) +
          '">' +
          icon('close') +
          '</button>'
        : '') +
      '</div>'
    );
  }

  function renderBanners() {
    const box = $('#banners');
    if (!box) return;
    const list = [];
    if (
      state.ready &&
      isDemoMode() &&
      !state.demoBannerHidden &&
      !(state.view === 'settings' && state.settingsTab === 'providers')
    )
      list.push({
        kind: 'demo',
        icon: 'sparkle',
        text: t('banner.demo'),
        action: 'open-provider-settings',
        actionLabel: t('banner.demoAction'),
        dismiss: true
      });
    if (!state.online) list.push({ kind: 'warn', icon: 'wifiOff', text: t('banner.offline') });
    if (state.ready && state.storageMode === 'memory')
      list.push({
        kind: 'warn',
        icon: 'alert',
        text: t('banner.memory'),
        action: 'open-data-settings',
        actionLabel: t('banner.backupAction')
      });
    else if (state.ready && state.storageMode === 'local')
      list.push({ kind: 'info', icon: 'info', text: t('banner.localFallback') });
    if (state.storageWarning)
      list.push({
        kind: 'warn',
        icon: 'alert',
        text: t(state.storageWarning === 'quota' ? 'banner.quota' : 'banner.writeFailed'),
        action: 'open-data-settings',
        actionLabel: t('banner.backupAction')
      });
    if (state.settingsWarning)
      list.push({
        kind: 'warn',
        icon: 'alert',
        text: t(state.settingsWarning === 'future' ? 'banner.settingsFuture' : 'banner.settingsBroken')
      });
    if (state.corrupt) list.push({ kind: 'warn', icon: 'alert', text: t('banner.corrupt', { n: state.corrupt }) });
    box.innerHTML = list.map(bannerHtml).join('');
  }

  function dayGroup(ts, now) {
    const d = new Date(ts);
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const diff = today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    if (diff <= 0) return 'today';
    if (diff <= 86400000) return 'yesterday';
    if (diff <= 6 * 86400000) return 'week';
    return 'older';
  }

  function shortTime(ts, now) {
    const s = util.formatDateTime(ts);
    return dayGroup(ts, now) === 'today' ? s.slice(11) : s.slice(5, 10);
  }

  function convMatches(c, q) {
    if ((c.title || '').toLowerCase().includes(q)) return true;
    return c.messages.some((m) => m.content.toLowerCase().includes(q));
  }

  function cmpMatches(c, q) {
    if ((c.title || '').toLowerCase().includes(q)) return true;
    return c.columns.some((col) => col.messages.some((m) => m.content.toLowerCase().includes(q)));
  }

  function cmpTitle(c) {
    return c.title || util.titleFromText(core.compare.firstQuestion(c), 24) || t('compare.untitled');
  }

  function renderSidebar() {
    const tab = state.prefs.sidebarTab;
    $$('[data-side-tab]').forEach((el) => {
      const on = el.getAttribute('data-side-tab') === tab;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', String(on));
    });
    const convCount = Array.from(state.conversations.values()).filter((c) => c.messages.length).length;
    const cc = $('#count-chats');
    if (cc) cc.textContent = convCount ? String(convCount) : '';
    const mc = $('#count-compares');
    if (mc) mc.textContent = state.compares.size ? String(state.compares.size) : '';
    const newBtn = $('#side-new-label');
    if (newBtn) newBtn.textContent = t(tab === 'compares' ? 'sidebar.newCompare' : 'sidebar.newChat');
    const foot = $('#storage-mode');
    if (foot) {
      foot.textContent = t('sidebar.storage.' + state.storageMode);
      foot.classList.toggle('is-warn', state.storageMode === 'memory');
    }

    const list = $('#side-list');
    if (!list) return;
    if (!state.ready) {
      list.innerHTML = state.loadError
        ? '<div class="side-state is-error">' +
          icon('alert') +
          '<p>' +
          esc(t('sidebar.loadError')) +
          '</p><button type="button" class="btn btn-sm" data-action="retry-load">' +
          esc(t('common.retry')) +
          '</button></div>'
        : '<div class="side-state" aria-busy="true"><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton short"></div><p>' +
          esc(t('sidebar.loading')) +
          '</p></div>';
      return;
    }
    const q = state.search.trim().toLowerCase();
    const now = Date.now();
    let items;
    if (tab === 'compares') {
      items = Array.from(state.compares.values()).filter((c) => !q || cmpMatches(c, q));
    } else {
      items = Array.from(state.conversations.values()).filter(
        (c) => (c.messages.length || c.id === state.activeConvId) && (!q || convMatches(c, q))
      );
      if (q) items = items.filter((c) => c.messages.length);
    }
    items.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt);
    if (!items.length) {
      list.innerHTML =
        '<div class="side-state">' +
        icon(q ? 'search' : tab === 'compares' ? 'columns' : 'chat') +
        '<p>' +
        esc(
          q
            ? t('sidebar.noMatch', { q: state.search.trim() })
            : t(tab === 'compares' ? 'sidebar.emptyCompares' : 'sidebar.emptyChats')
        ) +
        '</p></div>';
      return;
    }
    let html = '';
    let lastGroup = '';
    items.forEach((it) => {
      const group = it.pinned ? 'pinned' : dayGroup(it.updatedAt, now);
      if (group !== lastGroup) {
        if (lastGroup) html += '</ul>';
        html += '<h3 class="side-group">' + esc(t('sidebar.' + group)) + '</h3><ul class="side-ul">';
        lastGroup = group;
      }
      const isCmp = tab === 'compares';
      const active = isCmp
        ? state.view === 'compare' && it.id === state.activeCmpId
        : state.view === 'chat' && it.id === state.activeConvId;
      const title = isCmp ? cmpTitle(it) : it.title || t('chat.untitled');
      const sub = isCmp
        ? t('sidebar.columns', { n: it.columns.length }) + ' · ' + shortTime(it.updatedAt, now)
        : modelLabel(it.modelKey) + ' · ' + shortTime(it.updatedAt, now);
      html +=
        '<li class="side-item' +
        (active ? ' is-active' : '') +
        '"><button type="button" class="side-main" data-action="' + // dynamic-action：open-cmp / open-conv
        (isCmp ? 'open-cmp' : 'open-conv') +
        '" data-id="' +
        esc(it.id) +
        '"' +
        (active ? ' aria-current="true"' : '') +
        '><span class="side-title">' +
        (it.pinned ? icon('pin', 'pin-mark') : '') +
        '<span>' +
        esc(title) +
        '</span></span><span class="side-sub">' +
        esc(sub) +
        '</span></button><button type="button" class="icon-btn icon-btn-sm side-more" data-action="' + // dynamic-action：cmp-menu / conv-menu
        (isCmp ? 'cmp-menu' : 'conv-menu') +
        '" data-id="' +
        esc(it.id) +
        '" aria-haspopup="menu" aria-expanded="false" aria-label="' +
        esc(t('sidebar.moreFor', { title })) +
        '">' +
        icon('more') +
        '</button></li>';
    });
    html += '</ul>';
    list.innerHTML = html;
  }

  function renderMain() {
    const main = $('#main');
    if (!main) return;
    main.setAttribute('data-view', state.view);
    if (!state.ready) {
      if (!main.querySelector('.main-loading'))
        main.innerHTML =
          '<div class="main-loading" aria-busy="true"><div class="spinner" aria-hidden="true"></div><p>' +
          esc(t('common.loading')) +
          '</p></div>';
      return;
    }
    const v = AIWB.views[state.view];
    if (v) v.render(main);
  }

  function renderAll() {
    renderHeader();
    renderBanners();
    renderSidebar();
    renderMain();
  }

  /* ---------- CSP 拦截记录（用于把「连不上」细分为「被页面安全策略拦截」） ---------- */

  function originOf(url) {
    try {
      return new URL(url).origin;
    } catch (e) {
      return '';
    }
  }

  function isCspBlocked(url) {
    const origin = originOf(url);
    const now = Date.now();
    const recent = state.cspViolations.some((v) => now - v.at < 10000 && originOf(v.uri) === origin);
    return recent || !util.isAllowedByCsp(url);
  }

  /* ---------- 全局动作 ---------- */

  const act = AIWB.act;

  act('view-chat', () => {
    ensureActiveConv();
    setView('chat');
  });
  act('view-compare', () => {
    // 没有正在看的对比时打开最近的一条；一条都没有时显示「新建对比」
    if (!activeCmp() && state.compares.size)
      state.activeCmpId = Array.from(state.compares.values()).sort((a, b) => b.updatedAt - a.updatedAt)[0].id;
    setView('compare');
  });
  act('open-settings', () => setView('settings'));
  act('open-provider-settings', () => setView('settings', { tab: 'providers' }));
  act('open-data-settings', () => setView('settings', { tab: 'data' }));
  act('toggle-theme', () => {
    // 三档循环：跟随系统 → 浅色 → 深色 → 跟随系统（D-33）/ three-way cycle: system → light → dark → system
    const order = ['system', 'light', 'dark'];
    state.prefs.theme = order[(Math.max(0, order.indexOf(state.prefs.theme)) + 1) % order.length];
    savePrefs();
    applyTheme();
    renderHeader();
    if (state.view === 'settings' && AIWB.views.settings) AIWB.views.settings.render($('#main'));
  });
  act('toggle-lang', () => setLang(state.prefs.lang === 'en' ? 'zh-CN' : 'en'));
  act('toggle-drawer', () => {
    state.drawerOpen = !state.drawerOpen;
    renderHeader();
    if (state.drawerOpen) {
      const s = $('#side-search');
      if (s) s.focus();
    }
  });
  act('close-drawer', () => {
    state.drawerOpen = false;
    renderHeader();
  });
  act('dismiss-demo-banner', () => {
    state.demoBannerHidden = true;
    renderBanners();
  });
  act('side-tab-chats', () => {
    state.prefs.sidebarTab = 'chats';
    savePrefs();
    renderSidebar();
  });
  act('side-tab-compares', () => {
    state.prefs.sidebarTab = 'compares';
    savePrefs();
    renderSidebar();
  });
  act('side-new', () => {
    if (state.prefs.sidebarTab === 'compares') {
      state.activeCmpId = null;
      setView('compare');
    } else newChat();
  });
  act('new-chat', () => newChat());
  act('new-compare', () => {
    state.activeCmpId = null;
    setView('compare');
  });
  act('open-conv', (el) => openConversation(el.getAttribute('data-id')));
  act('open-cmp', (el) => setView('compare', { cmpId: el.getAttribute('data-id') }));
  act('retry-load', () => start());
  act('focus-search', () => focusSearch());

  AIWB.onInput('search', (el) => {
    state.search = el.value;
    renderSidebar();
  });

  function focusSearch() {
    if (mqMobile && mqMobile.matches && !state.drawerOpen) {
      state.drawerOpen = true;
      renderHeader();
    }
    const s = $('#side-search');
    if (s) {
      s.focus();
      s.select();
    }
  }

  /** 停止当前视图里正在生成的内容，有东西被停止时返回 true */
  function stopCurrentView() {
    const r = AIWB.runner;
    if (state.view === 'chat' && state.activeConvId) return r.stop('chat:' + state.activeConvId);
    if (state.view === 'compare' && state.activeCmpId) return r.stopPrefix('cmp:' + state.activeCmpId + ':') > 0;
    return false;
  }

  function bindGlobal() {
    document.addEventListener('keydown', (e) => {
      const key = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault();
        focusSearch();
        return;
      }
      if (e.key === 'Escape') {
        if (AIWB.dom.isMenuOpen()) {
          AIWB.dom.closeMenu(true);
          return;
        }
        if (AIWB.dom.isDialogOpen()) return;
        if (stopCurrentView()) {
          e.preventDefault();
          return;
        }
        if (state.drawerOpen) {
          state.drawerOpen = false;
          renderHeader();
        }
      }
    });
    root.addEventListener('online', () => {
      state.online = true;
      renderHeader();
      renderBanners();
    });
    root.addEventListener('offline', () => {
      state.online = false;
      renderHeader();
      renderBanners();
    });
    if (mqDark && mqDark.addEventListener)
      mqDark.addEventListener('change', () => {
        applyTheme();
        renderHeader();
      });
    if (mqMobile && mqMobile.addEventListener)
      mqMobile.addEventListener('change', () => {
        state.drawerOpen = false;
        renderAll();
      });
    document.addEventListener('securitypolicyviolation', (e) => {
      state.cspViolations.push({ uri: e.blockedURI || '', at: Date.now() });
      if (state.cspViolations.length > 20) state.cspViolations.shift();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') AIWB.persist.flush();
    });
    root.addEventListener('pagehide', () => AIWB.persist.flush());
    root.addEventListener('beforeunload', (e) => {
      if (AIWB.runner && AIWB.runner.count() > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
    AIWB.persist.onWarning((code) => {
      state.storageWarning = code;
      renderBanners();
    });
  }

  /* ---------- 启动 ---------- */

  let bound = false;

  async function start() {
    if (!bound) {
      bound = true;
      AIWB.dom.init();
      state.prefs = AIWB.persist.loadPrefs();
      AIWB.i18n.setLang(state.prefs.lang);
      applyTheme();
      AIWB.i18n.apply(document);
      bindGlobal();
      const logo = $('#app-logo');
      if (logo) logo.innerHTML = AIWB.LOGO;
      $$('[data-icon]').forEach((el) => {
        el.insertAdjacentHTML('afterbegin', icon(el.getAttribute('data-icon')));
      });
    }
    state.loadError = null;
    state.ready = false;
    renderAll();
    const st = AIWB.persist.loadSettings();
    state.settings = S.mergeSecrets(st.settings, AIWB.persist.loadSecrets());
    state.settingsWarning = st.warning;
    if (st.migrated) saveSettings();
    try {
      const { mode } = await AIWB.persist.init();
      state.storageMode = mode;
      const recs = await AIWB.persist.loadRecords();
      state.conversations = new Map(recs.conversations.map((c) => [c.id, c]));
      state.compares = new Map(recs.compares.map((c) => [c.id, c]));
      state.corrupt = recs.corrupt;
    } catch (e) {
      state.loadError = e;
      renderAll();
      return;
    }
    const recent = Array.from(state.conversations.values()).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    if (recent) state.activeConvId = recent.id;
    else ensureActiveConv();
    state.view = state.prefs.sidebarTab === 'compares' && state.compares.size ? 'compare' : 'chat';
    if (state.view === 'compare')
      state.activeCmpId = Array.from(state.compares.values()).sort((a, b) => b.updatedAt - a.updatedAt)[0].id;
    state.ready = true;
    renderAll();
    document.documentElement.setAttribute('data-ready', 'true');
  }

  AIWB.views = AIWB.views || {};
  AIWB.app = {
    VERSION,
    state,
    t,
    start,
    renderAll,
    renderHeader,
    renderBanners,
    renderSidebar,
    renderMain,
    setView,
    setLang,
    applyTheme,
    effectiveDark,
    appTitle,
    providerById,
    usableProvider,
    resolveModel,
    modelLabel,
    modelLabelOf,
    demoModelName,
    modelGroups,
    modelOptionsHtml,
    isDemoMode,
    defaultModelKey,
    presetById,
    presetName,
    presetContent,
    presetLabelOf,
    presetOptionsHtml,
    systemPromptOf,
    newConversation,
    activeConv,
    activeCmp,
    ensureActiveConv,
    openConversation,
    newChat,
    saveConv,
    saveCmp,
    saveSettings,
    savePrefs,
    cmpTitle,
    isCspBlocked,
    isMobile: () => !!(mqMobile && mqMobile.matches)
  };

  document.addEventListener('DOMContentLoaded', () => start());
})(typeof self !== 'undefined' ? self : this);
