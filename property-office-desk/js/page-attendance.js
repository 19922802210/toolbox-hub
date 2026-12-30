/**
 * 考勤页：按排班自动汇总（白班类、夜班、出勤、休息、请假、未排），可手动微调并且必须写标注；导出 Excel、打印。
 */
/* global PMUI, PMCore, PMXlsx -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;
  const Core = PMCore;
  root.PMPages = root.PMPages || {};

  function App() {
    return root.PMApp;
  }

  function t(k, p) {
    return App().t(k, p);
  }

  function ym() {
    return root.PMPages.schedule.getMonth();
  }

  function monthLabel(m) {
    const p = Core.ymParts(m);
    return t('common.monthLabel', { year: p.year, month: p.month });
  }

  function openAdjust(row) {
    const m = ym();
    const days = Core.daysInMonth(m);
    const cur = ((App().store.get().adjustments || {})[m] || {})[row.staffId] || {};
    const inputs = {};
    const finals = {};
    const errBox = h('div', { class: 'field-error', role: 'alert' });
    const total = h('p', { class: 'muted' });
    const note = h('textarea', {
      class: 'input',
      rows: 2,
      maxlength: Core.LIMITS.adjustNote,
      placeholder: t('att.notePlaceholder'),
      'aria-label': t('att.note')
    });
    note.value = cur.note || '';
    const collect = function () {
      const adj = { note: note.value.trim() };
      Core.STAT_KEYS.forEach(function (k) {
        const v = inputs[k].value.trim();
        adj[k] = v === '' ? 0 : Number(v);
      });
      return adj;
    };
    const upd = function () {
      const adj = collect();
      let sum = 0;
      Core.STAT_KEYS.forEach(function (k) {
        const f = row.auto[k] + (Number(adj[k]) || 0);
        finals[k].textContent = isFinite(f) ? String(f) : '—';
        finals[k].classList.toggle('neg', f < 0);
        sum += isFinite(f) ? f : 0;
      });
      total.textContent = t('att.totalLine', {
        attend: row.auto.work + (Number(adj.work) || 0) + row.auto.night + (Number(adj.night) || 0),
        sum: sum,
        days: days
      });
    };
    const grid = h('div', { class: 'adj-grid' });
    grid.appendChild(h('span', { class: 'adj-h' }, t('att.item')));
    grid.appendChild(h('span', { class: 'adj-h' }, t('att.auto')));
    grid.appendChild(h('span', { class: 'adj-h' }, t('att.delta')));
    grid.appendChild(h('span', { class: 'adj-h' }, t('att.final')));
    Core.STAT_KEYS.forEach(function (k) {
      const id = PMUI.uid('adj');
      inputs[k] = h('input', {
        id: id,
        class: 'input input-num',
        type: 'number',
        step: 1,
        min: -31,
        max: 31,
        inputmode: 'numeric',
        value: cur[k] ? String(cur[k]) : '',
        placeholder: '0',
        dataset: { key: k }
      });
      inputs[k].addEventListener('input', upd);
      finals[k] = h('b', { class: 'adj-final' });
      grid.appendChild(h('label', { for: id }, t('stat.' + k)));
      grid.appendChild(h('span', { class: 'num' }, String(row.auto[k])));
      grid.appendChild(inputs[k]);
      grid.appendChild(finals[k]);
    });
    note.addEventListener('input', upd);
    const body = h(
      'div',
      null,
      h('p', { class: 'muted' }, t('att.adjustHelp')),
      grid,
      total,
      PMUI.field(t('att.note'), note, { required: true, hint: t('att.noteHint') }),
      errBox
    );
    upd();
    PMUI.modal({
      title: t('att.adjustTitle', { name: row.name, month: monthLabel(m) }),
      body: body,
      actions: [
        { text: t('common.cancel') },
        {
          text: t('common.save'),
          kind: 'primary',
          icon: 'check',
          data: { role: 'adjust-save' },
          onClick: function () {
            const adj = collect();
            const v = Core.validateAdjustment(adj, row.auto, days);
            if (!v.ok) {
              PMUI.clear(errBox);
              const ul = h('ul', { class: 'errlist' });
              v.errors.forEach(function (e) {
                ul.appendChild(h('li', null, App().te(e)));
              });
              errBox.appendChild(ul);
              PMUI.toast(App().te(v.errors[0]), 'error');
              return false;
            }
            App().store.update(function (d) {
              d.adjustments[m] = d.adjustments[m] || {};
              if (v.hasAdjust) d.adjustments[m][row.staffId] = adj;
              else delete d.adjustments[m][row.staffId];
            });
            PMUI.toast(v.hasAdjust ? t('att.saved') : t('att.cleared'), 'success');
            App().refresh();
          }
        }
      ]
    });
  }

  root.PMPages.attendance = {
    render: function (view) {
      const d = App().store.get();
      const m = ym();
      const p = Core.ymParts(m);
      const title = App().docTitle('attendance', { year: p.year, month: p.month });
      view.appendChild(
        h(
          'div',
          { class: 'page-head no-print' },
          h('div', null, h('h1', { class: 'page-title' }, t('nav.attendance')), h('p', { class: 'page-sub' }, title))
        )
      );
      const staff = Core.staffForMonth(d, m);
      view.appendChild(
        h(
          'div',
          { class: 'toolbar no-print' },
          PMUI.monthBar(m, function (v) {
            root.PMPages.schedule.setMonth(v);
            App().refresh();
          }),
          h('span', { class: 'spacer' }),
          PMUI.linkButton(t('att.toSchedule'), '#/schedule', { icon: 'calendar' }),
          PMUI.button(t('common.exportXlsx'), { kind: 'primary', icon: 'download' }, function () {
            if (!Core.staffForMonth(App().store.get(), m).length) {
              PMUI.toast(t('sched.needStaff'), 'error');
              return;
            }
            PMUI.downloadXlsx(
              [PMXlsx.attendanceSheet(App().store.get(), m, App().t)],
              App().fileName(t('file.attendance'), m)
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
          h('p', null, t('print.generated', { time: PMUI.fmtDateTime(Date.now()) }))
        )
      );
      if (!staff.length) {
        view.appendChild(
          PMUI.emptyBlock(
            t('att.empty'),
            PMUI.linkButton(t('att.toSchedule'), '#/schedule', { kind: 'primary' }),
            'users'
          )
        );
        return;
      }
      if (!Core.monthHasData(d.schedule[m]))
        view.appendChild(
          h(
            'p',
            { class: 'notice notice-info inline no-print' },
            PMUI.icon('info'),
            h('span', null, t('att.noSchedule', { month: monthLabel(m) }))
          )
        );

      const rows = Core.attendance(d, m);
      const tbody = h('tbody');
      const cols = ['work', 'night', 'attend', 'rest', 'leave'];
      rows.forEach(function (r) {
        const cell = function (k) {
          const a = r.auto[k];
          const f = r.final[k];
          const diff = f !== a;
          return h(
            'td',
            { class: 'num' + (k === 'attend' ? ' strong' : ''), title: t('att.cellTitle', { auto: a, final: f }) },
            String(f),
            diff ? h('small', { class: 'auto-val' }, t('att.autoVal', { n: a })) : null
          );
        };
        const tr = h(
          'tr',
          { class: r.adjusted ? 'adjusted' : '', dataset: { sid: r.staffId } },
          h(
            'th',
            { scope: 'row', class: 'left col-name' },
            h('span', { class: 'name-text', title: r.name }, r.name),
            r.archived ? h('span', { class: 'tag tag-muted' }, t('staff.archivedTag')) : null
          )
        );
        cols.forEach(function (k) {
          tr.appendChild(cell(k));
        });
        tr.appendChild(h('td', { class: 'num muted' }, String(r.auto.empty)));
        tr.appendChild(
          h(
            'td',
            { class: 'left wrap note-cell' },
            r.adjusted ? r.note : '',
            r.clamped.length
              ? h('span', { class: 'warn-inline', title: t('att.clampedHint') }, PMUI.icon('alert'), t('att.clamped'))
              : null
          )
        );
        tr.appendChild(
          h(
            'td',
            { class: 'actions no-print' },
            PMUI.button(t('att.adjust'), { size: 'sm', icon: 'edit', data: { role: 'adjust' } }, function () {
              openAdjust(r);
            }),
            r.adjusted
              ? PMUI.button(t('att.clear'), { size: 'sm', kind: 'ghost' }, function () {
                  return PMUI.confirm({
                    title: t('att.clear'),
                    message: t('att.clearMsg', { name: r.name, month: monthLabel(m) }),
                    okText: t('att.clear')
                  }).then(function (ok) {
                    if (!ok) return;
                    App().store.update(function (x) {
                      if (x.adjustments[m]) delete x.adjustments[m][r.staffId];
                    });
                    App().refresh();
                  });
                })
              : null
          )
        );
        tbody.appendChild(tr);
      });
      const headRow = h('tr', null, h('th', { scope: 'col', class: 'left col-name' }, t('sched.name')));
      cols.forEach(function (k) {
        headRow.appendChild(h('th', { scope: 'col' }, t('stat.' + k)));
      });
      headRow.appendChild(h('th', { scope: 'col' }, t('stat.empty')));
      headRow.appendChild(h('th', { scope: 'col', class: 'left' }, t('att.note')));
      headRow.appendChild(h('th', { scope: 'col', class: 'no-print' }, t('common.actions')));
      view.appendChild(
        h('div', { class: 'table-wrap' }, h('table', { class: 'tbl att' }, h('thead', null, headRow), tbody))
      );
      view.appendChild(h('p', { class: 'muted small' }, t('att.formula')));
      const line = PMXlsx.signLine(d.settings, App().t);
      if (line) view.appendChild(h('footer', { class: 'print-sign' }, line));
    }
  };
})(window);
