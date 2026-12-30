/**
 * 启动与外壳：偏好、语言、打开存储（失败降级内存模式）、路由、全局事件委托、
 * 在线 / 离线指示、Service Worker 注册与「刷新以更新」、演示模式提示条。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const U = root.PatrolUtil;
  const I18n = root.PatrolI18n;
  const Boot = root.PatrolBoot;
  const { html, icon } = UI;

  const APP_VERSION = '0.1.0';
  const NAV = [
    { id: 'today', icon: 'today', href: '#/today' },
    { id: 'tickets', icon: 'ticket', href: '#/tickets' },
    { id: 'stats', icon: 'chart', href: '#/stats' },
    { id: 'setup', icon: 'map', href: '#/setup' },
    { id: 'settings', icon: 'settings', href: '#/settings' }
  ];

  App.version = APP_VERSION;
  App.prefs = Object.assign({}, Boot.initial.prefs);
  App.flags = { prefsStorage: Boot.initial.storage, prefsCorrupt: Boot.initial.corrupt };
  App.sw = { supported: false, registration: null, waiting: null, state: 'none', updateRequested: false };
  App.installPrompt = null;

  // ---------- 语言 ----------

  function setLang(lang) {
    App.lang = I18n.LANGS.includes(lang) ? lang : I18n.DEFAULT_LANG;
    const tr = I18n.createTranslator(root.PATROL_LOCALES || {}, App.lang);
    App.t = tr;
    App.i18nHas = (k) => tr.has(k);
    document.documentElement.setAttribute('lang', App.lang === 'en' ? 'en' : 'zh-CN');
    // 静态文案：data-i18n（文本）、data-i18n-aria（aria-label）
    UI.$$('[data-i18n]').forEach((el) => {
      el.textContent = tr(el.dataset.i18n);
    });
    UI.$$('[data-i18n-aria]').forEach((el) => {
      el.setAttribute('aria-label', tr(el.dataset.i18nAria));
    });
    document.title = tr('app.name');
  }

  App.savePrefs = function (patch) {
    Object.assign(App.prefs, patch);
    const ok = Boot.save(App.prefs);
    Boot.apply(App.prefs, App.lang);
    if (!ok && App.flags.prefsStorage) {
      App.flags.prefsStorage = false;
      UI.toast(App.t('settings.prefsNotSaved'), { type: 'warn' });
    }
  };

  App.setLanguage = async function (lang) {
    App.savePrefs({ lang });
    setLang(lang);
    renderChrome();
    await App.refresh();
  };

  // ---------- 上下文：设置、人员、演示模式 ----------

  App.reloadContext = async function () {
    const [settings, people, demo, counts] = await Promise.all([
      App.svc.getSettings(),
      App.svc.listPeople(),
      App.svc.isDemo(),
      App.svc.counts()
    ]);
    App.settings = settings;
    App.people = U.sortBy(people, (p) => p.name);
    App.demo = demo;
    App.counts = counts;
    renderChrome();
  };

  App.currentPerson = function () {
    const id = App.settings && App.settings.currentPersonId;
    return (App.people || []).find((p) => p.id === id) || null;
  };

  /** 需要当前巡检员时调用：没选就弹出选择框；仍然没选返回 null */
  App.requirePerson = async function () {
    const p = App.currentPerson();
    if (p) return p;
    await pickPerson(true);
    return App.currentPerson();
  };

  async function pickPerson(required) {
    const t = App.t;
    const people = App.people || [];
    if (!people.length) {
      const go = await UI.confirmDialog({
        title: t('person.pickTitle'),
        message: t('person.none'),
        confirmText: t('person.goAdd')
      });
      if (go) App.go('#/setup/people');
      return;
    }
    const cur = App.settings.currentPersonId;
    await UI.openDialog({
      title: t('person.pickTitle'),
      size: 'sm',
      body: html`${required ? html`<p class="muted">${t('person.required')}</p>` : ''}
        <fieldset class="radio-list">
          <legend class="sr-only">${t('person.pickTitle')}</legend>
          ${people.map(
            (p) =>
              html`<label class="radio-row"
                ><input type="radio" name="person" value="${p.id}" ${UI.raw(p.id === cur ? 'checked' : '')} /><span
                  >${p.name}</span
                ></label
              >`
          )}
        </fieldset>
        <p class="small"><a href="#/setup/people" data-dialog="close">${t('person.manage')}</a></p>`,
      actions: html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button
        ><button type="submit" class="btn btn-primary">${t('common.ok')}</button>`,
      onSubmit: async (form, data) => {
        const id = data.get('person');
        if (!id) throw U.makeError('validation', { errors: [{ code: 'person_required' }] });
        await App.svc.saveSettings({ currentPersonId: id });
        await App.reloadContext();
        UI.toast(t('person.switched', { name: App.currentPerson().name }), { type: 'ok' });
      }
    }).result;
  }

  // ---------- 外壳 ----------

  function navId(name) {
    const map = {
      records: 'today',
      record: 'today',
      run: 'today',
      checkin: 'today',
      summary: 'today',
      ticket: 'tickets',
      labels: 'setup'
    };
    return map[name] || name;
  }

  function renderChrome() {
    const t = App.t;
    const navHtml = (cls) =>
      NAV.map(
        (n) =>
          html`<a class="${cls}" href="${n.href}" data-nav="${n.id}"
            >${icon(n.icon)}<span>${t('nav.' + n.id)}</span></a
          >`
      );
    UI.$('#side-nav').innerHTML = UI.toHtml(navHtml('side-link'));
    UI.$('#tab-nav').innerHTML = UI.toHtml(navHtml('tab-link'));
    const person = App.currentPerson && App.settings ? App.currentPerson() : null;
    const chip = UI.$('#person-chip');
    chip.innerHTML = UI.toHtml(html`${icon('user')}<span>${person ? person.name : t('person.choose')}</span>`);
    chip.setAttribute('aria-label', t('person.chipLabel', { name: person ? person.name : t('person.none_short') }));
    const org = (App.settings && App.settings.orgName) || '';
    UI.$('#brand-org').textContent = org || t('app.tagline');
    renderNetwork();
    renderBanners();
    markNav();
  }

  function markNav() {
    const cur = navId(App.route ? App.route.name : 'today');
    UI.$$('[data-nav]').forEach((a) => {
      if (a.dataset.nav === cur) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }

  function renderNetwork() {
    const el = UI.$('#net-status');
    if (!el) return;
    const online = navigator.onLine !== false;
    el.className = 'net ' + (online ? 'net-online' : 'net-offline');
    el.innerHTML = UI.toHtml(
      html`<span class="net-dot" aria-hidden="true"></span><span>${App.t(online ? 'net.online' : 'net.offline')}</span>`
    );
    el.setAttribute('title', App.t(online ? 'net.onlineHint' : 'net.offlineHint'));
  }

  function renderBanners() {
    const t = App.t;
    const out = [];
    if (App.sw.waiting) {
      out.push(
        html`<div class="banner banner-info" role="status">
          ${icon('refresh')}<span>${t('banner.update')}</span
          ><button type="button" class="btn btn-sm btn-primary" data-action="app:update">
            ${t('banner.updateBtn')}
          </button>
        </div>`
      );
    }
    if (App.storageMode === 'memory') {
      out.push(
        html`<div class="banner banner-danger" role="alert">
          ${icon('alert')}<span>${t('banner.memory')}</span
          ><a class="btn btn-sm btn-ghost" href="#/settings">${t('banner.memoryBtn')}</a>
        </div>`
      );
    }
    if (App.dbBlocked) {
      out.push(
        html`<div class="banner banner-warn" role="alert">
          ${icon('alert')}<span>${t('banner.versionchange')}</span
          ><button type="button" class="btn btn-sm btn-ghost" data-action="app:reload">${t('banner.reload')}</button>
        </div>`
      );
    }
    if (App.demo) {
      out.push(
        html`<div class="banner banner-demo" role="status">
          ${icon('sparkle')}<span><strong>${t('banner.demoTitle')}</strong> ${t('banner.demo')}</span
          ><button type="button" class="btn btn-sm btn-ghost" data-action="app:exitDemo">
            ${t('banner.demoExit')}
          </button>
        </div>`
      );
    }
    UI.$('#banners').innerHTML = UI.toHtml(out);
  }

  // ---------- 路由 ----------

  function parseHash() {
    const h = (location.hash || '').replace(/^#\/?/, '');
    const parts = h.split('/').filter(Boolean).map(decodeURIComponent);
    const name = parts[0] && App.views[parts[0]] ? parts[0] : 'today';
    return { name, params: parts.slice(1) };
  }

  App.go = function (hash) {
    if (location.hash === hash) App.refresh();
    else location.hash = hash;
  };

  let renderToken = 0;
  let lastKey = '';

  /**
   * 渲染当前路由。同一页面刷新时保留滚动位置；切换页面时回到顶部并把焦点交给主区域。
   */
  App.refresh = async function () {
    const route = parseHash();
    const key = route.name + '/' + route.params.join('/');
    const same = key === lastKey;
    const view = App.views[route.name];
    const main = UI.$('#view');
    if (App.current && App.current.unmount && (!same || App.current !== view)) App.current.unmount();
    App.route = route;
    App.current = view;
    lastKey = key;
    markNav();
    const token = ++renderToken;
    const scrollY = same ? window.scrollY : 0;
    UI.$('#page-title').textContent = view.title ? view.title(route.params) : '';
    if (!same) main.innerHTML = UI.toHtml(UI.skeleton(4));
    try {
      const out = await view.render(route.params);
      if (token !== renderToken) return;
      root.PatrolPhotos.releaseAll();
      main.innerHTML = UI.toHtml(out);
      if (view.mount) await view.mount(main, route.params);
      root.PatrolPhotos.hydrate(main);
    } catch (err) {
      if (token !== renderToken) return;
      main.innerHTML = UI.toHtml(UI.errorState(err));
      if (!err || !err.code) console.error(err);
    }
    if (same) window.scrollTo(0, scrollY);
    else {
      window.scrollTo(0, 0);
      main.focus({ preventScroll: true });
    }
  };

  // ---------- 全局事件委托 ----------

  function dispatch(attr, ev) {
    const el = ev.target.closest('[data-' + attr + ']');
    if (!el) return;
    const name = el.dataset[attr];
    const fn = App.handlers[name];
    if (!fn) {
      console.warn('未注册的处理函数：' + name);
      return;
    }
    if (attr === 'action' || attr === 'submit') ev.preventDefault();
    // 表单提交：处理期间禁用提交按钮，防止重复提交
    const run =
      attr === 'submit' ? () => UI.busy(el.querySelector('[type="submit"]'), () => fn(el, ev)) : () => fn(el, ev);
    Promise.resolve()
      .then(run)
      .catch((err) => UI.showError(err));
  }

  function bindEvents() {
    document.addEventListener('click', (ev) => {
      const el = ev.target.closest('[data-action]');
      if (el && (el.disabled || el.getAttribute('aria-disabled') === 'true')) return;
      dispatch('action', ev);
    });
    document.addEventListener('change', (ev) => dispatch('change', ev));
    document.addEventListener('input', (ev) => dispatch('input', ev));
    document.addEventListener('submit', (ev) => {
      if (ev.target.matches('form[data-submit]')) dispatch('submit', ev);
    });
    window.addEventListener('hashchange', () => App.refresh());
    window.addEventListener('online', renderNetwork);
    window.addEventListener('offline', renderNetwork);
    if (root.matchMedia) {
      const mq = root.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => {
        if (App.prefs.theme !== 'system') return;
        Boot.apply(App.prefs, App.lang);
        if (App.route && App.route.name === 'stats') App.refresh();
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
    }
    window.addEventListener('beforeinstallprompt', (ev) => {
      ev.preventDefault();
      App.installPrompt = ev;
      if (App.route && App.route.name === 'settings') App.refresh();
    });
    window.addEventListener('appinstalled', () => {
      App.installPrompt = null;
      UI.toast(App.t('settings.installed'), { type: 'ok' });
    });
  }

  App.on({
    'app:retry': () => App.refresh(),
    'app:reload': () => location.reload(),
    'app:pickPerson': () => pickPerson(false),
    'app:update': (el) =>
      UI.busy(el, async () => {
        const w = App.sw.waiting;
        if (!w) return;
        App.sw.updateRequested = true;
        w.postMessage({ type: 'SKIP_WAITING' });
      }),
    'app:loadDemo': (el) => UI.busy(el, () => App.loadDemo(false)),
    'app:exitDemo': async (el) => {
      const t = App.t;
      const ok = await UI.confirmDialog({
        title: t('demo.exitTitle'),
        message: t('demo.exitMsg'),
        confirmText: t('demo.exitConfirm'),
        danger: true
      });
      if (!ok) return;
      await UI.busy(el, async () => {
        await App.svc.clearAll();
        await App.reloadContext();
        UI.toast(t('demo.cleared'), { type: 'ok' });
        App.go('#/today');
      });
    }
  });

  /**
   * 载入演示数据（会清空现有数据）。confirmFirst 为 true 时先确认。
   */
  App.loadDemo = async function (confirmFirst) {
    const t = App.t;
    if (confirmFirst) {
      const ok = await UI.confirmDialog({
        title: t('demo.loadTitle'),
        message: t('demo.loadMsg'),
        confirmText: t('demo.loadConfirm'),
        danger: true
      });
      if (!ok) return;
    }
    const dataset = root.PatrolDemo.generate({ now: Date.now(), lang: App.lang });
    await App.svc.loadDemo(dataset, (spec) => root.PatrolPhotos.demoPhoto(spec));
    await App.reloadContext();
    UI.toast(t('demo.loaded'), { type: 'ok' });
    App.go('#/today');
  };

  // ---------- Service Worker ----------

  function registerServiceWorker() {
    const httpLike = /^https?:$/.test(location.protocol);
    App.sw.supported = 'serviceWorker' in navigator && httpLike;
    if (!App.sw.supported) {
      App.sw.state = httpLike ? 'unsupported' : 'file';
      return;
    }
    const sw = navigator.serviceWorker;
    sw.addEventListener('controllerchange', () => {
      // 只有用户点了「刷新以更新」才自动刷新，首次安装接管页面时不打断操作
      if (App.sw.updateRequested) location.reload();
    });
    sw.register('sw.js')
      .then((reg) => {
        App.sw.registration = reg;
        App.sw.state = 'registered';
        const offer = (worker) => {
          if (worker && sw.controller) {
            App.sw.waiting = worker;
            renderBanners();
          }
        };
        if (reg.waiting) offer(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const w = reg.installing;
          if (!w) return;
          w.addEventListener('statechange', () => {
            if (w.state === 'installed') offer(w);
          });
        });
      })
      .catch((err) => {
        App.sw.state = 'failed';
        App.sw.error = String((err && err.message) || err);
        console.warn('Service Worker 注册失败', err);
      });
  }

  // ---------- 启动 ----------

  async function openStore() {
    const S = root.PatrolStore;
    try {
      const store = new root.PatrolIdbStore({
        onVersionChange: () => {
          App.dbBlocked = true;
          renderBanners();
        }
      });
      await store.open();
      App.storageMode = 'indexeddb';
      return store;
    } catch (err) {
      App.storageMode = 'memory';
      App.storageError = String((err && (err.name || err.message)) || err);
      console.warn('IndexedDB 不可用，降级为内存模式', err);
      return new S.MemoryStore();
    }
  }

  async function main() {
    setLang(I18n.pickLang(App.prefs.lang));
    Boot.apply(App.prefs, App.lang);
    bindEvents();
    const store = await openStore();
    App.store = store;
    App.svc = root.PatrolService.createService(store, { appVersion: APP_VERSION });
    try {
      await App.reloadContext();
    } catch (err) {
      App.settings = root.PatrolService.normalizeSettings({});
      App.people = [];
      renderChrome();
      UI.showError(err);
    }
    if (App.flags.prefsCorrupt) UI.toast(App.t('settings.prefsCorrupt'), { type: 'warn' });
    registerServiceWorker();
    await App.refresh();
    document.documentElement.classList.add('app-ready');
  }

  App.APP_VERSION = APP_VERSION;
  main();
})(typeof self !== 'undefined' ? self : this);
