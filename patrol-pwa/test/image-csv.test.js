'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const IM = require('../js/core/image-math.js');
const Csv = require('../js/core/csv.js');

test('fitWithin：长边压到 1280，等比、不放大', () => {
  assert.deepEqual(IM.fitWithin(4032, 3024), { width: 1280, height: 960, scale: 1280 / 4032, resized: true });
  assert.deepEqual(IM.fitWithin(3024, 4032), { width: 960, height: 1280, scale: 1280 / 4032, resized: true });
  assert.deepEqual(IM.fitWithin(800, 600), { width: 800, height: 600, scale: 1, resized: false });
  assert.deepEqual(IM.fitWithin(1280, 1280), { width: 1280, height: 1280, scale: 1, resized: false });
  // 极端长图：短边至少 1 像素
  assert.equal(IM.fitWithin(100000, 10).height, 1);
  // 四舍五入
  assert.equal(IM.fitWithin(4000, 2251).height, 720);
  assert.equal(IM.fitWithin(2000, 1000, 640).height, 320);
  assert.throws(() => IM.fitWithin(0, 100));
  assert.throws(() => IM.fitWithin(NaN, 100));
});

test('压缩参数：默认 1280 / 0.75 / JPEG，越界收拢', () => {
  assert.equal(IM.DEFAULTS.maxSide, 1280);
  assert.equal(IM.DEFAULTS.quality, 0.75);
  assert.deepEqual(IM.normalizeOptions(), { maxSide: 1280, quality: 0.75, mime: 'image/jpeg' });
  assert.deepEqual(IM.normalizeOptions({ maxSide: 99999, quality: 2 }), {
    maxSide: 4096,
    quality: 0.95,
    mime: 'image/jpeg'
  });
  assert.deepEqual(IM.normalizeOptions({ maxSide: 10, quality: 0.1 }), {
    maxSide: 320,
    quality: 0.4,
    mime: 'image/jpeg'
  });
});

test('图片类型判断与输出文件名', () => {
  assert.equal(IM.isImageFile('image/heic', ''), true);
  assert.equal(IM.isImageFile('application/pdf', 'a.jpg'), false);
  assert.equal(IM.isImageFile('', 'IMG_0001.JPG'), true);
  assert.equal(IM.isImageFile('', 'a.txt'), false);
  assert.equal(IM.outputName('现场 照片.png'), '现场_照片.jpg');
  assert.equal(IM.outputName('', 3), 'photo-3.jpg');
});

test('CSV 转义：逗号、引号、换行、首尾空格', () => {
  assert.equal(Csv.escapeCell('a,b'), '"a,b"');
  assert.equal(Csv.escapeCell('说"明"'), '"说""明"""');
  assert.equal(Csv.escapeCell('第一行\n第二行'), '"第一行\n第二行"');
  assert.equal(Csv.escapeCell(' 前后空格 '), '" 前后空格 "');
  assert.equal(Csv.escapeCell(null), '');
  assert.equal(Csv.escapeCell(undefined), '');
  assert.equal(Csv.escapeCell(0), '0');
  assert.equal(Csv.escapeCell(-3.5), '-3.5', '负数是数字，不加单引号');
  assert.equal(Csv.escapeCell(NaN), '');
  assert.equal(Csv.escapeCell(true), 'true');
});

test('CSV 防公式注入：= + - @ 开头的文本加单引号', () => {
  assert.equal(Csv.escapeCell('=1+1'), "'=1+1");
  assert.equal(Csv.escapeCell('+86'), "'+86");
  assert.equal(Csv.escapeCell('-cmd'), "'-cmd");
  assert.equal(Csv.escapeCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(Csv.escapeCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
});

test('toCsv：BOM + CRLF；parse 往返', () => {
  const rows = [
    ['点位', '说明', '数量'],
    ['B2 排水泵坑', '水位 "偏高",\n约 30 cm', 3],
    ['=危险', '', null]
  ];
  const text = Csv.toCsv(rows);
  assert.ok(text.startsWith('\ufeff'));
  assert.ok(text.endsWith('\r\n'));
  const back = Csv.parse(text);
  assert.deepEqual(back, [
    ['点位', '说明', '数量'],
    ['B2 排水泵坑', '水位 "偏高",\n约 30 cm', '3'],
    ["'=危险", '', '']
  ]);
  assert.equal(Csv.toCsv([['a']], { bom: false, eol: '\n' }), 'a\n');
  assert.equal(Csv.toCsv([]), '\ufeff');
});

test('tableRows 与 safeFileName', () => {
  const rows = Csv.tableRows(
    [
      { key: 'a', label: 'A' },
      { key: 'b', label: 'B' }
    ],
    [{ a: 1, b: 'x' }, { a: 2 }]
  );
  assert.deepEqual(rows, [
    ['A', 'B'],
    [1, 'x'],
    [2, undefined]
  ]);
  assert.equal(Csv.safeFileName('统计/2026:12*30?.csv'), '统计_2026_12_30_.csv');
  assert.equal(Csv.safeFileName(''), 'export');
});
