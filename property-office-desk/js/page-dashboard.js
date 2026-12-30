/**
 * 首页：今日值班、本月排班进度、档案盒状态与逾期、最近抽查与待处理异常、备份状态、快捷入口。
 */
/* global PMUI, PMCore, PMBoxes -- 由 index.html 中先加载的经典脚本提供 */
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

  function card(title, iconName, href, body, extraCls) {
    return h(
      'section',
      { class: 'card' + (extraCls ? ' ' + extraCls : '') },
      h(
        'div',
        { class: 'card-head' },
        h('h2', { class: 'card-title' }, PMUI.icon(iconName), h('span', null, title)),
        href ? h('a', { href: href, class: 'card-link' }, t('dash.open'), PMUI.icon('right', { size: 14 })) : null
      ),
      body
    );
  }

  root.PMPages[''] = {
    render: function (view) {
      const d = App().store.get();
      const today = App().today();
      const ym = Core.ymOf(today);
      const s = d.settings;
      const wd = t('week.long.' + Core.weekday(ym, Core.dayOf(today)));
      view.appendChild(
        h(
          'div',
          { class: 'page-head hero' },
          h(
            'div',
            null,
            h('h1', { class: 'page-title' }, [s.orgName, s.deptName].filter(Boolean).join(' · ') || App().appTitle()),
            h('p', { class: 'page-sub' }, t('dash.today', { date: today, weekday: wd }))
          ),
          h(
            'div',
            { class: 'quick' },
            PMUI.linkButton(t('nav.schedule'), '#/schedule', { icon: 'calendar' }),
            PMUI.linkButton(App().inspectionTitle(), '#/inspection', { icon: 'clipboard' }),
            PMUI.linkButton(t('dash.newBox'), '#/boxes', { icon: 'archive' })
          )
        )
      );
      if (d.meta.demo)
        view.appendChild(
          h(
            'div',
            { class: 'notice notice-info' },
            PMUI.icon('sparkles'),
            h('span', { class: 'grow' }, t('dash.demoNotice')),
            PMUI.linkButton(t('dash.demoManage'), '#/settings/data', { size: 'sm' })
          )
        );
      const grid = h('div', { class: 'grid dash' });

      // 今日值班
      const duty = Core.dutyOn(d, today);
      const dutyBody = h('div', { class: 'duty' });
      const active = d.staff.filter(function (x) {
        return !x.archived;
      });
      if (!active.length)
        dutyBody.appendChild(
          PMUI.emptyBlock(
            t('dash.noStaff'),
            PMUI.linkButton(t('dash.goSchedule'), '#/schedule', { kind: 'primary' }),
            'users'
          )
        );
      else {
        duty.groups.forEach(function (g) {
          dutyBody.appendChild(
            h(
              'div',
              { class: 'kv' },
              h(
                'span',
                { class: 'kv-k' },
                PMUI.chip(Core.shiftShort(g.shift), g.shift.color),
                h('span', null, g.shift.name)
              ),
              h(
                'span',
                { class: 'kv-v' + (g.names.length ? '' : ' muted') },
                g.names.length ? g.names.join(t('list.sep')) : '—'
              )
            )
          );
        });
        if (duty.unassigned.length)
          dutyBody.appendChild(
            h(
              'div',
              { class: 'kv' },
              h('span', { class: 'kv-k muted' }, t('sched.unassigned')),
              h('span', { class: 'kv-v' }, duty.unassigned.join(t('list.sep')))
            )
          );
        const hol = Core.holidaysInMonth(d.holidays, ym)[Core.dayOf(today)];
        if (hol)
          dutyBody.appendChild(
            h(
              'p',
              { class: 'muted small' },
              t('dash.holidayToday', { name: hol.name, type: t(hol.off ? 'hol.off' : 'hol.work') })
            )
          );
      }
      grid.appendChild(card(t('dash.duty'), 'users', '#/schedule', dutyBody));

      // 本月排班
      const ov = Core.monthOverview(d, ym);
      const mBody = h('div');
      if (!ov.staffCount) mBody.appendChild(h('p', { class: 'muted' }, t('dash.noStaff')));
      else {
        const pct = ov.cells ? Math.round((ov.filled / ov.cells) * 100) : 0;
        mBody.appendChild(
          h(
            'div',
            { class: 'meter' },
            h('div', { class: 'meter-top' }, h('span', null, t('dash.filled')), h('b', null, pct + '%')),
            h(
              'span',
              {
                class: 'progress',
                role: 'progressbar',
                'aria-valuemin': '0',
                'aria-valuemax': '100',
                'aria-valuenow': String(pct),
                'aria-label': t('dash.filled')
              },
              h('span', { class: 'bar', style: { width: pct + '%' } })
            ),
            h(
              'p',
              { class: 'muted small' },
              t('dash.filledDetail', { filled: ov.filled, cells: ov.cells, n: ov.staffCount })
            )
          )
        );
        const tot = h('div', { class: 'totals' });
        d.shiftTypes.forEach(function (x) {
          tot.appendChild(
            h(
              'div',
              { class: 'total' },
              PMUI.chip(Core.shiftShort(x), x.color),
              h('span', null, x.name),
              h('b', null, t('dash.personDays', { n: ov.totals[x.id] }))
            )
          );
        });
        mBody.appendChild(tot);
      }
      grid.appendChild(
        card(t('dash.month', { month: t('common.monthLabel', Core.ymParts(ym)) }), 'calendar', '#/schedule', mBody)
      );

      // 档案盒
      const bs = PMBoxes.boxStats(d.boxes, today);
      const bBody = h('div');
      if (!bs.total)
        bBody.appendChild(
          PMUI.emptyBlock(t('box.empty'), PMUI.linkButton(t('box.add'), '#/boxes', { kind: 'primary' }), 'archive')
        );
      else {
        const nums = h('div', { class: 'nums' });
        PMBoxes.STATUS.forEach(function (st) {
          nums.appendChild(
            h('div', { class: 'num-item' }, h('b', { class: 'big-num' }, String(bs[st])), PMUI.statusTag(st))
          );
        });
        bBody.appendChild(nums);
        const overdue = d.boxes
          .filter(function (b) {
            return PMBoxes.overdueDays(b, today) > 0;
          })
          .sort(function (a, b) {
            return a.dueDate < b.dueDate ? -1 : 1;
          });
        if (overdue.length) {
          const ul = h('ul', { class: 'mini-list' });
          overdue.slice(0, 3).forEach(function (b) {
            ul.appendChild(
              h(
                'li',
                null,
                h('b', null, b.code),
                h('span', { class: 'grow' }, b.name),
                h('span', { class: 'tag tag-overdue' }, t('box.overdueDays', { n: PMBoxes.overdueDays(b, today) }))
              )
            );
          });
          bBody.appendChild(
            h('p', { class: 'alert-line' }, PMUI.icon('alert'), t('dash.overdue', { n: overdue.length }))
          );
          bBody.appendChild(ul);
        } else bBody.appendChild(h('p', { class: 'muted small' }, t('dash.noOverdue', { n: bs.total })));
      }
      grid.appendChild(card(t('nav.boxes'), 'archive', '#/boxes', bBody));

      // 抽查
      const recent = Core.recentInspections(d.inspection.records, 5);
      const iBody = h('div');
      const openIssues = Core.inspectionIssues(d.inspection.records, '0000-00-00', '9999-12-31').filter(function (r) {
        return !r.handled;
      });
      if (!recent.length)
        iBody.appendChild(
          PMUI.emptyBlock(
            t('insp.noHistory'),
            PMUI.linkButton(t('insp.generate'), '#/inspection', { kind: 'primary' }),
            'clipboard'
          )
        );
      else {
        const ul = h('ul', { class: 'mini-list' });
        recent.forEach(function (r) {
          ul.appendChild(
            h(
              'li',
              null,
              h('a', { href: '#/inspection?d=' + r.date }, r.date),
              h('span', { class: 'grow muted' }, t('dash.filledOf', { done: r.done, total: r.total })),
              r.issues
                ? h('span', { class: 'tag tag-issue' }, t('dash.issuesN', { n: r.issues }))
                : h('span', { class: 'tag tag-fixed' }, t('insp.result.ok'))
            )
          );
        });
        iBody.appendChild(ul);
        if (openIssues.length)
          iBody.appendChild(
            h(
              'p',
              { class: 'alert-line' },
              PMUI.icon('flag'),
              h('a', { href: '#/inspection/issues' }, t('dash.openIssues', { n: openIssues.length }))
            )
          );
      }
      grid.appendChild(card(App().inspectionTitle(), 'clipboard', '#/inspection', iBody));

      // 备份
      const last = d.meta.lastBackupAt ? PMUI.fmtDateTime(d.meta.lastBackupAt) : t('data.never');
      const need = App().store.needReminder();
      grid.appendChild(
        card(
          t('dash.backup'),
          'database',
          '#/settings/data',
          h(
            'div',
            null,
            h(
              'div',
              { class: 'kv' },
              h('span', { class: 'kv-k' }, t('data.lastBackup')),
              h('b', { class: 'kv-v' }, last)
            ),
            h(
              'p',
              { class: need ? 'alert-line' : 'muted small' },
              need ? PMUI.icon('alert') : null,
              t(need ? 'dash.backupNeeded' : 'dash.backupOk')
            ),
            PMUI.button(
              t('data.exportBackup'),
              { kind: need ? 'primary' : null, icon: 'download', size: 'sm' },
              function () {
                App().exportBackup();
                App().refresh();
              }
            )
          ),
          'card-backup'
        )
      );
      view.appendChild(grid);
    }
  };
})(window);
