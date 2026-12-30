/**
 * 统计页：日期范围、按天 / 按周、指标卡、SVG 图表（可导出 PNG）、数据表格（可导出 CSV / Excel）。
 * 统计口径见 js/core/stats.js 文件头和 docs/design.md。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const F = root.PatrolFmt;
  const U = root.PatrolUtil;
  const T = root.PatrolTickets;
  const Stats = root.PatrolStats;
  const Charts = root.PatrolCharts;
  const Exp = root.PatrolExport;
  const { html, icon } = UI;
  const t = (k, p) => App.t(k, p);

  const state = { preset: '30d', from: null, to: null, granularity: 'day', tableMode: new Set() };
  let current = null;
  let onResize = null;

  function ensureRange() {
    if (!state.from || !state.to || state.preset !== 'custom') {
      const r = Stats.presetRange(state.preset === 'custom' ? '30d' : state.preset, Date.now());
      if (state.preset !== 'custom' || !state.from) {
        state.from = r.from;
        state.to = r.to;
      }
    }
  }

  function bucketLabel(key) {
    return state.granularity === 'week' ? t('stats.weekOf', { d: U.formatMonthDay(key) }) : U.formatMonthDay(key);
  }

  const CHARTS = [
    { id: 'completion', table: 'patrol', wide: true },
    { id: 'outcomes', table: 'patrol', wide: true },
    { id: 'byPoint', table: 'byPoint' },
    { id: 'byItem', table: 'byItem' },
    { id: 'byArea', table: 'byArea' },
    { id: 'heatmap', table: 'heatmap' },
    { id: 'ticketTrend', table: 'ticketTrend', wide: true },
    { id: 'ticketPriority', table: 'ticketPriority' }
  ];

  /** 把统计结果整理成表格（图表的数据视图 + 明细） */
  function buildTables(st, data) {
    const p = st.patrol;
    const a = st.abnormal;
    const k = st.tickets;
    const period = state.granularity === 'week' ? t('stats.colWeek') : t('stats.colDate');
    const tables = {};
    tables.patrol = {
      id: 'patrol',
      title: t('stats.tablePatrol'),
      columns: [
        { key: 'period', label: period },
        { key: 'planned', label: t('stats.colPlanned'), type: 'number' },
        { key: 'decided', label: t('stats.colDecided'), type: 'number' },
        { key: 'done', label: t('task.status.done'), type: 'number' },
        { key: 'late', label: t('task.status.late'), type: 'number' },
        { key: 'missed', label: t('task.status.missed'), type: 'number' },
        { key: 'plannedPoints', label: t('stats.colPlannedPoints'), type: 'number' },
        { key: 'checkedPoints', label: t('stats.colCheckedPoints'), type: 'number' },
        { key: 'completionRate', label: t('stats.colCompletion'), type: 'percent' },
        { key: 'onTimeRate', label: t('stats.colOnTime'), type: 'percent' }
      ],
      rows: p.rows.map((r) => Object.assign({ period: state.granularity === 'week' ? r.key + ' ~' : r.key }, r))
    };
    const pointCols = [
      { key: 'label', label: t('stats.colPoint') },
      { key: 'code', label: t('stats.colCode') },
      { key: 'area', label: t('stats.colArea') },
      { key: 'count', label: t('stats.colAbnormal'), type: 'number' }
    ];
    tables.byPoint = { id: 'byPoint', title: t('stats.tableByPoint'), columns: pointCols, rows: a.byPoint };
    tables.byItem = {
      id: 'byItem',
      title: t('stats.tableByItem'),
      columns: [
        { key: 'label', label: t('stats.colItem') },
        { key: 'count', label: t('stats.colAbnormal'), type: 'number' }
      ],
      rows: a.byItem
    };
    const areaTotal = a.byArea.reduce((s, x) => s + x.count, 0);
    tables.byArea = {
      id: 'byArea',
      title: t('stats.tableByArea'),
      columns: [
        { key: 'label', label: t('stats.colArea') },
        { key: 'count', label: t('stats.colAbnormal'), type: 'number' },
        { key: 'share', label: t('stats.colShare'), type: 'percent' }
      ],
      rows: a.byArea.map((x) => ({
        label: x.label || t('stats.noArea'),
        count: x.count,
        share: areaTotal ? x.count / areaTotal : null
      }))
    };
    const hourCols = [{ key: 'day', label: t('stats.colWeekday') }];
    for (let h = 0; h < 24; h++) hourCols.push({ key: 'h' + h, label: h + ':00', type: 'number' });
    tables.heatmap = {
      id: 'heatmap',
      title: t('stats.tableHeatmap'),
      columns: hourCols,
      rows: a.heatmap.values.map((row, i) => {
        const r = { day: t('weekday.' + (i + 1)) };
        row.forEach((v, h) => (r['h' + h] = v));
        return r;
      })
    };
    tables.ticketTrend = {
      id: 'ticketTrend',
      title: t('stats.tableTicketTrend'),
      columns: [
        { key: 'period', label: period },
        { key: 'created', label: t('stats.colCreated'), type: 'number' },
        { key: 'closed', label: t('stats.colClosed'), type: 'number' }
      ],
      rows: k.series.map((r) => ({ period: r.key, created: r.created, closed: r.closed }))
    };
    const priTotal = k.byPriority.reduce((s, x) => s + x.count, 0);
    tables.ticketPriority = {
      id: 'ticketPriority',
      title: t('stats.tableTicketPriority'),
      columns: [
        { key: 'label', label: t('ticket.fieldPriority') },
        { key: 'count', label: t('stats.colCount'), type: 'number' },
        { key: 'share', label: t('stats.colShare'), type: 'percent' }
      ],
      rows: k.byPriority
        .slice()
        .reverse()
        .map((x) => ({ label: F.priority(x.key), count: x.count, share: priTotal ? x.count / priTotal : null }))
    };
    // 明细：异常检查项
    const runs = U.indexById(data.runs);
    const tks = U.indexById(data.tickets);
    const start = U.startOfDay(state.from);
    const end = U.endOfDay(state.to);
    const abnormalRows = [];
    for (const c of data.checkins) {
      if (c.checkedAt < start || c.checkedAt >= end) continue;
      for (const r of c.results) {
        if (r.status !== 'abnormal') continue;
        const run = runs.get(c.runId);
        const tk = r.ticketId && tks.get(r.ticketId);
        abnormalRows.push({
          time: F.dateTime(c.checkedAt),
          ts: c.checkedAt,
          route: run ? run.routeName : '',
          person: run ? run.personName : '',
          point: c.pointName,
          code: c.pointCode,
          area: c.areaName,
          item: r.itemName,
          note: r.note,
          photos: (r.photoIds || []).length,
          ticket: tk ? tk.no : ''
        });
      }
    }
    abnormalRows.sort((x, y) => y.ts - x.ts);
    tables.abnormalList = {
      id: 'abnormalList',
      title: t('stats.tableAbnormalList'),
      columns: [
        { key: 'time', label: t('stats.colTime') },
        { key: 'route', label: t('stats.colRoute') },
        { key: 'person', label: t('stats.colPerson') },
        { key: 'area', label: t('stats.colArea') },
        { key: 'point', label: t('stats.colPoint') },
        { key: 'code', label: t('stats.colCode') },
        { key: 'item', label: t('stats.colItem') },
        { key: 'note', label: t('stats.colNote') },
        { key: 'photos', label: t('stats.colPhotos'), type: 'number' },
        { key: 'ticket', label: t('stats.colTicketNo') }
      ],
      rows: abnormalRows
    };
    // 明细：范围内新增的工单
    const now = Date.now();
    tables.ticketList = {
      id: 'ticketList',
      title: t('stats.tableTicketList'),
      columns: [
        { key: 'no', label: t('stats.colTicketNo') },
        { key: 'title', label: t('ticket.fieldTitle') },
        { key: 'status', label: t('stats.colStatus') },
        { key: 'priority', label: t('ticket.fieldPriority') },
        { key: 'location', label: t('ticket.fieldLocation') },
        { key: 'assignee', label: t('ticket.fieldAssignee') },
        { key: 'created', label: t('ticket.createdAt') },
        { key: 'createdBy', label: t('stats.colCreatedBy') },
        { key: 'due', label: t('ticket.fieldDue') },
        { key: 'closed', label: t('ticket.closedAt') },
        { key: 'hours', label: t('stats.colHandleHours'), type: 'hours' },
        { key: 'overdue', label: t('stats.colOverdue') }
      ],
      rows: data.tickets
        .filter((x) => x.createdAt >= start && x.createdAt < end)
        .sort((x, y) => y.createdAt - x.createdAt)
        .map((x) => ({
          no: x.no,
          title: x.title,
          status: F.ticketStatus(x.status),
          priority: F.priority(x.priority),
          location: x.location,
          assignee: x.assignee,
          created: F.dateTime(x.createdAt),
          createdBy: x.createdBy,
          due: x.dueAt ? F.dateTime(x.dueAt) : '',
          closed: x.closedAt ? F.dateTime(x.closedAt) : '',
          hours: x.closedAt ? (x.closedAt - x.createdAt) / 3600000 : null,
          overdue: T.isOverdue(x, now) ? t('common.yes') : t('common.no')
        }))
    };
    return tables;
  }

  function kpis(st) {
    const p = st.patrol.total;
    const a = st.abnormal;
    const k = st.tickets;
    const card = (label, value, sub, kind) =>
      html`<div class="kpi kpi-${kind || 'plain'}">
        <span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong>${
          sub ? html`<span class="kpi-sub">${sub}</span>` : ''
        }
      </div>`;
    const rateKind = (r) => (r == null ? 'plain' : r >= 0.95 ? 'ok' : r >= 0.85 ? 'warn' : 'danger');
    return html`<div class="kpi-grid">
      ${card(t('stats.kpiCompletion'), F.percent(p.completionRate, 1), t('stats.kpiCompletionSub', { a: p.checkedPoints, b: p.plannedPoints }), rateKind(p.completionRate))}
      ${card(t('stats.kpiOnTime'), F.percent(p.onTimeRate, 1), t('stats.kpiOnTimeSub', { a: p.done, b: p.decided }), rateKind(p.onTimeRate))}
      ${card(t('stats.kpiMissed'), String(p.missed), t('stats.kpiLateSub', { n: p.late }), p.missed ? 'danger' : 'ok')}
      ${card(t('stats.kpiAbnormal'), String(a.total), t('stats.kpiAbnormalSub', { r: F.percent(a.rate, 1) }), a.total ? 'warn' : 'ok')}
      ${card(t('stats.kpiTickets'), String(k.created), t('stats.kpiTicketsSub', { n: k.closed }))}
      ${card(t('stats.kpiHandle'), k.avgHandleMs == null ? '—' : F.duration(k.avgHandleMs), t('stats.kpiHandleSub', { n: k.closed }))}
      ${card(t('stats.kpiOverdue'), F.percent(k.overdueRate, 1), t('stats.kpiOverdueSub', { a: k.overdue, b: k.withDue }), k.overdue ? 'danger' : 'ok')}
      ${card(t('stats.kpiBacklog'), String(k.backlog), t('stats.kpiBacklogSub', { n: k.overdueNow }), k.overdueNow ? 'danger' : 'plain')}
    </div>`;
  }

  function tableHtml(table) {
    const fmt = (c, v) => {
      if (v == null || v === '') return '—';
      if (c.type === 'percent') return U.formatPercent(v, 1);
      if (c.type === 'hours') return U.round(v, 1);
      return v;
    };
    const max = 300;
    const rows = table.rows.slice(0, max);
    return html`<div class="table-wrap" tabindex="0" role="region" aria-label="${table.title}">
        <table class="data-table">
          <thead>
            <tr>
              ${table.columns.map(
                (c) => html`<th scope="col" class="${c.type && c.type !== 'text' ? 'num' : ''}">${c.label}</th>`
              )}
            </tr>
          </thead>
          <tbody>
            ${
              rows.length
                ? rows.map(
                    (r) =>
                      html`<tr>
                        ${table.columns.map((c) => html`<td class="${c.type && c.type !== 'text' ? 'num' : ''}">${fmt(c, r[c.key])}</td>`)}
                      </tr>`
                  )
                : html`<tr>
                    <td colspan="${table.columns.length}" class="muted">${t('stats.noRows')}</td>
                  </tr>`
            }
          </tbody>
        </table>
      </div>
      ${
        table.rows.length > max
          ? html`<p class="muted small">${t('stats.tableTruncated', { n: max, total: table.rows.length })}</p>`
          : ''
      }
      <div class="table-tools">
        <button type="button" class="btn btn-secondary btn-sm" data-action="stats:csv" data-table="${table.id}">
          ${icon('download')}CSV</button
        ><button type="button" class="btn btn-secondary btn-sm" data-action="stats:xlsx" data-table="${table.id}">
          ${icon('download')}Excel
        </button>
      </div>`;
  }

  function chartCard(def, tables) {
    const inTable = state.tableMode.has(def.id);
    return html`<section
      class="card chart-card ${def.wide ? 'wide' : ''}"
      id="chart-${def.id}"
      aria-labelledby="chart-${def.id}-title"
    >
      <header class="chart-head">
        <div>
          <h3 id="chart-${def.id}-title">${t('stats.chart.' + def.id)}</h3>
          <p class="muted small">${t('stats.chartNote.' + def.id)}</p>
        </div>
        <div class="chart-tools">
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            data-action="stats:toggleTable"
            data-chart="${def.id}"
            aria-pressed="${inTable ? 'true' : 'false'}"
          >
            ${icon('table')}${t('stats.tableView')}
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-sm"
            data-action="stats:png"
            data-chart="${def.id}"
            aria-label="${t('stats.exportPngOf', {
              name: t('stats.chart.' + def.id)
            })}"
          >
            ${icon('image')}PNG
          </button>
        </div>
      </header>
      <div class="chart-body" data-chart="${def.id}" ${UI.raw(inTable ? 'hidden' : '')}></div>
      <div class="chart-table" data-table-for="${def.id}" ${UI.raw(inTable ? '' : 'hidden')}>
        ${tableHtml(tables[def.table])}
      </div>
    </section>`;
  }

  function drawChart(id, width) {
    const st = current.st;
    const c = Charts.palette();
    const p = st.patrol;
    const a = st.abnormal;
    const k = st.tickets;
    const labels = (rows) => rows.map((r) => ({ key: r.key, text: bucketLabel(r.key) }));
    const empty = t('stats.emptyChart');
    const pct = (v) => U.formatPercent(v, 0);
    const pct1 = (v) => U.formatPercent(v, 1);
    switch (id) {
      case 'completion':
        return Charts.line({
          width,
          height: 240,
          label: t('stats.chart.completion'),
          empty,
          labels: labels(p.rows),
          series: [
            { name: t('stats.colCompletion'), values: p.rows.map((r) => r.completionRate), color: c.series[0] },
            { name: t('stats.colOnTime'), values: p.rows.map((r) => r.onTimeRate), color: c.series[1] }
          ],
          yMax: 1,
          yFormat: pct,
          valueFormat: pct1,
          colors: c
        });
      case 'outcomes':
        return Charts.bars({
          width,
          height: 240,
          label: t('stats.chart.outcomes'),
          empty,
          labels: labels(p.rows),
          stacked: true,
          series: [
            { name: t('task.status.done'), values: p.rows.map((r) => r.done), color: c.ok },
            { name: t('task.status.late'), values: p.rows.map((r) => r.late), color: c.warn },
            { name: t('task.status.missed'), values: p.rows.map((r) => r.missed), color: c.danger }
          ],
          colors: c
        });
      case 'byPoint':
        return Charts.hbars({
          width,
          label: t('stats.chart.byPoint'),
          empty,
          items: a.byPoint.map((x) => ({ label: x.label, value: x.count, sub: x.code, other: x.other })),
          color: c.danger,
          colors: c
        });
      case 'byItem':
        return Charts.hbars({
          width,
          label: t('stats.chart.byItem'),
          empty,
          items: a.byItem.map((x) => ({ label: x.label, value: x.count, other: x.other })),
          color: c.warn,
          colors: c
        });
      case 'byArea':
        return Charts.donut({
          width,
          height: Charts.donutHeight(width, a.byArea.length),
          label: t('stats.chart.byArea'),
          empty,
          items: a.byArea.map((x) => ({ label: x.label || t('stats.noArea'), value: x.count })),
          centerLabel: t('stats.abnormalItems'),
          colors: c
        });
      case 'heatmap':
        return Charts.heatmap({
          width,
          label: t('stats.chart.heatmap'),
          empty,
          rows: [1, 2, 3, 4, 5, 6, 7].map((d) => t('weekday.' + d)),
          values: a.heatmap.values,
          max: a.heatmap.max,
          legend: ['0', String(a.heatmap.max)],
          colors: c
        });
      case 'ticketTrend':
        return Charts.line({
          width,
          height: 240,
          label: t('stats.chart.ticketTrend'),
          empty,
          labels: labels(k.series),
          series: [
            { name: t('stats.colCreated'), values: k.series.map((r) => r.created), color: c.series[2] },
            { name: t('stats.colClosed'), values: k.series.map((r) => r.closed), color: c.series[0] }
          ],
          colors: c
        });
      case 'ticketPriority': {
        const colors = { low: c.muted, medium: c.series[1], high: c.warn, urgent: c.danger };
        return Charts.donut({
          width,
          height: Charts.donutHeight(width, 4),
          label: t('stats.chart.ticketPriority'),
          empty,
          items: k.byPriority
            .slice()
            .reverse()
            .map((x) => ({ label: F.priority(x.key), value: x.count, color: colors[x.key] })),
          centerLabel: t('stats.ticketsUnit'),
          colors: c
        });
      }
      default:
        return '';
    }
  }

  function legendFor(id) {
    const c = Charts.palette();
    const items = {
      completion: [
        [t('stats.colCompletion'), c.series[0]],
        [t('stats.colOnTime'), c.series[1]]
      ],
      outcomes: [
        [t('task.status.done'), c.ok],
        [t('task.status.late'), c.warn],
        [t('task.status.missed'), c.danger]
      ],
      ticketTrend: [
        [t('stats.colCreated'), c.series[2]],
        [t('stats.colClosed'), c.series[0]]
      ]
    }[id];
    if (!items) return '';
    return (
      '<ul class="legend" role="list">' +
      items
        .map(
          ([label, color]) =>
            '<li><svg class="legend-swatch" viewBox="0 0 12 12" aria-hidden="true"><rect width="12" height="12" rx="3" fill="' +
            U.escapeHtml(color) +
            '"/></svg>' +
            U.escapeHtml(label) +
            '</li>'
        )
        .join('') +
      '</ul>'
    );
  }

  function drawAll(rootEl) {
    for (const body of UI.$$('.chart-body', rootEl)) {
      const id = body.dataset.chart;
      const width = Math.max(260, Math.floor(body.clientWidth || body.parentElement.clientWidth - 32));
      body.innerHTML = drawChart(id, width) + legendFor(id);
    }
  }

  App.view('stats', {
    title: () => t('nav.stats'),
    async render() {
      ensureRange();
      const err = Stats.validateRange(state.from, state.to);
      if (err) {
        UI.toast(t('error.' + err), { type: 'error' });
        state.preset = '30d';
        state.from = null;
        ensureRange();
      }
      const data = await App.svc.loadStatsData({ from: state.from, to: state.to });
      const st = Stats.compute(
        Object.assign({}, data, {
          from: state.from,
          to: state.to,
          now: Date.now(),
          granularity: state.granularity,
          top: 10,
          otherLabel: t('stats.other')
        })
      );
      const tables = buildTables(st, data);
      current = { st, tables, data };
      const presets = ['7d', '30d', '90d', 'month', 'lastMonth', 'custom'];
      const nothing = !st.patrol.total.planned && !st.abnormal.total && !st.tickets.created && !st.tickets.closed;
      return html`<div class="toolbar stats-toolbar">
          <label class="field-inline"
            ><span>${t('stats.range')}</span
            ><select data-change="stats:preset">
              ${presets.map(
                (p) =>
                  html`<option value="${p}" ${UI.raw(state.preset === p ? 'selected' : '')}>
                    ${t('stats.preset.' + p)}
                  </option>`
              )}
            </select></label
          >
          <label class="field-inline"
            ><span>${t('stats.from')}</span
            ><input type="date" value="${state.from}" max="${state.to}" data-change="stats:from"
          /></label>
          <label class="field-inline"
            ><span>${t('stats.to')}</span
            ><input type="date" value="${state.to}" min="${state.from}" data-change="stats:to"
          /></label>
          <div class="seg seg-sm" role="group" aria-label="${t('stats.granularity')}">
            ${['day', 'week'].map(
              (g) =>
                html`<button
                  type="button"
                  class="seg-btn"
                  data-action="stats:gran"
                  data-value="${g}"
                  aria-pressed="${state.granularity === g ? 'true' : 'false'}"
                >
                  ${t('stats.by.' + g)}
                </button>`
            )}
          </div>
          <button type="button" class="btn btn-primary" data-action="stats:excelAll">
            ${icon('download')}${t('stats.exportAll')}
          </button>
        </div>
        <p class="muted small range-note">
          ${t('stats.rangeNote', { from: state.from, to: state.to, n: U.diffDays(state.from, state.to) + 1 })}${
            st.patrol.adhoc ? ' · ' + t('stats.adhocNote', { n: st.patrol.adhoc }) : ''
          }
        </p>
        ${nothing ? UI.empty('chart', t('stats.emptyTitle'), t('stats.emptyDesc')) : ''} ${kpis(st)}
        <div class="chart-grid">${CHARTS.map((d) => chartCard(d, tables))}</div>
        <section class="card">
          <header class="chart-head">
            <div>
              <h3>${t('stats.detailsTitle')}</h3>
              <p class="muted small">${t('stats.detailsNote')}</p>
            </div>
          </header>
          <details class="details">
            <summary>${t('stats.tableAbnormalList')}（${tables.abnormalList.rows.length}）</summary>
            ${tableHtml(tables.abnormalList)}
          </details>
          <details class="details">
            <summary>${t('stats.tableTicketList')}（${tables.ticketList.rows.length}）</summary>
            ${tableHtml(tables.ticketList)}
          </details>
        </section>
        <details class="card details definitions">
          <summary>${t('stats.defsTitle')}</summary>
          <ul>
            ${['completion', 'onTime', 'late', 'missed', 'abnormal', 'heatmap', 'handle', 'overdue'].map(
              (k) => html`<li>${t('stats.def.' + k)}</li>`
            )}
          </ul>
        </details>`;
    },
    mount(rootEl) {
      drawAll(rootEl);
      const redraw = UI.debounce(() => {
        if (current && UI.$('.chart-grid')) drawAll(document);
      }, 200);
      onResize = redraw;
      window.addEventListener('resize', onResize);
    },
    unmount() {
      if (onResize) window.removeEventListener('resize', onResize);
      onResize = null;
    }
  });

  function fileBase(name) {
    return name + '-' + state.from.replace(/-/g, '') + '-' + state.to.replace(/-/g, '');
  }

  function subtitle() {
    const org = App.settings.orgName;
    return (org ? org + ' · ' : '') + state.from + ' ~ ' + state.to;
  }

  App.on({
    'stats:preset': async (el) => {
      state.preset = el.value;
      if (state.preset !== 'custom') {
        state.from = null;
        state.to = null;
      }
      await App.refresh();
    },
    'stats:from': async (el) => {
      if (!el.value) return;
      state.preset = 'custom';
      state.from = el.value;
      await App.refresh();
    },
    'stats:to': async (el) => {
      if (!el.value) return;
      state.preset = 'custom';
      state.to = el.value;
      await App.refresh();
    },
    'stats:gran': async (el) => {
      state.granularity = el.dataset.value === 'week' ? 'week' : 'day';
      await App.refresh();
    },
    'stats:toggleTable': (el) => {
      const id = el.dataset.chart;
      const on = !state.tableMode.has(id);
      if (on) state.tableMode.add(id);
      else state.tableMode.delete(id);
      el.setAttribute('aria-pressed', on ? 'true' : 'false');
      const card = UI.$('#chart-' + id);
      UI.$('.chart-body', card).hidden = on;
      UI.$('.chart-table', card).hidden = !on;
      if (!on) drawAll(card);
    },
    'stats:png': (el) =>
      UI.busy(el, async () => {
        const id = el.dataset.chart;
        const svg = UI.$('#chart-' + id + ' .chart-body svg');
        if (!svg) return;
        const name = t('stats.chart.' + id);
        await Exp.downloadPng(svg, { title: name, subtitle: subtitle() }, fileBase(name));
        UI.toast(t('stats.exported'), { type: 'ok' });
      }),
    'stats:csv': (el) => {
      const table = current.tables[el.dataset.table];
      Exp.downloadCsv(table, fileBase(table.title));
      UI.toast(t('stats.exported'), { type: 'ok' });
    },
    'stats:xlsx': (el) =>
      UI.busy(el, async () => {
        const table = current.tables[el.dataset.table];
        await Exp.downloadXlsx([table], fileBase(table.title));
        UI.toast(t('stats.exported'), { type: 'ok' });
      }),
    'stats:excelAll': (el) =>
      UI.busy(el, async () => {
        const tb = current.tables;
        const st = current.st;
        const p = st.patrol.total;
        const overview = {
          id: 'overview',
          title: t('stats.tableOverview'),
          columns: [
            { key: 'name', label: t('stats.colMetric') },
            { key: 'value', label: t('stats.colValue') }
          ],
          rows: [
            { name: t('stats.colRange'), value: state.from + ' ~ ' + state.to },
            { name: t('settings.orgName'), value: App.settings.orgName || '' },
            { name: t('stats.colPlanned'), value: p.planned },
            { name: t('stats.colDecided'), value: p.decided },
            { name: t('task.status.done'), value: p.done },
            { name: t('task.status.late'), value: p.late },
            { name: t('task.status.missed'), value: p.missed },
            { name: t('stats.kpiCompletion'), value: U.formatPercent(p.completionRate, 1) },
            { name: t('stats.kpiOnTime'), value: U.formatPercent(p.onTimeRate, 1) },
            { name: t('stats.kpiAbnormal'), value: st.abnormal.total },
            { name: t('stats.kpiTickets'), value: st.tickets.created },
            { name: t('stats.colClosed'), value: st.tickets.closed },
            {
              name: t('stats.kpiHandle'),
              value: st.tickets.avgHandleMs == null ? '' : F.duration(st.tickets.avgHandleMs)
            },
            { name: t('stats.kpiOverdue'), value: U.formatPercent(st.tickets.overdueRate, 1) },
            { name: t('stats.exportedAt'), value: F.dateTime(Date.now()) }
          ]
        };
        await Exp.downloadXlsx(
          [
            overview,
            tb.patrol,
            tb.byPoint,
            tb.byItem,
            tb.byArea,
            tb.heatmap,
            tb.ticketTrend,
            tb.ticketPriority,
            tb.abnormalList,
            tb.ticketList
          ],
          fileBase(t('stats.exportName'))
        );
        UI.toast(t('stats.exported'), { type: 'ok' });
      })
  });
})(typeof self !== 'undefined' ? self : this);
