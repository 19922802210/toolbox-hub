/* 品牌设计生成器 · 一键生成（纯本地规则 + 种子随机，不调用任何 AI 或网络接口）
 * 输入品牌名、行业、风格关键词和种子 → 按规则挑版式、图标、字体、配色 → 6 个候选方案。
 * 同样的输入 + 同样的种子，结果完全相同（测试会校验）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./util.js'),
      require('./color.js'),
      require('./palette.js'),
      require('./icons.js'),
      require('./templates.js')
    );
  } else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.Generator = factory(BS.Util, BS.Color, BS.Palette, BS.Icons, BS.Templates);
  }
})(typeof self !== 'undefined' ? self : this, function (Util, Color, Palette, Icons, Templates) {
  'use strict';

  /** 行业：候选图标标签、色相范围（OKLCH 色相，度） */
  const INDUSTRIES = [
    { id: 'general', zh: '通用', en: 'General', tags: ['general', 'quality', 'symbol'], hues: [[0, 360]] },
    {
      id: 'food',
      zh: '餐饮美食',
      en: 'Food & dining',
      tags: ['food', 'restaurant', 'catering', 'bbq'],
      hues: [[20, 70]]
    },
    {
      id: 'cafe',
      zh: '咖啡茶饮',
      en: 'Café & tea',
      tags: ['cafe', 'drink', 'tea'],
      hues: [
        [40, 75],
        [130, 160]
      ]
    },
    {
      id: 'retail',
      zh: '零售小店',
      en: 'Retail shop',
      tags: ['retail', 'shop', 'mall', 'supermarket'],
      hues: [[0, 360]]
    },
    {
      id: 'property',
      zh: '物业地产',
      en: 'Property',
      tags: ['property', 'realestate', 'home', 'security'],
      hues: [[180, 260]]
    },
    {
      id: 'tech',
      zh: '科技互联网',
      en: 'Technology',
      tags: ['tech', 'software', 'startup', 'app'],
      hues: [[230, 300]]
    },
    {
      id: 'education',
      zh: '教育培训',
      en: 'Education',
      tags: ['education', 'library', 'idea', 'kids'],
      hues: [
        [200, 260],
        [60, 90]
      ]
    },
    {
      id: 'beauty',
      zh: '美业时尚',
      en: 'Beauty & fashion',
      tags: ['beauty', 'salon', 'fashion', 'florist'],
      hues: [
        [330, 360],
        [0, 20],
        [290, 330]
      ]
    },
    {
      id: 'health',
      zh: '健康医疗',
      en: 'Health care',
      tags: ['health', 'clinic', 'medical', 'care'],
      hues: [[150, 200]]
    },
    {
      id: 'auto',
      zh: '汽车服务',
      en: 'Auto service',
      tags: ['auto', 'repair', 'transport', 'parking'],
      hues: [
        [20, 35],
        [230, 260]
      ]
    },
    {
      id: 'nature',
      zh: '农业花艺',
      en: 'Farm & garden',
      tags: ['nature', 'garden', 'agriculture', 'florist', 'eco'],
      hues: [[110, 160]]
    },
    {
      id: 'studio',
      zh: '文创工作室',
      en: 'Creative studio',
      tags: ['studio', 'art', 'design', 'photo', 'writing'],
      hues: [[0, 360]]
    },
    {
      id: 'community',
      zh: '社团组织',
      en: 'Club & community',
      tags: ['community', 'club', 'social', 'music'],
      hues: [[0, 360]]
    },
    {
      id: 'travel',
      zh: '旅行户外',
      en: 'Travel & outdoor',
      tags: ['travel', 'outdoor', 'sport', 'marine'],
      hues: [
        [180, 240],
        [60, 100]
      ]
    },
    {
      id: 'pet',
      zh: '宠物服务',
      en: 'Pet care',
      tags: ['pet', 'vet', 'animal'],
      hues: [
        [40, 80],
        [180, 220]
      ]
    }
  ];

  /** 风格：同义词、字体与字重、版式权重、配色方案、彩度 / 明度范围 */
  const STYLES = [
    {
      id: 'minimal',
      zh: '简约',
      en: 'Minimal',
      words: ['简约', '极简', '简洁', 'minimal', 'simple', 'clean'],
      fonts: ['hei', 'sans', 'geometric'],
      weights: [500, 600],
      layouts: { wordmark: 3, outline: 3, horizontal: 2, stacked: 2, monogram: 1 },
      schemes: ['mono', 'analogous'],
      chroma: [0.04, 0.12],
      light: [0.4, 0.6]
    },
    {
      id: 'modern',
      zh: '现代',
      en: 'Modern',
      words: ['现代', '时尚', '潮流', 'modern', 'trendy', 'fresh'],
      fonts: ['hei', 'geometric', 'sans'],
      weights: [700, 800],
      layouts: { horizontal: 3, appicon: 3, monogram: 2, pill: 2, wordmark: 2 },
      schemes: ['complementary', 'split', 'analogous'],
      chroma: [0.12, 0.2],
      light: [0.5, 0.66]
    },
    {
      id: 'playful',
      zh: '活泼',
      en: 'Playful',
      words: ['活泼', '可爱', '童趣', '有趣', '年轻', 'playful', 'cute', 'fun', 'young', 'kids'],
      fonts: ['yuan'],
      weights: [700, 800],
      layouts: { badge: 3, pill: 3, stacked: 2, appicon: 2 },
      schemes: ['triadic', 'split', 'complementary'],
      chroma: [0.14, 0.2],
      light: [0.6, 0.74]
    },
    {
      id: 'professional',
      zh: '稳重',
      en: 'Professional',
      words: ['稳重', '专业', '可靠', '商务', '大气', 'professional', 'business', 'trust', 'corporate'],
      fonts: ['hei', 'sans', 'serif'],
      weights: [600, 700],
      layouts: { horizontal: 3, shield: 3, wordmark: 2, stacked: 1 },
      schemes: ['analogous', 'mono', 'complementary'],
      chroma: [0.06, 0.14],
      light: [0.35, 0.52]
    },
    {
      id: 'retro',
      zh: '复古',
      en: 'Retro',
      words: ['复古', '怀旧', '经典', '手作', 'retro', 'vintage', 'classic', 'handmade'],
      fonts: ['song', 'serif', 'kai'],
      weights: [700, 800],
      layouts: { seal: 3, badge: 3, outline: 2, stacked: 1 },
      schemes: ['complementary', 'analogous'],
      chroma: [0.06, 0.12],
      light: [0.4, 0.58]
    },
    {
      id: 'tech',
      zh: '科技',
      en: 'Tech',
      words: ['科技', '未来', '智能', '数字', 'tech', 'future', 'smart', 'digital'],
      fonts: ['geometric', 'sans', 'mono'],
      weights: [600, 700],
      layouts: { appicon: 3, horizontal: 3, monogram: 2, wordmark: 1 },
      schemes: ['analogous', 'split'],
      chroma: [0.14, 0.2],
      light: [0.5, 0.64],
      hues: [[230, 310]]
    },
    {
      id: 'natural',
      zh: '自然',
      en: 'Natural',
      words: ['自然', '清新', '有机', '绿色', '环保', 'natural', 'organic', 'green', 'eco'],
      fonts: ['song', 'yuan', 'hei'],
      weights: [500, 600, 700],
      layouts: { stacked: 3, badge: 2, seal: 2, horizontal: 2 },
      schemes: ['analogous', 'mono'],
      chroma: [0.08, 0.15],
      light: [0.5, 0.66],
      hues: [[100, 170]]
    },
    {
      id: 'luxury',
      zh: '高端',
      en: 'Luxury',
      words: ['高端', '奢华', '典雅', '精致', '轻奢', 'luxury', 'premium', 'elegant'],
      fonts: ['song', 'serif'],
      weights: [400, 500, 600],
      layouts: { wordmark: 3, monogram: 3, outline: 2, seal: 1 },
      schemes: ['mono', 'complementary'],
      chroma: [0.03, 0.09],
      light: [0.28, 0.45],
      hues: [
        [40, 80],
        [260, 300],
        [0, 20]
      ]
    },
    {
      id: 'traditional',
      zh: '国风',
      en: 'Traditional',
      words: ['国风', '传统', '中式', '古风', '老字号', 'traditional', 'chinese', 'heritage'],
      fonts: ['kai', 'song'],
      weights: [600, 700, 800],
      layouts: { seal: 4, stacked: 2, outline: 2, badge: 1 },
      schemes: ['mono', 'complementary'],
      chroma: [0.1, 0.18],
      light: [0.4, 0.55],
      hues: [
        [20, 35],
        [150, 170],
        [240, 260]
      ]
    },
    {
      id: 'warm',
      zh: '温暖',
      en: 'Warm',
      words: ['温暖', '温馨', '亲切', 'warm', 'cozy', 'friendly'],
      fonts: ['yuan', 'hei'],
      weights: [600, 700],
      layouts: { badge: 2, stacked: 2, horizontal: 2, pill: 2 },
      schemes: ['analogous', 'complementary'],
      chroma: [0.1, 0.17],
      light: [0.55, 0.7],
      hues: [[20, 80]]
    }
  ];

  const DEFAULT_LAYOUTS = {
    badge: 2,
    wordmark: 2,
    horizontal: 2,
    seal: 1,
    monogram: 1,
    shield: 1,
    stacked: 2,
    pill: 1,
    appicon: 1,
    outline: 1
  };

  /**
   * 从自由文本里识别风格关键词（中英文同义词）；也接受直接给出的风格 id 数组。
   * @param {string|string[]} input
   * @returns {string[]} 风格 id
   */
  function parseKeywords(input) {
    const list = Array.isArray(input) ? input : String(input || '').split(/[\s,，、;；/|]+/);
    const out = [];
    for (const raw of list) {
      const w = String(raw).trim().toLowerCase();
      if (!w) continue;
      for (const s of STYLES) {
        if (
          (s.id === w || s.words.some((x) => w.includes(x.toLowerCase()) || x.toLowerCase() === w)) &&
          !out.includes(s.id)
        )
          out.push(s.id);
      }
    }
    return out;
  }

  function mergeWeights(styles) {
    const w = {};
    if (!styles.length) return Object.assign({}, DEFAULT_LAYOUTS);
    for (const s of styles) for (const k of Object.keys(s.layouts)) w[k] = (w[k] || 0) + s.layouts[k];
    // 其他版式给一点点权重，保证候选够多样
    for (const k of Object.keys(DEFAULT_LAYOUTS)) if (!w[k]) w[k] = 0.3;
    return w;
  }

  /**
   * 生成候选方案。
   * @param {{name:string, slogan?:string, industry?:string, keywords?:string|string[], seed?:number, lang?:string, count?:number, measure?:Function}} input
   * @returns {{id:string, layout:string, icon:string, font:string, weight:number, scheme:string, base:string, palette:object, doc:object}[]}
   */
  function generate(input) {
    const name = String(input.name || '').trim() || (input.lang === 'en' ? 'Sample Brand' : '示例品牌');
    const industry = INDUSTRIES.find((x) => x.id === input.industry) || INDUSTRIES[0];
    const styleIds = parseKeywords(input.keywords || []);
    const styles = styleIds.map((id) => STYLES.find((s) => s.id === id));
    const seed = Number.isFinite(input.seed) ? Math.floor(input.seed) : 1;
    const count = Math.max(1, Math.min(12, input.count || 6));
    const rng = Util.createRng(['gen', name, industry.id, styleIds.join('+'), seed].join('|'));

    // 版式：按权重不放回抽取，尽量互不相同
    const weights = mergeWeights(styles);
    const layouts = [];
    const pool = Object.assign({}, weights);
    while (layouts.length < count) {
      if (!Object.keys(pool).some((k) => pool[k] > 0)) Object.assign(pool, weights);
      const k = rng.weighted(pool);
      layouts.push(k);
      pool[k] = 0;
    }

    // 图标：行业图标优先，不够时补通用图标；每个候选尽量不同
    let icons = Icons.byTags(industry.tags);
    if (icons.length < 3) icons = icons.concat(Icons.byTags(['quality', 'symbol', 'general', 'design']));
    icons = rng.shuffle(Array.from(new Set(icons)));
    const fonts = styles.length
      ? Array.from(new Set([].concat(...styles.map((s) => s.fonts))))
      : ['hei', 'yuan', 'song', 'geometric'];
    const weightsList = styles.length
      ? Array.from(new Set([].concat(...styles.map((s) => s.weights))))
      : [600, 700, 800];
    const schemes = styles.length ? Array.from(new Set([].concat(...styles.map((s) => s.schemes)))) : Palette.SCHEMES;
    const chroma = styles.length
      ? [Math.min(...styles.map((s) => s.chroma[0])), Math.max(...styles.map((s) => s.chroma[1]))]
      : [0.09, 0.18];
    const light = styles.length
      ? [Math.min(...styles.map((s) => s.light[0])), Math.max(...styles.map((s) => s.light[1]))]
      : [0.45, 0.66];
    const styleHues = [].concat(...styles.filter((s) => s.hues).map((s) => s.hues));
    const hueRanges = styleHues.length && industry.id === 'general' ? styleHues : industry.hues;

    const out = [];
    for (let i = 0; i < count; i++) {
      const layout = layouts[i];
      const icon = icons[i % icons.length];
      const font = rng.pick(fonts);
      const weight = rng.pick(weightsList);
      const scheme = rng.pick(schemes);
      const range = rng.pick(hueRanges);
      const h = rng.range(range[0], range[1]);
      const base = Color.oklchToHex({ L: rng.range(light[0], light[1]), C: rng.range(chroma[0], chroma[1]), h });
      const palette = Palette.createPalette({ base, scheme, seed: 0, lang: input.lang });
      const doc = Templates.build(layout, {
        name,
        slogan: input.slogan || '',
        icon,
        font,
        weight,
        palette,
        lang: input.lang,
        variant: rng.int(0, 1),
        measure: input.measure
      });
      out.push({ id: 'c' + (i + 1), layout, icon, font, weight, scheme, base, palette, doc });
    }
    return out;
  }

  return { INDUSTRIES, STYLES, parseKeywords, generate };
});
