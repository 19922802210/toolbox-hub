'use strict';
// 配色检查：从 style.css 读出浅色 / 深色 token，核对文字与背景的对比度（WCAG AA：正文 ≥ 4.5:1）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../js/core.js');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
const print = fs.readFileSync(path.join(__dirname, '..', 'css', 'print.css'), 'utf8');

function block(marker) {
  const i = css.indexOf('/* tokens:' + marker + ' */');
  assert.ok(i >= 0, '找不到 token 块 ' + marker);
  const end = css.indexOf('}', i);
  const out = {};
  for (const m of css.slice(i, end).matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

const light = block('light');
const dark = block('dark');
const darkAuto = block('dark-auto');

// [文字, 背景, 说明]
const PAIRS = [
  ['--c-text', '--c-surface', '正文'],
  ['--c-text', '--c-bg', '页面背景上的正文'],
  ['--c-text-2', '--c-surface', '次要文字'],
  ['--c-text-2', '--c-surface-2', '次要文字（浅底）'],
  ['--c-text-2', '--c-surface-3', '表头文字'],
  ['--c-text-3', '--c-surface', '占位与提示文字'],
  ['--c-text-3', '--c-surface-2', '提示文字（浅底）'],
  ['--c-text', '--c-zebra', '斑马纹行'],
  ['--c-text', '--c-hover', '悬停行'],
  ['--c-text', '--c-weekend', '周末列'],
  ['--c-text', '--c-hol-off', '节假日列'],
  ['--c-text', '--c-hol-work', '调休上班列'],
  ['--c-text', '--c-warning-soft', '微调行 / 提示条'],
  ['--c-text', '--c-danger-soft', '异常行 / 错误提示条'],
  ['--c-text', '--c-info-soft', '信息提示条'],
  ['--c-primary', '--c-surface', '链接与强调'],
  ['--c-primary', '--c-primary-soft', '当前导航'],
  ['--c-on-primary', '--c-primary', '主按钮文字'],
  ['--c-on-primary', '--c-primary-hover', '主按钮悬停'],
  ['--c-danger', '--c-surface', '错误文字'],
  ['--c-danger', '--c-danger-soft', '异常标记'],
  ['--c-on-danger', '--c-danger', '危险按钮 / 逾期标签'],
  ['--c-success', '--c-surface', '成功文字'],
  ['--c-success', '--c-success-soft', '「正常」结果'],
  ['--c-warning', '--c-surface', '警告文字'],
  ['--c-warning', '--c-warning-soft', '演示数据提示'],
  ['--c-info', '--c-surface', '信息文字'],
  ['--c-tag-in-fg', '--c-tag-in-bg', '在库标签'],
  ['--c-tag-out-fg', '--c-tag-out-bg', '借出标签'],
  ['--c-tag-pending-fg', '--c-tag-pending-bg', '待整改标签'],
  ['--c-tag-fixed-fg', '--c-tag-fixed-bg', '已整改标签'],
  ['--c-on-today', '--c-today', '今天的表头']
];

test('深色 token 在「跟随系统」和「手动深色」两处完全一致', () => {
  assert.deepEqual(darkAuto, dark);
  // 尺寸、字体、动效类 token 两套主题共用，只在浅色块里写一次
  const shared = /^--(radius|space|fs|font|header|nav|cell|ease|view)/;
  assert.deepEqual(
    Object.keys(dark).sort(),
    Object.keys(light)
      .filter((k) => !shared.test(k))
      .sort()
  );
});

for (const [name, tokens] of [
  ['浅色', light],
  ['深色', dark]
]) {
  test(name + '主题：文字对比度 ≥ 4.5:1', () => {
    const bad = [];
    for (const [fg, bg, label] of PAIRS) {
      assert.ok(tokens[fg] && tokens[bg], name + ' 缺少 ' + fg + ' 或 ' + bg);
      const r = C.contrastRatio(tokens[fg], tokens[bg]);
      if (r < 4.5) bad.push(label + ' ' + fg + '/' + bg + ' = ' + r.toFixed(2));
    }
    assert.deepEqual(bad, []);
  });
}

test('提示（toast）固定配色的对比度', () => {
  for (const bg of ['#1f2937', '#a3201a', '#05603a']) assert.ok(C.contrastRatio('#ffffff', bg) >= 4.5, bg);
  for (const bg of ['#1f2937', '#a3201a', '#05603a']) assert.match(css, new RegExp('background: ' + bg));
});

test('打印：黑字白底', () => {
  assert.match(print, /--c-text:\s*#000000/);
  assert.match(print, /--c-surface:\s*#ffffff/);
  assert.match(print, /--c-bg:\s*#ffffff/);
});
