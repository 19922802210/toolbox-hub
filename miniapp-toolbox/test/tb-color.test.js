// 综合工具箱 · 颜色转换（纯函数：解析、互转、WCAG 对比度）
const test = require('node:test');
const assert = require('node:assert');
const L = require('../pages/tools/color/logic');

test('识别多种写法，结果一致', () => {
  for (const s of [
    '#FF7A1A',
    'ff7a1a',
    '#ff7a1a',
    'rgb(255, 122, 26)',
    'rgb(255 122 26)',
    '255,122,26',
    '255 122 26'
  ]) {
    const r = L.analyze(s);
    assert.ok(r.ok, s);
    assert.strictEqual(r.hex, '#FF7A1A', s);
    assert.strictEqual(r.rgb, 'rgb(255, 122, 26)', s);
    assert.strictEqual(r.hsl, 'hsl(25, 100%, 55%)', s);
  }
  assert.strictEqual(L.analyze('#f71').hex, '#FF7711');
  assert.strictEqual(L.analyze('hsl(0, 100%, 50%)').hex, '#FF0000');
  assert.strictEqual(L.analyze('hsl(120deg 100% 25%)').hex, '#008000');
  assert.strictEqual(L.analyze('hsl(-120, 100%, 50%)').hex, '#0000FF', '色相可以是负数，自动折回');
});

test('透明度：#RRGGBBAA、#RGBA、rgba()、hsla() 能识别，但提示已忽略', () => {
  for (const s of ['#FF7A1A80', '#F718', 'rgba(255,122,26,0.5)', 'rgb(255 122 26 / 50%)', 'hsla(25, 100%, 55%, 0.3)']) {
    const r = L.analyze(s);
    assert.ok(r.ok, s);
    assert.ok(r.note, s + ' 应提示忽略透明度');
  }
  assert.strictEqual(L.analyze('#FF7A1A').note, '');
});

test('非法输入：空、名称、位数不对、超出范围', () => {
  for (const s of ['', '  ', 'red', '#12345', '#GGGGGG', 'ffff', 'rgb(1,2)', 'hsl(10, 50, 50)', 'x'.repeat(65)]) {
    const r = L.analyze(s);
    assert.strictEqual(r.ok, false, JSON.stringify(s));
    assert.ok(r.message);
  }
  assert.match(L.analyze('rgb(300, 0, 0)').message, /0 到 255/);
  assert.match(L.analyze('hsl(10, 120%, 50%)').message, /0% 到 100%/);
});

test('RGB ↔ HSL：灰度、纯色、随机颜色往返误差很小（HSL 取整）', () => {
  assert.deepStrictEqual(L.rgbToHsl({ r: 128, g: 128, b: 128 }), { h: 0, s: 0, l: 50 });
  assert.deepStrictEqual(L.rgbToHsl({ r: 0, g: 0, b: 255 }), { h: 240, s: 100, l: 50 });
  assert.deepStrictEqual(L.hslToRgb(0, 0, 100), { r: 255, g: 255, b: 255 });
  let s = 3;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return Math.floor((s / 2147483648) * 256);
  };
  for (let i = 0; i < 2000; i += 1) {
    const c = { r: rnd(), g: rnd(), b: rnd() };
    const h = L.rgbToHsl(c);
    const back = L.hslToRgb(h.h, h.s, h.l);
    assert.ok(
      Math.abs(back.r - c.r) <= 5 && Math.abs(back.g - c.g) <= 5 && Math.abs(back.b - c.b) <= 5,
      JSON.stringify(c)
    );
  }
});

test('WCAG 对比度：黑白 21:1，#767676 刚好过 AA，#777 不过；按原值判断，显示向下取两位', () => {
  const white = { r: 255, g: 255, b: 255 };
  const black = { r: 0, g: 0, b: 0 };
  assert.strictEqual(Math.round(L.contrast(white, black) * 100) / 100, 21);
  assert.strictEqual(L.contrast(white, white), 1);
  const gray = L.analyze('#767676');
  assert.strictEqual(gray.white.ratioText, '4.54:1');
  assert.strictEqual(gray.white.level.key, 'aa');
  const lighter = L.analyze('#777777');
  assert.strictEqual(lighter.white.level.key, 'large');
  assert.strictEqual(lighter.white.level.pass, false);
  assert.strictEqual(L.level(4.4999).key, 'large', '4.4999 不能算 AA');
  assert.strictEqual(L.level(4.5).key, 'aa');
  assert.strictEqual(L.level(7).key, 'aaa');
  assert.strictEqual(L.level(2.99).key, 'fail');
  assert.strictEqual(L.ratioText(4.4999), '4.49:1');
  const orange = L.analyze('#FF7A1A');
  assert.strictEqual(orange.better, 'black');
  assert.strictEqual(orange.black.level.key, 'aaa');
  assert.strictEqual(L.analyze('#1E40AF').better, 'white');
});

test('复制全部', () => {
  const text = L.toText(L.analyze('#000'));
  assert.deepStrictEqual(text.split('\n').slice(0, 3), ['#000000', 'rgb(0, 0, 0)', 'hsl(0, 0%, 0%)']);
  assert.match(text, /与白色对比度 21\.00:1（AAA）/);
  assert.match(text, /与黑色对比度 1\.00:1（不达标）/);
});
