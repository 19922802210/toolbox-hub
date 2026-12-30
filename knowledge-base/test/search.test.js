'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/core/kb-search.js');

function build() {
  const idx = new S.SearchIndex();
  idx.setDoc('a', {
    title: '安全巡检规程',
    body: '# 步骤\n每日巡检消防设施，检查 fire extinguisher 压力。',
    tags: ['规程/安全'],
    folder: '规程',
    updated: 3
  });
  idx.setDoc('b', {
    title: '夜间巡检注意事项',
    body: '夜间 patrol 要两人同行，带好手电。参考安全巡检规程。',
    tags: ['规程'],
    folder: '规程/夜间',
    updated: 2
  });
  idx.setDoc('c', {
    title: 'Reading notes',
    body: 'Spaced repetition and the Feynman technique. Planning projects.',
    tags: ['读书'],
    folder: '读书笔记',
    updated: 1
  });
  idx.setDoc('d', {
    title: '项目复盘',
    body: '复盘 project 示例广场停车场改造 <b>x</b> & "引号"',
    tags: ['项目/复盘'],
    folder: '项目',
    updated: 4
  });
  return idx;
}
const ids = (r) => r.map((x) => x.id);

test('分词：中文单字 + bigram，英文按词，归一化大小写和全角', () => {
  assert.deepEqual(S.tokenize('Hello 世界和平'), ['hello', '世', '世界', '界', '界和', '和', '和平', '平']);
  assert.deepEqual(S.tokenize('ＡＢＣ snake_case 123'), ['abc', 'snake', 'case', '123']);
});

test('中文搜索：双字词、单字、短语，标题加权排序', () => {
  const idx = build();
  assert.deepEqual(ids(idx.search('巡检')), ['a', 'b']);
  // 「安全巡检」完整出现在 a 的标题里，排第一
  assert.equal(idx.search('安全巡检')[0].id, 'a');
  assert.deepEqual(ids(idx.search('检')), ['a', 'b']);
  assert.deepEqual(ids(idx.search('停车场')), ['d']);
  assert.deepEqual(ids(idx.search('不存在的词')), []);
});

test('英文搜索：整词、前缀、多词 AND、大小写', () => {
  const idx = build();
  assert.deepEqual(ids(idx.search('FIRE')), ['a']);
  assert.deepEqual(ids(idx.search('feyn')), ['c']);
  assert.deepEqual(ids(idx.search('spaced technique')), ['c']);
  assert.deepEqual(ids(idx.search('spaced 巡检')), []);
  // 完整词命中（project）排在前缀命中（projects）前面
  assert.deepEqual(ids(idx.search('project')), ['d', 'c']);
});

test('语法：tag:（含子标签）、folder:（含子文件夹）、"短语"、-排除、#标签', () => {
  const idx = build();
  assert.deepEqual(ids(idx.search('tag:规程')).sort(), ['a', 'b']);
  assert.deepEqual(ids(idx.search('tag:规程/安全')), ['a']);
  assert.deepEqual(ids(idx.search('#项目')), ['d']);
  assert.deepEqual(ids(idx.search('folder:规程')).sort(), ['a', 'b']);
  assert.deepEqual(ids(idx.search('folder:规程/夜间')), ['b']);
  assert.deepEqual(ids(idx.search('-folder:规程 tag:读书')), ['c']);
  assert.deepEqual(ids(idx.search('"两人同行"')), ['b']);
  assert.deepEqual(ids(idx.search('"两人 同行"')), []);
  assert.deepEqual(ids(idx.search('巡检 -夜间')), ['a']);
  assert.deepEqual(ids(idx.search('巡检 -"两人同行"')), ['a']);
  assert.deepEqual(ids(idx.search('tag：规程 夜间')), ['b']);
  const q = S.parseQuery('tag:a folder:"b c" "exact phrase" -no -"not this" word');
  assert.deepEqual(q.terms, ['word']);
  assert.deepEqual(q.phrases, ['exact phrase']);
  assert.deepEqual(q.excludes, ['no']);
  assert.deepEqual(q.excludePhrases, ['not this']);
  assert.deepEqual(q.folders, [{ v: 'b c', neg: false }]);
});

test('仅有过滤条件时按更新时间排序；空查询返回空', () => {
  const idx = build();
  assert.deepEqual(ids(idx.search('tag:规程')), ['a', 'b']);
  assert.deepEqual(idx.search(''), []);
  assert.deepEqual(idx.search('   '), []);
});

test('高亮与摘要：<mark> 包裹命中，其余文字转义', () => {
  const idx = build();
  const r = idx.search('巡检')[0];
  assert.equal(r.titleHtml, '安全<mark>巡检</mark>规程');
  assert.match(r.snippetHtml, /每日<mark>巡检<\/mark>消防设施/);
  const d = idx.search('复盘')[0];
  assert.equal(d.id, 'd');
  assert.equal(d.snippetHtml.includes('<b>'), false);
  assert.match(d.snippetHtml, /&amp; &quot;引号&quot;/);
  assert.match(
    S.snippet('a'.repeat(300) + ' 目标 ' + 'b'.repeat(300), [{ s: '目标', word: false }]),
    /^….*<mark>目标<\/mark>.*…$/
  );
});

test('增量：更新、删除后结果随之变化；分析结果可复用', () => {
  const idx = build();
  idx.setDoc('c', { title: 'Reading notes', body: '换成中文内容：巡检', tags: [], folder: '' });
  assert.deepEqual(ids(idx.search('巡检')).sort(), ['a', 'b', 'c']);
  assert.deepEqual(ids(idx.search('feynman')), []);
  idx.removeDoc('a');
  assert.deepEqual(ids(idx.search('fire')), []);
  const saved = idx.getAnalysis('b');
  const idx2 = new S.SearchIndex();
  idx2.setDoc('b', { title: '夜间巡检注意事项', body: '这段正文不会被重新分析', tags: ['规程'] }, saved);
  assert.deepEqual(ids(idx2.search('patrol')), ['b']);
  // 版本不符的分析结果会被丢弃并重算
  idx2.setDoc('x', { title: '新文档', body: 'patrol' }, Object.assign({}, saved, { v: 999 }));
  assert.deepEqual(ids(idx2.search('手电')), ['b']);
  assert.equal(idx2.size, 2);
});
