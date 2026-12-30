'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const LK = require('../js/core/kb-links.js');
const MD = require('../js/core/kb-markdown.js');

test('parseWikiInner：别名、标题锚点、路径、.md 后缀、表格转义竖线', () => {
  assert.deepEqual(MD.parseWikiInner('笔记'), {
    target: '笔记',
    title: '笔记',
    path: '笔记',
    heading: null,
    alias: null
  });
  assert.deepEqual(MD.parseWikiInner('笔记|显示'), {
    target: '笔记',
    title: '笔记',
    path: '笔记',
    heading: null,
    alias: '显示'
  });
  assert.deepEqual(MD.parseWikiInner('笔记#小节|显示'), {
    target: '笔记',
    title: '笔记',
    path: '笔记',
    heading: '小节',
    alias: '显示'
  });
  assert.deepEqual(MD.parseWikiInner('目录/笔记.md#小节'), {
    target: '目录/笔记',
    title: '笔记',
    path: '目录/笔记',
    heading: '小节',
    alias: null
  });
  assert.equal(MD.parseWikiInner('笔记\\|别名').alias, '别名');
  assert.equal(MD.parseWikiInner('笔记\\|别名').title, '笔记');
  assert.equal(MD.parseWikiInner('#只有标题').title, '');
  assert.equal(MD.parseWikiInner('#只有标题').heading, '只有标题');
});

test('extractLinks：wiki、嵌入、.md 链接；跳过代码与转义；给出名字位置', () => {
  const md = [
    '[[甲]] ![[乙#节]] [[目录/丙|别名]]',
    '`[[行内代码]]` \\[[转义]]',
    '```',
    '[[围栏代码]]',
    '```',
    '[文字](丁%20笔记.md) [外链](https://example.com/a.md)'
  ].join('\n');
  const links = LK.extractLinks(md);
  assert.deepEqual(
    links.map((l) => [l.kind, l.title, l.heading, l.alias, l.line]),
    [
      ['wiki', '甲', null, null, 0],
      ['embed', '乙', '节', null, 0],
      ['wiki', '丙', null, '别名', 0],
      ['md', '丁 笔记', null, '文字', 5]
    ]
  );
  for (const l of links) assert.ok(md.slice(l.nameStart, l.nameEnd).startsWith(l.kind === 'md' ? '丁' : l.title));
  assert.equal(md.slice(links[2].nameStart, links[2].nameEnd), '丙');
});

test('extractLinks：引用和列表里的围栏代码也会跳过', () => {
  const md = '> ```\n> [[引用代码]]\n> ```\n- 列表\n  ```\n  [[列表代码]]\n  ```\n[[正常]]';
  assert.deepEqual(
    LK.extractLinks(md).map((l) => l.title),
    ['正常']
  );
});

test('extractTags：正文标签 + front matter 标签，层级、去重、跳过代码/链接/网址', () => {
  const md =
    '---\ntags: [项目, 读书/方法]\n---\n#读书/方法 #新标签 `#代码` [x](#锚点) https://example.com/#片段 [[笔记#标题]] C#x #项目';
  assert.deepEqual(LK.extractTags(md), ['项目', '读书/方法', '新标签']);
  assert.deepEqual(LK.tagAncestors('a/b/c'), ['a', 'a/b', 'a/b/c']);
});

test('rewriteLinks：保留路径、标题、别名、嵌入、表格转义；不改代码和相似名字', () => {
  const md = [
    '[[旧名]] [[旧名#小节|看这里]] ![[旧名]] [[目录/旧名]] [[旧名 二]] [[旧名二]]',
    '`[[旧名]]`',
    '```',
    '[[旧名]]',
    '```',
    '| [[旧名\\|别名]] |',
    '[链接](旧名.md#x) [尖括号](<旧名.md>) [[旧名.md]] [[旧名]][[旧名]]'
  ].join('\n');
  const r = LK.rewriteLinks(md, '旧名', '新 名(1)');
  assert.equal(r.count, 10);
  const lines = r.text.split('\n');
  assert.equal(
    lines[0],
    '[[新 名(1)]] [[新 名(1)#小节|看这里]] ![[新 名(1)]] [[目录/新 名(1)]] [[旧名 二]] [[旧名二]]'
  );
  assert.equal(lines[1], '`[[旧名]]`');
  assert.equal(lines[3], '[[旧名]]');
  assert.equal(lines[5], '| [[新 名(1)\\|别名]] |');
  assert.equal(
    lines[6],
    '[链接](新%20名%281%29.md#x) [尖括号](<新 名(1).md>) [[新 名(1).md]] [[新 名(1)]][[新 名(1)]]'
  );
  // 大小写不敏感
  assert.equal(LK.rewriteLinks('[[Hello World]]', 'hello world', 'Hi').text, '[[Hi]]');
  assert.equal(LK.rewriteLinks('没有链接', '旧名', '新名').count, 0);
});

test('findMentions：中文子串、英文整词、大小写、排除链接/代码/网址/标签', () => {
  const md = '安全巡检规程很重要。[[安全巡检规程]] `安全巡检规程` #安全巡检规程 见安全巡检规程。';
  const m = LK.findMentions(md, '安全巡检规程');
  assert.equal(m.length, 2);
  assert.equal(md.slice(m[0].start, m[0].end), '安全巡检规程');
  assert.equal(m[1].start, md.lastIndexOf('安全巡检规程'));
  const en = LK.findMentions('Graph view, graphs, the GRAPH. https://example.com/graph [Graph](x)', 'graph');
  assert.deepEqual(
    en.map((x) => x.text),
    ['Graph', 'GRAPH']
  );
  assert.deepEqual(LK.findMentions('任意文字', '字'), []);
});

test('linkMention / linkAllMentions：写法不同时用别名保留原文', () => {
  const md = 'graph and Graph';
  const m = LK.findMentions(md, 'Graph');
  assert.equal(LK.linkMention(md, m[1], 'Graph'), 'graph and [[Graph]]');
  assert.equal(LK.linkMention(md, m[0], 'Graph'), '[[Graph|graph]] and Graph');
  const all = LK.linkAllMentions(md, 'Graph');
  assert.equal(all.count, 2);
  assert.equal(all.text, '[[Graph|graph]] and [[Graph]]');
});

test('contextSnippet：所在行、截断、去掉列表符号', () => {
  const md = '第一行\n- 这一行里提到了 [[目标]] 然后继续说\n第三行';
  const at = md.indexOf('[[目标]]');
  const s = LK.contextSnippet(md, at, at + 6, 5);
  assert.equal(s.match, '[[目标]]');
  assert.equal(s.line, 1);
  assert.equal(s.before, '…里提到了 ');
  assert.equal(s.after, ' 然后继续…');
  const task = '> - [ ] 任务里的 [[目标]]';
  assert.equal(LK.contextSnippet(task, task.indexOf('[['), task.length).before, '任务里的 ');
});

test('maskCode / maskText：与原文等长、保留换行', () => {
  const md = '---\na: b\n---\n文字 `代码` [[链接]] [x](https://example.com) <b>\n```\n块\n```';
  const a = LK.maskCode(md);
  const b = LK.maskText(md);
  assert.equal(a.length, md.length);
  assert.equal(b.length, md.length);
  assert.equal(a.split('\n').length, md.split('\n').length);
  assert.equal(b.includes('链接'), false);
  assert.equal(b.includes('代码'), false);
  assert.equal(b.includes('文字'), true);
  assert.equal(b.includes('a: b'), false);
});
