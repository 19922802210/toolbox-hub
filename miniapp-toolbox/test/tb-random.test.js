// 综合工具箱 · 随机工具（纯函数：无偏取数、抽签不重复、随机数、骰子）
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const L = require('../pages/tools/random/logic');

const bytes = (n) => Array.from(crypto.randomBytes(n));

test('取数：范围正确、拒绝采样、字节不够时报 E_BYTES', () => {
  const pick = L.createPicker(bytes(4000));
  for (let i = 0; i < 900; i += 1) {
    const v = pick(7);
    assert.ok(Number.isInteger(v) && v >= 0 && v < 7);
  }
  // 0xFFFFFFFF 超出 n = 3 的无偏上限，会被丢弃，用下一组字节
  const p2 = L.createPicker([255, 255, 255, 255, 0, 0, 0, 5]);
  assert.strictEqual(p2(3), 2);
  assert.throws(
    () => p2(3),
    (e) => e.code === 'E_BYTES'
  );
  assert.throws(() => L.createPicker([1, 2, 3, 4])(0));
  const max = L.createPicker([255, 255, 255, 254])(4294967296);
  assert.strictEqual(max, 4294967294);
});

test('取数大致均匀（卡方粗检，n = 6，6000 次）', () => {
  const pick = L.createPicker(bytes(6000 * 4 * 2));
  const counts = new Array(6).fill(0);
  for (let i = 0; i < 6000; i += 1) counts[pick(6)] += 1;
  const chi = counts.reduce((a, c) => a + ((c - 1000) * (c - 1000)) / 1000, 0);
  assert.ok(chi < 30, '卡方值 ' + chi.toFixed(1));
});

test('名单：去空行、去首尾空格、可选去重', () => {
  const p = L.parseNames(' 张三 \n\n李四\n张三\n王五\r\n');
  assert.deepStrictEqual(p.names, ['张三', '李四', '王五']);
  assert.strictEqual(p.duplicates, 1);
  assert.deepStrictEqual(L.parseNames('张三\n张三', { dedupe: false }).names, ['张三', '张三']);
  assert.deepStrictEqual(L.parseNames('').names, []);
});

test('抽签：不重复、数量正好、超过名单人数时提示', () => {
  const names = ['张三', '李四', '王五', '赵六', '钱七', '孙八'];
  for (let i = 0; i < 200; i += 1) {
    const r = L.draw(names, '4', bytes(L.bytesNeeded('draw', { count: '4' })));
    assert.ok(r.ok);
    assert.strictEqual(r.picked.length, 4);
    assert.strictEqual(new Set(r.picked).size, 4);
    r.picked.forEach((n) => assert.ok(names.includes(n)));
  }
  const all = L.draw(names, '6', bytes(200));
  assert.deepStrictEqual(all.picked.slice().sort(), names.slice().sort());
  const over = L.draw(names, '7', bytes(200));
  assert.strictEqual(over.ok, false);
  assert.match(over.message, /只有 6 人/);
  assert.strictEqual(L.draw([], '1', bytes(100)).ok, false);
  assert.strictEqual(L.draw(names, '0', bytes(100)).ok, false);
  assert.strictEqual(L.draw(names, '1.5', bytes(100)).ok, false);
  assert.strictEqual(L.draw(names, '2', []).ok, false, '没有随机字节');
});

test('随机数：范围、个数、不重复（小范围洗牌 / 大范围拒绝法）、排序、参数校验', () => {
  const r = L.numbers({ min: '1', max: '10', count: '10', unique: true }, bytes(500));
  assert.ok(r.ok);
  assert.deepStrictEqual(
    r.values.slice().sort((a, b) => a - b),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  );
  const big = L.numbers({ min: '-1000000000', max: '1000000000', count: '100', unique: true, sort: true }, bytes(2000));
  assert.ok(big.ok);
  assert.strictEqual(new Set(big.values).size, 100);
  assert.ok(big.values.every((v, i) => i === 0 || v >= big.values[i - 1]));
  assert.ok(big.values.every((v) => v >= -1e9 && v <= 1e9));
  const rep = L.numbers({ min: '5', max: '5', count: '3', unique: false }, bytes(200));
  assert.deepStrictEqual(rep.values, [5, 5, 5]);
  const msg = (p) => L.checkNumbers(Object.assign({ min: '1', max: '10', count: '1', unique: true }, p)).message;
  assert.match(msg({ count: '11' }), /只有 10 个整数/);
  assert.match(msg({ min: '10', max: '1' }), /不能大于/);
  assert.match(msg({ min: '1.5' }), /整数/);
  assert.match(msg({ max: '2000000000' }), /10 亿/);
  assert.match(msg({ count: '101', unique: false }), /1 到 100/);
});

test('掷骰子：每颗在 1 到面数之间，合计正确；参数校验', () => {
  for (const sides of L.DICE_SIDES) {
    const r = L.roll({ dice: 6, sides }, bytes(200));
    assert.ok(r.ok);
    assert.strictEqual(r.faces.length, 6);
    assert.ok(r.faces.every((f) => f >= 1 && f <= sides));
    assert.strictEqual(
      r.total,
      r.faces.reduce((a, b) => a + b, 0)
    );
  }
  assert.strictEqual(L.roll({ dice: 0, sides: 6 }, bytes(100)).ok, false);
  assert.strictEqual(L.roll({ dice: 11, sides: 6 }, bytes(100)).ok, false);
  assert.strictEqual(L.roll({ dice: 1, sides: 7 }, bytes(100)).ok, false);
});

test('降级随机源与所需字节数', () => {
  const fb = L.fallbackBytes(16, () => 0.5);
  assert.deepStrictEqual(fb, new Array(16).fill(128));
  assert.ok(L.bytesNeeded('draw', { count: '10' }) >= 10 * 8);
  assert.ok(L.bytesNeeded('number', { count: '100', unique: true }) >= 100 * 8);
  assert.ok(L.bytesNeeded('dice', { dice: 6 }) >= 6 * 8);
});
