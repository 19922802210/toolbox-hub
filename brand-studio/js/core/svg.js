/* 品牌设计生成器 · SVG 序列化（纯逻辑）
 * 编辑器画布和导出用同一套代码生成 SVG，所见即所得。
 * mode = 'export'：干净的 SVG（带 viewBox，不含 data-* 等编辑器内部属性，不含点击热区）；
 * mode = 'editor'：每个元素包一层 <g data-id>，并附加透明热区方便点选细线、文字和空心图形。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./util.js'), require('./fonts.js'), require('./doc.js'), require('./path.js'));
  } else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.Svg = factory(BS.Util, BS.Fonts, BS.Doc, BS.Path);
  }
})(typeof self !== 'undefined' ? self : this, function (Util, Fonts, Doc, Path) {
  'use strict';

  const { fmt, escapeXml } = Util;
  const NS = 'http://www.w3.org/2000/svg';

  function attrs(list) {
    let s = '';
    for (const [k, v] of list) {
      if (v === null || v === undefined || v === false) continue;
      s += ' ' + k + '="' + (typeof v === 'number' ? fmt(v) : escapeXml(v)) + '"';
    }
    return s;
  }

  function tag(name, list, inner) {
    const a = attrs(list);
    return inner === undefined || inner === null
      ? '<' + name + a + '/>'
      : '<' + name + a + '>' + inner + '</' + name + '>';
  }

  function createContext(o) {
    return {
      mode: o.mode === 'editor' ? 'editor' : 'export',
      prefix: o.prefix || 'bs',
      measure: o.measure || null,
      defs: [],
      gid: 0,
      fid: 0,
      zoom: o.zoom || 1
    };
  }

  function rotation(el) {
    if (!el.rotation) return null;
    return 'rotate(' + fmt(el.rotation) + ' ' + fmt(el.x + el.w / 2) + ' ' + fmt(el.y + el.h / 2) + ')';
  }

  /** 渐变方向：0° = 从左到右，90° = 从上到下（objectBoundingBox 单位，随元素一起旋转） */
  function addGradient(ctx, fill) {
    const id = ctx.prefix + '-g' + ++ctx.gid;
    const r = (fill.angle * Math.PI) / 180;
    const cx = Math.cos(r) / 2;
    const cy = Math.sin(r) / 2;
    ctx.defs.push(
      tag(
        'linearGradient',
        [
          ['id', id],
          ['x1', Util.round(0.5 - cx, 4)],
          ['y1', Util.round(0.5 - cy, 4)],
          ['x2', Util.round(0.5 + cx, 4)],
          ['y2', Util.round(0.5 + cy, 4)]
        ],
        tag('stop', [
          ['offset', '0'],
          ['stop-color', fill.color]
        ]) +
          tag('stop', [
            ['offset', '1'],
            ['stop-color', fill.color2]
          ])
      )
    );
    return id;
  }

  /** 投影滤镜：经典 feGaussianBlur + feOffset + feFlood 组合，兼容性比 feDropShadow 好；区域用画布坐标，细线也不会被裁掉 */
  function addShadow(ctx, el) {
    const id = ctx.prefix + '-f' + ++ctx.fid;
    const s = el.shadow;
    const b = Doc.aabb(el) || { x: 0, y: 0, w: 1, h: 1 };
    const pad = s.blur * 1.5 + (el.stroke ? el.stroke.width : 0) + 2;
    const inner =
      tag('feGaussianBlur', [
        ['in', 'SourceAlpha'],
        ['stdDeviation', s.blur / 2]
      ]) +
      tag('feOffset', [
        ['dx', s.dx],
        ['dy', s.dy],
        ['result', 'o']
      ]) +
      tag('feFlood', [
        ['flood-color', s.color],
        ['flood-opacity', s.opacity]
      ]) +
      tag('feComposite', [
        ['in2', 'o'],
        ['operator', 'in']
      ]) +
      '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>';
    ctx.defs.push(
      tag(
        'filter',
        [
          ['id', id],
          ['filterUnits', 'userSpaceOnUse'],
          ['x', b.x - pad + Math.min(0, s.dx)],
          ['y', b.y - pad + Math.min(0, s.dy)],
          ['width', b.w + pad * 2 + Math.abs(s.dx)],
          ['height', b.h + pad * 2 + Math.abs(s.dy)],
          ['color-interpolation-filters', 'sRGB']
        ],
        inner
      )
    );
    return id;
  }

  function paint(el, ctx) {
    const out = [];
    if (el.fill.type === 'none' || el.type === 'line') out.push(['fill', 'none']);
    else if (el.fill.type === 'linear') out.push(['fill', 'url(#' + addGradient(ctx, el.fill) + ')']);
    else out.push(['fill', el.fill.color]);
    if (el.type === 'path') out.push(['fill-rule', el.fillRule]);
    const sw = el.stroke.width;
    if (sw > 0) {
      out.push(['stroke', el.stroke.color], ['stroke-width', sw]);
      if (el.stroke.dash === 'dashed') out.push(['stroke-dasharray', fmt(sw * 3) + ' ' + fmt(sw * 2)]);
      else if (el.stroke.dash === 'dotted') out.push(['stroke-dasharray', '0 ' + fmt(sw * 2)]);
      if (el.type === 'line' || el.type === 'path' || el.stroke.dash === 'dotted')
        out.push(['stroke-linecap', 'round']);
      out.push(['stroke-linejoin', 'round']);
      if (el.type === 'text' || el.type === 'arctext') out.push(['paint-order', 'stroke']);
    }
    if (el.opacity < 1) out.push(['opacity', Util.round(el.opacity, 3)]);
    return out;
  }

  function fontAttrs(t) {
    const out = [
      ['font-family', Fonts.stackCss(t.family)],
      ['font-size', t.size],
      ['font-weight', String(t.weight)]
    ];
    if (t.letterSpacing) out.push(['letter-spacing', t.letterSpacing]);
    return out;
  }

  function pointsAttr(pts) {
    return pts.map((p) => fmt(p.x) + ',' + fmt(p.y)).join(' ');
  }

  /**
   * 环形文字的逐字排布：字形中线所在半径 r = R - 字号/2，按字宽 + 字距换算成角度，整体在顶部（或底部）居中。
   * 顶部：字头朝外，顺时针排列；底部：字头朝内（正着读），从左往右。
   * @returns {{ch:string, angle:number, x:number, y:number}[]}
   */
  function arcLayout(el, measure) {
    const t = el.text;
    const chars = Array.from(t.content);
    const R = el.w / 2;
    const cx = el.x + el.w / 2;
    const cy = el.y + el.h / 2;
    const size = t.size;
    const ls = t.letterSpacing || 0;
    const top = !el.arc || el.arc.position !== 'bottom';
    const rMid = Math.max(1, R - size / 2);
    const style = { family: t.family, size, weight: t.weight };
    const m = measure || Fonts.estimateWidth;
    const widths = chars.map((ch) => m(ch, style));
    const total = widths.reduce((s, w) => s + w, 0) + ls * Math.max(0, chars.length - 1);
    const span = total / rMid;
    const rb = top ? R - Fonts.ASCENT * size : R - (1 - Fonts.ASCENT) * size;
    const out = [];
    let offset = 0;
    chars.forEach((ch, i) => {
      const mid = (offset + widths[i] / 2) / rMid;
      const a = top ? -span / 2 + mid : span / 2 - mid;
      out.push({ ch, angle: (a * 180) / Math.PI, x: cx, y: top ? cy - rb : cy + rb });
      offset += widths[i] + ls;
    });
    return out;
  }

  function hitAttrs(extra) {
    return [['class', 'bs-hit']].concat(extra);
  }

  /** 单个元素 → SVG 片段（不含阴影包裹） */
  function shape(el, ctx) {
    const tr = ['transform', rotation(el)];
    const editor = ctx.mode === 'editor';
    const hits = editor && !el.locked;
    let s; // 每个分支（含 default）都会赋值
    let hit = '';
    switch (el.type) {
      case 'rect': {
        const r = Math.min(el.radius || 0, el.w / 2, el.h / 2);
        const geo = [
          ['x', el.x],
          ['y', el.y],
          ['width', el.w],
          ['height', el.h],
          ['rx', r > 0 ? r : null]
        ];
        s = tag('rect', geo.concat(paint(el, ctx), [tr]));
        if (hits && el.fill.type === 'none') {
          hit = tag(
            'rect',
            hitAttrs(
              geo.concat([
                ['fill', 'none'],
                ['stroke', 'transparent'],
                ['stroke-width', Math.max(el.stroke.width, 10 / ctx.zoom)],
                ['pointer-events', 'stroke'],
                tr
              ])
            )
          );
        }
        break;
      }
      case 'ellipse': {
        const cx = el.x + el.w / 2;
        const cy = el.y + el.h / 2;
        const circle = Math.abs(el.w - el.h) < 0.01;
        const geo = circle
          ? [
              ['cx', cx],
              ['cy', cy],
              ['r', el.w / 2]
            ]
          : [
              ['cx', cx],
              ['cy', cy],
              ['rx', el.w / 2],
              ['ry', el.h / 2]
            ];
        const name = circle ? 'circle' : 'ellipse';
        s = tag(name, geo.concat(paint(el, ctx), [tr]));
        if (hits && el.fill.type === 'none') {
          hit = tag(
            name,
            hitAttrs(
              geo.concat([
                ['fill', 'none'],
                ['stroke', 'transparent'],
                ['stroke-width', Math.max(el.stroke.width, 10 / ctx.zoom)],
                ['pointer-events', 'stroke'],
                tr
              ])
            )
          );
        }
        break;
      }
      case 'polygon':
      case 'star': {
        const pts = pointsAttr(el.type === 'star' ? Doc.starPoints(el) : Doc.polygonPoints(el));
        s = tag('polygon', [['points', pts]].concat(paint(el, ctx), [tr]));
        if (hits && el.fill.type === 'none') {
          hit = tag(
            'polygon',
            hitAttrs([
              ['points', pts],
              ['fill', 'none'],
              ['stroke', 'transparent'],
              ['stroke-width', Math.max(el.stroke.width, 10 / ctx.zoom)],
              ['pointer-events', 'stroke'],
              tr
            ])
          );
        }
        break;
      }
      case 'line': {
        const y = el.y + el.h / 2;
        const geo = [
          ['x1', el.x],
          ['y1', y],
          ['x2', el.x + el.w],
          ['y2', y]
        ];
        s = tag('line', geo.concat(paint(el, ctx), [tr]));
        if (hits)
          hit = tag(
            'line',
            hitAttrs(
              geo.concat([
                ['stroke', 'transparent'],
                ['stroke-width', Math.max(el.stroke.width + 6, 14 / ctx.zoom)],
                ['pointer-events', 'stroke'],
                tr
              ])
            )
          );
        break;
      }
      case 'path': {
        s = tag('path', [['d', Path.serialize(Doc.pathCommands(el))]].concat(paint(el, ctx), [tr]));
        if (hits) hit = boxHit(el, tr);
        break;
      }
      case 'text': {
        const t = el.text;
        const lines = String(t.content).split('\n');
        const x = Fonts.anchorX(el, t);
        const base = [
          ['x', x],
          ['y', lines.length === 1 ? Fonts.baselineY(el.y, t, 0) : null],
          ['text-anchor', Fonts.anchorName(t.align)],
          ['xml:space', 'preserve']
        ].concat(fontAttrs(t), paint(el, ctx), [tr]);
        const inner =
          lines.length === 1
            ? escapeXml(lines[0])
            : lines
                .map((ln, i) =>
                  tag(
                    'tspan',
                    [
                      ['x', x],
                      ['y', Fonts.baselineY(el.y, t, i)]
                    ],
                    escapeXml(ln)
                  )
                )
                .join('');
        s = tag('text', base, inner);
        if (hits) hit = boxHit(el, tr);
        break;
      }
      case 'arctext': {
        const items = arcLayout(el, ctx.measure);
        const cx = el.x + el.w / 2;
        const cy = el.y + el.h / 2;
        const chars = items
          .map((it) =>
            tag(
              'text',
              [
                ['x', it.x],
                ['y', it.y],
                ['transform', 'rotate(' + fmt(it.angle + (el.rotation || 0)) + ' ' + fmt(cx) + ' ' + fmt(cy) + ')']
              ],
              escapeXml(it.ch)
            )
          )
          .join('');
        s = tag(
          'g',
          [
            ['text-anchor', 'middle'],
            ['xml:space', 'preserve']
          ].concat(fontAttrs(el.text), paint(el, ctx)),
          chars
        );
        if (hits) {
          hit = tag(
            'circle',
            hitAttrs([
              ['cx', cx],
              ['cy', cy],
              ['r', Math.max(1, el.w / 2 - el.text.size / 2)],
              ['fill', 'none'],
              ['stroke', 'transparent'],
              ['stroke-width', Math.max(el.text.size, 10 / ctx.zoom)],
              ['pointer-events', 'stroke']
            ])
          );
        }
        break;
      }
      default:
        s = '';
    }
    return s + hit;
  }

  function boxHit(el, tr) {
    return tag(
      'rect',
      hitAttrs([
        ['x', el.x],
        ['y', el.y],
        ['width', Math.max(el.w, 1)],
        ['height', Math.max(el.h, 1)],
        ['fill', 'transparent'],
        tr
      ])
    );
  }

  function renderElement(el, ctx, depth) {
    if (el.hidden) return '';
    const pad = ctx.mode === 'export' ? '  '.repeat(depth + 1) : '';
    let inner;
    if (el.type === 'group') {
      const kids = el.children.map((c) => renderElement(c, ctx, depth + 1)).filter(Boolean);
      if (!kids.length) return '';
      const nl = ctx.mode === 'export' ? '\n' : '';
      inner = tag(
        'g',
        [
          ['opacity', el.opacity < 1 ? Util.round(el.opacity, 3) : null],
          ['data-id', ctx.mode === 'editor' ? el.id : null],
          ['pointer-events', ctx.mode === 'editor' && el.locked ? 'none' : null]
        ],
        nl + kids.join(nl) + nl + pad
      );
    } else {
      inner = shape(el, ctx);
      if (ctx.mode === 'editor') {
        inner = tag(
          'g',
          [
            ['data-id', el.id],
            ['pointer-events', el.locked ? 'none' : null]
          ],
          inner
        );
      }
    }
    if (el.shadow && el.shadow.enabled) inner = tag('g', [['filter', 'url(#' + addShadow(ctx, el) + ')']], inner);
    return pad + inner;
  }

  /**
   * 渲染文档内容（不含外层 <svg>）。编辑器把结果放进画布的 <g>。
   * @param {object} doc
   * @param {{mode?:string, prefix?:string, measure?:Function, zoom?:number, onlyIds?:string[]}} [opts]
   * @returns {{defs:string, body:string}}
   */
  function renderContent(doc, opts) {
    const o = opts || {};
    const ctx = createContext(o);
    let els = doc.elements;
    if (o.onlyIds) {
      const set = new Set(o.onlyIds);
      els = [];
      Doc.walk(doc.elements, (el) => {
        if (set.has(el.id)) {
          els.push(el);
          return true;
        }
        return true;
      });
      // 已被祖先包含的元素不再重复输出
      const inside = new Set();
      els.forEach((el) => {
        if (el.type === 'group') Doc.walk(el.children, (c) => inside.add(c.id));
      });
      els = els.filter((el) => !inside.has(el.id));
    }
    const sep = ctx.mode === 'export' ? '\n' : '';
    const body = els
      .map((el) => renderElement(el, ctx, 0))
      .filter(Boolean)
      .join(sep);
    const defs = ctx.defs.length
      ? '<defs>' + sep + ctx.defs.map((d) => (sep ? '    ' : '') + d).join(sep) + sep + (sep ? '  ' : '') + '</defs>'
      : '';
    return { defs, body };
  }

  /**
   * 导出完整 SVG 文件。
   * @param {object} doc
   * @param {{title?:string, measure?:Function, background?:boolean, viewBox?:number[], width?:number, height?:number, onlyIds?:string[], xmlDecl?:boolean, prefix?:string}} [opts]
   * @returns {string}
   */
  function toSvg(doc, opts) {
    const o = Object.assign({ background: true, xmlDecl: true }, opts || {}, { mode: 'export' });
    const vb = o.viewBox || [0, 0, doc.width, doc.height];
    const width = o.width || vb[2];
    const height = o.height || vb[3];
    const { defs, body } = renderContent(doc, o);
    const lines = [];
    if (o.xmlDecl) lines.push('<?xml version="1.0" encoding="UTF-8"?>');
    lines.push(
      '<svg' +
        attrs([
          ['xmlns', NS],
          ['width', width],
          ['height', height],
          ['viewBox', vb.map((v) => fmt(v)).join(' ')]
        ]) +
        '>'
    );
    if (o.title) lines.push('  ' + tag('title', [], escapeXml(o.title)));
    if (defs) lines.push('  ' + defs);
    const bg = typeof o.background === 'string' ? o.background : o.background ? doc.background : null;
    if (bg) {
      lines.push(
        '  ' +
          tag('rect', [
            ['x', vb[0]],
            ['y', vb[1]],
            ['width', vb[2]],
            ['height', vb[3]],
            ['fill', bg]
          ])
      );
    }
    if (body) lines.push(body);
    lines.push('</svg>');
    return lines.join('\n') + '\n';
  }

  /**
   * 方形图标用的 viewBox：把内容（或整个画布）等比放进正方形，四周留 padding 比例。
   * @param {{x,y,w,h}} box 内容框
   * @param {number} padding 0~0.4
   */
  function squareViewBox(box, padding) {
    const side = Math.max(box.w, box.h) / (1 - 2 * (padding || 0));
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    return [cx - side / 2, cy - side / 2, side, side];
  }

  return { NS, attrs, tag, arcLayout, renderContent, toSvg, squareViewBox };
});
