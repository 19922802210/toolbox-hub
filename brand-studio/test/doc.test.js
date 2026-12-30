'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Doc = require('../js/core/doc.js');
const Geom = require('../js/core/geometry.js');
const Path = require('../js/core/path.js');

const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= (eps || 1e-6), (msg || '') + ' ' + a + ' vs ' + b);

function sample() {
  const doc = Doc.createDoc({ width: 400, height: 300 });
  const a = Doc.createElement(doc, 'rect', { x: 10, y: 10, w: 50, h: 40 });
  const b = Doc.createElement(doc, 'ellipse', { x: 100, y: 50, w: 60, h: 60 });
  const c = Doc.createElement(doc, 'text', { text: { content: 'AB', size: 40 } });
  doc.elements.push(a, b, c);
  return { doc, a, b, c };
}

test('新建文档与元素：默认值、递增 id、默认名称', () => {
  const doc = Doc.createDoc({ width: 99999, height: 2 });
  assert.equal(doc.width, Doc.LIMITS.maxCanvas);
  assert.equal(doc.height, Doc.LIMITS.minCanvas);
  const r1 = Doc.createElement(doc, 'rect', {});
  doc.elements.push(r1);
  const r2 = Doc.createElement(doc, 'rect', {});
  assert.equal(r1.id, 'e1');
  assert.equal(r2.id, 'e2');
  assert.equal(r1.name, '矩形 1');
  assert.equal(r2.name, '矩形 2');
  assert.equal(Doc.createElement(doc, 'star', {}, { lang: 'en' }).name, 'Star 1');
  assert.throws(() => Doc.createElement(doc, 'blob', {}));
  for (const t of Doc.TYPES) assert.ok(Doc.TYPE_NAMES.zh[t] && Doc.TYPE_NAMES.en[t], t);
});

test('图标元素：框贴合图标、线性图标描边随尺寸等比、默认值不共享对象', () => {
  const doc = Doc.createDoc();
  const a = Doc.createIcon(doc, 'house', { cx: 100, cy: 100, size: 120, color: '#123456' });
  const b = Doc.createIcon(doc, 'heart', { cx: 300, cy: 100, size: 60 });
  near(Math.max(a.w, a.h), 120, 1e-9);
  assert.equal(a.fill.type, 'none');
  // 房子图标（含半个描边）宽 19 网格单位：120 / 19 × 2 ≈ 12.6
  assert.ok(Math.abs(a.stroke.width - 12.6) < 0.05, String(a.stroke.width));
  assert.equal(b.fill.type, 'solid');
  assert.equal(b.stroke.width, 0);
  assert.notEqual(a.src, b.src);
  // 渲染后的几何（加半个描边）正好落在框里
  const bb = Path.bbox(Doc.pathCommands(a));
  // 描边宽度保留 1 位小数，所以允许 0.05 的误差
  near(bb.x - a.stroke.width / 2, a.x, 0.05);
  near(bb.w + a.stroke.width, a.w, 0.05);
  assert.ok(Doc.swapIcon(a, 'leaf'));
  assert.equal(a.iconId, 'leaf');
  near(Math.max(a.w, a.h), 120, 1e-9);
});

test('查找、祖先链、可选中的祖先', () => {
  const { doc, a, b } = sample();
  const gid = Doc.group(doc, [a.id, b.id]);
  assert.equal(Doc.find(doc, a.id).parent.id, gid);
  assert.deepEqual(
    Doc.ancestors(doc, a.id).map((x) => x.id),
    [gid]
  );
  assert.equal(Doc.selectableAncestor(doc, a.id, null), gid);
  assert.equal(Doc.selectableAncestor(doc, a.id, gid), a.id);
  assert.equal(Doc.selectableAncestor(doc, 'nope', null), null);
  assert.equal(Doc.parentIdOf(doc, a.id), gid);
  assert.equal(Doc.count(doc), 4);
});

test('组合与取消组合：位置、顺序、透明度继承', () => {
  const { doc, a, b, c } = sample();
  const gid = Doc.group(doc, [a.id, b.id]);
  assert.deepEqual(
    doc.elements.map((e) => e.id),
    [gid, c.id]
  );
  const g = Doc.get(doc, gid);
  assert.deepEqual([g.x, g.y, g.w, g.h], [10, 10, 150, 100]);
  g.opacity = 0.5;
  const kids = Doc.ungroup(doc, gid);
  assert.deepEqual(kids, [a.id, b.id]);
  assert.deepEqual(
    doc.elements.map((e) => e.id),
    [a.id, b.id, c.id]
  );
  assert.equal(a.opacity, 0.5);
  assert.deepEqual(Doc.ungroup(doc, a.id), []);
});

test('层级：上移、下移、置顶、置底（多选保持相对顺序）', () => {
  const { doc, a, b, c } = sample();
  const ids = () => doc.elements.map((e) => e.id);
  Doc.reorder(doc, [a.id], 'up');
  assert.deepEqual(ids(), [b.id, a.id, c.id]);
  Doc.reorder(doc, [a.id], 'top');
  assert.deepEqual(ids(), [b.id, c.id, a.id]);
  Doc.reorder(doc, [a.id, c.id], 'bottom');
  assert.deepEqual(ids(), [c.id, a.id, b.id]);
  Doc.reorder(doc, [b.id], 'down');
  assert.deepEqual(ids(), [c.id, b.id, a.id]);
  Doc.reorder(doc, [c.id], 'down');
  assert.deepEqual(ids(), [c.id, b.id, a.id], '已在最底层时不动');
  Doc.moveWithin(doc, c.id, 2);
  assert.deepEqual(ids(), [b.id, a.id, c.id]);
});

test('复制、提取、粘贴：新 id、偏移、组合内部也换 id', () => {
  const { doc, a, b } = sample();
  const gid = Doc.group(doc, [a.id, b.id]);
  const [copyId] = Doc.duplicate(doc, [gid], 16, 16);
  const copy = Doc.get(doc, copyId);
  assert.notEqual(copyId, gid);
  assert.equal(copy.children.length, 2);
  copy.children.forEach((k) => assert.ok(![a.id, b.id].includes(k.id)));
  near(copy.children[0].x, a.x + 16);
  const clip = Doc.extract(doc, [gid]);
  const pasted = Doc.paste(doc, clip, null, 32, 0);
  assert.equal(pasted.length, 1);
  const all = [];
  Doc.walk(doc.elements, (e) => all.push(e.id));
  assert.equal(new Set(all).size, all.length, 'id 唯一');
});

test('删除：任意层级，清理空组合', () => {
  const { doc, a, b, c } = sample();
  const gid = Doc.group(doc, [a.id, b.id]);
  Doc.remove(doc, [a.id]);
  assert.equal(Doc.get(doc, gid).children.length, 1);
  Doc.remove(doc, [b.id]);
  assert.equal(Doc.get(doc, gid), null, '组合空了就删掉');
  assert.deepEqual(
    doc.elements.map((e) => e.id),
    [c.id]
  );
});

test('包围盒：旋转元素与组合', () => {
  const { doc, a, b } = sample();
  a.rotation = 90;
  const bb = Doc.aabb(a);
  near(bb.w, 40);
  near(bb.h, 50);
  const gid = Doc.group(doc, [a.id, b.id]);
  const g = Doc.aabb(Doc.get(doc, gid));
  assert.deepEqual(g, Geom.union([Doc.aabb(a), Doc.aabb(b)]));
});

test('缩放：等比缩放组合时子元素位置与尺寸按比例变化，描边可选缩放', () => {
  const { doc, a, b } = sample();
  a.stroke.width = 4;
  const gid = Doc.group(doc, [a.id, b.id]);
  const g = Doc.get(doc, gid);
  Doc.setBox(g, { x: 10, y: 10, w: 300, h: 200 });
  near(a.w, 100);
  near(a.h, 80);
  near(b.x, 10 + 90 * 2);
  assert.equal(a.stroke.width, 4, '默认不缩放描边');
  Doc.scaleAbout(a, { x: 0, y: 0 }, 0.5, 0.5, { strokes: true });
  assert.equal(a.stroke.width, 2);
  // 旋转 90° 的元素做非等比缩放：局部宽高互换对应
  const r = Doc.createElement(doc, 'rect', { x: 0, y: 0, w: 100, h: 20, rotation: 90 });
  Doc.scaleAbout(r, { x: 50, y: 10 }, 2, 1);
  near(r.w, 100);
  near(r.h, 40);
});

test('旋转：多选绕中心旋转后，元素中心随之转动、角度累加', () => {
  const doc = Doc.createDoc();
  const r = Doc.createElement(doc, 'rect', { x: 90, y: 0, w: 20, h: 20 });
  // 画布坐标 y 向下，+90° 是顺时针：正上方的点转到右边
  Doc.rotateAbout(r, { x: 100, y: 100 }, 90);
  near(r.x + r.w / 2, 190);
  near(r.y + r.h / 2, 100);
  assert.equal(r.rotation, 90);
  Doc.rotateAbout(r, { x: 100, y: 100 }, 270);
  assert.equal(r.rotation, 0);
});

test('文字框：按内容重算尺寸，左对齐固定左边、右对齐固定右边', () => {
  const doc = Doc.createDoc();
  const t = Doc.createElement(doc, 'text', { text: { content: '示例', size: 50, align: 'left' } });
  t.x = 100;
  t.y = 100;
  Doc.fitText(t);
  const left = t.x;
  t.text.content = '示例品牌';
  Doc.fitText(t);
  near(t.x, left);
  near(t.w, 200);
  t.text.align = 'right';
  const right = t.x + t.w;
  t.text.content = '示';
  Doc.fitText(t);
  near(t.x + t.w, right);
  t.text.content = '一\n二\n三';
  Doc.fitText(t);
  near(t.h, 3 * 50 * 1.2);
});

test('改画布尺寸：居中与等比适应', () => {
  const { doc, a } = sample();
  Doc.resizeCanvas(doc, 800, 300, 'center');
  near(a.x, 210);
  const d2 = Doc.createDoc({ width: 100, height: 100 });
  const r = Doc.createElement(d2, 'rect', { x: 0, y: 0, w: 100, h: 100, stroke: { width: 10 } });
  d2.elements.push(r);
  Doc.resizeCanvas(d2, 200, 400, 'fit');
  near(r.w, 200);
  near(r.y, 100);
  assert.equal(r.stroke.width, 20);
});

test('多边形与星形顶点贴合元素框', () => {
  const doc = Doc.createDoc();
  const p = Doc.createElement(doc, 'polygon', { x: 10, y: 20, w: 100, h: 80, sides: 3 });
  const b = Geom.boundsOfPoints(Doc.polygonPoints(p));
  near(b.x, 10);
  near(b.y, 20);
  near(b.w, 100);
  near(b.h, 80);
  const s = Doc.createElement(doc, 'star', { x: 0, y: 0, w: 50, h: 50, points: 6 });
  assert.equal(Doc.starPoints(s).length, 12);
});

test('品牌文字：首字母、一键替换、品牌名与字体统计', () => {
  assert.equal(Doc.deriveInitials('示例咖啡'), '示');
  assert.equal(Doc.deriveInitials('sample studio'), 'SS');
  assert.equal(Doc.deriveInitials('Lab'), 'L');
  assert.equal(Doc.deriveInitials(''), 'A');
  const doc = Doc.createDoc();
  const brand = Doc.createElement(doc, 'text', { role: 'brand', text: { content: '示例品牌', align: 'center' } });
  const slogan = Doc.createElement(doc, 'text', { role: 'slogan', text: { content: '标语', family: 'song' } });
  const ini = Doc.createElement(doc, 'text', { role: 'initials', text: { content: '示' } });
  const plain = Doc.createElement(doc, 'text', { text: { content: '不变' } });
  doc.elements.push(brand, slogan, ini, plain);
  const n = Doc.replaceBrandText(doc, { brand: 'Sample Coffee', slogan: '' });
  assert.equal(n, 3);
  assert.equal(brand.text.content, 'Sample Coffee');
  assert.equal(ini.text.content, 'SC');
  assert.equal(slogan.hidden, true, '标语清空时隐藏');
  assert.equal(plain.text.content, '不变');
  assert.equal(Doc.brandName(doc), 'Sample Coffee');
  assert.deepEqual(Doc.fontsUsed(doc), ['hei', 'song']);
});

test('规范化：修正非法值、丢弃坏元素、重新分配重复 id、计算 nextId', () => {
  const raw = {
    width: 512,
    height: 512,
    background: 'nope',
    elements: [
      { id: 'e7', type: 'rect', x: 'abc', y: 1e9, w: 10, h: 10, fill: { type: 'solid', color: '#zzz' }, opacity: 3 },
      { id: 'e7', type: 'ellipse', x: 0, y: 0, w: 5, h: 5 },
      { type: 'unknown' },
      { id: 'p1', type: 'path', d: 'M 0 0 L' },
      { id: 'g1', type: 'group', children: [] },
      { id: 't1', type: 'text', text: { content: 'A\u0000B', weight: 650, family: 'comic' }, role: 'brand' },
      'junk'
    ]
  };
  const { doc, warnings } = Doc.normalizeDoc(raw);
  assert.equal(doc.elements.length, 3);
  const [r, e, t] = doc.elements;
  assert.equal(r.x, 0);
  assert.equal(r.y, Doc.LIMITS.coord);
  assert.equal(r.opacity, 1);
  assert.equal(r.fill.color, '#2F6BFF');
  assert.notEqual(e.id, 'e7');
  assert.equal(t.text.content, 'AB');
  assert.equal(t.text.family, 'hei');
  assert.equal(t.text.weight, 600);
  assert.equal(t.role, 'brand');
  assert.ok(doc.nextId > 7);
  assert.equal(doc.background, '#FFFFFF');
  const codes = warnings.map((w) => w.code);
  for (const c of [
    'invalidNumber',
    'clamped',
    'invalidColor',
    'duplicateId',
    'skippedType',
    'skippedPath',
    'skippedEmptyGroup',
    'skippedNotObject'
  ]) {
    assert.ok(codes.includes(c), c);
  }
});

test('规范化：结构错误与上限', () => {
  assert.throws(
    () => Doc.normalizeDoc(null),
    (e) => e.code === 'docNotObject'
  );
  assert.throws(
    () => Doc.normalizeDoc({ elements: 'x' }),
    (e) => e.code === 'noElements'
  );
  let deep = { type: 'rect' };
  for (let i = 0; i < 12; i++) deep = { type: 'group', children: [deep] };
  assert.throws(
    () => Doc.normalizeDoc({ elements: [deep] }),
    (e) => e.code === 'tooDeep'
  );
  const many = Array.from({ length: Doc.LIMITS.maxElements + 1 }, () => ({ type: 'rect' }));
  assert.throws(
    () => Doc.normalizeDoc({ elements: many }),
    (e) => e.code === 'tooMany'
  );
});

test('按对应表替换颜色：填充、渐变终点、描边、阴影、背景', () => {
  const doc = Doc.createDoc({ background: '#111111' });
  const r = Doc.createElement(doc, 'rect', {
    fill: { type: 'linear', color: '#AAAAAA', color2: '#BBBBBB' },
    stroke: { color: '#AAAAAA', width: 2 },
    shadow: { color: '#AAAAAA' }
  });
  const other = Doc.createElement(doc, 'ellipse', { fill: { type: 'solid', color: '#123456' } });
  doc.elements.push(r, other);
  const n = Doc.replaceColors(doc, { '#AAAAAA': '#FF0000', '#BBBBBB': '#00FF00', '#111111': '#222222' });
  assert.equal(n, 5);
  assert.equal(r.fill.color, '#FF0000');
  assert.equal(r.fill.color2, '#00FF00');
  assert.equal(r.stroke.color, '#FF0000');
  assert.equal(r.shadow.color, '#FF0000');
  assert.equal(doc.background, '#222222');
  assert.equal(other.fill.color, '#123456');
});
