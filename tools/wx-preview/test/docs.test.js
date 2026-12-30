'use strict';
// README 中英双语：README.md ↔ README.en.md，开头互相链接，小节数一致
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const headings = (text) => (text.replace(/```[\s\S]*?```/g, '').match(/^#{2,3} /gm) || []).length;

test('README 有中英两份，互相链接，小节数一致', () => {
  const zh = read('README.md');
  const en = read('README.en.md');
  assert.ok(zh.slice(0, 300).includes('(README.en.md)'));
  assert.ok(en.slice(0, 300).includes('(README.md)'));
  assert.equal(headings(zh), headings(en));
});
