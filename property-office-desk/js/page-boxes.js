/**
 * 档案盒台账页：增删改查、搜索 / 状态筛选（含逾期）/ 排序 / 分页、借出与归还（借还记录、逾期提醒）、
 * 批量导入（粘贴文本或选择 Excel / CSV，先预览再导入）、下载导入模板、导出 Excel、打印。
 */
/* global PMUI, PMCore, PMBoxes, PMXlsx -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;
  const Core = PMCore;
  const B = PMBoxes;
  root.PMPages = root.PMPages || {};

  const PAGE_SIZE = 50;
  const ui = { keyword: '', status: '', sort: '', page: 1, printAll: false };
  let listHostRef = null;
  // 筛选相关的界面元素：列表重绘时一起更新（回归：上一版搜索后打印表头里的筛选说明还是旧的，状态按钮也不跟着变）
  const refs = { printFilter: null, chips: null, select: null };

  // 打印时显示全部筛选结果（不分页），打印完恢复
  root.addEventListener('beforeprint', function () {
    if (!listHostRef || !listHostRef.isConnected) return;
    ui.printAll = true;
    drawList(listHostRef);
  });
  root.addEventListener('afterprint', function () {
    if (!ui.printAll) return;
    ui.printAll = false;
    if (listHostRef && listHostRef.isConnected) drawList(listHostRef);
  });

  function App() {
    return root.PMApp;
  }

  function t(k, p) {
    return App().t(k, p);
  }

  function te(e) {
    return App().te(e);
  }

  function today() {
    return App().today();
  }

  function errList(errs) {
    const ul = h('ul', { class: 'errlist' });
    errs.forEach(function (e) {
      ul.appendChild(h('li', null, te(e)));
    });
    return ul;
  }

  /* ---------- 编辑 ---------- */

  function openEdit(box) {
    const isNew = !box;
    const b = box
      ? Core.clone(box)
      : {
          code: '',
          name: '',
          location: '',
          status: 'in',
          borrower: '',
          borrowDate: '',
          dueDate: '',
          remark: '',
          history: []
        };
    const f = {
      code: PMUI.input({ value: b.code, maxlength: B.MAX.code, name: 'code' }),
      name: PMUI.input({ value: b.name, maxlength: B.MAX.name, name: 'name' }),
      location: PMUI.input({ value: b.location, maxlength: B.MAX.location, name: 'location' }),
      status: PMUI.select(
        B.STATUS.map(function (s) {
          return { value: s, label: t('box.status.' + s) };
        }),
        b.status,
        { name: 'status' }
      ),
      borrower: PMUI.input({ value: b.borrower, maxlength: B.MAX.borrower, name: 'borrower', list: 'staff-names' }),
      borrowDate: h('input', { class: 'input', type: 'date', value: b.borrowDate, name: 'borrowDate' }),
      dueDate: h('input', { class: 'input', type: 'date', value: b.dueDate, name: 'dueDate' }),
      remark: h('textarea', { class: 'input', rows: 2, maxlength: B.MAX.remark, name: 'remark' })
    };
    f.remark.value = b.remark;
    const loanBox = h(
      'div',
      { class: 'loan-fields' },
      PMUI.field(t('box.col.borrower'), f.borrower, { required: true }),
      PMUI.field(t('box.col.borrowDate'), f.borrowDate, { required: true }),
      PMUI.field(t('box.col.dueDate'), f.dueDate, { hint: t('box.dueHint', { n: App().settings().loanDays }) })
    );
    const syncLoan = function () {
      const out = f.status.value === 'out';
      loanBox.hidden = !out;
      if (out && !f.borrowDate.value) f.borrowDate.value = today();
      if (out && !f.dueDate.value) f.dueDate.value = B.defaultDueDate(f.borrowDate.value, App().settings().loanDays);
    };
    f.status.addEventListener('change', syncLoan);
    syncLoan();
    const errBox = h('div', { class: 'field-error', role: 'alert' });
    const body = h(
      'div',
      { class: 'form-grid' },
      PMUI.field(t('box.col.code'), f.code, { required: true }),
      PMUI.field(t('box.col.name'), f.name, { required: true }),
      PMUI.field(t('box.col.location'), f.location),
      PMUI.field(t('box.col.status'), f.status),
      loanBox,
      PMUI.field(t('box.col.remark'), f.remark, { cls: 'span-2' }),
      errBox
    );
    if (!isNew && (b.history || []).length) body.appendChild(historyBlock(b));
    PMUI.modal({
      title: isNew ? t('box.addTitle') : t('box.editTitle', { code: b.code }),
      body: body,
      wide: true,
      actions: [
        { text: t('common.cancel') },
        {
          text: t('common.save'),
          kind: 'primary',
          icon: 'check',
          data: { role: 'box-save' },
          onClick: function () {
            const nb = B.normalizeBox({
              code: f.code.value,
              name: f.name.value,
              location: f.location.value,
              status: f.status.value,
              borrower: f.borrower.value,
              borrowDate: f.borrowDate.value,
              dueDate: f.dueDate.value,
              remark: f.remark.value
            });
            const errs = B.validateBox(nb);
            const all = App().store.get().boxes;
            if (B.codeTaken(all, nb.code, isNew ? null : box.id))
              errs.push({ key: 'err.box.codeTaken', params: { code: nb.code } });
            if (isNew && all.length >= B.LIMITS.totalBoxes)
              errs.push({ key: 'err.import.totalLimit', params: { max: B.LIMITS.totalBoxes } });
            if (errs.length) {
              PMUI.clear(errBox).appendChild(errList(errs));
              return false;
            }
            App().store.update(function (d) {
              if (isNew)
                d.boxes.push(Object.assign({ id: Core.genId('b') }, nb, { history: B.nextHistory(null, nb, today()) }));
              else {
                const i = d.boxes.findIndex(function (x) {
                  return x.id === box.id;
                });
                if (i >= 0)
                  d.boxes[i] = Object.assign({ id: box.id }, nb, { history: B.nextHistory(d.boxes[i], nb, today()) });
              }
            });
            PMUI.toast(t('common.saved'), 'success');
            App().refresh();
          }
        }
      ]
    });
  }

  function historyBlock(b) {
    const tb = h('tbody');
    (b.history || [])
      .slice()
      .reverse()
      .forEach(function (x) {
        const end = x.returnDate || today();
        const late = x.dueDate && end > x.dueDate ? Core.diffDays(x.dueDate, end) : 0;
        tb.appendChild(
          h(
            'tr',
            null,
            h('td', { class: 'left' }, x.borrower),
            h('td', null, x.outDate),
            h('td', null, x.dueDate || '—'),
            h('td', null, x.returnDate || h('span', { class: 'tag tag-out' }, t('box.hist.notReturned'))),
            h('td', null, late ? h('span', { class: 'tag tag-overdue' }, t('box.overdueDays', { n: late })) : ''),
            h('td', { class: 'left wrap' }, x.note || '')
          )
        );
      });
    return h(
      'details',
      { class: 'span-2 history', open: true },
      h('summary', null, t('box.history', { n: b.history.length })),
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'tbl tbl-compact' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              ['borrower', 'outDate', 'dueDate', 'returnDate', 'overdue', 'note'].map(function (k) {
                return h('th', { scope: 'col' }, t('box.hist.' + k));
              })
            )
          ),
          tb
        )
      )
    );
  }

  /* ---------- 借出 / 归还 ---------- */

  function openBorrow(box) {
    const loanDays = App().settings().loanDays;
    const who = PMUI.input({ maxlength: B.MAX.borrower, list: 'staff-names', name: 'borrower' });
    const date = h('input', { class: 'input', type: 'date', value: today(), name: 'borrowDate' });
    const due = h('input', {
      class: 'input',
      type: 'date',
      value: B.defaultDueDate(today(), loanDays),
      name: 'dueDate'
    });
    date.addEventListener('change', function () {
      due.value = B.defaultDueDate(date.value, loanDays);
    });
    const errBox = h('div', { class: 'field-error', role: 'alert' });
    PMUI.modal({
      title: t('box.borrowTitle', { code: box.code, name: box.name }),
      body: h(
        'div',
        null,
        PMUI.field(t('box.col.borrower'), who, { required: true }),
        PMUI.field(t('box.col.borrowDate'), date, { required: true }),
        PMUI.field(t('box.col.dueDate'), due, { hint: t('box.dueHint', { n: loanDays }) }),
        errBox
      ),
      actions: [
        { text: t('common.cancel') },
        {
          text: t('box.borrow'),
          kind: 'primary',
          icon: 'upload',
          data: { role: 'borrow-save' },
          onClick: function () {
            const r = B.borrowBox(box, { borrower: who.value, borrowDate: date.value, dueDate: due.value }, today());
            if (r.errors.length) {
              PMUI.clear(errBox).appendChild(errList(r.errors));
              return false;
            }
            App().store.update(function (d) {
              const i = d.boxes.findIndex(function (x) {
                return x.id === box.id;
              });
              if (i >= 0)
                d.boxes[i] = B.borrowBox(
                  d.boxes[i],
                  { borrower: who.value, borrowDate: date.value, dueDate: due.value },
                  today()
                ).box;
            });
            PMUI.toast(t('box.borrowed', { code: box.code }), 'success');
            App().refresh();
          }
        }
      ]
    });
  }

  function openReturn(box) {
    const date = h('input', { class: 'input', type: 'date', value: today(), name: 'returnDate' });
    const note = PMUI.input({ maxlength: 100, name: 'note', placeholder: t('box.returnNotePlaceholder') });
    const od = B.overdueDays(box, today());
    const errBox = h('div', { class: 'field-error', role: 'alert' });
    PMUI.modal({
      title: t('box.returnTitle', { code: box.code, name: box.name }),
      body: h(
        'div',
        null,
        h('p', null, t('box.returnInfo', { who: box.borrower, date: box.borrowDate })),
        od
          ? h(
              'p',
              { class: 'notice notice-warn inline' },
              PMUI.icon('alert'),
              h('span', null, t('box.overdueNow', { n: od }))
            )
          : null,
        PMUI.field(t('box.hist.returnDate'), date, { required: true }),
        PMUI.field(t('box.hist.note'), note),
        errBox
      ),
      actions: [
        { text: t('common.cancel') },
        {
          text: t('box.return'),
          kind: 'primary',
          icon: 'undo',
          data: { role: 'return-save' },
          onClick: function () {
            if (!Core.isDateStr(date.value)) {
              errBox.textContent = t('err.box.dateFormat', { field: t('box.hist.returnDate') });
              return false;
            }
            if (box.borrowDate && date.value < box.borrowDate) {
              errBox.textContent = t('err.box.returnBeforeBorrow');
              return false;
            }
            App().store.update(function (d) {
              const i = d.boxes.findIndex(function (x) {
                return x.id === box.id;
              });
              if (i >= 0) d.boxes[i] = B.returnBox(d.boxes[i], date.value, note.value);
            });
            PMUI.toast(t('box.returned', { code: box.code }), 'success');
            App().refresh();
          }
        }
      ]
    });
  }

  /* ---------- 批量导入 ---------- */

  function downloadTemplate() {
    const s = App().settings();
    const cols = ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate', 'remark'];
    const head = cols.map(function (k) {
      return t('box.col.' + k);
    });
    const ex1 = ['DA-101', t('imp.sample1'), t('imp.sampleLoc'), t('box.status.in'), '', '', '', ''];
    const ex2 = [
      'DA-102',
      t('imp.sample2'),
      t('imp.sampleLoc'),
      t('box.status.out'),
      t('imp.sampleWho'),
      today(),
      B.defaultDueDate(today(), s.loanDays),
      ''
    ];
    const sheet = {
      name: PMXlsx.sheetName(t('xlsx.sheet.boxes')),
      aoa: [head, ex1, ex2],
      cols: [{ wch: 12 }, { wch: 28 }, { wch: 18 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 24 }],
      merges: [],
      freeze: { x: 0, y: 1 },
      printTitles: [1, 1],
      landscape: true
    };
    PMUI.downloadXlsx([sheet], Core.safeFileName(t('file.boxTemplate')) + '.xlsx');
  }

  function openImport() {
    let parsed = null;
    let fileBuf = null;
    let fileName = '';
    const ta = h('textarea', {
      class: 'input mono',
      rows: 6,
      placeholder: t('imp.pastePlaceholder'),
      'aria-label': t('imp.paste')
    });
    const file = h('input', {
      type: 'file',
      class: 'input-file',
      accept: PMXlsx.IMPORT_EXT.map(function (e) {
        return '.' + e;
      }).join(','),
      'aria-label': t('imp.file')
    });
    const sheetSel = h('select', { class: 'input', 'aria-label': t('imp.sheet'), hidden: true });
    const mode = PMUI.select(
      [
        { value: 'skip', label: t('imp.modeSkip') },
        { value: 'overwrite', label: t('imp.modeOverwrite') }
      ],
      'skip',
      { 'aria-label': t('imp.mode') }
    );
    const result = h('div', { class: 'imp-result', 'aria-live': 'polite' });
    let confirmBtn = null;
    let source = 'paste';

    const reset = function () {
      parsed = null;
      if (confirmBtn) confirmBtn.disabled = true;
    };

    function showPreview(p, extra) {
      parsed = p;
      PMUI.clear(result);
      if (p.fatal) {
        parsed = null;
        result.appendChild(PMUI.errorBlock(te(p.fatal)));
        if (confirmBtn) confirmBtn.disabled = true;
        return;
      }
      result.appendChild(
        h(
          'p',
          { class: 'imp-summary' },
          t('imp.summary', { total: p.total, ok: p.valid.length, bad: p.errors.length }),
          extra ? ' ' + extra : ''
        )
      );
      if (p.header)
        result.appendChild(
          h(
            'p',
            { class: 'muted small' },
            t('imp.headerFound', { cols: p.header.map((f) => t('field.' + f)).join(t('list.sep')) })
          )
        );
      else result.appendChild(h('p', { class: 'muted small' }, t('imp.noHeader')));
      if (p.valid.length) {
        const tb = h('tbody');
        const existing = App().store.get().boxes;
        p.valid.slice(0, 10).forEach(function (b) {
          tb.appendChild(
            h(
              'tr',
              null,
              h(
                'td',
                null,
                b.code,
                B.codeTaken(existing, b.code, null) ? h('span', { class: 'tag tag-muted' }, t('imp.exists')) : null
              ),
              h('td', { class: 'left' }, b.name),
              h('td', { class: 'left' }, b.location),
              h('td', null, PMUI.statusTag(b.status)),
              h('td', null, b.borrower),
              h('td', null, b.borrowDate),
              h('td', null, b.dueDate)
            )
          );
        });
        result.appendChild(
          h(
            'div',
            { class: 'table-wrap' },
            h(
              'table',
              { class: 'tbl tbl-compact' },
              h(
                'thead',
                null,
                h(
                  'tr',
                  null,
                  ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate'].map(function (k) {
                    return h('th', { scope: 'col' }, t('box.col.' + k));
                  })
                )
              ),
              tb
            )
          )
        );
        if (p.valid.length > 10)
          result.appendChild(h('p', { class: 'muted small' }, t('imp.moreRows', { n: p.valid.length - 10 })));
      }
      if (p.errors.length) {
        const ul = h('ul', { class: 'errlist' });
        p.errors.slice(0, 50).forEach(function (e) {
          ul.appendChild(
            h('li', null, t('imp.lineError', { line: e.line, msg: e.errors.map(te).join(t('list.sep')) }))
          );
        });
        if (p.errors.length > 50) ul.appendChild(h('li', null, t('imp.moreErrors', { n: p.errors.length - 50 })));
        result.appendChild(h('p', { class: 'field-error' }, t('imp.errorsTitle')));
        result.appendChild(ul);
      }
      if (p.warnings.length)
        result.appendChild(
          h('p', { class: 'muted small' }, t('warn.import.borrowerIgnoredCount', { n: p.warnings.length }))
        );
      if (confirmBtn) confirmBtn.disabled = p.valid.length === 0;
    }

    function parseFile() {
      const r = PMXlsx.readImportFile(root.XLSX, fileBuf, fileName, { sheet: sheetSel.value || null });
      if (r.sheets.length > 1) {
        const cur = sheetSel.value || r.sheet;
        PMUI.clear(sheetSel);
        r.sheets.forEach(function (n) {
          sheetSel.appendChild(h('option', { value: n, selected: n === cur }, n));
        });
        sheetSel.hidden = false;
      }
      if (!r.ok) {
        showPreview({ fatal: r.error, valid: [], errors: [], warnings: [], total: 0 });
        return;
      }
      showPreview(B.parseBoxRows(r.rows), r.encoding ? t('imp.encoding', { enc: r.encoding.toUpperCase() }) : '');
    }

    const preview = PMUI.button(t('imp.preview'), { icon: 'search', data: { role: 'import-preview' } }, function () {
      PMUI.clear(result).appendChild(PMUI.loadingBlock(t('imp.parsing')));
      return new Promise(function (r) {
        setTimeout(r, 0);
      })
        .then(function () {
          if (source === 'file') {
            const fl = file.files && file.files[0];
            if (!fl) throw new Error(t('imp.needFile'));
            if (typeof root.XLSX === 'undefined') throw new Error(t('err.xlsxMissing'));
            if (fl.size > B.LIMITS.importBytes) {
              showPreview({
                fatal: { key: 'err.import.fileTooBig', params: { maxMb: B.LIMITS.importBytes / 1048576 } },
                valid: [],
                errors: [],
                warnings: [],
                total: 0
              });
              return;
            }
            if (fileBuf && fileName === fl.name) return parseFile();
            return PMUI.readFile(fl).then(function (buf) {
              fileBuf = buf;
              fileName = fl.name;
              parseFile();
            });
          }
          if (!ta.value.trim()) throw new Error(t('imp.needText'));
          showPreview(B.parseBoxText(ta.value));
        })
        .catch(function (e) {
          parsed = null;
          PMUI.clear(result).appendChild(PMUI.errorBlock(e.message || String(e)));
        });
    });

    const pastePane = h(
      'div',
      { class: 'imp-pane', dataset: { pane: 'paste' } },
      PMUI.field(t('imp.paste'), ta, { hint: t('imp.pasteHint') })
    );
    const filePane = h(
      'div',
      { class: 'imp-pane', dataset: { pane: 'file' }, hidden: true },
      PMUI.field(t('imp.file'), file, {
        hint: t('imp.fileHint', {
          exts: PMXlsx.IMPORT_EXT.join(' / '),
          mb: B.LIMITS.importBytes / 1048576,
          rows: B.LIMITS.importRows
        })
      }),
      PMUI.field(t('imp.sheet'), sheetSel),
      PMUI.button(t('imp.template'), { size: 'sm', icon: 'sheet', kind: 'ghost' }, downloadTemplate)
    );
    const seg = PMUI.segmented(
      [
        { value: 'paste', label: t('imp.tabPaste') },
        { value: 'file', label: t('imp.tabFile') }
      ],
      'paste',
      function (v) {
        source = v;
        pastePane.hidden = v !== 'paste';
        filePane.hidden = v !== 'file';
        reset();
        PMUI.clear(result);
      },
      t('imp.source')
    );
    ta.addEventListener('input', reset);
    file.addEventListener('change', function () {
      fileBuf = null;
      sheetSel.hidden = true;
      PMUI.clear(sheetSel);
      reset();
      PMUI.clear(result);
    });
    sheetSel.addEventListener('change', function () {
      reset();
      if (fileBuf) parseFile();
    });
    const body = h(
      'div',
      { class: 'import' },
      seg,
      pastePane,
      filePane,
      h('div', { class: 'edit-row' }, PMUI.field(t('imp.mode'), mode), preview),
      result,
      h(
        'details',
        { class: 'small' },
        h('summary', null, t('imp.formatTitle')),
        h('p', { class: 'muted' }, t('imp.formatHelp'))
      )
    );
    const m = PMUI.modal({
      title: t('imp.title'),
      body: body,
      wide: true,
      actions: [
        { text: t('common.cancel') },
        {
          text: t('imp.confirm'),
          kind: 'primary',
          icon: 'check',
          data: { role: 'import-confirm' },
          onClick: function () {
            if (!parsed || !parsed.valid.length) {
              PMUI.toast(t('imp.needPreview'), 'error');
              return false;
            }
            let res = null;
            App().store.update(function (d) {
              res = B.mergeBoxes(d.boxes, parsed.valid, mode.value, today());
              if (!res.fatal) d.boxes = res.boxes;
            });
            if (res.fatal) {
              PMUI.toast(te(res.fatal), 'error');
              return false;
            }
            PMUI.toast(
              t('imp.done', { added: res.added, overwritten: res.overwritten, skipped: res.skipped }),
              'success'
            );
            App().refresh();
          }
        }
      ]
    });
    confirmBtn = m.foot.querySelector('[data-role="import-confirm"]');
    confirmBtn.disabled = true;
  }

  /* ---------- 列表 ---------- */

  function filterText() {
    const parts = [];
    if (ui.status)
      parts.push(
        t('box.filterStatus', { s: ui.status === 'overdue' ? t('box.overdue') : t('box.status.' + ui.status) })
      );
    if (ui.keyword.trim()) parts.push(t('box.filterKeyword', { k: ui.keyword.trim() }));
    return parts.join(t('list.sep'));
  }

  function currentList() {
    const all = App().store.get().boxes;
    return B.sortBoxes(B.filterBoxes(all, ui.keyword, ui.status, today()), ui.sort);
  }

  function exportXlsx() {
    const list = currentList();
    if (!list.length) {
      PMUI.toast(t('box.nothingToExport'), 'error');
      return;
    }
    const ft = filterText();
    const sheets = PMXlsx.boxesSheets(
      App().store.get(),
      list,
      today(),
      App().t,
      ft ? t('box.exportFilter', { f: ft, n: list.length }) : ''
    );
    PMUI.downloadXlsx(sheets, App().fileName(t('file.boxes'), today()));
    PMUI.toast(t('box.exported', { n: list.length }), 'success');
  }

  function rowActions(b) {
    const acts = [];
    if (b.status === 'out')
      acts.push(
        PMUI.button(t('box.return'), { size: 'sm', icon: 'undo', data: { role: 'return' } }, function () {
          openReturn(b);
        })
      );
    else if (b.status === 'in')
      acts.push(
        PMUI.button(t('box.borrow'), { size: 'sm', icon: 'upload', data: { role: 'borrow' } }, function () {
          openBorrow(b);
        })
      );
    acts.push(
      PMUI.button(t('common.edit'), { size: 'sm', icon: 'edit', iconOnly: true, data: { role: 'edit' } }, function () {
        openEdit(b);
      })
    );
    acts.push(
      PMUI.button(
        t('common.delete'),
        { size: 'sm', icon: 'trash', iconOnly: true, kind: 'danger-ghost', data: { role: 'delete' } },
        function () {
          return PMUI.confirm({
            title: t('box.deleteTitle'),
            message: t('box.deleteMsg', { code: b.code, name: b.name }),
            danger: true,
            okText: t('common.delete')
          }).then(function (ok) {
            if (!ok) return;
            App().store.update(function (x) {
              x.boxes = x.boxes.filter(function (y) {
                return y.id !== b.id;
              });
            });
            PMUI.toast(t('common.deleted'), 'success');
            App().refresh();
          });
        }
      )
    );
    return acts;
  }

  /** 让打印表头的筛选说明、状态统计按钮、状态下拉框和当前筛选一致 */
  function syncFilterUi() {
    if (refs.printFilter && refs.printFilter.isConnected)
      refs.printFilter.textContent = filterText() || t('box.printAll');
    if (refs.chips && refs.chips.isConnected)
      Array.prototype.forEach.call(refs.chips.querySelectorAll('.stat-chip'), function (b) {
        const on = b.dataset.status === ui.status;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      });
    if (refs.select && refs.select.isConnected && refs.select.value !== ui.status) refs.select.value = ui.status;
  }

  function drawList(host) {
    syncFilterUi();
    PMUI.clear(host);
    const all = App().store.get().boxes;
    const list = currentList();
    if (!all.length) {
      host.appendChild(
        PMUI.emptyBlock(
          t('box.empty'),
          [
            PMUI.button(t('box.add'), { kind: 'primary', icon: 'plus' }, function () {
              openEdit(null);
            }),
            PMUI.button(t('imp.button'), { icon: 'upload' }, openImport)
          ],
          'archive'
        )
      );
      return;
    }
    if (!list.length) {
      host.appendChild(
        PMUI.emptyBlock(
          t('box.noMatch'),
          PMUI.button(t('box.clearFilter'), {}, function () {
            ui.keyword = '';
            ui.status = '';
            ui.page = 1;
            App().refresh();
            const box = root.document.querySelector('input[type=search]');
            if (box) box.focus();
          }),
          'search'
        )
      );
      return;
    }
    const pg = ui.printAll ? { items: list, page: 1, pages: 1 } : B.paginate(list, ui.page, PAGE_SIZE);
    if (!ui.printAll) ui.page = pg.page;
    const tb = h('tbody');
    const td0 = today();
    pg.items.forEach(function (b) {
      const od = B.overdueDays(b, td0);
      tb.appendChild(
        h(
          'tr',
          { class: od ? 'is-overdue' : '', dataset: { code: b.code } },
          h('td', { class: 'left nowrap', 'data-label': t('box.col.code') }, h('b', null, b.code)),
          h('td', { class: 'left wrap', 'data-label': t('box.col.name') }, b.name),
          h('td', { class: 'left wrap', 'data-label': t('box.col.location') }, b.location),
          h(
            'td',
            { 'data-label': t('box.col.status') },
            PMUI.statusTag(b.status),
            od ? h('span', { class: 'tag tag-overdue' }, t('box.overdueDays', { n: od })) : null
          ),
          h('td', { 'data-label': t('box.col.borrower') }, b.borrower),
          h('td', { 'data-label': t('box.col.borrowDate'), class: 'nowrap' }, b.borrowDate),
          h('td', { 'data-label': t('box.col.dueDate'), class: 'nowrap' }, b.dueDate),
          h('td', { class: 'left wrap', 'data-label': t('box.col.remark') }, b.remark),
          h('td', { class: 'actions no-print' }, rowActions(b))
        )
      );
    });
    host.appendChild(
      h(
        'p',
        { class: 'muted small list-count' },
        t('box.count', { shown: list.length, total: all.length }),
        pg.pages > 1 ? ' · ' + t('common.pageOf', { page: pg.page, pages: pg.pages }) : ''
      )
    );
    const head = ['code', 'name', 'location', 'status', 'borrower', 'borrowDate', 'dueDate', 'remark'].map(
      function (k) {
        return h(
          'th',
          { scope: 'col', class: k === 'name' || k === 'location' || k === 'remark' || k === 'code' ? 'left' : '' },
          t('box.col.' + k)
        );
      }
    );
    head.push(h('th', { scope: 'col', class: 'no-print' }, t('common.actions')));
    host.appendChild(
      h(
        'div',
        { class: 'table-wrap cards-wrap' },
        h('table', { class: 'tbl boxes cards' }, h('thead', null, h('tr', null, head)), tb)
      )
    );
    if (pg.pages > 1) {
      host.appendChild(
        h(
          'div',
          { class: 'pager no-print' },
          PMUI.button(t('common.prevPage'), { size: 'sm', icon: 'left', disabled: pg.page <= 1 }, function () {
            if (ui.page <= 1) return;
            ui.page -= 1;
            drawList(host);
          }),
          h('span', null, t('common.pageOf', { page: pg.page, pages: pg.pages })),
          PMUI.button(t('common.nextPage'), { size: 'sm', icon: 'right' }, function () {
            if (ui.page >= pg.pages) return;
            ui.page += 1;
            drawList(host);
          })
        )
      );
    }
  }

  function staffDatalist() {
    const dl = h('datalist', { id: 'staff-names' });
    App()
      .store.get()
      .staff.filter(function (s) {
        return !s.archived;
      })
      .forEach(function (s) {
        dl.appendChild(h('option', { value: s.name }));
      });
    return dl;
  }

  root.PMPages.boxes = {
    render: function (view) {
      const d = App().store.get();
      const stats = B.boxStats(d.boxes, today());
      const title = App().docTitle('boxes', { date: today() });
      view.appendChild(staffDatalist());
      view.appendChild(
        h(
          'div',
          { class: 'page-head no-print' },
          h('div', null, h('h1', { class: 'page-title' }, t('nav.boxes')), h('p', { class: 'page-sub' }, title))
        )
      );
      const search = h('input', {
        class: 'input input-search',
        type: 'search',
        placeholder: t('box.searchPlaceholder'),
        value: ui.keyword,
        'aria-label': t('box.search')
      });
      const sel = PMUI.select(
        [{ value: '', label: t('box.allStatus') }]
          .concat(
            B.STATUS.map(function (s) {
              return { value: s, label: t('box.status.' + s) };
            })
          )
          .concat([{ value: 'overdue', label: t('box.overdue') }]),
        ui.status,
        { 'aria-label': t('box.filter') }
      );
      const sort = PMUI.select(
        [
          { value: '', label: t('box.sortDefault') },
          { value: 'code', label: t('box.sortCode') },
          { value: 'due', label: t('box.sortDue') }
        ],
        ui.sort,
        { 'aria-label': t('box.sort') }
      );
      const listHost = h('div', { class: 'list-host' });
      const redrawList = PMUI.debounce(function () {
        drawList(listHost);
      }, 120);
      search.addEventListener('input', function () {
        ui.keyword = search.value;
        ui.page = 1;
        redrawList();
      });
      sel.addEventListener('change', function () {
        ui.status = sel.value;
        ui.page = 1;
        drawList(listHost);
      });
      sort.addEventListener('change', function () {
        ui.sort = sort.value;
        drawList(listHost);
      });
      // 状态统计（点击即筛选）
      const chips = h('div', { class: 'stat-chips no-print', role: 'group', 'aria-label': t('box.statsLabel') });
      B.STATUS.concat(['overdue']).forEach(function (s) {
        chips.appendChild(
          h(
            'button',
            {
              type: 'button',
              class: 'stat-chip tag-' + s + (ui.status === s ? ' on' : ''),
              'aria-pressed': String(ui.status === s),
              dataset: { status: s },
              onclick: function () {
                ui.status = ui.status === s ? '' : s;
                ui.page = 1;
                drawList(listHost);
              }
            },
            h('span', null, s === 'overdue' ? t('box.overdue') : t('box.status.' + s)),
            h('b', null, String(stats[s]))
          )
        );
      });
      view.appendChild(chips);
      view.appendChild(
        h(
          'div',
          { class: 'toolbar no-print' },
          h('span', { class: 'search-wrap' }, PMUI.icon('search'), search),
          sel,
          sort,
          h('span', { class: 'spacer' }),
          PMUI.button(t('box.add'), { kind: 'primary', icon: 'plus' }, function () {
            openEdit(null);
          }),
          PMUI.button(t('imp.button'), { icon: 'upload' }, openImport),
          PMUI.button(t('common.exportXlsx'), { icon: 'download' }, exportXlsx),
          PMUI.button(t('common.print'), { icon: 'printer' }, App().print)
        )
      );
      refs.printFilter = h('p', null, filterText() || t('box.printAll'));
      refs.chips = chips;
      refs.select = sel;
      view.appendChild(h('header', { class: 'print-head' }, h('h2', null, title), refs.printFilter));
      view.appendChild(listHost);
      listHostRef = listHost;
      drawList(listHost);
    },
    /** 打印预览 / 测试用：切换「显示全部」 */
    setPrintAll: function (on) {
      ui.printAll = !!on;
      if (listHostRef && listHostRef.isConnected) drawList(listHostRef);
    },
    openEdit: openEdit,
    openImport: openImport
  };
})(window);
