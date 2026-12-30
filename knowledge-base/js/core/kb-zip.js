/**
 * 仅存储（不压缩，method 0）的 ZIP 写入器，自带 CRC32。
 *
 * 为什么不压缩：笔记是纯文本、图片本身已压缩，存储模式实现简单、可靠，任何解压工具都能打开。
 * 文件名统一用 UTF-8（通用标志位第 11 位），中文路径在 Windows 资源管理器、macOS、unzip 下都能正确显示。
 * 不支持 ZIP64：单个文件和整个包都不能超过 4 GB，条目不超过 65535 个，超过时抛错。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBZip = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  /**
   * CRC-32（IEEE 802.3，ZIP 使用的多项式 0xEDB88320）。
   * @param {Uint8Array} bytes
   * @param {number} [prev] 分段计算时传入上一段的结果
   * @returns {number} 无符号 32 位整数
   */
  function crc32(bytes, prev) {
    let c = (prev === undefined ? 0 : prev) ^ 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  /** 转为 MS-DOS 日期时间（ZIP 头里用的格式，精度 2 秒，1980 年以前按 1980 年）。 */
  function dosDateTime(when) {
    const d = when instanceof Date ? when : new Date(when == null ? Date.now() : when);
    const valid = !isNaN(d.getTime());
    const year = valid ? Math.min(2107, Math.max(1980, d.getFullYear())) : 1980;
    const date = ((year - 1980) << 9) | ((valid ? d.getMonth() + 1 : 1) << 5) | (valid ? d.getDate() : 1);
    const time = valid ? (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2) : 0;
    return { date, time };
  }

  /** 规范化条目名：/ 分隔、去掉开头的 /、去掉 . 和 .. 段（防止解压到目录外）。 */
  function cleanName(name, isDir) {
    const parts = String(name || '')
      .replace(/\\/g, '/')
      .split('/')
      .filter((p) => p && p !== '.' && p !== '..');
    if (!parts.length) throw new Error('ZIP 条目名为空');
    return parts.join('/') + (isDir ? '/' : '');
  }

  /**
   * 生成 ZIP 的各个片段（可直接交给 new Blob(parts)，避免再拷贝一份大数组）。
   * @param {{name: string, data?: Uint8Array|string, date?: Date|number, dir?: boolean}[]} entries
   * @returns {Uint8Array[]}
   */
  function buildZipParts(entries) {
    if (entries.length > 0xffff) throw new Error('ZIP 条目超过 65535 个');
    const parts = [];
    const central = [];
    const seen = new Set();
    let offset = 0;
    for (const e of entries) {
      const dir = !!e.dir;
      const name = cleanName(e.name, dir);
      if (seen.has(name)) throw new Error('ZIP 条目重名：' + name);
      seen.add(name);
      const nameBytes = U.utf8Encode(name);
      const data = dir
        ? new Uint8Array(0)
        : typeof e.data === 'string'
          ? U.utf8Encode(e.data)
          : e.data || new Uint8Array(0);
      if (data.length > 0xfffffffe) throw new Error('单个文件超过 4 GB：' + name);
      const crc = crc32(data);
      const { date, time } = dosDateTime(e.date);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed: 2.0
      lv.setUint16(6, 0x0800, true); // 标志位：文件名为 UTF-8
      lv.setUint16(8, 0, true); // method: stored
      lv.setUint16(10, time, true);
      lv.setUint16(12, date, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, (3 << 8) | 20, true); // made by: UNIX, 2.0（外部属性按 UNIX 权限解释）
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, time, true);
      cv.setUint16(14, date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true); // extra
      cv.setUint16(32, 0, true); // comment
      cv.setUint16(34, 0, true); // disk
      cv.setUint16(36, 0, true); // internal attrs
      cv.setUint32(38, dir ? ((0o40755 << 16) | 0x10) >>> 0 : (0o100644 << 16) >>> 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      parts.push(lh, data);
      central.push(ch);
      offset += lh.length + data.length;
      if (offset > 0xfffffffe) throw new Error('ZIP 总大小超过 4 GB');
    }
    let cdSize = 0;
    for (const c of central) {
      parts.push(c);
      cdSize += c.length;
    }
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, central.length, true);
    ev.setUint16(10, central.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);
    parts.push(eocd);
    return parts;
  }

  /**
   * 生成完整的 ZIP 字节。
   * @param {{name: string, data?: Uint8Array|string, date?: Date|number, dir?: boolean}[]} entries
   * @returns {Uint8Array}
   */
  function createZip(entries) {
    const parts = buildZipParts(entries);
    let len = 0;
    for (const p of parts) len += p.length;
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) {
      out.set(p, o);
      o += p.length;
    }
    return out;
  }

  return { crc32, dosDateTime, cleanName, buildZipParts, createZip };
});
