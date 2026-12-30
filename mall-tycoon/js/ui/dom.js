/* 商场物业经营模拟 · 界面工具：安全的 HTML 模板、选择器、内联 SVG 图标、弹窗栈、提示条、下载与读文件 */
(function (root) {
  'use strict';

  const Mall = (root.Mall = root.Mall || {});
  const UI = (Mall.UI = Mall.UI || {});

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ESC[c]);
  }

  /** 已转义 / 可信的 HTML 片段 */
  class Raw {
    constructor(s) {
      this.s = s;
    }
    toString() {
      return this.s;
    }
  }
  const raw = (s) => new Raw(String(s));

  function toHtml(v) {
    if (v === null || v === undefined || v === false) return '';
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(toHtml).join('');
    return escapeHtml(String(v));
  }

  /**
   * 标签模板：插值默认转义，只有 raw() / html`` 的结果原样输出。界面里所有动态内容都经过这里。
   * @returns {Raw}
   */
  function html(strings, ...vals) {
    let out = strings[0];
    for (let i = 0; i < vals.length; i++) out += toHtml(vals[i]) + strings[i + 1];
    return new Raw(out);
  }

  const $ = (sel, rootEl) => (rootEl || document).querySelector(sel);
  const $$ = (sel, rootEl) => Array.from((rootEl || document).querySelectorAll(sel));

  /**
   * CSP 不允许 style 属性，动态尺寸和位置写成 data-*，渲染后用 CSSOM 设置：
   * data-w="42"（宽度百分比）、data-h="30"（高度百分比）、data-grid="列 行 宽 高"（网格位置）。
   */
  function applyStyles(el) {
    for (const n of $$('[data-w]', el)) n.style.width = Math.max(0, Math.min(100, Number(n.dataset.w) || 0)) + '%';
    for (const n of $$('[data-h]', el)) n.style.height = Math.max(0, Math.min(100, Number(n.dataset.h) || 0)) + '%';
    for (const n of $$('[data-grid]', el)) {
      const [c, r, w, h] = n.dataset.grid.split(' ').map(Number);
      n.style.gridColumn = c + ' / span ' + w;
      n.style.gridRow = r + ' / span ' + h;
    }
  }

  function setHtml(el, h) {
    el.innerHTML = String(h);
    applyStyles(el);
  }

  /** 界面图标（24 网格，描边随 currentColor） */
  const ICONS = {
    logo: '<path d="M3 21h18"/><path d="M5 21V9l7-5 7 5v12"/><path d="M9 21v-5h6v5"/><path d="M9 11h.01M15 11h.01"/>',
    dashboard:
      '<rect x="3.5" y="3.5" width="7" height="8" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.5"/><rect x="3.5" y="14.5" width="7" height="6" rx="1.5"/>',
    floor: '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><path d="M3.5 10h17M10 10v10.5M14 3.5V10"/>',
    ops: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><path d="M16 5.5a3 3 0 0 1 0 5.6M18 14.6c1.4.8 2.3 2.4 2.6 4.9"/>',
    marketing:
      '<path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    finance: '<path d="M4 19.5h16"/><path d="M6 16l4-5 3.5 3L19 7"/><path d="M15 7h4v4"/>',
    log: '<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    save: '<path d="M5 3.5h11l3.5 3.5v13H5z"/><path d="M8 3.5v5h7v-5M8 20.5v-6h8v6"/>',
    help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.3a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6"/><path d="M12 17h.01"/>',
    keyboard:
      '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
    system: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',
    lang: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>',
    soundOn: '<path d="M4 10v4h3l5 4V6L7 10z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5M18.5 7a7 7 0 0 1 0 10"/>',
    soundOff: '<path d="M4 10v4h3l5 4V6L7 10z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v5M18 9.5v5"/>',
    people:
      '<circle cx="8.5" cy="8.5" r="3"/><circle cx="16.5" cy="9.5" r="2.5"/><path d="M3 19c.5-3 2.7-4.8 5.5-4.8s5 1.8 5.5 4.8M14.5 14.6c2.7-.3 5.1 1.2 6 4.4"/>',
    store:
      '<path d="M4 9.5l1.5-5h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 11.5v8h13v-8M10 19.5v-4.5h4v4.5"/>',
    smile: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
    shield: '<path d="M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6z"/><path d="M9 12l2 2 4-4"/>',
    star: '<path d="M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.7z"/>',
    trophy:
      '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 3M16 6h3a3 3 0 0 1-3 3M12 13v4M8.5 20.5h7M9.5 17h5v3.5h-5z"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
    bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
    wrench:
      '<path d="M14.5 6.5a4 4 0 0 0 5 5L12 19l-3-3 7.5-7.5"/><path d="M14.5 6.5L17 4l3 3-2.5 2.5M9 16l-4.5 4.5"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4.5 15v4.5h15V15"/>',
    download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4.5 15v4.5h15V15"/>',
    trash: '<path d="M4.5 7h15M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    event: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
    door: '<path d="M6 21V4h10v17"/><path d="M16 6h2.5v15M13 12.5h.01"/>',
    parking: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M10 16.5V8h3a2.5 2.5 0 0 1 0 5h-3"/>',
    escalator: '<path d="M4 18h4l8-10h4"/><path d="M4 18v2.5h16V8"/>',
    atrium: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="3"/>',
    desk: '<path d="M3.5 10.5h17v3h-17zM5.5 13.5v6M18.5 13.5v6"/><circle cx="12" cy="6" r="2.5"/>',
    restroom:
      '<circle cx="8" cy="5.5" r="1.8"/><circle cx="16" cy="5.5" r="1.8"/><path d="M8 9v11M5.5 9h5l-.5 6M16 9l-2.5 7h5zM16 16v4M12 4v16"/>'
  };

  /** 内联 SVG 图标（装饰用，aria-hidden） */
  function icon(name, cls) {
    const body = ICONS[name] || ICONS.event;
    return raw(
      '<svg class="ic' +
        (cls ? ' ' + escapeHtml(cls) : '') +
        '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        body +
        '</svg>'
    );
  }

  // ———————————————————— 弹窗栈 ————————————————————

  const stack = [];
  let lastFocus = null;
  const FOCUSABLE =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea, [tabindex]:not([tabindex="-1"])';

  /**
   * 打开弹窗。render() 返回 { title, body, footer }（都是 html``），状态变化后可以 refresh 重新渲染。
   * @param {{id:string, render:Function, size?:string, closable?:boolean, onClose?:Function, kind?:string}} opts
   */
  function openDialog(opts) {
    closeDialog(opts.id, true);
    const host = $('#dialogRoot');
    const wrap = document.createElement('div');
    wrap.className = 'dlg-backdrop';
    wrap.dataset.dialog = opts.id;
    const titleId = 'dlg-title-' + opts.id;
    wrap.innerHTML =
      '<div class="dlg dlg-' +
      escapeHtml(opts.size || 'md') +
      (opts.kind ? ' dlg-' + escapeHtml(opts.kind) : '') +
      '" role="dialog" aria-modal="true" aria-labelledby="' +
      titleId +
      '"><div class="dlg-head"><h2 class="dlg-title" id="' +
      titleId +
      '"></h2></div><div class="dlg-body"></div><div class="dlg-foot"></div></div>';
    host.appendChild(wrap);
    if (!stack.length) lastFocus = document.activeElement;
    const entry = Object.assign({ el: wrap, closable: opts.closable !== false }, opts);
    stack.push(entry);
    refreshDialog(opts.id);
    document.body.classList.add('has-dialog');
    requestAnimationFrame(() => wrap.classList.add('is-open'));
    const first =
      $('.dlg-body ' + FOCUSABLE, wrap) || $('.dlg-foot ' + FOCUSABLE, wrap) || $('.dlg-head ' + FOCUSABLE, wrap);
    if (first) first.focus({ preventScroll: true });
    return wrap;
  }

  function refreshDialog(id) {
    const entry = stack.find((d) => d.id === id);
    if (!entry) return;
    const r = entry.render();
    if (!r) return;
    const head = $('.dlg-head', entry.el);
    const active = document.activeElement;
    const activeKey = active && entry.el.contains(active) ? active.dataset.focusKey || null : null;
    $('.dlg-title', entry.el).innerHTML = String(r.title || '');
    const closeBtn = $('.dlg-close', head);
    if (entry.closable && !closeBtn) {
      head.insertAdjacentHTML(
        'beforeend',
        '<button type="button" class="icon-btn dlg-close" data-action="dialog-close" data-dialog-id="' +
          escapeHtml(id) +
          '" aria-label="' +
          escapeHtml(UI.t ? UI.t('common.close') : 'Close') +
          '">' +
          icon('close') +
          '</button>'
      );
    }
    setHtml($('.dlg-body', entry.el), r.body || '');
    const foot = $('.dlg-foot', entry.el);
    setHtml(foot, r.footer || '');
    foot.hidden = !r.footer;
    if (activeKey) {
      const again = $('[data-focus-key="' + activeKey + '"]', entry.el);
      if (again) again.focus({ preventScroll: true });
    }
  }

  function refreshAllDialogs() {
    for (const d of stack.slice()) refreshDialog(d.id);
  }

  function closeDialog(id, silent) {
    const i = stack.findIndex((d) => d.id === id);
    if (i < 0) return false;
    const [entry] = stack.splice(i, 1);
    entry.el.remove();
    if (!stack.length) {
      document.body.classList.remove('has-dialog');
      if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
    }
    if (!silent && entry.onClose) entry.onClose();
    return true;
  }

  const topDialog = () => (stack.length ? stack[stack.length - 1] : null);
  const isOpen = (id) => stack.some((d) => d.id === id);

  /** 焦点限制在最上层弹窗里（Tab / Shift+Tab 循环） */
  function trapFocus(e) {
    const top = topDialog();
    if (!top || e.key !== 'Tab') return;
    const items = $$(FOCUSABLE, top.el).filter((n) => n.offsetParent !== null || n === document.activeElement);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!top.el.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /**
   * 二次确认（危险操作）。返回 Promise<boolean>。
   * @param {{title:string, message:string, confirm:string, danger?:boolean}} o
   */
  function confirmDialog(o) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        closeDialog('confirm', true);
        resolve(v);
      };
      UI.pendingConfirm = finish;
      openDialog({
        id: 'confirm',
        size: 'sm',
        onClose: () => finish(false),
        render: () => ({
          title: o.title,
          body: html`<p class="confirm-msg">${o.message}</p>`,
          footer: html`<button type="button" class="btn" data-action="confirm-no">${UI.t('common.cancel')}</button>
            <button type="button" class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm-yes">
              ${o.confirm}
            </button>`
        })
      });
    });
  }

  // ———————————————————— 提示条 ————————————————————

  /**
   * @param {string} text
   * @param {'info'|'good'|'bad'|'warn'} [kind]
   */
  function toast(text, kind) {
    const host = $('#toastRoot');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast toast-' + (kind || 'info');
    el.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
    el.textContent = text;
    host.appendChild(el);
    while (host.children.length > 4) host.firstChild.remove();
    setTimeout(() => el.classList.add('is-leaving'), 3600);
    setTimeout(() => el.remove(), 4000);
  }

  // ———————————————————— 文件 ————————————————————

  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** 读用户选的文件（文本）。超过 maxBytes 直接拒绝，不读进内存 */
  function readFileText(file, maxBytes) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('nofile'));
      if (maxBytes && file.size > maxBytes) return reject(new Error('tooLarge'));
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(new Error('read'));
      r.readAsText(file);
    });
  }

  const prefersReducedMotion = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);

  Object.assign(UI, {
    escapeHtml,
    html,
    raw,
    Raw,
    $,
    $$,
    setHtml,
    applyStyles,
    icon,
    ICONS,
    openDialog,
    refreshDialog,
    refreshAllDialogs,
    closeDialog,
    topDialog,
    isOpen,
    trapFocus,
    confirmDialog,
    toast,
    download,
    readFileText,
    prefersReducedMotion
  });
})(typeof self !== 'undefined' ? self : this);
