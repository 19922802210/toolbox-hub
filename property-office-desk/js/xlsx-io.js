/**
 * Excel 读写（不碰 DOM）：
 * - 导出：把排班、考勤、档案盒、抽查数据排成二维表（含标题行、合并单元格、列宽、签字栏），
 *   用 SheetJS 写出 xlsx 后再补上 SheetJS 社区版不写的设置：冻结窗格、A4 横向、按页宽缩放、打印标题行、页码。
 * - 导入：读取 xlsx / xls / ods / csv / txt，带文件大小和行数限制；CSV 自动识别 UTF-8 / UTF-16 / GBK（GB18030）编码。
 * SheetJS 对象（XLSX）由调用方传入：浏览器用 lib/xlsx.full.min.js 的全局变量，Node 测试用 require。
 * 表头文字通过 t(key, params) 取自语言包，所以中英文界面导出的表头跟随界面语言。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./core.js'), require('./boxes.js'), require('./data.js'));
  else root.PMXlsx = factory(root.PMCore, root.PMBoxes, root.PMData);
})(typeof self !== 'undefined' ? self : this, function (Core, Boxes, Data) {
  'use strict';

  const str = Core.str;
  const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const IMPORT_EXT = ['xlsx', 'xls', 'ods', 'csv', 'txt'];
  const MARGINS = { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 };

  /** 估算显示宽度：中日韩文字算 2，其余算 1 */
  function textWidth(s) {
    let w = 0;
    for (const ch of str(s))
      w += /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(ch)
        ? 2
        : 1;
    return w;
  }

  function maxWidth(values, min, max) {
    let w = min;
    values.forEach(function (v) {
      w = Math.max(w, textWidth(v) + 2);
    });
    return Math.min(w, max);
  }

  /** 工作表名：去掉 Excel 不允许的字符，最长 31 个字符 */
  function sheetName(s) {
    return (
      Array.from(str(s).replace(/[\\/?*[\]:]/g, '_'))
        .slice(0, 31)
        .join('')
        .trim() || 'Sheet1'
    );
  }

  function merge(r1, c1, r2, c2) {
    return { s: { r: r1, c: c1 }, e: { r: r2, c: c2 } };
  }

  /** 取词函数所属的语言（createI18n 生成的 t 带 lang()），没有时按中文 */
  function langOf(t) {
    return t && typeof t.lang === 'function' ? t.lang() : 'zh-CN';
  }

  /** 按导出语言显示的设置（默认表头、签字栏跟随语言，见 PMData.localizeSettings） */
  function settingsFor(data, t) {
    return Data.localizeSettings(data.settings, langOf(t));
  }

  /** 签字栏：「制表人：____  审核人：____  日期：____」，关闭时返回 null */
  function signLine(settings, t) {
    const st = Data.localizeSettings(settings, langOf(t));
    if (!st.showSigners) return null;
    const parts = (st.signers || []).map(function (s) {
      return t('xlsx.signItem', { label: s });
    });
    parts.push(t('xlsx.signItem', { label: t('xlsx.signDate') }));
    return parts.join('      ');
  }

  function pushFooter(aoa, merges, settings, t, width, note) {
    if (note) {
      aoa.push([]);
      aoa.push([note]);
      merges.push(merge(aoa.length - 1, 0, aoa.length - 1, width - 1));
    }
    const line = signLine(settings, t);
    if (line) {
      aoa.push([]);
      aoa.push([line]);
      merges.push(merge(aoa.length - 1, 0, aoa.length - 1, width - 1));
    }
  }

  /* ---------- 排班表 ---------- */

  /**
   * 排班表：标题、日号行、星期行、（有节假日时）节假日行；每人一行，末尾为各班次天数、出勤、夜班次数、未排。
   * @param {object} data
   * @param {string} ym
   * @param {function} t 语言包取词函数
   */
  function scheduleSheet(data, ym, t) {
    const n = Core.daysInMonth(ym);
    const types = data.shiftTypes;
    const p = Core.ymParts(ym);
    const title = Data.docTitle(settingsFor(data, t), 'schedule', { year: p.year, month: p.month, ym: ym });
    const hol = Core.holidaysInMonth(data.holidays, ym);
    const hasHol = Object.keys(hol).length > 0;
    const dayRow = [t('xlsx.col.name')];
    const wkRow = [''];
    const holRow = [t('xlsx.holidayRow')];
    for (let d = 1; d <= n; d++) {
      dayRow.push(d);
      wkRow.push(t('week.short.' + Core.weekday(ym, d)));
      holRow.push(hol[d] ? hol[d].name + (hol[d].off ? '' : t('xlsx.workdaySuffix')) : '');
    }
    const statHeads = types
      .map(function (x) {
        return t('xlsx.col.shiftDays', { name: x.name });
      })
      .concat([t('xlsx.col.attend'), t('xlsx.col.nightCount'), t('xlsx.col.empty')]);
    statHeads.forEach(function (h) {
      dayRow.push(h);
      wkRow.push('');
      holRow.push('');
    });
    const aoa = [[title], dayRow, wkRow];
    if (hasHol) aoa.push(holRow);
    const headRows = aoa.length;
    const m = (data.schedule || {})[ym] || {};
    const staff = Core.staffForMonth(data, ym);
    staff.forEach(function (s) {
      const row = [s.name + (s.archived ? t('xlsx.archivedSuffix') : '')];
      for (let d = 1; d <= n; d++) {
        const st = Core.shiftById(types, (m[s.id] || {})[d]);
        row.push(st ? st.name : '');
      }
      const c = Core.countShifts(m, s.id, types, ym);
      types.forEach(function (x) {
        row.push(c.byShift[x.id]);
      });
      row.push(c.attend, c.night, c.empty);
      aoa.push(row);
    });
    const width = dayRow.length;
    const merges = [merge(0, 0, 0, width - 1)];
    // 姓名列和统计列在表头里纵向合并
    merges.push(merge(1, 0, headRows - 1, 0));
    for (let c = n + 1; c < width; c++) merges.push(merge(1, c, headRows - 1, c));
    const legend = t('xlsx.legend', {
      list: types
        .map(function (x) {
          return x.name + '=' + t('kind.' + x.kind);
        })
        .join('  ')
    });
    pushFooter(aoa, merges, data.settings, t, width, legend);
    const dayW = maxWidth(
      types.map(function (x) {
        return x.name;
      }),
      5,
      10
    );
    const cols = [{ wch: maxWidth([t('xlsx.col.name')].concat(staff.map((s) => s.name)), 8, 24) }];
    for (let d = 1; d <= n; d++) cols.push({ wch: dayW });
    statHeads.forEach(function (h) {
      cols.push({ wch: Math.min(Math.max(textWidth(h) + 1, 6), 12) });
    });
    return {
      name: sheetName(t('xlsx.sheet.schedule', { ym: ym })),
      aoa: aoa,
      cols: cols,
      merges: merges,
      freeze: { x: 1, y: headRows },
      printTitles: [2, headRows],
      landscape: true
    };
  }

  /* ---------- 考勤 ---------- */

  function attendanceSheet(data, ym, t) {
    const p = Core.ymParts(ym);
    const title = Data.docTitle(settingsFor(data, t), 'attendance', { year: p.year, month: p.month, ym: ym });
    const autoCols = ['work', 'night', 'attend', 'rest', 'leave', 'empty'];
    const adjCols = ['work', 'night', 'rest', 'leave'];
    const finCols = ['work', 'night', 'attend', 'rest', 'leave'];
    const g1 = [t('xlsx.col.name'), t('xlsx.att.auto')];
    const g2 = [''];
    autoCols.forEach(function (k, i) {
      if (i) g1.push('');
      g2.push(t('stat.' + k));
    });
    g1.push(t('xlsx.att.adjust'));
    adjCols.forEach(function (k, i) {
      if (i) g1.push('');
      g2.push(t('stat.' + k));
    });
    g1.push(t('xlsx.att.final'));
    finCols.forEach(function (k, i) {
      if (i) g1.push('');
      g2.push(t('stat.' + k));
    });
    g1.push(t('xlsx.att.note'));
    g2.push('');
    const aoa = [[title], g1, g2];
    Core.attendance(data, ym).forEach(function (r) {
      const row = [r.name + (r.archived ? t('xlsx.archivedSuffix') : '')];
      autoCols.forEach(function (k) {
        row.push(r.auto[k]);
      });
      adjCols.forEach(function (k) {
        row.push(r.adj[k]);
      });
      finCols.forEach(function (k) {
        row.push(r.final[k]);
      });
      row.push(r.adjusted ? r.note : '');
      aoa.push(row);
    });
    const width = g1.length;
    const a0 = 1;
    const j0 = a0 + autoCols.length;
    const f0 = j0 + adjCols.length;
    const merges = [
      merge(0, 0, 0, width - 1),
      merge(1, 0, 2, 0),
      merge(1, a0, 1, j0 - 1),
      merge(1, j0, 1, f0 - 1),
      merge(1, f0, 1, f0 + finCols.length - 1),
      merge(1, width - 1, 2, width - 1)
    ];
    pushFooter(aoa, merges, data.settings, t, width, t('xlsx.att.formula'));
    const cols = [
      {
        wch: maxWidth(
          aoa.slice(3).map((r) => r[0]),
          10,
          24
        )
      }
    ];
    for (let i = 1; i < width - 1; i++) cols.push({ wch: 8 });
    cols.push({ wch: 36 });
    return {
      name: sheetName(t('xlsx.sheet.attendance', { ym: ym })),
      aoa: aoa,
      cols: cols,
      merges: merges,
      freeze: { x: 1, y: 3 },
      printTitles: [2, 3],
      landscape: true
    };
  }

  /* ---------- 档案盒 ---------- */

  /**
   * 档案盒台账（按当前筛选）+ 借还记录两张表。
   * @param {object} data
   * @param {object[]} boxes 要导出的档案盒（已筛选、排序）
   * @param {string} today
   * @param {function} t
   * @param {string} [filterText] 筛选说明，非空时写在标题下一行
   */
  function boxesSheets(data, boxes, today, t, filterText) {
    const title = Data.docTitle(settingsFor(data, t), 'boxes', { date: today });
    const head = ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate', 'overdue', 'remark'].map(
      function (k) {
        return t('box.col.' + k);
      }
    );
    const aoa = [[title]];
    const merges = [merge(0, 0, 0, head.length - 1)];
    if (filterText) {
      aoa.push([filterText]);
      merges.push(merge(1, 0, 1, head.length - 1));
    }
    aoa.push(head);
    const headRow = aoa.length;
    boxes.forEach(function (b) {
      const od = Boxes.overdueDays(b, today);
      aoa.push([
        b.code,
        b.name,
        b.location,
        t('box.status.' + b.status),
        b.borrower,
        b.borrowDate,
        b.dueDate,
        od || '',
        b.remark
      ]);
    });
    const main = {
      name: sheetName(t('xlsx.sheet.boxes')),
      aoa: aoa,
      cols: [
        { wch: maxWidth(boxes.map((b) => b.code).concat([head[0]]), 10, 32) },
        { wch: maxWidth(boxes.map((b) => b.name).concat([head[1]]), 16, 48) },
        { wch: maxWidth(boxes.map((b) => b.location).concat([head[2]]), 12, 36) },
        { wch: 10 },
        { wch: 10 },
        { wch: 12 },
        { wch: 12 },
        { wch: 10 },
        { wch: maxWidth(boxes.map((b) => b.remark).concat([head[8]]), 12, 48) }
      ],
      merges: merges,
      freeze: { x: 1, y: headRow },
      printTitles: [headRow, headRow],
      landscape: true
    };
    const hHead = ['code', 'name', 'borrower', 'outDate', 'dueDate', 'returnDate', 'overdue', 'note'].map(function (k) {
      return t('box.hist.' + k);
    });
    const hAoa = [[t('xlsx.sheet.loans')], hHead];
    boxes.forEach(function (b) {
      (b.history || []).forEach(function (h) {
        const end = h.returnDate || today;
        const late = h.dueDate && end > h.dueDate ? Core.diffDays(h.dueDate, end) : 0;
        hAoa.push([b.code, b.name, h.borrower, h.outDate, h.dueDate, h.returnDate, late || '', str(h.note)]);
      });
    });
    const hist = {
      name: sheetName(t('xlsx.sheet.loans')),
      aoa: hAoa,
      cols: [{ wch: 12 }, { wch: 28 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 10 }, { wch: 24 }],
      merges: [merge(0, 0, 0, hHead.length - 1)],
      freeze: { x: 1, y: 2 },
      printTitles: [2, 2],
      landscape: true
    };
    return [main, hist];
  }

  /* ---------- 夜间抽查 ---------- */

  function inspectionSheet(data, date, rec, t) {
    const title = Data.docTitle(settingsFor(data, t), 'inspection', { date: date });
    const head = ['slot', 'point', 'result', 'situation', 'action', 'inspector'].map(function (k) {
      return t('insp.col.' + k);
    });
    const aoa = [[title], head];
    const rows = (rec && rec.rows) || [];
    rows.forEach(function (r) {
      aoa.push([r.slot, r.point, r.result ? t('insp.result.' + r.result) : '', r.situation, r.action, r.inspector]);
    });
    const c = Core.inspectionDone(rec);
    const merges = [merge(0, 0, 0, head.length - 1)];
    pushFooter(
      aoa,
      merges,
      data.settings,
      t,
      head.length,
      t('xlsx.insp.summary', { done: c.done, total: c.total, issues: c.issues })
    );
    return {
      name: sheetName(t('xlsx.sheet.inspection', { date: date })),
      aoa: aoa,
      cols: [
        { wch: maxWidth(rows.map((r) => r.slot).concat([head[0]]), 12, 20) },
        { wch: maxWidth(rows.map((r) => r.point).concat([head[1]]), 14, 32) },
        { wch: 8 },
        { wch: 36 },
        { wch: 30 },
        { wch: 12 }
      ],
      merges: merges,
      freeze: { x: 0, y: 2 },
      printTitles: [2, 2],
      landscape: true
    };
  }

  /** 某月异常汇总 */
  function issuesSheet(data, ym, t) {
    const p = Core.ymParts(ym);
    const title = Data.docTitle(settingsFor(data, t), 'issues', { year: p.year, month: p.month, ym: ym });
    const list = Core.inspectionIssues(data.inspection.records, ym + '-01', Core.dateOf(ym, Core.daysInMonth(ym)));
    const head = ['date', 'slot', 'point', 'situation', 'action', 'inspector', 'handled'].map(function (k) {
      return t('issues.col.' + k);
    });
    const aoa = [[title], head];
    list.forEach(function (r) {
      aoa.push([
        r.date,
        r.slot,
        r.point,
        r.situation,
        r.action,
        r.inspector,
        t(r.handled ? 'issues.handled' : 'issues.open')
      ]);
    });
    const merges = [merge(0, 0, 0, head.length - 1)];
    const open = list.filter(function (r) {
      return !r.handled;
    }).length;
    pushFooter(
      aoa,
      merges,
      data.settings,
      t,
      head.length,
      t('xlsx.issues.summary', { total: list.length, open: open })
    );
    return {
      name: sheetName(t('xlsx.sheet.issues', { ym: ym })),
      aoa: aoa,
      cols: [{ wch: 12 }, { wch: 14 }, { wch: 18 }, { wch: 32 }, { wch: 30 }, { wch: 10 }, { wch: 10 }],
      merges: merges,
      freeze: { x: 0, y: 2 },
      printTitles: [2, 2],
      landscape: true
    };
  }

  /* ---------- 写出 ---------- */

  function colLetter(c) {
    let s = '';
    let n = c + 1;
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function toWorkbook(XLSX, sheets) {
    const wb = XLSX.utils.book_new();
    const names = [];
    sheets.forEach(function (s, i) {
      const ws = XLSX.utils.aoa_to_sheet(s.aoa);
      ws['!cols'] = s.cols;
      if (s.merges && s.merges.length) ws['!merges'] = s.merges;
      ws['!margins'] = MARGINS;
      XLSX.utils.book_append_sheet(wb, ws, s.name);
      if (s.printTitles) {
        names.push({
          Name: '_xlnm.Print_Titles',
          Sheet: i,
          Ref: "'" + s.name.replace(/'/g, "''") + "'!$" + s.printTitles[0] + ':$' + s.printTitles[1]
        });
      }
    });
    wb.Workbook = { Names: names };
    return wb;
  }

  function decodeUtf8(bytes) {
    return new TextDecoder('utf-8').decode(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  }

  /**
   * 给工作表 XML 补上：按页宽缩放、冻结窗格、居中打印、A4 纸张方向、页脚页码。
   * 插入位置按 OOXML 规定的元素顺序；找不到锚点时抛错（SheetJS 输出格式变化时测试会发现）。
   */
  function patchSheetXml(xml, s) {
    let out = xml;
    const fit = '<pageSetUpPr fitToPage="1"/>';
    if (/<sheetPr\b[^>]*\/>/.test(out)) out = out.replace(/<sheetPr\b([^>]*)\/>/, '<sheetPr$1>' + fit + '</sheetPr>');
    else if (/<sheetPr\b[^>]*>/.test(out)) out = out.replace(/(<sheetPr\b[^>]*>)/, '$1' + fit);
    else if (out.indexOf('<dimension') >= 0)
      out = out.replace('<dimension', '<sheetPr>' + fit + '</sheetPr><dimension');
    else throw new Error('xlsx patch: <dimension> not found');
    if (s.freeze && (s.freeze.x || s.freeze.y)) {
      const x = s.freeze.x || 0;
      const y = s.freeze.y || 0;
      const cell = colLetter(x) + (y + 1);
      const paneName = x && y ? 'bottomRight' : y ? 'bottomLeft' : 'topRight';
      const pane =
        '<pane' +
        (x ? ' xSplit="' + x + '"' : '') +
        (y ? ' ySplit="' + y + '"' : '') +
        ' topLeftCell="' +
        cell +
        '" activePane="' +
        paneName +
        '" state="frozen"/><selection pane="' +
        paneName +
        '" activeCell="' +
        cell +
        '" sqref="' +
        cell +
        '"/>';
      if (!/<sheetView workbookViewId="0"\/>/.test(out)) throw new Error('xlsx patch: <sheetView> not found');
      out = out.replace(/<sheetView workbookViewId="0"\/>/, '<sheetView workbookViewId="0">' + pane + '</sheetView>');
    }
    if (!/<pageMargins\b[^>]*\/>/.test(out)) throw new Error('xlsx patch: <pageMargins> not found');
    out = out.replace(
      /(<pageMargins\b[^>]*\/>)/,
      '<printOptions horizontalCentered="1"/>$1<pageSetup paperSize="9" orientation="' +
        (s.landscape ? 'landscape' : 'portrait') +
        '" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;C&amp;P / &amp;N</oddFooter></headerFooter>'
    );
    return out;
  }

  /**
   * 生成 xlsx 文件内容。
   * @returns {Uint8Array}
   */
  function writeXlsx(XLSX, sheets) {
    const wb = toWorkbook(XLSX, sheets);
    const raw = XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true, bookSST: true });
    const zip = XLSX.CFB.read(new Uint8Array(raw), { type: 'array' });
    sheets.forEach(function (s, i) {
      const path = 'xl/worksheets/sheet' + (i + 1) + '.xml';
      const idx = zip.FullPaths.findIndex(function (p) {
        return p.slice(-path.length - 1) === '/' + path;
      });
      if (idx < 0) throw new Error('xlsx patch: ' + path + ' not found');
      const f = zip.FileIndex[idx];
      const enc = new TextEncoder().encode(patchSheetXml(decodeUtf8(f.content), s));
      f.content = enc;
      f.size = enc.length;
    });
    return new Uint8Array(XLSX.CFB.write(zip, { fileType: 'zip', type: 'array', compression: true }));
  }

  /* ---------- 读取导入文件 ---------- */

  function extOf(name) {
    const m = /\.([A-Za-z0-9]+)$/.exec(str(name));
    return m ? m[1].toLowerCase() : '';
  }

  /**
   * 识别文本编码：有 BOM 按 BOM；否则先按 UTF-8 严格解码，失败再按 GB18030（兼容 GBK，Windows 中文版 Excel 另存 CSV 的默认编码）。
   * @returns {{text: string, encoding: string}}
   */
  function decodeText(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf)
      return { text: new TextDecoder('utf-8').decode(u8.subarray(3)), encoding: 'utf-8' };
    if (u8[0] === 0xff && u8[1] === 0xfe)
      return { text: new TextDecoder('utf-16le').decode(u8.subarray(2)), encoding: 'utf-16le' };
    if (u8[0] === 0xfe && u8[1] === 0xff)
      return { text: new TextDecoder('utf-16be').decode(u8.subarray(2)), encoding: 'utf-16be' };
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(u8), encoding: 'utf-8' };
    } catch (e) {
      return { text: new TextDecoder('gb18030').decode(u8), encoding: 'gb18030' };
    }
  }

  /** 单元格取值：日期格式的数字保留序列号（交给 normDate），其他数字用显示文本（保留 001 这类前导零），常规格式的数字用原值 */
  function cellValue(XLSX, cell) {
    if (!cell) return '';
    if (cell.t === 'd' && cell.v instanceof Date) return Core.fmtDate(cell.v);
    if (cell.t === 'n') {
      if (cell.z && XLSX.SSF.is_date(cell.z)) return cell.v;
      if (!cell.z || cell.z === 'General') return String(cell.v);
      return cell.w !== undefined ? cell.w : String(cell.v);
    }
    if (cell.t === 'b') return cell.v ? 'TRUE' : 'FALSE';
    if (cell.t === 'e') return '';
    return cell.v === undefined || cell.v === null ? '' : String(cell.v);
  }

  function sheetToRows(XLSX, ws) {
    if (!ws || !ws['!ref']) return [];
    const range = XLSX.utils.decode_range(ws['!ref']);
    const rows = [];
    for (let r = range.s.r; r <= range.e.r; r++) {
      const row = [];
      for (let c = range.s.c; c <= range.e.c; c++)
        row.push(cellValue(XLSX, ws[XLSX.utils.encode_cell({ r: r, c: c })]));
      rows.push(row);
    }
    return rows;
  }

  /**
   * 读取导入文件，返回第一张（或指定）工作表的二维数组。
   * @param {object} XLSX
   * @param {ArrayBuffer|Uint8Array} buffer
   * @param {string} fileName
   * @param {object} [opt] { sheet: 工作表名, maxRows, maxBytes }
   * @returns {{ok: boolean, error: object|null, rows: Array<Array<*>>, sheets: string[], sheet: string, encoding: string|null}}
   */
  function readImportFile(XLSX, buffer, fileName, opt) {
    const o = opt || {};
    const maxRows = o.maxRows || Boxes.LIMITS.importRows;
    const maxBytes = o.maxBytes || Boxes.LIMITS.importBytes;
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const fail = function (key, params) {
      return { ok: false, error: Core.err(key, params), rows: [], sheets: [], sheet: '', encoding: null };
    };
    const ext = extOf(fileName);
    if (IMPORT_EXT.indexOf(ext) < 0) return fail('err.import.fileType', { exts: IMPORT_EXT.join(' / ') });
    if (u8.length > maxBytes) return fail('err.import.fileTooBig', { maxMb: Math.round(maxBytes / 1048576) });
    if (!u8.length) return fail('err.import.empty');
    // xlsx / ods 是 zip 压缩包，开头必须是 PK；否则 SheetJS 会把它当纯文本解析，结果看起来「成功」却是乱的
    if ((ext === 'xlsx' || ext === 'ods') && !(u8[0] === 0x50 && u8[1] === 0x4b))
      return fail('err.import.unreadable', { detail: ext.toUpperCase() + ' ≠ ZIP' });
    const readOpts = {
      sheetRows: maxRows + Boxes.LIMITS.headerScanRows + 1,
      cellNF: true,
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
      bookVBA: false
    };
    let wb;
    let encoding = null;
    try {
      if (ext === 'csv' || ext === 'txt') {
        const dec = decodeText(u8);
        encoding = dec.encoding;
        wb = XLSX.read(dec.text, Object.assign({ type: 'string', raw: true }, readOpts));
      } else wb = XLSX.read(u8, Object.assign({ type: 'array' }, readOpts));
    } catch (e) {
      return fail('err.import.unreadable', { detail: str(e && e.message).slice(0, 120) });
    }
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) return fail('err.import.noSheet');
    const name = o.sheet && wb.SheetNames.indexOf(o.sheet) >= 0 ? o.sheet : wb.SheetNames[0];
    const ws = wb.Sheets[name];
    if (ws && ws['!fullref']) {
      const full = XLSX.utils.decode_range(ws['!fullref']);
      const count = full.e.r - full.s.r + 1;
      if (count > maxRows + Boxes.LIMITS.headerScanRows)
        return Object.assign(fail('err.import.tooManyRows', { max: maxRows, count: count }), { sheets: wb.SheetNames });
    }
    return {
      ok: true,
      error: null,
      rows: sheetToRows(XLSX, ws),
      sheets: wb.SheetNames.slice(),
      sheet: name,
      encoding: encoding
    };
  }

  return {
    MIME: MIME,
    IMPORT_EXT: IMPORT_EXT,
    textWidth: textWidth,
    sheetName: sheetName,
    signLine: signLine,
    scheduleSheet: scheduleSheet,
    attendanceSheet: attendanceSheet,
    boxesSheets: boxesSheets,
    inspectionSheet: inspectionSheet,
    issuesSheet: issuesSheet,
    colLetter: colLetter,
    toWorkbook: toWorkbook,
    patchSheetXml: patchSheetXml,
    writeXlsx: writeXlsx,
    extOf: extOf,
    decodeText: decodeText,
    cellValue: cellValue,
    sheetToRows: sheetToRows,
    readImportFile: readImportFile
  };
});
