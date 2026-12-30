/* 求解与结果页：求解设置与进度、方案切换与对比、排班日历（可点格子修改并实时校验）、统计、无解诊断、导出与打印 */
(function (root) {
  'use strict';
  const App = root.ShiftApp;
  const { h, icon, button, clear } = root.ShiftDom;
  const M = root.ShiftModel;
  const T = root.ShiftTime;
  const V = root.ShiftValidator;
  const Score = root.ShiftScore;
  const Desc = root.ShiftDescribe;
  const Prng = root.ShiftPrng;

  const t = (k, p) => App.t(k, p);
  const ui = () => App.ui;

  // ---------- 求解面板 ----------

  function solvePanel(p) {
    const run = App.state.run;
    const seedIn = h('input', {
      type: 'text',
      class: 'input input-seed',
      value: String(p.solver.seed),
      maxlength: 12,
      inputmode: 'numeric',
      'data-fk': 'solver.seed',
      'aria-label': t('solve.seed')
    });
    seedIn.addEventListener('change', () => {
      const v = seedIn.value.trim();
      if (!v) {
        seedIn.value = String(p.solver.seed);
        return;
      }
      App.update((q) => (q.solver.seed = /^\d{1,9}$/.test(v) ? Number(v) : v));
    });
    const panel = h(
      'section',
      { class: 'card solve-panel' },
      h(
        'div',
        { class: 'solve-row' },
        h(
          'div',
          { class: 'solve-fields' },
          ui().field(
            t('solve.seed'),
            h(
              'div',
              { class: 'input-group' },
              seedIn,
              button({
                icon: 'dice',
                kind: 'secondary',
                ariaLabel: t('solve.randomSeed'),
                disabled: !!run,
                onClick: () => App.update((q) => (q.solver.seed = Prng.randomSeed()))
              })
            ),
            t('solve.seedHint')
          ),
          ui().field(
            t('solve.timeLimit'),
            ui().select({
              value: p.solver.timeLimitSec,
              fk: 'solver.time',
              ariaLabel: t('solve.timeLimit'),
              disabled: !!run,
              options: [5, 10, 20, 30, 60, 120].map((s) => ({ value: s, label: t('solve.seconds', { n: s }) })),
              onChange: (v) => App.update((q) => (q.solver.timeLimitSec = Number(v)))
            })
          ),
          ui().field(
            t('solve.effort'),
            ui().select({
              value: p.solver.effort,
              fk: 'solver.effort',
              ariaLabel: t('solve.effort'),
              disabled: !!run,
              options: Object.keys(M.EFFORTS).map((k) => ({ value: k, label: t('solve.effort.' + k) })),
              onChange: (v) => App.update((q) => (q.solver.effort = v))
            })
          )
        ),
        h(
          'div',
          { class: 'solve-actions' },
          run
            ? button({
                label: run.stopping ? t('solve.stopping') : t('solve.stop'),
                icon: 'stop',
                kind: 'danger',
                disabled: !!run.stopping,
                attrs: { id: 'btn-stop' },
                onClick: App.stop
              })
            : button({
                label: t('solve.btn'),
                icon: 'play',
                kind: 'primary',
                cls: 'btn-lg',
                attrs: { id: 'btn-solve-main' },
                onClick: () => App.solve()
              })
        )
      ),
      h('div', { id: 'solve-progress', class: 'solve-progress', 'aria-live': 'polite' })
    );
    return panel;
  }

  function progressText(run) {
    const pr = run.progress || {};
    const secs = App.i18n.num((Date.now() - run.startedAt) / 1000, 1);
    let text;
    let pct = null;
    if (run.task === 'solve') {
      if (pr.phase === 'optimize') {
        pct = Math.round((pr.iter / Math.max(1, pr.iters)) * 100);
        text = t('progress.optimize', { pct });
      } else text = t('progress.search', { nodes: pr.nodes || 0, restarts: pr.restarts || 0 });
    } else {
      text = t('progress.diag.' + (pr.phase || 'checks'), { calls: pr.calls || 0 });
    }
    return { text, pct, secs };
  }

  function renderProgressInto(el) {
    clear(el);
    const run = App.state.run;
    if (!run) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const pt = progressText(run);
    const bar = h('div', {
      class: 'progress' + (pt.pct === null ? ' is-indeterminate' : ''),
      role: 'progressbar',
      'aria-label': pt.text,
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': pt.pct === null ? null : pt.pct
    });
    const fill = h('div', { class: 'progress-fill' });
    if (pt.pct !== null) fill.style.setProperty('width', pt.pct + '%');
    bar.appendChild(fill);
    el.appendChild(bar);
    el.appendChild(
      h(
        'div',
        { class: 'progress-meta' },
        h('span', { text: pt.text }),
        h('span', { class: 'muted', text: t('progress.elapsed', { s: pt.secs }) }),
        run.engine
          ? h('span', {
              class: 'badge badge-info',
              title: t('engine.' + run.engine + 'Hint'),
              text: t('engine.' + run.engine)
            })
          : null
      )
    );
  }

  function statusLine() {
    const ls = App.state.lastSolve;
    const plan = App.activePlan();
    if (App.state.run) return null;
    if (ls && ls.status === 'crash') {
      return h(
        'div',
        { class: 'state state-error', role: 'alert' },
        icon('alert', 28),
        h('h2', { text: t('err.solveCrash') }),
        h('p', { text: ls.error }),
        button({ label: t('common.retry'), icon: 'refresh', kind: 'primary', onClick: () => App.solve() })
      );
    }
    if (!plan) return null;
    const m = plan.meta;
    const notes = [];
    if (m.stoppedBy === 'time') notes.push(t('solve.stoppedByTime'));
    if (m.stoppedBy === 'user') notes.push(t('solve.stoppedByUser'));
    return h(
      'div',
      { class: 'status-line status-ok' },
      icon('check', 18),
      h(
        'span',
        null,
        t('solve.summary', {
          score: m.score,
          seconds: App.i18n.num((m.elapsedMs || 0) / 1000, 1),
          seed: m.seed,
          iterations: m.iterations,
          engine: t('engine.' + (m.engine || 'main'))
        })
      ),
      notes.length ? h('span', { class: 'muted small', text: notes.join(' ') }) : null
    );
  }

  // ---------- 诊断面板 ----------

  function suggestionItem(desc, s) {
    const effectCls = {
      feasible: 'badge-ok',
      stillInfeasible: 'badge-warn',
      unknown: 'badge-info',
      unverified: 'badge-info'
    }[s.effect || 'unverified'];
    return h(
      'li',
      { class: 'sugg' },
      icon('wand', 16),
      h(
        'div',
        { class: 'sugg-text' },
        h('span', { text: desc.suggestion(s) }),
        h('span', { class: 'badge ' + effectCls, text: desc.effect(s.effect) })
      ),
      button({
        label: t('diag.apply'),
        kind: s.effect === 'feasible' ? 'primary' : 'secondary',
        cls: 'btn-sm',
        disabled: !!App.state.run,
        attrs: { 'data-suggestion': '1' },
        onClick: () => App.applySuggestion(s)
      })
    );
  }

  function relatedList(desc, ids) {
    const lines = desc.groupsSummary(ids);
    return h(
      'details',
      { class: 'related' },
      h('summary', { text: t('diag.relatedN', { n: ids.length }) }),
      h(
        'ul',
        { class: 'related-list' },
        lines.map((l) =>
          h(
            'li',
            null,
            h('span', { class: 'chip chip-static chip-kind', text: t('kind.' + l.kind) }),
            h('span', { text: l.text })
          )
        )
      )
    );
  }

  function diagnosisPanel(p) {
    const dg = App.state.diagnosis;
    const ls = App.state.lastSolve;
    const running = App.state.run && App.state.run.task === 'diagnose';
    if (!dg && !running && !(ls && (ls.status === 'infeasible' || ls.status === 'unknown'))) return null;
    const desc = Desc.createDescriber(p, App.i18n);
    const body = [];
    const stale = dg && dg.fingerprint !== M.solveFingerprint(p);
    if (running) body.push(h('p', { class: 'muted', text: t('diag.running') }));
    else if (!dg) body.push(h('p', { class: 'muted', text: t('diag.notRun') }));
    else if (dg.error)
      body.push(
        h('div', { class: 'state state-error', role: 'alert' }, h('p', { text: t('err.diagCrash', { msg: dg.error }) }))
      );
    else {
      const r = dg.result;
      if (stale) body.push(h('p', { class: 'inline-alert' }, icon('info', 16), t('diag.stale')));
      if (r.timedOut)
        body.push(
          h('p', { class: 'inline-alert' }, icon('alert', 16), r.stopped ? t('diag.stoppedNote') : t('diag.timedOut'))
        );
      if (r.status === 'feasible') {
        body.push(
          h('p', { text: t('diag.status.feasible') }),
          button({
            label: t('diag.retryLonger'),
            kind: 'primary',
            icon: 'play',
            onClick: () => App.solve({ timeLimitMs: Math.min(600, p.solver.timeLimitSec * 3) * 1000 })
          })
        );
      } else if (r.status === 'unknown') {
        body.push(
          h('p', { text: t('diag.status.unknown') }),
          button({
            label: t('diag.retryLonger'),
            kind: 'primary',
            icon: 'play',
            onClick: () => App.solve({ timeLimitMs: Math.min(600, p.solver.timeLimitSec * 3) * 1000 })
          })
        );
      }
      (r.checks || []).forEach((c, i) => {
        body.push(
          h(
            'article',
            { class: 'diag-item' },
            h(
              'h3',
              { class: 'diag-title' },
              h('span', { class: 'diag-num', text: String(i + 1) }),
              h('span', { text: desc.check(c) })
            ),
            relatedList(desc, c.groups),
            c.suggestions && c.suggestions.length
              ? h(
                  'ul',
                  { class: 'sugg-list' },
                  c.suggestions.map((s) => suggestionItem(desc, s))
                )
              : null
          )
        );
      });
      if (r.mus) {
        body.push(
          h(
            'article',
            { class: 'diag-item' },
            h(
              'h3',
              { class: 'diag-title' },
              h('span', { class: 'diag-num', text: '!' }),
              h('span', { text: t('diag.musLead', { n: r.mus.groups.length }) })
            ),
            h('p', {
              class: 'muted small',
              text: r.mus.minimal === 'verified' ? t('diag.musVerified') : t('diag.musUnverified')
            }),
            relatedList(desc, r.mus.groups),
            r.mus.suggestions.length
              ? h(
                  'ul',
                  { class: 'sugg-list' },
                  r.mus.suggestions.map((s) => suggestionItem(desc, s))
                )
              : h('p', { class: 'muted', text: t('diag.noSuggestions') })
          )
        );
      }
      if (r.status === 'conflict')
        body.push(
          h('p', {
            class: 'muted small',
            text: t('diag.footer', {
              calls: r.oracleCalls,
              seconds: r.elapsedMs < 100 ? '< 0.1' : App.i18n.num(r.elapsedMs / 1000, 1)
            })
          })
        );
    }
    return h(
      'section',
      { class: 'card card-diag', 'aria-labelledby': 'diag-title' },
      h(
        'header',
        { class: 'card-head' },
        h(
          'div',
          null,
          h('h2', { class: 'card-title', id: 'diag-title' }, icon('alert', 20), h('span', { text: t('diag.title') })),
          h('p', { class: 'card-sub', text: t('diag.sub') })
        ),
        h(
          'div',
          { class: 'card-actions' },
          button({
            label: t('diag.rerun'),
            icon: 'refresh',
            kind: 'secondary',
            disabled: !!App.state.run,
            onClick: () => App.diagnose()
          })
        )
      ),
      h('div', { class: 'card-body' }, body)
    );
  }

  // ---------- 方案 ----------

  function planLabel(pl, i) {
    const d = pl.createdAt ? new Date(pl.createdAt) : null;
    const time =
      d && !Number.isNaN(d.getTime())
        ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
        : '';
    return t('plan.label', { n: i + 1, time, score: App.i18n.num(pl.meta.score, 1) });
  }

  function plansBar(p) {
    if (!p.plans.length) return null;
    const tabs = h(
      'div',
      { class: 'plan-tabs', role: 'tablist', 'aria-label': t('plan.tabs') },
      p.plans.map((pl, i) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: 'plan-tab' + (pl.id === p.activePlanId ? ' is-active' : ''),
            'aria-selected': pl.id === p.activePlanId ? 'true' : 'false',
            onClick: () =>
              App.update((q) => {
                q.activePlanId = pl.id;
              })
          },
          h('span', { text: planLabel(pl, i) }),
          i === 0 ? h('span', { class: 'badge badge-ok', text: t('plan.latest') }) : null,
          pl.edited ? h('span', { class: 'badge badge-info', text: t('plan.edited') }) : null
        )
      )
    );
    return h(
      'div',
      { class: 'plans-bar' },
      tabs,
      h(
        'div',
        { class: 'btn-row' },
        button({
          label: t('plan.compare'),
          icon: 'compare',
          kind: 'secondary',
          cls: 'btn-sm',
          disabled: p.plans.length < 2,
          onClick: compareDialog
        }),
        App.state.diffWith
          ? button({
              label: t('plan.clearDiff'),
              icon: 'eye',
              kind: 'ghost',
              cls: 'btn-sm',
              onClick: () => {
                App.state.diffWith = null;
                App.render();
              }
            })
          : null,
        button({
          label: t('plan.delete'),
          icon: 'trash',
          kind: 'ghost',
          cls: 'btn-sm btn-danger-ghost',
          onClick: async () => {
            const ok = await App.confirm({
              title: t('plan.delete'),
              message: t('plan.deleteConfirm'),
              confirmLabel: t('common.delete'),
              danger: true
            });
            if (!ok) return;
            App.undoable(t('plan.deleted'), (q) => {
              q.plans = q.plans.filter((x) => x.id !== q.activePlanId);
              q.activePlanId = q.plans.length ? q.plans[0].id : null;
            });
          }
        })
      )
    );
  }

  function planMetrics(p, plan) {
    const inst = M.compile(p, { ignoreLocks: true });
    const masks = App.masks(plan);
    const score = Score.evaluate(inst, masks, p.weights);
    const viol = V.validate(p, masks);
    return { masks, score, viol };
  }

  function compareDialog() {
    const p = App.state.project;
    let a = p.activePlanId;
    let b = (p.plans.find((x) => x.id !== a) || {}).id;
    const body = h('div');
    const draw = () => {
      clear(body);
      const opts = p.plans.map((pl, i) => ({ value: pl.id, label: planLabel(pl, i) }));
      const selA = ui().select({
        value: a,
        options: opts,
        ariaLabel: t('plan.planA'),
        onChange: (v) => {
          a = v;
          draw();
        }
      });
      const selB = ui().select({
        value: b,
        options: opts,
        ariaLabel: t('plan.planB'),
        onChange: (v) => {
          b = v;
          draw();
        }
      });
      body.appendChild(
        h('div', { class: 'form-grid' }, ui().field(t('plan.planA'), selA), ui().field(t('plan.planB'), selB))
      );
      const pa = p.plans.find((x) => x.id === a);
      const pb = p.plans.find((x) => x.id === b);
      if (!pa || !pb) return;
      const ma = planMetrics(p, pa);
      const mb = planMetrics(p, pb);
      let diff = 0;
      for (let i = 0; i < ma.masks.length; i++) if (ma.masks[i] !== mb.masks[i]) diff++;
      const rows = [[t('plan.metric.total'), ma.score.total, mb.score.total]];
      for (const k of Score.PARTS) rows.push([t('obj.' + k + '.title'), ma.score.parts[k].raw, mb.score.parts[k].raw]);
      const rg = (r) => r.min + ' – ' + r.max;
      rows.push([
        t('plan.metric.shiftRange'),
        rg(ma.score.parts.fairShifts.range),
        rg(mb.score.parts.fairShifts.range)
      ]);
      rows.push([
        t('plan.metric.nightRange'),
        rg(ma.score.parts.fairNights.range),
        rg(mb.score.parts.fairNights.range)
      ]);
      rows.push([t('plan.metric.violations'), ma.viol.length, mb.viol.length]);
      body.appendChild(
        h(
          'table',
          { class: 'table table-compact compare-table' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              h('th', { text: t('plan.metric.item') }),
              h('th', { text: t('plan.planA') }),
              h('th', { text: t('plan.planB') })
            )
          ),
          h(
            'tbody',
            null,
            rows.map((r) => {
              const better =
                typeof r[1] === 'number' && typeof r[2] === 'number' && r[1] !== r[2] ? (r[1] < r[2] ? 1 : 2) : 0;
              return h(
                'tr',
                null,
                h('th', { scope: 'row', text: r[0] }),
                h('td', { class: better === 1 ? 'is-better' : '', text: String(r[1]) }),
                h('td', { class: better === 2 ? 'is-better' : '', text: String(r[2]) })
              );
            })
          )
        )
      );
      body.appendChild(h('p', { class: 'summary-line', text: t('plan.diffCells', { n: diff }) }));
    };
    draw();
    App.modal({
      title: t('plan.compareTitle'),
      body,
      wide: true,
      actions: [
        { label: t('common.close') },
        {
          label: t('plan.highlight'),
          kind: 'primary',
          icon: 'eye',
          onClick: () => {
            if (a !== p.activePlanId) {
              App.state.project.activePlanId = a;
              App.save();
            }
            App.state.diffWith = b === a ? null : b;
            App.render();
          }
        }
      ]
    });
  }

  // ---------- 日历矩阵 ----------

  function cellEditor(anchor, pi, d) {
    const p = App.state.project;
    const per = p.people[pi];
    const date = T.addDays(p.period.start, d);
    const masks = App.masks();
    const m = masks[pi * p.period.days + d];
    const key = per.id + '|' + date;
    const locked = key in p.locks;
    const multi = !p.rules.maxPerDay.on || p.rules.maxPerDay.value > 1;
    const viol = V.validate(p, masks).filter((v) => v.cells.some((c) => c[0] === pi && c[1] === d));
    const desc = Desc.createDescriber(p, App.i18n);
    const content = h('div', { class: 'cell-editor' });
    content.appendChild(
      h(
        'div',
        { class: 'cell-editor-head' },
        h('strong', { text: per.name }),
        h('span', { class: 'muted', text: App.i18n.fmtDate(date, 'week') })
      )
    );
    if (p.rules.leave.on && per.leave.includes(date))
      content.appendChild(h('p', { class: 'inline-alert', text: t('edit.onLeave') }));
    const choose = (ids) => {
      App.closePopover();
      App.setCell(pi, d, ids, true);
      const again = document.querySelector('.cell[data-p="' + pi + '"][data-d="' + d + '"]');
      if (again) again.focus();
    };
    if (!multi) {
      const list = h('div', { class: 'cell-options', role: 'menu', 'aria-label': t('edit.choose') });
      const opt = (ids, label, sub, color) => {
        const on = M.sortShiftIds(ids, p.shifts).join('+') === M.maskToIds(p, m);
        const b = h(
          'button',
          {
            type: 'button',
            role: 'menuitemradio',
            'aria-checked': on ? 'true' : 'false',
            class: 'cell-option' + (on ? ' is-on' : ''),
            onClick: () => choose(ids)
          },
          h('span', { class: 'shift-dot' + (color ? '' : ' is-off'), style: color ? { '--c': color } : null }),
          h('span', { class: 'opt-name', text: label }),
          sub ? h('span', { class: 'muted small', text: sub }) : null
        );
        list.appendChild(b);
      };
      opt([], t('cell.off'), '', null);
      p.shifts.forEach((s) => opt([s.id], s.name, s.start + '–' + s.end, s.color));
      list.addEventListener('keydown', (e) => {
        const items = [...list.querySelectorAll('.cell-option')];
        const i = items.indexOf(document.activeElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length];
          n.focus();
        }
      });
      content.appendChild(list);
    } else {
      const boxes = p.shifts.map((s, i) => {
        const c = h('input', { type: 'checkbox', class: 'check', checked: !!(m & (1 << i)), value: s.id });
        return h(
          'label',
          { class: 'check-label cell-option' },
          c,
          h('span', { class: 'shift-dot', style: { '--c': s.color } }),
          h('span', { text: s.name + ' ' + s.start + '–' + s.end })
        );
      });
      content.appendChild(h('div', { class: 'cell-options' }, boxes));
      content.appendChild(
        button({
          label: t('common.ok'),
          kind: 'primary',
          cls: 'btn-sm',
          onClick: () =>
            choose(
              boxes
                .map((b) => b.querySelector('input'))
                .filter((x) => x.checked)
                .map((x) => x.value)
            )
        })
      );
    }
    content.appendChild(
      h(
        'div',
        { class: 'cell-editor-foot' },
        locked
          ? button({
              label: t('edit.unlock'),
              icon: 'unlock',
              kind: 'ghost',
              cls: 'btn-sm',
              onClick: () => {
                App.closePopover();
                App.toggleLock(pi, d);
              }
            })
          : button({
              label: t('edit.lock'),
              icon: 'lock',
              kind: 'ghost',
              cls: 'btn-sm',
              onClick: () => {
                App.closePopover();
                App.toggleLock(pi, d);
              }
            }),
        h('span', { class: 'muted small', text: t('edit.autoLock') })
      )
    );
    if (viol.length)
      content.appendChild(
        h(
          'ul',
          { class: 'cell-viol' },
          viol.map((v) => h('li', { text: desc.violation(v) }))
        )
      );
    App.popover(anchor, content, { label: per.name + ' ' + App.i18n.fmtDate(date, 'week') });
  }

  function matrix(p, plan, masks, violations) {
    const dates = T.periodDates(p.period.start, p.period.days);
    const D = dates.length;
    const S = p.shifts.length;
    const inst = M.compile(p, { ignoreLocks: true });
    const stats = Score.statistics(p, inst, masks);
    const badCells = V.cellSet(violations);
    const badPeople = V.personSet(violations);
    const badGroups = V.groupSet(violations);
    const diffPlan = App.state.diffWith ? p.plans.find((x) => x.id === App.state.diffWith) : null;
    const diffMasks = diffPlan ? App.masks(diffPlan) : null;
    const desc = Desc.createDescriber(p, App.i18n);

    const headRow = h('tr', null, h('th', { scope: 'col', class: 'sticky-col corner', text: t('matrix.person') }));
    dates.forEach((d, i) => {
      const ty = M.DAY_TYPES[inst.dayType[i]];
      headRow.appendChild(
        h(
          'th',
          { scope: 'col', class: 'day-head is-' + ty, title: App.i18n.fmtDate(d, 'week') + ' · ' + t('dayType.' + ty) },
          h('span', { class: 'dnum', text: App.i18n.fmtDate(d, 'day') }),
          h('span', { class: 'wd', text: App.i18n.weekday(T.weekday(d)) })
        )
      );
    });
    ['total', 'nights', 'hours'].forEach((k) =>
      headRow.appendChild(
        h('th', { scope: 'col', class: 'sum-head', title: t('matrix.' + k + 'Long'), text: t('matrix.' + k) })
      )
    );

    const tbody = h('tbody');
    p.people.forEach((per, pi) => {
      const st = stats.people[pi];
      const tr = h(
        'tr',
        null,
        h(
          'th',
          { scope: 'row', class: 'sticky-col person' + (badPeople.has(per.id) ? ' is-bad' : '') },
          h('span', { class: 'pname', text: per.name }),
          per.skills.length
            ? h('span', { class: 'pskills', text: per.skills.map((k) => desc.skillName(k)).join(' · ') })
            : null
        )
      );
      for (let d = 0; d < D; d++) {
        const m = masks[pi * D + d];
        const date = dates[d];
        const ids = [];
        for (let s = 0; s < S; s++) if (m & (1 << s)) ids.push(s);
        const onLeave = p.rules.leave.on && per.leave.includes(date);
        const locked = per.id + '|' + date in p.locks;
        const cls = ['cell'];
        if (!ids.length) cls.push(onLeave ? 'is-leave' : 'is-off');
        if (locked) cls.push('is-locked');
        if (badCells.has(pi + ',' + d)) cls.push('is-bad');
        if (diffMasks && diffMasks[pi * D + d] !== m) cls.push('is-diff');
        const label =
          per.name +
          ' ' +
          App.i18n.fmtDate(date, 'week') +
          ': ' +
          (ids.length ? ids.map((s) => p.shifts[s].name).join(' + ') : onLeave ? t('cell.leave') : t('cell.off')) +
          (locked ? ' · ' + t('edit.locked') : '') +
          (badCells.has(pi + ',' + d) ? ' · ' + t('matrix.violation') : '');
        const btn = h('button', {
          type: 'button',
          class: cls.join(' '),
          'data-p': String(pi),
          'data-d': String(d),
          'aria-label': label,
          title: label
        });
        if (ids.length) {
          btn.style.setProperty('--c', p.shifts[ids[0]].color);
          btn.appendChild(h('span', { class: 'code', text: ids.map((s) => p.shifts[s].code).join('+') }));
        } else btn.appendChild(h('span', { class: 'code', text: onLeave ? t('cell.leaveShort') : '' }));
        if (locked) btn.appendChild(icon('lock', 10));
        tr.appendChild(h('td', { class: 'is-' + M.DAY_TYPES[inst.dayType[d]] }, btn));
      }
      tr.appendChild(h('td', { class: 'num sum', text: String(st.total) }));
      tr.appendChild(h('td', { class: 'num sum', text: String(st.nights) }));
      tr.appendChild(h('td', { class: 'num sum', text: App.i18n.num(st.hours, 1) }));
      tbody.appendChild(tr);
    });
    const tfoot = h('tfoot');
    p.shifts.forEach((s, si) => {
      const tr = h(
        'tr',
        null,
        h(
          'th',
          { scope: 'row', class: 'sticky-col' },
          h('span', { class: 'shift-dot', style: { '--c': s.color } }),
          s.name
        )
      );
      for (let d = 0; d < D; d++) {
        const cv = stats.coverage[d][si];
        const bad = badGroups.has(d + ',' + si);
        tr.appendChild(
          h('td', {
            class: 'cov' + (bad ? ' is-bad' : cv.need ? ' is-ok' : ''),
            title: t('matrix.covTitle', { count: cv.count, need: cv.need }),
            text: cv.need || cv.count ? cv.count + '/' + cv.need : '·'
          })
        );
      }
      tr.appendChild(h('td', { colspan: 3 }));
      tfoot.appendChild(tr);
    });
    const table = h('table', { class: 'matrix' }, h('thead', null, headRow), tbody, tfoot);
    table.addEventListener('click', (e) => {
      const b = e.target.closest('.cell');
      if (!b) return;
      cellEditor(b, Number(b.dataset.p), Number(b.dataset.d));
    });
    table.addEventListener('keydown', (e) => {
      const b = e.target.closest && e.target.closest('.cell');
      if (!b) return;
      const moves = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
      const mv = moves[e.key];
      if (!mv) return;
      e.preventDefault();
      const np = Number(b.dataset.p) + mv[0];
      const nd = Number(b.dataset.d) + mv[1];
      const n = table.querySelector('.cell[data-p="' + np + '"][data-d="' + nd + '"]');
      if (n) n.focus();
    });
    return h(
      'div',
      {
        class: 'matrix-wrap',
        role: 'region',
        tabindex: '0',
        'aria-label': t('matrix.region'),
        'data-scroll-key': 'matrix'
      },
      table
    );
  }

  function legend(p) {
    return h(
      'div',
      { class: 'legend legend-shifts' },
      p.shifts.map((s) =>
        h(
          'span',
          { class: 'legend-item' },
          h('span', { class: 'legend-code', style: { '--c': s.color }, text: s.code }),
          s.name + ' ' + s.start + '–' + s.end
        )
      ),
      h(
        'span',
        { class: 'legend-item' },
        h('span', { class: 'legend-code is-leave', text: t('cell.leaveShort') }),
        t('cell.leave')
      ),
      h('span', { class: 'legend-item' }, icon('lock', 12), t('edit.locked')),
      h('span', { class: 'legend-item' }, h('span', { class: 'legend-code is-bad' }), t('matrix.violation'))
    );
  }

  function violationsPanel(p, violations) {
    if (!violations.length)
      return h(
        'div',
        { class: 'status-line status-ok', role: 'status' },
        icon('check', 18),
        h('span', { text: t('viol.none') })
      );
    const desc = Desc.createDescriber(p, App.i18n);
    const shown = violations.slice(0, 100);
    return h(
      'div',
      { class: 'viol-panel', role: 'alert' },
      h(
        'div',
        { class: 'viol-head' },
        icon('alert', 18),
        h('strong', { text: t('viol.count', { n: violations.length }) }),
        h('span', { class: 'muted small', text: t('viol.hint') })
      ),
      h(
        'ul',
        { class: 'viol-list' },
        shown.map((v) =>
          h(
            'li',
            null,
            h('span', { class: 'chip chip-static chip-kind', text: t('rule.' + v.rule) }),
            h('span', { text: desc.violation(v) }),
            v.cells.length
              ? button({
                  label: t('viol.locate'),
                  kind: 'link',
                  cls: 'btn-sm',
                  onClick: () => {
                    const c = v.cells[0];
                    const el = document.querySelector('.cell[data-p="' + c[0] + '"][data-d="' + c[1] + '"]');
                    if (el) {
                      el.scrollIntoView({
                        block: 'center',
                        inline: 'center',
                        behavior: root.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
                      });
                      el.focus({ preventScroll: true });
                    }
                  }
                })
              : null
          )
        )
      ),
      violations.length > shown.length
        ? h('p', { class: 'muted small', text: t('viol.more', { n: violations.length - shown.length }) })
        : null
    );
  }

  // ---------- 统计 ----------

  function statsCard(p, masks) {
    const inst = M.compile(p, { ignoreLocks: true });
    const stats = Score.statistics(p, inst, masks);
    const score = Score.evaluate(inst, masks, p.weights);
    const tab = App.state.statsTab || 'people';
    const tabs = ['people', 'coverage', 'score'];
    const tabBar = h(
      'div',
      { class: 'tabs', role: 'tablist', 'aria-label': t('stats.tabs') },
      tabs.map((k) =>
        h('button', {
          type: 'button',
          role: 'tab',
          class: 'tab' + (tab === k ? ' is-active' : ''),
          'aria-selected': tab === k ? 'true' : 'false',
          'aria-controls': 'stats-panel',
          text: t('stats.tab.' + k),
          onClick: () => {
            App.state.statsTab = k;
            App.render();
          }
        })
      )
    );
    let content;
    if (tab === 'people') {
      const head = h(
        'tr',
        null,
        h('th', { scope: 'col', text: t('matrix.person') }),
        p.shifts.map((s) =>
          h('th', { scope: 'col' }, h('span', { class: 'shift-dot', style: { '--c': s.color } }), s.name)
        ),
        ['total', 'nights', 'weekends', 'hours', 'workDays', 'prefs'].map((k) =>
          h('th', { scope: 'col', text: t('stats.' + k) })
        )
      );
      content = h(
        'table',
        { class: 'table table-compact stats-table' },
        h('thead', null, head),
        h(
          'tbody',
          null,
          stats.people.map((st) =>
            h(
              'tr',
              null,
              h('th', { scope: 'row', text: st.name }),
              st.byShift.map((n) => h('td', { class: 'num', text: String(n) })),
              h('td', { class: 'num strong', text: String(st.total) }),
              h('td', { class: 'num', text: String(st.nights) }),
              h('td', { class: 'num', text: String(st.weekends) }),
              h('td', { class: 'num', text: App.i18n.num(st.hours, 1) }),
              h('td', { class: 'num', text: String(st.workDays) }),
              h('td', {
                class: 'num',
                text: st.prefTotal
                  ? Math.round((st.prefOk / st.prefTotal) * 100) + '% (' + st.prefOk + '/' + st.prefTotal + ')'
                  : '—'
              })
            )
          )
        )
      );
    } else if (tab === 'coverage') {
      const dates = inst.dates;
      content = h(
        'table',
        { class: 'table table-compact stats-table' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', { scope: 'col', text: t('stats.date') }),
            p.shifts.map((s) => h('th', { scope: 'col', text: s.name })),
            h('th', { scope: 'col', text: t('stats.skillOk') })
          )
        ),
        h(
          'tbody',
          null,
          dates.map((d, i) =>
            h(
              'tr',
              { class: 'is-' + M.DAY_TYPES[inst.dayType[i]] },
              h('th', { scope: 'row', text: App.i18n.fmtDate(d, 'week') }),
              p.shifts.map((s, si) => {
                const cv = stats.coverage[i][si];
                const bad = cv.count < cv.need || (p.rules.noOverstaff.on && cv.count > cv.need);
                return h('td', { class: 'num' + (bad ? ' is-bad' : ''), text: cv.count + ' / ' + cv.need });
              }),
              h('td', {
                class: 'num',
                text: (() => {
                  let need = 0;
                  let ok = 0;
                  p.shifts.forEach((s) => {
                    for (const req of M.skillReqsFor(p, d, s.id)) {
                      need++;
                      const have = p.people.filter(
                        (per, pi) =>
                          masks[pi * inst.D + i] & (1 << inst.shiftIndex.get(s.id)) && per.skills.includes(req.skillId)
                      ).length;
                      if (have >= req.min) ok++;
                    }
                  });
                  return need ? ok + ' / ' + need : '—';
                })()
              })
            )
          )
        )
      );
    } else {
      content = h(
        'div',
        null,
        h('p', { class: 'summary-line', text: t('stats.scoreLead', { total: score.total }) }),
        h(
          'table',
          { class: 'table table-compact stats-table' },
          h(
            'thead',
            null,
            h(
              'tr',
              null,
              ['item', 'raw', 'weight', 'weighted', 'detail'].map((k) =>
                h('th', { scope: 'col', text: t('stats.score.' + k) })
              )
            )
          ),
          h(
            'tbody',
            null,
            Score.PARTS.map((k) => {
              const part = score.parts[k];
              let detail = t('obj.' + k + '.desc');
              if (part.range) detail = t('stats.rangeDetail', { min: part.range.min, max: part.range.max });
              if (k === 'preferences') detail = t('stats.prefDetail', { ok: part.items - part.raw, total: part.items });
              return h(
                'tr',
                null,
                h('th', { scope: 'row', text: t('obj.' + k + '.title') }),
                h('td', { class: 'num', text: App.i18n.num(part.raw, 2) }),
                h('td', { class: 'num', text: String(part.weight) }),
                h('td', { class: 'num strong', text: App.i18n.num(part.weighted, 2) }),
                h('td', { class: 'muted small', text: detail })
              );
            })
          )
        )
      );
    }
    return h(
      'section',
      { class: 'card' },
      h('header', { class: 'card-head' }, h('h2', { class: 'card-title', text: t('stats.title') }), tabBar),
      h(
        'div',
        { class: 'card-body', id: 'stats-panel', role: 'tabpanel' },
        h('div', { class: 'table-wrap', 'data-scroll-key': 'stats' }, content)
      )
    );
  }

  // ---------- 打印 ----------

  App.buildPrintView = function () {
    const p = App.state.project;
    const plan = App.activePlan();
    const pr = document.getElementById('print-root');
    clear(pr);
    if (!plan) return false;
    const masks = App.masks(plan);
    const dates = T.periodDates(p.period.start, p.period.days);
    const inst = M.compile(p, { ignoreLocks: true });
    const stats = Score.statistics(p, inst, masks);
    const D = dates.length;
    pr.appendChild(
      h('h1', { class: 'print-title', text: [p.meta.org, p.meta.name].filter(Boolean).join(' · ') || t('app.title') })
    );
    pr.appendChild(
      h('p', {
        class: 'print-sub',
        text: t('print.sub', {
          from: App.i18n.fmtDate(dates[0], 'long'),
          to: App.i18n.fmtDate(dates[D - 1], 'long'),
          people: p.people.length
        })
      })
    );
    const head = h('tr', null, h('th', { text: t('matrix.person') }));
    dates.forEach((d, i) =>
      head.appendChild(
        h(
          'th',
          { class: 'is-' + M.DAY_TYPES[inst.dayType[i]] },
          h('div', { text: App.i18n.fmtDate(d, 'day') }),
          h('div', { class: 'wd', text: App.i18n.weekday(T.weekday(d)) })
        )
      )
    );
    head.appendChild(h('th', { text: t('matrix.total') }));
    head.appendChild(h('th', { text: t('matrix.nights') }));
    const body = h('tbody');
    p.people.forEach((per, pi) => {
      const tr = h('tr', null, h('th', { text: per.name }));
      for (let d = 0; d < D; d++) {
        const m = masks[pi * D + d];
        const ids = p.shifts.filter((s, i) => m & (1 << i));
        const td = h('td', { class: 'is-' + M.DAY_TYPES[inst.dayType[d]] + (ids.length ? ' has-shift' : '') });
        if (ids.length) {
          td.style.setProperty('--c', ids[0].color);
          td.textContent = ids.map((s) => s.code).join('+');
        } else td.textContent = p.rules.leave.on && per.leave.includes(dates[d]) ? t('cell.leaveShort') : '';
        tr.appendChild(td);
      }
      tr.appendChild(h('td', { class: 'num', text: String(stats.people[pi].total) }));
      tr.appendChild(h('td', { class: 'num', text: String(stats.people[pi].nights) }));
      body.appendChild(tr);
    });
    pr.appendChild(h('table', { class: 'print-matrix' }, h('thead', null, head), body));
    pr.appendChild(
      h('p', {
        class: 'print-legend',
        text:
          p.shifts.map((s) => s.code + ' = ' + s.name + ' ' + s.start + '–' + s.end).join('　') +
          '　' +
          t('cell.leaveShort') +
          ' = ' +
          t('cell.leave')
      })
    );
    const st = h('table', { class: 'print-stats' });
    st.appendChild(
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', { text: t('matrix.person') }),
          p.shifts.map((s) => h('th', { text: s.name })),
          ['total', 'nights', 'weekends', 'hours'].map((k) => h('th', { text: t('stats.' + k) }))
        )
      )
    );
    st.appendChild(
      h(
        'tbody',
        null,
        stats.people.map((x) =>
          h(
            'tr',
            null,
            h('th', { text: x.name }),
            x.byShift.map((n) => h('td', { text: String(n) })),
            h('td', { text: String(x.total) }),
            h('td', { text: String(x.nights) }),
            h('td', { text: String(x.weekends) }),
            h('td', { text: App.i18n.num(x.hours, 1) })
          )
        )
      )
    );
    pr.appendChild(h('div', { class: 'print-page-break' }, h('h2', { text: t('stats.title') }), st));
    pr.appendChild(
      h('p', { class: 'print-foot', text: t('print.foot', { time: new Date().toLocaleString(App.i18n.lang) }) })
    );
    return true;
  };

  App.print = function () {
    if (!App.buildPrintView()) return;
    root.print();
  };

  // ---------- 页面 ----------

  App.views.results = {
    render(main) {
      const p = App.state.project;
      const sec = ui().page('results.title', 'results.lead');
      sec.appendChild(solvePanel(p));
      const status = statusLine();
      if (status) sec.appendChild(status);
      const dp = diagnosisPanel(p);
      if (dp) sec.appendChild(dp);
      const plan = App.activePlan();
      if (!plan) {
        if (!dp && !App.state.run) {
          sec.appendChild(
            ui().card(
              null,
              ui().emptyState({
                icon: 'table',
                title: t('results.emptyTitle'),
                text: p.people.length ? t('results.emptyText') : t('results.emptyNoPeople'),
                actions: p.people.length
                  ? [button({ label: t('solve.btn'), icon: 'play', kind: 'primary', onClick: () => App.solve() })]
                  : [
                      button({
                        label: t('people.add'),
                        icon: 'plus',
                        kind: 'primary',
                        onClick: () => App.go('people')
                      }),
                      button({ label: t('data.loadSample'), kind: 'secondary', onClick: () => App.go('data') })
                    ]
              })
            )
          );
        }
        main.appendChild(sec);
        App.views.results.renderProgress();
        return;
      }
      const masks = App.masks(plan);
      const violations = V.validate(p, masks);
      const lockCount = Object.keys(p.locks).length;
      const resultCard = h(
        'section',
        { class: 'card card-result' },
        h(
          'header',
          { class: 'card-head' },
          h(
            'div',
            null,
            h('h2', { class: 'card-title', text: t('results.scheduleTitle') }),
            h('p', { class: 'card-sub', text: t('results.scheduleSub') })
          ),
          h(
            'div',
            { class: 'card-actions export-actions' },
            button({
              label: t('export.xlsx'),
              icon: 'sheet',
              kind: 'secondary',
              cls: 'btn-sm',
              attrs: { id: 'btn-export-xlsx' },
              onClick: App.exportXlsx
            }),
            button({
              label: t('export.csv'),
              icon: 'file',
              kind: 'secondary',
              cls: 'btn-sm',
              attrs: { id: 'btn-export-csv' },
              onClick: App.exportCsv
            }),
            button({
              label: t('export.print'),
              icon: 'printer',
              kind: 'secondary',
              cls: 'btn-sm',
              attrs: { id: 'btn-print' },
              onClick: App.print
            }),
            button({ label: t('export.json'), icon: 'download', kind: 'ghost', cls: 'btn-sm', onClick: App.exportJson })
          )
        ),
        h(
          'div',
          { class: 'card-body' },
          plansBar(p),
          App.isStale(plan)
            ? h(
                'p',
                { class: 'inline-alert', role: 'status' },
                icon('info', 16),
                h('span', { text: t('results.stale') }),
                button({ label: t('results.resolve'), kind: 'link', cls: 'btn-sm', onClick: () => App.solve() })
              )
            : null,
          violationsPanel(p, violations),
          h(
            'div',
            { class: 'matrix-toolbar' },
            legend(p),
            lockCount
              ? button({
                  label: t('edit.clearLocks', { n: lockCount }),
                  icon: 'unlock',
                  kind: 'ghost',
                  cls: 'btn-sm',
                  onClick: () => App.undoable(t('edit.locksCleared'), (q) => (q.locks = {}))
                })
              : null,
            lockCount
              ? button({
                  label: t('edit.resolveKeep'),
                  icon: 'play',
                  kind: 'secondary',
                  cls: 'btn-sm',
                  onClick: () => App.solve()
                })
              : null
          ),
          matrix(p, plan, masks, violations)
        )
      );
      sec.appendChild(resultCard);
      sec.appendChild(statsCard(p, masks));
      main.appendChild(sec);
      App.views.results.renderProgress();
    },
    renderProgress() {
      const el = document.getElementById('solve-progress');
      if (el) renderProgressInto(el);
      const stopBtn = document.getElementById('btn-stop');
      if (stopBtn && App.state.run && App.state.run.stopping) {
        stopBtn.disabled = true;
        const span = stopBtn.querySelector('span');
        if (span) span.textContent = t('solve.stopping');
      }
    }
  };
})(window);
