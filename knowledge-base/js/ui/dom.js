/**
 * 界面通用工具：安全的 HTML 模板、图标、操作注册与事件委托（含防重复点击）、
 * 提示条、对话框、弹出菜单、下载、复制。
 */
(function () {
  'use strict';
  const U = window.KBUtil;

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];

  /** 已转义的 HTML 片段。 */
  class Raw {
    constructor(s) {
      this.s = String(s);
    }
    toString() {
      return this.s;
    }
  }
  const raw = (s) => new Raw(s);

  function toHtml(v) {
    if (v == null || v === false) return '';
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(toHtml).join('');
    return U.escapeHtml(v);
  }

  /**
   * 标签模板：插值自动转义，raw() 包裹的片段和嵌套的 html`` 原样拼接。
   * @returns {Raw}
   */
  function html(strings, ...values) {
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += toHtml(values[i]) + strings[i + 1];
    return new Raw(out);
  }

  function setHtml(el, h) {
    el.innerHTML = h instanceof Raw ? h.s : U.escapeHtml(h);
  }

  /** 内联 SVG 图标（引用 index.html 里的 <symbol>）。 */
  function icon(name, cls) {
    return raw(
      `<svg class="icon${cls ? ' ' + cls : ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`
    );
  }

  // ---------- 操作注册与委托 ----------

  const actions = Object.create(null);
  const busy = new WeakSet();
  let errorHandler = (e) => console.error(e);

  /**
   * 注册一个可点击操作：元素写 data-action="name"，点击时调用 fn(el, event)。
   * fn 返回 Promise 时，执行期间按钮禁用，防止重复点击。
   */
  function defineAction(name, fn) {
    actions[name] = fn;
  }

  function hasAction(name) {
    return !!actions[name];
  }

  function onError(fn) {
    errorHandler = fn;
  }

  async function runAction(el, ev) {
    const name = el.getAttribute('data-action');
    const fn = actions[name];
    if (!fn) {
      console.warn('未注册的操作：' + name);
      return;
    }
    if (busy.has(el)) return;
    let result;
    try {
      result = fn(el, ev);
    } catch (e) {
      errorHandler(e);
      return;
    }
    if (result && typeof result.then === 'function') {
      busy.add(el);
      el.setAttribute('aria-busy', 'true');
      const wasDisabled = el.disabled;
      if (el.tagName === 'BUTTON') el.disabled = true;
      try {
        await result;
      } catch (e) {
        errorHandler(e);
      } finally {
        busy.delete(el);
        el.removeAttribute('aria-busy');
        if (el.tagName === 'BUTTON' && el.isConnected) el.disabled = wasDisabled;
      }
    }
  }

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-action]');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    if (el.tagName === 'A' || el.tagName === 'BUTTON') ev.preventDefault();
    runAction(el, ev);
  });

  // ---------- 提示条 ----------

  /**
   * @param {string} message
   * @param {{type?: 'info'|'success'|'error'|'warning', action?: {label: string, run: () => void}, timeout?: number}} [opts]
   */
  function toast(message, opts) {
    const o = opts || {};
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast toast-' + (o.type || 'info');
    el.setAttribute('role', o.type === 'error' ? 'alert' : 'status');
    const iconName = { success: 'check', error: 'alert', warning: 'alert', info: 'info' }[o.type || 'info'];
    setHtml(
      el,
      html`${icon(iconName)}<span class="toast-text">${message}</span>${
          o.action
            ? html`<button type="button" class="btn btn-ghost btn-sm" data-action="toast-action">
                ${o.action.label}
              </button>`
            : ''
        }<button type="button" class="icon-btn btn-sm" data-action="toast-close" aria-label="${o.closeLabel || '×'}">
          ${icon('x')}
        </button>`
    );
    el._action = o.action;
    box.appendChild(el);
    const timeout = o.timeout == null ? (o.type === 'error' ? 8000 : o.action ? 7000 : 3500) : o.timeout;
    if (timeout > 0) el._timer = setTimeout(() => dismiss(el), timeout);
    while (box.children.length > 4) dismiss(box.firstElementChild);
    return el;
  }

  function dismiss(el) {
    if (!el || !el.isConnected) return;
    clearTimeout(el._timer);
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 180);
  }

  defineAction('toast-action', (el) => {
    const t = el.closest('.toast');
    if (t && t._action) t._action.run();
    dismiss(t);
  });
  defineAction('toast-close', (el) => dismiss(el.closest('.toast')));

  // ---------- 对话框 ----------

  const dialogStack = [];

  /**
   * 打开模态对话框（基于 <dialog>，自带焦点管理和 Esc 关闭）。
   * @param {{title: string, body: Raw, footer?: Raw, size?: 'sm'|'md'|'lg'|'xl', className?: string, onOpen?: (el: HTMLElement) => void, closeLabel?: string}} o
   * @returns {{el: HTMLDialogElement, close: (v?: *) => void, result: Promise<*>}}
   */
  function openDialog(o) {
    const d = document.createElement('dialog');
    d.className = 'dialog dialog-' + (o.size || 'md') + (o.className ? ' ' + o.className : '');
    const titleId = U.uid('dlg');
    d.setAttribute('aria-labelledby', titleId);
    setHtml(
      d,
      html`<div class="dialog-head">
          <h2 class="dialog-title" id="${titleId}">${o.title}</h2>
          <button type="button" class="icon-btn" data-action="dialog-close" aria-label="${o.closeLabel || 'Close'}">
            ${icon('x')}
          </button>
        </div>
        <div class="dialog-body">${o.body}</div>
        ${o.footer ? html`<div class="dialog-foot">${o.footer}</div>` : ''}`
    );
    document.body.appendChild(d);
    let resolve;
    const result = new Promise((r) => (resolve = r));
    let closed = false;
    const prevFocus = document.activeElement;
    const close = (v) => {
      if (closed) return;
      closed = true;
      const i = dialogStack.indexOf(api);
      if (i >= 0) dialogStack.splice(i, 1);
      if (d.open) d.close();
      d.remove();
      if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === 'function') prevFocus.focus();
      if (o.onClose) o.onClose(v);
      resolve(v);
    };
    const api = { el: d, close, result };
    d._api = api;
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(null);
    });
    d.addEventListener('mousedown', (e) => {
      // 点遮罩关闭（只对非表单类对话框生效）
      if (e.target === d && o.backdropClose !== false) close(null);
    });
    dialogStack.push(api);
    d.showModal();
    if (o.onOpen) o.onOpen(d);
    return api;
  }

  function currentDialog(el) {
    const d = el && el.closest('dialog');
    return d && d._api ? d._api : dialogStack[dialogStack.length - 1];
  }

  defineAction('dialog-close', (el) => {
    const api = currentDialog(el);
    if (api) api.close(null);
  });
  defineAction('dialog-result', (el) => {
    const api = currentDialog(el);
    if (api) api.close(el.getAttribute('data-value'));
  });

  /**
   * 确认框。
   * @returns {Promise<boolean>}
   */
  async function confirm(o) {
    const dlg = openDialog({
      title: o.title,
      size: 'sm',
      closeLabel: o.cancelLabel,
      body: html`<div class="confirm-body">
        ${o.danger ? html`<span class="confirm-icon is-danger">${icon('alert')}</span>` : ''}
        <div>${o.message instanceof Raw ? o.message : html`<p>${o.message}</p>`}</div>
      </div>`,
      footer: html`<button type="button" class="btn" data-action="dialog-result" data-value="no">
          ${o.cancelLabel}</button
        ><button
          type="button"
          class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}"
          data-action="dialog-result"
          data-value="yes"
          data-autofocus
        >
          ${o.okLabel}
        </button>`,
      onOpen: (d) => {
        const b = $('[data-autofocus]', d);
        if (b) b.focus();
      }
    });
    return (await dlg.result) === 'yes';
  }

  /**
   * 输入框。validate 返回错误文字（或空表示通过）。
   * @returns {Promise<string|null>}
   */
  async function prompt(o) {
    const inputId = U.uid('in');
    const dlg = openDialog({
      title: o.title,
      size: 'sm',
      closeLabel: o.cancelLabel,
      body: html`<form class="form" data-prompt-form>
        <label class="field"
          ><span class="field-label">${o.label}</span
          ><input
            class="input"
            id="${inputId}"
            type="text"
            value="${o.value || ''}"
            placeholder="${o.placeholder || ''}"
            autocomplete="off"
            spellcheck="false"
        /></label>
        <p class="field-error" role="alert" hidden></p>
        ${o.hint ? html`<p class="field-hint">${o.hint}</p>` : ''}
      </form>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close">${o.cancelLabel}</button
        ><button type="button" class="btn btn-primary" data-action="prompt-ok">${o.okLabel}</button>`,
      onOpen: (d) => {
        const input = $('#' + inputId, d);
        input.focus();
        input.select();
        $('form', d).addEventListener('submit', (e) => {
          e.preventDefault();
          submitPrompt(d);
        });
      }
    });
    dlg.el._validate = o.validate;
    dlg.el._inputId = inputId;
    return dlg.result;
  }

  function submitPrompt(d) {
    const input = $('#' + d._inputId, d);
    const v = input.value.trim();
    const err = d._validate ? d._validate(v) : null;
    const box = $('.field-error', d);
    if (err) {
      box.textContent = err;
      box.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    d._api.close(v);
  }

  defineAction('prompt-ok', (el) => submitPrompt(el.closest('dialog')));

  // ---------- 弹出菜单 ----------

  let openMenu = null;

  function closeMenu() {
    if (!openMenu) return;
    const m = openMenu;
    openMenu = null;
    m.el.remove();
    document.removeEventListener('mousedown', m.outside, true);
    document.removeEventListener('keydown', m.keys, true);
    window.removeEventListener('resize', closeMenu);
    if (m.anchor && m.anchor.isConnected) {
      m.anchor.setAttribute('aria-expanded', 'false');
      if (m.restoreFocus) m.anchor.focus();
    }
  }

  function position(el, anchorRect, prefer) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const r = el.getBoundingClientRect();
    let left = prefer === 'right' ? anchorRect.right - r.width : anchorRect.left;
    let top = anchorRect.bottom + 4;
    if (left + r.width > vw - 8) left = vw - r.width - 8;
    if (left < 8) left = 8;
    if (top + r.height > vh - 8) top = Math.max(8, anchorRect.top - r.height - 4);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  /**
   * 弹出菜单。items: {label, icon?, run, danger?, disabled?, checked?} 或 {separator: true}
   * @param {HTMLElement} anchor
   * @param {object[]} items
   * @param {{align?: 'left'|'right', x?: number, y?: number}} [opts]
   */
  function menu(anchor, items, opts) {
    closeMenu();
    const o = opts || {};
    const el = document.createElement('div');
    el.className = 'menu';
    el.setAttribute('role', 'menu');
    setHtml(
      el,
      html`${items.map((it, i) =>
        it.separator
          ? html`<div class="menu-sep" role="separator"></div>`
          : html`<button
              type="button"
              class="menu-item${it.danger ? ' is-danger' : ''}"
              role="menuitem"
              data-action="menu-item"
              data-index="${i}"
              ${it.disabled ? raw(' disabled') : ''}
            >
              ${it.icon ? icon(it.icon) : html`<span class="icon"></span>`}<span>${it.label}</span>${
                it.checked ? html`<span class="menu-check">${icon('check')}</span>` : ''
              }${it.hint ? html`<span class="menu-hint">${it.hint}</span>` : ''}
            </button>`
      )}`
    );
    document.body.appendChild(el);
    const rect = o.x != null ? { left: o.x, right: o.x, top: o.y, bottom: o.y } : anchor.getBoundingClientRect();
    position(el, rect, o.align);
    const outside = (e) => {
      if (!el.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) closeMenu();
    };
    const keys = (e) => {
      const btns = $$('.menu-item:not([disabled])', el);
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        openMenu.restoreFocus = true;
        closeMenu();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        btns[(i + 1) % btns.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        btns[(i - 1 + btns.length) % btns.length].focus();
      } else if (e.key === 'Tab') closeMenu();
    };
    openMenu = { el, anchor, items, outside, keys, restoreFocus: false };
    anchor.setAttribute('aria-expanded', 'true');
    setTimeout(() => {
      document.addEventListener('mousedown', outside, true);
      document.addEventListener('keydown', keys, true);
      window.addEventListener('resize', closeMenu);
    });
    const first = $('.menu-item:not([disabled])', el);
    if (first) first.focus();
  }

  defineAction('menu-item', (el) => {
    if (!openMenu) return;
    const it = openMenu.items[Number(el.getAttribute('data-index'))];
    openMenu.restoreFocus = false;
    const anchor = openMenu.anchor;
    closeMenu();
    if (it && it.run) {
      if (anchor && anchor.isConnected) anchor.focus();
      return it.run();
    }
  });

  // ---------- 其他 ----------

  /** 触发浏览器下载。 */
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  /** 复制文字（优先 Clipboard API，失败时退回 execCommand）。 */
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      // 继续尝试旧方法
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'sr-only';
    document.body.appendChild(ta);
    ta.select();
    let ok;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  function debounce(fn, ms) {
    let timer = null;
    const d = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...args);
      }, ms);
    };
    d.flush = (...args) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        fn(...args);
      }
    };
    d.cancel = () => {
      clearTimeout(timer);
      timer = null;
    };
    d.pending = () => timer !== null;
    return d;
  }

  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  window.KBDom = {
    $,
    $$,
    html,
    raw,
    Raw,
    setHtml,
    icon,
    defineAction,
    hasAction,
    onError,
    toast,
    openDialog,
    confirm,
    prompt,
    menu,
    closeMenu,
    position,
    download,
    copyText,
    debounce,
    reducedMotion
  };
})();
