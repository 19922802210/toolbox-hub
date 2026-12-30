/* 品牌设计生成器 · 系统字体栈与文字排版（纯逻辑）
 * 只用系统字体，不加载任何网络字体。宽度测量可注入（浏览器里用 canvas 精确测量，Node 测试里用估算表）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else (root.BrandStudio = root.BrandStudio || {}).Fonts = factory(root.BrandStudio.Util);
})(typeof self !== 'undefined' ? self : this, function (Util) {
  'use strict';

  /**
   * 字体族。stack 按优先级排列：macOS / iOS → Windows → Linux / Android（思源、Noto）→ 通用族。
   * 圆体在 Windows（幼圆）与 macOS（圆体-简，需系统自带或用户安装）上才有，其他系统回退到黑体。
   */
  const FAMILIES = [
    {
      id: 'hei',
      zh: '黑体',
      en: 'Hei (CJK sans)',
      cjk: true,
      stack: [
        'PingFang SC',
        'Hiragino Sans GB',
        'Microsoft YaHei',
        'Noto Sans SC',
        'Source Han Sans SC',
        'Noto Sans CJK SC',
        'WenQuanYi Micro Hei',
        'sans-serif'
      ]
    },
    {
      id: 'song',
      zh: '宋体',
      en: 'Song (CJK serif)',
      cjk: true,
      stack: ['Songti SC', 'STSong', 'SimSun', 'Noto Serif SC', 'Source Han Serif SC', 'Noto Serif CJK SC', 'serif']
    },
    {
      id: 'yuan',
      zh: '圆体',
      en: 'Yuan (CJK rounded)',
      cjk: true,
      stack: [
        'Yuanti SC',
        'YouYuan',
        'Hiragino Maru Gothic ProN',
        'Arial Rounded MT Bold',
        'PingFang SC',
        'Microsoft YaHei',
        'Noto Sans SC',
        'sans-serif'
      ]
    },
    {
      id: 'kai',
      zh: '楷体',
      en: 'Kai (CJK brush)',
      cjk: true,
      stack: ['Kaiti SC', 'STKaiti', 'KaiTi', 'BiauKai', 'Noto Serif SC', 'serif']
    },
    {
      id: 'sans',
      zh: '西文无衬线',
      en: 'Sans-serif',
      cjk: false,
      stack: [
        'system-ui',
        '-apple-system',
        'Segoe UI',
        'Roboto',
        'Helvetica Neue',
        'Arial',
        'Noto Sans',
        'PingFang SC',
        'Microsoft YaHei',
        'sans-serif'
      ]
    },
    {
      id: 'serif',
      zh: '西文衬线',
      en: 'Serif',
      cjk: false,
      stack: ['Georgia', 'Times New Roman', 'Times', 'Noto Serif', 'Songti SC', 'SimSun', 'serif']
    },
    {
      id: 'geometric',
      zh: '几何无衬线',
      en: 'Geometric sans',
      cjk: false,
      stack: [
        'Avenir Next',
        'Avenir',
        'Century Gothic',
        'Futura',
        'Trebuchet MS',
        'PingFang SC',
        'Microsoft YaHei',
        'sans-serif'
      ]
    },
    {
      id: 'mono',
      zh: '等宽',
      en: 'Monospace',
      cjk: false,
      stack: ['ui-monospace', 'SF Mono', 'Menlo', 'Consolas', 'Liberation Mono', 'monospace']
    }
  ];

  const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];
  const ASCENT = 0.88; // 基线到 em 框顶部的比例（CJK 字体常见值）
  const GENERIC = new Set([
    'serif',
    'sans-serif',
    'monospace',
    'cursive',
    'fantasy',
    'system-ui',
    'ui-serif',
    'ui-sans-serif',
    'ui-monospace',
    'ui-rounded',
    '-apple-system'
  ]);

  const byId = {};
  FAMILIES.forEach((f) => (byId[f.id] = f));

  function getFamily(id) {
    return byId[id] || byId.hei;
  }

  /** CSS / SVG 用的 font-family 字符串：族名加引号，通用族不加 */
  function stackCss(id) {
    return getFamily(id)
      .stack.map((n) => (GENERIC.has(n) ? n : "'" + n + "'"))
      .join(', ');
  }

  /** canvas 2D 的 font 简写 */
  function cssFont(style) {
    return (style.weight || 400) + ' ' + (style.size || 16) + 'px ' + stackCss(style.family);
  }

  /** 估算单个字符宽度（em）。只在没有浏览器测量时使用（Node 测试、首次渲染前）。 */
  function charWidthEm(ch, familyId) {
    if (Util.isCjk(ch)) return 1;
    if (familyId === 'mono') return 0.6;
    if (ch === ' ') return 0.28;
    if ("iljI.,:;!|'`".includes(ch)) return 0.28;
    if ('frt()[]{}"/\\-'.includes(ch)) return 0.36;
    if ('mwMW@%'.includes(ch)) return 0.86;
    if (/[A-Z]/.test(ch)) return 0.66;
    if (/[0-9]/.test(ch)) return 0.56;
    if (/[a-z]/.test(ch)) return 0.54;
    return 0.6;
  }

  /**
   * 估算测量函数：与浏览器测量函数同签名。
   * @param {string} text
   * @param {{family:string,size:number,weight:number}} style
   * @returns {number} 不含字距的宽度（px）
   */
  function estimateWidth(text, style) {
    const size = style.size || 16;
    const bold = 1 + Math.max(0, (style.weight || 400) - 400) / 3000;
    let w = 0;
    for (const ch of String(text)) {
      const em = charWidthEm(ch, style.family);
      w += Util.isCjk(ch) ? em : em * bold;
    }
    return w * size;
  }

  function charCount(s) {
    return Array.from(String(s)).length;
  }

  /**
   * 多行文字排版：返回每行宽度与整体尺寸。
   * 约定：字距加在每个字符之后（Chrome / Firefox 的 SVG 行为），可见宽度不含最后一个字距。
   * @param {object} t 元素的 text 属性 {content,family,size,weight,letterSpacing,lineHeight}
   * @param {Function} [measure] 测量函数，缺省用估算
   */
  function layoutText(t, measure) {
    const m = measure || estimateWidth;
    const lines = String(t.content === undefined ? '' : t.content).split('\n');
    const size = t.size;
    const ls = t.letterSpacing || 0;
    const style = { family: t.family, size, weight: t.weight };
    const widths = lines.map((ln) => {
      const n = charCount(ln);
      if (!n) return 0;
      return Math.max(0, m(ln, style) + ls * (n - 1));
    });
    const w = Math.max(size * 0.5, ...widths);
    const h = Math.max(1, lines.length) * size * t.lineHeight;
    return { lines, widths, w, h, lineHeightPx: size * t.lineHeight };
  }

  /** 第 i 行的基线 y（行框内垂直居中 em 框） */
  function baselineY(top, t, i) {
    return top + (i * t.lineHeight + (t.lineHeight - 1) / 2 + ASCENT) * t.size;
  }

  /**
   * text-anchor 的 x。字距在最后一个字符后也会占位，居中 / 右对齐时补偿回来，保证可见字形对齐包围盒。
   */
  function anchorX(box, t) {
    const ls = t.letterSpacing || 0;
    if (t.align === 'center') return box.x + box.w / 2 + ls / 2;
    if (t.align === 'right') return box.x + box.w + ls;
    return box.x;
  }

  function anchorName(align) {
    return align === 'center' ? 'middle' : align === 'right' ? 'end' : 'start';
  }

  return {
    FAMILIES,
    WEIGHTS,
    ASCENT,
    getFamily,
    stackCss,
    cssFont,
    estimateWidth,
    charCount,
    layoutText,
    baselineY,
    anchorX,
    anchorName
  };
});
