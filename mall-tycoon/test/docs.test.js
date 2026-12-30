'use strict';
/**
 * 文档与数据一致：docs/game-design(.en).md 里的生成表格与 tools/docs.js 的输出一致（平衡模拟表除外，太慢，
 * 它的结论由 balance.test.js 检查）；中英文档互相链接；README 有约定的章节。
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const Docs = require('../tools/docs.js');

const ROOT = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

for (const lang of ['zh', 'en']) {
  test(lang + '：设计文档里的生成表格是最新的（node tools/docs.js --write）', () => {
    const src = fs.readFileSync(Docs.DOCS[lang], 'utf8');
    const gen = Docs.blocks(lang, { skipBalance: true });
    const { text, missing } = Docs.render(src, gen);
    assert.deepEqual(missing, []);
    assert.equal(text, src, '表格过期：运行 node tools/docs.js --write');
    for (const name of Docs.BLOCKS) assert.ok(src.includes('<!-- gen:' + name + ' -->'), '缺少标记 ' + name);
    assert.ok(!/待生成|to be generated/.test(src));
  });
}

test('中英文档互相链接', () => {
  assert.match(read('docs/game-design.md'), /\[English\]\(game-design\.en\.md\)/);
  assert.match(read('docs/game-design.en.md'), /\[简体中文\]\(game-design\.md\)/);
  assert.match(read('README.md'), /\[English\]\(README\.en\.md\)/);
  assert.match(read('README.en.md'), /\[简体中文\]\(README\.md\)/);
});

test('README 有约定的章节，截图文件都存在', () => {
  const zh = read('README.md');
  for (const s of [
    '快速开始',
    '常见问题',
    '路线图',
    '已知问题',
    '自测结果',
    '许可证',
    '第三方库',
    '合规声明',
    '开发与自检'
  ]) {
    assert.match(zh, new RegExp('^#{2,3} .*' + s, 'm'), 'README.md 缺少章节 ' + s);
  }
  const en = read('README.en.md');
  for (const s of [
    'Quick start',
    'FAQ',
    'Roadmap',
    'Known issues',
    'Self-test results',
    'License',
    'Third-party libraries',
    'Compliance'
  ]) {
    assert.match(en, new RegExp('^#{2,3} .*' + s, 'm'), 'README.en.md 缺少章节 ' + s);
  }
  for (const doc of [zh, en]) {
    assert.match(doc, /\[MIT\]\(\.\.\/LICENSE\)/);
    assert.match(doc, /Copyright \(c\) 2026 Xiaoding Studio/);
    for (const m of doc.matchAll(/\(docs\/screenshots\/([^)]+\.png)\)/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, 'docs/screenshots', m[1])), '截图不存在：' + m[1]);
    }
  }
});
