'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Icons = require('../js/core/icons.js');
const Path = require('../js/core/path.js');

const REQUIRED = [
  'building',
  'shopping-bag',
  'key',
  'shield',
  'leaf',
  'coffee',
  'wrench',
  'chat',
  'lightning',
  'heart',
  'star',
  'landmark',
  'house',
  'car',
  'tree',
  'mountain',
  'wave',
  'gear'
];

test('至少 40 个图标，id 唯一，包含需求列出的图标', () => {
  assert.ok(Icons.LIST.length >= 40, String(Icons.LIST.length));
  const ids = Icons.LIST.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of REQUIRED) assert.ok(Icons.get(id), id);
});

test('每个图标：中英文名、分类、风格、关键词齐全，路径能解析且落在 24 网格内', () => {
  for (const ic of Icons.LIST) {
    assert.ok(ic.zh && ic.en, ic.id);
    assert.ok(Icons.CATEGORIES.includes(ic.cat), ic.id);
    assert.ok(['line', 'solid'].includes(ic.style), ic.id);
    assert.ok(ic.tags.split(' ').length >= 2, ic.id);
    const b = Path.bbox(Path.toCommands(ic.d));
    assert.ok(b.x >= 0.5 && b.y >= 0.5 && b.x + b.w <= 23.5 && b.y + b.h <= 23.5, ic.id + ' ' + JSON.stringify(b));
    assert.ok(b.w >= 8 && b.h >= 8, ic.id + ' 太小');
    assert.doesNotMatch(ic.d, /[^MmLlHhVvCcSsQqTtAaZz0-9.,\s-]/, ic.id);
  }
});

test('bounds 返回副本，修改不影响缓存', () => {
  const a = Icons.bounds('star');
  a.x = 999;
  assert.notEqual(Icons.bounds('star').x, 999);
  assert.equal(Icons.bounds('nope'), null);
});

test('搜索：中文名、英文名、关键词前缀、分类过滤', () => {
  assert.deepEqual(
    Icons.search('咖啡').map((i) => i.id),
    ['coffee']
  );
  assert.ok(Icons.search('Shop').some((i) => i.id === 'shopping-bag'));
  assert.ok(Icons.search('real').some((i) => i.id === 'house'));
  assert.ok(Icons.search('', 'food').every((i) => i.cat === 'food'));
  assert.equal(Icons.search('', 'all').length, Icons.LIST.length);
  assert.ok(Icons.byTags(['pet']).includes('paw'));
});
