'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Zip = require('../js/core/zip.js');

const enc = (s) => new TextEncoder().encode(s);

test('CRC-32 与已知值一致', () => {
  assert.equal(Zip.crc32(new Uint8Array(0)), 0);
  assert.equal(Zip.crc32(enc('123456789')), 0xcbf43926); // 标准校验值
  assert.equal(Zip.crc32(enc('The quick brown fox jumps over the lazy dog')), 0x414fa339);
  assert.equal(Zip.crc32(enc('a')), 0xe8b7be43);
  // 分段续算与一次算完相同
  const part = Zip.crc32(enc('12345'));
  assert.equal(Zip.crc32(enc('6789'), part), 0xcbf43926);
});

test('DOS 日期时间编码', () => {
  const dt = Zip.dosDateTime(new Date(2026, 11, 30, 13, 45, 58));
  assert.equal(dt.date, ((2026 - 1980) << 9) | (12 << 5) | 30);
  assert.equal(dt.time, (13 << 11) | (45 << 5) | 29);
  assert.equal(Zip.dosDateTime(new Date(1970, 0, 1)).date >> 9, 0, '早于 1980 年按 1980 年处理');
});

/** 按 APPNOTE 逐字节解析，独立于 readZip，确认结构字段 */
function parseByHand(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50, 'EOCD 签名');
  const count = v.getUint16(end + 10, true);
  const cdSize = v.getUint32(end + 12, true);
  const cdOff = v.getUint32(end + 16, true);
  assert.equal(cdOff + cdSize, end);
  const out = [];
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    assert.equal(v.getUint32(p, true), 0x02014b50);
    const madeBy = v.getUint16(p + 4, true);
    const flags = v.getUint16(p + 8, true);
    const method = v.getUint16(p + 10, true);
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 24, true);
    const nlen = v.getUint16(p + 28, true);
    const extAttr = v.getUint32(p + 38, true);
    const off = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nlen));
    assert.equal(v.getUint32(off, true), 0x04034b50);
    assert.equal(v.getUint16(off + 8, true), 0, '本地头：存储');
    assert.equal(v.getUint32(off + 18, true), size, '本地头：压缩后大小');
    const data = bytes.subarray(off + 30 + nlen, off + 30 + nlen + size);
    out.push({ name, madeBy, extAttr, flags, method, crc, data });
    p += 46 + nlen;
  }
  return out;
}

test('写出的 ZIP 结构正确：签名、偏移、大小、CRC、UTF-8 文件名', () => {
  const files = [
    { name: 'logo.svg', data: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
    { name: 'png/icon-16.png', data: new Uint8Array([137, 80, 78, 71, 0, 255]) },
    { name: '品牌规范.html', data: '<!DOCTYPE html><p>示例</p>' },
    { name: 'empty.txt', data: '' }
  ];
  const zip = Zip.createZip(files, { date: new Date(2026, 0, 2, 3, 4, 6) });
  const entries = parseByHand(zip);
  assert.deepEqual(
    entries.map((e) => e.name),
    files.map((f) => f.name)
  );
  entries.forEach((e, i) => {
    const raw = typeof files[i].data === 'string' ? enc(files[i].data) : files[i].data;
    assert.equal(e.method, 0);
    assert.equal(e.flags & 0x0800, 0x0800, 'UTF-8 标志');
    // 创建者写 Unix（3）：Info-ZIP unzip 才不会把 UTF-8 文件名当 DOS 代码页转换；权限 rw-r--r--
    assert.equal(e.madeBy, 0x0314, '创建者：Unix，规范 2.0');
    assert.equal(e.extAttr >>> 16, 0o100644, '外部属性：普通文件 0644');
    assert.deepEqual(Array.from(e.data), Array.from(raw));
    assert.equal(e.crc, Zip.crc32(raw));
  });
});

test('readZip 读回的内容与写入一致，并检查 CRC', () => {
  const big = new Uint8Array(200000).map((_, i) => (i * 31) & 255);
  const zip = Zip.createZip([
    { name: 'a.bin', data: big },
    { name: 'dir/b.txt', data: 'hello' }
  ]);
  const back = Zip.readZip(zip);
  assert.equal(back.length, 2);
  assert.ok(back.every((e) => e.crcOk));
  assert.deepEqual(Array.from(back[0].data.subarray(0, 50)), Array.from(big.subarray(0, 50)));
  assert.equal(new TextDecoder().decode(back[1].data), 'hello');
  // 篡改数据后 CRC 校验失败
  const bad = zip.slice();
  bad[30 + 5 + 10] ^= 0xff;
  assert.equal(Zip.readZip(bad)[0].crcOk, false);
});

test('文件名清理：反斜杠、开头斜杠、.. 都去掉；重名报错', () => {
  assert.equal(Zip.cleanName('\\a\\..\\b/./c.txt'), 'a/b/c.txt');
  assert.throws(() => Zip.cleanName('../..'));
  assert.throws(() =>
    Zip.createZip([
      { name: 'x.txt', data: '1' },
      { name: '/x.txt', data: '2' }
    ])
  );
  assert.throws(() => Zip.createZip([{ name: 'x', data: 42 }]));
});

test('损坏的 ZIP 读取时报错', () => {
  assert.throws(() => Zip.readZip(new Uint8Array(10)), /中央目录/);
  const zip = Zip.createZip([{ name: 'a.txt', data: 'abc' }]);
  const broken = zip.slice();
  broken[0] = 0;
  assert.throws(() => Zip.readZip(broken), /本地文件头/);
});
