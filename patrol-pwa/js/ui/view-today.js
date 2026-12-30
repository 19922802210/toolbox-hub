/**
 * 今日任务、巡检记录列表、巡检记录详情（含本次小结）。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const F = root.PatrolFmt;
  const U = root.PatrolUtil;
  const S = root.PatrolSchedule;
  const Photos = root.PatrolPhotos;
  const { html, icon, badge } = UI;
  const t = (k, p) => App.t(k, p);

  function tabs(active) {
    return html`<nav class="subtabs" aria-label="${t('today.tabsLabel')}">
      <a href="#/today" class="subtab" ${UI.raw(active === 'today' ? 'aria-current="page"' : '')}
        >${t('today.tabTasks')}</a
      ><a href="#/records" class="subtab" ${UI.raw(active === 'records' ? 'aria-current="page"' : '')}
        >${t('today.tabRecords')}</a
      >
    </nav>`;
  }

  function welcome() {
    return html`<section class="welcome card">
      <div class="welcome-art" aria-hidden="true">${icon('shield', 'welcome-icon')}</div>
      <h2>${t('welcome.title')}</h2>
      <p class="welcome-lead">${t('welcome.lead')}</p>
      <div class="welcome-actions">
        <button type="button" class="btn btn-primary btn-lg" data-action="app:loadDemo">
          ${icon('sparkle')}${t('welcome.demo')}
        </button>
        <a class="btn btn-secondary btn-lg" href="#/setup/points">${icon('plus')}${t('welcome.blank')}</a>
        <a class="btn btn-ghost btn-lg" href="#/settings">${icon('upload')}${t('welcome.import')}</a>
      </div>
      <ol class="welcome-steps">
        <li>${t('welcome.step1')}</li>
        <li>${t('welcome.step2')}</li>
        <li>${t('welcome.step3')}</li>
        <li>${t('welcome.step4')}</li>
        <li>${t('welcome.step5')}</li>
      </ol>
      <p class="muted small">${t('welcome.privacy')}</p>
    </section>`;
  }

  function activeBanner(run, checked) {
    return html`<section class="card active-run" aria-label="${t('today.activeTitle')}">
      <div class="active-run-icon" aria-hidden="true">${icon('walk')}</div>
      <div class="active-run-main">
        <p class="eyebrow">${t('today.activeTitle')}</p>
        <h2>${run.routeName}</h2>
        <p class="muted">
          ${t('today.activeMeta', {
            person: run.personName,
            time: F.clock(run.startedAt),
            done: checked,
            total: run.pointIds.length
          })}
        </p>
        <progress max="${run.pointIds.length}" value="${checked}" aria-label="${t('run.progress')}"></progress>
      </div>
      <a class="btn btn-primary" href="#/run/${run.id}">${t('today.continue')}${icon('chevron-right')}</a>
    </section>`;
  }

  function taskAction(task, now) {
    if (task.run && task.run.status === 'active')
      return html`<a class="btn btn-secondary btn-sm" href="#/run/${task.run.id}">${t('today.continue')}</a>`;
    if (task.run)
      return html`<a class="btn btn-ghost btn-sm" href="#/record/${task.run.id}">${t('today.viewRecord')}</a>`;
    if (task.startable)
      return html`<button
        type="button"
        class="btn btn-primary btn-sm"
        data-action="today:start"
        data-route="${task.route.id}"
        data-slot="${task.slot.key}"
      >
        ${icon('play')}${t('today.start')}
      </button>`;
    if (task.status === 'pending' && now < task.slot.windowStart)
      return html`<span class="muted small">${t('today.startsAt', { time: F.clock(task.slot.windowStart) })}</span>`;
    return '';
  }

  function taskCard(task, now, today) {
    const s = task.status;
    const label = s === 'late' && !task.final ? t('task.status.overdue') : F.slotStatus(s);
    return html`<li class="task-card task-${s}">
      <div class="task-time"><strong>${task.slot.time}</strong><span>${F.windowText(task.slot)}</span></div>
      <div class="task-main">
        <h3>${task.route.name}</h3>
        <p class="muted small">
          ${t('today.taskMeta', {
            day: F.relDay(task.slot.date, today),
            points: (task.route.pointIds || []).length,
            grace: task.slot.graceMinutes
          })}${task.run ? ' · ' + task.run.personName : ''}
        </p>
      </div>
      <div class="task-side">${badge(F.slotBadge(s), label)}${taskAction(task, now)}</div>
    </li>`;
  }

  App.view('today', {
    title: () => t('nav.today'),
    async render() {
      const svc = App.svc;
      const counts = await svc.counts();
      if (!counts.points && !counts.routes && !counts.runs && !counts.tickets) return welcome();
      const { tasks, activeRun, now } = await svc.getTodayTasks();
      const today = U.dateKey(now);
      let activeHtml = '';
      if (activeRun) {
        const { checkins } = await svc.getRun(activeRun.id);
        activeHtml = activeBanner(activeRun, new Set(checkins.map((c) => c.pointId)).size);
      }
      const c = S.countByStatus(tasks);
      const routes = await svc.listRoutes();
      const list = tasks.length
        ? html`<ul class="task-list" role="list">
            ${tasks.map((x) => taskCard(x, now, today))}
          </ul>`
        : UI.empty(
            'calendar',
            t('today.emptyTitle'),
            routes.length ? t('today.emptyDesc') : t('today.noRoutes'),
            html`${
                routes.length
                  ? html`<button type="button" class="btn btn-primary" data-action="today:adhoc">
                      ${t('today.adhoc')}
                    </button>`
                  : ''
              }<a class="btn btn-secondary" href="#/setup/routes">${t('today.manageRoutes')}</a>`
          );
      return html`${tabs('today')}${activeHtml}
        <section class="today-head">
          <div>
            <h2 class="h-date">${F.longDate(now)}</h2>
            <p class="muted small">${t('today.summary', { n: tasks.length })}</p>
          </div>
          ${routes.length ? html`<button type="button" class="btn btn-secondary" data-action="today:adhoc">${icon('plus')}${t('today.adhoc')}</button>` : ''}
        </section>
        <ul class="status-strip" role="list" aria-label="${t('today.countsLabel')}">
          ${['pending', 'active', 'done', 'late', 'missed'].map(
            (k) =>
              html`<li class="status-pill pill-${k}">
                <span class="status-num">${c[k]}</span><span>${F.slotStatus(k)}</span>
              </li>`
          )}
        </ul>
        ${list}
        <p class="muted small rule-note">${icon('info')}${t('today.ruleNote')}</p>`;
    }
  });

  async function startRun(routeId, slotKey) {
    const person = await App.requirePerson();
    if (!person) return;
    try {
      const run = await App.svc.startRun({ routeId, slotKey: slotKey || null, personId: person.id });
      UI.toast(t('run.started', { route: run.routeName }), { type: 'ok' });
      App.go('#/run/' + run.id);
    } catch (err) {
      if (err.code === 'run_active_exists') {
        const go = await UI.confirmDialog({
          title: t('run.activeExistsTitle'),
          message: t('error.run_active_exists'),
          confirmText: t('today.continue')
        });
        if (go) App.go('#/run/' + err.params.runId);
        return;
      }
      throw err;
    }
  }

  App.on({
    'today:start': (el) => UI.busy(el, () => startRun(el.dataset.route, el.dataset.slot)),
    'today:adhoc': async () => {
      const routes = await App.svc.listRoutes();
      if (!routes.length) {
        App.go('#/setup/routes');
        return;
      }
      await UI.openDialog({
        title: t('today.adhocTitle'),
        body: html`<p class="muted small">${t('today.adhocHint')}</p>
          <fieldset class="radio-list">
            <legend class="sr-only">${t('today.adhocTitle')}</legend>
            ${routes.map(
              (r, i) =>
                html`<label class="radio-row"
                  ><input type="radio" name="route" value="${r.id}" ${UI.raw(i === 0 ? 'checked' : '')} /><span
                    >${r.name}<small class="muted">${t('route.pointCount', { n: r.pointIds.length })}</small></span
                  ></label
                >`
            )}
          </fieldset>`,
        actions: html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button
          ><button type="submit" class="btn btn-primary">${t('today.start')}</button>`,
        onSubmit: async (form, data) => {
          const routeId = data.get('route');
          if (!routeId) return false;
          setTimeout(() => startRun(routeId, null).catch(UI.showError), 0);
          return true;
        }
      }).result;
    }
  });

  // ---------- 巡检记录 ----------

  /** 记录的状态：按班次判定；临时巡检显示「临时」 */
  function runStatus(run, now) {
    if (!run.slotKey)
      return {
        kind: run.status === 'active' ? 'info' : 'muted',
        label: run.status === 'active' ? F.slotStatus('active') : t('record.adhoc')
      };
    const st = S.slotStatus({ windowStart: run.plannedAt, windowEnd: run.windowEnd, cutoff: run.cutoff }, run, now);
    return { kind: F.slotBadge(st.status), label: F.slotStatus(st.status) };
  }

  App.runStatus = runStatus;

  App.view('records', {
    title: () => t('today.tabRecords'),
    async render() {
      const runs = await App.svc.listRuns({ limit: 200 });
      const now = Date.now();
      if (!runs.length)
        return html`${tabs('records')}${UI.empty('list', t('record.emptyTitle'), t('record.emptyDesc'))}`;
      return html`${tabs('records')}
        <p class="muted small">${t('record.listHint', { n: runs.length })}</p>
        <ul class="record-list" role="list">
          ${runs.map((r) => {
            const st = runStatus(r, now);
            const sm = r.summary;
            return html`<li>
              <a class="record-row" href="#/record/${r.id}">
                <div class="record-when">
                  <strong>${F.when(r.startedAt, now)}</strong><span class="muted small">${r.personName}</span>
                </div>
                <div class="record-main">
                  <span class="record-route">${r.routeName}</span>
                  <span class="muted small"
                    >${
                      sm
                        ? t('record.meta', {
                            rate: F.percent(sm.completionRate),
                            abnormal: sm.abnormalCount,
                            duration: F.duration(sm.durationMs)
                          })
                        : t('record.inProgress')
                    }</span
                  >
                </div>
                ${badge(st.kind, st.label)}${icon('chevron-right', 'row-chevron')}
              </a>
            </li>`;
          })}
        </ul>`;
    }
  });

  /**
   * 巡检报告：小结 + 每个点位的检查结果。巡检记录详情和结束后的小结页共用。
   * @param {object} run
   * @param {object[]} checkins
   * @param {Map} pointsById 当前点位（用于显示未巡点位的名称）
   */
  App.runReport = function (run, checkins, pointsById) {
    const now = Date.now();
    const sm = run.summary || root.PatrolService.runSummary(run, checkins, now);
    const st = runStatus(run, now);
    const byPoint = new Map(checkins.map((c) => [c.pointId, c]));
    const kpi = (label, value, kind) =>
      html`<div class="kpi kpi-${kind || 'plain'}">
        <span class="kpi-label">${label}</span><strong class="kpi-value">${value}</strong>
      </div>`;
    const rows = run.pointIds.map((pid, i) => {
      const c = byPoint.get(pid);
      const p = pointsById.get(pid);
      if (!c)
        return html`<li class="report-point report-missing">
          <div class="report-point-head">
            <span class="seq">${i + 1}</span>
            <div>
              <h3>${p ? p.name : t('record.deletedPoint')}</h3>
              <p class="muted small">${p ? p.code : ''}</p>
            </div>
            ${badge('danger', t('record.notChecked'))}
          </div>
        </li>`;
      const abnormal = c.results.filter((r) => r.status === 'abnormal');
      return html`<li class="report-point">
        <div class="report-point-head">
          <span class="seq">${i + 1}</span>
          <div>
            <h3>${c.pointName}</h3>
            <p class="muted small">
              ${c.pointCode} · ${c.areaName} ·
              ${t('record.checkedAt', { time: F.clock(c.checkedAt), method: F.method(c.method) })}
            </p>
          </div>
          ${
            abnormal.length
              ? badge('danger', t('record.abnormalN', { n: abnormal.length }))
              : badge('ok', t('record.allOk'))
          }
        </div>
        ${c.outOfOrder ? html`<p class="note note-warn small">${icon('alert')}${t('record.outOfOrder')}</p>` : ''}
        <ul class="result-list" role="list">
          ${c.results.map(
            (r) =>
              html`<li class="result result-${r.status || 'unset'}">
                <span class="result-name">${r.itemName}</span
                ><span class="result-status">${r.status ? t('result.' + r.status) : t('result.unset')}</span>${
                  r.status === 'abnormal'
                    ? html`<div class="result-detail">
                        <p>${r.note}</p>
                        ${Photos.thumbs(r.photoIds)}${
                          r.photosPurged
                            ? html`<p class="muted small">${t('photo.purgedN', { n: r.photosPurged })}</p>`
                            : ''
                        }${r.ticketId ? html`<a class="link small" href="#/ticket/${r.ticketId}">${icon('ticket')}${t('record.viewTicket')}</a>` : ''}
                      </div>`
                    : ''
                }
              </li>`
          )}
        </ul>
        ${c.remark ? html`<p class="remark small"><strong>${t('checkin.remark')}：</strong>${c.remark}</p>` : ''}
      </li>`;
    });
    return html`<section class="card report-head">
        <div class="report-title">
          <div>
            <p class="eyebrow">
              ${run.slotKey ? t('record.planned', { time: F.clock(run.plannedAt) }) : t('record.adhoc')}
            </p>
            <h2>${run.routeName}</h2>
            <p class="muted small">
              ${t('record.byline', {
                person: run.personName,
                start: F.dateTime(run.startedAt),
                end: run.finishedAt ? F.clock(run.finishedAt) : t('record.notFinished')
              })}
            </p>
          </div>
          ${badge(st.kind, st.label)}
        </div>
        <div class="kpi-grid kpi-grid-4">
          ${kpi(t('summary.duration'), F.duration(sm.durationMs))}
          ${kpi(t('summary.completion'), F.percent(sm.completionRate) + ' (' + sm.checkedPoints + '/' + sm.totalPoints + ')', sm.completionRate < 1 ? 'warn' : 'ok')}
          ${kpi(t('summary.abnormal'), String(sm.abnormalCount), sm.abnormalCount ? 'danger' : 'ok')}
          ${kpi(t('summary.tickets'), String(sm.ticketCount))}
        </div>
        ${sm.outOfOrderCount ? html`<p class="muted small">${t('summary.outOfOrder', { n: sm.outOfOrderCount })}</p>` : ''}
      </section>
      <ol class="report-points" role="list">
        ${rows}
      </ol>`;
  };

  App.view('record', {
    title: () => t('record.title'),
    async render(params) {
      const { run, checkins } = await App.svc.getRun(params[0]);
      const m = await App.svc.baseMaps();
      return html`<div class="page-actions">
          <a class="btn btn-ghost btn-sm" href="#/records">${icon('chevron-left')}${t('common.back')}</a>${
            run.status === 'active'
              ? html`<a class="btn btn-primary btn-sm" href="#/run/${run.id}">${t('today.continue')}</a>`
              : ''
          }
        </div>
        ${App.runReport(run, checkins, m.pointsById)}`;
    }
  });
})(typeof self !== 'undefined' ? self : this);
