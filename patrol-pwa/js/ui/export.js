/**
 * 导出：表格 → CSV / Excel（SheetJS，按需加载 lib/xlsx.full.min.js）、图表 → PNG。
 * 表格格式：{ id, title, columns: [{ key, label, type?: 'text'|'number'|'percent'|'hours' }], rows: [对象] }
 */
(function (root) {
  'use strict';

  const UI = root.PatrolUI;
  const Csv = root.PatrolCsv;
  const U = root.PatrolUtil;

  /** CSV 里的显示值：百分比写成 85.7%，小时保留 1 位小数 */
  function csvValue(col, v) {
    if (v == null || v === '') return '';
    if (col.type === 'percent') return U.formatPercent(v, 1);
    if (col.type === 'hours') return U.round(v, 1);
    return v;
  }

  function tableToCsv(table) {
    const rows = [table.columns.map((c) => c.label)];
    for (const r of table.rows) rows.push(table.columns.map((c) => csvValue(c, r[c.key])));
    return Csv.toCsv(rows);
  }

  function downloadCsv(table, baseName) {
    const blob = new Blob([tableToCsv(table)], { type: 'text/csv;charset=utf-8' });
    UI.download(blob, Csv.safeFileName(baseName) + '.csv');
  }

  /** Excel 工作表名：最长 31 个字符，不能含 []:*?/\ ，不能重名 */
  function sheetName(name, used) {
    let base = String(name || 'Sheet')
      .replace(/[[\]:*?/\\]/g, ' ')
      .trim()
      .slice(0, 31);
    if (!base) base = 'Sheet';
    let n = base;
    let i = 2;
    while (used.has(n)) n = base.slice(0, 28) + ' ' + i++;
    used.add(n);
    return n;
  }

  async function loadXlsx() {
    return UI.loadScript('lib/xlsx.full.min.js', 'XLSX');
  }

  /**
   * 多张表格导出为一个 xlsx 文件，每张表一个工作表。
   * @param {object[]} tables
   * @param {string} baseName 不含扩展名
   */
  async function downloadXlsx(tables, baseName) {
    const XLSX = await loadXlsx();
    const wb = XLSX.utils.book_new();
    const used = new Set();
    for (const table of tables) {
      const aoa = [table.columns.map((c) => c.label)];
      for (const r of table.rows) {
        aoa.push(
          table.columns.map((c) => {
            const v = r[c.key];
            if (v == null) return '';
            if (c.type === 'hours') return U.round(v, 1);
            return v;
          })
        );
      }
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      // 百分比列设成百分比格式
      table.columns.forEach((c, ci) => {
        if (c.type !== 'percent') return;
        for (let ri = 1; ri < aoa.length; ri++) {
          const cell = ws[XLSX.utils.encode_cell({ r: ri, c: ci })];
          if (cell && typeof cell.v === 'number') cell.z = '0.0%';
        }
      });
      ws['!cols'] = table.columns.map((c, ci) => {
        let w = U.cleanText(c.label).length * 2;
        for (let ri = 1; ri < Math.min(aoa.length, 200); ri++) {
          const s = String(aoa[ri][ci] == null ? '' : aoa[ri][ci]);
          let len = 0;
          for (const ch of s) len += /[\u2e80-\uffff]/.test(ch) ? 2 : 1;
          w = Math.max(w, len);
        }
        return { wch: Math.min(60, Math.max(8, w + 2)) };
      });
      XLSX.utils.book_append_sheet(wb, ws, sheetName(table.title, used));
    }
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
    const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    UI.download(blob, Csv.safeFileName(baseName) + '.xlsx');
  }

  async function downloadPng(svgEl, opts, baseName) {
    const blob = await root.PatrolCharts.toPng(svgEl, opts);
    UI.download(blob, Csv.safeFileName(baseName) + '.png');
  }

  root.PatrolExport = { tableToCsv, downloadCsv, downloadXlsx, downloadPng, sheetName, loadXlsx };
})(typeof self !== 'undefined' ? self : this);
