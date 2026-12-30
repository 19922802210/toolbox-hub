// 颜色转换（纯函数）：HEX / RGB / HSL 互转，与白色、黑色的 WCAG 2.1 对比度
// 对比度公式：(L1 + 0.05) / (L2 + 0.05)，L 为相对亮度（sRGB 线性化后按 0.2126 / 0.7152 / 0.0722 加权）。
// 等级：正文 AA ≥ 4.5、AAA ≥ 7；大号文字（18pt 或 14pt 粗体）AA ≥ 3。
// 来源：https://www.w3.org/TR/WCAG21/#contrast-minimum ，核对日期 2026-12-30
const { t } = require('../../../utils/i18n');

const MAX_INPUT = 64;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// 数字：允许小数；百分号由调用方处理
const NUM = '([+-]?(?:\\d+\\.?\\d*|\\.\\d+))';
const SEP = '\\s*[,\\s]\\s*';
const RGB_RE = new RegExp(`^rgba?\\(\\s*${NUM}${SEP}${NUM}${SEP}${NUM}(?:\\s*[,/]\\s*${NUM}%?)?\\s*\\)$`, 'i');
const PLAIN_RGB_RE = new RegExp(`^${NUM}${SEP}${NUM}${SEP}${NUM}$`);
const HSL_RE = new RegExp(
  `^hsla?\\(\\s*${NUM}(?:deg)?${SEP}${NUM}%${SEP}${NUM}%(?:\\s*[,/]\\s*${NUM}%?)?\\s*\\)$`,
  'i'
);

/**
 * 识别颜色文本。支持 #RGB、#RRGGBB、#RGBA、#RRGGBBAA（透明度会被忽略）、不带 # 的 3 / 6 位十六进制、
 * rgb()/rgba()、「255, 122, 26」三个数字、hsl()/hsla()。
 * @returns {{ok: true, r: number, g: number, b: number, alphaIgnored: boolean, format: string} | {ok: false, message: string}}
 */
function parseColor(text) {
  const s = String(text === undefined || text === null ? '' : text).trim();
  if (!s) return { ok: false, message: t('tool_color.empty') };
  if (s.length > MAX_INPUT) return { ok: false, message: t('tool_color.bad') };
  const hex = /^#?([0-9a-f]{3,8})$/i.exec(s);
  if (hex && [3, 4, 6, 8].includes(hex[1].length) && (s[0] === '#' || hex[1].length === 3 || hex[1].length === 6)) {
    let h = hex[1];
    if (h.length <= 4) h = h.replace(/./g, (c) => c + c);
    return {
      ok: true,
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      alphaIgnored: h.length === 8,
      format: 'hex'
    };
  }
  let m = RGB_RE.exec(s) || PLAIN_RGB_RE.exec(s);
  if (m) {
    const vals = [m[1], m[2], m[3]].map(Number);
    if (vals.some((v) => !Number.isFinite(v) || v < 0 || v > 255))
      return { ok: false, message: t('tool_color.rgbRange') };
    const [r, g, b] = vals.map(Math.round);
    return { ok: true, r, g, b, alphaIgnored: m[4] !== undefined, format: 'rgb' };
  }
  m = HSL_RE.exec(s);
  if (m) {
    const [h, sat, light] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (![h, sat, light].every(Number.isFinite) || sat < 0 || sat > 100 || light < 0 || light > 100)
      return { ok: false, message: t('tool_color.hslRange') };
    const rgb = hslToRgb(h, sat, light);
    return Object.assign({ ok: true, alphaIgnored: m[4] !== undefined, format: 'hsl' }, rgb);
  }
  return { ok: false, message: t('tool_color.bad') };
}

const hex2 = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0').toUpperCase();
/** {r,g,b} → '#FF7A1A' */
const toHex = ({ r, g, b }) => '#' + hex2(r) + hex2(g) + hex2(b);
/** {r,g,b} → 'rgb(255, 122, 26)' */
const toRgbText = ({ r, g, b }) => `rgb(${r}, ${g}, ${b})`;

/**
 * RGB（0-255）→ HSL（色相 0-359 度，饱和度、亮度 0-100，取整）
 */
function rgbToHsl({ r, g, b }) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  const d = max - min;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === R) h = ((G - B) / d) % 6;
    else if (max === G) h = (B - R) / d + 2;
    else h = (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h: Math.round(h) % 360, s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** HSL → RGB（取整）。色相可以是任意度数，自动折回 0-360 */
function hslToRgb(h, s, l) {
  const hue = (((Number(h) % 360) + 360) % 360) / 60;
  const S = clamp(s, 0, 100) / 100;
  const L = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * L - 1)) * S;
  const x = c * (1 - Math.abs((hue % 2) - 1));
  const m = L - c / 2;
  const table = [
    [c, x, 0],
    [x, c, 0],
    [0, c, x],
    [0, x, c],
    [x, 0, c],
    [c, 0, x]
  ];
  const [r1, g1, b1] = table[Math.floor(hue) % 6];
  return { r: Math.round((r1 + m) * 255), g: Math.round((g1 + m) * 255), b: Math.round((b1 + m) * 255) };
}

const toHslText = (rgb) => {
  const { h, s, l } = rgbToHsl(rgb);
  return `hsl(${h}, ${s}%, ${l}%)`;
};

// sRGB 分量线性化
const lin = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

/** 相对亮度 0-1 */
const luminance = ({ r, g, b }) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/** 对比度 1-21，不取整（WCAG 要求用原值判断，4.499 不算达到 4.5） */
function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// 显示用：向下保留两位小数，避免 4.497 显示成 4.50 却判为不达标
const ratioText = (ratio) => (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2) + ':1';

/** 对比度等级：AAA / AA / AA 大字 / 不达标 */
function level(ratio) {
  if (ratio >= 7) return { key: 'aaa', text: t('tool_color.levelAAA'), pass: true };
  if (ratio >= 4.5) return { key: 'aa', text: t('tool_color.levelAA'), pass: true };
  if (ratio >= 3) return { key: 'large', text: t('tool_color.levelLarge'), pass: false };
  return { key: 'fail', text: t('tool_color.levelFail'), pass: false };
}

const WHITE = { r: 255, g: 255, b: 255 };
const BLACK = { r: 0, g: 0, b: 0 };

/**
 * 页面用的一次性分析。
 * @returns {{ok: true, hex: string, rgb: string, hsl: string, white: object, black: object, better: 'white'|'black', note: string}
 *   | {ok: false, message: string}}
 */
function analyze(text) {
  const c = parseColor(text);
  if (!c.ok) return c;
  const rgb = { r: c.r, g: c.g, b: c.b };
  const w = contrast(rgb, WHITE);
  const k = contrast(rgb, BLACK);
  return {
    ok: true,
    hex: toHex(rgb),
    rgb: toRgbText(rgb),
    hsl: toHslText(rgb),
    white: { ratio: w, ratioText: ratioText(w), level: level(w) },
    black: { ratio: k, ratioText: ratioText(k), level: level(k) },
    better: w >= k ? 'white' : 'black',
    note: c.alphaIgnored ? t('tool_color.alphaIgnored') : ''
  };
}

/** 复制全部 */
function toText(res) {
  return [
    res.hex,
    res.rgb,
    res.hsl,
    t('tool_color.textWhite', { ratio: res.white.ratioText, level: res.white.level.text }),
    t('tool_color.textBlack', { ratio: res.black.ratioText, level: res.black.level.text })
  ].join('\n');
}

module.exports = {
  parseColor,
  toHex,
  toRgbText,
  rgbToHsl,
  hslToRgb,
  toHslText,
  luminance,
  contrast,
  ratioText,
  level,
  analyze,
  toText
};
