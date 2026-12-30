/**
 * CSV 导出：RFC 4180 转义 + 防公式注入，默认带 UTF-8 BOM（Excel 直接打开不乱码）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PatrolCsv = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const BOM = '\ufeff';

  /**
   * 转义单个单元格。
   * - null / undefined → 空；数字、布尔按原样输出（NaN、Infinity 输出空）；
   * - 字符串以 = + - @ 制表符 回车 开头时前面加单引号，防止在表格软件里被当成公式执行；
   * - 含逗号、引号、换行或首尾空格时用双引号包起来，内部引号加倍。
   * @param {*} value
   * @returns {string}
   */
  function escapeCell(value) {
    if (value == null) return '';
    if (typeof value === 'number') return isFinite(value) ? String(value) : '';
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    let s = value instanceof Date ? value.toISOString() : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  /**
   * 二维数组转 CSV 文本。
   * @param {Array<Array<*>>} rows
   * @param {{bom?:boolean, eol?:string}} [opts] 默认带 BOM、CRLF 换行
   */
  function toCsv(rows, opts) {
    const o = opts || {};
    const eol = o.eol || '\r\n';
    const body = (rows || []).map((row) => (row || []).map(escapeCell).join(',')).join(eol);
    return (o.bom === false ? '' : BOM) + body + (rows && rows.length ? eol : '');
  }

  /**
   * 表格（列定义 + 行对象）转二维数组，第一行为表头。
   * @param {{key:string, label:string}[]} columns
   * @param {object[]} records
   */
  function tableRows(columns, records) {
    const out = [columns.map((c) => c.label)];
    for (const r of records || []) out.push(columns.map((c) => r[c.key]));
    return out;
  }

  /**
   * 解析 CSV（用于测试和校验导出结果）。支持引号、引号转义、字段内换行。
   * @returns {string[][]}
   */
  function parse(text) {
    let s = String(text || '');
    if (s.startsWith(BOM)) s = s.slice(1);
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (quoted) {
        if (ch === '"') {
          if (s[i + 1] === '"') {
            cell += '"';
            i++;
          } else quoted = false;
        } else cell += ch;
        continue;
      }
      if (ch === '"') quoted = true;
      else if (ch === ',') {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && s[i + 1] === '\n') i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else cell += ch;
    }
    if (cell !== '' || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  /** 安全的文件名：去掉路径分隔符等非法字符 */
  function safeFileName(name) {
    return (
      String(name || 'export')
        .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100) || 'export'
    );
  }

  return { BOM, escapeCell, toCsv, tableRows, parse, safeFileName };
});
