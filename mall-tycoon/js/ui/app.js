/* 商场物业经营模拟 · 界面主控：状态、操作分发（data-action）、快捷键、主题与语言、存档与自动存档、新手引导 */
(function (root) {
  'use strict';

  const Mall = (root.Mall = root.Mall || {});
  const UI = Mall.UI;
  const { $, $$, setHtml, toast, openDialog, closeDialog, refreshDialog, isOpen, confirmDialog } = UI;

  const TABS = ['dashboard', 'floor', 'ops', 'marketing', 'finance', 'log'];
  const THEME_ORDER = ['system', 'light', 'dark'];

  const B = root.MallBalance.BALANCE;
  const E = root.MallEngine.create(B);
  const Save = root.MallSave.create(B, E);
  const rules = root.MallRules.create(B, root.MallBalance.PARAM_DOCS, root.MallEvents);
  const packs = root.MallI18nPacks;

  function localStorageOrNull() {
    try {
      return root.localStorage || null;
    } catch (e) {
      return null;
    }
  }

  const app = {
    B,
    E,
    Save,
    rules,
    store: root.MallStore.create(localStorageOrNull(), Save),
    i18n: root.MallI18n.create(packs, 'zh'),
    F: root.MallFormat.create('zh'),
    s: null,
    prefs: null,
    actions: {},
    inputs: {},
    ui: {
      tab: 'dashboard',
      logFilter: 'all',
      staffPlan: null,
      unitId: null,
      nego: null,
      report: null,
      eventUid: null,
      helpTab: 'rules',
      tourStep: 0,
      loanAmount: B.finance.loanStep,
      ng: { difficulty: 'standard', funds: 'mid', trafficCond: 'normal', seed: '' },
      writeError: null,
      bannerDismissed: false
    },
    ready: false
  };
  app.t = (k, p) => app.i18n.t(k, p);
  UI.t = app.t;

  let derivedCache = null;
  app.derived = () => {
    if (!derivedCache) derivedCache = E.derive(app.s);
    return derivedCache;
  };

  // ———————————————————— 文案工具 ————————————————————

  app.tenantName = function (n) {
    const t = app.t;
    try {
      if (!n || typeof n !== 'object') return '?';
      const noun = t('name.noun.' + n.f + '.' + n.n);
      const base = n.p < 0 ? noun : t('name.tpl', { person: t('name.person.' + n.p), noun });
      return n.k ? t('name.dup', { name: base, k: n.k }) : base;
    } catch (e) {
      return '?';
    }
  };

  function paramValue(v) {
    if (v === null || v === undefined) return '';
    if (typeof v !== 'object') return String(v);
    if (typeof v.$t === 'string') return app.t(v.$t);
    if (typeof v.$money === 'number') return app.F.money(v.$money);
    if (typeof v.$pct === 'number') return app.F.pctSigned(v.$pct, 0);
    if (v.$name) return app.tenantName(v.$name);
    return '';
  }

  app.logText = function (x) {
    const p = {};
    const params = x && x.params && typeof x.params === 'object' ? x.params : {};
    for (const k of Object.keys(params)) p[k] = paramValue(params[k]);
    return app.t(x.key, p);
  };

  app.errText = function (r) {
    const code = r && r.error ? r.error : 'unknown';
    const key = 'err.' + code;
    return app.i18n.has(key) || (packs.zh && packs.zh[key]) ? app.t(key, r) : app.t('toast.error', { msg: code });
  };

  app.saveErrText = function (r) {
    const extra = r.extra || {};
    return app.t('save.err.' + (r.error || 'corrupt'), {
      path: r.path || '-',
      version: extra.version,
      supported: extra.supported
    });
  };

  app.formatTime = function (iso) {
    const d = new Date(iso);
    if (!iso || Number.isNaN(d.getTime())) return '—';
    try {
      return d.toLocaleString(app.i18n.lang === 'en' ? 'en-US' : 'zh-CN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch (e) {
      return d.toISOString().slice(0, 16).replace('T', ' ');
    }
  };

  app.autosaveInfo = function () {
    const r = app.store.read('auto');
    if (!r.ok || r.state.phase !== 'decision') return null;
    return { month: r.state.month };
  };

  // ———————————————————— 渲染 ————————————————————

  function applyStaticI18n() {
    const t = app.t;
    document.documentElement.lang = app.i18n.lang === 'en' ? 'en' : 'zh-CN';
    document.title = t('app.title');
    for (const el of $$('[data-i18n]')) el.textContent = t(el.dataset.i18n);
    for (const el of $$('[data-i18n-aria]')) el.setAttribute('aria-label', t(el.dataset.i18nAria));
    for (const el of $$('[data-i18n-title]')) el.setAttribute('title', t(el.dataset.i18nTitle));
  }

  function renderTop() {
    const { s, t, F } = app;
    const month = $('#monthPill');
    const cash = $('#cashPill');
    const endBtn = $('#endMonthBtn');
    if (s) {
      setHtml(
        month,
        UI.html`${UI.icon('calendar')}<b>${t('top.month', { year: E.yearOf(s.month), cal: E.calOf(s.month) })}</b><span class="muted">${t('top.monthOf', { m: s.month, total: B.game.months })}</span>`
      );
      setHtml(
        cash,
        UI.html`${UI.icon('cash')}<span class="muted">${t('top.cash')}</span><b class="${s.cash < 0 ? 'tone-bad' : ''}">${F.money(s.cash)}</b>`
      );
    } else {
      setHtml(month, UI.html`${UI.icon('calendar')}<span class="muted">${t('saves.noGame')}</span>`);
      setHtml(cash, '');
    }
    month.hidden = false;
    cash.hidden = !s;
    const over = s && s.phase === 'over';
    endBtn.dataset.action = over ? 'open-ending' : 'end-month';
    setHtml(
      endBtn,
      UI.html`${UI.icon(over ? 'trophy' : 'play')}<span>${over ? t('end.reopen') : t('top.endMonth')}</span>`
    );
    endBtn.title = over ? '' : t('top.endMonth') + ' (' + t('top.endMonthHint') + ')';
    endBtn.disabled = !s;
    const theme = app.prefs.theme;
    const themeBtn = $('#themeBtn');
    setHtml(themeBtn, UI.icon(theme === 'dark' ? 'moon' : theme === 'light' ? 'sun' : 'system'));
    themeBtn.setAttribute('aria-label', t('top.theme.' + theme));
    themeBtn.title = t('top.theme.' + theme);
    const soundBtn = $('#soundBtn');
    setHtml(soundBtn, UI.icon(app.prefs.sound ? 'soundOn' : 'soundOff'));
    soundBtn.setAttribute('aria-label', t(app.prefs.sound ? 'top.soundOn' : 'top.soundOff'));
    soundBtn.title = t(app.prefs.sound ? 'top.soundOn' : 'top.soundOff');
    soundBtn.setAttribute('aria-pressed', String(!!app.prefs.sound));
    for (const b of $$('#tabs [data-tab]')) {
      const on = b.dataset.tab === app.ui.tab;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    const banner = $('#storageBanner');
    const msg = app.ui.writeError
      ? t('banner.storageWrite', { reason: app.saveErrText({ error: app.ui.writeError }) })
      : app.store.degraded
        ? t('banner.storage')
        : '';
    banner.hidden = !msg || app.ui.bannerDismissed;
    $('#storageBannerText').textContent = msg;
  }

  function renderMain() {
    const view = UI.views[app.ui.tab] || UI.views.dashboard;
    const main = $('#main');
    try {
      setHtml(main, view(app));
    } catch (e) {
      setHtml(
        main,
        UI.html`<div class="empty-state error-state" role="alert"><p>${app.t('common.error', { msg: e.message })}</p>
          <button type="button" class="btn" data-action="tab" data-tab="dashboard">${app.t('common.retry')}</button></div>`
      );
      if (root.console) root.console.error(e);
    }
    main.setAttribute('aria-labelledby', 'tab-' + app.ui.tab);
  }

  app.render = function () {
    derivedCache = null;
    renderTop();
    renderMain();
    UI.refreshAllDialogs();
    highlightTour();
  };

  function setTab(tab) {
    if (!TABS.includes(tab)) return;
    app.ui.tab = tab;
    app.render();
  }

  // ———————————————————— 存储 ————————————————————

  function autosave() {
    if (!app.s) return;
    const r = app.store.write('auto', app.s);
    if (!r.ok) {
      app.ui.writeError = r.error;
      app.ui.bannerDismissed = false;
      toast(app.t('toast.autosaveFailed', { reason: app.saveErrText(r) }), 'bad');
    } else app.ui.writeError = null;
  }

  function savePrefs() {
    const r = app.store.savePrefs(app.prefs);
    if (!r.ok && !app.store.degraded) app.ui.writeError = r.error;
  }

  function setState(state) {
    app.s = state;
    app.ui.staffPlan = null;
    app.ui.unitId = null;
    app.ui.nego = null;
    app.ui.eventUid = null;
    app.ui.report = null;
    for (const id of ['unit', 'event', 'settle', 'ending']) closeDialog(id, true);
  }

  const inProgress = () =>
    app.s && app.s.phase === 'decision' && (app.s.month > 1 || app.s.history.length > 0 || app.s.log.length > 1);

  // ———————————————————— 主题与语言 ————————————————————

  const mq = root.matchMedia ? root.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() {
    const pref = app.prefs.theme;
    const dark = pref === 'dark' || (pref === 'system' && mq && mq.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }

  function applyLang() {
    app.i18n.setLang(app.prefs.lang);
    app.F = root.MallFormat.create(app.i18n.lang);
    applyStaticI18n();
  }

  // ———————————————————— 流程 ————————————————————

  function openWelcome() {
    openDialog({ id: 'welcome', size: 'sm', render: () => UI.dialogs.welcome(app) });
  }

  function openNewGame() {
    app.ui.ng.seed = '';
    openDialog({ id: 'newgame', size: 'md', render: () => UI.dialogs.newGame(app) });
  }

  function startGame() {
    const ng = app.ui.ng;
    const s = E.newGame({ seed: ng.seed, difficulty: ng.difficulty, funds: ng.funds, trafficCond: ng.trafficCond });
    setState(s);
    app.ui.tab = 'dashboard';
    closeDialog('newgame', true);
    closeDialog('welcome', true);
    autosave();
    app.render();
    if (!app.prefs.tutorialDone) openTour(0);
  }

  function openEvent() {
    if (!app.s || !app.s.pending.length) return;
    if (!app.ui.eventUid || !app.s.pending.some((e) => e.uid === app.ui.eventUid))
      app.ui.eventUid = app.s.pending[0].uid;
    UI.sound.play('event');
    openDialog({ id: 'event', size: 'md', kind: 'event', render: () => UI.dialogs.event(app) });
  }

  function openEnding() {
    if (!app.s || !app.s.ended) return;
    UI.sound.play(app.s.ended.passed ? 'good' : 'bad');
    openDialog({ id: 'ending', size: 'lg', render: () => UI.dialogs.ending(app) });
  }

  function afterSettlement() {
    if (!app.s) return;
    if (app.s.ended) openEnding();
    else if (app.s.pending.length) openEvent();
  }

  function countUp(el) {
    if (!el || UI.prefersReducedMotion()) return;
    const target = Number(el.dataset.count) || 0;
    const t0 = performance.now();
    const dur = 650;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      el.textContent = app.F.moneySigned(Math.round(target * eased));
      if (k < 1 && document.contains(el)) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function endMonth() {
    const s = app.s;
    if (!s || app.busy) return;
    if (s.phase !== 'decision') return openEnding();
    if (s.pending.length) {
      toast(app.t('toast.pendingFirst', { n: s.pending.length }), 'warn');
      return openEvent();
    }
    app.busy = true;
    try {
      const r = E.endMonth(s);
      if (!r.ok) return toast(app.errText(r), 'bad');
      app.ui.report = r.report;
      app.ui.staffPlan = null;
      app.ui.nego = null;
      autosave();
      UI.sound.play(r.report.net >= 0 ? 'endMonth' : 'bad');
      app.render();
      const dlg = openDialog({
        id: 'settle',
        size: 'md',
        kind: 'settle',
        render: () => UI.dialogs.settlement(app),
        onClose: afterSettlement
      });
      countUp($('.settle-net', dlg));
    } finally {
      app.busy = false;
    }
  }

  // ———————————————————— 引导 ————————————————————

  function highlightTour() {
    for (const el of $$('.tour-target')) el.classList.remove('tour-target');
    if (!isOpen('tour')) return;
    const st = UI.dialogs.TOUR[app.ui.tourStep];
    if (st && st.target) {
      const el = $(st.target);
      if (el) el.classList.add('tour-target');
    }
  }

  function openTour(i) {
    app.ui.tourStep = i;
    const st = UI.dialogs.TOUR[i];
    if (st.tab) app.ui.tab = st.tab;
    if (isOpen('tour')) app.render();
    else {
      app.render();
      openDialog({ id: 'tour', size: 'sm', kind: 'tour', render: () => UI.dialogs.tour(app), onClose: finishTour });
      highlightTour();
    }
  }

  function finishTour() {
    app.prefs.tutorialDone = true;
    savePrefs();
    for (const el of $$('.tour-target')) el.classList.remove('tour-target');
  }

  // ———————————————————— 存档操作 ————————————————————

  const slotName = (slot) => (slot === 'auto' ? app.t('saves.auto') : app.t('saves.slot', { n: slot }));

  async function slotSave(slot) {
    if (!app.s) return;
    const cur = app.store.list().find((x) => x.slot === slot);
    if (cur && cur.status !== 'empty') {
      const ok = await confirmDialog({
        title: app.t('common.dangerTitle'),
        message:
          cur.status === 'corrupt'
            ? app.t('saves.confirmOverwriteCorrupt', { slot: slotName(slot) })
            : app.t('saves.confirmOverwrite', { slot: slotName(slot), m: cur.summary.month }),
        confirm: app.t('saves.save'),
        danger: true
      });
      if (!ok) return;
    }
    const r = app.store.write(slot, app.s);
    if (r.ok) {
      app.ui.writeError = null;
      toast(app.t('saves.saved', { slot: slotName(slot) }), 'good');
    } else {
      app.ui.writeError = r.error;
      app.ui.bannerDismissed = false;
      toast(app.saveErrText(r), 'bad');
    }
    app.render();
  }

  async function loadParsed(r, okMsg) {
    if (inProgress()) {
      const ok = await confirmDialog({
        title: app.t('common.dangerTitle'),
        message: app.t('saves.confirmLoad', { m: app.s.month }),
        confirm: app.t('saves.load'),
        danger: true
      });
      if (!ok) return false;
    }
    setState(r.state);
    autosave();
    closeDialog('welcome', true);
    app.render();
    toast(okMsg + (r.migrated ? ' · ' + app.t('saves.migrated', { v: r.version }) : ''), 'good');
    if (app.s.ended) openEnding();
    else if (app.s.pending.length) openEvent();
    return true;
  }

  async function slotLoad(slot) {
    const r = app.store.read(slot);
    if (!r.ok) return toast(app.t('saves.loadFailed', { reason: app.saveErrText(r) }), 'bad');
    const ok = await loadParsed(r, app.t('saves.loaded', { slot: slotName(slot), m: r.state.month }));
    if (ok) closeDialog('saves', true);
  }

  async function slotDelete(slot) {
    const ok = await confirmDialog({
      title: app.t('common.dangerTitle'),
      message: app.t('saves.confirmDelete', { slot: slotName(slot) }),
      confirm: app.t('saves.delete'),
      danger: true
    });
    if (!ok) return;
    const r = app.store.remove(slot);
    toast(r.ok ? app.t('saves.deleted', { slot: slotName(slot) }) : app.saveErrText(r), r.ok ? 'info' : 'bad');
    app.render();
  }

  function exportSave() {
    if (!app.s) return;
    const name = Save.fileName(app.s);
    UI.download(name, JSON.stringify(Save.serialize(app.s), null, 2));
    toast(app.t('saves.exported', { file: name }), 'good');
  }

  async function importFile(file) {
    let text;
    try {
      text = await UI.readFileText(file, 5 * 1024 * 1024);
    } catch (e) {
      const code = e && e.message === 'tooLarge' ? 'tooLarge' : 'read';
      return toast(app.t('saves.importFailed', { reason: app.saveErrText({ error: code }) }), 'bad');
    }
    const r = Save.parse(text);
    if (!r.ok) return toast(app.t('saves.importFailed', { reason: app.saveErrText(r) }), 'bad');
    const ok = await loadParsed(r, app.t('saves.imported', { m: r.state.month }));
    if (ok) closeDialog('saves', true);
  }

  // ———————————————————— 招商 ————————————————————

  function initNego(unitId, uid) {
    const s = app.s;
    const u = E.UNIT[unitId];
    const us = E.unitState(s, unitId);
    const p = s.prospects.find((x) => x.uid === uid);
    if (!p) return;
    const opts = E.leaseOptionsFor(p.format);
    const lease = opts.includes(p.leasePref) ? p.leasePref : opts[opts.length - 1];
    const maxFree = p.format === 'popup' ? 0 : Math.min(B.leasing.maxFree, lease - 1);
    app.ui.nego = {
      unitId,
      uid,
      rent: Math.max(1, Math.round(E.marketRent(s, u, us, p.format) * 0.95)),
      lease,
      free: Math.min(p.fitout, maxFree),
      pct: 0
    };
  }

  function result(r, okText, kind) {
    if (!r.ok) {
      toast(app.errText(r), 'bad');
      return false;
    }
    if (okText) toast(okText, kind || 'good');
    return true;
  }

  // ———————————————————— 操作表 ————————————————————

  function registerActions(map) {
    Object.assign(app.actions, map);
  }
  function registerInputs(map) {
    Object.assign(app.inputs, map);
  }

  registerActions({
    tab: (el) => {
      if (el.dataset.tab) setTab(el.dataset.tab);
    },
    'new-game': async () => {
      if (inProgress()) {
        const ok = await confirmDialog({
          title: app.t('common.dangerTitle'),
          message: app.t('ng.confirmReplace', { m: app.s.month }),
          confirm: app.t('ng.start'),
          danger: true
        });
        if (!ok) return;
      }
      closeDialog('ending', true);
      openNewGame();
    },
    'ng-set': (el) => {
      app.ui.ng[el.dataset.key] = el.dataset.value;
      refreshDialog('newgame');
    },
    'ng-start': () => startGame(),
    'welcome-continue': () => {
      const r = app.store.read('auto');
      if (!r.ok) return toast(app.t('saves.loadFailed', { reason: app.saveErrText(r) }), 'bad');
      setState(r.state);
      closeDialog('welcome', true);
      app.render();
      if (app.s.pending.length) openEvent();
    },
    'open-saves': () => openDialog({ id: 'saves', size: 'md', render: () => UI.dialogs.saves(app) }),
    'open-help': () => openDialog({ id: 'help', size: 'lg', render: () => UI.dialogs.help(app) }),
    'help-tab': (el) => {
      app.ui.helpTab = el.dataset.tab;
      refreshDialog('help');
      const body = $('[data-dialog="help"] .dlg-body');
      if (body) body.scrollTop = 0;
    },
    'open-shortcuts': () => openDialog({ id: 'shortcuts', size: 'sm', render: () => UI.dialogs.shortcuts(app) }),
    'toggle-sound': () => {
      app.prefs.sound = !app.prefs.sound;
      UI.sound.setEnabled(app.prefs.sound);
      savePrefs();
      renderTop();
    },
    'cycle-theme': () => {
      app.prefs.theme = THEME_ORDER[(THEME_ORDER.indexOf(app.prefs.theme) + 1) % THEME_ORDER.length];
      applyTheme();
      savePrefs();
      app.render();
    },
    'toggle-lang': () => {
      app.prefs.lang = app.i18n.lang === 'en' ? 'zh' : 'en';
      applyLang();
      savePrefs();
      app.render();
    },
    'banner-dismiss': () => {
      app.ui.bannerDismissed = true;
      renderTop();
    },
    'end-month': () => endMonth(),
    'open-ending': () => openEnding(),
    'open-event': () => openEvent(),
    'dialog-close': (el) => closeDialog(el.dataset.dialogId),
    'confirm-yes': () => UI.pendingConfirm && UI.pendingConfirm(true),
    'confirm-no': () => UI.pendingConfirm && UI.pendingConfirm(false),
    'settle-close': () => closeDialog('settle'),
    'settle-events': () => closeDialog('settle'),
    'settle-ending': () => closeDialog('settle'),
    'event-choose': (el) => {
      const s = app.s;
      const ev = s && s.pending.find((x) => x.uid === el.dataset.uid);
      if (!ev) return;
      const r = E.respondEvent(s, ev.uid, el.dataset.opt);
      if (!result(r)) return;
      const branch = r.branch ? ' · ' + app.t(r.branch === 'then' ? 'evt.branchThen' : 'evt.branchElse') : '';
      toast(
        app.t('evt.done', {
          event: app.t('event.' + ev.id + '.title'),
          option: app.t('event.' + ev.id + '.opt.' + el.dataset.opt)
        }) + branch,
        r.branch === 'then' ? 'warn' : 'good'
      );
      UI.sound.play('click');
      app.ui.eventUid = s.pending.length ? s.pending[0].uid : null;
      if (!s.pending.length) closeDialog('event', true);
      app.render();
    },
    'open-unit': (el) => {
      if (!app.s || !el.dataset.unit) return;
      app.ui.unitId = el.dataset.unit;
      if (!app.ui.nego || app.ui.nego.unitId !== app.ui.unitId) app.ui.nego = null;
      openDialog({ id: 'unit', size: 'md', render: () => UI.dialogs.unit(app) });
    },
    'pick-prospect': (el) => {
      initNego(app.ui.unitId, el.dataset.uid);
      refreshDialog('unit');
      const rent = $('[data-dialog="unit"] [data-input="nego-rent"]');
      if (rent) rent.focus();
    },
    negotiate: () => {
      const s = app.s;
      const n = app.ui.nego;
      if (!s || !n) return;
      const p = s.prospects.find((x) => x.uid === n.uid);
      if (!p) return;
      const name = app.tenantName(p.name);
      const r = E.negotiate(s, n.unitId, n.uid, { rent: n.rent, lease: n.lease, free: n.free, pct: n.pct });
      if (!result(r)) return;
      if (r.accepted) {
        toast(app.t('nego.accepted', { tenant: name, months: n.lease }), 'good');
        UI.sound.play('good');
        app.ui.nego = null;
      } else if (r.patience > 0) toast(app.t('nego.rejected', { tenant: name, left: r.patience }), 'warn');
      else {
        toast(app.t('nego.gone', { tenant: name }), 'bad');
        app.ui.nego = null;
      }
      app.render();
    },
    renewal: (el) => {
      const c = Number(el.dataset.change);
      const r = E.setRenewal(app.s, app.ui.unitId, c);
      if (result(r, app.t('toast.renewalSet', { v: app.F.pctSigned(c, 0), p: app.F.pct(r.chance || 0, 0) }), 'info'))
        app.render();
    },
    terminate: async () => {
      const s = app.s;
      const us = s && E.unitState(s, app.ui.unitId);
      if (!us || !us.lease) return;
      const u = E.UNIT[us.id];
      const cost = Math.round(B.leasing.terminationMonths * us.lease.rent * u.area);
      const ok = await confirmDialog({
        title: app.t('common.dangerTitle'),
        message: app.t('unitDlg.terminateConfirm', {
          tenant: app.tenantName(us.lease.tenant.name),
          cost: app.F.money(cost),
          deposit: app.F.money(us.lease.deposit)
        }),
        confirm: app.t('unitDlg.terminate'),
        danger: true
      });
      if (!ok) return;
      const r = E.terminate(s, us.id);
      if (result(r, app.t('toast.terminated', { cost: app.F.money(r.cost || 0) }))) app.render();
    },
    renovate: (el) => {
      const r = E.renovate(app.s, app.ui.unitId, el.dataset.kind);
      if (result(r, app.t('toast.renovate', { unit: app.ui.unitId, cost: app.F.money(r.cost || 0) }))) app.render();
    },
    'staff-inc': (el) => changeStaff(el.dataset.dept, 1),
    'staff-dec': (el) => changeStaff(el.dataset.dept, -1),
    'staff-reset': () => {
      app.ui.staffPlan = null;
      app.render();
    },
    'staff-apply': () => {
      const plan = app.ui.staffPlan;
      if (!plan) return;
      const r = E.applyStaffPlan(app.s, plan);
      if (result(r, app.t('toast.staffApplied', { cost: app.F.money(r.cost || 0) }))) {
        app.ui.staffPlan = null;
        app.render();
      }
    },
    train: (el) => {
      const d = el.dataset.dept;
      const r = E.train(app.s, d);
      if (result(r, app.t('toast.trained', { dept: app.t('dept.' + d), cost: app.F.money(r.cost || 0) }))) app.render();
    },
    maint: (el) => {
      if (result(E.setMaintenance(app.s, el.dataset.equip, el.dataset.mode))) app.render();
    },
    overhaul: (el) => {
      const id = el.dataset.equip;
      const r = E.overhaul(app.s, id);
      if (result(r, app.t('toast.overhaul', { equip: app.t('equip.' + id), cost: app.F.money(r.cost || 0) })))
        app.render();
    },
    retrofit: () => {
      const r = E.retrofit(app.s);
      if (result(r, app.t('toast.retrofit', { cost: app.F.money(r.cost || 0) }))) app.render();
    },
    'fire-prep': () => {
      const r = E.firePrep(app.s);
      if (result(r, app.t('toast.prep', { cost: app.F.money(r.cost || 0) }))) app.render();
    },
    insurance: (el) => {
      const tier = el.dataset.tier;
      if (result(E.setInsurance(app.s, tier), app.t('toast.insurance', { tier: app.t('ins.' + tier) }), 'info'))
        app.render();
    },
    borrow: () => {
      const s = app.s;
      const a = Math.min(
        app.ui.loanAmount,
        Math.floor(app.derived().loan.available / B.finance.loanStep) * B.finance.loanStep
      );
      const r = E.borrow(s, a);
      if (result(r, app.t('toast.borrowed', { v: app.F.money(a) }))) app.render();
    },
    repay: () => {
      const s = app.s;
      const a = Math.min(app.ui.loanAmount, s.loan);
      const r = E.repay(s, a);
      if (result(r, app.t('toast.repaid', { v: app.F.money(a) }))) app.render();
    },
    'log-filter': (el) => {
      app.ui.logFilter = el.dataset.filter;
      app.render();
    },
    'slot-save': (el) => slotSave(el.dataset.slot),
    'slot-load': (el) => slotLoad(el.dataset.slot),
    'slot-delete': (el) => slotDelete(el.dataset.slot),
    'export-save': () => exportSave(),
    'import-save': () => {
      const input = $('#importFile');
      input.value = '';
      input.click();
    },
    'tour-next': () => openTour(Math.min(UI.dialogs.TOUR.length - 1, app.ui.tourStep + 1)),
    'tour-prev': () => openTour(Math.max(0, app.ui.tourStep - 1)),
    'tour-skip': () => closeDialog('tour')
  });

  function changeStaff(dept, d) {
    const s = app.s;
    if (!s) return;
    const plan = app.ui.staffPlan || {};
    const cur = plan[dept] !== undefined ? plan[dept] : s.staff[dept].n;
    const next = Math.max(0, Math.min(B.staff.maxHeadcount, cur + d));
    plan[dept] = next;
    app.ui.staffPlan = plan;
    app.render();
  }

  registerInputs({
    'mk-spend': (el, ev) => {
      const c = el.dataset.channel;
      const r = E.setMarketing(app.s, c, Number(el.value));
      if (!r.ok) return toast(app.errText(r), 'bad');
      if (ev.type === 'change') return app.render();
      derivedCache = null;
      const live = $('[data-live="mk-' + c + '"]');
      if (live) live.textContent = app.F.money(app.s.marketing[c]);
      const boost = $('[data-live="mk-' + c + '-boost"]');
      if (boost) boost.textContent = app.t('mk.channelBoost', { v: app.F.pct(app.derived().marketing.per[c], 1) });
    },
    'loan-amount': (el) => {
      app.ui.loanAmount = Number(el.value) || B.finance.loanStep;
    },
    'ng-seed': (el) => {
      app.ui.ng.seed = el.value;
    },
    'nego-rent': (el, ev) => {
      const n = app.ui.nego;
      if (!n) return;
      const v = Number(el.value);
      if (Number.isFinite(v) && v > 0) n.rent = Math.min(5000, v);
      if (ev.type === 'change' || ev.type === 'input') refreshDialog('unit');
    },
    'nego-lease': (el) => {
      const n = app.ui.nego;
      if (!n) return;
      n.lease = Number(el.value);
      n.free = Math.min(n.free, Math.max(0, n.lease - 1), B.leasing.maxFree);
      refreshDialog('unit');
    },
    'nego-free': (el) => {
      if (app.ui.nego) app.ui.nego.free = Number(el.value);
      refreshDialog('unit');
    },
    'nego-pct': (el) => {
      if (app.ui.nego) app.ui.nego.pct = Number(el.value);
      refreshDialog('unit');
    }
  });

  // ———————————————————— 事件绑定 ————————————————————

  function onClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') {
      // 点在弹窗遮罩上：关闭可关闭的最上层弹窗
      const top = UI.topDialog();
      if (top && top.closable && e.target === top.el && top.kind !== 'tour') closeDialog(top.id);
      return;
    }
    const fn = app.actions[el.dataset.action];
    if (typeof fn !== 'function') return;
    e.preventDefault();
    if (el.dataset.busyGuard) {
      if (el.dataset.busy) return;
      el.dataset.busy = '1';
      setTimeout(() => delete el.dataset.busy, 400);
    }
    try {
      const r = fn(el, e);
      if (r && typeof r.catch === 'function')
        r.catch((err) => toast(app.t('toast.error', { msg: err.message }), 'bad'));
    } catch (err) {
      toast(app.t('toast.error', { msg: err.message }), 'bad');
      if (root.console) root.console.error(err);
    }
  }

  function onInput(e) {
    const el = e.target.closest('[data-input]');
    if (!el) return;
    const fn = app.inputs[el.dataset.input];
    if (typeof fn !== 'function') return;
    // 数字输入框边打字边刷新会把光标弄丢：input 时只记值，change（失焦 / 回车）时再刷新
    if (el.dataset.input === 'nego-rent' && e.type === 'input') {
      const v = Number(el.value);
      if (app.ui.nego && Number.isFinite(v) && v > 0) app.ui.nego.rent = Math.min(5000, v);
      return;
    }
    if (el.tagName === 'SELECT' && e.type === 'input') return;
    fn(el, e);
  }

  function onKey(e) {
    UI.trapFocus(e);
    if (e.key === 'Escape') {
      const top = UI.topDialog();
      if (top && top.closable) {
        e.preventDefault();
        closeDialog(top.id);
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = (e.target && e.target.tagName ? e.target.tagName : '').toLowerCase();
    if (['input', 'select', 'textarea'].includes(tag) || (e.target && e.target.isContentEditable)) return;
    const top = UI.topDialog();
    if (top && top.kind !== 'tour') return;
    const onButton = tag === 'button' || tag === 'a' || tag === 'summary';
    if ((e.key === ' ' || e.key === 'Enter') && !onButton && !top) {
      e.preventDefault();
      endMonth();
    } else if (e.key === '?') {
      e.preventDefault();
      app.actions['open-shortcuts']();
    } else if (/^[1-6]$/.test(e.key)) {
      setTab(TABS[Number(e.key) - 1]);
    } else if (e.key === 's' || e.key === 'S') app.actions['open-saves']();
    else if (e.key === 'h' || e.key === 'H') app.actions['open-help']();
    else if (e.key === 't' || e.key === 'T') app.actions['cycle-theme']();
    else if (e.key === 'l' || e.key === 'L') app.actions['toggle-lang']();
    else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.closest && e.target.closest('#tabs')) {
      const i = TABS.indexOf(app.ui.tab);
      const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
      setTab(next);
      const b = $('#tab-' + next);
      if (b) b.focus();
    }
  }

  function init() {
    app.prefs = app.store.loadPrefs();
    UI.sound.setEnabled(false);
    if (app.prefs.sound) UI.sound.setEnabled(true);
    applyTheme();
    applyLang();
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', () => {
        if (app.prefs.theme === 'system') applyTheme();
      });
    }
    document.addEventListener('click', onClick);
    document.addEventListener('input', onInput);
    document.addEventListener('change', onInput);
    document.addEventListener('keydown', onKey);
    $('#importFile').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importFile(f);
    });
    app.render();
    openWelcome();
    app.ready = true;
  }

  Mall.app = app;
  Mall.app.registerActions = registerActions;
  Mall.app.registerInputs = registerInputs;
  Mall.app.setTab = setTab;
  Mall.app.TABS = TABS;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof self !== 'undefined' ? self : this);
