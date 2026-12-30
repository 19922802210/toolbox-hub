/**
 * 内联 SVG 图标（本项目自绘的简单线条图标，24×24，描边 2）。
 * 用 createElementNS 生成，不用 innerHTML，符合 CSP。
 */
(function (root) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  // 每个图标是若干图形：[标签, 属性]
  const P = function (d) {
    return ['path', { d: d }];
  };
  const ICONS = {
    home: [P('M3 11.5 12 4l9 7.5'), P('M5.5 10v10h13V10'), P('M10 20v-5.5h4V20')],
    calendar: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], P('M3 10h18'), P('M8 3v4'), P('M16 3v4')],
    attendance: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], P('m8 12 3 3 5-6')],
    archive: [['rect', { x: 3, y: 4, width: 18, height: 5, rx: 1 }], P('M5 9v11h14V9'), P('M10 13h4')],
    clipboard: [
      ['rect', { x: 5, y: 4, width: 14, height: 17, rx: 2 }],
      ['rect', { x: 9, y: 2.5, width: 6, height: 3.5, rx: 1 }],
      P('M9 11h6'),
      P('M9 15h4')
    ],
    sliders: [
      P('M4 6h16'),
      P('M4 12h16'),
      P('M4 18h16'),
      ['circle', { cx: 9, cy: 6, r: 2, class: 'fill' }],
      ['circle', { cx: 15, cy: 12, r: 2, class: 'fill' }],
      ['circle', { cx: 7, cy: 18, r: 2, class: 'fill' }]
    ],
    sun: [
      ['circle', { cx: 12, cy: 12, r: 4 }],
      P('M12 2.5v2'),
      P('M12 19.5v2'),
      P('m4.6 4.6 1.4 1.4'),
      P('m18 18 1.4 1.4'),
      P('M2.5 12h2'),
      P('M19.5 12h2'),
      P('m4.6 19.4 1.4-1.4'),
      P('M18 6l1.4-1.4')
    ],
    moon: [P('M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z')],
    monitor: [['rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }], P('M8 20h8'), P('M12 16v4')],
    globe: [['circle', { cx: 12, cy: 12, r: 9 }], ['ellipse', { cx: 12, cy: 12, rx: 4, ry: 9 }], P('M3 12h18')],
    plus: [P('M12 5v14'), P('M5 12h14')],
    trash: [P('M4 7h16'), P('M9 7V4h6v3'), P('M6 7l1 13h10l1-13'), P('M10 11v6'), P('M14 11v6')],
    edit: [P('M4 20h4L19 9l-4-4L4 16z'), P('m13 7 4 4')],
    download: [P('M12 4v11'), P('m7 10 5 5 5-5'), P('M5 20h14')],
    upload: [P('M12 15V4'), P('m7 9 5-5 5 5'), P('M5 20h14')],
    printer: [
      P('M7 9V3h10v6'),
      ['rect', { x: 3, y: 9, width: 18, height: 8, rx: 2 }],
      ['rect', { x: 7, y: 14, width: 10, height: 7 }]
    ],
    copy: [
      ['rect', { x: 8, y: 8, width: 12, height: 12, rx: 2 }],
      P('M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2')
    ],
    wand: [P('M4 20 15 9'), P('m13 7 4 4'), P('M18 3v4'), P('M16 5h4'), P('M20 13v3'), P('M18.5 14.5h3')],
    users: [
      ['circle', { cx: 9, cy: 8, r: 3.5 }],
      P('M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6'),
      ['circle', { cx: 17, cy: 9, r: 2.5 }],
      P('M16 14c2.8 0 5 2 5 5')
    ],
    layers: [P('M12 3 21 8l-9 5-9-5z'), P('m3 13 9 5 9-5'), P('m3 17.5 9 5 9-5')],
    left: [P('M15 5 8 12l7 7')],
    right: [P('m9 5 7 7-7 7')],
    x: [P('M6 6l12 12'), P('M18 6 6 18')],
    check: [P('m5 12 5 5 9-10')],
    alert: [P('M12 3 2 20h20z'), P('M12 9v5'), P('M12 17h.01')],
    info: [['circle', { cx: 12, cy: 12, r: 9 }], P('M12 11v6'), P('M12 7.5h.01')],
    search: [['circle', { cx: 11, cy: 11, r: 6.5 }], P('m16 16 4.5 4.5')],
    refresh: [P('M20 12a8 8 0 1 1-2.6-5.9'), P('M20 4v5h-5')],
    undo: [P('M9 14 4 9l5-5'), P('M4 9h10a6 6 0 0 1 0 12h-3')],
    clock: [['circle', { cx: 12, cy: 12, r: 9 }], P('M12 7v5l3 2')],
    flag: [P('M5 21V4'), P('M5 4h12l-2.5 4L17 12H5')],
    database: [
      ['ellipse', { cx: 12, cy: 6, rx: 7, ry: 3 }],
      P('M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6'),
      P('M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3')
    ],
    up: [P('M12 19V5'), P('m6 11 6-6 6 6')],
    down: [P('M12 5v14'), P('m6 13 6 6 6-6')],
    sparkles: [P('M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z'), P('M19 15v4'), P('M17 17h4')],
    sheet: [P('M6 3h8l4 4v14H6z'), P('M14 3v4h4'), P('M9 12h6'), P('M9 16h6'), P('M12 10v8')],
    userOff: [['circle', { cx: 10, cy: 8, r: 3.5 }], P('M3 20c0-3.5 3-6 7-6s7 2.5 7 6'), P('M16 11h6')],
    userOn: [['circle', { cx: 10, cy: 8, r: 3.5 }], P('M3 20c0-3.5 3-6 7-6s7 2.5 7 6'), P('M16 11h6'), P('M19 8v6')],
    more: [
      ['circle', { cx: 5, cy: 12, r: 1, class: 'fill' }],
      ['circle', { cx: 12, cy: 12, r: 1, class: 'fill' }],
      ['circle', { cx: 19, cy: 12, r: 1, class: 'fill' }]
    ],
    logo: [
      ['rect', { x: 3, y: 4, width: 18, height: 17, rx: 3 }],
      P('M3 9h18'),
      P('M8 2.5v3'),
      P('M16 2.5v3'),
      P('m8.5 14.5 2.5 2.5 4.5-5')
    ]
  };

  /**
   * 生成图标元素。
   * @param {string} name 图标名
   * @param {object} [opt] { size: 像素, cls: 额外类名, label: 无障碍名称（不传则对读屏隐藏） }
   * @returns {SVGElement}
   */
  function icon(name, opt) {
    const o = opt || {};
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(o.size || 18));
    svg.setAttribute('height', String(o.size || 18));
    svg.setAttribute('class', 'icon icon-' + name + (o.cls ? ' ' + o.cls : ''));
    svg.setAttribute('focusable', 'false');
    if (o.label) {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', o.label);
    } else svg.setAttribute('aria-hidden', 'true');
    (ICONS[name] || ICONS.info).forEach(function (part) {
      const el = document.createElementNS(NS, part[0]);
      Object.keys(part[1]).forEach(function (k) {
        el.setAttribute(k, String(part[1][k]));
      });
      svg.appendChild(el);
    });
    return svg;
  }

  root.PMIcons = { icon: icon, names: Object.keys(ICONS) };
})(typeof self !== 'undefined' ? self : this);
