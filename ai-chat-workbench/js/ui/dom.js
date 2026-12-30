/**
 * 界面通用部件：事件委托与动作注册、提示条（toast）、对话框、弹出菜单、复制、下载、读文件、防重复点击。
 *
 * 所有可点击元素都用 data-action="名字"，处理函数用 AIWB.act('名字', fn) 注册；
 * 表单控件用 data-change / data-input，表单用 data-submit。这样「每个按钮都有真实功能」可以被静态检查。
 */
(function (root) {
  'use strict';
  const AIWB = (root.AIWB = root.AIWB || {});
  const esc = root.AIWBCore.util.escapeHtml;

  const $ = (sel, scope) => (scope || document).querySelector(sel);
  const $$ = (sel, scope) => Array.from((scope || document).querySelectorAll(sel));

  /* ---------- 动作注册与事件委托 ---------- */

  const registry = { click: Object.create(null), change: Object.create(null), input: Object.create(null) };

  /** 注册点击动作（也用于 data-submit 表单提交） */
  function act(name, fn) {
    registry.click[name] = fn;
  }
  /** 注册 change 事件（select、checkbox、文件选择等） */
  function onChange(name, fn) {
    registry.change[name] = fn;
  }
  /** 注册 input 事件（输入框实时变化） */
  function onInput(name, fn) {
    registry.input[name] = fn;
  }

  function reportError(err) {
    // 真正的程序错误：打印出来便于排查，同时给用户一个提示
    console.error(err);
    toast(AIWB.i18n.t('common.unexpected'), 'error');
  }

  function run(fn, el, e) {
    try {
      const r = fn(el, e);
      if (r && typeof r.catch === 'function') r.catch(reportError);
    } catch (err) {
      reportError(err);
    }
  }

  function bindDelegation() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
      const fn = registry.click[el.getAttribute('data-action')];
      if (!fn) return;
      e.preventDefault();
      if (menuEl && menuEl.contains(el)) closeMenu(true);
      run(fn, el, e);
    });
    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-change]');
      if (!el) return;
      const fn = registry.change[el.getAttribute('data-change')];
      if (fn) run(fn, el, e);
    });
    document.addEventListener('input', (e) => {
      const el = e.target.closest('[data-input]');
      if (!el) return;
      const fn = registry.input[el.getAttribute('data-input')];
      if (fn) run(fn, el, e);
    });
    document.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target;
      const name = form.getAttribute('data-submit');
      if (name && registry.click[name]) run(registry.click[name], form, e);
    });
  }

  /* ---------- 提示条 ---------- */

  function toast(message, kind) {
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    const k = kind || 'info';
    el.className = 'toast toast-' + k;
    el.innerHTML = AIWB.icon(k === 'error' ? 'alert' : k === 'success' ? 'check' : 'info') + '<span></span>';
    el.querySelector('span').textContent = message;
    box.appendChild(el);
    while (box.children.length > 4) box.firstElementChild.remove();
    setTimeout(
      () => {
        el.classList.add('is-leaving');
        setTimeout(() => el.remove(), 260);
      },
      k === 'error' ? 6500 : 3200
    );
  }

  /* ---------- 对话框（原生 <dialog>，自带焦点限制和 Esc 关闭） ---------- */

  let dialogResolve = null;
  let dialogReturnFocus = null;

  function collectFields(scope) {
    const fields = {};
    $$('input[name], select[name], textarea[name]', scope).forEach((el) => {
      if (el.type === 'checkbox') fields[el.name] = el.checked;
      else if (el.type === 'radio') {
        if (el.checked) fields[el.name] = el.value;
      } else fields[el.name] = el.value;
    });
    return fields;
  }

  function settleDialog(value) {
    const dlg = $('#dialog');
    const fields = collectFields(dlg);
    const resolve = dialogResolve;
    dialogResolve = null;
    if (dlg.open) dlg.close();
    dlg.innerHTML = '';
    if (dialogReturnFocus && document.contains(dialogReturnFocus)) dialogReturnFocus.focus();
    dialogReturnFocus = null;
    if (resolve) resolve({ value, fields });
  }

  /**
   * 打开对话框。
   * @param {object} opts
   * @param {string} opts.title 标题（纯文本）
   * @param {string} opts.bodyHtml 内容（调用方负责转义）
   * @param {Array<{value: string, label: string, kind?: string}>} opts.buttons 按钮；第一个 kind=primary/danger 的按钮响应回车
   * @param {string} [opts.size] 'wide'
   * @param {(dlg: HTMLDialogElement) => void} [opts.onOpen]
   * @returns {Promise<{value: string|null, fields: object}>} 点了哪个按钮（关闭 / Esc 为 null）以及表单字段值
   */
  function openDialog(opts) {
    const dlg = $('#dialog');
    if (dialogResolve) settleDialog(null);
    dialogReturnFocus = document.activeElement;
    const primary = (opts.buttons || []).find((b) => b.kind === 'primary' || b.kind === 'danger');
    dlg.className = 'dialog' + (opts.size ? ' dialog-' + opts.size : '');
    dlg.innerHTML =
      '<form class="dialog-inner" data-submit="dialog-submit" data-primary="' +
      esc(primary ? primary.value : '') +
      '" novalidate>' +
      '<header class="dialog-head"><h2 id="dialog-title">' +
      esc(opts.title) +
      '</h2><button type="button" class="icon-btn" data-action="dialog-resolve" data-value="" aria-label="' +
      esc(AIWB.i18n.t('common.close')) +
      '">' +
      AIWB.icon('close') +
      '</button></header><div class="dialog-body">' +
      (opts.bodyHtml || '') +
      '</div><footer class="dialog-foot">' +
      (opts.buttons || [])
        .map(
          (b) =>
            '<button type="button" class="btn btn-' +
            esc(b.kind || 'ghost') +
            '" data-action="dialog-resolve" data-value="' +
            esc(b.value) +
            '">' +
            esc(b.label) +
            '</button>'
        )
        .join('') +
      '</footer></form>';
    dlg.setAttribute('aria-labelledby', 'dialog-title');
    const promise = new Promise((resolve) => {
      dialogResolve = resolve;
    });
    dlg.showModal();
    const focusTarget =
      $('[autofocus]', dlg) ||
      $('.dialog-body input, .dialog-body textarea, .dialog-body select', dlg) ||
      $('.dialog-foot .btn-primary, .dialog-foot .btn-danger', dlg);
    if (focusTarget) focusTarget.focus();
    if (opts.onOpen) opts.onOpen(dlg);
    return promise;
  }

  act('dialog-resolve', (el) => settleDialog(el.getAttribute('data-value') || null));
  act('dialog-submit', (form) => {
    const primary = form.getAttribute('data-primary');
    if (primary) settleDialog(primary);
  });

  function bindDialog() {
    const dlg = $('#dialog');
    // Esc 关闭（原生 cancel 事件）
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      settleDialog(null);
    });
    // 点击遮罩关闭
    dlg.addEventListener('mousedown', (e) => {
      if (e.target === dlg) settleDialog(null);
    });
  }

  /**
   * 确认框。
   * @returns {Promise<boolean>}
   */
  async function confirmDialog(opts) {
    const t = AIWB.i18n.t;
    const r = await openDialog({
      title: opts.title,
      bodyHtml: '<p class="dialog-text">' + esc(opts.message) + '</p>' + (opts.extraHtml || ''),
      buttons: [
        { value: 'cancel', label: opts.cancelText || t('common.cancel') },
        { value: 'ok', label: opts.okText || t('common.ok'), kind: opts.danger ? 'danger' : 'primary' }
      ]
    });
    return r.value === 'ok';
  }

  /**
   * 输入框。
   * @returns {Promise<string|null>} 用户输入（已去首尾空白）；取消返回 null
   */
  async function promptDialog(opts) {
    const t = AIWB.i18n.t;
    const r = await openDialog({
      title: opts.title,
      bodyHtml:
        '<label class="field"><span class="field-label">' +
        esc(opts.label) +
        '</span><input class="input" name="value" type="text" autocomplete="off" maxlength="' +
        (opts.maxLength || 120) +
        '" value="' +
        esc(opts.value || '') +
        '" autofocus></label>',
      buttons: [
        { value: 'cancel', label: t('common.cancel') },
        { value: 'ok', label: opts.okText || t('common.ok'), kind: 'primary' }
      ]
    });
    if (r.value !== 'ok') return null;
    return String(r.fields.value || '').trim();
  }

  /* ---------- 弹出菜单 ---------- */

  let menuEl = null;
  let menuAnchor = null;

  /**
   * 在 anchor 旁边打开菜单。
   * @param {HTMLElement} anchor
   * @param {Array<{action: string, label: string, icon?: string, danger?: boolean, data?: object}>} items
   */
  function openMenu(anchor, items) {
    closeMenu(false);
    menuEl = $('#menu');
    menuAnchor = anchor;
    menuEl.innerHTML = items
      .map((it) => {
        const data = Object.keys(it.data || {})
          .map((k) => ' data-' + k + '="' + esc(it.data[k]) + '"')
          .join('');
        return (
          '<button type="button" role="menuitem" class="menu-item' +
          (it.danger ? ' is-danger' : '') +
          '" data-action="' /* dynamic-action：取值来自调用方传入的 items[].action */ +
          esc(it.action) +
          '"' +
          data +
          '>' +
          (it.icon ? AIWB.icon(it.icon) : '') +
          '<span>' +
          esc(it.label) +
          '</span></button>'
        );
      })
      .join('');
    menuEl.hidden = false;
    anchor.setAttribute('aria-expanded', 'true');
    const r = anchor.getBoundingClientRect();
    const mw = menuEl.offsetWidth;
    const mh = menuEl.offsetHeight;
    let left = r.right - mw;
    if (left < 8) left = Math.min(r.left, window.innerWidth - mw - 8);
    let top = r.bottom + 6;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    menuEl.style.setProperty('--menu-x', Math.max(8, left) + 'px');
    menuEl.style.setProperty('--menu-y', top + 'px');
    const first = $('.menu-item', menuEl);
    if (first) first.focus();
  }

  function closeMenu(restoreFocus) {
    if (!menuEl || menuEl.hidden) return;
    menuEl.hidden = true;
    menuEl.innerHTML = '';
    if (menuAnchor) {
      menuAnchor.setAttribute('aria-expanded', 'false');
      if (restoreFocus && document.contains(menuAnchor)) menuAnchor.focus();
    }
    menuAnchor = null;
  }

  function isMenuOpen() {
    return !!menuEl && !menuEl.hidden;
  }

  function bindMenu() {
    document.addEventListener('mousedown', (e) => {
      if (isMenuOpen() && !menuEl.contains(e.target) && !(menuAnchor && menuAnchor.contains(e.target)))
        closeMenu(false);
    });
    window.addEventListener('resize', () => closeMenu(false));
    document.addEventListener(
      'scroll',
      (e) => {
        if (isMenuOpen() && !menuEl.contains(e.target)) closeMenu(false);
      },
      true
    );
    $('#menu').addEventListener('keydown', (e) => {
      const items = $$('.menu-item', menuEl);
      const idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(idx + 1) % items.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(idx - 1 + items.length) % items.length].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      } else if (e.key === 'Tab') closeMenu(false);
    });
  }

  /* ---------- 复制、下载、读文件 ---------- */

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      // 权限被拒绝时退回旧办法
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'offscreen';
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

  /** 生成文件并触发下载（Blob URL，不经过网络） */
  function download(filename, content, mime) {
    const blob = new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.className = 'offscreen';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /** 弹出文件选择框，返回选中的文件（取消返回 null） */
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept || '';
      input.className = 'offscreen';
      input.setAttribute('aria-hidden', 'true');
      input.addEventListener('change', () => {
        resolve(input.files && input.files[0] ? input.files[0] : null);
        input.remove();
      });
      input.addEventListener('cancel', () => {
        resolve(null);
        input.remove();
      });
      document.body.appendChild(input);
      input.click();
    });
  }

  /**
   * 读取文本文件。超过 maxBytes 时拒绝（error.code = 'tooLarge'）。
   * @returns {Promise<string>}
   */
  function readFileText(file, maxBytes) {
    return new Promise((resolve, reject) => {
      if (maxBytes && file.size > maxBytes) {
        const e = new Error('tooLarge');
        e.code = 'tooLarge';
        return reject(e);
      }
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => {
        const e = new Error('read');
        e.code = 'read';
        reject(e);
      };
      reader.readAsText(file, 'utf-8');
    });
  }

  /**
   * 防重复点击：执行期间禁用按钮并显示忙碌状态。
   * @param {HTMLElement} el
   * @param {() => Promise<*>} fn
   */
  async function busy(el, fn) {
    if (el && el.getAttribute('aria-busy') === 'true') return undefined;
    if (el) {
      el.setAttribute('aria-busy', 'true');
      el.disabled = true;
    }
    try {
      return await fn();
    } finally {
      if (el && document.contains(el)) {
        el.removeAttribute('aria-busy');
        el.disabled = false;
      }
    }
  }

  AIWB.dom = {
    $,
    $$,
    esc,
    toast,
    openDialog,
    confirmDialog,
    promptDialog,
    openMenu,
    closeMenu,
    isMenuOpen,
    isDialogOpen: () => !!dialogResolve,
    copyText,
    download,
    pickFile,
    readFileText,
    busy,
    init() {
      bindDelegation();
      bindDialog();
      bindMenu();
    }
  };
  AIWB.act = act;
  AIWB.onChange = onChange;
  AIWB.onInput = onInput;
  AIWB.hasAction = (name) => !!registry.click[name];
  AIWB.hasChange = (name) => !!registry.change[name];
  AIWB.hasInput = (name) => !!registry.input[name];
})(typeof self !== 'undefined' ? self : this);
