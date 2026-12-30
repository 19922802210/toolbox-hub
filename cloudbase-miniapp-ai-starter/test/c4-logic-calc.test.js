// C4 计算类工具的纯函数测试：URL、Base64、随机密码、日期间隔、单位换算
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const U = require('../pages/tools/url/logic');
const B = require('../pages/tools/base64/logic');
const P = require('../pages/tools/password/logic');
const D = require('../pages/tools/datediff/logic');
const N = require('../pages/tools/unit/logic');

// ---------- URL ----------
test('URL：分量模式编码解码往返', () => {
  const enc = U.run('张三 & 李四=1/2?', 'encode', 'component');
  assert.strictEqual(enc.text, encodeURIComponent('张三 & 李四=1/2?'));
  assert.strictEqual(U.run(enc.text, 'decode', 'component').text, '张三 & 李四=1/2?');
});

test('URL：整串模式保留 : / ? & = #', () => {
  const url = 'https://example.com/路径/a b?x=张三&y=1#top';
  const enc = U.run(url, 'encode', 'full').text;
  assert.strictEqual(enc, 'https://example.com/%E8%B7%AF%E5%BE%84/a%20b?x=%E5%BC%A0%E4%B8%89&y=1#top');
  assert.strictEqual(U.run(enc, 'decode', 'full').text, url);
  assert.ok(U.run(url, 'encode', 'component').text.includes('%3A%2F%2F'));
});

test('URL：空输入与非法编码给人话提示', () => {
  assert.match(U.run('', 'encode', 'component').message, /请先输入/);
  const bad = U.run('%E4%B8', 'decode', 'component');
  assert.strictEqual(bad.ok, false);
  assert.match(bad.message, /不是有效的 URL 编码/);
  assert.strictEqual(U.run('100%', 'decode', 'component').ok, false);
  assert.strictEqual(U.run('\ud800', 'encode', 'component').ok, false);
  assert.match(U.run('\ud800', 'encode', 'component').message, /无法编码/);
  assert.strictEqual(U.run('abc', 'decode', 'component').text, 'abc');
});

// ---------- Base64 ----------
test('Base64：中文 UTF-8 往返与已知值', () => {
  assert.strictEqual(B.run('你好，世界', 'encode').text, Buffer.from('你好，世界').toString('base64'));
  assert.strictEqual(B.run('5L2g5aW9', 'decode').text, '你好');
  assert.strictEqual(B.run(B.run('张三😀abc', 'encode').text, 'decode').text, '张三😀abc');
  assert.strictEqual(B.run('a', 'encode').text, 'YQ==');
  assert.strictEqual(B.run('5L2g\n5aW9', 'decode').text, '你好'); // 允许换行
});

test('Base64：空输入、非法字符、长度不对、二进制数据', () => {
  assert.match(B.run('', 'encode').message, /请先输入/);
  assert.match(B.run('  ', 'decode').message, /请先输入/);
  assert.match(B.run('abc$', 'decode').message, /解码失败/);
  assert.match(B.run('A', 'decode').message, /解码失败/);
  assert.match(B.run('/w==', 'decode').message, /解码失败/); // 0xFF 不是合法 UTF-8
});

// ---------- 随机密码 ----------
const rnd = (n) => Array.from(crypto.randomBytes(n));
const ALL = { length: 12, lower: true, upper: true, digit: true, symbol: true };

test('密码：长度边界 4 与 64，非法长度提示', () => {
  assert.strictEqual(P.generate({ ...ALL, length: 4 }, rnd(P.bytesNeeded(4))).text.length, 4);
  assert.strictEqual(P.generate({ ...ALL, length: 64 }, rnd(P.bytesNeeded(64))).text.length, 64);
  [3, 65, 0, -1, 4.5, NaN, undefined].forEach((l) => {
    assert.match(P.generate({ ...ALL, length: l }, rnd(100)).message, /4 到 64/);
  });
});

test('密码：每个选中的类型至少出现一个（长度 4、4 类，跑 300 次）', () => {
  for (let i = 0; i < 300; i += 1) {
    const t = P.generate({ ...ALL, length: 4 }, rnd(P.bytesNeeded(4))).text;
    assert.match(t, /[a-z]/);
    assert.match(t, /[A-Z]/);
    assert.match(t, /\d/);
    assert.ok(
      [...t].some((c) => P.SETS.symbol.includes(c)),
      t
    );
  }
});

test('密码：只选部分类型时不会混入其他类型', () => {
  for (let i = 0; i < 50; i += 1) {
    assert.match(P.generate({ length: 20, digit: true }, rnd(P.bytesNeeded(20))).text, /^\d{20}$/);
    assert.match(P.generate({ length: 20, lower: true, upper: true }, rnd(P.bytesNeeded(20))).text, /^[A-Za-z]{20}$/);
  }
});

test('密码：排除易混淆字符；至少选一类；没有随机数时提示', () => {
  for (let i = 0; i < 100; i += 1) {
    assert.doesNotMatch(
      P.generate({ ...ALL, length: 30, noAmbiguous: true }, rnd(P.bytesNeeded(30))).text,
      /[O0oIl1|]/
    );
  }
  assert.match(P.generate({ length: 8 }, rnd(50)).message, /至少选择/);
  assert.match(P.generate(ALL, []).message, /没有拿到随机数/);
  assert.match(P.generate(ALL, null).message, /没有拿到随机数/);
});

test('密码：随机数用完时给提示而不是抛错；相同字节得到相同结果', () => {
  assert.match(P.generate(ALL, [1, 2, 3]).message, /不够用/);
  const bytes = rnd(P.bytesNeeded(12));
  assert.strictEqual(P.generate(ALL, bytes).text, P.generate(ALL, bytes).text);
  // 大于 255 - (256 % n) 的字节被拒绝：全 255 的字节流必然用尽
  assert.match(P.generate(ALL, new Array(300).fill(255)).message, /不够用/);
});

test('密码：降级字节来自 Math.random 且范围 0-255', () => {
  const b = P.fallbackBytes(1000, () => 0.999999);
  assert.strictEqual(b.length, 1000);
  assert.ok(b.every((x) => x >= 0 && x <= 255));
  assert.deepStrictEqual(
    P.fallbackBytes(3, () => 0),
    [0, 0, 0]
  );
  assert.strictEqual(P.generate(ALL, P.fallbackBytes(P.bytesNeeded(12))).ok, true);
});

test('密码：字符分布大致均匀（无明显取模偏差）', () => {
  const counts = {};
  for (let i = 0; i < 400; i += 1) {
    [...P.generate({ length: 64, digit: true }, rnd(P.bytesNeeded(64))).text].forEach((c) => {
      counts[c] = (counts[c] || 0) + 1;
    });
  }
  Object.values(counts).forEach((n) => assert.ok(n > 2200 && n < 2900, String(n))); // 期望 2560
});

test('密码：熵估算与强度标签', () => {
  assert.strictEqual(P.entropyBits(16, 62), 95);
  assert.strictEqual(P.strengthLabel(30), '弱');
  assert.strictEqual(P.strengthLabel(50), '一般');
  assert.strictEqual(P.strengthLabel(70), '较强');
  assert.strictEqual(P.strengthLabel(95), '很强');
});

// ---------- 日期间隔 ----------
test('日期间隔：闰年、平年、跨年', () => {
  assert.strictEqual(D.diff('2024-02-28', '2024-03-01').days, 2);
  assert.strictEqual(D.diff('2023-02-28', '2023-03-01').days, 1);
  assert.strictEqual(D.diff('2023-12-31', '2024-01-01').days, 1);
  assert.strictEqual(D.diff('2025-01-01', '2025-01-01').days, 0);
  assert.strictEqual(D.diff('2000-01-01', '2025-01-01').days, 9132);
  assert.strictEqual(D.diff('2024-01-01', '2025-01-01').days, 366);
});

test('日期间隔：反向自动对调并标记', () => {
  const r = D.diff('2025-03-01', '2025-01-01');
  assert.strictEqual(r.reversed, true);
  assert.strictEqual(r.days, 59);
  assert.strictEqual(D.diff('2025-01-01', '2025-03-01').reversed, false);
  assert.match(D.toText(r, '2025-03-01', '2025-01-01'), /相反顺序/);
});

test('日期间隔：周、月、年差', () => {
  const r = D.diff('2024-01-31', '2024-03-01');
  assert.strictEqual(r.months, 1);
  assert.strictEqual(r.remainDays, 1); // 1 月 31 日 + 1 个月 = 2 月 29 日（闰年月末）
  const y = D.diff('2000-01-01', '2025-01-01');
  assert.deepStrictEqual([y.years, y.months, y.remainDays], [25, 0, 0]);
  const w = D.diff('2025-01-01', '2025-01-23');
  assert.deepStrictEqual([w.weeks, w.weekDays, w.days], [3, 1, 22]);
  const m = D.diff('2023-05-15', '2025-08-20');
  assert.deepStrictEqual([m.years, m.months, m.remainDays, m.totalMonths], [2, 3, 5, 27]);
});

test('日期间隔：工作日（周一到周五）', () => {
  assert.strictEqual(D.diff('2025-01-06', '2025-01-13').workdays, 5); // 周一到下周一
  assert.strictEqual(D.diff('2025-01-06', '2025-01-11').workdays, 5); // 周一到周六，含周一不含周六
  assert.strictEqual(D.diff('2025-01-11', '2025-01-13').workdays, 0); // 周六到周一，只有周末
  assert.strictEqual(D.diff('2025-01-01', '2025-01-01').workdays, 0);
  assert.strictEqual(D.diff('2025-01-01', '2025-12-31').workdays, 260); // 2025 年共 261 个工作日，不含 12 月 31 日（周三）
});

test('日期间隔：含结束日选项', () => {
  const r = D.diff('2025-01-06', '2025-01-06', { includeEnd: true });
  assert.deepStrictEqual([r.days, r.workdays], [1, 1]);
  const s = D.diff('2025-01-06', '2025-01-13', { includeEnd: true });
  assert.deepStrictEqual([s.days, s.workdays], [8, 6]);
  assert.strictEqual(D.diff('2025-01-11', '2025-01-12', { includeEnd: true }).workdays, 0);
});

test('日期间隔：非法与空输入', () => {
  assert.match(D.diff('', '2025-01-01').message, /请选择/);
  assert.match(D.diff('2025-01-01', '').message, /请选择/);
  assert.match(D.diff('2025-02-30', '2025-03-01').message, /格式不对/);
  assert.match(D.diff('abc', '2025-03-01').message, /格式不对/);
  assert.match(D.diff('0999-01-01', '2025-03-01').message, /格式不对/);
  assert.strictEqual(D.parseDate('2025/1/2').t, Date.UTC(2025, 0, 2));
});

// ---------- 单位换算 ----------
test('单位：长度换算与精度', () => {
  assert.strictEqual(N.convertText('length', 'km', 'm', '1').text, '1000');
  assert.strictEqual(N.convertText('length', 'mi', 'm', '1').text, '1609.344');
  assert.strictEqual(N.convertText('length', 'in', 'cm', '1').text, '2.54');
  assert.strictEqual(N.convertText('length', 'ft', 'in', '1').text, '12');
  assert.strictEqual(N.convertText('length', 'm', 'chi', '1').text, '3');
  assert.strictEqual(N.convertText('length', 'li', 'm', '1').text, '500');
  assert.strictEqual(N.convertText('length', 'cm', 'mm', '0.1').text, '1'); // 浮点误差被消除
  assert.strictEqual(N.convertText('length', 'm', 'm', '3.5').text, '3.5');
});

test('单位：重量换算', () => {
  assert.strictEqual(N.convertText('weight', 'kg', 'jin', '1').text, '2');
  assert.strictEqual(N.convertText('weight', 'jin', 'liang', '1').text, '10');
  assert.strictEqual(N.convertText('weight', 'lb', 'kg', '1').text, '0.45359237');
  assert.strictEqual(N.convertText('weight', 't', 'kg', '2.5').text, '2500');
  assert.strictEqual(N.convertText('weight', 'oz', 'g', '1').text, '28.349523125');
});

test('单位：温度换算与绝对零度', () => {
  assert.strictEqual(N.convertText('temperature', 'C', 'F', '100').text, '212');
  assert.strictEqual(N.convertText('temperature', 'C', 'F', '-40').text, '-40');
  assert.strictEqual(N.convertText('temperature', 'K', 'C', '0').text, '-273.15');
  assert.strictEqual(N.convertText('temperature', 'F', 'C', '32').text, '0');
  assert.match(N.convertText('temperature', 'C', 'K', '-300').message, /绝对零度/);
  assert.match(N.convertText('temperature', 'K', 'C', '-1').message, /绝对零度/);
});

test('单位：往返换算回到原值', () => {
  N.CATEGORIES.forEach((cat) => {
    cat.units.forEach((a) =>
      cat.units.forEach((b) => {
        [0, 1, 36.6, 1234.5678].forEach((v) => {
          const there = N.convert(cat.id, a.id, b.id, v);
          const back = N.convert(cat.id, b.id, a.id, there.value);
          assert.ok(Math.abs(back.value - v) <= 1e-9 * Math.max(1, Math.abs(v)), `${cat.id} ${a.id}->${b.id} ${v}`);
        });
      })
    );
  });
});

test('单位：空、非数字、科学计数法、负零', () => {
  const empty = N.convertText('length', 'm', 'km', '');
  assert.strictEqual(empty.ok, false);
  assert.strictEqual(empty.empty, true);
  assert.match(N.convertText('length', 'm', 'km', 'abc').message, /只能输入数字/);
  assert.match(N.convertText('length', 'm', 'km', '1,5').message, /只能输入数字/);
  assert.match(N.convertText('length', 'm', 'km', '1e999').message, /太大/);
  assert.strictEqual(N.convertText('length', 'km', 'm', '1e2').text, '100000');
  assert.strictEqual(N.convertText('length', 'm', 'km', '-0').text, '0');
  assert.strictEqual(N.convertText('length', 'm', 'km', '.5').text, '0.0005');
  assert.strictEqual(N.formatNumber(0.1 + 0.2), '0.3');
  assert.match(N.convertText('xxx', 'm', 'km', '1').message, /请选择/);
  assert.match(N.convertText('length', 'zz', 'km', '1').message, /请选择/);
});
