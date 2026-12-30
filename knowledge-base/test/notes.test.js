'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const NT = require('../js/core/kb-notes.js');
const F = require('../js/core/kb-fuzzy.js');
const U = require('../js/core/kb-util.js');

test('标题校验：空、非法字符、过长、重名（大小写不敏感）', () => {
  const taken = new Set([U.titleKey('已存在')]);
  const isTaken = (k) => taken.has(k);
  assert.deepEqual(NT.validateTitle('  ', isTaken), { ok: false, error: 'empty' });
  assert.equal(NT.validateTitle('a/b', isTaken).error, 'chars');
  assert.equal(NT.validateTitle('a [x] #y', isTaken).chars, '[ ] #');
  assert.equal(NT.validateTitle('x'.repeat(121), isTaken).error, 'long');
  assert.equal(NT.validateTitle('已存在', isTaken).error, 'duplicate');
  assert.deepEqual(NT.validateTitle('读书笔记：《示例书名》（第 2 版）', isTaken), { ok: true });
  assert.equal(NT.cleanTitle('a/b:c?  d'), 'a b c d');
  assert.equal(NT.cleanTitle(' :: ', '默认'), '默认');
});

test('uniqueTitle：依次加编号', () => {
  const taken = new Set(['a', 'a (2)'].map(U.titleKey));
  assert.equal(
    NT.uniqueTitle('A', (k) => taken.has(k)),
    'A (3)'
  );
  assert.equal(
    NT.uniqueTitle('新的', (k) => taken.has(k)),
    '新的'
  );
});

test('文件夹：移动路径、防止移进自己、补全上级、树形与计数', () => {
  assert.equal(NT.movePath('a/b/c', 'a/b', 'x'), 'x/c');
  assert.equal(NT.movePath('a/b', 'a/b', 'x/y'), 'x/y');
  assert.equal(NT.movePath('a/bc', 'a/b', 'x'), 'a/bc');
  assert.equal(NT.canMoveFolder('a', 'a/b'), false);
  assert.equal(NT.canMoveFolder('a', 'a'), false);
  assert.equal(NT.canMoveFolder('a/b', 'a'), false);
  assert.equal(NT.canMoveFolder('a/b', ''), true);
  assert.equal(NT.canMoveFolder('a/b', 'c'), true);
  assert.deepEqual(NT.withAncestors(['a/b/c', 'x']).sort(), ['a', 'a/b', 'a/b/c', 'x']);
  const tree = NT.folderTree(
    ['规程/夜间', '入职', '项目'],
    new Map([
      ['规程', 2],
      ['规程/夜间', 1],
      ['入职', 3]
    ])
  );
  assert.deepEqual(
    tree.map((n) => [n.name, n.count, n.total]),
    [
      ['规程', 2, 3],
      ['入职', 3, 3],
      ['项目', 0, 0]
    ]
  );
  assert.equal(tree[0].children[0].path, '规程/夜间');
  assert.equal(NT.isUnder('a/b', 'a'), true);
  assert.equal(NT.isUnder('ab', 'a'), false);
  assert.equal(NT.isUnder('任意', ''), true);
});

test('标签树：父标签计数按笔记去重，大小写合并', () => {
  const tree = NT.tagTree([['规程/安全', '规程/消防'], ['规程'], ['读书'], ['Read', 'read/novel']]);
  const map = Object.fromEntries(tree.map((n) => [n.path, n]));
  assert.equal(map['规程'].count, 2);
  assert.deepEqual(
    map['规程'].children.map((c) => [c.name, c.count]),
    [
      ['安全', 1],
      ['消防', 1]
    ]
  );
  assert.equal(map.Read.count, 1);
  assert.equal(NT.hasTag(['规程/安全'], '规程'), true);
  assert.equal(NT.hasTag(['规程安全'], '规程'), false);
  assert.equal(NT.hasTag(['READ/x'], 'read'), true);
});

test('排序：置顶优先，按更新 / 创建 / 标题', () => {
  const notes = [
    { title: 'b', created: 1, updated: 30 },
    { title: 'a', created: 3, updated: 10 },
    { title: '置顶', created: 2, updated: 1, pinned: true },
    { title: 'c10', created: 4, updated: 20 },
    { title: 'c9', created: 5, updated: 20 }
  ];
  assert.deepEqual(
    NT.sortNotes(notes, 'updated').map((n) => n.title),
    ['置顶', 'b', 'c9', 'c10', 'a']
  );
  assert.deepEqual(
    NT.sortNotes(notes, 'created').map((n) => n.title),
    ['置顶', 'c9', 'c10', 'a', 'b']
  );
  assert.deepEqual(
    NT.sortNotes(notes, 'title').map((n) => n.title),
    ['置顶', 'a', 'b', 'c9', 'c10']
  );
});

test('每日笔记：标题格式、模板变量', () => {
  const now = new Date(2026, 11, 30, 9, 5).getTime();
  assert.equal(NT.dailyTitle(now, 'YYYY-MM-DD'), '2026-12-30');
  assert.equal(NT.dailyTitle(now, 'YYYY/MM/DD'), '2026 12 30');
  assert.equal(
    NT.renderTemplate(
      '# {{date}} {{weekday}}\n{{time}} [[{{yesterday}}]] [[{{tomorrow}}]] {{title}} {{date:MM月DD日}} {{未知}}',
      {
        now,
        title: '标题',
        format: 'YYYY-MM-DD'
      }
    ),
    '# 2026-12-30 周三\n09:05 [[2026-12-29]] [[2026-12-31]] 标题 12月30日 {{未知}}'
  );
  assert.equal(
    NT.renderTemplate('{{weekday}}', { now, weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] }),
    'Wed'
  );
  assert.equal(NT.excerpt('a  b\n\nc', 3), 'a b…');
});

test('模糊匹配：子串优先、词首加分、子序列、无匹配', () => {
  const titles = [
    '安全巡检规程',
    '夜间巡检注意事项',
    '项目复盘：示例广场停车场改造',
    'Graph view tips',
    'Getting started'
  ];
  assert.equal(F.rank('巡检', titles, (t) => t)[0].item, '安全巡检规程');
  assert.equal(F.rank('夜巡', titles, (t) => t)[0].item, '夜间巡检注意事项');
  assert.equal(F.rank('gs', titles, (t) => t)[0].item, 'Getting started');
  assert.equal(F.rank('gv', titles, (t) => t)[0].item, 'Graph view tips');
  assert.equal(F.rank('view graph', titles, (t) => t)[0].item, 'Graph view tips');
  assert.equal(F.score('xyz', 'abc'), null);
  assert.deepEqual(F.score('', 'abc'), { score: 0, positions: [] });
  assert.ok(F.score('abc', 'abc').score > F.score('abc', 'abcdef').score);
  assert.equal(F.highlight('a<b', [1]), 'a<mark>&lt;</mark>b');
  assert.equal(F.highlight('巡检规程', [0, 1]), '<mark>巡检</mark>规程');
  assert.equal(F.rank('', titles, (t) => t).length, titles.length);
});

test('工具函数：转义、文件名、路径、日期、字数、base64、哈希', () => {
  assert.equal(U.escapeHtml('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(U.sanitizeFileName('a/b:c*?"<>|.'), 'a-b-c------');
  assert.equal(U.sanitizeFileName('CON'), 'CON_');
  assert.equal(U.sanitizeFileName('...'), 'untitled');
  assert.equal(U.sanitizeFileName('名字. '), '名字');
  assert.equal(U.normalizeFolder(' /a//b/ ../c/ '), 'a/b/c');
  assert.equal(U.parentFolder('a/b/c'), 'a/b');
  assert.equal(U.parentFolder('a'), '');
  assert.equal(U.titleKey('  Hello   World '), 'hello world');
  assert.equal(U.parseDate('2026-12-30T10:00:00Z'), Date.UTC(2026, 11, 30, 10));
  assert.equal(U.parseDate('2026-12-30T10:00:00+0800'), Date.UTC(2026, 11, 30, 2));
  assert.equal(U.parseDate('1767225600'), 1767225600000);
  assert.equal(U.parseDate('2026-13-01'), null);
  assert.equal(U.parseDate('随便'), null);
  assert.deepEqual(U.countWords('你好 world, foo-bar 123'), { words: 6, chars: 18 });
  for (const s of ['', 'a', 'ab', 'abc', '中文 bytes \u0000\u00ff']) {
    const bytes = U.utf8Encode(s);
    assert.equal(U.bytesToBase64(bytes), Buffer.from(bytes).toString('base64'));
    assert.deepEqual(U.base64ToBytes(U.bytesToBase64(bytes)), bytes);
  }
  assert.throws(() => U.base64ToBytes('ab$c'), /非法/);
  assert.equal(U.hash('abc'), U.hash('abc'));
  assert.notEqual(U.hash('abc'), U.hash('abd'));
  assert.equal(U.foldCase('AbC中'), 'abc中');
  assert.equal(U.foldCase('İ').length, 1);
  assert.equal(U.formatBytes(2048), '2.0 KB');
});
