'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Color = require('../js/core/color.js');

test('HEX 解析与规范化', () => {
  assert.deepEqual(Color.parseHex('#2F6BFF'), { r: 47, g: 107, b: 255 });
  assert.deepEqual(Color.parseHex('2f6bff'), { r: 47, g: 107, b: 255 });
  assert.deepEqual(Color.parseHex('#abc'), { r: 0xaa, g: 0xbb, b: 0xcc });
  assert.equal(Color.normalizeHex(' #abc '), '#AABBCC');
  for (const bad of ['', '#12', '#12345', '#GGGGGG', 'red', null, 123, '#1234567']) {
    assert.equal(Color.parseHex(bad), null, String(bad));
  }
  assert.equal(Color.rgbToHex({ r: 300, g: -4, b: 127.6 }), '#FF0080');
});

test('RGB ↔ HSL 往返：浮点无损，显示取整后误差 ≤ 3/255', () => {
  let maxFloat = 0;
  let maxRounded = 0;
  for (let r = 0; r <= 255; r += 15) {
    for (let g = 0; g <= 255; g += 15) {
      for (let b = 0; b <= 255; b += 15) {
        const hsl = Color.rgbToHsl({ r, g, b });
        const back = Color.hslToRgb(hsl);
        maxFloat = Math.max(maxFloat, Math.abs(back.r - r), Math.abs(back.g - g), Math.abs(back.b - b));
        const rounded = Color.hslToRgb({ h: Math.round(hsl.h), s: Math.round(hsl.s), l: Math.round(hsl.l) });
        const hex = Color.parseHex(Color.rgbToHex(rounded));
        maxRounded = Math.max(maxRounded, Math.abs(hex.r - r), Math.abs(hex.g - g), Math.abs(hex.b - b));
      }
    }
  }
  assert.ok(maxFloat < 1e-9, 'float error ' + maxFloat);
  assert.ok(maxRounded <= 3, 'rounded error ' + maxRounded);
});

test('HSL 已知值', () => {
  assert.deepEqual(Color.hexToHsl('#FF0000'), { h: 0, s: 100, l: 50 });
  assert.equal(Color.hslToHex({ h: 120, s: 100, l: 25 }), '#008000');
  assert.equal(Color.hslToHex({ h: 240, s: 100, l: 50 }), '#0000FF');
  assert.equal(Color.hslToHex({ h: 0, s: 0, l: 100 }), '#FFFFFF');
  assert.equal(Color.hslToHex({ h: 360, s: 100, l: 50 }), '#FF0000');
  assert.equal(Color.formatHsl('#2F6BFF'), 'hsl(223, 100%, 59%)');
  assert.equal(Color.formatRgb('#2F6BFF'), 'rgb(47, 107, 255)');
});

test('OKLab / OKLCH 往返误差小于 0.01（0~255 刻度）', () => {
  let max = 0;
  for (let r = 0; r <= 255; r += 51) {
    for (let g = 0; g <= 255; g += 51) {
      for (let b = 0; b <= 255; b += 51) {
        const lch = Color.rgbToOklch({ r, g, b });
        const back = Color.oklabToRgb(Color.oklchToOklab(lch));
        max = Math.max(max, Math.abs(back.r - r), Math.abs(back.g - g), Math.abs(back.b - b));
      }
    }
  }
  assert.ok(max < 0.01, 'error ' + max);
  // 已知值（Björn Ottosson 的参考实现）：白色 L=1，黑色 L=0
  assert.ok(Math.abs(Color.rgbToOklab({ r: 255, g: 255, b: 255 }).L - 1) < 1e-4);
  assert.ok(Math.abs(Color.rgbToOklab({ r: 0, g: 0, b: 0 }).L) < 1e-9);
});

test('超出色域时降低彩度，结果总是合法 HEX 且明度不变', () => {
  for (let h = 0; h < 360; h += 30) {
    const hex = Color.oklchToHex({ L: 0.7, C: 0.4, h });
    assert.match(hex, /^#[0-9A-F]{6}$/);
    assert.ok(Math.abs(Color.hexToOklch(hex).L - 0.7) < 0.01, h + ' ' + hex);
  }
});

test('WCAG 相对亮度与对比度：已知数值', () => {
  assert.equal(Color.luminance('#FFFFFF'), 1);
  assert.equal(Color.luminance('#000000'), 0);
  assert.equal(Color.contrastRatio('#000000', '#FFFFFF'), 21);
  assert.equal(Color.contrastRatio('#FFFFFF', '#000000'), 21);
  assert.equal(Color.contrastRatio('#777777', '#777777'), 1);
  // #767676 是白底上能通过 AA 正文的最浅灰（4.54:1），#777777 只有 4.48:1
  assert.equal(Color.contrastRatio('#767676', '#FFFFFF').toFixed(2), '4.54');
  assert.equal(Color.contrastRatio('#777777', '#FFFFFF').toFixed(2), '4.48');
  // 纯红对白 4.0:1，纯蓝对白 8.59:1
  assert.equal(Color.contrastRatio('#FF0000', '#FFFFFF').toFixed(2), '4.00');
  assert.equal(Color.contrastRatio('#0000FF', '#FFFFFF').toFixed(2), '8.59');
});

test('WCAG 判定：阈值与不四舍五入', () => {
  const c = Color.wcagChecks(4.499);
  assert.equal(c.aaNormal, false);
  assert.equal(c.aaLarge, true);
  const d = Color.wcagChecks(7);
  assert.deepEqual(d, { aaNormal: true, aaLarge: true, aaaNormal: true, aaaLarge: true, ui: true });
  assert.equal(Color.formatRatio(4.4999), '4.49:1');
  assert.equal(Color.formatRatio(21), '21.00:1');
});

test('最近合格色：达标、保持色相、尽量接近原色', () => {
  const fg = '#7FA7FF';
  const bg = '#FFFFFF';
  assert.ok(Color.contrastRatio(fg, bg) < 4.5);
  const s = Color.suggestContrast(fg, bg, 4.5);
  assert.equal(s.reachable, true);
  assert.equal(s.changed, true);
  assert.equal(s.direction, 'darker');
  assert.ok(Color.contrastRatio(s.hex, bg) >= 4.5);
  // 刚好跨过阈值，不会过度加深
  assert.ok(Color.contrastRatio(s.hex, bg) < 4.75, 'too far: ' + Color.contrastRatio(s.hex, bg));
  const h0 = Color.hexToOklch(fg).h;
  const h1 = Color.hexToOklch(s.hex).h;
  assert.ok(Math.abs(h0 - h1) < 6, 'hue drift ' + h0 + ' → ' + h1);

  // 深色背景上：往浅的方向找
  const s2 = Color.suggestContrast('#3355AA', '#111827', 7);
  assert.equal(s2.direction, 'lighter');
  assert.ok(Color.contrastRatio(s2.hex, '#111827') >= 7);

  // 已经合格：原样返回
  const s3 = Color.suggestContrast('#111111', '#FFFFFF', 4.5);
  assert.equal(s3.changed, false);
  assert.equal(s3.hex, '#111111');
});

test('最近合格色：达不到时给出黑或白并标记 reachable=false', () => {
  // 中灰背景上，任何颜色都到不了 21:1
  const s = Color.suggestContrast('#808080', '#777777', 21);
  assert.equal(s.reachable, false);
  assert.ok(s.hex === '#000000' || s.hex === '#FFFFFF');
});

test('最近合格色：随机抽样都能达标或给出最佳', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 255;
  for (let i = 0; i < 60; i++) {
    const fg = Color.rgbToHex({ r: rnd(), g: rnd(), b: rnd() });
    const bg = Color.rgbToHex({ r: rnd(), g: rnd(), b: rnd() });
    const s = Color.suggestContrast(fg, bg, 4.5);
    if (s.reachable) assert.ok(Color.contrastRatio(s.hex, bg) >= 4.5, fg + ' on ' + bg + ' → ' + s.hex);
    else assert.ok(Color.contrastRatio(s.hex, bg) < 4.5);
  }
});

test('混色、ΔE、最佳文字色、任意写法解析', () => {
  assert.equal(Color.mix('#000000', '#FFFFFF', 0), '#000000');
  assert.equal(Color.mix('#000000', '#FFFFFF', 1), '#FFFFFF');
  assert.equal(Color.deltaE('#123456', '#123456'), 0);
  assert.ok(Color.deltaE('#000000', '#FFFFFF') > 99);
  assert.equal(Color.bestTextColor('#FFFFFF'), '#111827');
  assert.equal(Color.bestTextColor('#1E3A8A'), '#FFFFFF');
  assert.equal(Color.parseAny('rgb(47, 107, 255)'), '#2F6BFF');
  assert.equal(Color.parseAny('rgb(47 107 255 / 50%)'), '#2F6BFF');
  assert.equal(Color.parseAny('hsl(0, 100%, 50%)'), '#FF0000');
  assert.equal(Color.parseAny('#2f6bff'), '#2F6BFF');
  assert.equal(Color.parseAny('rgb(300, 0, 0)'), null);
  assert.equal(Color.parseAny('blue'), null);
});
