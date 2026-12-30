/**
 * 应用入口：存储与语言初始化、外壳（顶栏、导航、提示条）、哈希路由、主题、多标签页同步、首次设置向导。
 * 页面模块注册在 PMPages 上：PMPages[name] = { render(view, ctx) }。
 */
/* global PMUI, PMCore, PMStore, PMI18n, PMData, PMWizard -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const doc = root.document;
  const h = PMUI.h;
  const Core = PMCore;

  // 隐私模式、禁用存储时 localStorage 可能不存在或一写就抛错：这时传 null，存储层会转内存模式
  const storage = (function () {
    try {
      const s = root.localStorage;
      const probe = 'property-office-desk:probe';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    } catch (e) {
      return null;
    }
  })();

  const browserLang = /^zh/i.test((root.navigator && root.navigator.language) || 'zh-CN') ? 'zh-CN' : 'en';
  const store = PMStore.createStore(storage, { lang: browserLang });
  const i18n = PMI18n.createI18n(root.PMI18nPacks || {}, store.prefs().lang);
  PMUI.setI18n(i18n);

  const App = {
    store: store,
    i18n: i18n,
    t: i18n.t,
    te: i18n.te,
    pages: root.PMPages || {}
  };
  root.PMApp = App;

  const view = doc.getElementById('view');
  let current = { name: '', sub: '', query: {} };
  let snoozed = false;
  let migratedShown = false;
  let pendingExternal = false;
  const flushers = [];

  const NAV = [
    { route: '', icon: 'home', key: 'nav.home' },
    { route: 'schedule', icon: 'calendar', key: 'nav.schedule' },
    { route: 'attendance', icon: 'attendance', key: 'nav.attendance' },
    { route: 'boxes', icon: 'archive', key: 'nav.boxes' },
    { route: 'inspection', icon: 'clipboard', key: null },
    { route: 'settings', icon: 'sliders', key: 'nav.settings' }
  ];

  /* ---------- 常用 ---------- */

  App.today = function () {
    return Core.fmtDate(new Date());
  };
  App.thisMonth = function () {
    return App.today().slice(0, 7);
  };
  /** 当前设置（默认表头、签字栏、抽查名称按界面语言显示，见 PMData.localizeSettings；只读） */
  App.settings = function () {
    return PMData.localizeSettings(store.get().settings, i18n.lang());
  };
  App.appTitle = function () {
    return App.settings().appTitle || i18n.t('app.defaultTitle');
  };
  App.inspectionTitle = function () {
    return App.settings().inspectionTitle || i18n.t('nav.inspection');
  };
  App.docTitle = function (kind, extra) {
    return PMData.docTitle(App.settings(), kind, extra);
  };
  /** 导出文件名：单位-部门-类型-后缀.xlsx（去掉非法字符） */
  App.fileName = function (label, suffix, ext) {
    const s = App.settings();
    const parts = [s.orgName, s.deptName, label, suffix].filter(function (x) {
      return x && String(x).trim();
    });
    return Core.safeFileName(parts.join('-')) + '.' + (ext || 'xlsx');
  };
  /** 注册「离开页面前要保存」的函数（例如抽查表的自动保存） */
  App.onFlush = function (fn) {
    flushers.push(fn);
  };
  App.flush = function () {
    flushers.forEach(function (fn) {
      try {
        fn();
      } catch (e) {
        if (root.console) root.console.error(e);
      }
    });
  };
  App.print = function () {
    App.flush();
    root.print();
  };

  App.exportBackup = function () {
    App.flush();
    const name = Core.safeFileName(i18n.t('file.backup') + '-' + App.today().replace(/-/g, '')) + '.json';
    PMUI.download(new Blob([store.exportJSON()], { type: 'application/json' }), name);
    store.markBackedUp();
    PMUI.toast(i18n.t('data.backupDone', { name: name }), 'success');
  };

  /* ---------- 主题与语言 ---------- */

  const THEME_ICON = { auto: 'monitor', light: 'sun', dark: 'moon' };

  function applyTheme() {
    const th = store.prefs().theme;
    if (th === 'auto') doc.documentElement.removeAttribute('data-theme');
    else doc.documentElement.setAttribute('data-theme', th);
  }

  App.setTheme = function (th) {
    store.setPrefs({ theme: th });
    applyTheme();
    buildShell();
  };

  App.setLang = function (lang) {
    store.setPrefs({ lang: lang });
    i18n.setLang(lang);
    doc.documentElement.lang = lang;
    buildShell();
    App.refresh();
  };

  /* ---------- 外壳 ---------- */

  function routeHref(r) {
    return '#/' + r;
  }

  function buildShell() {
    const t = i18n.t;
    const s = App.settings();
    doc.documentElement.lang = i18n.lang();
    const top = PMUI.clear(doc.getElementById('topbar'));
    const sub = [s.orgName, s.deptName].filter(Boolean).join(' · ');
    top.appendChild(
      h(
        'a',
        { class: 'brand', href: '#/', 'aria-label': App.appTitle() },
        h('span', { class: 'brand-mark' }, PMUI.icon('logo', { size: 22 })),
        h('span', { class: 'brand-text' }, h('b', null, App.appTitle()), sub ? h('small', null, sub) : null)
      )
    );
    const nav = h('nav', { id: 'nav', class: 'nav', 'aria-label': t('nav.label') });
    NAV.forEach(function (n) {
      const label = n.key ? t(n.key) : App.inspectionTitle();
      nav.appendChild(
        h(
          'a',
          { href: routeHref(n.route), dataset: { route: n.route } },
          PMUI.icon(n.icon, { size: 20 }),
          h('span', { class: 'nav-label' }, label)
        )
      );
    });
    top.appendChild(nav);
    const actions = h('div', { class: 'top-actions' });
    if (store.get().meta.demo) {
      actions.appendChild(
        PMUI.button(t('demo.badge'), { kind: 'subtle', size: 'sm', icon: 'sparkles', cls: 'demo-badge' }, openDemoInfo)
      );
    }
    const nextLang = i18n.lang() === 'en' ? 'zh-CN' : 'en';
    actions.appendChild(
      PMUI.button(
        t('lang.switchTo'),
        { kind: 'ghost', size: 'sm', icon: 'globe', title: t('lang.switchTitle'), aria: t('lang.switchTitle') },
        function () {
          App.setLang(nextLang);
        }
      )
    );
    const th = store.prefs().theme;
    actions.appendChild(
      PMUI.button(
        t('theme.button', { name: t('theme.' + th) }),
        { kind: 'ghost', icon: THEME_ICON[th], iconOnly: true, cls: 'theme-btn' },
        function () {
          const order = ['auto', 'light', 'dark'];
          App.setTheme(order[(order.indexOf(th) + 1) % 3]);
          PMUI.toast(t('theme.changed', { name: t('theme.' + store.prefs().theme) }), 'info');
        }
      )
    );
    top.appendChild(actions);
    const skip = doc.getElementById('skip-link');
    if (skip) skip.textContent = t('app.skip');
    markNav();
  }

  // 「跳到主要内容」：只移动焦点，不改地址栏（改哈希会触发路由）
  const skipLink = doc.getElementById('skip-link');
  if (skipLink)
    skipLink.addEventListener('click', function (e) {
      e.preventDefault();
      view.focus();
    });

  function openDemoInfo() {
    const t = i18n.t;
    PMUI.modal({
      title: t('demo.title'),
      body: h('div', null, h('p', null, t('demo.body1')), h('p', { class: 'muted' }, t('demo.body2'))),
      actions: [
        { text: t('common.close') },
        {
          text: t('demo.keep'),
          onClick: function () {
            store.update(function (d) {
              d.meta.demo = false;
            });
            buildShell();
            PMUI.toast(t('demo.kept'), 'success');
          }
        },
        {
          text: t('demo.clear'),
          kind: 'danger',
          onClick: function () {
            return PMUI.confirm({
              title: t('demo.clear'),
              message: t('demo.clearConfirm'),
              danger: true,
              okText: t('demo.clear')
            }).then(function (ok) {
              if (!ok) return false;
              store.clearAll(true);
              buildShell();
              App.go('');
              PMUI.toast(t('demo.cleared'), 'success');
            });
          }
        }
      ]
    });
  }

  /* ---------- 提示条 ---------- */

  function renderNotice() {
    const t = i18n.t;
    const box = PMUI.clear(doc.getElementById('notice'));
    const st = store.state();
    if (st.mode === 'memory') {
      const detail = st.detail ? i18n.te(st.detail) : '';
      const n = h(
        'div',
        { class: 'notice notice-error', role: 'alert' },
        PMUI.icon('alert'),
        h('span', { class: 'grow' }, t('storage.' + (st.reason || 'unavailable'), { detail: detail }))
      );
      if (st.corruptRaw) {
        n.appendChild(
          PMUI.button(t('storage.downloadRaw'), { size: 'sm', icon: 'download' }, function () {
            PMUI.download(
              new Blob([st.corruptRaw], { type: 'text/plain' }),
              Core.safeFileName(t('file.corrupt') + '-' + App.today()) + '.txt'
            );
          })
        );
      }
      n.appendChild(
        PMUI.button(t('data.exportBackup'), { size: 'sm', kind: 'primary', icon: 'download' }, App.exportBackup)
      );
      box.appendChild(n);
    }
    if (st.migratedFrom && !migratedShown) {
      box.appendChild(
        h(
          'div',
          { class: 'notice notice-info', role: 'status' },
          PMUI.icon('info'),
          h('span', { class: 'grow' }, t('storage.migrated', { from: st.migratedFrom })),
          PMUI.linkButton(t('storage.openSettings'), '#/settings', { size: 'sm' }),
          PMUI.button(t('common.gotIt'), { size: 'sm' }, function () {
            migratedShown = true;
            renderNotice();
          })
        )
      );
    }
    if (!snoozed && store.needReminder()) {
      box.appendChild(
        h(
          'div',
          { class: 'notice notice-warn', role: 'status' },
          PMUI.icon('clock'),
          h('span', { class: 'grow' }, t('backup.reminder', { days: PMData.BACKUP_DAYS })),
          PMUI.button(t('backup.now'), { kind: 'primary', size: 'sm', icon: 'download' }, function () {
            App.exportBackup();
          }),
          PMUI.button(t('backup.later'), { size: 'sm' }, function () {
            snoozed = true;
            renderNotice();
          })
        )
      );
    }
  }

  /* ---------- 路由 ---------- */

  function parseHash() {
    const raw = root.location.hash.replace(/^#\/?/, '');
    const q = raw.split('?');
    const parts = q[0].split('/');
    const query = {};
    (q[1] || '').split('&').forEach(function (kv) {
      if (!kv) return;
      const i = kv.indexOf('=');
      const k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
      query[k] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
    });
    return { name: parts[0] || '', sub: parts.slice(1).join('/'), query: query };
  }

  function markNav() {
    Array.prototype.forEach.call(doc.querySelectorAll('#nav a'), function (a) {
      const on = a.getAttribute('data-route') === current.name;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function draw() {
    const page = App.pages[current.name];
    PMUI.clear(view);
    if (!page) {
      view.appendChild(
        PMUI.emptyBlock(i18n.t('app.notFound'), PMUI.linkButton(i18n.t('nav.home'), '#/', { kind: 'primary' }), 'alert')
      );
      doc.title = App.appTitle();
      return;
    }
    try {
      page.render(view, current);
      const head = view.querySelector('h1');
      doc.title = (head ? head.textContent + ' · ' : '') + App.appTitle();
    } catch (err) {
      if (root.console) root.console.error(err);
      PMUI.clear(view);
      view.appendChild(
        PMUI.errorBlock((err && err.message) || String(err), function () {
          App.refresh();
        })
      );
    }
  }

  function onRoute() {
    App.flush();
    PMUI.closeMenu(false);
    current = parseHash();
    markNav();
    PMUI.clear(view);
    view.appendChild(PMUI.loadingBlock());
    const target = root.location.hash;
    setTimeout(function () {
      if (root.location.hash !== target) return;
      draw();
      root.scrollTo(0, 0);
    }, 0);
  }

  App.go = function (hash) {
    const next = '#/' + hash;
    if (root.location.hash === next) App.refresh();
    else root.location.hash = next;
  };
  App.route = function () {
    return current;
  };
  /** 数据变化后重绘当前页（保留滚动位置） */
  App.refresh = function () {
    const y = root.scrollY;
    draw();
    root.scrollTo(0, y);
  };

  /* ---------- 多标签页同步 ---------- */

  function applyExternal() {
    pendingExternal = false;
    buildShell();
    renderNotice();
    App.refresh();
    PMUI.toast(i18n.t('sync.external'), 'info');
  }

  root.addEventListener('storage', function (e) {
    if (e.key === PMStore.PREFS_KEY) {
      const before = store.prefs().lang;
      store.setPrefs(JSON.parse(e.newValue || '{}'));
      applyTheme();
      if (store.prefs().lang !== before) i18n.setLang(store.prefs().lang);
      buildShell();
      return;
    }
    if (!store.handleStorageEvent(e)) return;
    if (PMUI.isEditing() || doc.getElementById('modal-root').children.length) pendingExternal = true;
    else applyExternal();
  });
  doc.addEventListener('focusout', function () {
    if (!pendingExternal) return;
    setTimeout(function () {
      if (pendingExternal && !PMUI.isEditing() && !doc.getElementById('modal-root').children.length) applyExternal();
    }, 50);
  });

  // 关闭或切到后台前把正在输入的内容存下来
  root.addEventListener('pagehide', App.flush);
  doc.addEventListener('visibilitychange', function () {
    if (doc.visibilityState === 'hidden') App.flush();
  });
  root.addEventListener('beforeprint', App.flush);

  store.subscribe(function (type) {
    if (type === 'prefs') return;
    renderNotice();
    if (type === 'replace') buildShell();
  });

  /* ---------- 启动 ---------- */

  // 页面模块自带的「离开前保存」（例如抽查表的自动保存）
  Object.keys(App.pages).forEach(function (k) {
    if (typeof App.pages[k].flush === 'function') App.onFlush(App.pages[k].flush);
  });

  applyTheme();
  buildShell();
  renderNotice();
  root.addEventListener('hashchange', onRoute);
  onRoute();

  const d0 = store.get();
  const isEmpty =
    !d0.staff.length &&
    !d0.boxes.length &&
    !Object.keys(d0.inspection.records).length &&
    !Object.keys(d0.schedule).length;
  if (!d0.meta.setupDone && isEmpty && store.state().mode === 'local') {
    setTimeout(function () {
      PMWizard.open({ firstRun: true });
    }, 30);
  }
  App.rebuildShell = buildShell;
})(window);
