// 综合工具箱 · 进制转换（纯函数：BigInt 与逐位除法两条路径、大数、非法输入）
const test = require('node:test');
const assert = require('node:assert');
const L = require('../pages/tools/radix/logic');

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

test('常见值：255、负数、0、大小写', () => {
  const r = L.convert('255', 10);
  assert.deepStrictEqual(r.values, { 2: '11111111', 8: '377', 10: '255', 16: 'FF', 36: '73' });
  assert.strictEqual(r.bits, 8);
  assert.strictEqual(L.convert('ff', 16, { upper: false }).values[16], 'ff');
  assert.strictEqual(L.convert('-255', 10).values[16], '-FF');
  assert.strictEqual(L.convert('-255', 10).negative, true);
  const zero = L.convert('-0', 10);
  assert.strictEqual(zero.negative, false);
  assert.deepStrictEqual(Object.values(zero.values), ['0', '0', '0', '0', '0']);
  assert.strictEqual(zero.bits, 0);
  assert.strictEqual(L.convert('000123', 10).values[10], '123');
});

test('大整数：2^64 - 1、2^1023，超过 1024 位拒绝', () => {
  const max64 = L.convert('18446744073709551615', 10);
  assert.strictEqual(max64.values[16], 'FFFFFFFFFFFFFFFF');
  assert.strictEqual(max64.values[2], '1'.repeat(64));
  assert.strictEqual(max64.values[36], '3W5E11264SGSF');
  assert.strictEqual(max64.bits, 64);
  const p1023 = L.convert('1' + '0'.repeat(1023), 2);
  assert.ok(p1023.ok);
  assert.strictEqual(p1023.bits, 1024);
  assert.strictEqual(p1023.values[16], '8' + '0'.repeat(255));
  const tooBig = L.convert('1' + '0'.repeat(1024), 2);
  assert.strictEqual(tooBig.ok, false);
  assert.match(tooBig.message, /1024/);
  assert.strictEqual(L.convert('1'.repeat(1101), 2).ok, false, '超长粘贴直接拒绝');
});

test('有 BigInt 和没有 BigInt 两条路径结果完全一致（随机 400 组），且各栏结果能再转回来', () => {
  let s = 7;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  for (let i = 0; i < 400; i += 1) {
    const base = L.BASES[Math.floor(rnd() * L.BASES.length)];
    let text = '';
    const len = 1 + Math.floor(rnd() * 120);
    for (let j = 0; j < len; j += 1) text += ALPHABET[Math.floor(rnd() * base)];
    if (rnd() < 0.3) text = '-' + text;
    const a = L.convert(text, base, { useBigInt: true });
    const b = L.convert(text, base, { useBigInt: false });
    assert.deepStrictEqual(a, b, text + ' / ' + base);
    if (!a.ok) continue;
    for (const to of L.BASES) {
      const back = L.convert(a.values[to], to);
      assert.ok(back.ok);
      assert.strictEqual(back.values[base].toLowerCase(), a.values[base].toLowerCase());
    }
  }
});

test('逐位除法：基本正确性', () => {
  assert.deepStrictEqual(L.convertDigits([2, 5, 5], 10, 16), [15, 15]);
  assert.deepStrictEqual(L.convertDigits([0], 10, 2), [0]);
  assert.deepStrictEqual(L.convertDigits([1, 0, 0, 0], 2, 10), [8]);
});

test('前缀与分隔符：0x / 0b / 0o、空格、下划线、逗号；十六进制里的 0b 是数字', () => {
  assert.strictEqual(L.convert('0xFF', 16).values[10], '255');
  assert.strictEqual(L.convert('0b1010', 2).values[10], '10');
  assert.strictEqual(L.convert('0o755', 8).values[10], '493');
  assert.strictEqual(L.convert('1111_0000', 2).values[16], 'F0');
  assert.strictEqual(L.convert('1,000,000', 10).values[16], 'F4240');
  assert.strictEqual(L.convert(' 12 34 ', 10).values[10], '1234');
  assert.strictEqual(L.convert('0b1', 16).values[10], '177', '0b1 在十六进制里是 0xB1');
  const hint = L.convert('0x1F', 10);
  assert.strictEqual(hint.ok, false);
  assert.match(hint.message, /16/);
});

test('非法输入：空、错误的数字（指出第几个字符）、不支持的进制', () => {
  assert.strictEqual(L.convert('', 10).ok, false);
  assert.strictEqual(L.convert('-', 10).ok, false);
  assert.strictEqual(L.convert('0x', 16).ok, false);
  const bad = L.convert('1289', 8);
  assert.strictEqual(bad.ok, false);
  assert.match(bad.message, /第 3 个字符「8」不是 8 进制/);
  assert.strictEqual(L.convert('12', 2).ok, false);
  assert.strictEqual(L.convert('g', 16).ok, false);
  assert.strictEqual(L.convert('z!', 36).ok, false);
  assert.strictEqual(L.convert('10', 7).ok, false);
});

test('结果行与复制全部', () => {
  const r = L.convert('255', 10);
  const rows = L.resultRows(r);
  assert.deepStrictEqual(
    rows.map((x) => x.label),
    ['二进制', '八进制', '十进制', '十六进制', '三十六进制']
  );
  assert.strictEqual(L.copyAll(r), '二进制：11111111\n八进制：377\n十进制：255\n十六进制：FF\n三十六进制：73');
});
