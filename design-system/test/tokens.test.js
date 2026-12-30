'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');
const tokens = require('../tokens');
const { parseColor, contrast, checkContrast } = require('../scripts/build');

test('每个颜色令牌都有浅色和深色两个合法取值', () => {
  for (const [name, pair] of Object.entries(tokens.color)) {
    assert.equal(pair.length, 2, name);
    for (const v of pair) assert.ok(parseColor(v), `${name} 的取值无法解析：${v}`);
  }
});

test('对比度：全部规则达标（正文 AAA、辅助文字与标签 AA、主按钮白字 ≥3:1）', () => {
  const { rows, failures } = checkContrast();
  assert.deepEqual(failures, []);
  assert.ok(rows.length >= 30);
});

test('颜色解析：#rgb、#rrggbbaa、rgba() 都认，不认识的写法返回 null', () => {
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.equal(parseColor('#00000080').a.toFixed(2), '0.50');
  assert.equal(parseColor('rgba(1, 2, 3, 0.4)').a, 0.4);
  assert.equal(parseColor('hsl(10, 50%, 50%)'), null);
});

test('对比度公式：黑白 21:1，同色 1:1', () => {
  const black = parseColor('#000000');
  const white = parseColor('#FFFFFF');
  assert.equal(Math.round(contrast(black, white) * 100) / 100, 21);
  assert.equal(contrast(white, white), 1);
});

test('间距是 4px 栅格（2px 与 6px、10px、14px 为半格例外）', () => {
  for (const v of Object.values(tokens.space)) assert.equal(v % 2, 0, String(v));
});

test('旧变量别名都指向存在的新令牌', () => {
  const names = new Set([
    ...Object.keys(tokens.color).map((k) => '--c-' + k),
    ...Object.keys(tokens.shadow).map((k) => '--shadow-' + k)
  ]);
  for (const [alias, target] of Object.entries(tokens.legacyAlias)) {
    const m = /^var\((--[\w-]+)\)$/.exec(target);
    assert.ok(m, alias);
    assert.ok(names.has(m[1]), `${alias} 指向不存在的 ${m[1]}`);
  }
});

test('生成的产物与令牌一致（改了 tokens.js 记得运行 build.js）', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'build.js'), '--check'], {
    encoding: 'utf8'
  });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
