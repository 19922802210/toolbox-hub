/* 品牌设计生成器 · 版式与起步模板（纯逻辑）
 * 版式（layout）是参数化的构建函数：给定品牌名、标语、图标、字体、配色，排出一个完整的文档。
 * 起步模板 = 版式 + 一组固定参数；「一键生成」= 版式 + 按规则随机挑选的参数。两者共用这里的代码。
 * 模板里的品牌名一律是虚构的「示例××」。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./util.js'),
      require('./color.js'),
      require('./fonts.js'),
      require('./doc.js'),
      require('./palette.js'),
      require('./icons.js')
    );
  } else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.Templates = factory(BS.Util, BS.Color, BS.Fonts, BS.Doc, BS.Palette, BS.Icons);
  }
})(typeof self !== 'undefined' ? self : this, function (Util, Color, Fonts, Doc, Palette, Icons) {
  'use strict';

  const SIZES = {
    badge: [512, 512],
    wordmark: [1200, 400],
    horizontal: [1200, 400],
    seal: [512, 512],
    monogram: [512, 512],
    shield: [512, 512],
    stacked: [512, 512],
    pill: [1200, 400],
    appicon: [512, 512],
    outline: [512, 512]
  };
  const LAYOUT_IDS = Object.keys(SIZES);

  /** 色卡 → 版式用到的几种角色色 */
  function rolesFrom(palette) {
    const get = (id, def) => {
      const c = palette && palette.colors && palette.colors.find((x) => x.id === id);
      return c ? c.hex : def;
    };
    const neutral = get('neutral', '#4B5563');
    const nr = Palette.ramp(neutral);
    const step = (s) => nr.find((r) => r.step === s).hex;
    return {
      primary: get('primary', '#2F6BFF'),
      secondary: get('secondary', '#14B8A6'),
      accent: get('accent', '#F59E0B'),
      neutral,
      ink: step(800),
      muted: step(500),
      paper: step(50)
    };
  }

  /** 在给定最大宽度内，文字能用的最大字号（字距按 em 比例给出） */
  function fitSize(content, family, weight, lsEm, maxW, maxSize, minSize, measure) {
    const probe = Fonts.layoutText(
      { content, family, size: 100, weight, letterSpacing: lsEm * 100, lineHeight: 1.2 },
      measure
    ).w;
    const size = probe > 0 ? (maxW / probe) * 100 : maxSize;
    return Math.max(minSize, Math.floor(Math.min(maxSize, size)));
  }

  function addText(doc, ctx, o) {
    const size = o.size;
    const el = Doc.createElement(
      doc,
      'text',
      {
        name: o.name || (o.role ? ctx.n('role_' + o.role) : undefined),
        role: o.role,
        text: {
          content: o.content,
          family: o.family,
          size,
          weight: o.weight,
          letterSpacing: Util.round((o.ls || 0) * size, 2),
          lineHeight: o.lh || 1.2,
          align: o.align || 'center'
        },
        fill: { type: 'solid', color: o.color },
        opacity: o.opacity === undefined ? 1 : o.opacity
      },
      ctx
    );
    if (o.align === 'left') el.x = o.left;
    else el.x = o.cx - el.w / 2;
    el.y = o.cy - el.h / 2;
    if (o.role === 'slogan' && !String(o.content).trim()) el.hidden = true;
    doc.elements.push(el);
    return el;
  }

  function addShape(doc, ctx, type, props) {
    const el = Doc.createElement(doc, type, props, ctx);
    doc.elements.push(el);
    return el;
  }

  function addIcon(doc, ctx, id, place) {
    const el = Doc.createIcon(doc, id, place, ctx);
    doc.elements.push(el);
    return el;
  }

  /** 把全部内容整体平移到画布中央（axis：'both' / 'x' / 'y'） */
  function centerContent(doc, axis) {
    const b = Doc.boundsOf(doc.elements.filter((e) => !e.hidden));
    if (!b) return;
    const dx = axis === 'y' ? 0 : doc.width / 2 - (b.x + b.w / 2);
    const dy = axis === 'x' ? 0 : doc.height / 2 - (b.y + b.h / 2);
    doc.elements.forEach((e) => Doc.translate(e, dx, dy));
  }

  function textColorOnLight(c) {
    return Color.contrastRatio(c.primary, '#FFFFFF') >= 4.5 ? c.primary : c.ink;
  }

  const LAYOUTS = {
    /** 徽章：圆底 + 内圈 + 图标 + 品牌名 + 标语 */
    badge(p, doc, ctx, c) {
      const on = Color.bestTextColor(c.primary);
      addShape(doc, ctx, 'ellipse', {
        name: ctx.n('badgeBase'),
        x: 36,
        y: 36,
        w: 440,
        h: 440,
        fill: { type: 'solid', color: c.primary }
      });
      addShape(doc, ctx, 'ellipse', {
        name: ctx.n('ring'),
        x: 62,
        y: 62,
        w: 388,
        h: 388,
        fill: { type: 'none', color: on },
        stroke: { color: on, width: 4, dash: p.variant === 1 ? 'dashed' : 'solid' },
        opacity: 0.55
      });
      addIcon(doc, ctx, p.icon, { cx: 256, cy: 196, size: 136, color: on });
      const size = fitSize(p.name, p.font, p.weight, 0.02, 290, 60, 24, ctx.measure);
      addText(doc, ctx, {
        role: 'brand',
        content: p.name,
        family: p.font,
        weight: p.weight,
        size,
        ls: 0.02,
        color: on,
        cx: 256,
        cy: 322
      });
      addText(doc, ctx, {
        role: 'slogan',
        content: p.slogan,
        family: p.font,
        weight: 500,
        size: 21,
        ls: 0.12,
        color: on,
        cx: 256,
        cy: 372,
        opacity: 0.88
      });
    },
    /** 字标：大号品牌名 + 点缀色短条 + 标语 */
    wordmark(p, doc, ctx, c) {
      const size = fitSize(p.name, p.font, p.weight, 0.04, 940, 150, 40, ctx.measure);
      const name = addText(doc, ctx, {
        role: 'brand',
        content: p.name,
        family: p.font,
        weight: p.weight,
        size,
        ls: 0.04,
        color: textColorOnLight(c),
        cx: 600,
        cy: 170
      });
      const barY = name.y + name.h + 18;
      const barW = Math.min(220, Math.max(80, name.w * 0.28));
      addShape(doc, ctx, 'rect', {
        name: ctx.n('accentBar'),
        x: 600 - barW / 2,
        y: barY,
        w: barW,
        h: 12,
        radius: 6,
        fill: { type: 'solid', color: c.accent }
      });
      addText(doc, ctx, {
        role: 'slogan',
        content: p.slogan,
        family: p.font,
        weight: 500,
        size: 28,
        ls: 0.2,
        color: c.muted,
        cx: 600,
        cy: barY + 58
      });
      centerContent(doc, 'y');
    },
    /** 图形 + 文字横排：圆角方块里放图标，右侧品牌名与标语 */
    horizontal(p, doc, ctx, c) {
      const on = Color.bestTextColor(c.primary);
      addShape(doc, ctx, 'rect', {
        name: ctx.n('iconBase'),
        x: 0,
        y: 100,
        w: 200,
        h: 200,
        radius: p.variant === 1 ? 100 : 48,
        fill: { type: 'solid', color: c.primary }
      });
      addIcon(doc, ctx, p.icon, { cx: 100, cy: 200, size: 118, color: on });
      const size = fitSize(p.name, p.font, p.weight, 0.02, 680, 112, 36, ctx.measure);
      const hasSlogan = !!String(p.slogan || '').trim();
      addText(doc, ctx, {
        role: 'brand',
        content: p.name,
        family: p.font,
        weight: p.weight,
        size,
        ls: 0.02,
        color: textColorOnLight(c),
        align: 'left',
        left: 248,
        cy: hasSlogan ? 168 : 200
      });
      addText(doc, ctx, {
        role: 'slogan',
        content: p.slogan,
        family: p.font,
        weight: 500,
        size: 30,
        ls: 0.08,
        color: c.muted,
        align: 'left',
        left: 252,
        cy: 168 + size * 0.5 + 44
      });
      centerContent(doc, 'both');
    },
    /** 圆形印章：双圈 + 环形品牌名 + 底部环形标语 + 两侧小星 + 中心图标 */
    seal(p, doc, ctx, c) {
      const col = Color.contrastRatio(c.primary, '#FFFFFF') >= 3 ? c.primary : c.ink;
      addShape(doc, ctx, 'ellipse', {
        name: ctx.n('outerRing'),
        x: 16,
        y: 16,
        w: 480,
        h: 480,
        fill: { type: 'none', color: col },
        stroke: { color: col, width: 10, dash: 'solid' }
      });
      addShape(doc, ctx, 'ellipse', {
        name: ctx.n('innerRing'),
        x: 96,
        y: 96,
        w: 320,
        h: 320,
        fill: { type: 'none', color: col },
        stroke: { color: col, width: 3, dash: 'solid' }
      });
      const R = 220;
      const lsEm = 0.16;
      const span = (s) => {
        const w = Fonts.layoutText(
          { content: p.name, family: p.font, size: s, weight: p.weight, letterSpacing: lsEm * s, lineHeight: 1.2 },
          ctx.measure
        ).w;
        return w / (R - s / 2);
      };
      let size = 40;
      while (size > 18 && span(size) > 2.7) size -= 2;
      const top = Doc.createElement(
        doc,
        'arctext',
        {
          role: 'brand',
          name: ctx.n('role_brand'),
          x: 256 - R,
          y: 256 - R,
          w: R * 2,
          h: R * 2,
          text: {
            content: p.name,
            family: p.font,
            size,
            weight: p.weight,
            letterSpacing: Util.round(lsEm * size, 2),
            lineHeight: 1.2,
            align: 'center'
          },
          arc: { position: 'top' },
          fill: { type: 'solid', color: col }
        },
        ctx
      );
      doc.elements.push(top);
      const bottom = Doc.createElement(
        doc,
        'arctext',
        {
          role: 'slogan',
          name: ctx.n('role_slogan'),
          x: 256 - R,
          y: 256 - R,
          w: R * 2,
          h: R * 2,
          text: {
            content: p.slogan,
            family: p.font,
            size: 26,
            weight: 600,
            letterSpacing: 5,
            lineHeight: 1.2,
            align: 'center'
          },
          arc: { position: 'bottom' },
          fill: { type: 'solid', color: col }
        },
        ctx
      );
      if (!String(p.slogan || '').trim()) bottom.hidden = true;
      doc.elements.push(bottom);
      addShape(doc, ctx, 'star', {
        name: ctx.n('starLeft'),
        x: 256 - 202 - 12,
        y: 244,
        w: 24,
        h: 23,
        fill: { type: 'solid', color: col }
      });
      addShape(doc, ctx, 'star', {
        name: ctx.n('starRight'),
        x: 256 + 202 - 12,
        y: 244,
        w: 24,
        h: 23,
        fill: { type: 'solid', color: col }
      });
      addIcon(doc, ctx, p.icon, { cx: 256, cy: 256, size: 150, color: col });
    },
    /** 首字母组合：渐变圆角方块 + 大号首字母 */
    monogram(p, doc, ctx, c) {
      const on = Color.bestTextColor(Color.mix(c.primary, c.accent, 0.5));
      addShape(doc, ctx, 'rect', {
        name: ctx.n('monoBase'),
        x: 56,
        y: 56,
        w: 400,
        h: 400,
        radius: p.variant === 1 ? 200 : 104,
        fill: { type: 'linear', color: c.primary, color2: c.accent, angle: 135 }
      });
      const size = fitSize(p.initials, p.font, p.weight, 0, 270, 230, 60, ctx.measure);
      addText(doc, ctx, {
        role: 'initials',
        content: p.initials,
        family: p.font,
        weight: p.weight,
        size,
        color: on,
        cx: 256,
        cy: 256
      });
    },
    /** 盾牌徽记：实心盾牌 + 白色图标 + 下方品牌名与标语 */
    shield(p, doc, ctx, c) {
      const on = Color.bestTextColor(c.primary);
      const sh = addIcon(doc, ctx, 'shield', { cx: 256, cy: 150, size: 250, color: c.primary });
      sh.name = ctx.n('shieldShape');
      sh.fill = { type: 'solid', color: c.primary, color2: c.secondary, angle: 90 };
      sh.stroke = { color: c.primary, width: 0, dash: 'solid' };
      addIcon(doc, ctx, p.icon, { cx: 256, cy: 146, size: 104, color: on });
      const size = fitSize(p.name, p.font, p.weight, 0.04, 430, 62, 26, ctx.measure);
      addText(doc, ctx, {
        role: 'brand',
        content: p.name,
        family: p.font,
        weight: p.weight,
        size,
        ls: 0.04,
        color: textColorOnLight(c),
        cx: 256,
        cy: 340
      });
      addText(doc, ctx, {
        role: 'slogan',
        content: p.slogan,
        family: p.font,
        weight: 500,
        size: 21,
        ls: 0.16,
        color: c.muted,
        cx: 256,
        cy: 340 + size * 0.5 + 34
      });
      centerContent(doc, 'y');
    },
    /** 上图下文：大图标 + 品牌名 + 标语 */
    stacked(p, doc, ctx, c) {
      addIcon(doc, ctx, p.icon, { cx: 256, cy: 168, size: 176, color: c.primary });
      const size = fitSize(p.name, p.font, p.weight, 0.04, 420, 76, 28, ctx.measure);
      addText(doc, ctx, {
        role: 'brand',
        content: p.name,
        family: p.font,
        weight: p.weight,
        size,
        ls: 0.04,
        color: c.ink,
        cx: 256,
        cy: 318
      });
      addText(doc, ctx, {
        role: 'slogan',
        content: p.slogan,
        family: p.font,
        weight: 500,
        size: 22,
        ls: 0.18,
        color: c.muted,
        cx: 256,
        cy: 318 + size * 0.5 + 36
      });
      centerContent(doc, 'y');
    },
    /** 胶囊标签：主色胶囊 + 左侧白色圆形图标 + 品牌名 */
    pill(p, doc, ctx, c) {
      const on = Color.bestTextColor(c.primary);
      const size = fitSize(p.name, p.font, p.weight, 0.02, 620, 86, 30, ctx.measure);
      const probe = Fonts.layoutText(
        { content: p.name, family: p.font, size, weight: p.weight, letterSpacing: 0.02 * size, lineHeight: 1.2 },
        ctx.measure
      ).w;
      const pillW = 24 + 132 + 36 + probe + 64;
      const x0 = 600 - pillW / 2;
      addShape(doc, ctx, 'rect', {
        name: ctx.n('pillBase'),
        x: x0,
        y: 110,
        w: pillW,
        h: 180,
        radius: 90,
        fill: { type: 'solid', color: c.primary }
      });
      addShape(doc, ctx, 'ellipse', {
        name: ctx.n('iconCircle'),
        x: x0 + 24,
        y: 134,
        w: 132,
        h: 132,
        fill: { type: 'solid', color: on }
      });
      addIcon(doc, ctx, p.icon, { cx: x0 + 90, cy: 200, size: 74, color: c.primary });
      addText(doc, ctx, {
        role: 'brand',
        content: p.name,
        family: p.font,
        weight: p.weight,
        size,
        ls: 0.02,
        color: on,
        align: 'left',
        left: x0 + 192,
        cy: 200
      });
    },
    /** 渐变应用图标：渐变圆角方块 + 白色图标（带柔和投影） */
    appicon(p, doc, ctx, c) {
      addShape(doc, ctx, 'rect', {
        name: ctx.n('appBase'),
        x: 32,
        y: 32,
        w: 448,
        h: 448,
        radius: 108,
        fill: { type: 'linear', color: c.primary, color2: c.secondary, angle: 135 }
      });
      const on = Color.bestTextColor(Color.mix(c.primary, c.secondary, 0.5));
      const ic = addIcon(doc, ctx, p.icon, { cx: 256, cy: 256, size: 236, color: on });
      ic.shadow = { enabled: true, color: '#000000', opacity: 0.22, blur: 16, dx: 0, dy: 8 };
    },
    /** 极简线框：方框 + 品牌名 + 短线 + 标语 */
    outline(p, doc, ctx, c) {
      const col = textColorOnLight(c);
      addShape(doc, ctx, 'rect', {
        name: ctx.n('frame'),
        x: 64,
        y: 64,
        w: 384,
        h: 384,
        fill: { type: 'none', color: col },
        stroke: { color: col, width: 6, dash: 'solid' }
      });
      const size = fitSize(p.name, p.font, p.weight, 0.06, 300, 92, 28, ctx.measure);
      addText(doc, ctx, {
        role: 'brand',
        content: p.name,
        family: p.font,
        weight: p.weight,
        size,
        ls: 0.06,
        color: col,
        cx: 256,
        cy: 226
      });
      addShape(doc, ctx, 'line', {
        name: ctx.n('divider'),
        x: 224,
        y: 292,
        w: 64,
        h: 4,
        stroke: { color: c.accent, width: 4, dash: 'solid' }
      });
      addText(doc, ctx, {
        role: 'slogan',
        content: p.slogan,
        family: p.font,
        weight: 500,
        size: 20,
        ls: 0.3,
        color: c.muted,
        cx: 256,
        cy: 340
      });
    }
  };

  const PART_NAMES = {
    zh: {
      badgeBase: '徽章底',
      ring: '内圈',
      accentBar: '点缀条',
      iconBase: '图标底',
      outerRing: '外圈',
      innerRing: '内圈',
      starLeft: '左星',
      starRight: '右星',
      monoBase: '字母底',
      shieldShape: '盾牌',
      pillBase: '胶囊底',
      iconCircle: '图标圆',
      appBase: '图标底板',
      frame: '线框',
      divider: '分隔线',
      role_brand: '品牌名',
      role_slogan: '标语',
      role_initials: '首字母'
    },
    en: {
      badgeBase: 'Badge base',
      ring: 'Inner ring',
      accentBar: 'Accent bar',
      iconBase: 'Icon base',
      outerRing: 'Outer ring',
      innerRing: 'Inner ring',
      starLeft: 'Left star',
      starRight: 'Right star',
      monoBase: 'Monogram base',
      shieldShape: 'Shield',
      pillBase: 'Pill base',
      iconCircle: 'Icon circle',
      appBase: 'App icon base',
      frame: 'Frame',
      divider: 'Divider',
      role_brand: 'Brand name',
      role_slogan: 'Slogan',
      role_initials: 'Initials'
    }
  };

  /**
   * 按版式构建文档。
   * @param {string} layout
   * @param {{name:string, slogan?:string, initials?:string, icon:string, font:string, weight:number, palette:object, lang?:string, variant?:number, measure?:Function}} p
   * @returns {object} doc
   */
  function build(layout, p) {
    const fn = LAYOUTS[layout];
    if (!fn) throw new Error('未知的版式：' + layout);
    const [w, h] = SIZES[layout];
    const doc = Doc.createDoc({ width: w, height: h });
    const lang = p.lang === 'en' ? 'en' : 'zh';
    const ctx = { lang, measure: p.measure, n: (k) => PART_NAMES[lang][k] || k };
    const params = Object.assign({}, p, {
      name: String(p.name || '').slice(0, Doc.LIMITS.maxText) || (lang === 'en' ? 'Sample Brand' : '示例品牌'),
      slogan: p.slogan === undefined ? '' : String(p.slogan).slice(0, Doc.LIMITS.maxText),
      icon: Icons.get(p.icon) ? p.icon : 'star',
      font: Fonts.FAMILIES.some((f) => f.id === p.font) ? p.font : 'hei',
      weight: p.weight || 700
    });
    params.initials = p.initials || Doc.deriveInitials(params.name);
    fn(params, doc, ctx, rolesFrom(p.palette));
    Doc.refreshGroups(doc);
    return doc;
  }

  /** 起步模板（10 个，品牌名均为虚构） */
  const TEMPLATES = [
    {
      id: 'cafe-badge',
      layout: 'badge',
      icon: 'coffee',
      font: 'yuan',
      weight: 700,
      base: '#7A4B2A',
      scheme: 'analogous',
      zh: { title: '徽章 · 咖啡店', name: '示例咖啡', slogan: '每日新鲜烘焙' },
      en: { title: 'Badge · Café', name: 'Sample Coffee', slogan: 'FRESH ROAST DAILY' }
    },
    {
      id: 'wordmark',
      layout: 'wordmark',
      icon: 'star',
      font: 'hei',
      weight: 900,
      base: '#1D4ED8',
      scheme: 'complementary',
      zh: { title: '字标', name: '示例品牌', slogan: '简单 · 可靠 · 用心' },
      en: { title: 'Wordmark', name: 'Sample Brand', slogan: 'SIMPLE · RELIABLE' }
    },
    {
      id: 'property-horizontal',
      layout: 'horizontal',
      icon: 'building',
      font: 'hei',
      weight: 700,
      base: '#0F766E',
      scheme: 'analogous',
      zh: { title: '图形 + 文字横排 · 物业', name: '示例物业', slogan: '用心服务每一天' },
      en: { title: 'Icon + text · Property', name: 'Sample Property', slogan: 'Caring for every day' }
    },
    {
      id: 'studio-seal',
      layout: 'seal',
      icon: 'brush',
      font: 'song',
      weight: 700,
      base: '#B42318',
      scheme: 'mono',
      zh: { title: '圆形印章 · 工作室', name: '示例工作室 · 手作', slogan: '始于二〇二六' },
      en: { title: 'Round seal · Studio', name: 'SAMPLE STUDIO · HANDMADE', slogan: 'EST. 2026' }
    },
    {
      id: 'monogram',
      layout: 'monogram',
      icon: 'star',
      font: 'geometric',
      weight: 800,
      base: '#6D28D9',
      scheme: 'analogous',
      zh: { title: '首字母组合', name: '示例品牌', slogan: '', initials: '示' },
      en: { title: 'Monogram', name: 'Sample Lab', slogan: '', initials: 'SL' }
    },
    {
      id: 'shield-emblem',
      layout: 'shield',
      icon: 'lock',
      font: 'hei',
      weight: 800,
      base: '#1E3A8A',
      scheme: 'complementary',
      zh: { title: '盾牌徽记 · 安保', name: '示例安保', slogan: '守护每一份安心' },
      en: { title: 'Shield emblem · Security', name: 'Sample Guard', slogan: 'PEACE OF MIND' }
    },
    {
      id: 'florist-stacked',
      layout: 'stacked',
      icon: 'flower',
      font: 'song',
      weight: 600,
      base: '#BE185D',
      scheme: 'analogous',
      zh: { title: '上图下文 · 花店', name: '示例花店', slogan: '把春天带回家' },
      en: { title: 'Stacked · Florist', name: 'Sample Florist', slogan: 'BRING SPRING HOME' }
    },
    {
      id: 'shop-pill',
      layout: 'pill',
      icon: 'shopping-bag',
      font: 'yuan',
      weight: 800,
      base: '#C2410C',
      scheme: 'triadic',
      zh: { title: '胶囊标签 · 小店', name: '示例小店', slogan: '' },
      en: { title: 'Pill tag · Shop', name: 'Sample Shop', slogan: '' }
    },
    {
      id: 'tech-appicon',
      layout: 'appicon',
      icon: 'lightning',
      font: 'geometric',
      weight: 700,
      base: '#2563EB',
      scheme: 'analogous',
      zh: { title: '渐变应用图标 · 科技', name: '示例科技', slogan: '' },
      en: { title: 'Gradient app icon · Tech', name: 'Sample Tech', slogan: '' }
    },
    {
      id: 'bookstore-outline',
      layout: 'outline',
      icon: 'book',
      font: 'song',
      weight: 700,
      base: '#334155',
      scheme: 'mono',
      zh: { title: '极简线框 · 书店', name: '示例书店', slogan: '读书 · 生活' },
      en: { title: 'Minimal frame · Bookstore', name: 'Sample Books', slogan: 'READ · LIVE' }
    }
  ];

  function getTemplate(id) {
    return TEMPLATES.find((t) => t.id === id) || null;
  }

  /**
   * 实例化模板。
   * @param {string} id
   * @param {{lang?:string, measure?:Function, brand?:string, slogan?:string, palette?:object}} [opts]
   *   palette：传入时沿用这套色卡（「用当前色卡配色」），否则用模板自带配色
   * @returns {{doc:object, palette:object, brand:string, slogan:string}}
   */
  function instantiate(id, opts) {
    const t = getTemplate(id);
    if (!t) throw new Error('未知的模板：' + id);
    const o = opts || {};
    const lang = o.lang === 'en' ? 'en' : 'zh';
    const text = t[lang];
    const palette = o.palette
      ? Util.deepClone(o.palette)
      : Palette.createPalette({ base: t.base, scheme: t.scheme, lang });
    const brand = o.brand && String(o.brand).trim() ? String(o.brand).trim() : text.name;
    const slogan = o.slogan !== undefined ? o.slogan : text.slogan;
    const doc = build(t.layout, {
      name: brand,
      slogan,
      initials: o.brand ? undefined : text.initials,
      icon: t.icon,
      font: t.font,
      weight: t.weight,
      palette,
      lang,
      measure: o.measure
    });
    return { doc, palette, brand, slogan };
  }

  return { SIZES, LAYOUT_IDS, LAYOUTS, TEMPLATES, rolesFrom, fitSize, centerContent, build, getTemplate, instantiate };
});
