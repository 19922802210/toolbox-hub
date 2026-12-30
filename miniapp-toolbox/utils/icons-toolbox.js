// 综合工具箱新增的内联 SVG 图标（24x24 线性风格，与 utils/icons.js 同一画法），由 icons.js 合并进图标表
const p = (d) => `<path d="${d}"/>`;
const c = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const dot = (x, y) => `<circle cx="${x}" cy="${y}" r="1.3" fill="currentColor"/>`;
const r = (x, y, w, h, rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;

module.exports = {
  yuan: p('M7 4l5 7 5-7M12 11v9M8 12h8M8 16h8'),
  percent: c(7, 7, 2.5) + c(17, 17, 2.5) + p('M19 5L5 19'),
  hourglass: p('M6 3h12M6 21h12M8 3v3l4 6-4 6v3M16 3v3l-4 6 4 6v3'),
  diff: p('M4 5h6v14H4zM14 5h6v14h-6zM6 12h2M16 12h2M17 11v2'),
  hash: p('M5 9h14M5 15h14M10 4L8 20M16 4l-2 16'),
  regex: p('M16 4v8M12.5 6l7 4M19.5 6l-7 4') + dot(6, 18),
  dice: r(4, 4, 16, 16, 3) + dot(8.5, 8.5) + dot(15.5, 8.5) + dot(12, 12) + dot(8.5, 15.5) + dot(15.5, 15.5),
  shield: p('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4'),
  cart: p('M3 4h2l2.5 11h10.5l2-8H6.5') + c(9, 19, 1.5) + c(17, 19, 1.5),
  video: r(3, 6, 13, 12) + p('M16 10l5-3v10l-5-3z'),
  pin: p('M9 4h6l-1 5 3 3H7l3-3zM12 12v8'),
  grid: r(4, 4, 7, 7, 1.5) + r(13, 4, 7, 7, 1.5) + r(4, 13, 7, 7, 1.5) + r(13, 13, 7, 7, 1.5),
  'arrow-up': p('M12 19V5M6 11l6-6 6 6'),
  'arrow-down': p('M12 5v14M6 13l6 6 6-6'),
  swap: p('M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7'),
  layers: p('M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5')
};
