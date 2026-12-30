'use strict';
// 文档中英双语：每份中文文档都有英文版（X.md ↔ X.en.md），开头互相链接；中英文的小节数一致
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const DS = path.join(__dirname, '..');
// 生成的巡检报告和人工确认说明是同一份里中英对照，不拆两份
const INLINE = new Set(['docs/ui-audit.md', 'docs/ui-audit-notes.md']);

function mdFiles(dir, rel = '', out = []) {
  for (const name of fs.readdirSync(path.join(dir, rel))) {
    const r = rel ? rel + '/' + name : name;
    if (['node_modules', 'licenses', 'screenshots'].includes(name)) continue;
    if (fs.statSync(path.join(dir, r)).isDirectory()) mdFiles(dir, r, out);
    else if (name.endsWith('.md')) out.push(r);
  }
  return out;
}

const read = (r) => fs.readFileSync(path.join(DS, r), 'utf8');
const headings = (text) => (text.replace(/```[\s\S]*?```/g, '').match(/^#{2,3} /gm) || []).length;

test('每份中文文档都有英文版，开头互相链接', () => {
  const files = mdFiles(DS);
  const zh = files.filter((f) => !f.endsWith('.en.md') && !INLINE.has(f));
  assert.ok(zh.length >= 7, '找到的中文文档太少：' + zh.join(', '));
  const problems = [];
  for (const f of zh) {
    const en = f.replace(/\.md$/, '.en.md');
    if (!files.includes(en)) {
      problems.push(`${f} 没有英文版 ${en}`);
      continue;
    }
    const base = path.posix.basename(f);
    const enBase = path.posix.basename(en);
    if (!read(f).slice(0, 600).includes(`(${enBase})`)) problems.push(`${f} 开头没有链接到 ${enBase}`);
    if (!read(en).slice(0, 600).includes(`(${base})`)) problems.push(`${en} 开头没有链接回 ${base}`);
    if (headings(read(f)) !== headings(read(en))) problems.push(`${f} 和 ${en} 的小节数不同`);
  }
  for (const f of files.filter((x) => x.endsWith('.en.md'))) {
    if (!files.includes(f.replace(/\.en\.md$/, '.md'))) problems.push(`${f} 没有中文版`);
  }
  assert.deepEqual(problems, []);
});

test('中英对照的报告两种语言都有', () => {
  for (const f of INLINE) {
    const text = read(f);
    assert.match(text, /[\u4e00-\u9fff]/, f + ' 缺中文');
    assert.match(text, /\b(the|and|of)\b/, f + ' 缺英文');
  }
});
