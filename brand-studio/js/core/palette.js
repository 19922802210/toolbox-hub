/* 品牌设计生成器 · 品牌色卡（纯逻辑）
 * 配色方案（互补 / 类似 / 三角 / 分裂互补 / 单色）、50~900 明度梯度、锁定后重新生成、
 * 以及 CSS 变量、Design Tokens JSON、Tailwind 片段、色卡 SVG 的导出。
 * 配色在 OKLCH 里做：转色相时感知亮度基本不变，比 HSL 稳定。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./util.js'), require('./color.js'), require('./fonts.js'));
  } else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.Palette = factory(BS.Util, BS.Color, BS.Fonts);
  }
})(typeof self !== 'undefined' ? self : this, function (Util, Color, Fonts) {
  'use strict';

  const { clamp, fmt, escapeXml } = Util;

  const SCHEMES = ['complementary', 'analogous', 'triadic', 'split', 'mono'];
  const CORE_ROLES = ['primary', 'secondary', 'accent', 'neutral'];
  const RAMP_STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
  /** 各档目标明度（OKLab L），接近常见 UI 色板的分布 */
  const RAMP_L = {
    50: 0.975,
    100: 0.94,
    200: 0.885,
    300: 0.81,
    400: 0.715,
    500: 0.63,
    600: 0.55,
    700: 0.47,
    800: 0.39,
    900: 0.31
  };
  const L_LIGHT = RAMP_L[50];
  const L_DARK = RAMP_L[900];
  const MAX_COLORS = 8;

  /** 明度往空间更大的一侧移动 d（保持在 0.22~0.93 之间） */
  function shiftL(L0, d) {
    const up = L0 + d;
    const down = L0 - d;
    if (up <= 0.93 && (L0 < 0.6 || down < 0.22)) return up;
    return clamp(down, 0.22, 0.93);
  }

  /**
   * 由主色推导其余三色。seed = 0 时没有随机扰动（标准方案），其他种子在色相 ±10°、明度 ±0.05、彩度 ±15% 内扰动。
   * @param {string} baseHex
   * @param {string} scheme
   * @param {number} [seed=0]
   * @returns {{secondary:string, accent:string, neutral:string}}
   */
  function deriveColors(baseHex, scheme, seed) {
    const base = Color.hexToOklch(baseHex);
    const rng = seed ? Util.createRng('palette:' + scheme + ':' + seed) : null;
    const jit = (amt) => (rng ? rng.range(-amt, amt) : 0);
    const L0 = base.L;
    const C0 = base.C;
    const H0 = base.h;
    let sec;
    let acc;
    switch (scheme) {
      case 'complementary':
        sec = { L: shiftL(L0, 0.16), C: C0 * 0.85, h: H0 };
        acc = { L: L0, C: C0, h: H0 + 180 };
        break;
      case 'triadic':
        sec = { L: L0, C: C0, h: H0 + 120 };
        acc = { L: L0, C: C0, h: H0 + 240 };
        break;
      case 'split':
        sec = { L: L0, C: C0, h: H0 + 150 };
        acc = { L: L0, C: C0, h: H0 + 210 };
        break;
      case 'mono': {
        const dir = L0 < 0.6 ? 1 : -1;
        sec = { L: clamp(L0 + dir * 0.2, 0.22, 0.95), C: C0 * 0.75, h: H0 };
        acc = { L: clamp(L0 - dir * 0.16, 0.22, 0.95), C: C0 * 0.55, h: H0 };
        break;
      }
      case 'analogous':
      default:
        sec = { L: L0, C: C0, h: H0 + 30 };
        acc = { L: L0, C: C0, h: H0 - 30 };
    }
    const neutral = { L: 0.42, C: Math.min(0.025, C0 * 0.2), h: H0 };
    const vary = (c, hueAmt) => ({
      L: clamp(c.L + jit(0.05), 0.18, 0.96),
      C: Math.max(0, c.C * (1 + jit(0.15))),
      h: c.h + jit(hueAmt)
    });
    return {
      secondary: Color.oklchToHex(vary(sec, 10)),
      accent: Color.oklchToHex(vary(acc, 10)),
      neutral: Color.oklchToHex(vary(neutral, 4))
    };
  }

  /**
   * 明度梯度 50~900。主色落在明度最接近的那一档（原样保留），两侧分段线性插值到两端，彩度向浅色端收敛。
   * 最后按 sRGB 色域降彩度，保证每一档都是合法颜色，且明度严格单调。
   * @param {string} hex
   * @returns {{step:number, hex:string, anchor:boolean}[]}
   */
  function ramp(hex) {
    const base = Color.normalizeHex(hex);
    const lch = Color.hexToOklch(base);
    const anchor = anchorStep(base);
    const Ta = RAMP_L[anchor];
    return RAMP_STEPS.map((step) => {
      if (step === anchor) return { step, hex: base, anchor: true };
      const T = RAMP_L[step];
      let L;
      let C;
      if (T > Ta) {
        // 比主色浅：从主色线性插到 L_LIGHT
        const top = Math.max(L_LIGHT, lch.L);
        L = lch.L + ((T - Ta) * (top - lch.L)) / Math.max(1e-6, L_LIGHT - Ta);
        const t = (L - lch.L) / Math.max(1e-6, top - lch.L);
        C = lch.C * (1 - 0.6 * Math.pow(t, 1.25));
      } else {
        const bottom = Math.min(L_DARK, lch.L);
        L = lch.L - ((Ta - T) * (lch.L - bottom)) / Math.max(1e-6, Ta - L_DARK);
        const t = (lch.L - L) / Math.max(1e-6, lch.L - bottom);
        C = lch.C * (1 - 0.25 * t);
      }
      return { step, hex: Color.oklchToHex({ L, C, h: lch.h }), anchor: false };
    });
  }

  /** 主色在梯度里的位置（明度最接近的一档） */
  function anchorStep(hex) {
    const L = Color.hexToOklch(hex).L;
    let best = RAMP_STEPS[0];
    for (const s of RAMP_STEPS) if (Math.abs(RAMP_L[s] - L) < Math.abs(RAMP_L[best] - L)) best = s;
    return best;
  }

  function defaultNames(lang) {
    return lang === 'en'
      ? { primary: 'Primary', secondary: 'Secondary', accent: 'Accent', neutral: 'Neutral' }
      : { primary: '主色', secondary: '辅助色', accent: '点缀色', neutral: '中性色' };
  }

  /**
   * 新建色卡
   * @param {{base:string, scheme?:string, seed?:number, lang?:string}} opts
   */
  function createPalette(opts) {
    const base = Color.normalizeHex(opts.base) || '#2F6BFF';
    const scheme = SCHEMES.includes(opts.scheme) ? opts.scheme : 'analogous';
    const seed = opts.seed || 0;
    const names = defaultNames(opts.lang);
    const d = deriveColors(base, scheme, seed);
    return {
      base,
      scheme,
      seed,
      colors: [
        { id: 'primary', role: 'primary', name: names.primary, hex: base, locked: false },
        { id: 'secondary', role: 'secondary', name: names.secondary, hex: d.secondary, locked: false },
        { id: 'accent', role: 'accent', name: names.accent, hex: d.accent, locked: false },
        { id: 'neutral', role: 'neutral', name: names.neutral, hex: d.neutral, locked: false }
      ]
    };
  }

  /**
   * 重新生成：未锁定的核心颜色按新的主色 / 方案 / 种子重算；锁定色和自定义色保持不变。
   * 主色锁定时 base 不会被改动。
   * @param {object} palette
   * @param {{base?:string, scheme?:string, seed?:number}} changes
   * @returns {object} 新色卡（不修改原对象）
   */
  function regenerate(palette, changes) {
    const p = Util.deepClone(palette);
    const primary = p.colors.find((c) => c.id === 'primary');
    if (changes.scheme && SCHEMES.includes(changes.scheme)) p.scheme = changes.scheme;
    if (typeof changes.seed === 'number') p.seed = changes.seed;
    if (changes.base && !(primary && primary.locked)) {
      const hex = Color.normalizeHex(changes.base);
      if (hex) p.base = hex;
    }
    if (primary) primary.hex = p.base;
    const d = deriveColors(p.base, p.scheme, p.seed);
    for (const c of p.colors) {
      if (c.locked || c.role === 'custom' || c.role === 'primary') continue;
      if (d[c.role]) c.hex = d[c.role];
    }
    return p;
  }

  /**
   * 手动设置某个颜色。改主色等于换 base 并重算未锁定色；改其他颜色会自动锁定，避免下次重新生成被覆盖。
   */
  function setColor(palette, id, hex) {
    const v = Color.normalizeHex(hex);
    if (!v) return palette;
    const c = palette.colors.find((x) => x.id === id);
    if (!c) return palette;
    if (c.role === 'primary') {
      const wasLocked = c.locked;
      const tmp = Util.deepClone(palette);
      tmp.colors.find((x) => x.id === id).locked = false;
      const out = regenerate(tmp, { base: v });
      out.colors.find((x) => x.id === id).locked = wasLocked;
      return out;
    }
    const p = Util.deepClone(palette);
    const t = p.colors.find((x) => x.id === id);
    t.hex = v;
    t.locked = true;
    return p;
  }

  function addCustomColor(palette, hex, name) {
    if (palette.colors.length >= MAX_COLORS) return palette;
    const p = Util.deepClone(palette);
    let n = 1;
    while (p.colors.some((c) => c.id === 'custom-' + n)) n++;
    p.colors.push({
      id: 'custom-' + n,
      role: 'custom',
      name: name || 'Custom ' + n,
      hex: Color.normalizeHex(hex) || '#888888',
      locked: true
    });
    return p;
  }

  function removeColor(palette, id) {
    const p = Util.deepClone(palette);
    p.colors = p.colors.filter((c) => !(c.id === id && c.role === 'custom'));
    return p;
  }

  /** 取色：id 或 id-step（例如 primary-700），找不到返回 null */
  function resolveColor(palette, ref) {
    if (!ref) return null;
    const direct = palette.colors.find((c) => c.id === ref);
    if (direct) return direct.hex;
    const m = /^(.+)-(\d{2,3})$/.exec(ref);
    if (m) {
      const c = palette.colors.find((x) => x.id === m[1]);
      if (c) {
        const r = ramp(c.hex).find((s) => s.step === Number(m[2]));
        if (r) return r.hex;
      }
    }
    return Color.normalizeHex(ref);
  }

  /** 每个颜色上放白字 / 深色字的对比度 */
  function textOnColors(palette) {
    return palette.colors.map((c) => {
      const white = Color.contrastRatio('#FFFFFF', c.hex);
      const dark = Color.contrastRatio('#111827', c.hex);
      return { id: c.id, hex: c.hex, white, dark, best: white >= dark ? '#FFFFFF' : '#111827' };
    });
  }

  function slug(id) {
    return (
      String(id)
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'color'
    );
  }

  /** 品牌字体（来自 Logo 用到的字体族）→ 字体栈数组 */
  function fontStackArray(familyId) {
    return Fonts.getFamily(familyId).stack.slice();
  }

  /**
   * CSS 变量
   * @param {object} palette
   * @param {{title?:string, prefix?:string, fonts?:string[]}} [opts]
   */
  function exportCss(palette, opts) {
    const o = opts || {};
    const prefix = o.prefix || 'brand';
    const lines = ['/* ' + sanitizeComment(o.title || 'Brand colors') + ' */', ':root {'];
    for (const c of palette.colors) {
      const name = '--' + prefix + '-' + slug(c.id);
      lines.push('  ' + name + ': ' + c.hex + '; /* ' + sanitizeComment(c.name) + ' */');
      for (const r of ramp(c.hex)) lines.push('  ' + name + '-' + r.step + ': ' + r.hex + ';');
    }
    (o.fonts || []).forEach((f, i) => {
      lines.push('  --' + prefix + '-font-' + (i === 0 ? 'heading' : 'body') + ': ' + Fonts.stackCss(f) + ';');
    });
    lines.push('}', '');
    return lines.join('\n');
  }

  function sanitizeComment(s) {
    return String(s)
      .replace(/\*\//g, '* /')
      .replace(/[\r\n]+/g, ' ');
  }

  function dtcgColor(hex) {
    const rgb = Color.parseHex(hex);
    const r4 = (v) => Math.round((v / 255) * 10000) / 10000;
    return { colorSpace: 'srgb', components: [r4(rgb.r), r4(rgb.g), r4(rgb.b)], hex: hex.toLowerCase() };
  }

  /**
   * Design Tokens JSON（W3C Design Tokens Community Group 2025.10 格式：颜色值为 {colorSpace, components, hex}）
   * @param {object} palette
   * @param {{title?:string, fonts?:string[]}} [opts]
   * @returns {object}
   */
  function exportTokens(palette, opts) {
    const o = opts || {};
    const color = { $type: 'color' };
    for (const c of palette.colors) {
      const group = { $description: String(c.name), base: { $value: dtcgColor(c.hex) } };
      for (const r of ramp(c.hex)) group[String(r.step)] = { $value: dtcgColor(r.hex) };
      color[slug(c.id)] = group;
    }
    const out = { $description: String(o.title || 'Brand tokens'), color };
    if (o.fonts && o.fonts.length) {
      out.font = { $type: 'fontFamily' };
      o.fonts.forEach((f, i) => {
        out.font[i === 0 ? 'heading' : 'body'] = { $value: fontStackArray(f) };
      });
    }
    return out;
  }

  /**
   * Tailwind 片段。version 3：tailwind.config.js 的 theme.extend；version 4：CSS 里的 @theme。
   */
  function exportTailwind(palette, opts) {
    const o = opts || {};
    const fonts = o.fonts || [];
    if (o.version === 4) {
      const lines = [
        '/* ' + sanitizeComment(o.title || 'Brand colors') + ' */',
        '/* Tailwind CSS v4: put this after @import "tailwindcss"; */',
        '@theme {'
      ];
      for (const c of palette.colors) {
        lines.push('  --color-' + slug(c.id) + ': ' + c.hex + ';');
        for (const r of ramp(c.hex)) lines.push('  --color-' + slug(c.id) + '-' + r.step + ': ' + r.hex + ';');
      }
      fonts.forEach((f, i) => lines.push('  --font-' + (i === 0 ? 'brand' : 'body') + ': ' + Fonts.stackCss(f) + ';'));
      lines.push('}', '');
      return lines.join('\n');
    }
    const q = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
    const lines = [
      '// ' + sanitizeComment(o.title || 'Brand colors'),
      '// Tailwind CSS v3: merge into tailwind.config.js',
      'module.exports = {',
      '  theme: {',
      '    extend: {',
      '      colors: {'
    ];
    palette.colors.forEach((c, i) => {
      lines.push('        ' + q(slug(c.id)) + ': {');
      lines.push('          DEFAULT: ' + q(c.hex) + ',');
      ramp(c.hex).forEach((r, j, arr) =>
        lines.push('          ' + r.step + ': ' + q(r.hex) + (j < arr.length - 1 ? ',' : ''))
      );
      lines.push('        }' + (i < palette.colors.length - 1 ? ',' : ''));
    });
    lines.push('      }' + (fonts.length ? ',' : ''));
    if (fonts.length) {
      lines.push('      fontFamily: {');
      fonts.forEach((f, i) => {
        const arr = fontStackArray(f).map(q).join(', ');
        lines.push('        ' + (i === 0 ? 'brand' : 'body') + ': [' + arr + ']' + (i < fonts.length - 1 ? ',' : ''));
      });
      lines.push('      }');
    }
    lines.push('    }', '  }', '};', '');
    return lines.join('\n');
  }

  /**
   * 色卡 SVG（PNG 也从它栅格化）：每个颜色一行——大色块、名称与 HEX / RGB / HSL、50~900 梯度条。
   * @param {object} palette
   * @param {{title:string, subtitle:string, footer:string}} labels 由界面按当前语言传入
   * @returns {{svg:string, width:number, height:number}}
   */
  function cardSvg(palette, labels) {
    const W = 1200;
    const PAD = 56;
    const ROW = 200;
    const TOP = 176;
    const n = palette.colors.length;
    const H = TOP + n * ROW + 40;
    const sans = escapeXml(Fonts.stackCss('hei'));
    const mono = escapeXml(Fonts.stackCss('mono'));
    const out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '">'
    );
    out.push('<title>' + escapeXml(labels.title) + '</title>');
    out.push('<rect width="' + W + '" height="' + H + '" fill="#FFFFFF"/>');
    out.push(
      '<text x="' +
        PAD +
        '" y="96" font-family="' +
        sans +
        '" font-size="40" font-weight="700" fill="#111827">' +
        escapeXml(labels.title) +
        '</text>'
    );
    out.push(
      '<text x="' +
        PAD +
        '" y="134" font-family="' +
        sans +
        '" font-size="18" fill="#6B7280">' +
        escapeXml(labels.subtitle) +
        '</text>'
    );
    palette.colors.forEach((c, i) => {
      const top = TOP + i * ROW;
      const on = Color.bestTextColor(c.hex);
      out.push(
        '<rect x="' +
          PAD +
          '" y="' +
          top +
          '" width="300" height="168" rx="20" fill="' +
          c.hex +
          '"' +
          (Color.contrastRatio(c.hex, '#FFFFFF') < 1.3 ? ' stroke="#E5E7EB" stroke-width="2"' : '') +
          '/>'
      );
      out.push(
        '<text x="' +
          (PAD + 24) +
          '" y="' +
          (top + 44) +
          '" font-family="' +
          sans +
          '" font-size="20" font-weight="700" fill="' +
          on +
          '">' +
          escapeXml(c.name) +
          '</text>'
      );
      out.push(
        '<text x="' +
          (PAD + 24) +
          '" y="' +
          (top + 146) +
          '" font-family="' +
          mono +
          '" font-size="20" fill="' +
          on +
          '">' +
          c.hex +
          '</text>'
      );
      const ix = 388;
      out.push(
        '<text x="' +
          ix +
          '" y="' +
          (top + 36) +
          '" font-family="' +
          sans +
          '" font-size="24" font-weight="700" fill="#111827">' +
          escapeXml(c.name) +
          '</text>'
      );
      out.push(
        '<text x="' +
          ix +
          '" y="' +
          (top + 72) +
          '" font-family="' +
          mono +
          '" font-size="17" fill="#374151">HEX ' +
          c.hex +
          '</text>'
      );
      out.push(
        '<text x="' +
          ix +
          '" y="' +
          (top + 102) +
          '" font-family="' +
          mono +
          '" font-size="17" fill="#374151">' +
          Color.formatRgb(c.hex).toUpperCase() +
          '</text>'
      );
      out.push(
        '<text x="' +
          ix +
          '" y="' +
          (top + 132) +
          '" font-family="' +
          mono +
          '" font-size="17" fill="#374151">' +
          Color.formatHsl(c.hex).toUpperCase() +
          '</text>'
      );
      const rx = 648;
      const cw = (W - PAD - rx) / RAMP_STEPS.length;
      ramp(c.hex).forEach((r, j) => {
        const x = rx + j * cw;
        out.push(
          '<rect x="' + fmt(x) + '" y="' + top + '" width="' + fmt(cw + 0.5) + '" height="168" fill="' + r.hex + '"/>'
        );
        out.push(
          '<text x="' +
            fmt(x + cw / 2) +
            '" y="' +
            (top + 156) +
            '" text-anchor="middle" font-family="' +
            mono +
            '" font-size="12" fill="' +
            Color.bestTextColor(r.hex) +
            '"' +
            (r.anchor ? ' font-weight="700"' : '') +
            '>' +
            (r.anchor ? '●' + r.step : r.step) +
            '</text>'
        );
      });
    });
    out.push(
      '<text x="' +
        PAD +
        '" y="' +
        (H - 22) +
        '" font-family="' +
        sans +
        '" font-size="14" fill="#9CA3AF">' +
        escapeXml(labels.footer) +
        '</text>'
    );
    out.push('</svg>');
    return { svg: out.join('\n') + '\n', width: W, height: H };
  }

  /**
   * 两版色卡之间的颜色对应表（同 id 的颜色及其 50~900 各档），用于「Logo 跟随色卡更新」。
   * @returns {Object<string,string>} 旧 HEX → 新 HEX（只含发生变化的）
   */
  function colorMap(before, after) {
    const map = {};
    for (const a of before.colors) {
      const b = after.colors.find((x) => x.id === a.id);
      if (!b || a.hex === b.hex) continue;
      map[a.hex] = b.hex;
      const ra = ramp(a.hex);
      const rb = ramp(b.hex);
      ra.forEach((r, i) => {
        if (!(r.hex in map)) map[r.hex] = rb[i].hex;
      });
    }
    return map;
  }

  /** 随机主色（种子可复现）：避开过灰、过暗、过亮 */
  function randomBase(seed) {
    const rng = Util.createRng('base:' + seed);
    return Color.oklchToHex({ L: rng.range(0.5, 0.72), C: rng.range(0.1, 0.19), h: rng.range(0, 360) });
  }

  return {
    SCHEMES,
    CORE_ROLES,
    RAMP_STEPS,
    RAMP_L,
    MAX_COLORS,
    deriveColors,
    ramp,
    anchorStep,
    defaultNames,
    createPalette,
    regenerate,
    setColor,
    addCustomColor,
    removeColor,
    resolveColor,
    textOnColors,
    slug,
    exportCss,
    exportTokens,
    exportTailwind,
    cardSvg,
    colorMap,
    randomBase
  };
});
