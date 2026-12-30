/* 品牌设计生成器 · ZIP 写入器（仅存储、不压缩）与读取器（校验用）
 * 格式依据 PKWARE APPNOTE.TXT 6.3.x：本地文件头 + 数据 + 中央目录 + 中央目录结束记录。
 * PNG 本身已压缩，SVG / JSON 很小，所以不做 Deflate；文件名用 UTF-8（通用标志位第 11 位）。
 * 不支持 ZIP64：单文件和总大小都要小于 4 GB、条目少于 65535 个，超出时抛错。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else (root.BrandStudio = root.BrandStudio || {}).Zip = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIG_LOCAL = 0x04034b50;
  const SIG_CENTRAL = 0x02014b50;
  const SIG_END = 0x06054b50;
  const FLAG_UTF8 = 0x0800;
  const MAX_U32 = 0xffffffff;
  // 创建者：高字节 3 = Unix，低字节 20 = 规范 2.0。若写成 MS-DOS（0），Linux 上的 Info-ZIP unzip
  // 会把文件名当成 DOS 代码页再转换一次，中文文件名解压出来是乱码（即使设置了 UTF-8 标志）。
  const MADE_BY = (3 << 8) | 20;
  // 外部属性：Unix 主机时高 16 位是文件权限，普通文件 rw-r--r--（写 0 时解压出来的文件没有任何权限）
  const UNIX_FILE_ATTR = (0o100644 << 16) >>> 0;

  let TABLE = null;
  function table() {
    if (TABLE) return TABLE;
    TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLE[n] = c >>> 0;
    }
    return TABLE;
  }

  /**
   * CRC-32（IEEE 802.3，多项式 0xEDB88320，ZIP / PNG / gzip 通用）
   * @param {Uint8Array} bytes
   * @param {number} [crc] 续算时传入上一次的结果
   * @returns {number} 无符号 32 位
   */
  function crc32(bytes, crc) {
    const t = table();
    let c = crc === undefined ? 0xffffffff : (crc ^ 0xffffffff) >>> 0;
    for (let i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (typeof data === 'string') return new TextEncoder().encode(data);
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    throw new Error('不支持的文件内容类型');
  }

  /** JS 日期 → MS-DOS 日期 / 时间（本地时间，2 秒精度，1980~2107 年） */
  function dosDateTime(date) {
    const d = date instanceof Date && !isNaN(date) ? date : new Date();
    const year = Math.min(2107, Math.max(1980, d.getFullYear()));
    return {
      time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | (Math.floor(d.getSeconds() / 2) & 31),
      date: (((year - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31)
    };
  }

  /** 文件名规范化：只用正斜杠，去掉开头的斜杠和 ..，防止解压到目标目录之外 */
  function cleanName(name) {
    const parts = String(name)
      .replace(/\\/g, '/')
      .split('/')
      .filter((p) => p && p !== '.' && p !== '..');
    if (!parts.length) throw new Error('文件名为空');
    return parts.join('/');
  }

  /**
   * 生成 ZIP（仅存储）。
   * @param {{name:string, data:Uint8Array|string|ArrayBuffer, date?:Date}[]} files
   * @param {{date?:Date}} [opts]
   * @returns {Uint8Array}
   */
  function createZip(files, opts) {
    const entries = [];
    const seen = new Set();
    let offset = 0;
    for (const f of files) {
      const name = cleanName(f.name);
      if (seen.has(name)) throw new Error('ZIP 内文件名重复：' + name);
      seen.add(name);
      const nameBytes = new TextEncoder().encode(name);
      if (nameBytes.length > 0xffff) throw new Error('文件名过长：' + name);
      const data = toBytes(f.data);
      if (data.length >= MAX_U32) throw new Error('文件超过 4 GB，不支持：' + name);
      const dt = dosDateTime(f.date || (opts && opts.date));
      entries.push({ nameBytes, data, crc: crc32(data), dt, offset });
      offset += 30 + nameBytes.length + data.length;
    }
    if (entries.length >= 0xffff) throw new Error('文件数量过多（ZIP 最多 65535 个）');
    const cdSize = entries.reduce((s, e) => s + 46 + e.nameBytes.length, 0);
    const total = offset + cdSize + 22;
    if (total >= MAX_U32) throw new Error('ZIP 总大小超过 4 GB');
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    let p = 0;
    const u16 = (v) => {
      view.setUint16(p, v, true);
      p += 2;
    };
    const u32 = (v) => {
      view.setUint32(p, v >>> 0, true);
      p += 4;
    };
    for (const e of entries) {
      u32(SIG_LOCAL);
      u16(20); // 解压所需版本 2.0
      u16(FLAG_UTF8);
      u16(0); // 存储
      u16(e.dt.time);
      u16(e.dt.date);
      u32(e.crc);
      u32(e.data.length);
      u32(e.data.length);
      u16(e.nameBytes.length);
      u16(0);
      out.set(e.nameBytes, p);
      p += e.nameBytes.length;
      out.set(e.data, p);
      p += e.data.length;
    }
    const cdStart = p;
    for (const e of entries) {
      u32(SIG_CENTRAL);
      u16(MADE_BY);
      u16(20);
      u16(FLAG_UTF8);
      u16(0);
      u16(e.dt.time);
      u16(e.dt.date);
      u32(e.crc);
      u32(e.data.length);
      u32(e.data.length);
      u16(e.nameBytes.length);
      u16(0); // 扩展字段
      u16(0); // 注释
      u16(0); // 起始磁盘
      u16(0); // 内部属性
      u32(UNIX_FILE_ATTR);
      u32(e.offset);
      out.set(e.nameBytes, p);
      p += e.nameBytes.length;
    }
    const cdLen = p - cdStart; // 必须在写结束记录之前算，否则会把结束记录的前几个字节也算进去
    u32(SIG_END);
    u16(0);
    u16(0);
    u16(entries.length);
    u16(entries.length);
    u32(cdLen);
    u32(cdStart);
    u16(0);
    return out;
  }

  /**
   * 读取 ZIP（只支持「存储」方式，用来在测试里校验自己写出的文件）。
   * @param {Uint8Array} bytes
   * @returns {{name:string, data:Uint8Array, crc:number, crcOk:boolean, flags:number, method:number, time:number, date:number}[]}
   * @throws {Error} 结构损坏、不支持的压缩方式、本地头与中央目录不一致时抛出
   */
  function readZip(bytes) {
    const b = toBytes(bytes);
    const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let end = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 0xffff); i--) {
      if (view.getUint32(i, true) === SIG_END) {
        end = i;
        break;
      }
    }
    if (end < 0) throw new Error('找不到中央目录结束记录');
    const count = view.getUint16(end + 10, true);
    const cdSize = view.getUint32(end + 12, true);
    const cdOffset = view.getUint32(end + 16, true);
    if (cdOffset + cdSize !== end) throw new Error('中央目录位置不正确');
    const dec = new TextDecoder('utf-8', { fatal: true });
    const out = [];
    let p = cdOffset;
    for (let i = 0; i < count; i++) {
      if (view.getUint32(p, true) !== SIG_CENTRAL) throw new Error('中央目录记录损坏：第 ' + (i + 1) + ' 条');
      const flags = view.getUint16(p + 8, true);
      const method = view.getUint16(p + 10, true);
      const time = view.getUint16(p + 12, true);
      const date = view.getUint16(p + 14, true);
      const crc = view.getUint32(p + 16, true);
      const csize = view.getUint32(p + 20, true);
      const usize = view.getUint32(p + 24, true);
      const nlen = view.getUint16(p + 28, true);
      const xlen = view.getUint16(p + 30, true);
      const clen = view.getUint16(p + 32, true);
      const local = view.getUint32(p + 42, true);
      const name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (method !== 0) throw new Error('不支持的压缩方式：' + method);
      if (csize !== usize) throw new Error('存储方式下压缩前后大小应相同：' + name);
      if (view.getUint32(local, true) !== SIG_LOCAL) throw new Error('本地文件头损坏：' + name);
      const lnlen = view.getUint16(local + 26, true);
      const lxlen = view.getUint16(local + 28, true);
      const lname = dec.decode(b.subarray(local + 30, local + 30 + lnlen));
      if (lname !== name) throw new Error('本地文件头与中央目录的文件名不一致：' + name);
      if (view.getUint32(local + 14, true) !== crc) throw new Error('本地文件头与中央目录的 CRC 不一致：' + name);
      const start = local + 30 + lnlen + lxlen;
      const data = b.slice(start, start + csize);
      out.push({ name, data, crc, crcOk: crc32(data) === crc, flags, method, time, date });
    }
    return out;
  }

  return { crc32, dosDateTime, cleanName, createZip, readZip };
});
