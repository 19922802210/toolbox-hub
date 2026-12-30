// C4 二维码：第三方库头部、UTF-8 设置、矩阵尺寸与定位图案、绘制布局
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const qrcode = require('../utils/qrcode');
const Q = require('../pages/tools/qrcode/logic');

test('utils/qrcode.js 文件头保留版权、MIT 许可与来源 URL', () => {
  const head = fs.readFileSync(path.join(__dirname, '../utils/qrcode.js'), 'utf8').split('\n').slice(0, 25).join('\n');
  assert.match(head, /qrcode-generator 1\.4\.4/);
  assert.match(head, /Kazuhiko Arase/);
  assert.match(head, /MIT/);
  assert.match(head, /https:\/\/unpkg\.com\/qrcode-generator@1\.4\.4\/qrcode\.js/);
  assert.match(head, /Copyright \(c\) 2009 Kazuhiko Arase/);
});

test('logic 加载后 stringToBytes 已设为 UTF-8，中文按 3 字节编码', () => {
  assert.strictEqual(qrcode.stringToBytes, qrcode.stringToBytesFuncs['UTF-8']);
  assert.deepStrictEqual(qrcode.stringToBytes('中'), [0xe4, 0xb8, 0xad]);
  assert.deepStrictEqual(qrcode.stringToBytes('😀'), [0xf0, 0x9f, 0x98, 0x80]);
  assert.deepStrictEqual(qrcode.stringToBytes('a'), [0x61]);
  // 默认函数会把中文截成单字节（乱码），这里确认两者确实不同
  assert.notDeepStrictEqual(qrcode.stringToBytesFuncs['default']('中'), [0xe4, 0xb8, 0xad]);
});

test('中文内容按 UTF-8 计入容量：6 个汉字（18 字节）在 L 级别需要版本 2（25 格）', () => {
  assert.strictEqual(Q.makeMatrix('你好你好你好', 'L').size, 25);
  assert.strictEqual(Q.makeMatrix('abcdefghijklmnopq', 'L').size, 21); // 17 个英文字节正好装进版本 1
  assert.strictEqual(Q.makeMatrix('abcdefghijklmnopqr', 'L').size, 25);
});

test('固定文本的矩阵尺寸与三个定位图案', () => {
  const r = Q.makeMatrix('Hello', 'M');
  assert.ok(r.ok);
  assert.strictEqual(r.size, 21);
  assert.strictEqual(r.version, 1);
  assert.strictEqual(r.modules.length, 21);
  assert.ok(r.modules.every((row) => row.length === 21));
  const m = r.modules;
  // 左上角定位图案首行 7 个黑格，第 8 格是分隔白格
  assert.deepStrictEqual(m[0].slice(0, 8), [true, true, true, true, true, true, true, false]);
  assert.deepStrictEqual(m[1].slice(0, 7), [true, false, false, false, false, false, true]);
  assert.deepStrictEqual(m[3].slice(0, 7), [true, false, true, true, true, false, true]);
  // 右上角、左下角同样有定位图案
  assert.deepStrictEqual(m[0].slice(14), [true, true, true, true, true, true, true]);
  assert.deepStrictEqual(m[14].slice(0, 7), [true, true, true, true, true, true, true]);
  // 右下角没有定位图案
  assert.notDeepStrictEqual(m[20].slice(14), [true, true, true, true, true, true, true]);
});

test('纠错等级越高，同样内容的版本不会更小', () => {
  const text = '示例公司工具箱：张三 13800000000';
  const sizes = ['L', 'M', 'Q', 'H'].map((l) => Q.makeMatrix(text, l).size);
  for (let i = 1; i < sizes.length; i += 1) assert.ok(sizes[i] >= sizes[i - 1], sizes.join());
  assert.strictEqual(Q.makeMatrix('x', 'Z').ok, true); // 未知等级按 M 处理
});

test('空内容、过长内容给出人话提示；超过 1000 字符有警告', () => {
  assert.match(Q.makeMatrix('').message, /请先输入/);
  assert.match(Q.makeMatrix('   ').message, /请先输入/);
  const big = Q.makeMatrix('a'.repeat(3000), 'H');
  assert.strictEqual(big.ok, false);
  assert.match(big.message, /内容太长/);
  assert.strictEqual(Q.lengthWarning('a'.repeat(1000)), '');
  assert.match(Q.lengthWarning('a'.repeat(1001)), /1001 个字符/);
  assert.match(Q.lengthWarning('😀'.repeat(1001)), /1001 个字符/); // 按码点数，不按 UTF-16 单元
  const ok = Q.makeMatrix('a'.repeat(1500), 'L');
  assert.ok(ok.ok);
  assert.match(ok.warning, /超过 1000/);
  assert.strictEqual(Q.makeMatrix('短内容').warning, '');
});

test('布局：4 格白边、整数格宽、居中；矩形不越界且还原出矩阵', () => {
  const l = Q.layout(21, 640);
  assert.strictEqual(l.cell, Math.floor(640 / 29));
  assert.strictEqual(l.offset, Math.floor((640 - l.cell * 21) / 2));
  assert.ok(l.offset >= l.cell * 4 - 1);
  const m = Q.makeMatrix('张三', 'Q');
  const rects = Q.darkRects(m.modules, 640);
  const lay = Q.layout(m.size, 640);
  rects.forEach(([x, y, w, h]) => {
    assert.ok(x >= lay.offset && y >= lay.offset && x + w <= 640 - lay.offset && y + h <= 640 - lay.offset);
    assert.strictEqual(h, lay.cell);
  });
  // 由矩形还原黑格，应与矩阵完全一致
  const back = m.modules.map((row) => row.map(() => false));
  rects.forEach(([x, y, w]) => {
    const r = (y - lay.offset) / lay.cell;
    for (let c = (x - lay.offset) / lay.cell; c < (x - lay.offset + w) / lay.cell; c += 1) back[r][c] = true;
  });
  assert.deepStrictEqual(back, m.modules);
  assert.strictEqual(Q.layout(100, 50).cell, 1); // 画布太小也不会得到 0
});
