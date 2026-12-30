'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Generator = require('../js/core/generator.js');
const Project = require('../js/core/project.js');
const Doc = require('../js/core/doc.js');
const Icons = require('../js/core/icons.js');
const Svg = require('../js/core/svg.js');
const { parseXml } = require('./helpers/xml.js');

const input = { name: '示例咖啡', slogan: '每日新鲜', industry: 'cafe', keywords: '温暖 复古', seed: 42, lang: 'zh' };

test('确定性：同样的输入和种子，结果完全相同', () => {
  const a = Generator.generate(input);
  const b = Generator.generate(Object.assign({}, input));
  assert.deepEqual(a, b);
  assert.equal(Svg.toSvg(a[0].doc), Svg.toSvg(b[0].doc));
});

test('换种子或换输入，结果不同', () => {
  const a = Generator.generate(input);
  const b = Generator.generate(Object.assign({}, input, { seed: 43 }));
  const c = Generator.generate(Object.assign({}, input, { name: '示例茶馆' }));
  assert.notDeepEqual(
    a.map((x) => [x.layout, x.icon, x.base]),
    b.map((x) => [x.layout, x.icon, x.base])
  );
  assert.notDeepEqual(
    a.map((x) => x.base),
    c.map((x) => x.base)
  );
});

test('默认 6 个候选，版式各不相同，品牌名写进文档', () => {
  const list = Generator.generate(input);
  assert.equal(list.length, 6);
  assert.equal(new Set(list.map((x) => x.layout)).size, 6);
  for (const c of list) {
    const names = [];
    Doc.walk(c.doc.elements, (el) => {
      if (el.text && (el.role === 'brand' || el.role === 'initials')) names.push(el.text.content);
    });
    // 应用图标版式只有图形（品牌名保存在项目名里），其他版式都要带上品牌名或首字母
    if (c.layout === 'appicon') assert.equal(names.length, 0);
    else assert.ok(names.includes('示例咖啡') || names.includes('示'), c.layout);
  }
});

test('行业决定图标池：咖啡茶饮只用饮品相关图标', () => {
  const pool = new Set(Icons.byTags(['cafe', 'drink', 'tea']));
  for (let seed = 1; seed <= 5; seed++) {
    for (const c of Generator.generate(Object.assign({}, input, { seed }))) assert.ok(pool.has(c.icon), c.icon);
  }
});

test('风格关键词：中英文同义词与 id 都能识别，未知词忽略', () => {
  assert.deepEqual(Generator.parseKeywords('简约，科技 / luxury foo'), ['minimal', 'tech', 'luxury']);
  assert.deepEqual(Generator.parseKeywords(['playful', '可爱']), ['playful']);
  assert.deepEqual(Generator.parseKeywords(''), []);
});

test('风格影响字体：国风只用楷体 / 宋体', () => {
  const list = Generator.generate({ name: '示例茶庄', industry: 'cafe', keywords: '国风', seed: 3 });
  list.forEach((c) => assert.ok(['kai', 'song'].includes(c.font), c.font));
});

test('每个候选都能通过项目校验，并导出合法 SVG', () => {
  for (const kw of ['', '简约', '活泼 科技', 'luxury']) {
    for (const c of Generator.generate({
      name: 'Sample Studio',
      industry: 'studio',
      keywords: kw,
      seed: 9,
      lang: 'en'
    })) {
      const p = Project.createProject({ name: 'x', doc: c.doc, palette: c.palette });
      const r = Project.normalizeProject(JSON.parse(JSON.stringify(p)));
      assert.deepEqual(r.warnings, [], c.layout + ' ' + JSON.stringify(r.warnings));
      parseXml(Svg.toSvg(c.doc));
    }
  }
});

test('边界：空品牌名用默认名，未知行业回退到通用，count 限制在 1~12', () => {
  const a = Generator.generate({ name: '   ', industry: 'nope', seed: 1, count: 50 });
  assert.equal(a.length, 12);
  assert.equal(Generator.generate({ name: 'x', count: 0, seed: 1 }).length, 6);
  const names = [];
  Doc.walk(a[0].doc.elements, (el) => el.role === 'brand' && names.push(el.text.content));
  assert.ok(names.length === 0 || names[0] === '示例品牌');
});
