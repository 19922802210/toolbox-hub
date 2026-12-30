'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Doc = require('../js/core/doc.js');
const Svg = require('../js/core/svg.js');
const Templates = require('../js/core/templates.js');
const { parseXml, walkXml, textContent } = require('./helpers/xml.js');

function richDoc() {
  const doc = Doc.createDoc({ width: 600, height: 400, background: '#FAFAFA' });
  const add = (type, props) => {
    const el = Doc.createElement(doc, type, props);
    doc.elements.push(el);
    return el;
  };
  add('rect', {
    x: 10,
    y: 10,
    w: 100,
    h: 60,
    radius: 12,
    fill: { type: 'linear', color: '#FF0000', color2: '#0000FF', angle: 90 }
  });
  add('ellipse', {
    x: 150,
    y: 10,
    w: 80,
    h: 80,
    fill: { type: 'none' },
    stroke: { color: '#111111', width: 6, dash: 'dashed' }
  });
  add('polygon', { x: 250, y: 10, w: 80, h: 80, sides: 6, rotation: 15 });
  add('star', { x: 350, y: 10, w: 80, h: 80, shadow: { enabled: true, blur: 10, dy: 4 } });
  add('line', { x: 10, y: 120, w: 200, stroke: { color: '#222222', width: 8, dash: 'dotted' } });
  const icon = Doc.createIcon(doc, 'coffee', { cx: 300, cy: 200, size: 100, color: '#333333' });
  doc.elements.push(icon);
  add('text', {
    role: 'brand',
    x: 20,
    y: 250,
    text: { content: '示例 <品牌> & "咖啡"\n第二行', size: 40, letterSpacing: 4, align: 'left' },
    opacity: 0.8
  });
  const arc = add('arctext', {
    x: 400,
    y: 150,
    w: 180,
    h: 180,
    text: { content: 'ABC', size: 24 },
    arc: { position: 'bottom' }
  });
  const hidden = add('rect', { x: 0, y: 0, w: 5, h: 5, hidden: true, name: 'HIDDEN' });
  const a = add('rect', { x: 500, y: 300, w: 20, h: 20 });
  const b = add('rect', { x: 530, y: 300, w: 20, h: 20 });
  const gid = Doc.group(doc, [a.id, b.id]);
  Doc.get(doc, gid).opacity = 0.5;
  return { doc, arc, hidden, gid };
}

test('导出的 SVG 是格式良好的 XML，带 xmlns、viewBox、宽高与标题', () => {
  const { doc } = richDoc();
  const svg = Svg.toSvg(doc, { title: '示例 & 品牌' });
  assert.ok(svg.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  const root = parseXml(svg);
  assert.equal(root.name, 'svg');
  assert.equal(root.attrs.xmlns, 'http://www.w3.org/2000/svg');
  assert.equal(root.attrs.viewBox, '0 0 600 400');
  assert.equal(root.attrs.width, '600');
  assert.equal(root.children[0].name, 'title');
  assert.equal(root.children[0].text, '示例 & 品牌');
});

test('导出不含编辑器内部属性、热区和隐藏元素', () => {
  const { doc } = richDoc();
  const svg = Svg.toSvg(doc);
  const root = parseXml(svg);
  walkXml(root, (n) => {
    for (const k of Object.keys(n.attrs)) {
      assert.ok(!k.startsWith('data-'), 'data 属性：' + k);
      assert.notEqual(k, 'class');
      assert.notEqual(k, 'pointer-events');
    }
  });
  assert.ok(!svg.includes('bs-hit'));
  assert.ok(!svg.includes('HIDDEN'));
  assert.equal(svg.match(/<rect /g).length, 1 + 1 + 2, '背景 + 渐变矩形 + 组合里两个（隐藏的不输出）');
});

test('文字内容正确转义、多行用 tspan、保留空白', () => {
  const { doc } = richDoc();
  const svg = Svg.toSvg(doc);
  assert.ok(svg.includes('示例 &lt;品牌&gt; &amp; &quot;咖啡&quot;'));
  const root = parseXml(svg);
  let textNode = null;
  walkXml(root, (n) => {
    if (n.name === 'text' && n.children.some((c) => c.name === 'tspan')) textNode = n;
  });
  assert.ok(textNode);
  assert.equal(textNode.children.length, 2);
  assert.equal(textContent(textNode.children[0]), '示例 <品牌> & "咖啡"');
  assert.equal(textNode.attrs['xml:space'], 'preserve');
  assert.equal(textNode.attrs['letter-spacing'], '4');
  assert.match(textNode.attrs['font-family'], /PingFang SC/);
  assert.equal(textNode.attrs.opacity, '0.8');
});

test('渐变与阴影：defs 里定义、引用的 id 都存在', () => {
  const { doc } = richDoc();
  const root = parseXml(Svg.toSvg(doc, { prefix: 'x' }));
  const ids = new Set();
  const refs = [];
  walkXml(root, (n) => {
    if (n.attrs.id) ids.add(n.attrs.id);
    for (const v of Object.values(n.attrs)) {
      const m = /url\(#([^)]+)\)/.exec(v);
      if (m) refs.push(m[1]);
    }
  });
  assert.ok(refs.length >= 2);
  refs.forEach((r) => assert.ok(ids.has(r), '缺少定义：' + r));
  assert.ok(ids.has('x-g1'));
  assert.ok(ids.has('x-f1'));
});

test('描边样式：虚线、点线、圆头', () => {
  const svg = Svg.toSvg(richDoc().doc);
  assert.match(svg, /stroke-dasharray="18 12"/);
  assert.match(svg, /stroke-dasharray="0 16"/);
  assert.match(svg, /<line [^>]*stroke-linecap="round"/);
});

test('环形文字逐字输出，底部文字从左到右排列', () => {
  const { doc, arc } = richDoc();
  const items = Svg.arcLayout(arc);
  assert.equal(items.length, 3);
  assert.ok(items[0].angle > items[1].angle && items[1].angle > items[2].angle, '底部文字角度递减（从左往右）');
  assert.ok(Math.abs(items[1].angle) < 1e-9, '奇数个字时中间的字在正下方');
  arc.arc.position = 'top';
  const top = Svg.arcLayout(arc);
  assert.ok(top[0].angle < top[2].angle);
  const svg = Svg.toSvg(doc);
  assert.equal((svg.match(/>A<\/text>|>B<\/text>|>C<\/text>/g) || []).length, 3);
});

test('组合输出为 <g>，带透明度；组合为空或全隐藏时不输出', () => {
  const { doc, gid } = richDoc();
  const svg = Svg.toSvg(doc);
  assert.match(svg, /<g opacity="0.5">/);
  Doc.get(doc, gid).children.forEach((c) => (c.hidden = true));
  assert.doesNotMatch(Svg.toSvg(doc), /<g opacity="0.5">/);
});

test('编辑器模式：每个元素带 data-id，锁定元素不接收点击，热区存在', () => {
  const { doc } = richDoc();
  const first = doc.elements[0];
  first.locked = true;
  const { defs, body } = Svg.renderContent(doc, { mode: 'editor', prefix: 'ed' });
  const root = parseXml('<svg xmlns="http://www.w3.org/2000/svg">' + defs + body + '</svg>');
  const ids = [];
  walkXml(root, (n) => {
    if (n.attrs['data-id']) ids.push(n.attrs['data-id']);
  });
  assert.ok(ids.includes(first.id));
  assert.ok(body.includes('data-id="' + first.id + '" pointer-events="none"'));
  assert.ok(body.includes('class="bs-hit"'));
});

test('只导出选中元素、裁剪 viewBox、指定背景色', () => {
  const { doc } = richDoc();
  const id = doc.elements[0].id;
  const svg = Svg.toSvg(doc, { onlyIds: [id], viewBox: [10, 10, 100, 60], background: '#000000' });
  const root = parseXml(svg);
  assert.equal(root.attrs.viewBox, '10 10 100 60');
  assert.equal(root.attrs.width, '100');
  const rects = [];
  walkXml(root, (n) => n.name === 'rect' && rects.push(n));
  assert.equal(rects.length, 2);
  assert.equal(rects[0].attrs.fill, '#000000');
  const sq = Svg.squareViewBox({ x: 0, y: 0, w: 200, h: 100 }, 0.1);
  assert.equal(sq[2], sq[3]);
  assert.ok(Math.abs(sq[2] - 250) < 1e-9);
  assert.ok(Math.abs(sq[0] + 25) < 1e-9);
});

test('所有模板导出的 SVG 都能被解析，且数字最多两位小数', () => {
  for (const t of Templates.TEMPLATES) {
    for (const lang of ['zh', 'en']) {
      const { doc } = Templates.instantiate(t.id, { lang });
      const svg = Svg.toSvg(doc, { title: t[lang].name });
      parseXml(svg);
      assert.doesNotMatch(svg, /\d\.\d{3,}/, t.id + ' 有超过两位的小数');
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, t.id);
    }
  }
});

test('XML 不允许的控制字符会被清掉', () => {
  const doc = Doc.createDoc();
  const t = Doc.createElement(doc, 'text', { text: { content: 'A\u0001B\uFFFE' } });
  doc.elements.push(t);
  const svg = Svg.toSvg(doc);
  parseXml(svg);
  assert.ok(svg.includes('>AB<'));
});
