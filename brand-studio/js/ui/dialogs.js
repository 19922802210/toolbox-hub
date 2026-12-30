/* 品牌设计生成器 · 弹窗、确认框、菜单、轻提示（焦点陷阱、Esc 关闭、关闭后焦点回到原处） */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { html, icon, $ } = UI.dom;

  let t = (k) => k;
  let registerActions = () => {};
  const stack = [];

  function focusables(el) {
    return Array.from(
      el.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((x) => x.offsetParent !== null || x === document.activeElement);
  }

  function onKeydown(e) {
    const top = stack[stack.length - 1];
    if (!top) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (top.dismissible !== false) close(top.id, null);
      return;
    }
    if (e.key === 'Tab') {
      const list = focusables(top.el);
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  /**
   * 打开弹窗。
   * @param {{id:string, title:string, subtitle?:string, body:any, footer?:any, size?:string, dismissible?:boolean, onClose?:Function, initialFocus?:string}} o
   * @returns {{el:HTMLElement, close:Function}}
   */
  function open(o) {
    if (stack.some((s) => s.id === o.id)) close(o.id, null);
    const host = $('#dialogs');
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.dataset.dialog = o.id;
    const titleId = 'dlg-title-' + o.id;
    wrap.innerHTML = String(html`
      <div class="modal ${o.size || ''}" role="dialog" aria-modal="true" aria-labelledby="${titleId}">
        <div class="modal-head">
          <div>
            <h2 id="${titleId}">${o.title}</h2>
            ${o.subtitle ? html`<p>${o.subtitle}</p>` : ''}
          </div>
          ${
            o.dismissible === false
              ? ''
              : html`<button
                  type="button"
                  class="icon-btn"
                  data-action="dialog-close"
                  data-dialog-id="${o.id}"
                  aria-label="${t('common.close')}"
                  title="${t('common.close')}"
                >
                  ${icon('close')}
                </button>`
          }
        </div>
        <div class="modal-body">${o.body}</div>
        ${o.footer ? html`<div class="modal-foot">${o.footer}</div>` : ''}
      </div>
    `);
    host.appendChild(wrap);
    const entry = {
      id: o.id,
      el: wrap,
      prevFocus: document.activeElement,
      onClose: o.onClose,
      dismissible: o.dismissible
    };
    stack.push(entry);
    wrap.addEventListener('mousedown', (e) => {
      if (e.target === wrap && o.dismissible !== false) entry.backdropDown = true;
    });
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap && entry.backdropDown) close(o.id, null);
      entry.backdropDown = false;
    });
    requestAnimationFrame(() => {
      const target =
        (o.initialFocus && wrap.querySelector(o.initialFocus)) ||
        focusables(wrap).find((x) => x.dataset.action !== 'dialog-close') ||
        focusables(wrap)[0];
      if (target) target.focus();
    });
    return { el: wrap, close: (v) => close(o.id, v) };
  }

  function close(id, value) {
    const i = stack.findIndex((s) => s.id === id);
    if (i < 0) return;
    const [entry] = stack.splice(i, 1);
    entry.el.remove();
    if (entry.onClose) entry.onClose(value);
    if (entry.prevFocus && document.contains(entry.prevFocus) && entry.prevFocus.focus) entry.prevFocus.focus();
  }

  function isOpen(id) {
    return id ? stack.some((s) => s.id === id) : stack.length > 0;
  }

  function get(id) {
    const s = stack.find((x) => x.id === id);
    return s ? s.el : null;
  }

  /**
   * 确认框（危险操作二次确认）
   * @returns {Promise<boolean>}
   */
  function confirm(o) {
    return new Promise((resolve) => {
      open({
        id: 'confirm',
        size: 'sm',
        title: o.title,
        body: html`<p class="muted m0">${o.message}</p>`,
        footer: html`
          <button type="button" class="btn" data-action="confirm-answer" data-answer="no">
            ${o.cancel || t('common.cancel')}
          </button>
          <button
            type="button"
            class="btn ${o.danger ? 'danger solid' : 'primary'}"
            data-action="confirm-answer"
            data-answer="yes"
            data-autofocus
          >
            ${o.ok || t('common.ok')}
          </button>
        `,
        initialFocus: o.danger ? '[data-answer="no"]' : '[data-answer="yes"]',
        onClose: (v) => resolve(v === true)
      });
    });
  }

  /**
   * 多选一（例如「替换当前 / 新建项目 / 取消」）
   * @param {{title:string, message:string, options:{id:string,label:string,primary?:boolean,danger?:boolean}[]}} o
   * @returns {Promise<string|null>}
   */
  function choice(o) {
    return new Promise((resolve) => {
      open({
        id: 'choice',
        size: 'sm',
        title: o.title,
        body: html`<p class="muted m0">${o.message}</p>`,
        footer: html`
          <button type="button" class="btn" data-action="choice-pick" data-choice="">${t('common.cancel')}</button>
          ${o.options.map(
            (op) =>
              html`<button
                type="button"
                class="btn ${op.primary ? 'primary' : ''} ${op.danger ? 'danger' : ''}"
                data-action="choice-pick"
                data-choice="${op.id}"
              >
                ${op.label}
              </button>`
          )}
        `,
        onClose: (v) => resolve(v || null)
      });
    });
  }

  /** 轻提示 */
  function toast(message, kind, ms) {
    const host = $('#toasts');
    const el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    el.innerHTML = String(
      html`${icon(kind === 'error' ? 'warning' : kind === 'success' ? 'check' : 'info')}<span>${message}</span>`
    );
    host.appendChild(el);
    setTimeout(() => el.remove(), ms || (kind === 'error' ? 6000 : 2600));
    while (host.children.length > 4) host.firstChild.remove();
  }

  // ---------- 下拉菜单 ----------
  let menuEl = null;
  let menuAnchor = null;

  /**
   * @param {HTMLElement} anchor
   * @param {({label:string, action:string, data?:object, icon?:string, kbd?:string, danger?:boolean, disabled?:boolean, checked?:boolean}|'-'|{heading:string})[]} items
   */
  function menu(anchor, items) {
    closeMenu();
    menuAnchor = anchor;
    menuEl = document.createElement('div');
    menuEl.className = 'menu';
    menuEl.setAttribute('role', 'menu');
    menuEl.innerHTML = String(
      html`${items.map((it) => {
        if (it === '-') return html`<hr />`;
        if (it.heading) return html`<div class="menu-label">${it.heading}</div>`;
        const data = Object.entries(it.data || {}).map(([k, v]) => html` data-${k}="${v}"`);
        return html`<button
          type="button"
          role="menuitem"
          class="${it.danger ? 'danger' : ''}"
          data-action="${it.action}"
          ${data}
          ${it.disabled ? 'disabled' : ''}
        >
          ${it.checked !== undefined ? icon(it.checked ? 'check' : '', 'sm') : it.icon ? icon(it.icon, 'sm') : ''}
          ${it.checked !== undefined && !it.checked ? html`<span class="menu-spacer"></span>` : ''}
          <span>${it.label}</span>${it.kbd ? html`<span class="kbd">${it.kbd}</span>` : ''}
        </button>`;
      })}`
    );
    document.body.appendChild(menuEl);
    const r = anchor.getBoundingClientRect();
    const mw = menuEl.offsetWidth;
    const mh = menuEl.offsetHeight;
    let left = Math.min(r.left, window.innerWidth - mw - 8);
    let top = r.bottom + 6;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    left = Math.max(8, left);
    menuEl.style.left = left + 'px';
    menuEl.style.top = top + 'px';
    anchor.setAttribute('aria-expanded', 'true');
    const first = menuEl.querySelector('button:not([disabled])');
    if (first) first.focus();
    menuEl.addEventListener('keydown', (e) => {
      const btns = Array.from(menuEl.querySelectorAll('button:not([disabled])'));
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        btns[(i + 1) % btns.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        btns[(i - 1 + btns.length) % btns.length].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
    });
  }

  function closeMenu(refocus) {
    if (!menuEl) return;
    menuEl.remove();
    menuEl = null;
    if (menuAnchor) {
      menuAnchor.setAttribute('aria-expanded', 'false');
      if (refocus) menuAnchor.focus();
    }
    menuAnchor = null;
  }

  function init(app) {
    t = app.t;
    registerActions = app.registerActions;
    document.addEventListener('keydown', onKeydown, true);
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (
          menuEl &&
          !menuEl.contains(e.target) &&
          e.target !== menuAnchor &&
          !(menuAnchor && menuAnchor.contains(e.target))
        )
          closeMenu();
      },
      true
    );
    document.addEventListener(
      'click',
      (e) => {
        if (menuEl && menuEl.contains(e.target) && e.target.closest('[data-action]')) setTimeout(() => closeMenu(), 0);
      },
      true
    );
    window.addEventListener('resize', () => closeMenu());
    registerActions({
      'dialog-close': (el) => close(el.dataset.dialogId || (stack[stack.length - 1] || {}).id, null),
      'confirm-answer': (el) => close('confirm', el.dataset.answer === 'yes'),
      'choice-pick': (el) => close('choice', el.dataset.choice || null)
    });
  }

  UI.dialogs = { init, open, close, isOpen, get, confirm, choice, toast, menu, closeMenu };
})(typeof self !== 'undefined' ? self : this);
