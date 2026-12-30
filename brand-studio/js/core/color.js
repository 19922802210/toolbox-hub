/* 品牌设计生成器 · 颜色空间与对比度（纯逻辑）
 * HEX / RGB / HSL 互转、OKLab / OKLCH（Björn Ottosson, 2020）、WCAG 2.x 对比度、最近合格色建议。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else (root.BrandStudio = root.BrandStudio || {}).Color = factory(root.BrandStudio.Util);
})(typeof self !== 'undefined' ? self : this, function (Util) {
  'use strict';

  const { clamp } = Util;

  /**
   * 解析 HEX 颜色。支持 #RGB、#RRGGBB，# 可省略，大小写不限。
   * @param {string} input
   * @returns {{r:number,g:number,b:number}|null} 0~255 整数；无法解析时返回 null
   */
  function parseHex(input) {
    if (typeof input !== 'string') return null;
    let s = input.trim();
    if (s[0] === '#') s = s.slice(1);
    if (/^[0-9a-f]{3}$/i.test(s)) {
      s = s
        .split('')
        .map((c) => c + c)
        .join('');
    }
    if (!/^[0-9a-f]{6}$/i.test(s)) return null;
    return { r: parseInt(s.slice(0, 2), 16), g: parseInt(s.slice(2, 4), 16), b: parseInt(s.slice(4, 6), 16) };
  }

  /** RGB（可为小数）转 #RRGGBB，大写 */
  function rgbToHex(rgb) {
    const h = (v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
    return ('#' + h(rgb.r) + h(rgb.g) + h(rgb.b)).toUpperCase();
  }

  /** 规范化为 #RRGGBB；无效时返回 null */
  function normalizeHex(input) {
    const rgb = parseHex(input);
    return rgb ? rgbToHex(rgb) : null;
  }

  function isHex(input) {
    return parseHex(input) !== null;
  }

  /** 接受 HEX 字符串或 {r,g,b} */
  function toRgb(c) {
    if (c && typeof c === 'object') return c;
    const rgb = parseHex(c);
    if (!rgb) throw new Error('无效的颜色：' + c);
    return rgb;
  }

  /**
   * RGB → HSL
   * @returns {{h:number,s:number,l:number}} h 0~360，s、l 0~100（浮点，不取整）
   */
  function rgbToHsl(rgb) {
    const R = rgb.r / 255;
    const G = rgb.g / 255;
    const B = rgb.b / 255;
    const max = Math.max(R, G, B);
    const min = Math.min(R, G, B);
    const l = (max + min) / 2;
    const d = max - min;
    let h = 0;
    let s = 0;
    if (d > 1e-12) {
      s = d / (1 - Math.abs(2 * l - 1));
      if (max === R) h = ((G - B) / d) % 6;
      else if (max === G) h = (B - R) / d + 2;
      else h = (R - G) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: s * 100, l: l * 100 };
  }

  /**
   * HSL → RGB
   * @returns {{r:number,g:number,b:number}} 0~255 浮点
   */
  function hslToRgb(hsl) {
    const S = clamp(hsl.s, 0, 100) / 100;
    const L = clamp(hsl.l, 0, 100) / 100;
    const H = ((hsl.h % 360) + 360) % 360;
    const c = (1 - Math.abs(2 * L - 1)) * S;
    const x = c * (1 - Math.abs(((H / 60) % 2) - 1));
    const m = L - c / 2;
    // 按 60° 一段查表；H 非法（NaN）时落到第 0 段，结果同样是 NaN，与原来的分支写法一致
    const sector = Math.floor(H / 60) % 6 || 0;
    const [r, g, b] = [
      [c, x, 0],
      [x, c, 0],
      [0, c, x],
      [0, x, c],
      [x, 0, c],
      [c, 0, x]
    ][sector];
    return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
  }

  function hexToHsl(hex) {
    return rgbToHsl(toRgb(hex));
  }

  function hslToHex(hsl) {
    return rgbToHex(hslToRgb(hsl));
  }

  /** sRGB 伽马解码（WCAG 2.2 与 CSS Color 4 用 0.04045 阈值） */
  function srgbToLinear(c) {
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb(c) {
    const sign = c < 0 ? -1 : 1;
    const a = Math.abs(c);
    return sign * (a <= 0.0031308 ? 12.92 * a : 1.055 * Math.pow(a, 1 / 2.4) - 0.055);
  }

  /** RGB(0~255) → OKLab */
  function rgbToOklab(rgb) {
    const R = srgbToLinear(rgb.r / 255);
    const G = srgbToLinear(rgb.g / 255);
    const B = srgbToLinear(rgb.b / 255);
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
    return {
      L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
    };
  }

  /** OKLab → 线性 sRGB（可能超出 0~1，即超出色域） */
  function oklabToLinear(lab) {
    const l = Math.pow(lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b, 3);
    const m = Math.pow(lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b, 3);
    const s = Math.pow(lab.L - 0.0894841775 * lab.a - 1.291485548 * lab.b, 3);
    return {
      r: 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      g: -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      b: -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
    };
  }

  /** OKLab → RGB(0~255 浮点，未裁剪) */
  function oklabToRgb(lab) {
    const lin = oklabToLinear(lab);
    return { r: linearToSrgb(lin.r) * 255, g: linearToSrgb(lin.g) * 255, b: linearToSrgb(lin.b) * 255 };
  }

  function rgbToOklch(rgb) {
    const lab = rgbToOklab(rgb);
    const C = Math.hypot(lab.a, lab.b);
    let h = (Math.atan2(lab.b, lab.a) * 180) / Math.PI;
    if (h < 0) h += 360;
    return { L: lab.L, C, h: C < 1e-7 ? 0 : h };
  }

  function oklchToOklab(lch) {
    const rad = (lch.h * Math.PI) / 180;
    return { L: lch.L, a: lch.C * Math.cos(rad), b: lch.C * Math.sin(rad) };
  }

  function inGamut(lab) {
    const lin = oklabToLinear(lab);
    const e = 1e-7;
    return lin.r >= -e && lin.r <= 1 + e && lin.g >= -e && lin.g <= 1 + e && lin.b >= -e && lin.b <= 1 + e;
  }

  /**
   * OKLCH → HEX，超出 sRGB 色域时保持明度和色相、二分降低彩度（CSS Color 4 推荐的思路）。
   * @param {{L:number,C:number,h:number}} lch
   */
  function oklchToHex(lch) {
    const L = clamp(lch.L, 0, 1);
    let C = Math.max(0, lch.C);
    const h = ((lch.h % 360) + 360) % 360;
    if (L >= 1) return '#FFFFFF';
    if (L <= 0) return '#000000';
    if (!inGamut(oklchToOklab({ L, C, h }))) {
      let lo = 0;
      let hi = C;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if (inGamut(oklchToOklab({ L, C: mid, h }))) lo = mid;
        else hi = mid;
      }
      C = lo;
    }
    return rgbToHex(oklabToRgb(oklchToOklab({ L, C, h })));
  }

  function hexToOklch(hex) {
    return rgbToOklch(toRgb(hex));
  }

  /** 两色在 OKLab 里的距离 ×100（ΔE_OK，约 2 以下肉眼难分） */
  function deltaE(a, b) {
    const A = rgbToOklab(toRgb(a));
    const B = rgbToOklab(toRgb(b));
    return Math.hypot(A.L - B.L, A.a - B.a, A.b - B.b) * 100;
  }

  /** 在 OKLab 里按比例混合两色 */
  function mix(a, b, t) {
    const A = rgbToOklab(toRgb(a));
    const B = rgbToOklab(toRgb(b));
    return rgbToHex(oklabToRgb({ L: A.L + (B.L - A.L) * t, a: A.a + (B.a - A.a) * t, b: A.b + (B.b - A.b) * t }));
  }

  /** WCAG 2.x 相对亮度 */
  function luminance(c) {
    const rgb = toRgb(c);
    return 0.2126 * srgbToLinear(rgb.r / 255) + 0.7152 * srgbToLinear(rgb.g / 255) + 0.0722 * srgbToLinear(rgb.b / 255);
  }

  /**
   * WCAG 2.x 对比度 (L1 + 0.05) / (L2 + 0.05)，范围 1~21。
   * @param {string|object} a
   * @param {string|object} b
   */
  function contrastRatio(a, b) {
    const la = luminance(a);
    const lb = luminance(b);
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  }

  /** WCAG 2.x 阈值：正文 AA 4.5、大字 AA 3、正文 AAA 7、大字 AAA 4.5、图形与界面组件 3（1.4.11） */
  const WCAG = { aaNormal: 4.5, aaLarge: 3, aaaNormal: 7, aaaLarge: 4.5, ui: 3 };

  /** 各项是否通过。WCAG 规定不能四舍五入凑数，所以直接用原始比值比较。 */
  function wcagChecks(ratio) {
    const out = {};
    for (const k of Object.keys(WCAG)) out[k] = ratio >= WCAG[k];
    return out;
  }

  /** 显示用：向下截断到两位小数，避免「显示 4.50 却不通过」 */
  function formatRatio(ratio) {
    return (Math.floor(ratio * 100) / 100).toFixed(2) + ':1';
  }

  /**
   * 最接近的合格颜色：保持色相与彩度，只沿明度往深 / 浅两个方向找刚好达标的点，取 ΔE 更小的那个。
   * 两个方向都达不到时（例如中灰背景要求 7:1），返回对比最高的黑或白，并标记 reachable=false。
   * @param {string} fgHex 要调整的颜色
   * @param {string} bgHex 保持不变的颜色
   * @param {number} target 目标对比度
   * @returns {{hex:string, ratio:number, deltaE:number, changed:boolean, reachable:boolean, direction:string}}
   */
  function suggestContrast(fgHex, bgHex, target) {
    const fg = normalizeHex(fgHex);
    const bg = normalizeHex(bgHex);
    if (!fg || !bg) throw new Error('无效的颜色');
    const current = contrastRatio(fg, bg);
    if (current >= target)
      return { hex: fg, ratio: current, deltaE: 0, changed: false, reachable: true, direction: 'none' };
    const lch = hexToOklch(fg);
    const at = (L) => oklchToHex({ L, C: lch.C, h: lch.h });
    const candidates = [];
    for (const dir of [-1, 1]) {
      const steps = 120;
      let prev = lch.L;
      let range = null;
      for (let i = 1; i <= steps; i++) {
        const L = dir < 0 ? lch.L * (1 - i / steps) : lch.L + (1 - lch.L) * (i / steps);
        if (contrastRatio(at(L), bg) >= target) {
          range = [prev, L];
          break;
        }
        prev = L;
      }
      if (!range) continue;
      let [lo, hi] = range; // lo 不达标，hi 达标
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        if (contrastRatio(at(mid), bg) >= target) hi = mid;
        else lo = mid;
      }
      let hex = at(hi);
      // 8 位量化可能让结果刚好掉到阈值下面，再沿同方向挪一点点
      for (let g = 0; g < 60 && contrastRatio(hex, bg) < target; g++) {
        hi = clamp(hi + dir * 0.002, 0, 1);
        hex = at(hi);
      }
      const ratio = contrastRatio(hex, bg);
      if (ratio >= target) {
        candidates.push({ hex, ratio, deltaE: deltaE(fg, hex), direction: dir < 0 ? 'darker' : 'lighter' });
      }
    }
    if (!candidates.length) {
      const best = contrastRatio('#000000', bg) >= contrastRatio('#FFFFFF', bg) ? '#000000' : '#FFFFFF';
      return {
        hex: best,
        ratio: contrastRatio(best, bg),
        deltaE: deltaE(fg, best),
        changed: true,
        reachable: false,
        direction: best === '#000000' ? 'darker' : 'lighter'
      };
    }
    candidates.sort((a, b) => a.deltaE - b.deltaE);
    return Object.assign({}, candidates[0], { changed: true, reachable: true });
  }

  /** 背景上放白字还是深色字更清楚 */
  function bestTextColor(bg, light, dark) {
    const L = light || '#FFFFFF';
    const D = dark || '#111827';
    return contrastRatio(L, bg) >= contrastRatio(D, bg) ? L : D;
  }

  function formatRgb(c) {
    const rgb = toRgb(c);
    return 'rgb(' + Math.round(rgb.r) + ', ' + Math.round(rgb.g) + ', ' + Math.round(rgb.b) + ')';
  }

  function formatHsl(c) {
    const hsl = rgbToHsl(toRgb(c));
    return 'hsl(' + (Math.round(hsl.h) % 360) + ', ' + Math.round(hsl.s) + '%, ' + Math.round(hsl.l) + '%)';
  }

  function formatOklch(c) {
    const x = rgbToOklch(toRgb(c));
    return 'oklch(' + x.L.toFixed(3) + ' ' + x.C.toFixed(3) + ' ' + x.h.toFixed(1) + ')';
  }

  /** 解析用户输入的任意一种写法：HEX、rgb()、hsl() */
  function parseAny(input) {
    if (typeof input !== 'string') return null;
    const s = input.trim().toLowerCase();
    const hex = normalizeHex(s);
    if (hex) return hex;
    let m = /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/.exec(s);
    if (m) {
      const v = m.slice(1, 4).map(Number);
      if (v.every((x) => x <= 255)) return rgbToHex({ r: v[0], g: v[1], b: v[2] });
      return null;
    }
    m = /^hsla?\(\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/.exec(s);
    if (m) {
      const s2 = Number(m[2]);
      const l2 = Number(m[3]);
      if (s2 > 100 || l2 > 100) return null;
      return hslToHex({ h: Number(m[1]), s: s2, l: l2 });
    }
    return null;
  }

  return {
    parseHex,
    rgbToHex,
    normalizeHex,
    isHex,
    toRgb,
    rgbToHsl,
    hslToRgb,
    hexToHsl,
    hslToHex,
    srgbToLinear,
    linearToSrgb,
    rgbToOklab,
    oklabToRgb,
    rgbToOklch,
    oklchToOklab,
    oklchToHex,
    hexToOklch,
    inGamut,
    deltaE,
    mix,
    luminance,
    contrastRatio,
    WCAG,
    wcagChecks,
    formatRatio,
    suggestContrast,
    bestTextColor,
    formatRgb,
    formatHsl,
    formatOklch,
    parseAny
  };
});
