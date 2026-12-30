'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Templates = require('../js/core/templates.js');
const Project = require('../js/core/project.js');
const Doc = require('../js/core/doc.js');
const Palette = require('../js/core/palette.js');

test('至少 8 个起步模板，id 唯一，覆盖要求的版式', () => {
  assert.ok(Templates.TEMPLATES.length >= 8);
  const ids = Templates.TEMPLATES.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length);
  const layouts = new Set(Templates.TEMPLATES.map((t) => t.layout));
  for (const l of ['badge', 'wordmark', 'horizontal', 'seal', 'monogram']) assert.ok(layouts.has(l), l);
});

test('模板里的品牌名都是虚构的「示例」/ Sample', () => {
  for (const t of Templates.TEMPLATES) {
    assert.match(t.zh.name, /^示例/, t.id);
    assert.match(t.en.name, /sample/i, t.id);
    assert.ok(t.zh.title && t.en.title, t.id);
  }
});

test('每个模板中英文都能实例化，通过校验，内容不超出画布', () => {
  for (const t of Templates.TEMPLATES) {
    for (const lang of ['zh', 'en']) {
      const { doc, palette } = Templates.instantiate(t.id, { lang });
      const p = Project.createProject({ name: 'x', doc, palette });
      const r = Project.normalizeProject(JSON.parse(JSON.stringify(p)));
      assert.deepEqual(r.warnings, [], t.id);
      const b = Doc.contentBounds(doc);
      assert.ok(
        b.x >= -1 && b.y >= -1 && b.x + b.w <= doc.width + 1 && b.y + b.h <= doc.height + 1,
        t.id + ' ' + lang + ' ' + JSON.stringify(b)
      );
      const [w, h] = Templates.SIZES[t.layout];
      assert.deepEqual([doc.width, doc.height], [w, h]);
    }
  }
});

test('一键替换文字：模板的品牌名、标语可替换，首字母自动更新', () => {
  for (const t of Templates.TEMPLATES) {
    const { doc } = Templates.instantiate(t.id, { lang: 'zh' });
    const n = Doc.replaceBrandText(doc, { brand: '示例物业', slogan: '新标语' });
    if (t.layout === 'appicon') {
      assert.equal(n, 0, '应用图标只有图形，没有可替换的文字');
      continue;
    }
    assert.ok(n >= 1, t.id);
    let found = false;
    Doc.walk(doc.elements, (el) => {
      if (el.role === 'brand' && el.text.content === '示例物业') found = true;
      if (el.role === 'initials' && el.text.content === '示') found = true;
    });
    assert.ok(found, t.id);
  }
});

test('实例化时可传入品牌名与当前色卡', () => {
  const palette = Palette.createPalette({ base: '#16A34A' });
  const r = Templates.instantiate('property-horizontal', { brand: '示例广场', palette });
  assert.equal(r.brand, '示例广场');
  assert.equal(r.palette.base, '#16A34A');
  assert.equal(Doc.brandName(r.doc), '示例广场');
  assert.throws(() => Templates.instantiate('nope'));
  assert.throws(() => Templates.build('nope', {}));
});

test('长品牌名会自动缩小字号以放进版式', () => {
  const short = Templates.instantiate('wordmark', { brand: '示例' }).doc;
  const long = Templates.instantiate('wordmark', { brand: '示例品牌示例品牌示例品牌示例' }).doc;
  const size = (doc) => doc.elements.find((e) => e.role === 'brand').text.size;
  assert.ok(size(long) < size(short));
  const b = Doc.contentBounds(long);
  assert.ok(b.x >= 0 && b.x + b.w <= long.width);
});
