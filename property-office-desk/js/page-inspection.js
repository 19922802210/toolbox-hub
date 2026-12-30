/**
 * 夜间抽查页（名称可在设置里改，例如「夜间巡查」「保洁检查」）：
 * - 抽查表：按日期生成「时间段 × 点位」，逐行选结果（正常 / 异常）并填写情况、处理、抽查人，输入后自动保存；
 * - 历史：按日期列出，可打开、删除；
 * - 异常汇总：按月汇总结果为「异常」的行，区分已处理 / 待处理，可导出、打印。
 * 跨夜：凌晨（设置里的分界点之前）打开时默认显示前一天晚上的抽查表。
 */
/* global PMUI, PMCore, PMEditors, PMXlsx, PMBoxes -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;
  const Core = PMCore;
  root.PMPages = root.PMPages || {};

  const HIST_PAGE = 30;
  let date = null;
  let issueYm = null;
  let issueFilter = '';
  let histPage = 1;
  const pending = {};
  let statusEl = null;

  function App() {
    return root.PMApp;
  }

  function t(k, p) {
    return App().t(k, p);
  }

  function defaultDate() {
    return Core.inspectionDate(new Date(), App().settings().nightCutoff);
  }

  /* ---------- 自动保存 ---------- */

  function setStatus(text) {
    if (statusEl && statusEl.isConnected) statusEl.textContent = text;
  }

  function flushPending() {
    const keys = Object.keys(pending);
    if (!keys.length) return;
    const items = keys.map(function (k) {
      return pending[k];
    });
    keys.forEach(function (k) {
      delete pending[k];
    });
    App().store.update(function (d) {
      items.forEach(function (it) {
        const rec = d.inspection.records[it.date];
        const patch = {};
        patch[it.field] = it.value;
        if (Core.patchInspectionRow(rec, it.slot, it.point, patch)) rec.updatedAt = Date.now();
      });
    });
    const now = new Date();
    setStatus(
      t('insp.savedAt', {
        time: Core.pad(now.getHours()) + ':' + Core.pad(now.getMinutes()) + ':' + Core.pad(now.getSeconds())
      })
    );
  }

  const saveSoon = PMUI.debounce(flushPending, 600);

  function queue(row, field, value) {
    pending[date + '\u0001' + row.slot + '\u0001' + row.point + '\u0001' + field] = {
      date: date,
      slot: row.slot,
      point: row.point,
      field: field,
      value: value
    };
    setStatus(t('insp.saving'));
    saveSoon();
  }

  /* ---------- 生成与维护 ---------- */

  function generate() {
    flushPending();
    App().store.update(function (d) {
      const ins = d.inspection;
      const old = ins.records[date];
      ins.records[date] = {
        rows: Core.buildInspectionRows(ins.slots, ins.points, old && old.rows),
        updatedAt: Date.now()
      };
    });
    App().refresh();
  }

  function openMaintain() {
    flushPending();
    const body = h('div', { class: 'two-col' }, PMEditors.pointsEditor(), PMEditors.slotsEditor());
    PMUI.modal({
      title: t('insp.maintain'),
      body: h('div', null, h('p', { class: 'muted' }, t('insp.maintainHelp')), body),
      wide: true,
      onClose: function () {
        App().refresh();
      }
    });
  }

  /* ---------- 抽查表 ---------- */

  function autoGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 2 + 'px';
  }

  function textCell(row, field, label, max, opt) {
    const o = opt || {};
    const el = o.input
      ? PMUI.input({
          value: row[field] || '',
          maxlength: max,
          'aria-label': label,
          list: o.list,
          class: 'input cell-input'
        })
      : h('textarea', { rows: 1, maxlength: max, 'aria-label': label, class: 'cell-text' });
    if (!o.input) el.value = row[field] || '';
    const pr = h('span', { class: 'print-text' }, row[field] || '');
    el.addEventListener('input', function () {
      if (!o.input) autoGrow(el);
      pr.textContent = el.value;
      row[field] = el.value;
      queue(row, field, el.value);
    });
    el.addEventListener('blur', flushPending);
    return h('td', { class: 'left', 'data-label': label }, el, pr);
  }

  function buildSheet(rec) {
    const tb = h('tbody');
    const results = [
      { value: '', label: t('insp.result.none') },
      { value: 'ok', label: t('insp.result.ok'), cls: 'seg-ok' },
      { value: 'issue', label: t('insp.result.issue'), cls: 'seg-issue' }
    ];
    let lastSlot = null;
    rec.rows.forEach(function (r) {
      const tr = h('tr', { class: r.result === 'issue' ? 'is-issue' : '', dataset: { slot: r.slot, point: r.point } });
      const resTxt = h('span', { class: 'print-text' }, r.result ? t('insp.result.' + r.result) : '');
      tr.appendChild(
        h(
          'td',
          { class: 'nowrap slot' + (r.slot === lastSlot ? ' same' : ''), 'data-label': t('insp.col.slot') },
          r.slot
        )
      );
      lastSlot = r.slot;
      tr.appendChild(h('th', { scope: 'row', class: 'left', 'data-label': t('insp.col.point') }, r.point));
      tr.appendChild(
        h(
          'td',
          { 'data-label': t('insp.col.result') },
          PMUI.segmented(
            results,
            r.result || '',
            function (v) {
              r.result = v;
              tr.classList.toggle('is-issue', v === 'issue');
              resTxt.textContent = v ? t('insp.result.' + v) : '';
              queue(r, 'result', v);
              flushPending();
            },
            t('insp.resultFor', { slot: r.slot, point: r.point })
          ),
          resTxt
        )
      );
      tr.appendChild(textCell(r, 'situation', t('insp.col.situation'), Core.LIMITS.inspText));
      tr.appendChild(textCell(r, 'action', t('insp.col.action'), Core.LIMITS.inspText));
      tr.appendChild(
        textCell(r, 'inspector', t('insp.col.inspector'), Core.LIMITS.inspector, { input: true, list: 'insp-staff' })
      );
      tb.appendChild(tr);
    });
    const head = ['slot', 'point', 'result', 'situation', 'action', 'inspector'].map(function (k) {
      return h(
        'th',
        { scope: 'col', class: k === 'point' || k === 'situation' || k === 'action' ? 'left' : '' },
        t('insp.col.' + k)
      );
    });
    const table = h('table', { class: 'tbl insp cards' }, h('thead', null, h('tr', null, head)), tb);
    setTimeout(function () {
      Array.prototype.forEach.call(table.querySelectorAll('textarea'), autoGrow);
    }, 0);
    return table;
  }

  function bulkBar() {
    const who = PMUI.input({
      maxlength: Core.LIMITS.inspector,
      list: 'insp-staff',
      placeholder: t('insp.col.inspector'),
      'aria-label': t('insp.bulkInspector')
    });
    return h(
      'div',
      { class: 'toolbar bulk no-print' },
      PMUI.button(t('insp.allOk'), { size: 'sm', icon: 'check', data: { role: 'all-ok' } }, function () {
        flushPending();
        let n = 0;
        App().store.update(function (d) {
          (d.inspection.records[date].rows || []).forEach(function (r) {
            if (!r.result) {
              r.result = 'ok';
              n += 1;
            }
          });
          d.inspection.records[date].updatedAt = Date.now();
        });
        PMUI.toast(t('insp.allOkDone', { n: n }), 'success');
        App().refresh();
      }),
      h('span', { class: 'spacer-sm' }),
      who,
      PMUI.button(t('insp.fillInspector'), { size: 'sm' }, function () {
        const v = who.value.trim();
        if (!v) {
          PMUI.toast(t('insp.needInspector'), 'error');
          return;
        }
        flushPending();
        let n = 0;
        App().store.update(function (d) {
          (d.inspection.records[date].rows || []).forEach(function (r) {
            if (!String(r.inspector || '').trim()) {
              r.inspector = v;
              n += 1;
            }
          });
        });
        PMUI.toast(t('insp.fillInspectorDone', { n: n }), 'success');
        App().refresh();
      }),
      h('span', { class: 'spacer' }),
      (statusEl = h('span', { class: 'muted small save-status', role: 'status' }, t('insp.autosave')))
    );
  }

  function renderSheet(view, ctx) {
    const d = App().store.get();
    const ins = d.inspection;
    if (ctx.query && Core.isDateStr(ctx.query.d)) date = ctx.query.d;
    if (!date) date = defaultDate();
    const rec = ins.records[date];
    const title = App().docTitle('inspection', { date: date });
    const di = h('input', { type: 'date', class: 'input', value: date, 'aria-label': t('insp.date') });
    di.addEventListener('change', function () {
      if (!Core.isDateStr(di.value)) return;
      flushPending();
      date = di.value;
      App().go('inspection');
    });
    view.appendChild(
      h(
        'div',
        { class: 'toolbar no-print' },
        di,
        PMUI.button(t('insp.tonight'), { size: 'sm' }, function () {
          flushPending();
          date = defaultDate();
          App().go('inspection');
        }),
        PMUI.button(
          rec ? t('insp.regen') : t('insp.generate'),
          { kind: rec ? null : 'primary', icon: rec ? 'refresh' : 'plus', data: { role: 'generate' } },
          generate
        ),
        h('span', { class: 'spacer' }),
        PMUI.button(t('insp.maintain'), { icon: 'sliders' }, openMaintain),
        PMUI.button(t('common.exportXlsx'), { kind: rec ? 'primary' : null, icon: 'download' }, function () {
          flushPending();
          const r2 = App().store.get().inspection.records[date];
          if (!r2) {
            PMUI.toast(t('insp.noSheet'), 'error');
            return;
          }
          PMUI.downloadXlsx(
            [PMXlsx.inspectionSheet(App().store.get(), date, r2, App().t)],
            App().fileName(App().inspectionTitle(), date)
          );
          PMUI.toast(t('common.exported'), 'success');
        }),
        PMUI.button(t('common.print'), { icon: 'printer' }, function () {
          if (!App().store.get().inspection.records[date]) {
            PMUI.toast(t('insp.noSheet'), 'error');
            return;
          }
          App().print();
        }),
        rec
          ? PMUI.button(t('insp.deleteDay'), { kind: 'danger-ghost', icon: 'trash', iconOnly: true }, function () {
              return PMUI.confirm({
                title: t('insp.deleteDay'),
                message: t('insp.deleteDayMsg', { date: date }),
                danger: true,
                okText: t('common.delete')
              }).then(function (ok) {
                if (!ok) return;
                Object.keys(pending).forEach(function (k) {
                  delete pending[k];
                });
                App().store.update(function (x) {
                  delete x.inspection.records[date];
                });
                App().refresh();
              });
            })
          : null
      )
    );
    const cutoff = App().settings().nightCutoff;
    if (cutoff && date === defaultDate() && date !== App().today())
      view.appendChild(
        h(
          'p',
          { class: 'notice notice-info inline no-print' },
          PMUI.icon('moon'),
          h('span', null, t('insp.crossNight', { date: date, hour: cutoff }))
        )
      );
    view.appendChild(
      h(
        'header',
        { class: 'print-head' },
        h('h2', null, title),
        h('p', null, t('print.generated', { time: PMUI.fmtDateTime(Date.now()) }))
      )
    );
    if (!rec) {
      view.appendChild(
        PMUI.emptyBlock(
          t('insp.emptyDay', { date: date, slots: ins.slots.length, points: ins.points.length }),
          PMUI.button(t('insp.generate'), { kind: 'primary', icon: 'plus' }, generate),
          'clipboard'
        )
      );
      return;
    }
    const c = Core.inspectionDone(rec);
    const dl = h('datalist', { id: 'insp-staff' });
    d.staff
      .filter(function (s) {
        return !s.archived;
      })
      .forEach(function (s) {
        dl.appendChild(h('option', { value: s.name }));
      });
    view.appendChild(dl);
    view.appendChild(
      h(
        'p',
        { class: 'insp-progress no-print' },
        h(
          'span',
          {
            class: 'progress',
            role: 'progressbar',
            'aria-valuemin': '0',
            'aria-valuemax': String(c.total),
            'aria-valuenow': String(c.done),
            'aria-label': t('insp.progress')
          },
          h('span', { class: 'bar', style: { width: (c.total ? Math.round((c.done / c.total) * 100) : 0) + '%' } })
        ),
        h('span', null, t('insp.doneLine', { done: c.done, total: c.total, issues: c.issues }))
      )
    );
    view.appendChild(bulkBar());
    view.appendChild(h('div', { class: 'table-wrap cards-wrap' }, buildSheet(Core.clone(rec))));
    const line = PMXlsx.signLine(d.settings, App().t);
    if (line) view.appendChild(h('footer', { class: 'print-sign' }, line));
  }

  /* ---------- 历史 ---------- */

  function renderHistory(view) {
    const ins = App().store.get().inspection;
    const keys = Object.keys(ins.records).sort().reverse();
    if (!keys.length) {
      view.appendChild(
        PMUI.emptyBlock(
          t('insp.noHistory'),
          PMUI.linkButton(t('insp.generate'), '#/inspection', { kind: 'primary' }),
          'clock'
        )
      );
      return;
    }
    const pg = PMBoxes.paginate(keys, histPage, HIST_PAGE);
    histPage = pg.page;
    const tb = h('tbody');
    pg.items.forEach(function (k) {
      const c = Core.inspectionDone(ins.records[k]);
      tb.appendChild(
        h(
          'tr',
          { dataset: { date: k } },
          h('th', { scope: 'row' }, h('a', { href: '#/inspection?d=' + k }, k)),
          h('td', null, t('week.long.' + Core.weekday(k.slice(0, 7), Core.dayOf(k)))),
          h('td', { class: 'num' }, c.done + ' / ' + c.total),
          h('td', { class: 'num' }, c.issues ? h('span', { class: 'tag tag-issue' }, String(c.issues)) : '0'),
          h('td', { class: 'muted small' }, PMUI.fmtDateTime(ins.records[k].updatedAt)),
          h(
            'td',
            { class: 'actions' },
            PMUI.linkButton(t('common.open'), '#/inspection?d=' + k, { size: 'sm' }),
            PMUI.button(
              t('common.delete'),
              { size: 'sm', icon: 'trash', iconOnly: true, kind: 'danger-ghost' },
              function () {
                return PMUI.confirm({
                  title: t('insp.deleteDay'),
                  message: t('insp.deleteDayMsg', { date: k }),
                  danger: true,
                  okText: t('common.delete')
                }).then(function (ok) {
                  if (!ok) return;
                  App().store.update(function (x) {
                    delete x.inspection.records[k];
                  });
                  App().refresh();
                });
              }
            )
          )
        )
      );
    });
    view.appendChild(h('p', { class: 'muted small' }, t('insp.historyCount', { n: keys.length })));
    view.appendChild(
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'tbl' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              h('th', { scope: 'col' }, t('insp.date')),
              h('th', { scope: 'col' }, t('hol.weekday')),
              h('th', { scope: 'col' }, t('insp.filled')),
              h('th', { scope: 'col' }, t('insp.issues')),
              h('th', { scope: 'col' }, t('insp.updatedAt')),
              h('th', { scope: 'col' }, t('common.actions'))
            )
          ),
          tb
        )
      )
    );
    if (pg.pages > 1)
      view.appendChild(
        h(
          'div',
          { class: 'pager' },
          PMUI.button(t('common.prevPage'), { size: 'sm', icon: 'left', disabled: pg.page <= 1 }, function () {
            histPage -= 1;
            App().refresh();
          }),
          h('span', null, t('common.pageOf', { page: pg.page, pages: pg.pages })),
          PMUI.button(t('common.nextPage'), { size: 'sm', icon: 'right', disabled: pg.page >= pg.pages }, function () {
            histPage += 1;
            App().refresh();
          })
        )
      );
  }

  /* ---------- 异常汇总 ---------- */

  function renderIssues(view) {
    if (!issueYm) issueYm = App().thisMonth();
    const d = App().store.get();
    const p = Core.ymParts(issueYm);
    const all = Core.inspectionIssues(
      d.inspection.records,
      issueYm + '-01',
      Core.dateOf(issueYm, Core.daysInMonth(issueYm))
    );
    const list = all.filter(function (r) {
      return issueFilter === 'open' ? !r.handled : issueFilter === 'handled' ? r.handled : true;
    });
    const open = all.filter(function (r) {
      return !r.handled;
    }).length;
    const title = App().docTitle('issues', { year: p.year, month: p.month });
    const sel = PMUI.select(
      [
        { value: '', label: t('issues.all', { n: all.length }) },
        { value: 'open', label: t('issues.openN', { n: open }) },
        { value: 'handled', label: t('issues.handledN', { n: all.length - open }) }
      ],
      issueFilter,
      { 'aria-label': t('issues.filter') }
    );
    sel.addEventListener('change', function () {
      issueFilter = sel.value;
      App().refresh();
    });
    view.appendChild(
      h(
        'div',
        { class: 'toolbar no-print' },
        PMUI.monthBar(issueYm, function (v) {
          issueYm = v;
          App().refresh();
        }),
        sel,
        h('span', { class: 'spacer' }),
        PMUI.button(t('common.exportXlsx'), { kind: 'primary', icon: 'download' }, function () {
          if (!all.length) {
            PMUI.toast(t('issues.none'), 'error');
            return;
          }
          PMUI.downloadXlsx(
            [PMXlsx.issuesSheet(App().store.get(), issueYm, App().t)],
            App().fileName(t('file.issues', { name: App().inspectionTitle() }), issueYm)
          );
          PMUI.toast(t('common.exported'), 'success');
        }),
        PMUI.button(t('common.print'), { icon: 'printer' }, App().print)
      )
    );
    view.appendChild(
      h(
        'header',
        { class: 'print-head' },
        h('h2', null, title),
        h('p', null, t('issues.summary', { total: all.length, open: open }))
      )
    );
    if (!list.length) {
      view.appendChild(PMUI.emptyBlock(all.length ? t('issues.noneFiltered') : t('issues.noneMonth'), null, 'check'));
      return;
    }
    const tb = h('tbody');
    list.forEach(function (r) {
      tb.appendChild(
        h(
          'tr',
          { class: r.handled ? '' : 'is-issue' },
          h('td', { 'data-label': t('issues.col.date') }, h('a', { href: '#/inspection?d=' + r.date }, r.date)),
          h('td', { class: 'nowrap', 'data-label': t('issues.col.slot') }, r.slot),
          h('td', { class: 'left', 'data-label': t('issues.col.point') }, r.point),
          h('td', { class: 'left wrap', 'data-label': t('issues.col.situation') }, r.situation),
          h('td', { class: 'left wrap', 'data-label': t('issues.col.action') }, r.action || '—'),
          h('td', { 'data-label': t('issues.col.inspector') }, r.inspector),
          h(
            'td',
            { 'data-label': t('issues.col.handled') },
            h(
              'span',
              { class: 'tag ' + (r.handled ? 'tag-fixed' : 'tag-issue') },
              t(r.handled ? 'issues.handled' : 'issues.open')
            )
          )
        )
      );
    });
    const head = ['date', 'slot', 'point', 'situation', 'action', 'inspector', 'handled'].map(function (k) {
      return h(
        'th',
        { scope: 'col', class: k === 'point' || k === 'situation' || k === 'action' ? 'left' : '' },
        t('issues.col.' + k)
      );
    });
    view.appendChild(
      h(
        'div',
        { class: 'table-wrap cards-wrap' },
        h('table', { class: 'tbl issues cards' }, h('thead', null, h('tr', null, head)), tb)
      )
    );
    const line = PMXlsx.signLine(d.settings, App().t);
    if (line) view.appendChild(h('footer', { class: 'print-sign' }, line));
  }

  root.PMPages.inspection = {
    render: function (view, ctx) {
      const sub = (ctx && ctx.sub) || '';
      const name = App().inspectionTitle();
      const d = App().store.get();
      const open = Core.inspectionIssues(d.inspection.records, '0000-00-00', '9999-12-31').filter(function (r) {
        return !r.handled;
      }).length;
      view.appendChild(
        h(
          'div',
          { class: 'page-head no-print' },
          h(
            'div',
            null,
            h('h1', { class: 'page-title' }, name),
            h(
              'p',
              { class: 'page-sub' },
              t('insp.sub', { slots: d.inspection.slots.length, points: d.inspection.points.length })
            )
          )
        )
      );
      view.appendChild(
        PMUI.tabs(
          [
            { id: '', href: '#/inspection', label: t('insp.tabSheet'), icon: 'clipboard' },
            { id: 'history', href: '#/inspection/history', label: t('insp.tabHistory'), icon: 'clock' },
            { id: 'issues', href: '#/inspection/issues', label: t('insp.tabIssues'), icon: 'flag', badge: open || null }
          ],
          sub,
          name
        )
      );
      if (sub === 'history') renderHistory(view);
      else if (sub === 'issues') renderIssues(view);
      else renderSheet(view, ctx || {});
    },
    flush: flushPending,
    getDate: function () {
      return date;
    }
  };
})(window);
