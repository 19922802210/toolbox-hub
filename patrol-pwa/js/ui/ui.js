/**
 * 界面公共部分：模板转义、图标、弹窗、提示、防重复点击、下载、按需加载脚本，
 * 以及视图与事件处理函数的注册表 PatrolApp（各 view-*.js 往里注册，app.js 负责启动）。
 *
 * 事件统一用委托：
 *   data-action="视图:动作"  点击
 *   data-change="视图:动作"  change 事件（下拉框、复选框、文件选择）
 *   data-input="视图:动作"   input 事件（输入框，自动防抖）
 *   data-submit="视图:动作"  表单提交
 * 弹窗里的「取消」按钮用 data-dialog="close"。静态检查测试会核对每个按钮都绑定了处理函数。
 */
(function (root) {
  'use strict';

  const U = root.PatrolUtil;

  // ---------- 注册表 ----------

  const App = {
    views: {},
    handlers: {},
    t: (k) => k,
    i18nHas: () => false,
    /** 注册视图：{ title(), render(params) → Promise<string>, mount?(rootEl, params), unmount?() } */
    view(name, def) {
      App.views[name] = def;
    },
    /** 注册事件处理函数，键为 '视图:动作' */
    on(map) {
      for (const k of Object.keys(map)) {
        if (App.handlers[k]) throw new Error('重复注册的处理函数：' + k);
        App.handlers[k] = map[k];
      }
    }
  };

  // ---------- 模板 ----------

  /** 标记为可信 HTML（不再转义） */
  function raw(s) {
    return { __html: String(s == null ? '' : s) };
  }

  function toHtml(v) {
    if (v == null || v === false) return '';
    if (Array.isArray(v)) return v.map(toHtml).join('');
    if (typeof v === 'object' && '__html' in v) return v.__html;
    return U.escapeHtml(v);
  }

  /**
   * 带自动转义的模板标签：html`<b>${name}</b>`。插值默认转义；raw() 和嵌套的 html`` 结果原样插入。
   * @returns {{__html:string}}
   */
  function html(strings, ...values) {
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += toHtml(values[i]) + strings[i + 1];
    return raw(out);
  }

  /** 内联 SVG 图标（引用 index.html 里的 symbol） */
  function icon(name, cls) {
    return raw(
      '<svg class="icon' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>'
    );
  }

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));

  // ---------- 错误文案 ----------

  /** 把业务错误 / 存储错误变成给人看的话 */
  function errorText(err) {
    const t = App.t;
    if (!err) return t('error.unknown');
    if (err.code === 'validation') {
      const first = (err.params.errors || [])[0];
      return first ? t('error.' + first.code, first.params) : t('error.unknown');
    }
    if (err.code === 'backup_invalid') {
      const first = (err.params.errors || [])[0];
      return t('error.backup_invalid') + (first ? ' ' + t('error.' + first.code, first.params) : '');
    }
    if (err.code && App.i18nHas('error.' + err.code)) return t('error.' + err.code, err.params);
    if (err.name === 'QuotaExceededError') return t('error.quota');
    if (err.name === 'ConstraintError') return t('error.constraint');
    if (err.name === 'InvalidStateError') return t('error.db_closed');
    return t('error.unknown') + (err.message ? '（' + err.message + '）' : '');
  }

  // ---------- 提示 ----------

  /**
   * 轻提示。
   * @param {string} msg
   * @param {{type?:'ok'|'warn'|'error'|'info', action?:{label:string, href:string}, timeout?:number}} [opts]
   */
  function toast(msg, opts) {
    const o = opts || {};
    const box = $('#toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast toast-' + (o.type || 'info');
    el.setAttribute('role', o.type === 'error' ? 'alert' : 'status');
    el.innerHTML = toHtml(
      html`${icon(o.type === 'error' ? 'alert' : o.type === 'warn' ? 'alert' : 'check')}<span class="toast-msg"
          >${msg}</span
        >${o.action ? html`<a class="toast-link" href="${o.action.href}">${o.action.label}</a>` : ''}`
    );
    box.appendChild(el);
    const ttl = o.timeout || (o.type === 'error' ? 6000 : 3200);
    setTimeout(() => {
      el.classList.add('toast-out');
      setTimeout(() => el.remove(), 250);
    }, ttl);
  }

  function showError(err) {
    if (root.console && err && !err.code) console.warn(err);
    toast(errorText(err), { type: 'error' });
  }

  // ---------- 弹窗 ----------

  let dialogSeq = 0;

  /**
   * 打开弹窗。
   * @param {{title:string, body:object|string, actions?:object|string, size?:'sm'|'md'|'lg', onSubmit?:function(HTMLFormElement, FormData):Promise<*>,
   *   onOpen?:function(HTMLDialogElement), dismissable?:boolean}} o
   *   body 里如果有 <form class="dialog-form">，提交时调用 onSubmit；onSubmit 返回 false 或抛错时弹窗保持打开。
   * @returns {{el:HTMLDialogElement, result:Promise<*>, close:function(*)}}
   */
  function openDialog(o) {
    const id = 'dlg-' + ++dialogSeq;
    const dlg = document.createElement('dialog');
    dlg.className = 'dialog dialog-' + (o.size || 'md');
    dlg.setAttribute('aria-labelledby', id + '-title');
    const formStart = o.onSubmit ? '<form class="dialog-form" novalidate>' : '<div class="dialog-form">';
    const formEnd = o.onSubmit ? '</form>' : '</div>';
    dlg.innerHTML =
      formStart +
      toHtml(
        html`<header class="dialog-head">
            <h2 id="${id}-title">${o.title}</h2>
            <button type="button" class="icon-btn" data-dialog="close" aria-label="${App.t('common.close')}">
              ${icon('x')}
            </button>
          </header>
          <div class="dialog-body">${raw(toHtml(o.body))}</div>
          ${o.actions ? html`<footer class="dialog-actions">${raw(toHtml(o.actions))}</footer>` : ''}`
      ) +
      formEnd;
    document.body.appendChild(dlg);
    let settle;
    const result = new Promise((res) => (settle = res));
    let closed = false;
    const close = (value) => {
      if (closed) return;
      closed = true;
      settle(value);
      if (dlg.open) dlg.close();
      dlg.remove();
    };
    dlg.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-dialog="close"]');
      if (btn && dlg.contains(btn)) {
        // 链接照常跳转，只是顺便关掉弹窗
        if (btn.tagName !== 'A') ev.preventDefault();
        close(undefined);
      } else if (ev.target === dlg && o.dismissable !== false) {
        // 点遮罩关闭
        close(undefined);
      }
    });
    dlg.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      close(undefined);
    });
    if (o.onSubmit) {
      const form = $('form', dlg);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const submitter = ev.submitter || $('[type="submit"]', form);
        if (form.dataset.busy) return;
        clearFieldErrors(form);
        form.dataset.busy = '1';
        if (submitter) submitter.disabled = true;
        try {
          const r = await o.onSubmit(form, new FormData(form), submitter);
          if (r !== false) close(r === undefined ? true : r);
        } catch (err) {
          showFormError(form, err);
        } finally {
          delete form.dataset.busy;
          if (submitter) submitter.disabled = false;
        }
      });
    }
    dlg.showModal();
    if (o.onOpen) o.onOpen(dlg, close);
    const first = $('[autofocus]', dlg) || $('input:not([type=hidden]):not([disabled]), select, textarea', dlg);
    if (first) first.focus();
    return { el: dlg, result, close };
  }

  function clearFieldErrors(form) {
    $$('.field-error', form).forEach((e) => e.remove());
    $$('[aria-invalid="true"]', form).forEach((e) => e.removeAttribute('aria-invalid'));
    const general = $('.form-error', form);
    if (general) general.remove();
  }

  /** 把校验错误显示在对应字段下面；找不到字段时显示在表单顶部 */
  function showFormError(form, err) {
    const errors = err && err.code === 'validation' ? err.params.errors || [] : [];
    let placed = false;
    for (const e of errors) {
      const field = e.field && $('[data-field="' + e.field + '"]', form);
      if (!field) continue;
      const msg = document.createElement('p');
      msg.className = 'field-error';
      msg.textContent = App.t('error.' + e.code, e.params);
      field.appendChild(msg);
      const input = $('input, select, textarea', field);
      if (input) {
        input.setAttribute('aria-invalid', 'true');
        if (!placed) input.focus();
      }
      placed = true;
    }
    if (!placed) {
      const box = document.createElement('p');
      box.className = 'form-error';
      box.setAttribute('role', 'alert');
      box.textContent = errorText(err);
      const body = $('.dialog-body', form) || form;
      body.insertBefore(box, body.firstChild);
    }
  }

  /**
   * 确认框。danger 时确认按钮为红色；typeToConfirm 要求输入指定文字才能确认（用于清空数据这类操作）。
   * @returns {Promise<boolean>}
   */
  function confirmDialog(o) {
    const t = App.t;
    const typed = o.typeToConfirm;
    const d = openDialog({
      title: o.title,
      size: 'sm',
      body: html`<p class="confirm-msg">${o.message}</p>
        ${o.detail ? html`<p class="muted small">${o.detail}</p>` : ''}${
          typed
            ? html`<div class="field" data-field="confirmText">
                <label for="confirm-text">${t('common.typeToConfirm', { word: typed })}</label
                ><input id="confirm-text" name="confirmText" autocomplete="off" required />
              </div>`
            : ''
        }`,
      actions: html`<button type="button" class="btn btn-ghost" data-dialog="close">
          ${o.cancelText || t('common.cancel')}</button
        ><button type="submit" class="btn ${o.danger ? 'btn-danger' : 'btn-primary'}">
          ${o.confirmText || t('common.confirm')}
        </button>`,
      onSubmit: async (form, data) => {
        if (typed && String(data.get('confirmText') || '').trim() !== typed) {
          throw U.makeError('validation', {
            errors: [{ field: 'confirmText', code: 'confirm_mismatch', params: { word: typed } }]
          });
        }
        return true;
      }
    });
    return d.result.then((v) => v === true);
  }

  // ---------- 防重复点击 ----------

  /**
   * 处理期间禁用按钮并显示忙碌状态；同一按钮重复点击会被忽略。
   * @param {HTMLElement|null} el
   * @param {function():Promise<*>} fn
   */
  async function busy(el, fn) {
    if (el && el.dataset.busy) return undefined;
    if (el) {
      el.dataset.busy = '1';
      el.setAttribute('aria-busy', 'true');
      if ('disabled' in el) el.disabled = true;
    }
    try {
      return await fn();
    } finally {
      if (el) {
        delete el.dataset.busy;
        el.removeAttribute('aria-busy');
        if ('disabled' in el && el.isConnected) el.disabled = false;
      }
    }
  }

  // ---------- 下载与脚本 ----------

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

  const scriptCache = new Map();

  /** 按需加载同源脚本（SheetJS 体积较大，只在导出 Excel 时加载） */
  function loadScript(src, globalName) {
    if (globalName && root[globalName]) return Promise.resolve(root[globalName]);
    if (scriptCache.has(src)) return scriptCache.get(src);
    const p = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve(globalName ? root[globalName] : true);
      s.onerror = () => {
        scriptCache.delete(src);
        reject(U.makeError('script_load', { src }));
      };
      document.head.appendChild(s);
    });
    scriptCache.set(src, p);
    return p;
  }

  function debounce(fn, ms) {
    let timer = null;
    // 记住最后一次调用的参数：flush() 不带参数时用它（之前 flush 丢了参数，离开页面时没保存的文字会丢）
    let lastArgs = [];
    const d = (...args) => {
      lastArgs = args;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn(...lastArgs);
      }, ms);
    };
    d.flush = (...args) => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        fn(...(args.length ? args : lastArgs));
      }
    };
    return d;
  }

  /** 文件名里用的时间戳：20261230-0915 */
  function stamp(ts) {
    const d = new Date(ts == null ? Date.now() : ts);
    return U.dateKey(d).replace(/-/g, '') + '-' + U.pad2(d.getHours()) + U.pad2(d.getMinutes());
  }

  /** 状态徽标 */
  function badge(kind, label) {
    return html`<span class="badge badge-${kind}">${label}</span>`;
  }

  /** 空状态 */
  function empty(iconName, title, desc, actions) {
    return html`<div class="empty">
      ${icon(iconName, 'empty-icon')}
      <h3>${title}</h3>
      ${desc ? html`<p>${desc}</p>` : ''}${actions ? html`<div class="empty-actions">${actions}</div>` : ''}
    </div>`;
  }

  /** 加载中骨架 */
  function skeleton(rows) {
    let s = '';
    for (let i = 0; i < (rows || 3); i++) s += '<div class="skeleton-row"></div>';
    return raw(
      '<div class="skeleton" aria-busy="true" aria-label="' +
        U.escapeHtml(App.t('common.loading')) +
        '">' +
        s +
        '</div>'
    );
  }

  /** 错误状态（含重试） */
  function errorState(err) {
    return html`<div class="empty empty-error" role="alert">
      ${icon('alert', 'empty-icon')}
      <h3>${App.t('common.loadFailed')}</h3>
      <p>${errorText(err)}</p>
      <div class="empty-actions">
        <button type="button" class="btn btn-primary" data-action="app:retry">${App.t('common.retry')}</button>
      </div>
    </div>`;
  }

  root.PatrolApp = App;
  root.PatrolUI = {
    html,
    raw,
    toHtml,
    icon,
    $,
    $$,
    errorText,
    toast,
    showError,
    openDialog,
    confirmDialog,
    showFormError,
    busy,
    download,
    loadScript,
    debounce,
    stamp,
    badge,
    empty,
    skeleton,
    errorState
  };
})(typeof self !== 'undefined' ? self : this);
