/* 品牌设计生成器 · 首次使用引导、快捷键面板、设置、关于 */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { $, html, icon, setHtml } = UI.dom;

  let App;
  let t;
  let step = -1;
  let spot = null;
  let pop = null;

  const STEPS = [
    { target: '[data-tour="generate"]', key: 'generate' },
    { target: '[data-tour="templates"]', key: 'templates', before: () => App.showLeftTab('templates') },
    { target: '#canvasWrap', key: 'canvas' },
    { target: '[data-tour="props"]', key: 'props' },
    { target: '[data-tour="palette-tab"]', key: 'palette' },
    { target: '[data-tour="export"]', key: 'export' }
  ];

  const SHORTCUTS = [
    [
      'general',
      [
        ['?', 'help'],
        ['Ctrl+Z', 'undo'],
        ['Ctrl+Shift+Z / Ctrl+Y', 'redo'],
        ['Ctrl+S', 'save'],
        ['Ctrl+E', 'export'],
        ['Esc', 'escape']
      ]
    ],
    [
      'tools',
      [
        ['V', 'select'],
        ['T', 'text'],
        ['R', 'rect'],
        ['O', 'ellipse'],
        ['P', 'polygon'],
        ['S', 'star'],
        ['L', 'line'],
        ['H / Space', 'hand']
      ]
    ],
    [
      'edit',
      [
        ['Ctrl+C / Ctrl+V', 'copyPaste'],
        ['Ctrl+X', 'cut'],
        ['Ctrl+D / Alt+Drag', 'duplicate'],
        ['Delete', 'delete'],
        ['Ctrl+A', 'selectAll'],
        ['Tab / Shift+Tab', 'cycle'],
        ['Enter', 'editText']
      ]
    ],
    [
      'arrange',
      [
        ['↑ ↓ ← →', 'nudge'],
        ['Shift+Arrows', 'nudge10'],
        ['Ctrl+G', 'group'],
        ['Ctrl+Shift+G', 'ungroup'],
        ['Ctrl+] / Ctrl+[', 'forwardBackward'],
        ['Ctrl+Shift+] / [', 'frontBack'],
        ['Ctrl+Shift+L', 'lock'],
        ['Ctrl+Shift+H', 'hide']
      ]
    ],
    [
      'view',
      [
        ['+ / -', 'zoom'],
        ['Shift+1', 'fit'],
        ['Shift+0', 'actual'],
        ['Ctrl+Wheel', 'wheelZoom'],
        ['Shift+Drag', 'constrain'],
        ['Alt', 'noSnap']
      ]
    ]
  ];

  function init(app) {
    App = app;
    t = app.t;
    App.registerActions({
      'tour-start': () => start(),
      'tour-next': () => go(step + 1),
      'tour-prev': () => go(step - 1),
      'tour-skip': () => finish(),
      'welcome-start': () => {
        UI.dialogs.close('welcome');
        go(0);
      },
      'welcome-skip': () => {
        UI.dialogs.close('welcome');
        finish();
      },
      'open-shortcuts': () => openShortcuts(),
      'open-about': () => openAbout(),
      'open-settings': () => openSettings(),
      'settings-theme': (el) => {
        App.setSetting('theme', el.dataset.value);
        openSettings();
      },
      'settings-lang': (el) => {
        App.setLang(el.dataset.value);
        openSettings();
      },
      'open-help-menu': (el) =>
        UI.dialogs.menu(el, [
          { label: t('help.shortcuts'), action: 'open-shortcuts', icon: 'keyboard', kbd: '?' },
          { label: t('help.tour'), action: 'tour-start', icon: 'info' },
          { label: t('help.settings'), action: 'open-settings', icon: 'settings' },
          '-',
          { label: t('help.about'), action: 'open-about', icon: 'shield' }
        ])
    });
    window.addEventListener('resize', () => {
      if (step >= 0) place();
    });
  }

  /** 欢迎弹窗 → 分步高亮 */
  function start() {
    UI.dialogs.open({
      id: 'welcome',
      title: t('tour.welcomeTitle'),
      subtitle: t('tour.welcomeSub'),
      body: html`<ul class="welcome-list">
        <li>
          ${icon('shield')}
          <div><b>${t('tour.w1t')}</b>${t('tour.w1')}</div>
        </li>
        <li>
          ${icon('sparkles')}
          <div><b>${t('tour.w2t')}</b>${t('tour.w2')}</div>
        </li>
        <li>
          ${icon('package')}
          <div><b>${t('tour.w3t')}</b>${t('tour.w3')}</div>
        </li>
      </ul>`,
      footer: html`<button type="button" class="btn" data-action="welcome-skip">${t('tour.skip')}</button
        ><button type="button" class="btn primary" data-action="welcome-start">${t('tour.start')}</button>`,
      onClose: (v) => {
        if (v === null && step < 0) App.markTourDone();
      }
    });
  }

  function visible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight;
  }

  function go(i) {
    if (i < 0) i = 0;
    // 跳过当前布局下看不到的目标（例如手机上收起的面板）
    while (i < STEPS.length) {
      if (STEPS[i].before) STEPS[i].before();
      if (visible($(STEPS[i].target))) break;
      i++;
    }
    if (i >= STEPS.length) return finish();
    step = i;
    if (!spot) {
      spot = document.createElement('div');
      spot.className = 'tour-spot';
      document.body.appendChild(spot);
      pop = document.createElement('div');
      pop.className = 'tour-pop';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-live', 'polite');
      document.body.appendChild(pop);
      document.addEventListener('keydown', onKey, true);
    }
    const s = STEPS[step];
    pop.setAttribute('aria-label', t('tour.' + s.key + '.title'));
    setHtml(
      pop,
      html`<h3>${t('tour.' + s.key + '.title')}</h3>
        <p>${t('tour.' + s.key + '.body')}</p>
        <div class="foot">
          <span class="step">${step + 1} / ${STEPS.length}</span>
          <button type="button" class="btn sm ghost" data-action="tour-skip">${t('tour.skip')}</button>
          ${step > 0 ? html`<button type="button" class="btn sm" data-action="tour-prev">${t('tour.prev')}</button>` : ''}
          <button type="button" class="btn sm primary" data-action="tour-next">
            ${step === STEPS.length - 1 ? t('tour.done') : t('tour.next')}
          </button>
        </div>`
    );
    place();
    const next = pop.querySelector('[data-action="tour-next"]');
    if (next) next.focus();
  }

  function place() {
    const el = $(STEPS[step].target);
    if (!el || !spot) return;
    const r = el.getBoundingClientRect();
    const pad = 6;
    spot.style.left = r.left - pad + 'px';
    spot.style.top = r.top - pad + 'px';
    spot.style.width = r.width + pad * 2 + 'px';
    spot.style.height = r.height + pad * 2 + 'px';
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    let left = r.left + r.width / 2 - pw / 2;
    let top = r.bottom + 14;
    if (top + ph > window.innerHeight - 12) top = r.top - ph - 14;
    if (top < 12) top = Math.min(window.innerHeight - ph - 12, r.top + 20);
    left = Math.max(12, Math.min(window.innerWidth - pw - 12, left));
    pop.style.left = left + 'px';
    pop.style.top = Math.max(12, top) + 'px';
  }

  function onKey(e) {
    if (step < 0) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(step + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(step - 1);
    }
  }

  function finish() {
    step = -1;
    if (spot) spot.remove();
    if (pop) pop.remove();
    spot = null;
    pop = null;
    document.removeEventListener('keydown', onKey, true);
    App.markTourDone();
  }

  function isActive() {
    return step >= 0 || UI.dialogs.isOpen('welcome');
  }

  function openShortcuts() {
    UI.dialogs.open({
      id: 'shortcuts',
      size: 'lg',
      title: t('shortcuts.title'),
      subtitle: t('shortcuts.subtitle'),
      body: html`<div class="shortcut-grid">
          ${SHORTCUTS.map(
            ([group, rows]) =>
              html`<h3>${t('shortcuts.g.' + group)}</h3>
                ${rows.map(
                  ([keys, k]) =>
                    html`<div class="shortcut-row">
                      <span>${t('shortcuts.k.' + k)}</span
                      ><span
                        >${keys.split(' / ').map((combo, i) => html`${i ? html`<span class="muted">/</span>` : ''}${combo.split('+').map((part) => html`<kbd>${part}</kbd>`)}`)}</span
                      >
                    </div>`
                )}`
          )}
        </div>
        <p class="muted">${t('shortcuts.mac')}</p>`
    });
  }

  function openAbout() {
    UI.dialogs.open({
      id: 'about',
      title: t('about.title'),
      subtitle: 'Brand Studio · v' + App.VERSION,
      body: html`<div class="form-stack">
        <p class="m0">${t('about.body')}</p>
        <div class="notice">
          ${icon('shield', 'sm')}
          <div><b>${t('about.privacyTitle')}</b><br />${t('about.privacy')}</div>
        </div>
        <div class="notice">
          ${icon('info', 'sm')}
          <div><b>${t('about.complianceTitle')}</b><br />${t('about.compliance')}</div>
        </div>
        <p class="muted m0">${t('about.license')}</p>
      </div>`
    });
  }

  function openSettings() {
    const s = App.state.settings;
    const body = html`<div class="form-stack">
      <div class="field">
        <span>${t('settings.theme')}</span>
        <div class="seg block" role="group">
          ${['system', 'light', 'dark'].map((v) => html`<button type="button" data-action="settings-theme" data-value="${v}" aria-pressed="${s.theme === v}">${icon(v === 'system' ? 'monitor' : v === 'light' ? 'sun' : 'moon', 'sm')} ${t('theme.' + v)}</button>`)}
        </div>
      </div>
      <div class="field">
        <span>${t('settings.lang')}</span>
        <div class="seg block" role="group">
          ${[
            ['zh', '中文'],
            ['en', 'English']
          ].map(
            ([v, l]) =>
              html`<button
                type="button"
                data-action="settings-lang"
                data-value="${v}"
                aria-pressed="${App.state.lang === v}"
              >
                ${l}
              </button>`
          )}
        </div>
      </div>
      <div class="field">
        <span>${t('settings.storage')}</span>
        <p class="muted m0">
          ${App.store && App.store.persistent ? t('settings.storageLocal') : t('storage.memoryMode')}
        </p>
      </div>
      <p class="muted m0">${t('settings.more')}</p>
    </div>`;
    if (UI.dialogs.isOpen('settings')) {
      const el = UI.dialogs.get('settings').querySelector('.modal-body');
      setHtml(el, body);
      return;
    }
    UI.dialogs.open({ id: 'settings', title: t('settings.title'), body, size: 'sm' });
  }

  UI.Tour = { init, start, finish, isActive, openShortcuts, openSettings, SHORTCUTS };
})(typeof self !== 'undefined' ? self : this);
