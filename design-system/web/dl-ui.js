/**
 * 工具箱中枢设计系统 · 网页交互 dl-ui.js（经典脚本 + UMD，双击 index.html 也能用）
 *
 * 全局变量 DlUI，Node 里 require 得到同一个对象（纯函数部分可单测）。
 * 只用 textContent / createElement 拼界面，不把外部文本当 HTML；不写 style 属性，CSP 只开 'self' 也能用。
 *
 *   DlUI.theme.init()                    读取已保存的主题（system / light / dark）并应用
 *   DlUI.theme.set('dark')               切换并记住；DlUI.theme.toggle() 在浅色和深色之间切
 *   DlUI.toast('已保存', { type: 'success' })
 *   await DlUI.confirm({ title, message, danger: true })   → true / false
 *   DlUI.state(el, { status: 'empty' | 'loading' | 'error' | 'offline', title, desc, code, actionText, onAction })
 *   DlUI.skeleton(el, { preset: 'list' | 'cards' | 'table' | 'detail', rows: 4 })
 *   await DlUI.busy(button, async () => { … })                防重复点击：处理中禁用并转圈
 *   DlUI.icon('home')                    → <i class="dl-icon i-home" aria-hidden="true">
 *   DlUI.demoBanner(el, { text, actionText, onAction })
 *   DlUI.themeSwitcher(el)               跟随系统 / 浅色 / 深色分段控件（设置页用）
 *   DlUI.offlineBanner()                 断网时顶部提示「修改先保存在本机」，恢复后提示一次
 *   DlUI.reveal(listEl)                  子元素依次淡入
 *   DlUI.countUp(el, 1280)               数字滚动到目标值
 *   DlUI.sparkline(el, [12, 18, 15, 22]) 趋势线（颜色跟随 CSS color，横向铺满容器）
 *   DlUI.tabs(el, onChange) / DlUI.segmented(el, onChange)   键盘可操作的选项卡 / 分段控件
 *   DlUI.setLocale('en')                 组件内置文案（确定、取消、重试……）切英文
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.DlUI = factory(root);
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const hasDom = typeof document !== 'undefined';
  const THEME_KEY = 'dl-theme';
  const THEMES = ['system', 'light', 'dark'];

  /* ---------------- 文案 ---------------- */
  const MESSAGES = {
    zh: {
      ok: '确定',
      cancel: '取消',
      retry: '重试',
      close: '关闭',
      loading: '加载中…',
      emptyTitle: '这里还没有内容',
      emptyDesc: '新增一条试试吧',
      errorTitle: '出了点问题',
      errorDesc: '请稍后重试；问题持续出现时，请把错误码告诉我们',
      offlineTitle: '网络好像断开了',
      offlineDesc: '连上网络后点重试',
      demo: '演示模式',
      demoText: '当前展示的是示例数据，不会联网，也不会保存到云端。',
      demoAction: '如何配置',
      themeSystem: '跟随系统',
      themeLight: '浅色',
      themeDark: '深色',
      offlineBanner: '网络已断开，修改先保存在本机',
      onlineAgain: '网络已恢复'
    },
    en: {
      ok: 'OK',
      cancel: 'Cancel',
      retry: 'Retry',
      close: 'Close',
      loading: 'Loading…',
      emptyTitle: 'Nothing here yet',
      emptyDesc: 'Try adding one',
      errorTitle: 'Something went wrong',
      errorDesc: 'Please try again later. If it keeps happening, tell us the error code.',
      offlineTitle: 'You seem to be offline',
      offlineDesc: 'Reconnect and tap retry',
      demo: 'Demo mode',
      demoText: 'You are looking at sample data. Nothing is sent or saved to the cloud.',
      demoAction: 'How to set up',
      themeSystem: 'System',
      themeLight: 'Light',
      themeDark: 'Dark',
      offlineBanner: 'You are offline. Changes are saved on this device.',
      onlineAgain: 'Back online'
    }
  };
  let locale = 'zh';

  function setLocale(lang) {
    locale = MESSAGES[lang] ? lang : 'zh';
    return locale;
  }
  function t(key) {
    return (MESSAGES[locale] && MESSAGES[locale][key]) || MESSAGES.zh[key] || key;
  }

  /* ---------------- 纯函数 ---------------- */

  /** 转义 HTML 特殊字符（只在必须拼 HTML 时用；平时用 textContent） */
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /**
   * 计算实际生效的主题。
   * @param {string} pref    用户偏好：system / light / dark（其他值按 system）
   * @param {boolean} systemDark  系统是否深色
   * @returns {'light'|'dark'}
   */
  function resolveTheme(pref, systemDark) {
    if (pref === 'light' || pref === 'dark') return pref;
    return systemDark ? 'dark' : 'light';
  }

  /**
   * 十进制四舍五入（远离 0）：按十进制字符串移位，不受二进制误差影响（1.005 → 1.01，toFixed 会给 1.00）。
   * Decimal half-away-from-zero rounding via exponent shifting (1.005 → 1.01; toFixed gives 1.00).
   */
  function roundDecimal(n, d) {
    const s = String(Math.abs(n));
    // 本身就是指数写法（≥1e21 或极小的数）时不能再拼 e：极大值原样返回，极小值按 toFixed（误差可以忽略）
    if (s.includes('e')) return Math.abs(n) >= 1 ? n : Number(n.toFixed(d));
    const shifted = Math.round(Number(s + 'e' + d));
    // 移位后超出精确范围时退回 toFixed
    if (!isFinite(shifted) || String(shifted).includes('e')) return Number(n.toFixed(d));
    return Math.sign(n) * Number(shifted + 'e-' + d);
  }

  /**
   * 数字格式化：千分位，可指定小数位（0～20，超出范围按最近的边界）。
   * 缺失值（null、undefined、空字符串、布尔值、非数字）显示 --，不显示成 0；-0.0 这样的结果显示成 0.0。
   * Missing values show "--" instead of "0"; negative zero shows without the minus sign.
   */
  function formatNumber(value, decimals) {
    if (value === null || value === undefined || typeof value === 'boolean') return '--';
    if (typeof value === 'string' && !value.trim()) return '--';
    const n = Number(value);
    if (!isFinite(n)) return '--';
    const raw = decimals == null ? (Number.isInteger(n) ? 0 : 1) : Math.round(Number(decimals));
    const d = isFinite(raw) ? Math.min(20, Math.max(0, raw)) : 0;
    const rounded = roundDecimal(n, d);
    // 超过 1e21 时 toFixed 返回科学计数法，没有千分位可加，原样显示
    if (Math.abs(rounded) >= 1e21) return String(rounded);
    let fixed = (rounded === 0 ? 0 : rounded).toFixed(d);
    if (/^-0(?:\.0+)?$/.test(fixed)) fixed = fixed.slice(1);
    const [int, frac] = fixed.split('.');
    const withSep = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return frac ? withSep + '.' + frac : withSep;
  }

  /* ---------------- 存储（可能被禁用） ---------------- */
  function readPref() {
    try {
      const v = root.localStorage && root.localStorage.getItem(THEME_KEY);
      return THEMES.includes(v) ? v : 'system';
    } catch (e) {
      return 'system';
    }
  }
  function writePref(v) {
    try {
      if (root.localStorage) root.localStorage.setItem(THEME_KEY, v);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- DOM 小工具 ---------------- */
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = String(text);
    return node;
  }
  function icon(name, extraClass) {
    const i = el('i', 'dl-icon i-' + name + (extraClass ? ' ' + extraClass : ''));
    i.setAttribute('aria-hidden', 'true');
    return i;
  }
  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  /* ---------------- 主题 ---------------- */
  const themeListeners = [];
  let mql = null;

  const theme = {
    /** 当前偏好：system / light / dark */
    get() {
      return readPref();
    },
    /** 当前实际生效：light / dark */
    resolved() {
      return resolveTheme(readPref(), !!(mql && mql.matches));
    },
    /** 应用偏好到 <html data-theme>，并更新 meta theme-color */
    apply(pref) {
      if (!hasDom) return resolveTheme(pref, false);
      const p = THEMES.includes(pref) ? pref : 'system';
      const html = document.documentElement;
      if (p === 'system') html.removeAttribute('data-theme');
      else html.setAttribute('data-theme', p);
      const actual = resolveTheme(p, !!(mql && mql.matches));
      html.classList.toggle('dl-dark', actual === 'dark');
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta)
        meta.setAttribute('content', getComputedStyle(html).getPropertyValue('--c-bg-page').trim() || '#F6F4F1');
      themeListeners.forEach((fn) => {
        try {
          fn(actual, p);
        } catch (e) {
          /* 监听方出错不影响切换 */
        }
      });
      return actual;
    },
    init() {
      if (hasDom && root.matchMedia && !mql) {
        mql = root.matchMedia('(prefers-color-scheme: dark)');
        const onSys = () => {
          if (readPref() === 'system') theme.apply('system');
        };
        if (mql.addEventListener) mql.addEventListener('change', onSys);
        else if (mql.addListener) mql.addListener(onSys);
      }
      return theme.apply(readPref());
    },
    set(pref) {
      const p = THEMES.includes(pref) ? pref : 'system';
      writePref(p);
      return theme.apply(p);
    },
    toggle() {
      return theme.set(theme.resolved() === 'dark' ? 'light' : 'dark');
    },
    onChange(fn) {
      themeListeners.push(fn);
      return () => {
        const i = themeListeners.indexOf(fn);
        if (i >= 0) themeListeners.splice(i, 1);
      };
    },
    label(pref) {
      return t({ system: 'themeSystem', light: 'themeLight', dark: 'themeDark' }[pref] || 'themeSystem');
    }
  };

  /* ---------------- toast ---------------- */
  const TOAST_ICON = {
    success: 'check-circle-fill',
    error: 'x-circle-fill',
    warning: 'warning-fill',
    info: 'info-fill'
  };
  function toast(message, opts) {
    if (!hasDom) return null;
    const o = opts || {};
    const type = TOAST_ICON[o.type] ? o.type : 'info';
    let region = document.querySelector('.dl-toast-region');
    if (!region) {
      region = el('div', 'dl-toast-region');
      region.setAttribute('role', 'status');
      region.setAttribute('aria-live', 'polite');
      document.body.appendChild(region);
    }
    // 同时最多 3 条，旧的先走
    while (region.children.length >= 3) region.removeChild(region.firstChild);
    const node = el('div', 'dl-toast dl-toast--' + type);
    node.appendChild(icon(TOAST_ICON[type]));
    node.appendChild(el('span', '', message));
    region.appendChild(node);
    const duration = o.duration == null ? (type === 'error' ? 3200 : 2000) : o.duration;
    const leave = () => {
      node.classList.add('is-leaving');
      setTimeout(() => node.remove(), 180);
    };
    if (duration > 0) setTimeout(leave, duration);
    node.addEventListener('click', leave);
    return { close: leave };
  }

  /* ---------------- 对话框 ---------------- */
  function openDialog(dialog) {
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }
  function closeDialog(dialog) {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  /**
   * 确认框。危险操作（清空、删除、覆盖导入）用 danger: true。
   * @returns {Promise<boolean>}
   */
  function confirm(opts) {
    const o = opts || {};
    if (!hasDom) return Promise.resolve(false);
    return new Promise((resolve) => {
      const dialog = el('dialog', 'dl-dialog' + (o.danger ? ' dl-dialog--danger' : ''));
      dialog.setAttribute('aria-labelledby', 'dl-dialog-title');
      const body = el('div', 'dl-dialog__body');
      const art = el('div', 'dl-dialog__icon');
      art.appendChild(icon(o.icon || (o.danger ? 'warning' : 'info')));
      body.appendChild(art);
      const title = el('div', 'dl-dialog__title', o.title || t('ok'));
      title.id = 'dl-dialog-title';
      body.appendChild(title);
      if (o.message) body.appendChild(el('div', 'dl-dialog__message', o.message));
      const actions = el('div', 'dl-dialog__actions');
      const cancel = el('button', 'dl-btn', o.cancelText || t('cancel'));
      cancel.type = 'button';
      const ok = el('button', 'dl-btn ' + (o.danger ? 'dl-btn--danger' : 'dl-btn--primary'), o.confirmText || t('ok'));
      ok.type = 'button';
      if (o.alert) cancel.hidden = true;
      actions.appendChild(cancel);
      actions.appendChild(ok);
      dialog.appendChild(body);
      dialog.appendChild(actions);
      document.body.appendChild(dialog);
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        closeDialog(dialog);
        dialog.remove();
        resolve(value);
      };
      cancel.addEventListener('click', () => finish(false));
      ok.addEventListener('click', () => finish(true));
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        finish(false);
      });
      // 点遮罩关闭（危险操作不允许误触关闭以外的结果：关闭即取消）
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) finish(false);
      });
      openDialog(dialog);
      (o.danger ? cancel : ok).focus();
    });
  }

  function alert(opts) {
    return confirm(Object.assign({}, opts, { alert: true })).then(() => undefined);
  }

  /** 打开页面里写好的 <dialog class="dl-sheet">：点遮罩关闭，返回关闭函数 */
  function sheet(dialog) {
    if (!hasDom || !dialog) return () => {};
    if (!dialog.__dlBound) {
      dialog.__dlBound = true;
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) closeDialog(dialog);
      });
      dialog.querySelectorAll('[data-dl-close]').forEach((b) => b.addEventListener('click', () => closeDialog(dialog)));
    }
    openDialog(dialog);
    return () => closeDialog(dialog);
  }

  /* ---------------- 三态 ---------------- */
  const STATE_ICON = { empty: 'inbox', error: 'warning-circle', offline: 'wifi-off', loading: '' };

  /**
   * 在容器里渲染统一的状态块；status 为 'ready' 时清掉状态块并返回 null。
   * @param {Element} container
   * @param {{status:string,title?:string,desc?:string,code?:string,icon?:string,actionText?:string,onAction?:Function,compact?:boolean,skeleton?:object}} opts
   */
  function state(container, opts) {
    if (!hasDom || !container) return null;
    const o = opts || {};
    const status = o.status || 'empty';
    const old = container.querySelector(':scope > .dl-state, :scope > .dl-skeleton-group');
    if (old) old.remove();
    if (status === 'ready') return null;
    if (status === 'loading' && o.skeleton) return skeleton(container, o.skeleton);
    const box = el('div', 'dl-state dl-state--' + status + (o.compact ? ' dl-state--compact' : ''));
    box.setAttribute('role', status === 'error' || status === 'offline' ? 'alert' : 'status');
    if (status === 'loading') {
      box.appendChild(el('span', 'dl-spinner'));
      box.appendChild(el('div', 'dl-state__desc', o.title || t('loading')));
      box.setAttribute('aria-busy', 'true');
    } else {
      const art = el('div', 'dl-state__art');
      art.appendChild(icon(o.icon || STATE_ICON[status] || 'inbox'));
      box.appendChild(art);
      const defaults = {
        empty: ['emptyTitle', 'emptyDesc'],
        error: ['errorTitle', 'errorDesc'],
        offline: ['offlineTitle', 'offlineDesc']
      }[status] || ['emptyTitle', 'emptyDesc'];
      box.appendChild(el('div', 'dl-state__title', o.title || t(defaults[0])));
      const desc = o.desc === undefined ? t(defaults[1]) : o.desc;
      if (desc) box.appendChild(el('div', 'dl-state__desc', desc));
      if (o.code) box.appendChild(el('code', 'dl-state__code', o.code));
      const actionText = o.actionText || (status === 'error' || status === 'offline' ? t('retry') : '');
      if (actionText && typeof o.onAction === 'function') {
        const actions = el('div', 'dl-state__actions');
        const btn = el('button', 'dl-btn ' + (status === 'empty' ? 'dl-btn--primary' : 'dl-btn--soft'), actionText);
        btn.type = 'button';
        if (status !== 'empty') btn.prepend(icon('refresh'));
        btn.addEventListener('click', () => busy(btn, () => o.onAction()));
        actions.appendChild(btn);
        box.appendChild(actions);
      }
    }
    container.appendChild(box);
    return box;
  }

  /** 骨架屏预设 */
  function skeleton(container, opts) {
    if (!hasDom || !container) return null;
    const o = opts || {};
    const preset = o.preset || 'list';
    const rows = o.rows || (preset === 'cards' ? 6 : 4);
    const group = el('div', 'dl-skeleton-group dl-skeleton-group--' + preset);
    group.setAttribute('aria-busy', 'true');
    group.setAttribute('aria-label', t('loading'));
    const line = (cls) => el('div', 'dl-skeleton-line' + (cls ? ' ' + cls : ''));
    for (let i = 0; i < rows; i += 1) {
      if (preset === 'cards') {
        const card = el('div', 'dl-card dl-skeleton-card');
        card.appendChild(el('div', 'dl-skeleton dl-skeleton-thumb'));
        card.appendChild(line('dl-skeleton-w80'));
        card.appendChild(line('dl-skeleton-w50'));
        group.appendChild(card);
      } else if (preset === 'table') {
        const row = el('div', 'dl-skeleton-row');
        for (let c = 0; c < (o.cols || 4); c += 1) row.appendChild(line());
        group.appendChild(row);
      } else if (preset === 'detail') {
        if (i === 0) group.appendChild(el('div', 'dl-skeleton dl-skeleton-hero'));
        group.appendChild(line(i % 3 === 2 ? 'dl-skeleton-w60' : ''));
      } else {
        const item = el('div', 'dl-skeleton-item');
        item.appendChild(el('div', 'dl-skeleton-circle dl-skeleton-avatar'));
        const body = el('div', 'dl-skeleton-body');
        body.appendChild(line('dl-skeleton-w70'));
        body.appendChild(line('dl-skeleton-w40'));
        item.appendChild(body);
        group.appendChild(item);
      }
    }
    container.appendChild(group);
    return group;
  }

  /* ---------------- 防重复点击 ---------------- */
  /**
   * 处理中禁用按钮并显示转圈，结束后恢复。再次点击直接返回同一个 Promise。
   * @template T
   * @param {HTMLElement} button
   * @param {() => (T|Promise<T>)} fn
   * @returns {Promise<T>}
   */
  function busy(button, fn) {
    if (button && button.__dlBusy) return button.__dlBusy;
    const run = Promise.resolve().then(fn);
    if (!button) return run;
    button.setAttribute('aria-busy', 'true');
    button.setAttribute('aria-disabled', 'true');
    if ('disabled' in button) button.disabled = true;
    const done = () => {
      button.removeAttribute('aria-busy');
      button.removeAttribute('aria-disabled');
      if ('disabled' in button) button.disabled = false;
      button.__dlBusy = null;
    };
    button.__dlBusy = run.then(
      (v) => {
        done();
        return v;
      },
      (e) => {
        done();
        throw e;
      }
    );
    return button.__dlBusy;
  }

  /* ---------------- 演示模式提示条 ---------------- */
  function demoBanner(container, opts) {
    if (!hasDom || !container) return null;
    const o = opts || {};
    const bar = el('div', 'dl-demo-banner');
    bar.setAttribute('role', 'note');
    const ic = el('span', 'dl-demo-banner__icon');
    ic.appendChild(icon(o.icon || 'sparkle-fill'));
    bar.appendChild(ic);
    const text = el('div', 'dl-demo-banner__text');
    text.appendChild(el('b', '', o.title || t('demo')));
    text.appendChild(document.createTextNode(o.text || t('demoText')));
    bar.appendChild(text);
    if (typeof o.onAction === 'function') {
      const btn = el('button', 'dl-demo-banner__action', o.actionText || t('demoAction'));
      btn.type = 'button';
      btn.appendChild(icon('chevron-right'));
      btn.addEventListener('click', o.onAction);
      bar.appendChild(btn);
    }
    container.prepend(bar);
    return bar;
  }

  /* ---------------- 主题切换控件 ---------------- */
  /**
   * 在容器里放一个「跟随系统 / 浅色 / 深色」分段控件，和 DlUI.theme 双向同步。各模块的设置页直接用它，保证体验一致。
   * @returns {HTMLElement|null}
   */
  function themeSwitcher(container, opts) {
    if (!hasDom || !container) return null;
    const o = opts || {};
    const seg = el('div', 'dl-segmented' + (o.block ? ' dl-segmented--block' : ''));
    seg.setAttribute('role', 'group');
    seg.setAttribute('aria-label', o.label || t('themeSystem') + ' / ' + t('themeLight') + ' / ' + t('themeDark'));
    const items = [
      ['system', 'monitor', 'themeSystem'],
      ['light', 'sun', 'themeLight'],
      ['dark', 'moon', 'themeDark']
    ];
    for (const [value, ic, key] of items) {
      const b = el('button');
      b.type = 'button';
      b.dataset.value = value;
      b.appendChild(icon(ic));
      b.appendChild(el('span', '', t(key)));
      seg.appendChild(b);
    }
    const sync = () =>
      seg
        .querySelectorAll('button')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.value === theme.get())));
    segmented(seg, (value) => {
      theme.set(value);
      if (typeof o.onChange === 'function') o.onChange(value);
    });
    theme.onChange(sync);
    container.appendChild(seg);
    sync();
    return seg;
  }

  /* ---------------- 断网提示 ---------------- */
  /**
   * 监听网络状态：断网时在页面顶部显示提示条，恢复后自动消失并提示一次。返回取消监听的函数。
   * 离线可用的模块（PWA）用它告诉用户「现在的修改只保存在本机」。
   */
  function offlineBanner(opts) {
    if (!hasDom || !root.addEventListener) return () => {};
    const o = opts || {};
    let bar = null;
    const show = () => {
      if (bar) return;
      bar = el('div', 'dl-offline');
      bar.setAttribute('role', 'status');
      bar.appendChild(icon('wifi-off'));
      bar.appendChild(el('span', '', o.text || t('offlineBanner')));
      document.body.appendChild(bar);
    };
    const hide = (announce) => {
      if (!bar) return;
      bar.remove();
      bar = null;
      if (announce) toast(o.backText || t('onlineAgain'), { type: 'success' });
    };
    const onOff = () => show();
    const onOn = () => hide(true);
    root.addEventListener('offline', onOff);
    root.addEventListener('online', onOn);
    if (root.navigator && root.navigator.onLine === false) show();
    return () => {
      root.removeEventListener('offline', onOff);
      root.removeEventListener('online', onOn);
      hide(false);
    };
  }

  /* ---------------- 动效 ---------------- */
  const reducedMotion = () =>
    !!(hasDom && root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /** 子元素依次淡入（每个延迟 40ms，最多 12 个，再多就同时出现） */
  function reveal(container) {
    if (!hasDom || !container) return;
    Array.from(container.children).forEach((child, i) => {
      child.classList.add('dl-reveal');
      child.style.setProperty('--dl-i', String(Math.min(i, 12)));
    });
  }

  /** 数字滚动到目标值 */
  function countUp(node, to, opts) {
    if (!hasDom || !node) return;
    const o = opts || {};
    const target = Number(to) || 0;
    const fmt = (v) => (o.prefix || '') + formatNumber(v, o.decimals) + (o.suffix || '');
    if (reducedMotion() || !root.requestAnimationFrame) {
      node.textContent = fmt(target);
      return;
    }
    const from = Number(o.from) || 0;
    const duration = o.duration || 900;
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      node.textContent = fmt(from + (target - from) * eased);
      if (p < 1) root.requestAnimationFrame(step);
    };
    root.requestAnimationFrame(step);
  }

  /* ---------------- 趋势线 ---------------- */
  // 坐标与曲线的算法和小程序 utils/dl-chart.js 一致（test/chart.test.js 对照两边的结果）
  // 只取真正的数：null、空字符串、布尔值在 Number() 里会变成 0 / 1，图上会多出一个假的「跌到 0」，这里当成缺失值去掉
  // Only real numbers: Number(null) / Number('') / Number(true) would turn missing values into 0 or 1.
  function chartNumbers(values) {
    const out = [];
    for (const v of values || []) {
      if (v === null || v === '' || typeof v === 'boolean' || (typeof v === 'string' && !v.trim())) continue;
      const n = Number(v);
      if (isFinite(n)) out.push(n);
    }
    return out;
  }
  // 用循环求最小最大：Math.min.apply 在十几万个点时会超出调用栈
  function chartRange(list) {
    let min = Infinity;
    let max = -Infinity;
    for (const v of list) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { min, max };
  }
  function sparkPoints(values, width, height, pad) {
    const list = chartNumbers(values);
    if (list.length < 2) return [];
    const { min, max } = chartRange(list);
    const span = max - min;
    const step = width / (list.length - 1);
    return list.map((v, i) => ({
      x: +(i * step).toFixed(2),
      y: +(span === 0 ? height / 2 : pad + (1 - (v - min) / span) * (height - pad * 2)).toFixed(2)
    }));
  }

  /** 一组数字 → 平滑曲线的 path（d 属性），左右各留半个线宽；少于 2 个数时返回空字符串 */
  function sparkPath(values, width, height, strokeWidth) {
    const sw = strokeWidth || 2;
    const pts = sparkPoints(values, width - sw, height, sw).map((p) => ({ x: +(p.x + sw / 2).toFixed(2), y: p.y }));
    if (!pts.length) return '';
    let d = `M${pts[0].x},${pts[0].y}`;
    for (let i = 1; i < pts.length; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const mx = +((a.x + b.x) / 2).toFixed(2);
      d += ` C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
    }
    return d;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  let sparkSeq = 0;
  function svgEl(name, attrs) {
    const el = document.createElementNS(SVG_NS, name);
    for (const k of Object.keys(attrs)) el.setAttribute(k, String(attrs[k]));
    return el;
  }

  /**
   * 在 el 里画一条趋势线：横向铺满容器、线宽不变，颜色跟随 el 的 CSS color（默认主色，
   * 加 dl-spark--success 等换色，放在头图卡片里自动变白），所以深浅主题不用重画。
   * 有 label 时作为图片朗读，否则对读屏隐藏（数值和涨跌应该已经以文字写在旁边）。
   */
  function sparkline(el, values, opts) {
    if (!hasDom || !el) return null;
    const o = Object.assign({ fill: true, strokeWidth: 2, label: '' }, opts);
    const W = 120;
    const H = 36;
    const line = sparkPath(values, W, H, o.strokeWidth);
    const svg = svgEl('svg', { class: 'dl-spark__svg', viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none' });
    if (o.label) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', o.label);
    } else svg.setAttribute('aria-hidden', 'true');
    if (line) {
      if (o.fill) {
        const id = 'dl-spark-' + (sparkSeq += 1);
        const grad = svgEl('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
        grad.appendChild(svgEl('stop', { offset: 0, 'stop-color': 'currentColor', 'stop-opacity': 0.28 }));
        grad.appendChild(svgEl('stop', { offset: 1, 'stop-color': 'currentColor', 'stop-opacity': 0 }));
        const defs = svgEl('defs', {});
        defs.appendChild(grad);
        svg.appendChild(defs);
        const tail = line.match(/(-?[\d.]+),(-?[\d.]+)$/);
        const head = line.match(/^M(-?[\d.]+),/);
        svg.appendChild(svgEl('path', { d: `${line} L${tail[1]},${H} L${head[1]},${H} Z`, fill: `url(#${id})` }));
      }
      svg.appendChild(
        svgEl('path', {
          d: line,
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': o.strokeWidth,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          'vector-effect': 'non-scaling-stroke'
        })
      );
    }
    el.classList.add('dl-spark');
    clear(el);
    el.appendChild(svg);
    return svg;
  }

  /* ---------------- 选项卡 / 分段控件（键盘可用） ---------------- */
  function bindSelectable(container, attr, onChange) {
    if (!hasDom || !container) return;
    const items = () => Array.from(container.querySelectorAll(':scope > button, :scope > [role="tab"]'));
    const select = (btn, focus) => {
      items().forEach((b) => {
        const on = b === btn;
        b.setAttribute(attr, on ? 'true' : 'false');
        if (attr === 'aria-selected') b.tabIndex = on ? 0 : -1;
      });
      if (focus) btn.focus();
      if (onChange) onChange(btn.dataset.value || btn.textContent.trim(), btn);
    };
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('button, [role="tab"]');
      if (btn && btn.parentElement === container) select(btn, false);
    });
    container.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
      const list = items();
      const cur = list.indexOf(document.activeElement);
      if (cur < 0) return;
      e.preventDefault();
      let next = cur;
      if (e.key === 'ArrowLeft') next = (cur - 1 + list.length) % list.length;
      if (e.key === 'ArrowRight') next = (cur + 1) % list.length;
      if (e.key === 'Home') next = 0;
      if (e.key === 'End') next = list.length - 1;
      select(list[next], true);
    });
  }
  const tabs = (container, onChange) => bindSelectable(container, 'aria-selected', onChange);
  const segmented = (container, onChange) => bindSelectable(container, 'aria-pressed', onChange);

  return {
    version: '0.1.0',
    t,
    setLocale,
    escapeHtml,
    resolveTheme,
    formatNumber,
    theme,
    toast,
    confirm,
    alert,
    sheet,
    state,
    skeleton,
    busy,
    icon: (name) => (hasDom ? icon(name) : null),
    demoBanner,
    themeSwitcher,
    offlineBanner,
    reveal,
    countUp,
    sparkline,
    sparkPath,
    tabs,
    segmented,
    reducedMotion,
    _messages: MESSAGES,
    _clear: clear
  };
});
