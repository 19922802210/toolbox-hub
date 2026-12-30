'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const FM = require('../js/core/kb-frontmatter.js');

test('split：识别开头的 --- 块，未闭合或不在开头的不算', () => {
  const s = FM.split('---\ntitle: a\n---\n正文');
  assert.equal(s.has, true);
  assert.equal(s.raw, 'title: a');
  assert.equal(s.body, '正文');
  assert.equal(s.lineCount, 3);
  assert.equal(FM.split('---\ntitle: a\n...\n正文').body, '正文');
  assert.equal(FM.split('---\n没有闭合').has, false);
  assert.equal(FM.split('正文\n---\na: b\n---').has, false);
  assert.equal(FM.split('---\r\ntitle: a\r\n---\r\n正文').body, '正文');
});

test('read：title、tags（行内数组 / 块列表 / 逗号字符串）、created', () => {
  const a = FM.read('---\ntitle: "带: 冒号"\ntags: [甲, "乙 丙", #丁]\ncreated: 2026-12-30 08:30\n---\n');
  assert.equal(a.title, '带: 冒号');
  assert.deepEqual(a.tags, ['甲', '乙 丙', '丁']);
  assert.equal(new Date(a.created).getHours(), 8);
  const b = FM.read('---\ntags:\n  - 读书\n  - 方法/卡片\n---\n');
  assert.deepEqual(b.tags, ['读书', '方法/卡片']);
  assert.deepEqual(FM.read('---\ntags: 甲, 乙，丙 丁\n---\n').tags, ['甲', '乙', '丙', '丁']);
  assert.deepEqual(FM.read('---\ntag: 单个\n---\n').tags, ['单个']);
  assert.equal(FM.read('---\ncreated: 2026-02-30x\n---\n').created, null);
  assert.equal(FM.read('---\ndate: 2026-01-02\n---\n').created, new Date(2026, 0, 2).getTime());
  assert.equal(FM.read('没有 front matter').has, false);
});

test('parseYaml：标量类型、引号、注释、多行文本、嵌套保留原文、错误行', () => {
  const { data, errors } = FM.parseYaml(
    [
      'n: 42',
      'f: 3.5',
      'ok: true',
      'no: false',
      'nil: ~',
      "s: 'it''s'",
      'd: "a\\"b"',
      'c: 值 # 注释',
      'lit: |',
      '  第一行',
      '  第二行',
      'fold: >',
      '  折叠',
      '  文本',
      'nested:',
      '  k: v',
      '  k2: v2',
      '  坏行'
    ].join('\n')
  );
  assert.equal(data.n, 42);
  assert.equal(data.f, 3.5);
  assert.equal(data.ok, true);
  assert.equal(data.no, false);
  assert.equal(data.nil, null);
  assert.equal(data.s, "it's");
  assert.equal(data.d, 'a"b');
  assert.equal(data.c, '值');
  assert.equal(data.lit, '第一行\n第二行');
  assert.equal(data.fold, '折叠 文本');
  assert.match(data.nested, /k: v/);
  assert.deepEqual(errors, []);
  assert.equal(FM.parseYaml('这一行没有冒号').errors.length, 1);
});

test('build 与 setField：特殊字符加引号，日期不加；改写已有字段、追加新字段', () => {
  const y = FM.build({ title: 'a: b', created: '2026-12-30T10:00:00', tags: ['x', '#y'], n: 1, empty: null, list: [] });
  assert.equal(y, '---\ntitle: "a: b"\ncreated: 2026-12-30T10:00:00\ntags:\n  - x\n  - "#y"\nn: 1\n---\n');
  assert.equal(FM.read(y + '正文').title, 'a: b');
  const md = '---\ntitle: 旧\ntags:\n  - a\n---\n正文';
  assert.equal(FM.setField(md, 'title', '新'), '---\ntitle: 新\ntags:\n  - a\n---\n正文');
  assert.equal(FM.setField(md, 'tags', 'b'), '---\ntitle: 旧\ntags: b\n---\n正文');
  assert.equal(FM.setField(md, 'aliases', 'x'), '---\ntitle: 旧\ntags:\n  - a\naliases: x\n---\n正文');
  assert.equal(FM.setField('---\ntitle: x\n---', 'title', 'y'), '---\ntitle: y\n---');
  assert.equal(FM.setField('没有 front matter', 'title', 'y'), '没有 front matter');
});
