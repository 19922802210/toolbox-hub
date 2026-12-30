'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const Color = require('../js/core/color.js');
const Palette = require('../js/core/palette.js');
const { parseXml } = require('./helpers/xml.js');

const hueDiff = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

test('配色方案：色相偏移符合定义（OKLCH 色相，允许色域映射带来的小偏差）', () => {
  const base = '#2F6BFF';
  const h0 = Color.hexToOklch(base).h;
  const cases = {
    analogous: [30, 30],
    triadic: [120, 120],
    split: [150, 150],
    complementary: [0, 180]
  };
  for (const [scheme, [sec, acc]] of Object.entries(cases)) {
    const d = Palette.deriveColors(base, scheme, 0);
    assert.ok(hueDiff(Color.hexToOklch(d.secondary).h, h0) - sec < 8, scheme + ' secondary');
    assert.ok(Math.abs(hueDiff(Color.hexToOklch(d.accent).h, h0) - acc) < 8, scheme + ' accent');
  }
  const mono = Palette.deriveColors(base, 'mono', 0);
  assert.ok(hueDiff(Color.hexToOklch(mono.secondary).h, h0) < 6);
  assert.ok(hueDiff(Color.hexToOklch(mono.accent).h, h0) < 6);
  assert.ok(Math.abs(Color.hexToOklch(mono.secondary).L - Color.hexToOklch(base).L) > 0.1);
});

test('中性色是低彩度、带主色色相的灰', () => {
  const d = Palette.deriveColors('#C2410C', 'analogous', 0);
  const n = Color.hexToOklch(d.neutral);
  assert.ok(n.C < 0.03);
  assert.ok(n.L > 0.35 && n.L < 0.5);
});

test('明度梯度：10 档、明度严格递减、主色原样出现在锚点档、全部是合法颜色', () => {
  for (const hex of ['#2F6BFF', '#FFD400', '#0B1020', '#F8FAFC', '#22C55E', '#777777', '#FFFFFF', '#000000']) {
    const r = Palette.ramp(hex);
    assert.deepEqual(
      r.map((x) => x.step),
      [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]
    );
    const anchor = r.filter((x) => x.anchor);
    assert.equal(anchor.length, 1, hex);
    assert.equal(anchor[0].hex, Color.normalizeHex(hex));
    assert.equal(anchor[0].step, Palette.anchorStep(hex));
    const L = r.map((x) => Color.hexToOklch(x.hex).L);
    for (let i = 1; i < L.length; i++)
      assert.ok(L[i] < L[i - 1] + 1e-9, hex + ' step ' + r[i].step + ' ' + L.join(','));
    r.forEach((x) => assert.match(x.hex, /^#[0-9A-F]{6}$/));
  }
});

test('梯度两端：50 档很浅，900 档很深（主色在中段时）', () => {
  const r = Palette.ramp('#2F6BFF');
  assert.ok(Color.hexToOklch(r[0].hex).L > 0.95);
  assert.ok(Color.hexToOklch(r[9].hex).L < 0.35);
  // 浅色端在白底上对比度低、深色端高，方便做文字和背景
  assert.ok(Color.contrastRatio(r[9].hex, '#FFFFFF') > 7);
  assert.ok(Color.contrastRatio(r[0].hex, '#FFFFFF') < 1.2);
});

test('锁定颜色后重新生成，锁定色不变，其他颜色改变', () => {
  const p0 = Palette.createPalette({ base: '#2F6BFF', scheme: 'triadic' });
  p0.colors.find((c) => c.id === 'accent').locked = true;
  const accent = p0.colors.find((c) => c.id === 'accent').hex;
  const p1 = Palette.regenerate(p0, { seed: 3 });
  assert.equal(p1.colors.find((c) => c.id === 'accent').hex, accent);
  assert.notEqual(p1.colors.find((c) => c.id === 'secondary').hex, p0.colors.find((c) => c.id === 'secondary').hex);
  assert.equal(p1.colors.find((c) => c.id === 'primary').hex, '#2F6BFF');
  // 不修改原对象
  assert.equal(p0.seed, 0);
});

test('主色锁定时，换主色不生效；换方案仍会重算其他未锁定色', () => {
  const p0 = Palette.createPalette({ base: '#2F6BFF' });
  p0.colors[0].locked = true;
  const p1 = Palette.regenerate(p0, { base: '#FF0000', scheme: 'complementary' });
  assert.equal(p1.base, '#2F6BFF');
  assert.equal(p1.scheme, 'complementary');
  assert.notEqual(p1.colors[2].hex, p0.colors[2].hex);
});

test('同样的种子结果相同，不同种子结果不同', () => {
  const a = Palette.regenerate(Palette.createPalette({ base: '#16A34A' }), { seed: 5 });
  const b = Palette.regenerate(Palette.createPalette({ base: '#16A34A' }), { seed: 5 });
  const c = Palette.regenerate(Palette.createPalette({ base: '#16A34A' }), { seed: 6 });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.colors, c.colors);
});

test('手动改颜色：改辅助色自动锁定；改主色等于换 base', () => {
  const p0 = Palette.createPalette({ base: '#2F6BFF' });
  const p1 = Palette.setColor(p0, 'secondary', '#123456');
  assert.equal(p1.colors[1].hex, '#123456');
  assert.equal(p1.colors[1].locked, true);
  const p2 = Palette.setColor(p1, 'primary', '#E11D48');
  assert.equal(p2.base, '#E11D48');
  assert.equal(p2.colors[0].hex, '#E11D48');
  assert.equal(p2.colors[1].hex, '#123456', '锁定的辅助色保持');
  assert.notEqual(p2.colors[2].hex, p1.colors[2].hex, '未锁定的点缀色重算');
  assert.equal(Palette.setColor(p0, 'secondary', 'not-a-color'), p0);
});

test('自定义颜色：增加、上限、删除；核心色不能删', () => {
  let p = Palette.createPalette({ base: '#2F6BFF' });
  for (let i = 0; i < 6; i++) p = Palette.addCustomColor(p, '#00AA00', 'c' + i);
  assert.equal(p.colors.length, Palette.MAX_COLORS);
  assert.ok(p.colors.every((c, i, arr) => arr.findIndex((x) => x.id === c.id) === i));
  p = Palette.removeColor(p, 'custom-1');
  assert.equal(p.colors.length, Palette.MAX_COLORS - 1);
  p = Palette.removeColor(p, 'primary');
  assert.ok(p.colors.some((c) => c.id === 'primary'));
});

test('resolveColor：id、id-档位、直接 HEX', () => {
  const p = Palette.createPalette({ base: '#2F6BFF' });
  assert.equal(Palette.resolveColor(p, 'primary'), '#2F6BFF');
  assert.equal(Palette.resolveColor(p, 'primary-50'), Palette.ramp('#2F6BFF')[0].hex);
  assert.equal(Palette.resolveColor(p, '#abc'), '#AABBCC');
  assert.equal(Palette.resolveColor(p, 'nope-500'), null);
});

test('导出 CSS 变量', () => {
  const p = Palette.createPalette({ base: '#2F6BFF' });
  const css = Palette.exportCss(p, { title: '示例品牌 */ 注入', fonts: ['hei', 'sans'] });
  assert.match(css, /^\/\* 示例品牌 \* \/ 注入 \*\//);
  assert.match(css, /--brand-primary: #2F6BFF;/);
  assert.match(css, /--brand-primary-50: #[0-9A-F]{6};/);
  assert.match(css, /--brand-neutral-900: #[0-9A-F]{6};/);
  assert.match(css, /--brand-font-heading: 'PingFang SC'/);
  assert.equal((css.match(/--brand-[a-z]+-\d+:/g) || []).length, 40);
  // 括号成对
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
});

test('导出 Design Tokens（W3C DTCG 2025.10 颜色格式）', () => {
  const p = Palette.createPalette({ base: '#2F6BFF' });
  const tokens = Palette.exportTokens(p, { title: 'T', fonts: ['song'] });
  const json = JSON.parse(JSON.stringify(tokens));
  assert.equal(json.color.$type, 'color');
  const base = json.color.primary.base.$value;
  assert.equal(base.colorSpace, 'srgb');
  assert.equal(base.hex, '#2f6bff');
  assert.equal(base.components.length, 3);
  assert.ok(base.components.every((v) => v >= 0 && v <= 1));
  assert.ok(Math.abs(base.components[0] - 47 / 255) < 1e-4);
  for (const step of Palette.RAMP_STEPS) assert.ok(json.color.secondary[String(step)].$value.hex);
  assert.equal(json.font.$type, 'fontFamily');
  assert.ok(Array.isArray(json.font.heading.$value));
});

test('导出 Tailwind：v3 片段是合法 JS 且结构正确；v4 是 @theme', () => {
  const p = Palette.createPalette({ base: '#2F6BFF' });
  const js = Palette.exportTailwind(p, { version: 3, title: "it's 示例", fonts: ['hei'] });
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(js, sandbox);
  const cfg = sandbox.module.exports;
  assert.equal(cfg.theme.extend.colors.primary.DEFAULT, '#2F6BFF');
  assert.match(cfg.theme.extend.colors.accent[500] || cfg.theme.extend.colors.accent['500'], /^#[0-9A-F]{6}$/);
  assert.ok(Array.isArray(cfg.theme.extend.fontFamily.brand));
  const css = Palette.exportTailwind(p, { version: 4 });
  assert.match(css, /@theme \{/);
  assert.match(css, /--color-primary-500: #[0-9A-F]{6};/);
});

test('色卡 SVG 是合法 XML，包含每个颜色的名称和色值', () => {
  const p = Palette.createPalette({ base: '#2F6BFF' });
  p.colors[1].name = '<辅助 & 色>';
  const { svg, width, height } = Palette.cardSvg(p, { title: '示例品牌', subtitle: 'sub', footer: 'foot' });
  const root = parseXml(svg);
  assert.equal(root.name, 'svg');
  assert.equal(root.attrs.viewBox, '0 0 ' + width + ' ' + height);
  for (const c of p.colors) assert.ok(svg.includes(c.hex));
  assert.ok(svg.includes('&lt;辅助 &amp; 色&gt;'));
});

test('随机主色可复现、在合理范围内', () => {
  assert.equal(Palette.randomBase(1), Palette.randomBase(1));
  assert.notEqual(Palette.randomBase(1), Palette.randomBase(2));
  const L = Color.hexToOklch(Palette.randomBase(3)).L;
  assert.ok(L > 0.45 && L < 0.75);
});

test('色卡对应表：只包含变化的颜色及其梯度', () => {
  const a = Palette.createPalette({ base: '#2F6BFF' });
  const b = Palette.setColor(a, 'primary', '#E11D48');
  const map = Palette.colorMap(a, b);
  assert.equal(map['#2F6BFF'], '#E11D48');
  const ra = Palette.ramp('#2F6BFF');
  const rb = Palette.ramp('#E11D48');
  assert.equal(map[ra[0].hex], rb[0].hex);
  assert.deepEqual(Palette.colorMap(a, a), {});
});
