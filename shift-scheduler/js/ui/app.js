/* 应用外壳：状态、存储、语言、主题、导航、横幅、提示、对话框、求解 / 诊断调度、导出
 * 各页面在 views-setup.js / views-results.js 里注册到 ShiftApp.views。
 */
(function (root) {
  'use strict';
  const { h, icon, button, clear } = root.ShiftDom;
  const Dom = root.ShiftDom;
  const M = root.ShiftModel;
  const Store = root.ShiftStorage;
  const I18N = root.ShiftI18n;
  const IO = root.ShiftIO;
  const Dg = root.ShiftDiagnose;
  const Desc = root.ShiftDescribe;
  const Samples = root.ShiftSamples;
  const Engine = root.ShiftEngine;

  const VIEWS = [
    { id: 'period', icon: 'calendar' },
    { id: 'people', icon: 'users' },
    { id: 'shifts', icon: 'clock' },
    { id: 'demand', icon: 'grid' },
    { id: 'rules', icon: 'shield' },
    { id: 'objectives', icon: 'sliders' },
    { id: 'results', icon: 'table' },
    { id: 'data', icon: 'database' }
  ];

  const App = {
    VIEWS,
    views: {},
    store: null,
    i18n: null,
    t: (k) => k,
    state: {
      project: null,
      prefs: { lang: 'zh-CN', theme: 'system', view: 'period', welcomeDismissed: false, sampleNoticeHidden: '' },
      view: 'period',
      firstRun: false,
      run: null,
      lastSolve: null,
      diagnosis: null,
      saveState: 'saved',
      storageIssue: null,
      diffWith: null,
      externalChange: false
    }
  };
  root.ShiftApp = App;

  // ---------- 语言与主题 ----------

  function setLang(lang) {
    App.i18n = I18N.create(root.ShiftLocales, lang);
    App.t = App.i18n.t;
    App.state.prefs.lang = App.i18n.lang;
    document.documentElement.lang = App.i18n.lang;
    document.title = App.t('app.title');
  }

  function effectiveTheme() {
    const th = App.state.prefs.theme;
    if (th === 'light' || th === 'dark') return th;
    return root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  // 主题三档循环：跟随系统 → 浅色 → 深色 → 跟随系统（D-33）/ three-way cycle: system → light → dark → system
  const THEMES = ['system', 'light', 'dark'];
  const THEME_ICON = { system: 'monitor', light: 'sun', dark: 'moon' };
  function nextTheme(th) {
    return THEMES[(Math.max(0, THEMES.indexOf(th)) + 1) % THEMES.length];
  }

  function applyTheme() {
    const th = App.state.prefs.theme;
    if (th === 'light' || th === 'dark') document.documentElement.dataset.theme = th;
    else delete document.documentElement.dataset.theme;
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', th === 'light' ? 'light' : th === 'dark' ? 'dark' : 'light dark');
  }

  App.setTheme = function (theme) {
    App.state.prefs.theme = theme;
    applyTheme();
    savePrefs();
    renderChrome();
  };

  App.setLang = function (lang) {
    setLang(lang);
    savePrefs();
    App.render();
  };

  function savePrefs() {
    App.store.savePrefs(App.state.prefs);
  }

  // ---------- 存储 ----------

  const saveNow = () => {
    const r = App.store.save(App.state.project);
    if (r.ok) App.state.saveState = 'saved';
    else App.state.saveState = r.error === 'protected' ? 'protected' : 'memory';
    renderSaveStatus();
  };
  const saveLater = Dom.debounce(saveNow, 350);

  App.save = function () {
    App.state.saveState = 'saving';
    renderSaveStatus();
    saveLater();
  };

  // ---------- 项目修改 ----------

  /**
   * 修改项目：mutator 直接改传入的项目对象，之后统一规范化、保存、重绘。
   * @param {function(object): void} mutator
   * @param {{render?: boolean}} [opts]
   */
  App.update = function (mutator, opts) {
    const o = opts || {};
    mutator(App.state.project);
    App.state.project = M.normalizeProject(App.state.project);
    App.save();
    if (o.render !== false) App.render();
  };

  /** 可撤销的修改：先存快照，提示条里提供「撤销」 */
  App.undoable = function (message, mutator) {
    const before = M.clone(App.state.project);
    App.update(mutator);
    App.toast(message, {
      kind: 'info',
      action: {
        label: App.t('common.undo'),
        onClick: () => {
          App.state.project = M.normalizeProject(before);
          App.save();
          App.render();
        }
      }
    });
  };

  App.replaceProject = function (project, opts) {
    App.state.project = M.normalizeProject(project);
    App.state.lastSolve = null;
    App.state.diagnosis = null;
    App.state.diffWith = null;
    App.save();
    if (!(opts && opts.keepView)) App.go(App.state.project.plans.length ? 'results' : 'period');
    else App.render();
  };

  App.loadSample = async function (id) {
    const p = Samples.build(id, App.i18n.lang);
    if (!p) return;
    if (
      hasUserData() &&
      !(await App.confirm({
        title: App.t('data.loadSampleTitle'),
        message: App.t('data.loadSampleConfirm', { name: p.meta.name }),
        confirmLabel: App.t('data.load'),
        danger: true
      }))
    )
      return;
    App.state.prefs.welcomeDismissed = true;
    App.state.prefs.sampleNoticeHidden = '';
    savePrefs();
    App.replaceProject(p, { keepView: true });
    App.toast(App.t('data.sampleLoaded', { name: p.meta.name }), { kind: 'success' });
    App.go('results');
  };

  App.newProject = async function () {
    if (
      hasUserData() &&
      !(await App.confirm({
        title: App.t('data.newTitle'),
        message: App.t('data.newConfirm'),
        confirmLabel: App.t('data.newBtn'),
        danger: true
      }))
    )
      return;
    App.state.prefs.welcomeDismissed = true;
    savePrefs();
    App.replaceProject(M.createProject({ lang: App.i18n.lang }), { keepView: true });
    App.go('period');
  };

  function hasUserData() {
    const p = App.state.project;
    return !!p && (p.people.length > 0 || p.plans.length > 0);
  }

  // ---------- 方案 ----------

  App.activePlan = function () {
    const p = App.state.project;
    return p.plans.find((x) => x.id === p.activePlanId) || null;
  };

  App.masks = function (plan) {
    return M.planToMasks(App.state.project, plan === undefined ? App.activePlan() : plan);
  };

  App.isStale = function (plan) {
    const pl = plan || App.activePlan();
    return !!pl && !!pl.meta.fingerprint && pl.meta.fingerprint !== M.solveFingerprint(App.state.project);
  };

  /**
   * 手动修改某人某天的班次（自动锁定这一格）。
   * @param {number} pi 人员下标
   * @param {number} d 天下标
   * @param {string[]} ids 班次 ID 列表，空数组 = 休息
   * @param {boolean} lock 是否锁定
   */
  App.setCell = function (pi, d, ids, lock) {
    App.update((p) => {
      const plan = p.plans.find((x) => x.id === p.activePlanId);
      if (!plan) return;
      const per = p.people[pi];
      const date = root.ShiftTime.addDays(p.period.start, d);
      const idx = root.ShiftTime.diffDays(plan.start, date);
      if (!plan.rows[per.id]) plan.rows[per.id] = new Array(plan.days).fill('');
      if (idx >= 0 && idx < plan.days) plan.rows[per.id][idx] = M.sortShiftIds(ids, p.shifts).join('+');
      plan.edited = true;
      const key = per.id + '|' + date;
      if (lock) p.locks[key] = M.sortShiftIds(ids, p.shifts).join('+');
      else delete p.locks[key];
    });
  };

  App.toggleLock = function (pi, d) {
    App.update((p) => {
      const per = p.people[pi];
      const date = root.ShiftTime.addDays(p.period.start, d);
      const key = per.id + '|' + date;
      if (key in p.locks) delete p.locks[key];
      else {
        const masks = M.planToMasks(
          p,
          p.plans.find((x) => x.id === p.activePlanId)
        );
        p.locks[key] = M.maskToIds(p, masks[pi * p.period.days + d]);
      }
    });
  };

  // ---------- 求解与诊断 ----------

  function preflight() {
    const p = App.state.project;
    if (!p.people.length) return 'noPeople';
    if (!p.shifts.length) return 'noShifts';
    return null;
  }

  App.solve = async function (overrides) {
    if (App.state.run) return;
    const err = preflight();
    if (err) {
      App.toast(App.t('err.' + err), { kind: 'error' });
      App.go(err === 'noPeople' ? 'people' : 'shifts');
      return;
    }
    const project = App.state.project;
    const fp = M.solveFingerprint(project);
    const opts = Object.assign(
      { seed: project.solver.seed, effort: project.solver.effort, timeLimitMs: project.solver.timeLimitSec * 1000 },
      overrides || {}
    );
    const run = { task: 'solve', progress: null, engine: null, startedAt: Date.now(), stopping: false };
    App.state.run = run;
    App.state.diffWith = null;
    if (App.state.view !== 'results') App.go('results');
    else App.render();
    const handle = Engine.run(
      'solve',
      { project, opts },
      {
        onProgress: (pr, engine) => {
          run.progress = pr;
          run.engine = engine;
          App.renderProgress();
        }
      }
    );
    run.engine = handle.engine;
    run.stop = handle.stop;
    let res;
    try {
      res = await handle.promise;
    } catch (e) {
      App.state.run = null;
      App.state.lastSolve = { status: 'crash', error: String((e && e.message) || e) };
      App.render();
      return;
    }
    App.state.run = null;
    res.meta.engine = handle.engine;
    App.state.lastSolve = { status: res.status, meta: res.meta, error: res.error };
    if (res.status === 'ok') {
      App.state.diagnosis = null;
      App.update((p) => {
        const plan = {
          id: M.uid('plan'),
          createdAt: new Date().toISOString(),
          start: p.period.start,
          days: p.period.days,
          rows: res.rows,
          edited: false,
          meta: {
            seed: opts.seed,
            effort: opts.effort,
            stoppedBy: res.meta.stoppedBy,
            elapsedMs: res.meta.elapsedMs,
            iterations: res.meta.iterations,
            engine: handle.engine,
            score: res.score.total,
            fingerprint: fp
          }
        };
        p.plans.unshift(plan);
        p.plans = p.plans.slice(0, M.LIMITS.maxPlans);
        p.activePlanId = plan.id;
      });
      App.toast(App.t('solve.done', { score: res.score.total, seconds: App.i18n.num(res.meta.elapsedMs / 1000, 1) }), {
        kind: 'success'
      });
    } else if (res.status === 'infeasible' || res.status === 'unknown') {
      App.render();
      await App.diagnose();
    } else if (res.status === 'stopped') {
      App.toast(App.t('solve.stopped'), { kind: 'info' });
      App.render();
    } else {
      App.toast(App.t('err.' + (res.error || 'solveFailed')), { kind: 'error' });
      App.render();
    }
  };

  App.diagnose = async function () {
    if (App.state.run) return;
    const project = App.state.project;
    const fp = M.solveFingerprint(project);
    const run = { task: 'diagnose', progress: null, engine: null, startedAt: Date.now() };
    App.state.run = run;
    App.render();
    const handle = Engine.run(
      'diagnose',
      { project, opts: { timeLimitMs: Math.max(10, project.solver.timeLimitSec) * 1000, seed: 7 } },
      {
        onProgress: (pr, engine) => {
          run.progress = pr;
          run.engine = engine;
          App.renderProgress();
        }
      }
    );
    run.engine = handle.engine;
    run.stop = handle.stop;
    try {
      const result = await handle.promise;
      App.state.diagnosis = { result, fingerprint: fp, at: Date.now() };
    } catch (e) {
      App.state.diagnosis = { error: String((e && e.message) || e), fingerprint: fp, at: Date.now() };
    }
    App.state.run = null;
    App.render();
  };

  App.stop = function () {
    const r = App.state.run;
    if (r && r.stop && !r.stopping) {
      r.stopping = true;
      r.stop();
      App.renderProgress();
    }
  };

  /** 应用放宽建议并重新求解（可撤销） */
  App.applySuggestion = async function (sug) {
    if (App.state.run) return;
    const before = M.clone(App.state.project);
    const desc = Desc.createDescriber(App.state.project, App.i18n);
    const text = desc.suggestion(sug);
    App.state.project = Dg.applyPatches(App.state.project, sug.patches);
    App.state.diagnosis = null;
    App.save();
    App.toast(App.t('diag.applied', { text }), {
      kind: 'info',
      timeout: 9000,
      action: {
        label: App.t('common.undo'),
        onClick: () => {
          App.state.project = M.normalizeProject(before);
          App.save();
          App.render();
        }
      }
    });
    await App.solve();
  };

  // ---------- 导出 ----------

  function baseName() {
    const p = App.state.project;
    return IO.safeFileName(p.meta.name || App.t('app.title')) + '-' + p.period.start;
  }

  App.exportJson = function () {
    Dom.download(baseName() + '.json', IO.exportProject(App.state.project), 'application/json');
    App.toast(App.t('export.jsonDone'), { kind: 'success' });
  };

  App.exportCsv = function () {
    const plan = App.activePlan();
    if (!plan) return;
    const csv = IO.toCsv(App.state.project, App.masks(plan), { t: App.t });
    Dom.download(baseName() + '.csv', csv, 'text/csv;charset=utf-8');
    App.toast(App.t('export.csvDone'), { kind: 'success' });
  };

  App.exportXlsx = function () {
    const plan = App.activePlan();
    if (!plan) return;
    if (!root.XLSX || !root.XLSX.CFB) {
      App.toast(App.t('err.noXlsx'), { kind: 'error' });
      return;
    }
    const dg = App.state.diagnosis;
    const bytes = root.ShiftXlsx.writeXlsx(root.XLSX, App.state.project, App.masks(plan), App.i18n, {
      plan,
      diagnosis: dg && dg.result && dg.fingerprint === M.solveFingerprint(App.state.project) ? dg.result : null,
      exportedAt: new Date().toISOString()
    });
    Dom.download(baseName() + '.xlsx', bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    App.toast(App.t('export.xlsxDone'), { kind: 'success' });
  };

  App.importJson = async function () {
    const file = await Dom.pickFile('.json,application/json');
    if (!file) return;
    if (file.size > IO.MAX_IMPORT_BYTES) {
      App.toast(App.t('import.err.tooLarge'), { kind: 'error' });
      return;
    }
    let text;
    try {
      text = await Dom.readText(file);
    } catch (e) {
      App.toast(App.t('import.err.read'), { kind: 'error' });
      return;
    }
    const r = IO.parseProject(text);
    if (!r.ok) {
      App.toast(App.t('import.failed', { reasons: App.i18n.list(r.errors.map((e) => App.t('import.err.' + e))) }), {
        kind: 'error',
        timeout: 9000
      });
      return;
    }
    const ok = await App.confirm({
      title: App.t('import.title'),
      message: App.t('import.confirm', {
        name: r.project.meta.name || file.name,
        people: r.project.people.length,
        plans: r.project.plans.length
      }),
      confirmLabel: App.t('import.btn'),
      danger: true
    });
    if (!ok) return;
    App.state.prefs.welcomeDismissed = true;
    savePrefs();
    App.replaceProject(r.project, { keepView: true });
    App.toast(App.t('import.done'), { kind: 'success' });
  };

  App.clearLocal = async function () {
    const ok = await App.confirm({
      title: App.t('data.clearTitle'),
      message: App.t('data.clearConfirm'),
      confirmLabel: App.t('data.clearBtn'),
      danger: true
    });
    if (!ok) return;
    App.store.releaseProtection();
    App.store.clearBackup();
    App.state.storageIssue = null;
    App.state.prefs.welcomeDismissed = false;
    savePrefs();
    App.replaceProject(M.createProject({ lang: App.i18n.lang }), { keepView: true });
    App.state.firstRun = true;
    App.go('period');
  };

  App.downloadBackup = function () {
    const raw = App.store.readBackup() || (App.state.storageIssue && App.state.storageIssue.raw) || '';
    Dom.download('shift-scheduler-raw-backup.txt', raw, 'text/plain;charset=utf-8');
  };

  App.discardCorrupt = async function () {
    const ok = await App.confirm({
      title: App.t('store.discardTitle'),
      message: App.t('store.discardConfirm'),
      confirmLabel: App.t('store.discardBtn'),
      danger: true
    });
    if (!ok) return;
    App.store.releaseProtection();
    App.state.storageIssue = null;
    saveNow();
    App.render();
  };

  // ---------- 提示条 ----------

  App.toast = function (message, opts) {
    const o = opts || {};
    const rootEl = document.getElementById('toast-root');
    const el = h(
      'div',
      { class: 'toast toast-' + (o.kind || 'info'), role: o.kind === 'error' ? 'alert' : 'status' },
      icon(o.kind === 'success' ? 'check' : o.kind === 'error' ? 'alert' : 'info', 18),
      h('span', { class: 'toast-text', text: message })
    );
    const close = () => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 180);
    };
    if (o.action) {
      el.appendChild(
        button({
          label: o.action.label,
          kind: 'link',
          onClick: () => {
            o.action.onClick();
            close();
          }
        })
      );
    }
    el.appendChild(
      button({ icon: 'x', kind: 'ghost', ariaLabel: App.t('common.close'), onClick: close, cls: 'btn-sm' })
    );
    rootEl.appendChild(el);
    while (rootEl.children.length > 4) rootEl.firstChild.remove();
    setTimeout(close, o.timeout || (o.kind === 'error' ? 8000 : 4500));
  };

  // ---------- 对话框 ----------

  /**
   * 打开模态对话框。
   * @param {{title: string, body: Node, actions?: Array<{label: string, kind?: string, onClick?: function(): (boolean|void)}>, wide?: boolean, onClose?: function}} o
   * @returns {{close: function, el: HTMLDialogElement}}
   */
  App.modal = function (o) {
    const prevFocus = document.activeElement;
    const dlg = h('dialog', { class: 'modal' + (o.wide ? ' modal-wide' : ''), 'aria-labelledby': 'dlg-title' });
    const close = () => {
      if (!dlg.open) return;
      dlg.close();
    };
    dlg.addEventListener('close', () => {
      dlg.remove();
      if (o.onClose) o.onClose();
      if (prevFocus && prevFocus.focus) prevFocus.focus();
    });
    dlg.addEventListener('cancel', (e) => {
      if (o.noEscape) e.preventDefault();
    });
    dlg.addEventListener('click', (e) => {
      if (e.target === dlg) close();
    });
    const actions = (o.actions || [{ label: App.t('common.close'), kind: 'secondary' }]).map((a) =>
      button({
        label: a.label,
        kind: a.kind || 'secondary',
        icon: a.icon,
        attrs: a.attrs,
        onClick: () => {
          const keep = a.onClick ? a.onClick() : undefined;
          if (keep !== false) close();
        }
      })
    );
    dlg.appendChild(
      h(
        'div',
        { class: 'modal-card' },
        h(
          'header',
          { class: 'modal-head' },
          h('h2', { id: 'dlg-title', text: o.title }),
          button({ icon: 'x', kind: 'ghost', ariaLabel: App.t('common.close'), onClick: close })
        ),
        h('div', { class: 'modal-body' }, o.body),
        h('footer', { class: 'modal-foot' }, actions)
      )
    );
    document.body.appendChild(dlg);
    dlg.showModal();
    const first =
      dlg.querySelector('.modal-body input, .modal-body select, .modal-body textarea, .modal-body button') ||
      dlg.querySelector('.modal-foot .btn-primary, .modal-foot .btn-danger') ||
      dlg.querySelector('.modal-foot button');
    if (first) first.focus();
    return { close, el: dlg };
  };

  /** 二次确认，返回 Promise<boolean> */
  App.confirm = function (o) {
    return new Promise((resolve) => {
      let result = false;
      App.modal({
        title: o.title,
        body: h('p', { class: 'confirm-text', text: o.message }),
        onClose: () => resolve(result),
        actions: [
          { label: App.t('common.cancel'), kind: 'secondary' },
          {
            label: o.confirmLabel || App.t('common.ok'),
            kind: o.danger ? 'danger' : 'primary',
            onClick: () => {
              result = true;
            }
          }
        ]
      });
    });
  };

  /** 单行文本输入框，返回 Promise<string|null> */
  App.prompt = function (o) {
    return new Promise((resolve) => {
      let result = null;
      const input = h('input', {
        type: 'text',
        class: 'input',
        value: o.value || '',
        maxlength: o.maxLength || 40,
        'aria-label': o.label
      });
      const m = App.modal({
        title: o.title,
        body: h('label', { class: 'field' }, h('span', { class: 'field-label', text: o.label }), input),
        onClose: () => resolve(result),
        actions: [
          { label: App.t('common.cancel') },
          {
            label: App.t('common.ok'),
            kind: 'primary',
            onClick: () => {
              result = input.value.trim();
            }
          }
        ]
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          result = input.value.trim();
          m.close();
        }
      });
      input.select();
    });
  };

  // ---------- 弹出菜单（日历格子编辑） ----------

  let openPopover = null;
  App.closePopover = function () {
    if (openPopover) {
      const p = openPopover;
      openPopover = null;
      p.el.remove();
      document.removeEventListener('mousedown', p.outside, true);
      document.removeEventListener('keydown', p.key, true);
      if (p.anchor && p.anchor.isConnected && p.restoreFocus) p.anchor.focus();
    }
  };

  /**
   * 在 anchor 旁边弹出内容。
   * @returns {HTMLElement} 弹层元素
   */
  App.popover = function (anchor, content, opts) {
    App.closePopover();
    const el = h('div', { class: 'popover', role: 'dialog', 'aria-label': (opts && opts.label) || '' }, content);
    document.body.appendChild(el);
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const hh = el.offsetHeight;
    let left = r.left + root.scrollX;
    let top = r.bottom + root.scrollY + 6;
    if (left + w > root.scrollX + document.documentElement.clientWidth - 8)
      left = root.scrollX + document.documentElement.clientWidth - w - 8;
    if (r.bottom + hh + 6 > root.innerHeight && r.top - hh - 6 > 0) top = r.top + root.scrollY - hh - 6;
    el.style.setProperty('left', Math.max(8, left) + 'px');
    el.style.setProperty('top', Math.max(8, top) + 'px');
    const outside = (e) => {
      if (!el.contains(e.target) && e.target !== anchor) {
        openPopover.restoreFocus = false;
        App.closePopover();
      }
    };
    const key = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        App.closePopover();
      }
    };
    openPopover = { el, anchor, outside, key, restoreFocus: true };
    document.addEventListener('mousedown', outside, true);
    document.addEventListener('keydown', key, true);
    const first = el.querySelector('[aria-checked="true"], button, input');
    if (first) first.focus();
    return el;
  };

  // ---------- 渲染 ----------

  App.go = function (view) {
    if (!VIEWS.some((v) => v.id === view)) view = 'period';
    if (location.hash !== '#/' + view) {
      history.replaceState(null, '', '#/' + view);
    }
    App.state.view = view;
    App.state.prefs.view = view;
    savePrefs();
    App.closePopover();
    App.render();
    const main = document.getElementById('main');
    if (main) main.scrollTop = 0;
    root.scrollTo(0, 0);
  };

  function renderSaveStatus() {
    const el = document.getElementById('save-status');
    if (!el) return;
    const st = App.state.saveState;
    el.textContent = App.t('save.' + st);
    el.className = 'save-status is-' + st;
  }

  function renderChrome() {
    const t = App.t;
    const p = App.state.project;
    document.getElementById('brand-title').textContent = t('app.title');
    document.getElementById('project-title').textContent = p.meta.name || t('app.untitled');
    const sampleBadge = document.getElementById('sample-badge');
    sampleBadge.hidden = !p.meta.sampleId;
    sampleBadge.textContent = t('app.sampleBadge');
    renderSaveStatus();
    const solveBtn = document.getElementById('btn-solve');
    const running = !!App.state.run;
    solveBtn.disabled = running;
    solveBtn.querySelector('span').textContent = running ? t('solve.running') : t('solve.btn');
    solveBtn.setAttribute('aria-busy', running ? 'true' : 'false');
    const langBtn = document.getElementById('btn-lang');
    langBtn.querySelector('span').textContent = App.i18n.lang === 'en' ? '中文' : 'EN';
    langBtn.setAttribute('aria-label', t('app.switchLang'));
    langBtn.title = t('app.switchLang');
    const themeBtn = document.getElementById('btn-theme');
    const pref = THEMES.includes(App.state.prefs.theme) ? App.state.prefs.theme : 'system';
    clear(themeBtn);
    themeBtn.appendChild(icon(THEME_ICON[pref], 18));
    const themeLabel = t('theme.button', { name: t('theme.' + pref) });
    themeBtn.setAttribute('aria-label', themeLabel);
    themeBtn.title = themeLabel;
    document.querySelector('.skip-link').textContent = t('app.skip');
    renderNav();
    renderBanners();
  }

  function navBadge(id) {
    const p = App.state.project;
    if (id === 'people') return String(p.people.length);
    if (id === 'shifts') return String(p.shifts.length);
    if (id === 'results') {
      if (App.state.diagnosis && App.state.diagnosis.result && App.state.diagnosis.result.status === 'conflict')
        return '!';
      return p.plans.length ? String(p.plans.length) : '';
    }
    return '';
  }

  function renderNav() {
    const nav = document.getElementById('nav');
    clear(nav);
    nav.setAttribute('aria-label', App.t('nav.label'));
    const list = h('ul', { class: 'nav-list' });
    VIEWS.forEach((v, i) => {
      const badge = navBadge(v.id);
      const a = h(
        'a',
        {
          href: '#/' + v.id,
          class: 'nav-link' + (App.state.view === v.id ? ' is-active' : ''),
          'aria-current': App.state.view === v.id ? 'page' : null
        },
        icon(v.icon, 18),
        h('span', { class: 'nav-text', text: App.t('nav.' + v.id) }),
        badge ? h('span', { class: 'nav-badge' + (badge === '!' ? ' is-alert' : ''), text: badge }) : null,
        i < 6 ? h('span', { class: 'nav-step', text: String(i + 1), 'aria-hidden': 'true' }) : null
      );
      list.appendChild(h('li', null, a));
    });
    nav.appendChild(list);
  }

  function banner(kind, text, actions) {
    return h(
      'div',
      { class: 'banner banner-' + kind, role: kind === 'danger' ? 'alert' : 'status' },
      icon(kind === 'danger' ? 'alert' : 'info', 18),
      h('div', { class: 'banner-text', text }),
      h('div', { class: 'banner-actions' }, actions || [])
    );
  }

  function renderBanners() {
    const el = document.getElementById('banners');
    clear(el);
    const t = App.t;
    const st = App.state;
    const issue = st.storageIssue;
    if (issue && (issue.status === 'corrupt' || issue.status === 'tooNew')) {
      el.appendChild(
        banner(
          'danger',
          t('store.' + issue.status, { backedUp: issue.backedUp ? t('store.backedUp') : t('store.notBackedUp') }),
          [
            button({
              label: t('store.downloadRaw'),
              kind: 'secondary',
              icon: 'download',
              cls: 'btn-sm',
              onClick: App.downloadBackup
            }),
            App.store.isProtected
              ? button({ label: t('store.discardBtn'), kind: 'danger', cls: 'btn-sm', onClick: App.discardCorrupt })
              : null
          ]
        )
      );
    }
    if (App.store.mode === 'memory') {
      el.appendChild(
        banner('warning', t('store.memory.' + (App.store.lastError || 'unavailable')), [
          button({
            label: t('data.exportJson'),
            kind: 'secondary',
            icon: 'download',
            cls: 'btn-sm',
            onClick: App.exportJson
          })
        ])
      );
    }
    if (st.externalChange) {
      el.appendChild(
        banner('warning', t('store.external'), [
          button({
            label: t('store.reload'),
            kind: 'secondary',
            cls: 'btn-sm',
            onClick: () => {
              const r = App.store.load();
              if (r.status === 'ok') App.state.project = M.normalizeProject(r.project);
              st.externalChange = false;
              App.render();
            }
          }),
          button({
            label: t('store.keepMine'),
            kind: 'ghost',
            cls: 'btn-sm',
            onClick: () => {
              st.externalChange = false;
              saveNow();
              App.render();
            }
          })
        ])
      );
    }
    const p = st.project;
    if (p.meta.sampleId && st.prefs.sampleNoticeHidden !== p.meta.sampleId) {
      el.appendChild(
        banner('info', t('app.sampleNotice', { name: p.meta.name }), [
          button({ label: t('data.newBtn'), kind: 'secondary', cls: 'btn-sm', onClick: App.newProject }),
          button({
            label: t('common.gotIt'),
            kind: 'ghost',
            cls: 'btn-sm',
            onClick: () => {
              st.prefs.sampleNoticeHidden = p.meta.sampleId;
              savePrefs();
              renderBanners();
            }
          })
        ])
      );
    }
  }

  /** 只刷新进度区域（求解时高频调用） */
  App.renderProgress = function () {
    const view = App.views[App.state.view];
    if (view && view.renderProgress) view.renderProgress();
  };

  /** 重绘整个界面，并尽量恢复焦点和滚动位置 */
  App.render = function () {
    renderChrome();
    const main = document.getElementById('main');
    const active = document.activeElement;
    const fk = active && active.dataset ? active.dataset.fk : null;
    let sel = null;
    if (fk && typeof active.selectionStart === 'number') {
      try {
        sel = [active.selectionStart, active.selectionEnd];
      } catch (e) {
        sel = null;
      }
    }
    const scrollers = {};
    main.querySelectorAll('[data-scroll-key]').forEach((s) => {
      scrollers[s.dataset.scrollKey] = [s.scrollLeft, s.scrollTop];
    });
    clear(main);
    const view = App.views[App.state.view];
    try {
      view.render(main);
    } catch (e) {
      clear(main);
      main.appendChild(
        h(
          'section',
          { class: 'page' },
          h(
            'div',
            { class: 'state state-error', role: 'alert' },
            icon('alert', 28),
            h('h2', { text: App.t('err.renderTitle') }),
            h('p', { text: String((e && e.message) || e) }),
            button({ label: App.t('common.retry'), kind: 'primary', icon: 'refresh', onClick: () => App.render() })
          )
        )
      );
      if (root.console) root.console.warn(e);
    }
    main.querySelectorAll('[data-scroll-key]').forEach((s) => {
      const v = scrollers[s.dataset.scrollKey];
      if (v) {
        s.scrollLeft = v[0];
        s.scrollTop = v[1];
      }
    });
    if (fk) {
      const el = main.querySelector('[data-fk="' + CSS.escape(fk) + '"]');
      if (el) {
        el.focus({ preventScroll: true });
        if (sel && typeof el.setSelectionRange === 'function') {
          try {
            el.setSelectionRange(sel[0], sel[1]);
          } catch (e) {
            // number 等类型不支持选区
          }
        }
      }
    }
  };

  // ---------- 启动 ----------

  function init() {
    App.store = Store.createStore(Store.detectLocalStorage(root));
    const prefs = App.store.loadPrefs();
    Object.assign(App.state.prefs, prefs && typeof prefs === 'object' ? prefs : {});
    if (!['system', 'light', 'dark'].includes(App.state.prefs.theme)) App.state.prefs.theme = 'system';
    // 默认中文（需求规定）；用户切换过语言后记住选择
    setLang(prefs.lang === 'en' ? 'en' : 'zh-CN');
    applyTheme();

    const loaded = App.store.load();
    if (loaded.status === 'ok') {
      App.state.project = M.normalizeProject(loaded.project);
    } else {
      App.state.project = M.createProject({ lang: App.i18n.lang });
      App.state.firstRun = loaded.status === 'empty' && !App.state.prefs.welcomeDismissed;
      if (loaded.status === 'corrupt' || loaded.status === 'tooNew') {
        App.state.storageIssue = { status: loaded.status, backedUp: loaded.backedUp, raw: loaded.raw };
      }
    }
    App.state.saveState = App.store.mode === 'memory' ? 'memory' : App.store.isProtected ? 'protected' : 'saved';

    document.getElementById('btn-solve').addEventListener('click', () => App.solve());
    document
      .getElementById('btn-lang')
      .addEventListener('click', () => App.setLang(App.i18n.lang === 'en' ? 'zh-CN' : 'en'));
    document
      .getElementById('btn-theme')
      .addEventListener('click', () => App.setTheme(nextTheme(App.state.prefs.theme)));
    root.addEventListener('hashchange', () => {
      const m = /^#\/([a-z]+)$/.exec(location.hash || '');
      if (m && m[1] !== App.state.view) App.go(m[1]);
    });
    document.querySelector('.skip-link').addEventListener('click', (e) => {
      e.preventDefault();
      document.getElementById('main').focus();
    });
    if (root.matchMedia) {
      const mq = root.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => {
        if (App.state.prefs.theme === 'system') renderChrome();
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
    }
    root.addEventListener('beforeunload', () => saveLater.flush());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveLater.flush();
    });
    root.addEventListener('storage', (e) => {
      if (e.key === Store.KEY && e.newValue !== null) {
        App.state.externalChange = true;
        renderBanners();
      }
    });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        App.solve();
      }
    });
    root.addEventListener('afterprint', () => {
      const pr = document.getElementById('print-root');
      if (pr) clear(pr);
    });

    const hm = /^#\/([a-z]+)$/.exec(location.hash || '');
    const fromHash = hm ? hm[1] : '';
    const start = VIEWS.some((v) => v.id === fromHash)
      ? fromHash
      : App.state.firstRun
        ? 'period'
        : App.state.prefs.view || 'period';
    App.state.view = VIEWS.some((v) => v.id === start) ? start : 'period';
    history.replaceState(null, '', '#/' + App.state.view);
    App.render();
    document.documentElement.classList.add('is-ready');
  }

  App.init = init;
  App.effectiveTheme = effectiveTheme;
  App.savePrefs = savePrefs;
})(window);
