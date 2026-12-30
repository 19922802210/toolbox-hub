/* 品牌设计生成器 · 文档模型（纯逻辑）
 * 文档 = 画布尺寸 + 背景 + 元素树。元素数组下标越大越靠上（后画的盖住先画的）。
 * 每个元素：未旋转的框 {x,y,w,h} + 绕框中心的旋转角；组合（group）只是容器，子元素坐标仍是画布坐标，
 * 组合自己的框 = 子元素包围盒（由 refreshGroups 维护），旋转恒为 0。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./util.js'),
      require('./geometry.js'),
      require('./fonts.js'),
      require('./path.js'),
      require('./icons.js'),
      require('./color.js')
    );
  } else {
    const BS = (root.BrandStudio = root.BrandStudio || {});
    BS.Doc = factory(BS.Util, BS.Geom, BS.Fonts, BS.Path, BS.Icons, BS.Color);
  }
})(typeof self !== 'undefined' ? self : this, function (Util, Geom, Fonts, Path, Icons, Color) {
  'use strict';

  const { clamp, deepClone } = Util;

  const TYPES = ['rect', 'ellipse', 'polygon', 'star', 'line', 'path', 'text', 'arctext', 'group'];
  const LIMITS = {
    minCanvas: 16,
    maxCanvas: 4096,
    maxElements: 2000,
    maxDepth: 8,
    maxText: 500,
    maxName: 60,
    maxPath: 20000,
    coord: 20000
  };
  const FILL_TYPES = ['none', 'solid', 'linear'];
  const DASHES = ['solid', 'dashed', 'dotted'];
  const ALIGNS = ['left', 'center', 'right'];
  const ROLES = ['brand', 'slogan', 'initials'];

  /** 画布尺寸预设；circle = 打开圆形裁切预览（头像） */
  const PRESETS = [
    { id: 'square', w: 512, h: 512 },
    { id: 'wide', w: 1200, h: 400 },
    { id: 'avatar', w: 512, h: 512, circle: true },
    { id: 'banner', w: 900, h: 383 },
    { id: 'portrait', w: 600, h: 800 },
    { id: 'card', w: 1050, h: 600 },
    { id: 'appicon', w: 1024, h: 1024 }
  ];

  const TYPE_NAMES = {
    zh: {
      rect: '矩形',
      ellipse: '椭圆',
      polygon: '多边形',
      star: '星形',
      line: '直线',
      path: '图标',
      text: '文字',
      arctext: '环形文字',
      group: '组合'
    },
    en: {
      rect: 'Rectangle',
      ellipse: 'Ellipse',
      polygon: 'Polygon',
      star: 'Star',
      line: 'Line',
      path: 'Icon',
      text: 'Text',
      arctext: 'Arc text',
      group: 'Group'
    }
  };

  function typeName(type, lang) {
    return (TYPE_NAMES[lang] || TYPE_NAMES.zh)[type] || type;
  }

  /**
   * 新建空文档
   * @param {{width?:number,height?:number,background?:string|null}} [opts]
   */
  function createDoc(opts) {
    const o = opts || {};
    return {
      width: clamp(Math.round(o.width || 512), LIMITS.minCanvas, LIMITS.maxCanvas),
      height: clamp(Math.round(o.height || 512), LIMITS.minCanvas, LIMITS.maxCanvas),
      background: o.background ? Color.normalizeHex(o.background) : null,
      elements: [],
      nextId: 1
    };
  }

  function newId(doc) {
    const id = 'e' + doc.nextId;
    doc.nextId += 1;
    return id;
  }

  function baseElement(type) {
    return {
      id: '',
      type,
      name: '',
      x: 0,
      y: 0,
      w: 100,
      h: 100,
      rotation: 0,
      opacity: 1,
      locked: false,
      hidden: false,
      fill: { type: 'solid', color: '#2F6BFF', color2: '#7C3AED', angle: 135 },
      stroke: { color: '#111827', width: 0, dash: 'solid' },
      shadow: { enabled: false, color: '#000000', opacity: 0.25, blur: 12, dx: 0, dy: 6 }
    };
  }

  function mergeInto(target, src) {
    if (!src) return target;
    for (const k of Object.keys(src)) {
      const v = src[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') {
        Object.assign(target[k], v);
      } else {
        target[k] = v;
      }
    }
    return target;
  }

  function countOfType(doc, type) {
    let n = 0;
    walk(doc.elements, (el) => {
      if (el.type === type) n++;
    });
    return n;
  }

  /**
   * 新建元素（未插入文档）。props 可覆盖任意字段，嵌套对象（fill/stroke/shadow/text/arc）浅合并。
   * @param {object} doc 用来分配 id 和默认名称
   * @param {string} type
   * @param {object} [props]
   * @param {{lang?:string, measure?:Function}} [ctx]
   */
  function createElement(doc, type, props, ctx) {
    if (!TYPES.includes(type)) throw new Error('未知的元素类型：' + type);
    const c = ctx || {};
    const el = baseElement(type);
    el.id = newId(doc);
    switch (type) {
      case 'rect':
        el.radius = 0;
        break;
      case 'polygon':
        el.sides = 6;
        break;
      case 'star':
        el.points = 5;
        el.innerRatio = 0.45;
        break;
      case 'line':
        el.fill.type = 'none';
        el.stroke = { color: '#111827', width: 6, dash: 'solid' };
        el.h = 6;
        break;
      case 'path':
        el.iconId = 'star';
        el.d = Icons.get('star').d;
        el.src = Icons.bounds('star');
        // 注意：mergeInto 会就地合并嵌套对象，默认值必须是新对象
        el.fillRule = 'evenodd';
        break;
      case 'text':
        el.fill.color = '#111827';
        el.text = {
          content: c.lang === 'en' ? 'Text' : '文字',
          family: 'hei',
          size: 64,
          weight: 700,
          letterSpacing: 0,
          lineHeight: 1.2,
          align: 'center'
        };
        break;
      case 'arctext':
        el.fill.color = '#111827';
        el.text = {
          content: c.lang === 'en' ? 'ARC TEXT' : '环形文字',
          family: 'hei',
          size: 36,
          weight: 700,
          letterSpacing: 4,
          lineHeight: 1.2,
          align: 'center'
        };
        el.arc = { position: 'top' };
        el.w = 320;
        el.h = 320;
        break;
      case 'group':
        el.fill.type = 'none';
        el.children = [];
        break;
    }
    mergeInto(el, props);
    if (props && props.id) el.id = props.id;
    if (!el.name) el.name = typeName(type, c.lang) + ' ' + (countOfType(doc, type) + 1);
    if (type === 'line') el.h = Math.max(1, el.stroke.width);
    if (type === 'arctext') el.h = el.w;
    if (type === 'text') fitText(el, c.measure, 'center');
    return el;
  }

  /**
   * 由图标新建路径元素：框按图标宽高比放在 (cx, cy)，线性图标的描边宽度随尺寸等比。
   * @param {object} doc
   * @param {string} iconId
   * @param {{cx:number, cy:number, size:number, color?:string}} place size 为较长边
   * @param {{lang?:string}} [ctx]
   */
  function createIcon(doc, iconId, place, ctx) {
    const ic = Icons.get(iconId);
    if (!ic) throw new Error('未知的图标：' + iconId);
    const src = Icons.bounds(iconId);
    const k = place.size / Math.max(src.w, src.h);
    const w = src.w * k;
    const h = src.h * k;
    const color = place.color || '#111827';
    const line = ic.style === 'line';
    const el = createElement(
      doc,
      'path',
      {
        name: (ctx && ctx.lang === 'en' ? ic.en : ic.zh) || ic.id,
        x: place.cx - w / 2,
        y: place.cy - h / 2,
        w,
        h,
        iconId: ic.id,
        d: ic.d,
        src: { x: src.x, y: src.y, w: src.w, h: src.h },
        fillRule: 'evenodd',
        fill: { type: line ? 'none' : 'solid', color },
        stroke: { color, width: line ? Util.round(Icons.STROKE * k, 1) : 0, dash: 'solid' }
      },
      ctx
    );
    return el;
  }

  /** 把元素换成另一个图标，保持中心与较长边尺寸，颜色沿用 */
  function swapIcon(el, iconId) {
    const ic = Icons.get(iconId);
    if (!ic || el.type !== 'path') return false;
    const src = Icons.bounds(iconId);
    const size = Math.max(el.w, el.h);
    const k = size / Math.max(src.w, src.h);
    const c = Geom.center(el);
    const color = el.fill.type !== 'none' ? el.fill.color : el.stroke.color;
    const strokeColor = el.stroke.width > 0 ? el.stroke.color : color;
    el.iconId = ic.id;
    el.d = ic.d;
    el.src = { x: src.x, y: src.y, w: src.w, h: src.h };
    el.w = src.w * k;
    el.h = src.h * k;
    el.x = c.x - el.w / 2;
    el.y = c.y - el.h / 2;
    if (ic.style === 'line') {
      el.fill = Object.assign({}, el.fill, { type: 'none' });
      el.stroke = Object.assign({}, el.stroke, { color: strokeColor, width: Util.round(Icons.STROKE * k, 1) });
    } else {
      el.fill = Object.assign({}, el.fill, {
        type: el.fill.type === 'none' ? 'solid' : el.fill.type,
        color: strokeColor
      });
      el.stroke = Object.assign({}, el.stroke, { width: 0 });
    }
    return true;
  }

  // ---------- 树操作 ----------

  /** 深度优先遍历；回调返回 false 时提前结束 */
  function walk(list, fn, parent, depth) {
    for (const el of list) {
      if (fn(el, parent || null, depth || 0) === false) return false;
      if (el.type === 'group' && el.children) {
        if (walk(el.children, fn, el, (depth || 0) + 1) === false) return false;
      }
    }
    return true;
  }

  /** 找元素：返回 {el, list, index, parent}，找不到返回 null */
  function find(doc, id) {
    let out = null;
    const visit = (list, parent) => {
      for (let i = 0; i < list.length; i++) {
        const el = list[i];
        if (el.id === id) {
          out = { el, list, index: i, parent };
          return true;
        }
        if (el.type === 'group' && visit(el.children, el)) return true;
      }
      return false;
    };
    visit(doc.elements, null);
    return out;
  }

  function get(doc, id) {
    const f = find(doc, id);
    return f ? f.el : null;
  }

  /** 从根到元素的祖先链（不含自身） */
  function ancestors(doc, id) {
    const chain = [];
    const visit = (list, path) => {
      for (const el of list) {
        if (el.id === id) {
          chain.push(...path);
          return true;
        }
        if (el.type === 'group' && visit(el.children, path.concat(el))) return true;
      }
      return false;
    };
    visit(doc.elements, []);
    return chain;
  }

  /**
   * 在当前作用域（根，或用户双击进入的组合）里，点中某个元素时应选中谁：作用域的直接子元素。
   * @returns {string|null}
   */
  function selectableAncestor(doc, id, scopeId) {
    const chain = ancestors(doc, id).concat(get(doc, id) || []);
    if (!chain.length) return null;
    if (!scopeId) return chain[0].id;
    const i = chain.findIndex((el) => el.id === scopeId);
    if (i < 0 || i === chain.length - 1) return null;
    return chain[i + 1].id;
  }

  function listOf(doc, parentId) {
    if (!parentId) return doc.elements;
    const g = get(doc, parentId);
    return g && g.type === 'group' ? g.children : null;
  }

  function parentIdOf(doc, id) {
    const f = find(doc, id);
    return f && f.parent ? f.parent.id : null;
  }

  function count(doc) {
    let n = 0;
    walk(doc.elements, () => {
      n++;
    });
    return n;
  }

  /** 删除元素（任意层级），并清掉因此变空的组合 */
  function remove(doc, ids) {
    const set = new Set(ids);
    const prune = (list) => {
      for (let i = list.length - 1; i >= 0; i--) {
        const el = list[i];
        if (set.has(el.id)) list.splice(i, 1);
        else if (el.type === 'group') {
          prune(el.children);
          if (!el.children.length) list.splice(i, 1);
        }
      }
    };
    prune(doc.elements);
    refreshGroups(doc);
  }

  /** 插入到某个父级列表的 index 处（缺省放最上面） */
  function insert(doc, els, parentId, index) {
    const list = listOf(doc, parentId) || doc.elements;
    const at = index === undefined || index === null ? list.length : clamp(index, 0, list.length);
    list.splice(at, 0, ...els);
    refreshGroups(doc);
    return els.map((e) => e.id);
  }

  /**
   * 调整层级。按父级分别处理，保持被选元素之间的相对顺序。
   * @param {'up'|'down'|'top'|'bottom'} op up = 上移一层（更靠前）
   */
  function reorder(doc, ids, op) {
    const groups = new Map();
    for (const id of ids) {
      const f = find(doc, id);
      if (!f) continue;
      if (!groups.has(f.list)) groups.set(f.list, new Set());
      groups.get(f.list).add(id);
    }
    for (const [list, set] of groups) {
      if (op === 'top' || op === 'bottom') {
        const picked = list.filter((e) => set.has(e.id));
        const rest = list.filter((e) => !set.has(e.id));
        list.splice(0, list.length, ...(op === 'top' ? rest.concat(picked) : picked.concat(rest)));
      } else if (op === 'up') {
        for (let i = list.length - 2; i >= 0; i--) {
          if (set.has(list[i].id) && !set.has(list[i + 1].id)) [list[i], list[i + 1]] = [list[i + 1], list[i]];
        }
      } else if (op === 'down') {
        for (let i = 1; i < list.length; i++) {
          if (set.has(list[i].id) && !set.has(list[i - 1].id)) [list[i], list[i - 1]] = [list[i - 1], list[i]];
        }
      }
    }
  }

  /** 同一父级内把元素挪到新下标（图层面板拖动排序） */
  function moveWithin(doc, id, newIndex) {
    const f = find(doc, id);
    if (!f) return false;
    const [el] = f.list.splice(f.index, 1);
    f.list.splice(clamp(newIndex, 0, f.list.length), 0, el);
    return true;
  }

  /**
   * 组合：只组合与第一个元素同一父级的元素，新组合放在其中最靠上的位置。
   * @returns {string|null} 新组合 id
   */
  function group(doc, ids, ctx) {
    const first = find(doc, ids[0]);
    if (!first) return null;
    const list = first.list;
    const set = new Set(ids);
    const members = list.filter((e) => set.has(e.id));
    if (members.length < 1) return null;
    const topIndex = Math.max(...members.map((m) => list.indexOf(m)));
    const g = createElement(doc, 'group', {}, ctx);
    g.children = members;
    const before = list.slice(0, topIndex + 1).filter((e) => !set.has(e.id)).length;
    const rest = list.filter((e) => !set.has(e.id));
    rest.splice(before, 0, g);
    list.splice(0, list.length, ...rest);
    refreshGroups(doc);
    return g.id;
  }

  /** 取消组合：子元素放回组合原来的位置，组合的透明度乘进子元素，锁定 / 隐藏状态继承 */
  function ungroup(doc, groupId) {
    const f = find(doc, groupId);
    if (!f || f.el.type !== 'group') return [];
    const g = f.el;
    for (const c of g.children) {
      c.opacity = Util.round(c.opacity * g.opacity, 3);
      if (g.hidden) c.hidden = true;
      if (g.locked) c.locked = true;
    }
    f.list.splice(f.index, 1, ...g.children);
    refreshGroups(doc);
    return g.children.map((c) => c.id);
  }

  /** 深拷贝并重新分配 id（含组合内部） */
  function cloneWithNewIds(doc, el) {
    const copy = deepClone(el);
    walk([copy], (e) => {
      e.id = newId(doc);
    });
    return copy;
  }

  /** 复制选中元素到原元素上方，并偏移 (dx, dy)。返回新 id（顺序与输入一致） */
  function duplicate(doc, ids, dx, dy) {
    const out = [];
    for (const id of ids) {
      const f = find(doc, id);
      if (!f) continue;
      const copy = cloneWithNewIds(doc, f.el);
      translate(copy, dx || 0, dy || 0);
      f.list.splice(f.list.indexOf(f.el) + 1, 0, copy);
      out.push(copy.id);
    }
    refreshGroups(doc);
    return out;
  }

  /** 剪贴板：取出选中元素的深拷贝（按图层顺序） */
  function extract(doc, ids) {
    const set = new Set(ids);
    const out = [];
    walk(doc.elements, (el) => {
      if (set.has(el.id)) {
        out.push(deepClone(el));
        set.delete(el.id);
      }
    });
    return out;
  }

  /** 粘贴：重新分配 id 后放到指定父级最上面 */
  function paste(doc, els, parentId, dx, dy) {
    const copies = els.map((e) => {
      const c = cloneWithNewIds(doc, e);
      translate(c, dx || 0, dy || 0);
      return c;
    });
    return insert(doc, copies, parentId);
  }

  // ---------- 几何 ----------

  /** 元素的轴对齐包围盒（旋转后）；组合为子元素的并集 */
  function aabb(el) {
    if (el.type === 'group') {
      const boxes = el.children.map(aabb).filter(Boolean);
      return Geom.union(boxes);
    }
    return Geom.rotatedAABB(el, el.rotation);
  }

  function boundsOf(els) {
    return Geom.union(els.map(aabb).filter(Boolean));
  }

  /** 可见内容的包围盒（导出「裁到内容」用） */
  function contentBounds(doc) {
    return boundsOf(doc.elements.filter((e) => !e.hidden));
  }

  /** 组合的框 = 子元素包围盒（自底向上刷新） */
  function refreshGroups(doc) {
    const fix = (el) => {
      if (el.type !== 'group') return;
      el.children.forEach(fix);
      const b = boundsOf(el.children);
      if (b) {
        el.x = b.x;
        el.y = b.y;
        el.w = Math.max(0.01, b.w);
        el.h = Math.max(0.01, b.h);
      }
      el.rotation = 0;
    };
    doc.elements.forEach(fix);
  }

  function translate(el, dx, dy) {
    if (el.type === 'group') {
      el.children.forEach((c) => translate(c, dx, dy));
    }
    el.x += dx;
    el.y += dy;
  }

  /** 以框内的相对锚点（-1~1）不动的方式改尺寸，适配旋转 */
  function resizeKeepingAnchor(el, w, h, ax, ay) {
    const c = Geom.center(el);
    const p = Geom.rotatePoint({ x: c.x + (ax * el.w) / 2, y: c.y + (ay * el.h) / 2 }, c, el.rotation);
    const off = Geom.rotatePoint({ x: (ax * w) / 2, y: (ay * h) / 2 }, { x: 0, y: 0 }, el.rotation);
    el.w = w;
    el.h = h;
    el.x = p.x - off.x - w / 2;
    el.y = p.y - off.y - h / 2;
  }

  /**
   * 按内容重新计算文字框尺寸。
   * @param {object} el text 元素
   * @param {Function} [measure]
   * @param {'align'|'center'|'none'} [keep='align'] align：按对齐方式固定左 / 中 / 右边缘；center：固定中心
   */
  function fitText(el, measure, keep) {
    if (el.type !== 'text') return;
    const lay = Fonts.layoutText(el.text, measure);
    const k = keep || 'align';
    if (k === 'none') {
      el.w = lay.w;
      el.h = lay.h;
      return;
    }
    let ax = 0;
    if (k === 'align') ax = el.text.align === 'left' ? -1 : el.text.align === 'right' ? 1 : 0;
    resizeKeepingAnchor(el, lay.w, lay.h, ax, k === 'align' ? -1 : 0);
  }

  /** 局部坐标轴在世界非等比缩放下的伸缩量（旋转元素近似处理，等比或 90° 倍数时精确） */
  function axisFactors(deg, sx, sy) {
    const r = (deg * Math.PI) / 180;
    const c = Math.cos(r);
    const s = Math.sin(r);
    return { fx: Math.hypot(sx * c, sy * s), fy: Math.hypot(sx * s, sy * c) };
  }

  /**
   * 以 origin 为中心缩放（多选、组合、改画布尺寸用）。
   * @param {object} el
   * @param {{x:number,y:number}} o
   * @param {number} sx
   * @param {number} sy
   * @param {{strokes?:boolean, measure?:Function}} [opts] strokes：描边、圆角、阴影、字距一起缩放
   */
  function scaleAbout(el, o, sx, sy, opts) {
    const op = opts || {};
    if (el.type === 'group') {
      el.children.forEach((c) => scaleAbout(c, o, sx, sy, op));
      const b = boundsOf(el.children);
      if (b) Object.assign(el, { x: b.x, y: b.y, w: Math.max(0.01, b.w), h: Math.max(0.01, b.h) });
      return;
    }
    const ax = Math.abs(sx);
    const ay = Math.abs(sy);
    const uni = Math.sqrt(ax * ay);
    const c = Geom.center(el);
    const nc = { x: o.x + (c.x - o.x) * sx, y: o.y + (c.y - o.y) * sy };
    const f = axisFactors(el.rotation, ax, ay);
    let w = el.w * f.fx;
    let h = el.h * f.fy;
    if (el.type === 'text') {
      el.text.size = clamp(Util.round(el.text.size * uni, 2), 1, 2000);
      el.text.letterSpacing = Util.round(el.text.letterSpacing * uni, 2);
      w = el.w * uni;
      h = el.h * uni;
    } else if (el.type === 'arctext') {
      el.text.size = clamp(Util.round(el.text.size * uni, 2), 1, 2000);
      el.text.letterSpacing = Util.round(el.text.letterSpacing * uni, 2);
      w = h = el.w * uni;
    } else if (el.type === 'line') {
      h = el.h;
    }
    if (op.strokes) {
      if (el.stroke) el.stroke.width = Util.round(el.stroke.width * uni, 2);
      if (el.type === 'rect') el.radius = Util.round(el.radius * uni, 2);
      if (el.shadow) {
        el.shadow.blur = Util.round(el.shadow.blur * uni, 2);
        el.shadow.dx = Util.round(el.shadow.dx * uni, 2);
        el.shadow.dy = Util.round(el.shadow.dy * uni, 2);
      }
      if (el.type === 'line') h = Math.max(1, el.stroke.width);
    }
    el.w = Math.max(0.1, w);
    el.h = Math.max(0.1, h);
    el.x = nc.x - el.w / 2;
    el.y = nc.y - el.h / 2;
    if (el.type === 'text' && op.measure) {
      const lay = Fonts.layoutText(el.text, op.measure);
      resizeKeepingAnchor(el, lay.w, lay.h, 0, 0);
    }
  }

  /** 绕某点旋转（组合与多选：子元素中心绕选区中心转，自身角度累加） */
  function rotateAbout(el, pivot, deg) {
    if (el.type === 'group') {
      el.children.forEach((c) => rotateAbout(c, pivot, deg));
      const b = boundsOf(el.children);
      if (b) Object.assign(el, { x: b.x, y: b.y, w: Math.max(0.01, b.w), h: Math.max(0.01, b.h) });
      return;
    }
    const c = Geom.rotatePoint(Geom.center(el), pivot, deg);
    el.x = c.x - el.w / 2;
    el.y = c.y - el.h / 2;
    el.rotation = Geom.normalizeAngle(el.rotation + deg);
  }

  /** 把元素（或组合）放进新框：普通元素直接改框，组合按比例缩放子元素 */
  function setBox(el, box, opts) {
    if (el.type === 'group') {
      const old = aabb(el);
      if (!old) return;
      const sx = old.w > 0 ? box.w / old.w : 1;
      const sy = old.h > 0 ? box.h / old.h : 1;
      el.children.forEach((c) => scaleAbout(c, { x: old.x, y: old.y }, sx, sy, opts));
      el.children.forEach((c) => translate(c, box.x - old.x, box.y - old.y));
      const b = boundsOf(el.children);
      if (b) Object.assign(el, { x: b.x, y: b.y, w: b.w, h: b.h });
      return;
    }
    el.x = box.x;
    el.y = box.y;
    el.w = Math.max(0.1, box.w);
    el.h = el.type === 'line' ? el.h : Math.max(0.1, box.h);
    if (el.type === 'arctext') el.h = el.w;
  }

  /**
   * 改画布尺寸。mode = 'center'：内容整体居中、不缩放；'fit'：等比缩放内容以适应新画布（描边一起缩放）。
   */
  function resizeCanvas(doc, width, height, mode, measure) {
    const w = clamp(Math.round(width), LIMITS.minCanvas, LIMITS.maxCanvas);
    const h = clamp(Math.round(height), LIMITS.minCanvas, LIMITS.maxCanvas);
    const ow = doc.width;
    const oh = doc.height;
    doc.width = w;
    doc.height = h;
    if (mode === 'fit') {
      const s = Math.min(w / ow, h / oh);
      for (const el of doc.elements) scaleAbout(el, { x: ow / 2, y: oh / 2 }, s, s, { strokes: true, measure });
    }
    const dx = (w - ow) / 2;
    const dy = (h - oh) / 2;
    for (const el of doc.elements) translate(el, dx, dy);
    refreshGroups(doc);
  }

  // ---------- 形状几何（SVG 输出与测试共用） ----------

  function fitPointsToBox(pts, el) {
    const b = Geom.boundsOfPoints(pts);
    return pts.map((p) => ({
      x: el.x + ((p.x - b.x) / (b.w || 1)) * el.w,
      y: el.y + ((p.y - b.y) / (b.h || 1)) * el.h
    }));
  }

  /** 正多边形：顶点朝上，按自身包围盒拉伸到元素框 */
  function polygonPoints(el) {
    const n = clamp(Math.round(el.sides || 6), 3, 12);
    const pts = [];
    for (let i = 0; i < n; i++) {
      const a = ((-90 + (360 * i) / n) * Math.PI) / 180;
      pts.push({ x: Math.cos(a), y: Math.sin(a) });
    }
    return fitPointsToBox(pts, el);
  }

  function starPoints(el) {
    const n = clamp(Math.round(el.points || 5), 3, 24);
    const r = clamp(el.innerRatio || 0.45, 0.1, 0.95);
    const pts = [];
    for (let i = 0; i < n * 2; i++) {
      const a = ((-90 + (180 * i) / n) * Math.PI) / 180;
      const rr = i % 2 ? r : 1;
      pts.push({ x: rr * Math.cos(a), y: rr * Math.sin(a) });
    }
    return fitPointsToBox(pts, el);
  }

  /** 路径元素：把图标坐标映射到元素框后的命令 */
  function pathCommands(el) {
    return Path.transform(Path.toCommands(el.d), Path.fitMatrix(el.src, el));
  }

  // ---------- 品牌文字 ----------

  /** 品牌名的首字母：中文取第一个字，英文取前两个单词的首字母 */
  function deriveInitials(name) {
    const s = String(name || '').trim();
    if (!s) return 'A';
    const first = Array.from(s)[0];
    if (Util.isCjk(first)) return first;
    const words = s.split(/[\s\-_.·]+/).filter(Boolean);
    const letters = words
      .slice(0, 2)
      .map((w) => Array.from(w)[0].toUpperCase())
      .join('');
    return letters || first.toUpperCase();
  }

  /**
   * 一键替换文字：带 role 的文字元素换成新的品牌名 / 标语 / 首字母。
   * @returns {number} 替换的元素个数
   */
  function replaceBrandText(doc, values, measure) {
    let n = 0;
    walk(doc.elements, (el) => {
      if ((el.type !== 'text' && el.type !== 'arctext') || !el.role) return;
      let v;
      if (el.role === 'brand' && values.brand !== undefined) v = values.brand;
      else if (el.role === 'slogan' && values.slogan !== undefined) v = values.slogan;
      else if (el.role === 'initials')
        v = values.initials || (values.brand !== undefined ? deriveInitials(values.brand) : undefined);
      if (v === undefined) return;
      const text = String(v).slice(0, LIMITS.maxText);
      if (!text.trim() && el.role === 'slogan') {
        el.hidden = true;
      } else {
        el.text.content = text;
        if (el.role === 'slogan') el.hidden = false;
      }
      fitText(el, measure, 'align');
      n++;
    });
    refreshGroups(doc);
    return n;
  }

  /** 品牌名（用于导出文件名、标题）：取第一个 role=brand 的文字 */
  function brandName(doc) {
    let name = '';
    walk(doc.elements, (el) => {
      if ((el.type === 'text' || el.type === 'arctext') && el.role === 'brand') {
        name = el.text.content.replace(/\s+/g, ' ').trim();
        return false;
      }
      return true;
    });
    return name;
  }

  /** 文档用到的字体族（去重，按出现顺序） */
  function fontsUsed(doc) {
    const out = [];
    walk(doc.elements, (el) => {
      if ((el.type === 'text' || el.type === 'arctext') && !out.includes(el.text.family)) out.push(el.text.family);
    });
    return out;
  }

  /** 所有用到的颜色（用于「替换颜色」和检查） */
  function colorsUsed(doc) {
    const set = new Set();
    walk(doc.elements, (el) => {
      if (el.type === 'group') return;
      if (el.fill.type !== 'none') set.add(el.fill.color);
      if (el.fill.type === 'linear') set.add(el.fill.color2);
      if (el.stroke.width > 0) set.add(el.stroke.color);
    });
    return Array.from(set);
  }

  /**
   * 按对应表替换文档里用到的颜色（填充、渐变、描边、阴影、背景，精确匹配 HEX）。
   * @param {object} doc
   * @param {Object<string,string>} map 旧 HEX → 新 HEX
   * @returns {number} 替换次数
   */
  function replaceColors(doc, map) {
    let n = 0;
    const swap = (obj, key) => {
      const v = obj[key];
      if (v && map[v] && map[v] !== v) {
        obj[key] = map[v];
        n++;
      }
    };
    walk(doc.elements, (el) => {
      if (el.fill) {
        swap(el.fill, 'color');
        swap(el.fill, 'color2');
      }
      if (el.stroke) swap(el.stroke, 'color');
      if (el.shadow) swap(el.shadow, 'color');
    });
    if (doc.background) swap(doc, 'background');
    return n;
  }

  // ---------- 校验与规范化（导入、读取存储时用） ----------
  // 警告用「代码 + 参数」表示（{code, path, ...}），由界面按当前语言翻译；结构性错误抛出带 code 的 Error。

  function fail(code, params) {
    const e = new Error(code);
    e.code = code;
    e.params = params || {};
    return e;
  }

  function num(v, def, min, max, path, warnings) {
    let n = typeof v === 'number' ? v : Number(v);
    if (!isFinite(n)) {
      if (v !== undefined && warnings) warnings.push({ code: 'invalidNumber', path, value: def });
      n = def;
    }
    if (n < min || n > max) {
      if (warnings) warnings.push({ code: 'clamped', path, min, max });
      n = clamp(n, min, max);
    }
    return n;
  }

  function color(v, def, path, warnings) {
    const c = Color.normalizeHex(v);
    if (!c) {
      if (v !== undefined && warnings) warnings.push({ code: 'invalidColor', path, value: def });
      return def;
    }
    return c;
  }

  function str(v, def, max) {
    if (typeof v !== 'string') return def;
    return Util.stripInvalidXmlChars(v).slice(0, max);
  }

  function oneOf(v, list, def) {
    return list.includes(v) ? v : def;
  }

  /**
   * 规范化单个元素。无法使用的元素（类型未知、路径无效、空组合）返回 null 并记一条警告。
   * @returns {object|null}
   * @throws {Error} code = 'tooDeep' | 'tooMany'
   */
  function normalizeElement(raw, depth, ctx) {
    const w = ctx.warnings;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      w.push({ code: 'skippedNotObject' });
      return null;
    }
    if (!TYPES.includes(raw.type)) {
      w.push({ code: 'skippedType', type: String(raw.type).slice(0, 20) });
      return null;
    }
    if (depth > LIMITS.maxDepth) throw fail('tooDeep', { max: LIMITS.maxDepth });
    ctx.count++;
    if (ctx.count > LIMITS.maxElements) throw fail('tooMany', { max: LIMITS.maxElements });
    const el = baseElement(raw.type);
    let id = typeof raw.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(raw.id) ? raw.id : '';
    if (id && ctx.ids.has(id)) {
      w.push({ code: 'duplicateId', id });
      id = '';
    }
    el.id = id;
    if (id) ctx.ids.add(id);
    const p = 'elements[' + (id || '?') + ']';
    el.name = str(raw.name, typeName(raw.type, ctx.lang), LIMITS.maxName);
    el.x = num(raw.x, 0, -LIMITS.coord, LIMITS.coord, p + '.x', w);
    el.y = num(raw.y, 0, -LIMITS.coord, LIMITS.coord, p + '.y', w);
    el.w = num(raw.w, 100, 0.01, LIMITS.coord, p + '.w', w);
    el.h = num(raw.h, 100, 0.01, LIMITS.coord, p + '.h', w);
    el.rotation = Geom.normalizeAngle(num(raw.rotation, 0, -36000, 36000, p + '.rotation', w));
    el.opacity = num(raw.opacity, 1, 0, 1, p + '.opacity', w);
    el.locked = raw.locked === true;
    el.hidden = raw.hidden === true;
    const f = raw.fill && typeof raw.fill === 'object' ? raw.fill : {};
    el.fill = {
      type: oneOf(f.type, FILL_TYPES, raw.fill === undefined ? el.fill.type : 'solid'),
      color: color(f.color, '#2F6BFF', p + '.fill.color', w),
      color2: color(f.color2, '#7C3AED', p + '.fill.color2', f.type === 'linear' ? w : null),
      angle: num(f.angle, 135, -3600, 3600, p + '.fill.angle', w) % 360
    };
    const s = raw.stroke && typeof raw.stroke === 'object' ? raw.stroke : {};
    el.stroke = {
      color: color(s.color, '#111827', p + '.stroke.color', w),
      width: num(s.width, 0, 0, 500, p + '.stroke.width', w),
      dash: oneOf(s.dash, DASHES, 'solid')
    };
    const sh = raw.shadow && typeof raw.shadow === 'object' ? raw.shadow : {};
    el.shadow = {
      enabled: sh.enabled === true,
      color: color(sh.color, '#000000', p + '.shadow.color', w),
      opacity: num(sh.opacity, 0.25, 0, 1, p + '.shadow.opacity', w),
      blur: num(sh.blur, 12, 0, 200, p + '.shadow.blur', w),
      dx: num(sh.dx, 0, -500, 500, p + '.shadow.dx', w),
      dy: num(sh.dy, 6, -500, 500, p + '.shadow.dy', w)
    };
    switch (raw.type) {
      case 'rect':
        el.radius = num(raw.radius, 0, 0, 10000, p + '.radius', w);
        break;
      case 'polygon':
        el.sides = Math.round(num(raw.sides, 6, 3, 12, p + '.sides', w));
        break;
      case 'star':
        el.points = Math.round(num(raw.points, 5, 3, 24, p + '.points', w));
        el.innerRatio = num(raw.innerRatio, 0.45, 0.1, 0.95, p + '.innerRatio', w);
        break;
      case 'line':
        el.h = Math.max(1, el.stroke.width);
        break;
      case 'path': {
        const d = typeof raw.d === 'string' && raw.d.length <= LIMITS.maxPath ? raw.d : '';
        if (!d || !Path.isValid(d)) {
          w.push({ code: 'skippedPath', name: el.name });
          return null;
        }
        el.d = d;
        const src = raw.src && typeof raw.src === 'object' ? raw.src : Path.bbox(Path.toCommands(d));
        el.src = {
          x: num(src.x, 0, -LIMITS.coord, LIMITS.coord, p + '.src.x', w),
          y: num(src.y, 0, -LIMITS.coord, LIMITS.coord, p + '.src.y', w),
          w: num(src.w, 24, 0.01, LIMITS.coord, p + '.src.w', w),
          h: num(src.h, 24, 0.01, LIMITS.coord, p + '.src.h', w)
        };
        el.iconId = typeof raw.iconId === 'string' && Icons.get(raw.iconId) ? raw.iconId : '';
        el.fillRule = raw.fillRule === 'nonzero' ? 'nonzero' : 'evenodd';
        break;
      }
      case 'text':
      case 'arctext': {
        const t = raw.text && typeof raw.text === 'object' ? raw.text : {};
        const wt = num(t.weight, 400, 100, 900, p + '.text.weight', w);
        el.text = {
          content: str(t.content, '', LIMITS.maxText),
          family: Fonts.FAMILIES.some((x) => x.id === t.family) ? t.family : 'hei',
          size: num(t.size, 48, 1, 2000, p + '.text.size', w),
          weight: Fonts.WEIGHTS.reduce((a, b) => (Math.abs(b - wt) < Math.abs(a - wt) ? b : a)),
          letterSpacing: num(t.letterSpacing, 0, -200, 1000, p + '.text.letterSpacing', w),
          lineHeight: num(t.lineHeight, 1.2, 0.6, 3, p + '.text.lineHeight', w),
          align: oneOf(t.align, ALIGNS, 'center')
        };
        if (raw.type === 'arctext') {
          el.arc = { position: raw.arc && raw.arc.position === 'bottom' ? 'bottom' : 'top' };
          el.h = el.w;
        }
        if (ROLES.includes(raw.role)) el.role = raw.role;
        break;
      }
      case 'group': {
        const kids = Array.isArray(raw.children) ? raw.children : [];
        el.children = kids.map((k) => normalizeElement(k, depth + 1, ctx)).filter(Boolean);
        if (!el.children.length) {
          w.push({ code: 'skippedEmptyGroup', name: el.name });
          return null;
        }
        break;
      }
    }
    return el;
  }

  /**
   * 校验并规范化文档。
   * @param {any} raw
   * @param {{lang?:string}} [opts]
   * @returns {{doc:object, warnings:object[]}}
   * @throws {Error} code = 'docNotObject' | 'noElements' | 'tooDeep' | 'tooMany'
   */
  function normalizeDoc(raw, opts) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw fail('docNotObject');
    if (!Array.isArray(raw.elements)) throw fail('noElements');
    const warnings = [];
    const ctx = { warnings, ids: new Set(), count: 0, lang: (opts && opts.lang) || 'zh' };
    const doc = {
      width: Math.round(num(raw.width, 512, LIMITS.minCanvas, LIMITS.maxCanvas, 'width', warnings)),
      height: Math.round(num(raw.height, 512, LIMITS.minCanvas, LIMITS.maxCanvas, 'height', warnings)),
      background: raw.background ? color(raw.background, '#FFFFFF', 'background', warnings) : null,
      elements: raw.elements.map((e) => normalizeElement(e, 0, ctx)).filter(Boolean),
      nextId: 1
    };
    // nextId 要大于所有 eN 形式的 id，避免以后新建元素撞 id
    let max = 0;
    walk(doc.elements, (el) => {
      const m = /^e(\d+)$/.exec(el.id);
      if (m) max = Math.max(max, Number(m[1]));
    });
    doc.nextId = Math.max(max + 1, Number.isInteger(raw.nextId) && raw.nextId > max ? raw.nextId : 0);
    walk(doc.elements, (el) => {
      if (!el.id) el.id = newId(doc);
    });
    refreshGroups(doc);
    return { doc, warnings };
  }

  return {
    TYPES,
    LIMITS,
    PRESETS,
    FILL_TYPES,
    DASHES,
    ALIGNS,
    ROLES,
    TYPE_NAMES,
    typeName,
    createDoc,
    newId,
    createElement,
    createIcon,
    swapIcon,
    walk,
    find,
    get,
    ancestors,
    selectableAncestor,
    listOf,
    parentIdOf,
    count,
    remove,
    insert,
    reorder,
    moveWithin,
    group,
    ungroup,
    cloneWithNewIds,
    duplicate,
    extract,
    paste,
    aabb,
    boundsOf,
    contentBounds,
    refreshGroups,
    translate,
    resizeKeepingAnchor,
    fitText,
    scaleAbout,
    rotateAbout,
    setBox,
    resizeCanvas,
    polygonPoints,
    starPoints,
    pathCommands,
    deriveInitials,
    replaceBrandText,
    brandName,
    fontsUsed,
    colorsUsed,
    replaceColors,
    fail,
    normalizeElement,
    normalizeDoc
  };
});
