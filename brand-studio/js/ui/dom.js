/* 品牌设计生成器 · 界面工具：安全的 HTML 模板、选择器、界面图标、下载与剪贴板 */
(function (root) {
  'use strict';

  const BS = (root.BrandStudio = root.BrandStudio || {});
  const UI = (BS.UI = BS.UI || {});
  const { escapeHtml } = BS.Util;

  /** 已转义 / 可信的 HTML 片段 */
  class Raw {
    constructor(s) {
      this.s = s;
    }
    toString() {
      return this.s;
    }
  }

  function raw(s) {
    return new Raw(String(s));
  }

  function toHtml(v) {
    if (v === null || v === undefined || v === false) return '';
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(toHtml).join('');
    return escapeHtml(String(v));
  }

  /**
   * 标签模板：插值默认转义，只有 raw() / html`` 的结果原样输出。界面里所有用户内容都经过这里。
   * @returns {Raw}
   */
  function html(strings, ...vals) {
    let out = strings[0];
    for (let i = 0; i < vals.length; i++) out += toHtml(vals[i]) + strings[i + 1];
    return new Raw(out);
  }

  const $ = (sel, rootEl) => (rootEl || document).querySelector(sel);
  const $$ = (sel, rootEl) => Array.from((rootEl || document).querySelectorAll(sel));

  /** 写入 HTML 后顺便应用 data-bg 等动态颜色 */
  function setHtml(el, h) {
    el.innerHTML = String(h);
    applyStyles(el);
  }

  /** 界面用的线性图标（24 网格，描边随 currentColor） */
  const ICONS = {
    select: '<path d="M5.5 3.5l12.5 7-5.4 1.6-2.6 5.4z"/>',
    text: '<path d="M5 6.5v-2h14v2M12 4.5v15M9 19.5h6"/>',
    rect: '<rect x="4" y="5.5" width="16" height="13" rx="2"/>',
    ellipse: '<circle cx="12" cy="12" r="8"/>',
    polygon: '<path d="M12 3.5l7.4 4.25v8.5L12 20.5l-7.4-4.25v-8.5z"/>',
    star: '<path d="M12 3.8l2.5 5.2 5.6.7-4.1 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4.1-3.9 5.6-.7z"/>',
    line: '<path d="M5 19L19 5"/>',
    arctext: '<path d="M4 14a8 8 0 0 1 16 0"/><path d="M9 18.5h6M12 13.5v5"/>',
    shapes:
      '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><circle cx="17.25" cy="7.25" r="3.25"/><path d="M7.25 13.5l3.5 6h-7z"/><rect x="13.75" y="13.5" width="6.5" height="6.5" rx="3.25"/>',
    layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5z"/><path d="M3.5 12.5L12 17l8.5-4.5M3.5 16.5L12 21l8.5-4.5"/>',
    template: '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9h17M9 9v11.5"/>',
    undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    'align-left':
      '<path d="M4 3v18"/><rect x="7" y="6" width="12" height="4" rx="1"/><rect x="7" y="14" width="7" height="4" rx="1"/>',
    'align-hcenter':
      '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
    'align-right':
      '<path d="M20 3v18"/><rect x="5" y="6" width="12" height="4" rx="1"/><rect x="10" y="14" width="7" height="4" rx="1"/>',
    'align-top':
      '<path d="M3 4h18"/><rect x="6" y="7" width="4" height="12" rx="1"/><rect x="14" y="7" width="4" height="7" rx="1"/>',
    'align-vcenter':
      '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
    'align-bottom':
      '<path d="M3 20h18"/><rect x="6" y="5" width="4" height="12" rx="1"/><rect x="14" y="10" width="4" height="7" rx="1"/>',
    'dist-h': '<path d="M4 4v16M20 4v16"/><rect x="9.5" y="7" width="5" height="10" rx="1"/>',
    'dist-v': '<path d="M4 4h16M4 20h16"/><rect x="7" y="9.5" width="10" height="5" rx="1"/>',
    'to-front': '<path d="M5 4h14M12 20V9M7 14l5-5 5 5"/>',
    forward: '<path d="M12 19V6M6.5 11.5L12 6l5.5 5.5"/>',
    backward: '<path d="M12 5v13M6.5 12.5L12 18l5.5-5.5"/>',
    'to-back': '<path d="M5 20h14M12 4v11M7 10l5 5 5-5"/>',
    group:
      '<rect x="3.5" y="3.5" width="17" height="17" rx="2" stroke-dasharray="3 2.5"/><rect x="7" y="7" width="6" height="6" rx="1"/><rect x="11" y="11" width="6" height="6" rx="1"/>',
    ungroup:
      '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/><path d="M14 4h6v6M4 14v6h6"/>',
    duplicate:
      '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 7.8-1.2"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    'eye-off':
      '<path d="M3 3l18 18M10.6 6.1A8.6 8.6 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3 3.6M6.4 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    grid: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>',
    magnet: '<path d="M6 4v7a6 6 0 0 0 12 0V4h-4v7a2 2 0 0 1-4 0V4z"/><path d="M6 8h4M14 8h4"/>',
    'safe-area':
      '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><rect x="7.5" y="7.5" width="9" height="9" rx="1" stroke-dasharray="2.5 2"/>',
    'circle-crop': '<rect x="3.5" y="3.5" width="17" height="17" rx="2"/><circle cx="12" cy="12" r="6"/>',
    sparkles:
      '<path d="M11 3l1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>',
    keyboard:
      '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    globe:
      '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.6 5.6 3.6 9s-1.1 6.5-3.6 9M12 3C9.5 5.5 8.4 8.6 8.4 12s1.1 6.5 3.6 9"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    'chevron-down': '<path d="M6 9l6 6 6-6"/>',
    'chevron-right': '<path d="M9 6l6 6-6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    // 属性面板「旋转」输入框的前缀（不用 ↻ 字符：不少系统字体里没有这个字形）
    rotate: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01"/>',
    folder: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
    palette:
      '<path d="M12 21a9 9 0 1 1 9-9c0 2.1-1.7 3.3-3.6 3.3h-2.1a1.7 1.7 0 0 0-1.2 2.9 1.5 1.5 0 0 1-1.1 2.8z"/><path d="M7.5 11h.01M10 7h.01M14.5 7h.01"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    more: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    warning: '<path d="M12 4L2.5 20h19z"/><path d="M12 10v4M12 17h.01"/>',
    grip: '<path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01"/>',
    swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
    settings:
      '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v2.2M12 19.3v2.2M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/><circle cx="12" cy="12" r="7"/>',
    image:
      '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5-9 8.5"/>',
    package: '<path d="M4 8l8-4.5L20 8v8l-8 4.5L4 16z"/><path d="M4 8l8 4.5L20 8M12 12.5v8"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    enter: '<path d="M10 17l5-5-5-5M15 12H3M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/>',
    shield:
      '<path d="M12 3l7.5 3v5.5c0 4.6-3.1 8.4-7.5 9.5-4.4-1.1-7.5-4.9-7.5-9.5V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    contrast:
      '<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    replace: '<path d="M4 7h11l-3-3M20 17H9l3 3"/>'
  };

  /** 界面图标；name 不存在时返回空 */
  function icon(name, cls) {
    const body = ICONS[name];
    if (!body) return raw('');
    return raw(
      '<svg class="ui-icon ' +
        (cls || '') +
        '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        body +
        '</svg>'
    );
  }

  function debounce(fn, ms) {
    let t = null;
    const d = function (...args) {
      clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        fn.apply(this, args);
      }, ms);
    };
    d.flush = () => {
      if (t) {
        clearTimeout(t);
        t = null;
        fn();
      }
    };
    d.cancel = () => {
      clearTimeout(t);
      t = null;
    };
    d.pending = () => t !== null;
    return d;
  }

  /** 每帧最多执行一次 */
  function rafThrottle(fn) {
    let queued = false;
    return function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        fn();
      });
    };
  }

  /** 触发浏览器下载（Blob → 临时 URL → <a download>） */
  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /** 复制文字：优先异步剪贴板，不可用时退回 execCommand */
  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {
      /* 退回旧办法 */
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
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

  /** 选择本地文件（不上传，只在浏览器里读取） */
  function pickFile(accept) {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = accept || '';
      input.style.display = 'none';
      document.body.appendChild(input);
      input.addEventListener(
        'change',
        () => {
          resolve(input.files && input.files[0] ? input.files[0] : null);
          input.remove();
        },
        { once: true }
      );
      input.click();
    });
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /** 本地时间 YYYY-MM-DD HH:mm */
  function formatTime(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return (
      d.getFullYear() +
      '-' +
      pad2(d.getMonth() + 1) +
      '-' +
      pad2(d.getDate()) +
      ' ' +
      pad2(d.getHours()) +
      ':' +
      pad2(d.getMinutes())
    );
  }

  function formatClock(t) {
    const d = new Date(t);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds());
  }

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** 焦点是否在可输入的控件上（这时不响应画布快捷键） */
  function isTyping(el) {
    const t = el || document.activeElement;
    if (!t) return false;
    if (t.isContentEditable) return true;
    if (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
    if (t.tagName === 'INPUT') return !['checkbox', 'radio', 'range', 'color', 'button'].includes(t.type);
    return false;
  }

  /**
   * CSP 不允许内联 style 属性，动态颜色写成 data-bg / data-fg / data-bd，渲染后用 CSSOM 设置。
   * @param {HTMLElement} rootEl
   */
  function applyStyles(rootEl) {
    const r = rootEl || document;
    r.querySelectorAll('[data-bg],[data-fg],[data-bd]').forEach((el) => {
      if (el.dataset.bg) el.style.backgroundColor = el.dataset.bg;
      if (el.dataset.fg) el.style.color = el.dataset.fg;
      if (el.dataset.bd) el.style.borderColor = el.dataset.bd;
    });
  }

  function svgDataUrl(svg) {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  UI.dom = {
    Raw,
    raw,
    html,
    $,
    $$,
    setHtml,
    applyStyles,
    ICONS,
    icon,
    debounce,
    rafThrottle,
    download,
    copyText,
    pickFile,
    formatTime,
    formatClock,
    today,
    isTyping,
    svgDataUrl
  };
})(typeof self !== 'undefined' ? self : this);
