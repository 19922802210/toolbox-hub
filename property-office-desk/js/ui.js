/**
 * 通用界面工具：元素构建、按钮（防重复点击）、弹窗（焦点管理）、确认框、提示、弹出菜单、
 * 状态块（加载 / 空 / 错误）、表单字段、月份切换、下载与读文件。
 * 文本一律用 textContent 写入，不拼 HTML；样式只用 CSSOM（el.style.x），不写 style 属性，符合 CSP。
 */
(function (root) {
  'use strict';

  const doc = root.document;
  let i18n = null;
  let seq = 0;

  function t(key, params) {
    return i18n ? i18n.t(key, params) : key;
  }

  function uid(prefix) {
    seq += 1;
    return (prefix || 'u') + '-' + seq;
  }

  function append(el, c) {
    if (c === undefined || c === null || c === false) return;
    if (Array.isArray(c)) c.forEach((x) => append(el, x));
    else if (c.nodeType) el.appendChild(c);
    else el.appendChild(doc.createTextNode(String(c)));
  }

  /**
   * 创建元素。attrs 支持 class、style（对象）、dataset、on* 事件、布尔属性、aria-* 等。
   * @returns {HTMLElement}
   */
  function h(tag, attrs) {
    const el = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'style') {
          Object.keys(v).forEach(function (p) {
            if (p.slice(0, 2) === '--') el.style.setProperty(p, v[p]);
            else el.style[p] = v[p];
          });
        } else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (['value', 'checked', 'disabled', 'selected', 'indeterminate', 'multiple'].indexOf(k) >= 0) el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  }

  function icon(name, opt) {
    return root.PMIcons.icon(name, opt);
  }

  /* ---------- 提示 ---------- */

  function toast(msg, type) {
    const box = doc.getElementById('toast-root');
    if (!box) return;
    const kind = type || 'info';
    const el = h(
      'div',
      { class: 'toast toast-' + kind, role: kind === 'error' ? 'alert' : 'status' },
      icon(kind === 'error' ? 'alert' : kind === 'success' ? 'check' : 'info'),
      h('span', null, msg)
    );
    box.appendChild(el);
    setTimeout(
      function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      },
      kind === 'error' ? 7000 : 3200
    );
  }

  /* ---------- 按钮 ---------- */

  /**
   * 防重复点击：执行期间按钮禁用并标记 aria-busy；handler 可返回 Promise；出错时给出错误提示。
   */
  function guard(b, handler) {
    b.addEventListener('click', function (e) {
      if (b.disabled || b.dataset.busy) return;
      b.dataset.busy = '1';
      b.setAttribute('aria-busy', 'true');
      b.disabled = true;
      const done = function () {
        delete b.dataset.busy;
        b.removeAttribute('aria-busy');
        b.disabled = false;
      };
      const fail = function (err) {
        if (root.console) root.console.error(err);
        toast(t('common.failed', { msg: (err && err.message) || String(err) }), 'error');
        done();
      };
      try {
        const r = handler(e);
        if (r && typeof r.then === 'function') r.then(done, fail);
        else done();
      } catch (err) {
        fail(err);
      }
    });
    return b;
  }

  /**
   * 按钮工厂：每个按钮都必须有处理函数（不留假按钮）。
   * @param {string} label 文字（iconOnly 时作为读屏文字）
   * @param {object} opts { kind: primary|danger|ghost|subtle, size: sm, icon, iconOnly, title, cls, data, pressed }
   * @param {function} handler
   */
  function button(label, opts, handler) {
    if (typeof handler !== 'function') throw new Error('button without handler: ' + label);
    const o = opts || {};
    const cls = ['btn'];
    if (o.kind) cls.push('btn-' + o.kind);
    if (o.size) cls.push('btn-' + o.size);
    if (o.iconOnly) cls.push('btn-icon');
    if (o.cls) cls.push(o.cls);
    const b = h('button', {
      type: 'button',
      class: cls.join(' '),
      title: o.title || (o.iconOnly ? label : null),
      'aria-label': o.iconOnly ? label : o.aria,
      'aria-pressed': o.pressed === undefined ? null : String(!!o.pressed),
      dataset: o.data
    });
    if (o.icon) b.appendChild(icon(o.icon));
    if (label) b.appendChild(h('span', { class: o.iconOnly ? 'sr-only' : 'btn-label' }, label));
    guard(b, handler);
    if (o.disabled) b.disabled = true;
    return b;
  }

  /** 链接样式的按钮（跳转到页面内路由） */
  function linkButton(label, href, opts) {
    const o = opts || {};
    const a = h('a', {
      href: href,
      class: 'btn' + (o.kind ? ' btn-' + o.kind : '') + (o.size ? ' btn-' + o.size : '')
    });
    if (o.icon) a.appendChild(icon(o.icon));
    a.appendChild(h('span', { class: 'btn-label' }, label));
    return a;
  }

  /* ---------- 状态块 ---------- */

  function loadingBlock(text) {
    return h(
      'div',
      { class: 'state state-loading', role: 'status' },
      h('span', { class: 'spinner', 'aria-hidden': 'true' }),
      h('span', null, text || t('common.loading'))
    );
  }

  function emptyBlock(text, actions, iconName) {
    return h(
      'div',
      { class: 'state state-empty' },
      h('div', { class: 'state-icon' }, icon(iconName || 'info', { size: 28 })),
      h('p', null, text),
      actions ? h('div', { class: 'state-actions' }, actions) : null
    );
  }

  function errorBlock(text, retry) {
    return h(
      'div',
      { class: 'state state-error', role: 'alert' },
      h('div', { class: 'state-icon' }, icon('alert', { size: 28 })),
      h('p', null, t('common.errorPrefix', { msg: text })),
      retry ? button(t('common.retry'), { kind: 'primary', icon: 'refresh' }, retry) : null
    );
  }

  /* ---------- 弹窗 ---------- */

  function focusables(el) {
    return Array.prototype.filter.call(
      el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
      function (x) {
        return !x.disabled && x.offsetParent !== null;
      }
    );
  }

  /**
   * 弹窗：焦点限制在弹窗内，Esc 关闭，关闭后焦点回到打开前的位置。
   * @param {object} opts { title, body, actions: [{text, kind, icon, onClick}], wide, onClose, persistent }
   *   onClick 返回 false（或 Promise 解析为 false）时不关闭
   * @returns {{close: function, body: HTMLElement, el: HTMLElement, foot: HTMLElement}}
   */
  function modal(opts) {
    const rootEl = doc.getElementById('modal-root');
    const prevFocus = doc.activeElement;
    const titleId = uid('mt');
    const mask = h('div', { class: 'modal-mask' });
    let closed = false;
    const close = function () {
      if (closed) return;
      closed = true;
      doc.removeEventListener('keydown', onKey, true);
      if (mask.parentNode) mask.parentNode.removeChild(mask);
      if (!rootEl.children.length) doc.documentElement.classList.remove('modal-open');
      if (opts.onClose) opts.onClose();
      if (prevFocus && prevFocus.focus && doc.contains(prevFocus)) prevFocus.focus();
    };
    const onKey = function (e) {
      if (rootEl.lastChild !== mask) return;
      if (e.key === 'Escape' && !opts.persistent) {
        e.stopPropagation();
        e.preventDefault();
        close();
      } else if (e.key === 'Tab') {
        const list = focusables(box);
        if (!list.length) return;
        const first = list[0];
        const last = list[list.length - 1];
        if (e.shiftKey && doc.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && doc.activeElement === last) {
          e.preventDefault();
          first.focus();
        } else if (!box.contains(doc.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const body = h('div', { class: 'modal-body' }, opts.body);
    const foot = h('div', { class: 'modal-foot' });
    (opts.actions || []).forEach(function (a) {
      foot.appendChild(
        button(a.text, { kind: a.kind, icon: a.icon, data: a.data }, function () {
          const r = a.onClick ? a.onClick() : undefined;
          if (r && typeof r.then === 'function')
            return r.then(function (x) {
              if (x !== false) close();
            });
          if (r !== false) close();
        })
      );
    });
    if (!(opts.actions || []).length) foot.appendChild(button(t('common.close'), {}, close));
    const box = h(
      'div',
      {
        class: 'modal' + (opts.wide ? ' modal-wide' : '') + (opts.cls ? ' ' + opts.cls : ''),
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': titleId
      },
      h(
        'div',
        { class: 'modal-head' },
        h('h2', { class: 'modal-title', id: titleId }, opts.title),
        opts.persistent ? null : button(t('common.close'), { kind: 'ghost', icon: 'x', iconOnly: true }, close)
      ),
      body,
      foot
    );
    mask.appendChild(box);
    rootEl.appendChild(mask);
    doc.documentElement.classList.add('modal-open');
    doc.addEventListener('keydown', onKey, true);
    const first = opts.initialFocus || box.querySelector('.modal-body input, .modal-body select, .modal-body textarea');
    (first || foot.querySelector('.btn-primary') || foot.querySelector('button') || box).focus();
    return { close: close, body: body, el: box, foot: foot };
  }

  /**
   * 确认框。requireText：必须输入这段文字才能确认（用于清空等危险操作）。
   * @returns {Promise<boolean>}
   */
  function confirmBox(opts) {
    return new Promise(function (resolve) {
      let settled = false;
      let inp = null;
      const done = function (v) {
        if (!settled) {
          settled = true;
          resolve(v);
        }
      };
      const body = h('div', null, h('p', { class: 'confirm-msg' }, opts.message));
      if (opts.detail) body.appendChild(opts.detail);
      const errBox = h('p', { class: 'field-error', role: 'alert' });
      if (opts.requireText) {
        const id = uid('cf');
        inp = h('input', { type: 'text', class: 'input', id: id, autocomplete: 'off' });
        body.appendChild(
          h(
            'div',
            { class: 'field' },
            h('label', { class: 'field-label', for: id }, t('common.typeToConfirm', { text: opts.requireText })),
            inp,
            errBox
          )
        );
      }
      modal({
        title: opts.title || t('common.confirmTitle'),
        body: body,
        cls: 'modal-confirm',
        onClose: function () {
          done(false);
        },
        actions: [
          {
            text: t('common.cancel'),
            onClick: function () {
              done(false);
            }
          },
          {
            text: opts.okText || t('common.ok'),
            kind: opts.danger ? 'danger' : 'primary',
            data: { role: 'confirm-ok' },
            onClick: function () {
              if (inp && inp.value.trim() !== opts.requireText) {
                errBox.textContent = t('common.typeMismatch', { text: opts.requireText });
                inp.focus();
                return false;
              }
              done(true);
            }
          }
        ]
      });
    });
  }

  /* ---------- 弹出菜单（右键 / 长按 / 键盘） ---------- */

  let openMenuState = null;

  function closeMenu(restoreFocus) {
    if (!openMenuState) return;
    const s = openMenuState;
    openMenuState = null;
    if (s.el.parentNode) s.el.parentNode.removeChild(s.el);
    doc.removeEventListener('keydown', s.onKey, true);
    if (restoreFocus && s.returnFocus && doc.contains(s.returnFocus)) s.returnFocus.focus();
  }

  /**
   * @param {number} x
   * @param {number} y
   * @param {{label: string, swatch?: string, icon?: string, onSelect: function}[]} items
   * @param {object} [opt] { label, returnFocus }
   */
  function popMenu(x, y, items, opt) {
    closeMenu(false);
    const o = opt || {};
    const menu = h('div', { class: 'popmenu', role: 'menu', 'aria-label': o.label || '' });
    const buttons = items.map(function (it) {
      const b = h(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          tabindex: '-1',
          onclick: function () {
            closeMenu(true);
            it.onSelect();
          }
        },
        it.swatch !== undefined
          ? h('span', { class: 'swatch', style: it.swatch ? { background: it.swatch } : null, 'aria-hidden': 'true' })
          : it.icon
            ? icon(it.icon)
            : null,
        h('span', null, it.label),
        it.hint ? h('kbd', null, it.hint) : null
      );
      menu.appendChild(b);
      return b;
    });
    const onKey = function (e) {
      const i = buttons.indexOf(doc.activeElement);
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = buttons.length;
        buttons[(i + (e.key === 'ArrowDown' ? 1 : n - 1) + n) % n].focus();
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        buttons[e.key === 'Home' ? 0 : buttons.length - 1].focus();
      } else if (e.key === 'Tab') closeMenu(false);
    };
    doc.body.appendChild(menu);
    const w = menu.offsetWidth;
    const hh = menu.offsetHeight;
    menu.style.left = Math.max(4, Math.min(x, root.innerWidth - w - 4)) + 'px';
    menu.style.top = Math.max(4, Math.min(y, root.innerHeight - hh - 4)) + 'px';
    doc.addEventListener('keydown', onKey, true);
    openMenuState = { el: menu, onKey: onKey, returnFocus: o.returnFocus || null };
    if (buttons[0]) buttons[0].focus();
    return { close: closeMenu, el: menu };
  }

  doc.addEventListener(
    'pointerdown',
    function (e) {
      if (openMenuState && !openMenuState.el.contains(e.target)) closeMenu(false);
    },
    true
  );
  root.addEventListener('hashchange', function () {
    closeMenu(false);
  });
  root.addEventListener('resize', function () {
    closeMenu(false);
  });

  /* ---------- 下载与文件 ---------- */

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: name, class: 'sr-only', tabindex: '-1' });
    doc.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) a.parentNode.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function downloadXlsx(sheets, name) {
    if (typeof root.XLSX === 'undefined') throw new Error(t('err.xlsxMissing'));
    const bytes = root.PMXlsx.writeXlsx(root.XLSX, sheets);
    download(new Blob([bytes], { type: root.PMXlsx.MIME }), name);
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      const r = new FileReader();
      r.onload = function () {
        resolve(r.result);
      };
      r.onerror = function () {
        reject(new Error(t('err.fileRead')));
      };
      r.readAsArrayBuffer(file);
    });
  }

  /* ---------- 表单与小部件 ---------- */

  /**
   * 表单字段：label 与控件通过 id 关联。
   * @param {string} label
   * @param {HTMLElement} control
   * @param {object} [opt] { hint, required, cls }
   */
  function field(label, control, opt) {
    const o = opt || {};
    if (!control.id) control.id = uid('f');
    const hintId = o.hint ? uid('h') : null;
    if (hintId) control.setAttribute('aria-describedby', hintId);
    return h(
      'div',
      { class: 'field' + (o.cls ? ' ' + o.cls : '') },
      h(
        'label',
        { class: 'field-label', for: control.id },
        label,
        o.required ? h('span', { class: 'req' }, ' *') : null
      ),
      control,
      o.hint ? h('small', { class: 'field-hint', id: hintId }, o.hint) : null
    );
  }

  function input(attrs) {
    return h('input', Object.assign({ class: 'input', type: 'text', autocomplete: 'off' }, attrs || {}));
  }

  function select(options, value, attrs) {
    const el = h('select', Object.assign({ class: 'input' }, attrs || {}));
    options.forEach(function (o) {
      el.appendChild(h('option', { value: o.value, selected: o.value === value }, o.label));
    });
    return el;
  }

  function checkbox(label, checked, attrs) {
    const id = uid('cb');
    const cb = h('input', Object.assign({ type: 'checkbox', id: id, checked: !!checked }, attrs || {}));
    return { el: h('label', { class: 'check', for: id }, cb, h('span', null, label)), input: cb };
  }

  /** 班次色块（文字颜色按底色自动选深 / 浅） */
  function chip(text, color, extraCls) {
    return h(
      'span',
      {
        class: 'chip' + (extraCls ? ' ' + extraCls : ''),
        style: { background: color, color: root.PMCore.readableTextColor(color) }
      },
      text
    );
  }

  function statusTag(status) {
    return h('span', { class: 'tag tag-' + status }, t('box.status.' + status));
  }

  /** 月份切换条 */
  function monthBar(ym, onChange) {
    const Core = root.PMCore;
    const inp = h('input', {
      type: 'month',
      class: 'input input-month',
      value: ym,
      'aria-label': t('common.pickMonth')
    });
    inp.addEventListener('change', function () {
      if (Core.isYm(inp.value)) onChange(inp.value);
    });
    return h(
      'div',
      { class: 'monthbar', role: 'group', 'aria-label': t('common.pickMonth') },
      button(t('common.prevMonth'), { icon: 'left', iconOnly: true, size: 'sm' }, function () {
        onChange(Core.shiftMonth(ym, -1));
      }),
      inp,
      button(t('common.nextMonth'), { icon: 'right', iconOnly: true, size: 'sm' }, function () {
        onChange(Core.shiftMonth(ym, 1));
      }),
      button(t('common.thisMonth'), { size: 'sm' }, function () {
        onChange(Core.fmtDate(new Date()).slice(0, 7));
      })
    );
  }

  /** 页内标签导航（链接到子路由） */
  function tabs(items, active, label) {
    return h(
      'nav',
      { class: 'tabs', 'aria-label': label || '' },
      items.map(function (it) {
        return h(
          'a',
          {
            href: it.href,
            class: 'tab' + (it.id === active ? ' active' : ''),
            'aria-current': it.id === active ? 'page' : null
          },
          it.icon ? icon(it.icon) : null,
          h('span', null, it.label),
          it.badge ? h('span', { class: 'badge' }, String(it.badge)) : null
        );
      })
    );
  }

  /**
   * 单选按钮组（role=radiogroup，方向键切换）。
   * @param {{value: string, label: string, cls?: string}[]} options
   */
  function segmented(options, value, onChange, label) {
    const group = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
    let cur = value;
    const btns = options.map(function (o) {
      const b = h(
        'button',
        {
          type: 'button',
          role: 'radio',
          class: 'seg-btn' + (o.cls ? ' ' + o.cls : ''),
          'aria-checked': String(o.value === cur),
          tabindex: o.value === cur || (!cur && o === options[0]) ? '0' : '-1',
          onclick: function () {
            pick(o.value, true);
          }
        },
        o.label
      );
      return b;
    });
    function pick(v, fire) {
      cur = v;
      btns.forEach(function (b, i) {
        const on = options[i].value === v;
        b.setAttribute('aria-checked', String(on));
        b.tabIndex = on ? 0 : -1;
      });
      if (fire) onChange(v);
    }
    group.addEventListener('keydown', function (e) {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(e.key) < 0) return;
      e.preventDefault();
      const i = btns.indexOf(doc.activeElement);
      const n = btns.length;
      const j = (i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? n - 1 : 1) + n) % n;
      btns[j].focus();
      pick(options[j].value, true);
    });
    btns.forEach(function (b) {
      group.appendChild(b);
    });
    return group;
  }

  function debounce(fn, ms) {
    let timer = null;
    const wrapped = function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        fn.apply(null, args);
      }, ms);
    };
    wrapped.flush = function () {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        fn();
      }
    };
    wrapped.pending = function () {
      return !!timer;
    };
    return wrapped;
  }

  function fmtDateTime(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const Core = root.PMCore;
    return Core.fmtDate(d) + ' ' + Core.pad(d.getHours()) + ':' + Core.pad(d.getMinutes());
  }

  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  /** 是否正在输入（用于决定外部同步时要不要立即重绘） */
  function isEditing() {
    const a = doc.activeElement;
    return !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && a.type !== 'checkbox' && a.type !== 'file'));
  }

  root.PMUI = {
    setI18n: function (x) {
      i18n = x;
    },
    t: t,
    uid: uid,
    h: h,
    clear: clear,
    icon: icon,
    toast: toast,
    guard: guard,
    button: button,
    linkButton: linkButton,
    loadingBlock: loadingBlock,
    emptyBlock: emptyBlock,
    errorBlock: errorBlock,
    modal: modal,
    confirm: confirmBox,
    popMenu: popMenu,
    closeMenu: closeMenu,
    download: download,
    downloadXlsx: downloadXlsx,
    readFile: readFile,
    field: field,
    input: input,
    select: select,
    checkbox: checkbox,
    chip: chip,
    statusTag: statusTag,
    monthBar: monthBar,
    tabs: tabs,
    segmented: segmented,
    debounce: debounce,
    fmtDateTime: fmtDateTime,
    fmtBytes: fmtBytes,
    isEditing: isEditing
  };
})(window);
