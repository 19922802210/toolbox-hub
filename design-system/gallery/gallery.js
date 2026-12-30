/* 组件展示页的交互：每个按钮都有真实效果（主题、语言、提示、确认、面板、复制变量名、筛选图标） */
(function () {
  'use strict';
  const UI = window.DlUI;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /* ---------- 文案（中 / 英） ---------- */
  const TEXT = {
    zh: {},
    en: {
      skip: 'Skip to content',
      brand: 'Toolbox Hub Design',
      title: 'Component gallery',
      subtitle: 'Warm orange, light and dark, one set of tokens for web and mini programs. Every button here works.',
      'theme.system': 'System',
      'theme.light': 'Light',
      'theme.dark': 'Dark',
      'nav.colors': 'Colors',
      'nav.type': 'Type',
      'nav.buttons': 'Buttons',
      'nav.forms': 'Forms',
      'nav.cards': 'Cards & stats',
      'nav.lists': 'Lists & tables',
      'nav.states': 'Empty / loading / error',
      'nav.overlays': 'Overlays',
      'nav.icons': 'Icons',
      'hero.eyebrow': 'Toolbox Hub · Today',
      'hero.title': 'Good morning, Zhang San',
      'hero.desc': '3 tasks are due today. Patrol completion is up 6% from yesterday.',
      'hero.s1': 'Revenue this month (CNY)',
      'hero.s2': 'Patrol completion',
      'hero.s3': 'To-dos',
      'colors.more': 'Click a swatch to copy its variable',
      'type.t1': 'Page title: Operations overview',
      'type.t2': "Section title: This week's shifts",
      'type.t3': 'Card title: Night patrol',
      'type.body': 'Body: Zhang San covers zone A, Li Si covers zone B. Check keys and radios at handover.',
      'type.sub': 'Secondary: last updated 09:41',
      'type.caption': 'Caption: data stays on this device',
      'btn.primary': 'New shift',
      'btn.soft': 'Export Excel',
      'btn.default': 'Cancel',
      'btn.ghost': 'More',
      'btn.danger': 'Delete',
      'btn.busy': 'Submit (1.2 s demo)',
      'btn.sm': 'Small',
      'btn.disabled': 'Disabled',
      'form.name': 'On duty',
      'form.nameHint': 'Required, up to 10 characters',
      'form.area': 'Zone',
      'form.note': 'Notes',
      'form.shift': 'Shift',
      'form.day': 'Day',
      'form.night': 'Night',
      'form.options': 'Options',
      'form.key': 'Keys handed over',
      'form.remind': 'Remind me',
      'form.submit': 'Save',
      'form.reset': 'Reset',
      'stat.visits': 'Visitors today',
      'stat.repairs': 'Open repairs',
      'stat.unit': '',
      'stat.patrol': 'Patrol progress',
      'stat.patrolLeft': '6 checkpoints left · done by 22:30',
      'table.name': 'Name',
      'table.area': 'Zone',
      'table.shift': 'Shift',
      'table.status': 'Status',
      'table.hours': 'Hours this week',
      'tabs.week': 'Week',
      'tabs.month': 'Month',
      'tabs.person': 'Person',
      'ov.success': 'Success toast',
      'ov.error': 'Error toast',
      'ov.confirm': 'Danger confirm',
      'ov.sheet': 'Bottom sheet',
      'sheet.title': 'Quick create',
      'tab.home': 'Home',
      'doc.title': 'Toolbox Hub Design · Component gallery',
      'aria.nav': 'Component index',
      'aria.themeToggle': 'Toggle light / dark',
      'aria.lang': 'Language',
      'aria.share': 'Share',
      'ph.name': 'e.g. Zhang San',
      'ph.note': 'Anything to note at handover',
      'aria.shiftView': 'Shift view',
      'aria.newMsg': 'New messages',
      'ph.iconSearch': 'Search icons, e.g. chart',
      'aria.iconSearch': 'Search icons',
      'aria.quickNav': 'Quick links',
      'aria.close': 'Close',
      'tab.kit': 'Kit',
      'tab.states': 'States'
    }
  };
  const zhCache = {};
  // 语言：用户选过就用保存的；没选过时浏览器是中文就用中文，其他语言一律英文
  let lang = 'zh';
  try {
    const saved = localStorage.getItem('dl-gallery-lang');
    lang = saved === 'en' || saved === 'zh' ? saved : /^zh/i.test(navigator.language || 'zh') ? 'zh' : 'en';
  } catch (e) {
    lang = /^zh/i.test(navigator.language || 'zh') ? 'zh' : 'en';
  }
  const zhTitle = document.title;
  const zhAttrs = new WeakMap();
  const tr = (key, zh) => (lang === 'en' && TEXT.en[key] !== undefined ? TEXT.en[key] : zh);

  function applyLang() {
    UI.setLocale(lang);
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    $$('[data-i18n]').forEach((node) => {
      const key = node.getAttribute('data-i18n');
      if (!(key in zhCache)) zhCache[key] = node.textContent;
      node.textContent = tr(key, zhCache[key]);
    });
    // 属性文案：data-i18n-attr="aria-label=aria.nav; placeholder=ph.name"
    $$('[data-i18n-attr]').forEach((node) => {
      if (!zhAttrs.has(node)) zhAttrs.set(node, {});
      const orig = zhAttrs.get(node);
      for (const pair of node.getAttribute('data-i18n-attr').split(';')) {
        const [attr, key] = pair.split('=').map((x) => x.trim());
        if (!attr || !key) continue;
        if (!(attr in orig)) orig[attr] = node.getAttribute(attr) || '';
        node.setAttribute(attr, tr(key, orig[attr]));
      }
    });
    document.title = tr('doc.title', zhTitle);
    $$('#lang-seg > button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === lang)));
    renderThemeSwitcher();
    renderDemoBanner();
    renderDynamic();
  }

  /* ---------- 主题 ---------- */
  function syncThemeButtons() {
    const top = $('#theme-toggle-top .dl-icon');
    if (top) top.className = 'dl-icon ' + (UI.theme.resolved() === 'dark' ? 'i-sun' : 'i-moon');
  }
  UI.theme.onChange(() => {
    syncThemeButtons();
    renderSwatches();
  });
  UI.theme.init();
  // 主题分段控件随语言重建（控件里的文字来自 DlUI 内置文案）
  function renderThemeSwitcher() {
    const slot = $('#theme-slot');
    UI._clear(slot);
    UI.themeSwitcher(slot, {
      onChange: (value) =>
        UI.toast((lang === 'en' ? 'Theme: ' : '主题：') + UI.theme.label(value), { type: 'info', duration: 1200 })
    });
  }
  $('#theme-toggle-top').addEventListener('click', () => UI.theme.toggle());
  UI.segmented($('#lang-seg'), (value) => {
    lang = value === 'en' ? 'en' : 'zh';
    try {
      localStorage.setItem('dl-gallery-lang', lang);
    } catch (e) {
      /* 存不了就只在本次生效 */
    }
    applyLang();
  });

  /* ---------- 颜色 ---------- */
  const SWATCHES = [
    'primary',
    'primary-vivid',
    'primary-soft',
    'bg-page',
    'bg-card',
    'bg-sunken',
    'text-1',
    'text-2',
    'text-3',
    'success',
    'warning',
    'danger',
    'info',
    'brand'
  ];
  function renderSwatches() {
    const box = $('#swatches');
    UI._clear(box);
    const cs = getComputedStyle(document.documentElement);
    SWATCHES.forEach((name) => {
      const variable = name === 'brand' ? '--g-brand' : '--c-' + name;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'g-swatch';
      const chip = document.createElement('span');
      chip.className = 'g-swatch__chip g-swatch__chip--' + name;
      const nm = document.createElement('span');
      nm.className = 'g-swatch__name';
      nm.textContent = variable;
      const val = document.createElement('span');
      val.className = 'g-swatch__value';
      const raw = cs.getPropertyValue(variable).trim();
      val.textContent = name === 'brand' ? 'linear-gradient(135deg …)' : raw.toUpperCase();
      btn.append(chip, nm, val);
      btn.addEventListener('click', () => copy(`var(${variable})`));
      box.appendChild(btn);
    });
  }
  function copy(text) {
    const done = () => UI.toast((lang === 'en' ? 'Copied ' : '已复制 ') + text, { type: 'success' });
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard
        .writeText(text)
        .then(done, () => UI.toast(lang === 'en' ? 'Copy failed' : '复制失败', { type: 'error' }));
    } else {
      // file:// 下没有剪贴板接口：退回选中文本让用户手动复制
      const area = document.createElement('textarea');
      area.value = text;
      document.body.appendChild(area);
      area.select();
      let ok;
      try {
        ok = document.execCommand('copy');
      } catch (e) {
        ok = false;
      }
      area.remove();
      if (ok) done();
      else UI.toast(text, { type: 'info', duration: 4000 });
    }
  }

  /* ---------- 动态内容（随语言变化） ---------- */
  const MODULES = [
    ['calendar-duo', 'orange', '智能排班', 'Shift scheduler', '一键生成本月排班', 'Generate a month in one click'],
    ['shield-duo', 'green', '安全巡检', 'Safety patrol', '离线打卡，自动汇总', 'Offline check-ins'],
    ['chat-duo', 'blue', 'AI 工作台', 'AI workbench', '多模型对话与提示词', 'Chat with many models'],
    ['book-duo', 'violet', '知识库', 'Knowledge base', '笔记、标签与全文检索', 'Notes, tags, search'],
    ['store-duo', 'amber', '经营模拟', 'Mall tycoon', '把商场经营成网红', 'Run a mall, have fun'],
    ['image-duo', 'pink', '品牌设计', 'Brand studio', '配色、字体与海报', 'Palettes and posters']
  ];
  function renderDynamic() {
    const mods = $('#modules');
    UI._clear(mods);
    MODULES.forEach(([ic, color, zh, en, dzh, den], i) => {
      const a = document.createElement('a');
      a.className = 'dl-card dl-card--hover g-module';
      a.href = '#cards';
      const tile = document.createElement('span');
      tile.className = 'dl-tile dl-tile--' + color;
      tile.appendChild(UI.icon(ic));
      const body = document.createElement('span');
      const title = document.createElement('div');
      title.className = 'g-module__title';
      title.textContent = lang === 'en' ? en : zh;
      const desc = document.createElement('div');
      desc.className = 'g-module__desc';
      desc.textContent = lang === 'en' ? den : dzh;
      body.append(title, desc);
      a.append(tile, body);
      a.addEventListener('click', (e) => {
        e.preventDefault();
        UI.toast((lang === 'en' ? 'Open ' : '打开 ') + title.textContent, { type: 'info' });
      });
      a.style.setProperty('--dl-i', String(i));
      mods.appendChild(a);
    });
    UI.reveal(mods);

    const todos = [
      [
        'calendar-check',
        'orange',
        '核对 12 月排班表',
        'Check December shifts',
        '今天 18:00 前',
        'Due 18:00 today',
        'primary'
      ],
      ['shield', 'green', '夜间巡检 · B 区', 'Night patrol · Zone B', '李四 · 22:00', 'Li Si · 22:00', 'success'],
      ['receipt', 'amber', '示例公司 物业费到账', 'Fee received from Example Co.', '¥ 12,800', '¥ 12,800', 'warning'],
      ['warning-circle', 'pink', '地下车库照明报修', 'Garage lighting repair', '待派单', 'Unassigned', 'danger']
    ];
    const list = $('#todo-list');
    UI._clear(list);
    todos.forEach(([ic, color, zh, en, dzh, den, tag]) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'dl-list-item';
      const tile = document.createElement('span');
      tile.className = 'dl-tile dl-tile--sm dl-tile--' + color;
      tile.appendChild(UI.icon(ic));
      const body = document.createElement('span');
      body.className = 'dl-list-item__body';
      const t1 = document.createElement('div');
      t1.className = 'dl-list-item__title';
      t1.textContent = lang === 'en' ? en : zh;
      const t2 = document.createElement('div');
      t2.className = 'dl-list-item__desc';
      t2.textContent = lang === 'en' ? den : dzh;
      body.append(t1, t2);
      const end = document.createElement('span');
      end.className = 'dl-list-item__end';
      const tg = document.createElement('span');
      tg.className = 'dl-tag dl-tag--pill dl-tag--' + tag;
      tg.textContent = {
        primary: lang === 'en' ? 'Today' : '今天',
        success: lang === 'en' ? 'Done' : '已完成',
        warning: lang === 'en' ? 'New' : '新到账',
        danger: lang === 'en' ? 'Urgent' : '紧急'
      }[tag];
      end.append(tg, UI.icon('chevron-right'));
      row.append(tile, body, end);
      row.addEventListener('click', () => UI.toast(t1.textContent, { type: 'info' }));
      list.appendChild(row);
    });

    UI.state($('#state-empty'), {
      status: 'empty',
      icon: 'calendar-duo',
      title: lang === 'en' ? 'No shifts yet' : '还没有排班',
      desc: lang === 'en' ? "Create the first one, or import last month's." : '新建第一张排班表，或者导入上个月的。',
      actionText: lang === 'en' ? 'New shift' : '新建排班',
      onAction: () => UI.toast(lang === 'en' ? 'Creating…' : '已打开新建', { type: 'success' })
    });
    renderError();
    UI.state($('#state-loading'), { status: 'loading', skeleton: { preset: 'list', rows: 3 } });
    const out = $('#tabs-out');
    if (out && !out.textContent) out.textContent = lang === 'en' ? 'Showing: week' : '当前视图：按周';
  }

  let retries = 0;
  function renderError() {
    UI.state($('#state-error'), {
      status: 'error',
      title: lang === 'en' ? "Couldn't load the patrol log" : '巡检记录加载失败',
      desc:
        lang === 'en'
          ? 'Storage is full. Export a backup, then clear old photos.'
          : '本机存储空间已满。先导出备份，再清理旧照片。',
      code: 'E_QUOTA_EXCEEDED',
      onAction: () =>
        new Promise((resolve) => setTimeout(resolve, 700)).then(() => {
          retries += 1;
          UI.toast(lang === 'en' ? `Retried ${retries} time(s)` : `已重试 ${retries} 次（演示）`, { type: 'warning' });
        })
    });
  }

  /* ---------- 演示模式提示条（随语言重建） ---------- */
  function renderDemoBanner() {
    const slot = $('#demo-slot');
    UI._clear(slot);
    UI.demoBanner(slot, {
      onAction: () =>
        UI.alert({
          title: lang === 'en' ? 'About demo mode' : '关于演示模式',
          message:
            lang === 'en'
              ? 'Modules start in demo mode when no config is filled in: sample data only, no network. Each module README explains how to switch to real mode.'
              : '模块没有填写配置时自动进入演示模式：只用示例数据，不联网。切换到真实模式的方法见各模块 README。'
        })
    });
  }

  /* ---------- 按钮演示 ---------- */
  $$('[data-demo-buttons] > button').forEach((btn) => {
    btn.addEventListener('click', () =>
      UI.toast((lang === 'en' ? 'Clicked: ' : '点了：') + btn.textContent.trim(), { type: 'info', duration: 1400 })
    );
  });
  $('#busy-demo').addEventListener('click', (e) =>
    UI.busy(e.currentTarget, () => new Promise((resolve) => setTimeout(resolve, 1200))).then(() =>
      UI.toast(lang === 'en' ? 'Submitted' : '已提交', { type: 'success' })
    )
  );
  $$('[data-demo-toast]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-demo-toast');
      const msg = {
        success: lang === 'en' ? 'Saved to this device' : '已保存到本机',
        error: lang === 'en' ? 'Export failed: no space left' : '导出失败：存储空间不足'
      }[type];
      UI.toast(msg, { type });
    });
  });
  $('#confirm-demo').addEventListener('click', () => {
    UI.confirm({
      danger: true,
      title: lang === 'en' ? 'Clear all patrol records?' : '清空全部巡检记录？',
      message: lang === 'en' ? 'This cannot be undone. Export a backup first.' : '清空后无法恢复，建议先导出备份。',
      confirmText: lang === 'en' ? 'Clear' : '清空'
    }).then((ok) =>
      UI.toast(
        ok
          ? lang === 'en'
            ? 'Cleared (demo only)'
            : '已清空（演示，不会真的删除）'
          : lang === 'en'
            ? 'Cancelled'
            : '已取消',
        { type: ok ? 'success' : 'info' }
      )
    );
  });
  const SHEET_ITEMS = [
    ['calendar-check', 'orange', '排班', 'Shift'],
    ['shield', 'green', '巡检记录', 'Patrol record'],
    ['note', 'violet', '笔记', 'Note']
  ];
  $('#sheet-demo').addEventListener('click', () => {
    const list = $('#sheet-list');
    UI._clear(list);
    let close = () => {};
    SHEET_ITEMS.forEach(([ic, color, zh, en]) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'dl-list-item';
      const tile = document.createElement('span');
      tile.className = 'dl-tile dl-tile--sm dl-tile--' + color;
      tile.appendChild(UI.icon(ic));
      const body = document.createElement('span');
      body.className = 'dl-list-item__body dl-list-item__title';
      body.textContent = lang === 'en' ? en : zh;
      row.append(tile, body, UI.icon('chevron-right'));
      row.addEventListener('click', () => {
        close();
        UI.toast((lang === 'en' ? 'New ' : '新建') + body.textContent, { type: 'success' });
      });
      list.appendChild(row);
    });
    close = UI.sheet($('#demo-sheet'));
  });

  /* ---------- 表单 ---------- */
  $('#demo-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const field = $('#f-name').closest('.dl-field');
    const name = $('#f-name').value.trim();
    const hint = $('#f-name-hint');
    if (!name || name.length > 10) {
      field.classList.add('is-invalid');
      $('#f-name').setAttribute('aria-invalid', 'true');
      hint.textContent = lang === 'en' ? 'Please enter a name (up to 10 characters)' : '请填写值班人（最多 10 个字）';
      $('#f-name').focus();
      return;
    }
    field.classList.remove('is-invalid');
    $('#f-name').removeAttribute('aria-invalid');
    hint.textContent = tr('form.nameHint', '必填，最多 10 个字');
    UI.busy(e.submitter || $('#demo-form [type=submit]'), () => new Promise((r) => setTimeout(r, 600))).then(() =>
      UI.toast((lang === 'en' ? 'Saved: ' : '已保存：') + name, { type: 'success' })
    );
  });
  $('#demo-form').addEventListener('reset', () => {
    const field = $('#f-name').closest('.dl-field');
    field.classList.remove('is-invalid');
    $('#f-name').removeAttribute('aria-invalid');
    UI.toast(lang === 'en' ? 'Form reset' : '已重置', { type: 'info', duration: 1200 });
  });

  /* ---------- 选项卡 ---------- */
  UI.tabs($('#demo-tabs'), (value, btn) => {
    $('#tabs-out').textContent = (lang === 'en' ? 'Showing: ' : '当前视图：') + btn.textContent.trim();
  });

  /* ---------- 图标 ---------- */
  const names = window.DL_ICON_NAMES || [];
  function renderIcons(filter) {
    const grid = $('#icon-grid');
    UI._clear(grid);
    const f = (filter || '').trim().toLowerCase();
    const shown = names.filter((n) => !f || n.includes(f));
    shown.forEach((n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'g-icon';
      b.title = n;
      const label = document.createElement('span');
      label.textContent = n;
      b.append(UI.icon(n), label);
      b.addEventListener('click', () => copy(`<i class="dl-icon i-${n}" aria-hidden="true"></i>`));
      grid.appendChild(b);
    });
    $('#icon-count').textContent = `${shown.length} / ${names.length}`;
    if (!shown.length)
      UI.state(grid, {
        status: 'empty',
        icon: 'search',
        title: lang === 'en' ? 'No icon matches' : '没有匹配的图标',
        desc: '',
        compact: true
      });
  }
  $('#icon-filter').addEventListener('input', (e) => renderIcons(e.target.value));

  /* ---------- 演示模式提示条、数字滚动、趋势线、进度 ---------- */
  $$('[data-count]').forEach((node) => UI.countUp(node, Number(node.getAttribute('data-count'))));
  UI.sparkline($('#spark-visits'), [6120, 6880, 6540, 7310, 7020, 7690, 8642]);
  UI.sparkline($('#spark-repairs'), [11, 9, 12, 10, 9, 9, 7]);
  requestAnimationFrame(() => {
    const bar = $('#patrol-progress > span');
    if (bar) bar.parentElement.style.setProperty('--dl-value', '75%');
  });

  /* ---------- 导航高亮跟着滚动走：侧栏和手机底部 tab 各自高亮当前所在的分区（底部 tab 的「组件」管按钮到列表，「状态」管三态和浮层） ---------- */
  function syncNav() {
    const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    for (const group of [$$('.dl-nav-item[href^="#"]'), $$('.dl-tabbar__item[href^="#"]')]) {
      let best = null;
      for (const a of group) {
        const id = a.getAttribute('href').slice(1);
        const el = id === 'top' ? null : document.getElementById(id);
        if (id !== 'top' && !el) continue;
        // #top 永远算「已经过了」；其余取已经滚过顶部的分区里最靠后的一个，滚到底时取最后一个
        const top = el ? el.getBoundingClientRect().top : -Infinity;
        if ((atBottom || top - pad <= 8) && (!best || top >= best.top)) best = { a, top };
      }
      for (const a of group) {
        const on = a === (best && best.a);
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
        // 底部 tab 选中时换实心图标（规范 §7），和小程序的 tabBar 一致
        const icon = a.dataset.icon && a.querySelector('.dl-icon');
        if (icon) icon.className = `dl-icon i-${a.dataset.icon}${on ? '-fill' : ''}`;
      }
    }
  }
  let navTick = 0;
  window.addEventListener(
    'scroll',
    () => {
      if (navTick) return;
      navTick = requestAnimationFrame(() => {
        navTick = 0;
        syncNav();
      });
    },
    { passive: true }
  );
  window.addEventListener('resize', syncNav);

  renderSwatches();
  renderIcons('');
  applyLang();
  syncThemeButtons();
  syncNav();
  UI.offlineBanner();
})();
