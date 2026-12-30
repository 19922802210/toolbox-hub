// 内联 SVG 图标（24x24 线性风格）
const { encode } = require('./base64');

const p = (d) => `<path d="${d}"/>`;
const c = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const r = (x, y, w, h, rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;
const STAR = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z';

const ICONS = {
  home: p('M4 11l8-7 8 7v9h-5v-6H9v6H4z'),
  chat: p('M4 5h16v11H9l-5 4z'),
  image: r(3, 4, 18, 16) + c(8.5, 9.5, 1.5) + p('M4 18l5-5 4 4 3-3 4 4'),
  toolbox: r(3, 8, 18, 12) + p('M9 8V5h6v3M3 13h18'),
  user: c(12, 8, 4) + p('M4 21c1-5 5-6 8-6s7 1 8 6'),
  sparkle: p('M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z'),
  copy: r(8, 8, 12, 12) + p('M16 8V4H4v12h4'),
  trash: p('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5'),
  star: p(STAR),
  'star-fill': `<path fill="currentColor" d="${STAR}"/>`,
  send: p('M4 12l16-8-6 16-3-6z'),
  stop: r(6, 6, 12, 12),
  refresh: p('M20 12a8 8 0 1 1-3-6.2M20 4v5h-5'),
  plus: p('M12 5v14M5 12h14'),
  menu: p('M4 7h16M4 12h16M4 17h16'),
  edit: p('M4 20l1-4L16 5l3 3L8 19zM14 7l3 3'),
  check: p('M5 13l4 4L19 7'),
  close: p('M6 6l12 12M18 6L6 18'),
  download: p('M12 4v11M7 11l5 5 5-5M5 20h14'),
  share: c(6, 12, 2.5) + c(18, 6, 2.5) + c(18, 18, 2.5) + p('M8.3 11l7.4-4M8.3 13l7.4 4'),
  clock: c(12, 12, 9) + p('M12 7v5l3 3'),
  qr: r(4, 4, 6, 6, 1) + r(14, 4, 6, 6, 1) + r(4, 14, 6, 6, 1) + p('M14 14h2v2M20 14v6h-6v-2M18 18h.01'),
  code: p('M9 7l-5 5 5 5M15 7l5 5-5 5'),
  link: p('M10 14l4-4M9 8l3-3a4 4 0 0 1 6 6l-3 3M15 16l-3 3a4 4 0 0 1-6-6l3-3'),
  lock: r(5, 11, 14, 9) + p('M8 11V8a4 4 0 0 1 8 0v3'),
  key: c(8, 15, 4) + p('M11 12l8-8M16 7l3 3'),
  calendar: r(4, 5, 16, 15) + p('M4 10h16M8 3v4M16 3v4'),
  ruler: p('M3 15L15 3l6 6L9 21zM7 11l2 2M10 8l2 2M13 5l2 2'),
  type: p('M5 7V5h14v2M12 5v14M9 19h6'),
  text: p('M4 6h16M4 10h10M4 14h16M4 18h10'),
  doc: p('M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6'),
  inbox: p('M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5'),
  alert: p('M12 4l9 16H3zM12 10v4M12 17h.01'),
  'wifi-off': p('M3 3l18 18M5 10a11 11 0 0 1 4-2.4M13 7.5A11 11 0 0 1 19 10M8 14a6 6 0 0 1 6-1M12 18h.01'),
  moon: p('M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z'),
  sun: c(12, 12, 4) + p('M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19'),
  settings: c(12, 12, 3) + p('M12 2v3M12 19v3M4 7l2.6 1.5M17.4 15.5L20 17M4 17l2.6-1.5M17.4 8.5L20 7') + c(12, 12, 7),
  'chevron-right': p('M9 6l6 6-6 6'),
  'chevron-down': p('M6 9l6 6 6-6'),
  'image-plus': p('M13 4H3v16h18v-9M4 18l5-5 4 4 3-3 4 4M18 2v6M15 5h6'),
  wand: p('M4 20L15 9M14 4v3M19 9h-3M18 5l-2 2M20 14v2'),
  palette: p(
    'M12 3a9 9 0 1 0 0 18c2 0 2-1.5 1.5-2.5s0-2.5 2-2.5H18a3 3 0 0 0 3-3c0-6-4-10-9-10zM7 11h.01M10 7h.01M15 7h.01'
  ),
  backup: p('M7 18a4 4 0 0 1-1-7.9A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9M12 20v-8M9 15l3-3 3 3'),
  info: c(12, 12, 9) + p('M12 11v5M12 8h.01'),
  filter: p('M4 5h16l-6 7v6l-4 2v-8z'),
  search: c(11, 11, 7) + p('M16 16l5 5'),
  folder: p('M3 6h6l2 2h10v11H3z')
};
// 综合工具箱新增的图标（工具、模板包、首页个性化）
Object.assign(ICONS, require('./icons-toolbox'));

const cache = {};
function iconUri(name, hex = '#2A2118') {
  const key = name + hex;
  if (!cache[key]) {
    const body = (ICONS[name] || ICONS.info).replace(/currentColor/g, hex);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${hex}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
    cache[key] = 'data:image/svg+xml;base64,' + encode(svg);
  }
  return cache[key];
}

module.exports = { ICONS, iconUri };
