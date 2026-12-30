'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const Z = require('../js/core/kb-zip.js');
const { readZip, crc32: refCrc } = require('./helpers/zip-reader.js');

const enc = (s) => new TextEncoder().encode(s);

test('CRC32：标准测试向量与分段计算', () => {
  assert.equal(Z.crc32(enc('123456789')), 0xcbf43926);
  assert.equal(Z.crc32(new Uint8Array(0)), 0);
  assert.equal(Z.crc32(enc('The quick brown fox jumps over the lazy dog')), 0x414fa339);
  const all = enc('分段计算的 CRC 应该与整体一致');
  const part = Z.crc32(all.subarray(10), Z.crc32(all.subarray(0, 10)));
  assert.equal(part, Z.crc32(all));
  const rnd = new Uint8Array(4096).map((_, i) => (i * 7919) % 256);
  assert.equal(Z.crc32(rnd), refCrc(rnd));
});

test('dosDateTime：格式正确，1980 年以前按 1980', () => {
  const d = Z.dosDateTime(new Date(2026, 11, 30, 13, 45, 59));
  assert.equal(d.date, ((2026 - 1980) << 9) | (12 << 5) | 30);
  assert.equal(d.time, (13 << 11) | (45 << 5) | 29);
  assert.equal(Z.dosDateTime(new Date(1970, 0, 1)).date, (0 << 9) | (1 << 5) | 1);
  assert.deepEqual(Z.dosDateTime(NaN), { date: 33, time: 0 });
});

test('写入后按格式解析回来：文件名、UTF-8 标志、CRC、内容、目录项', () => {
  const big = new Uint8Array(200000).map((_, i) => (i * 31 + 7) % 251);
  const bytes = Z.createZip([
    {
      name: '入职/示例公司新员工入职指南.md',
      data: '# 欢迎\n[[安全巡检规程]]\n',
      date: new Date(2026, 11, 30, 9, 0, 0)
    },
    { name: 'attachments/图 1.png', data: big },
    { name: '空.md', data: '' },
    { name: '空文件夹/子', dir: true },
    { name: '/../危险/../../路径.md', data: 'x' }
  ]);
  const zip = readZip(bytes);
  assert.deepEqual(
    zip.entries.map((e) => e.name),
    ['入职/示例公司新员工入职指南.md', 'attachments/图 1.png', '空.md', '空文件夹/子/', '危险/路径.md']
  );
  for (const e of zip.entries) {
    assert.equal(e.crcOk, true, e.name);
    assert.equal(e.utf8, true);
    assert.equal(e.method, 0);
  }
  assert.equal(zip.entries[0].data.toString('utf8'), '# 欢迎\n[[安全巡检规程]]\n');
  assert.deepEqual(new Uint8Array(zip.entries[1].data), big);
  assert.equal(zip.entries[2].data.length, 0);
  assert.equal(zip.entries[3].dir, true);
  assert.equal(zip.entries[0].date, Z.dosDateTime(new Date(2026, 11, 30, 9, 0, 0)).date);
});

test('buildZipParts 与 createZip 结果一致；重名、空名报错', () => {
  const entries = [{ name: 'a.md', data: 'A' }];
  const parts = Z.buildZipParts(entries);
  const joined = Buffer.concat(parts.map((p) => Buffer.from(p)));
  assert.deepEqual(new Uint8Array(joined), Z.createZip(entries));
  assert.throws(
    () =>
      Z.createZip([
        { name: 'a.md', data: '1' },
        { name: 'a.md', data: '2' }
      ]),
    /重名/
  );
  assert.throws(() => Z.createZip([{ name: '../..', data: '1' }]), /为空/);
  assert.equal(readZip(Z.createZip([])).entries.length, 0);
});

test('系统 unzip 能通过完整性检查（没有 unzip 时跳过）', (t) => {
  const probe = spawnSync('unzip', ['-v'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    t.skip('系统没有 unzip');
    return;
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-zip-'));
  try {
    const file = path.join(dir, 't.zip');
    fs.writeFileSync(
      file,
      Z.createZip([
        { name: '笔记/中文.md', data: '内容' },
        { name: 'b.bin', data: new Uint8Array([0, 1, 2, 255]) }
      ])
    );
    const r = spawnSync('unzip', ['-t', file], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /No errors detected/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
