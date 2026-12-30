const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parse, parseInline } = require('../utils/markdown');

test('各块类型', () => {
  const src = [
    '# 标题',
    '',
    '正文 **粗** 和 `code` 与 [链接](https://x.test)',
    '',
    '- 甲',
    '  - 子项',
    '- 乙',
    '',
    '1. 一',
    '2. 二',
    '',
    '> 引用',
    '',
    '---',
    '',
    '```js',
    'const a = 1;',
    '```'
  ].join('\n');
  const blocks = parse(src);
  assert.deepStrictEqual(
    blocks.map((b) => b.type),
    ['heading', 'paragraph', 'list', 'list', 'quote', 'hr', 'code']
  );
  assert.strictEqual(blocks[0].level, 1);
  assert.deepStrictEqual(
    blocks[1].inline.map((x) => x.t),
    ['text', 'b', 'text', 'code', 'text', 'link']
  );
  assert.strictEqual(blocks[1].inline[5].url, 'https://x.test');
  assert.strictEqual(blocks[2].items[0].children.length, 1);
  assert.strictEqual(blocks[3].ordered, true);
  assert.deepStrictEqual([blocks[6].lang, blocks[6].text, blocks[6].open], ['js', 'const a = 1;', false]);
});

test('流式未闭合代码块：streaming 时 open=true，否则 false', () => {
  const src = '```py\nprint(1)';
  assert.strictEqual(parse(src, { streaming: true })[0].open, true);
  assert.strictEqual(parse(src)[0].open, false);
  assert.strictEqual(parse(src, { streaming: true })[0].text, 'print(1)');
});

test('表格：对齐与单元格行内格式', () => {
  const t = parse('| 姓名 | 分数 | 备注 |\n|:--|--:|:-:|\n| 张三 | **90** | 优 |\n| 李四 | 80 | 良 |')[0];
  assert.strictEqual(t.type, 'table');
  assert.deepStrictEqual(t.align, ['left', 'right', 'center']);
  assert.strictEqual(t.rows.length, 2);
  assert.strictEqual(t.rows[0][1][0].t, 'b');
  assert.strictEqual(t.head[0][0].text, '姓名');
});

test('空输入与未闭合行内格式不抛错', () => {
  assert.deepStrictEqual(parse(null), []);
  assert.deepStrictEqual(parse(undefined), []);
  assert.deepStrictEqual(parse(''), []);
  assert.doesNotThrow(() => parse('**没闭合 和 `也没闭合 [x]('));
  assert.deepStrictEqual(parseInline('**没闭合'), [{ t: 'text', text: '**没闭合' }]);
  assert.doesNotThrow(() => parse('|\n|-|\n| a'));
  assert.doesNotThrow(() => parse('\r\n- a\r\n- b\r\n'));
});

test('组件模板：代码块有复制按钮，表格用 scroll-view', () => {
  const wxml = fs.readFileSync(path.join(__dirname, '../components/dl-markdown/index.wxml'), 'utf8');
  assert.match(wxml, /bindtap="onCopyCode"/);
  assert.match(wxml, /<scroll-view[^>]*scroll-x[^>]*class="table-scroll"/);
  const js = fs.readFileSync(path.join(__dirname, '../components/dl-markdown/index.js'), 'utf8');
  assert.match(js, /triggerEvent\('copycode'/);
  assert.match(js, /triggerEvent\('taplink'/);
});
