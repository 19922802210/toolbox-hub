'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LinkIndex } = require('../js/core/kb-index.js');
const LK = require('../js/core/kb-links.js');

const links = (md) => LK.extractLinks(md);

test('正向 / 反向链接、未解析链接、新建后自动解析', () => {
  const idx = new LinkIndex();
  idx.setNote('a', '甲', links('[[乙]] [[乙]] [[丙]]'));
  idx.setNote('b', '乙', links('[[甲]]'));
  assert.deepEqual(idx.backlinks('b'), [{ sourceId: 'a', count: 2 }]);
  assert.deepEqual(idx.backlinks('a'), [{ sourceId: 'b', count: 1 }]);
  assert.deepEqual(
    idx.unresolved().map((u) => [u.title, u.sources]),
    [['丙', ['a']]]
  );
  // 新建「丙」：之前指向它的链接立刻生效
  idx.setNote('c', '丙', []);
  assert.deepEqual(idx.backlinks('c'), [{ sourceId: 'a', count: 1 }]);
  assert.deepEqual(idx.unresolved(), []);
  assert.equal(idx.degree('a'), 2);
  assert.deepEqual([...idx.neighbors('c')], ['a']);
});

test('增量更新：改正文、改名、删除', () => {
  const idx = new LinkIndex();
  idx.setNote('a', '甲', links('[[乙]]'));
  idx.setNote('b', '乙', []);
  idx.setNote('a', '甲', links('没有链接了'));
  assert.deepEqual(idx.backlinks('b'), []);
  idx.setNote('a', '甲', links('[[乙]]'));
  // 改名后，旧标题的链接变成未解析
  idx.rename('b', '乙二');
  assert.deepEqual(idx.backlinks('b'), []);
  assert.equal(idx.unresolved()[0].title, '乙');
  assert.equal(idx.resolve('乙二'), 'b');
  assert.equal(idx.resolve('乙'), null);
  idx.removeNote('a');
  assert.deepEqual(idx.unresolved(), []);
  assert.equal(idx.has('a'), false);
  // 自链接不算反向链接
  idx.setNote('s', '自己', links('[[自己]]'));
  assert.deepEqual(idx.backlinks('s'), []);
  assert.deepEqual(idx.edges(), []);
});

test('大小写不敏感解析', () => {
  const idx = new LinkIndex();
  idx.setNote('a', 'Graph View', []);
  idx.setNote('b', 'x', links('[[graph view]]'));
  assert.deepEqual(idx.backlinks('a'), [{ sourceId: 'b', count: 1 }]);
  assert.deepEqual(idx.edges(), [{ source: 'b', target: 'a', count: 1 }]);
});

test('随机编辑：增量结果与全量重建完全一致', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const titles = ['甲', '乙', '丙', '丁', '戊', 'Alpha', 'beta'];
  const notes = new Map();
  const idx = new LinkIndex();
  const bodyFor = () => {
    const k = Math.floor(rnd() * 5);
    let s = '';
    for (let i = 0; i < k; i++) s += '[[' + titles[Math.floor(rnd() * titles.length)] + ']] ';
    return s;
  };
  for (let step = 0; step < 600; step++) {
    const id = 'n' + Math.floor(rnd() * 6);
    const op = rnd();
    if (op < 0.15 && notes.has(id)) {
      notes.delete(id);
      idx.removeNote(id);
    } else if (op < 0.3 && notes.has(id)) {
      const n = notes.get(id);
      n.title = titles[Math.floor(rnd() * titles.length)] + step;
      idx.rename(id, n.title);
    } else {
      const n = notes.get(id) || { title: titles[Math.floor(rnd() * titles.length)] + '-' + id };
      n.body = bodyFor();
      notes.set(id, n);
      idx.setNote(id, n.title, links(n.body));
    }
    if (step % 20 === 0) {
      const full = new LinkIndex();
      for (const [nid, n] of notes) full.setNote(nid, n.title, links(n.body));
      assert.deepEqual(idx.snapshot(), full.snapshot(), 'step ' + step);
    }
  }
});
