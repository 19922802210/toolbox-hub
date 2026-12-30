/**
 * 档案盒台账纯逻辑：状态、校验、借还记录与逾期、批量导入解析（表头识别、别名、限制）、合并、筛选、排序、统计。
 * 依赖 PMCore（日期工具），浏览器全局 PMBoxes / Node require 通用。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.PMBoxes = factory(root.PMCore);
})(typeof self !== 'undefined' ? self : this, function (Core) {
  'use strict';

  const err = Core.err;
  const str = Core.str;

  /** 状态代码：在库、借出、待整改、已整改（界面文字在语言包 box.status.*） */
  const STATUS = ['in', 'out', 'pending', 'fixed'];
  const FIELDS = ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate', 'remark'];
  const MAX = { code: 30, name: 60, location: 40, borrower: 20, remark: 200 };
  /** 导入限制：防止超大文件把页面卡死或撑爆浏览器存储 */
  const LIMITS = {
    importBytes: 5 * 1024 * 1024,
    importRows: 5000,
    pasteChars: 1000000,
    totalBoxes: 20000,
    historyPerBox: 100,
    headerScanRows: 10
  };

  /** 表头别名（比较前先做 normHeader：去空格、括号说明、星号、冒号，转小写） */
  const HEADER_ALIAS = {
    code: [
      '编号',
      '盒号',
      '档案盒编号',
      '档案编号',
      '编码',
      '盒编号',
      'code',
      'boxcode',
      'boxno',
      'no',
      'no.',
      'number'
    ],
    name: ['名称', '档案名称', '盒名', '档案盒名称', '标题', '内容', 'name', 'title', 'boxname'],
    location: ['存放位置', '位置', '存放地点', '存放处', '库位', '存放', 'location', 'place', 'shelf'],
    status: ['状态', '当前状态', 'status', 'state'],
    borrower: ['借出人', '借阅人', '借用人', '借出给', 'borrower', 'borrowedby'],
    borrowDate: [
      '借出日期',
      '借阅日期',
      '借出时间',
      '借用日期',
      '日期',
      'borrowdate',
      'borroweddate',
      'outdate',
      'lenton',
      'lentdate',
      'loandate',
      'date'
    ],
    dueDate: ['应还日期', '归还期限', '到期日期', '应归还日期', '应还时间', 'duedate', 'due', 'dueon', 'returnby'],
    remark: ['备注', '说明', '附注', '备注说明', 'remark', 'remarks', 'note', 'notes', 'comment', 'comments']
  };

  /** 状态别名：中文、英文、本工具导出的中英文文字都能识别 */
  const STATUS_ALIAS = {
    in: 'in',
    在库: 'in',
    入库: 'in',
    已归还: 'in',
    instock: 'in',
    'in stock': 'in',
    available: 'in',
    out: 'out',
    借出: 'out',
    已借出: 'out',
    借阅中: 'out',
    'checked out': 'out',
    'on loan': 'out',
    borrowed: 'out',
    pending: 'pending',
    待整改: 'pending',
    需整改: 'pending',
    'needs fixing': 'pending',
    'to fix': 'pending',
    fixed: 'fixed',
    已整改: 'fixed',
    整改完成: 'fixed',
    rectified: 'fixed'
  };

  /** 全角转半角、去首尾空格、合并连续空格（NFKC 规范化） */
  function normText(v) {
    return str(v).normalize('NFKC').replace(/\s+/g, ' ').trim();
  }

  /** 编号规范化：全角字母数字转半角，去空格 */
  function normCode(v) {
    return normText(v);
  }

  /** 比较编号是否相同：忽略大小写与全角半角 */
  function codeKey(v) {
    return normCode(v).toUpperCase();
  }

  function normHeader(v) {
    return normText(v)
      .toLowerCase()
      .replace(/[（(][^）)]*[）)]/g, '')
      .replace(/[\s*＊:：_-]/g, '');
  }

  const ALIAS_INDEX = (function () {
    const idx = {};
    FIELDS.forEach(function (f) {
      HEADER_ALIAS[f].forEach(function (a) {
        idx[normHeader(a)] = f;
      });
    });
    return idx;
  })();

  function statusOf(v) {
    const s = normText(v).toLowerCase();
    if (!s) return '';
    return STATUS_ALIAS[s] || STATUS_ALIAS[normText(v)] || null;
  }

  /**
   * 校验一个档案盒。
   * @param {object} b 档案盒
   * @returns {object[]} 错误列表（空数组表示通过）
   */
  function validateBox(b) {
    const errs = [];
    const code = normCode(b.code);
    if (!code) errs.push(err('err.box.codeRequired'));
    else if (Core.charLen(code) > MAX.code) errs.push(err('err.box.tooLong', { field: 'code', max: MAX.code }));
    const name = normText(b.name);
    if (!name) errs.push(err('err.box.nameRequired'));
    else if (Core.charLen(name) > MAX.name) errs.push(err('err.box.tooLong', { field: 'name', max: MAX.name }));
    ['location', 'borrower', 'remark'].forEach(function (f) {
      if (Core.charLen(str(b[f]).trim()) > MAX[f]) errs.push(err('err.box.tooLong', { field: f, max: MAX[f] }));
    });
    if (STATUS.indexOf(b.status) < 0) errs.push(err('err.box.status'));
    if (b.status === 'out') {
      if (!str(b.borrower).trim()) errs.push(err('err.box.borrowerRequired'));
      if (!b.borrowDate) errs.push(err('err.box.borrowDateRequired'));
    }
    if (b.borrowDate && !Core.isDateStr(b.borrowDate)) errs.push(err('err.box.dateFormat', { field: 'borrowDate' }));
    if (b.dueDate && !Core.isDateStr(b.dueDate)) errs.push(err('err.box.dateFormat', { field: 'dueDate' }));
    if (b.status === 'out' && Core.isDateStr(b.borrowDate) && Core.isDateStr(b.dueDate) && b.dueDate < b.borrowDate)
      errs.push(err('err.box.dueBeforeBorrow'));
    return errs;
  }

  /** 规范化档案盒字段：文本去空格；不是借出状态时清空借出人和日期（归还后不留旧借出信息） */
  function normalizeBox(b) {
    const out = {
      code: normCode(b.code),
      name: normText(b.name),
      location: normText(b.location),
      status: b.status,
      borrower: normText(b.borrower),
      borrowDate: str(b.borrowDate),
      dueDate: str(b.dueDate),
      remark: str(b.remark).trim()
    };
    if (out.status !== 'out') {
      out.borrower = '';
      out.borrowDate = '';
      out.dueDate = '';
    }
    return out;
  }

  /** 编号是否已被其他档案盒使用 */
  function codeTaken(boxes, code, exceptId) {
    const k = codeKey(code);
    return boxes.some(function (x) {
      return x.id !== exceptId && codeKey(x.code) === k;
    });
  }

  function openLoan(box) {
    const h = box.history || [];
    for (let i = h.length - 1; i >= 0; i--) if (!h[i].returnDate) return h[i];
    return null;
  }

  function trimHistory(h) {
    return h.length > LIMITS.historyPerBox ? h.slice(h.length - LIMITS.historyPerBox) : h;
  }

  /**
   * 保存档案盒时维护借还记录：
   * - 从非借出变为借出：新开一条借出记录；
   * - 借出中改了借出人 / 日期：视为更正，更新当前这条记录；
   * - 从借出变为其他状态：当前记录写上归还日期 today。
   * 旧版本迁移来的数据可能「借出中但没有记录」，先按档案盒上的借出信息补一条。
   * @param {object|null} prev 修改前（新增传 null）
   * @param {object} next 规范化后的新值（不含 id、history）
   * @param {string} today YYYY-MM-DD
   * @returns {object[]} 新的 history（不修改 prev）
   */
  function nextHistory(prev, next, today) {
    const h = Core.clone((prev && prev.history) || []);
    const wasOut = !!prev && prev.status === 'out';
    let loan = null;
    for (let i = h.length - 1; i >= 0; i--) {
      if (!h[i].returnDate) {
        loan = h[i];
        break;
      }
    }
    if (wasOut && !loan) {
      loan = {
        id: Core.genId('l'),
        borrower: str(prev.borrower),
        outDate: str(prev.borrowDate),
        dueDate: str(prev.dueDate),
        returnDate: ''
      };
      h.push(loan);
    }
    if (next.status === 'out') {
      if (wasOut) {
        loan.borrower = next.borrower;
        loan.outDate = next.borrowDate;
        loan.dueDate = next.dueDate;
      } else {
        if (loan) loan.returnDate = today;
        h.push({
          id: Core.genId('l'),
          borrower: next.borrower,
          outDate: next.borrowDate,
          dueDate: next.dueDate,
          returnDate: ''
        });
      }
    } else if (loan) {
      loan.returnDate = loan.outDate && today < loan.outDate ? loan.outDate : today;
    }
    return trimHistory(h);
  }

  /**
   * 借出：校验并返回新的档案盒（不修改原对象）。
   * @param {object} box
   * @param {{borrower: string, borrowDate: string, dueDate: string}} loan
   * @param {string} today
   * @returns {{box: object, errors: object[]}}
   */
  function borrowBox(box, loan, today) {
    const next = normalizeBox(
      Object.assign({}, box, {
        status: 'out',
        borrower: loan.borrower,
        borrowDate: loan.borrowDate,
        dueDate: loan.dueDate
      })
    );
    const errors = validateBox(next);
    if (errors.length) return { box: box, errors: errors };
    return { box: Object.assign({ id: box.id }, next, { history: nextHistory(box, next, today) }), errors: [] };
  }

  /**
   * 归还：写归还日期、备注并改为在库（不修改原对象）。
   * @param {object} box
   * @param {string} date 归还日期
   * @param {string} [note]
   */
  function returnBox(box, date, note) {
    const next = normalizeBox(Object.assign({}, box, { status: 'in' }));
    const h = nextHistory(box, next, date);
    const last = h[h.length - 1];
    if (note && last && last.returnDate) last.note = str(note).trim().slice(0, 100);
    return Object.assign({ id: box.id }, next, { history: h });
  }

  /** 逾期天数：借出中且应还日期早于 today 时返回正数，否则 0 */
  function overdueDays(box, today) {
    if (box.status !== 'out' || !Core.isDateStr(box.dueDate)) return 0;
    const n = Core.diffDays(box.dueDate, today);
    return n > 0 ? n : 0;
  }

  /** 默认应还日期：借出日期 + 借期天数；借期为 0 表示不设应还日期 */
  function defaultDueDate(borrowDate, loanDays) {
    if (!Core.isDateStr(borrowDate) || !(loanDays > 0)) return '';
    return Core.addDays(borrowDate, loanDays);
  }

  /* ---------- 导入解析 ---------- */

  function cellText(c) {
    return c === undefined || c === null ? '' : c;
  }

  function rowEmpty(r) {
    return (
      !Array.isArray(r) ||
      !r.some(function (c) {
        return normText(cellText(c)) !== '';
      })
    );
  }

  /** 在前几行里找表头（命中至少 2 个已知列名），返回 {index, map} 或 null */
  function findHeader(rows) {
    const limit = Math.min(rows.length, LIMITS.headerScanRows);
    for (let i = 0; i < limit; i++) {
      const map = {};
      let hit = 0;
      (rows[i] || []).forEach(function (c, col) {
        const f = ALIAS_INDEX[normHeader(cellText(c))];
        if (f && map[f] === undefined) {
          map[f] = col;
          hit += 1;
        }
      });
      if (hit >= 2) return { index: i, map: map };
    }
    return null;
  }

  /**
   * 解析二维数组（粘贴文本或 Excel 读出）。
   * 有表头时按列名识别（顺序可乱，支持中英文别名）；没有表头时按默认列序：编号、名称、存放位置、状态、借出人、借出日期、应还日期、备注。
   * @param {Array<Array<*>>} rows
   * @param {object} [opt] { maxRows }
   * @returns {{valid: object[], errors: {line: number, errors: object[], raw: string}[], warnings: {line: number, key: string}[], total: number, header: string[]|null, fatal: object|null}}
   *   line 为原表格里的行号（从 1 开始），方便用户对照
   */
  function parseBoxRows(rows, opt) {
    const maxRows = (opt && opt.maxRows) || LIMITS.importRows;
    const out = { valid: [], errors: [], warnings: [], total: 0, header: null, fatal: null };
    const list = (rows || []).map(function (r, i) {
      return { cells: Array.isArray(r) ? r : [], line: i + 1 };
    });
    const nonEmpty = list.filter(function (x) {
      return !rowEmpty(x.cells);
    });
    if (!nonEmpty.length) {
      out.fatal = err('err.import.empty');
      return out;
    }
    const head = findHeader(
      nonEmpty.map(function (x) {
        return x.cells;
      })
    );
    let map;
    let start = 0;
    if (head) {
      map = head.map;
      start = head.index + 1;
      out.header = Object.keys(map);
      const missing = ['code', 'name'].filter(function (f) {
        return map[f] === undefined;
      });
      if (missing.length) {
        out.fatal = err('err.import.missingColumns', { fields: missing });
        return out;
      }
    } else {
      map = {};
      FIELDS.forEach(function (f, i) {
        map[f] = i;
      });
    }
    const data = nonEmpty.slice(start);
    if (data.length > maxRows) {
      out.fatal = err('err.import.tooManyRows', { max: maxRows, count: data.length });
      return out;
    }
    const seen = {};
    data.forEach(function (x) {
      const r = x.cells;
      out.total += 1;
      const get = function (f) {
        return map[f] === undefined ? '' : cellText(r[map[f]]);
      };
      const statusRaw = normText(get('status'));
      const st = statusRaw === '' ? 'in' : statusOf(statusRaw);
      const bd = Core.normDate(get('borrowDate'));
      const dd = Core.normDate(get('dueDate'));
      const box = {
        code: normCode(get('code')),
        name: normText(get('name')),
        location: normText(get('location')),
        status: st || statusRaw,
        borrower: normText(get('borrower')),
        borrowDate: bd === null ? str(get('borrowDate')) : bd,
        dueDate: dd === null ? str(get('dueDate')) : dd,
        remark: str(get('remark')).trim()
      };
      const errs = validateBox(box);
      const k = codeKey(box.code);
      if (box.code && seen[k]) errs.push(err('err.import.duplicateInFile', { line: seen[k] }));
      if (errs.length) {
        out.errors.push({
          line: x.line,
          errors: errs,
          raw: r
            .map(function (c) {
              return str(c);
            })
            .join(' | ')
            .slice(0, 200)
        });
        return;
      }
      if (box.status !== 'out' && (box.borrower || box.borrowDate || box.dueDate))
        out.warnings.push({ line: x.line, key: 'warn.import.borrowerIgnored' });
      seen[k] = x.line;
      out.valid.push(normalizeBox(box));
    });
    return out;
  }

  /** 粘贴文本：有制表符时按制表符分列（从 Excel 复制），否则按逗号（含中文逗号）分列；支持双引号包裹 */
  function splitLine(line, sep) {
    if (sep === '\t') return line.split('\t');
    const cells = [];
    let cur = '';
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"' && cur.trim() === '') {
        q = true;
        cur = '';
      } else if (ch === ',' || ch === '\uFF0C') {
        cells.push(cur);
        cur = '';
      } else cur += ch;
    }
    cells.push(cur);
    return cells;
  }

  function textToRows(text) {
    const lines = str(text)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .split('\n');
    const hasTab = lines.some(function (l) {
      return l.indexOf('\t') >= 0;
    });
    return lines.map(function (l) {
      return splitLine(l, hasTab ? '\t' : ',');
    });
  }

  function parseBoxText(text, opt) {
    if (str(text).length > LIMITS.pasteChars) {
      return {
        valid: [],
        errors: [],
        warnings: [],
        total: 0,
        header: null,
        fatal: err('err.import.tooLarge', { max: '1,000,000' })
      };
    }
    return parseBoxRows(textToRows(text), opt);
  }

  /**
   * 合并导入结果。mode：'skip' 编号已存在时跳过；'overwrite' 覆盖（保留原 id 与借还记录，并按新状态补记借还）。
   * @returns {{boxes: object[], added: number, skipped: number, overwritten: number, fatal: object|null}}
   */
  function mergeBoxes(existing, incoming, mode, today) {
    const boxes = existing.slice();
    const index = {};
    boxes.forEach(function (b, i) {
      index[codeKey(b.code)] = i;
    });
    let added = 0;
    let skipped = 0;
    let overwritten = 0;
    incoming.forEach(function (b) {
      const k = codeKey(b.code);
      const i = index[k];
      if (i === undefined) {
        const nb = Object.assign({ id: Core.genId('b') }, b);
        nb.history = nextHistory(null, b, today);
        index[k] = boxes.length;
        boxes.push(nb);
        added += 1;
      } else if (mode === 'overwrite') {
        const prev = boxes[i];
        boxes[i] = Object.assign({}, b, { id: prev.id, history: nextHistory(prev, b, today) });
        overwritten += 1;
      } else skipped += 1;
    });
    if (boxes.length > LIMITS.totalBoxes) {
      return {
        boxes: existing,
        added: 0,
        skipped: 0,
        overwritten: 0,
        fatal: err('err.import.totalLimit', { max: LIMITS.totalBoxes })
      };
    }
    return { boxes: boxes, added: added, skipped: skipped, overwritten: overwritten, fatal: null };
  }

  /**
   * 搜索与筛选。status 可为状态代码、'overdue'（逾期未还）或空。
   */
  function filterBoxes(boxes, keyword, status, today) {
    const k = normText(keyword).toLowerCase();
    return boxes.filter(function (b) {
      if (status === 'overdue') {
        if (!overdueDays(b, today)) return false;
      } else if (status && b.status !== status) return false;
      if (!k) return true;
      return [b.code, b.name, b.location, b.borrower, b.remark].some(function (x) {
        return normText(x).toLowerCase().indexOf(k) >= 0;
      });
    });
  }

  /** 排序：'' 录入顺序；'code' 编号自然顺序（DA-2 在 DA-10 前）；'due' 应还日期（最早的在前，没有的在后） */
  function sortBoxes(list, by) {
    const arr = list.slice();
    if (by === 'code') {
      arr.sort(function (a, b) {
        return str(a.code).localeCompare(str(b.code), 'zh-CN', { numeric: true, sensitivity: 'base' });
      });
    } else if (by === 'due') {
      arr.sort(function (a, b) {
        const x = a.status === 'out' && a.dueDate ? a.dueDate : '9999-12-31';
        const y = b.status === 'out' && b.dueDate ? b.dueDate : '9999-12-31';
        return x < y ? -1 : x > y ? 1 : 0;
      });
    }
    return arr;
  }

  function boxStats(boxes, today) {
    const r = { total: boxes.length, overdue: 0 };
    STATUS.forEach(function (s) {
      r[s] = 0;
    });
    boxes.forEach(function (b) {
      if (r[b.status] !== undefined) r[b.status] += 1;
      if (overdueDays(b, today)) r.overdue += 1;
    });
    return r;
  }

  /** 分页：page 从 1 开始，超出范围自动收回 */
  function paginate(list, page, size) {
    const pages = Math.max(1, Math.ceil(list.length / size));
    const p = Math.min(Math.max(1, page), pages);
    return { items: list.slice((p - 1) * size, p * size), page: p, pages: pages };
  }

  return {
    STATUS: STATUS,
    FIELDS: FIELDS,
    MAX: MAX,
    LIMITS: LIMITS,
    HEADER_ALIAS: HEADER_ALIAS,
    normText: normText,
    normCode: normCode,
    codeKey: codeKey,
    normHeader: normHeader,
    statusOf: statusOf,
    validateBox: validateBox,
    normalizeBox: normalizeBox,
    codeTaken: codeTaken,
    openLoan: openLoan,
    nextHistory: nextHistory,
    borrowBox: borrowBox,
    returnBox: returnBox,
    overdueDays: overdueDays,
    defaultDueDate: defaultDueDate,
    findHeader: findHeader,
    parseBoxRows: parseBoxRows,
    textToRows: textToRows,
    parseBoxText: parseBoxText,
    mergeBoxes: mergeBoxes,
    filterBoxes: filterBoxes,
    sortBoxes: sortBoxes,
    boxStats: boxStats,
    paginate: paginate
  };
});
