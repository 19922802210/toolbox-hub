'use strict';
/**
 * 测试专用的 ZIP 读取器（独立实现，不复用被测代码），只支持存储模式（method 0）。
 * 按规范从文件尾部的 EOCD 找到中央目录，逐项核对本地文件头，并重新计算 CRC32。
 */

const TABLE = (() => {
  const t = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * @param {Uint8Array} bytes
 * @returns {{entries: {name: string, data: Buffer, crc: number, crcOk: boolean, utf8: boolean, method: number, dir: boolean, date: number, time: number}[], comment: string}}
 */
function readZip(bytes) {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('找不到 EOCD');
  const total = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const commentLen = buf.readUInt16LE(eocd + 20);
  if (cdOffset + cdSize !== eocd) throw new Error('中央目录位置不对');
  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('中央目录签名错误 @' + p);
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const time = buf.readUInt16LE(p + 12);
    const date = buf.readUInt16LE(p + 14);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString((flags & 0x800) !== 0 ? 'utf8' : 'latin1');
    // 本地文件头
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error('本地文件头签名错误：' + name);
    const lnlen = buf.readUInt16LE(local + 26);
    const lxlen = buf.readUInt16LE(local + 28);
    const lname = buf.slice(local + 30, local + 30 + lnlen).toString((flags & 0x800) !== 0 ? 'utf8' : 'latin1');
    if (lname !== name) throw new Error('本地文件名与中央目录不一致：' + name);
    if (buf.readUInt32LE(local + 14) !== crc) throw new Error('本地 CRC 与中央目录不一致：' + name);
    const dataStart = local + 30 + lnlen + lxlen;
    const data = buf.slice(dataStart, dataStart + csize);
    if (method !== 0) throw new Error('测试读取器只支持存储模式');
    if (csize !== usize) throw new Error('存储模式下压缩前后大小应一致');
    entries.push({
      name,
      data,
      crc,
      crcOk: crc32(data) === crc,
      utf8: (flags & 0x800) !== 0,
      method,
      dir: name.endsWith('/'),
      date,
      time
    });
    p += 46 + nlen + xlen + clen;
  }
  return { entries, comment: buf.slice(eocd + 22, eocd + 22 + commentLen).toString('utf8') };
}

module.exports = { readZip, crc32 };
