/* 界面工具：创建元素、图标、按钮、下载、选文件（只在浏览器里用）
 * 所有文字都通过 textContent 写入，不拼接 HTML，用户输入天然被转义。
 */
(function (root) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // 自绘的线性图标（24×24，描边 2px）。每个图标是若干元素：[标签, 属性]
  const ICONS = {
    logo: [
      ['rect', { x: 3, y: 4, width: 18, height: 17, rx: 3 }],
      ['path', { d: 'M3 9h18M8 2.5v3M16 2.5v3' }],
      ['path', { d: 'M8 14.5l2.5 2.5L16 12' }]
    ],
    calendar: [
      ['rect', { x: 3, y: 4.5, width: 18, height: 16.5, rx: 2 }],
      ['path', { d: 'M3 9.5h18M8 2.5v4M16 2.5v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2' }]
    ],
    users: [
      ['circle', { cx: 9, cy: 8, r: 3.2 }],
      ['path', { d: 'M3 20c0-3.4 2.7-6 6-6s6 2.6 6 6' }],
      ['circle', { cx: 17, cy: 9, r: 2.4 }],
      ['path', { d: 'M15.8 14.2c2.9.3 5.2 2.6 5.2 5.8' }]
    ],
    clock: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 7v5l3.2 2.2' }]
    ],
    grid: [
      ['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }],
      ['path', { d: 'M3 9h18M3 15h18M9 3v18M15 3v18' }]
    ],
    shield: [
      ['path', { d: 'M12 3l8 3v6c0 4.6-3.4 8.3-8 9-4.6-.7-8-4.4-8-9V6z' }],
      ['path', { d: 'M8.5 12l2.5 2.5 4.5-4.5' }]
    ],
    sliders: [
      ['path', { d: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1' }],
      ['circle', { cx: 15, cy: 6, r: 2 }],
      ['circle', { cx: 9, cy: 12, r: 2 }],
      ['circle', { cx: 17, cy: 18, r: 2 }]
    ],
    table: [
      ['rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }],
      ['path', { d: 'M3 9h18M8 4v16M3 14.5h18' }]
    ],
    database: [
      ['ellipse', { cx: 12, cy: 6, rx: 8, ry: 3 }],
      ['path', { d: 'M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3' }]
    ],
    play: [['path', { d: 'M8 5.5v13l10.5-6.5z', fill: 'currentColor' }]],
    stop: [['rect', { x: 6.5, y: 6.5, width: 11, height: 11, rx: 1.5, fill: 'currentColor' }]],
    monitor: [
      ['rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }],
      ['path', { d: 'M8 20h8M12 16v4' }]
    ],
    sun: [
      ['circle', { cx: 12, cy: 12, r: 4 }],
      [
        'path',
        {
          d: 'M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8'
        }
      ]
    ],
    moon: [['path', { d: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z' }]],
    lock: [
      ['rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }],
      ['path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' }]
    ],
    unlock: [
      ['rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }],
      ['path', { d: 'M8 11V8a4 4 0 0 1 7.6-1.8' }]
    ],
    plus: [['path', { d: 'M12 5v14M5 12h14' }]],
    trash: [['path', { d: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3' }]],
    copy: [
      ['rect', { x: 8, y: 8, width: 12, height: 12, rx: 2 }],
      ['path', { d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' }]
    ],
    edit: [['path', { d: 'M4 20h4L19.5 8.5a2.1 2.1 0 0 0-4-4L4 16z M13.5 6.5l4 4' }]],
    x: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
    alert: [['path', { d: 'M12 3.5l9.5 16.5h-19z M12 10v4.5M12 17.2v.3' }]],
    check: [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]],
    info: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M12 11v6M12 7.5v.3' }]
    ],
    printer: [
      [
        'path',
        { d: 'M7 9V3.5h10V9M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z' }
      ]
    ],
    download: [['path', { d: 'M12 3.5v11.5M7 10.5l5 5 5-5M4.5 20.5h15' }]],
    upload: [['path', { d: 'M12 20.5V9M7 13.5l5-5 5 5M4.5 3.5h15' }]],
    dice: [
      ['rect', { x: 4, y: 4, width: 16, height: 16, rx: 3.5 }],
      ['circle', { cx: 9, cy: 9, r: 1.2, fill: 'currentColor' }],
      ['circle', { cx: 15, cy: 15, r: 1.2, fill: 'currentColor' }],
      ['circle', { cx: 15, cy: 9, r: 1.2, fill: 'currentColor' }],
      ['circle', { cx: 9, cy: 15, r: 1.2, fill: 'currentColor' }]
    ],
    refresh: [['path', { d: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5' }]],
    up: [['path', { d: 'M6 15l6-6 6 6' }]],
    down: [['path', { d: 'M6 9l6 6 6-6' }]],
    compare: [['path', { d: 'M8 3v18M16 3v18M3 8h5M16 16h5M5 6l-2 2 2 2M19 14l2 2-2 2' }]],
    file: [['path', { d: 'M6 3h8l5 5v13H6z M14 3v5h5' }]],
    sheet: [['path', { d: 'M6 3h8l5 5v13H6z M14 3v5h5 M9 12h7M9 15.5h7M12.5 12v7' }]],
    globe: [
      ['circle', { cx: 12, cy: 12, r: 9 }],
      ['path', { d: 'M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z' }]
    ],
    wand: [['path', { d: 'M4 20L15 9M13.5 4.5v2M17.5 8.5h2M18.5 4.5l-1.4 1.4M10 6.5l1 1M16.5 13l1 1' }]],
    eye: [
      ['path', { d: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z' }],
      ['circle', { cx: 12, cy: 12, r: 3 }]
    ],
    users2: [
      ['circle', { cx: 12, cy: 8, r: 3.5 }],
      ['path', { d: 'M5 20c0-3.8 3.1-6.5 7-6.5s7 2.7 7 6.5' }]
    ],
    menu: [['path', { d: 'M4 7h16M4 12h16M4 17h16' }]]
  };

  /**
   * 创建 SVG 图标。
   * @param {string} name 图标名
   * @param {number} [size] 像素，默认 18
   */
  function icon(name, size) {
    const s = size || 18;
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(s));
    svg.setAttribute('height', String(s));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.classList.add('icon');
    for (const [tag, attrs] of ICONS[name] || ICONS.info) {
      const el = document.createElementNS(SVG_NS, tag);
      for (const k of Object.keys(attrs)) el.setAttribute(k, String(attrs[k]));
      if (attrs.fill === 'currentColor') el.setAttribute('stroke', 'none');
      svg.appendChild(el);
    }
    return svg;
  }

  const PROPS = new Set([
    'value',
    'checked',
    'disabled',
    'selected',
    'hidden',
    'indeterminate',
    'multiple',
    'readOnly',
    'required'
  ]);

  /**
   * 创建元素。props 支持 class、text、style（对象，走 CSSOM 以符合 CSP）、dataset、on*（事件）、其余作为属性。
   * @returns {HTMLElement}
   */
  function h(tag, props) {
    const el = document.createElement(tag);
    if (props) {
      for (const k of Object.keys(props)) {
        const v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = String(v);
        else if (k === 'style') {
          for (const sk of Object.keys(v)) el.style.setProperty(sk, String(v[sk]));
        } else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k.length > 2 && k.startsWith('on') && typeof v === 'function')
          el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (PROPS.has(k)) el[k] = v;
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (let i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }

  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) {
      for (const x of c) append(el, x);
      return;
    }
    el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }

  /**
   * 创建按钮。必须提供 onClick（静态检查测试会确认所有按钮都有处理函数）。
   * @param {{label?: string, icon?: string, onClick: function, kind?: string, title?: string, ariaLabel?: string, disabled?: boolean, cls?: string, attrs?: object}} o
   */
  function button(o) {
    if (typeof o.onClick !== 'function') throw new Error('button without handler: ' + (o.label || o.icon));
    const cls = ['btn', 'btn-' + (o.kind || 'secondary')];
    if (!o.label) cls.push('btn-icon');
    if (o.cls) cls.push(o.cls);
    const b = h(
      'button',
      Object.assign(
        {
          type: 'button',
          class: cls.join(' '),
          title: o.title || (o.label ? null : o.ariaLabel),
          'aria-label': o.ariaLabel || null,
          disabled: !!o.disabled,
          onClick: o.onClick
        },
        o.attrs || {}
      ),
      o.icon ? icon(o.icon, o.iconSize || 18) : null,
      o.label ? h('span', { text: o.label }) : null
    );
    return b;
  }

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  /** 下载文件：data 可以是字符串或 Uint8Array */
  function download(filename, data, mime) {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: filename, class: 'sr-only' });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
  }

  /** 弹出选文件框，返回 Promise<File|null> */
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = h('input', { type: 'file', accept: accept || '', class: 'sr-only' });
      input.addEventListener('change', () => {
        resolve(input.files && input.files[0] ? input.files[0] : null);
        input.remove();
      });
      document.body.appendChild(input);
      input.click();
    });
  }

  function readText(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(r.error || new Error('read failed'));
      r.readAsText(file, 'utf-8');
    });
  }

  function debounce(fn, ms) {
    let timer = null;
    const d = function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        fn.apply(null, args);
      }, ms);
    };
    d.flush = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
        fn();
      }
    };
    return d;
  }

  root.ShiftDom = { h, icon, button, clear, download, pickFile, readText, debounce, ICONS };
})(window);
