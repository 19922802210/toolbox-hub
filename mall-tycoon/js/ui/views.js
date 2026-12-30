/* 商场物业经营模拟 · 各页面的渲染（只读状态、生成 HTML；所有按钮都走 data-action，由 app.js 分发） */
(function (root) {
  'use strict';

  const Mall = (root.Mall = root.Mall || {});
  const UI = (Mall.UI = Mall.UI || {});
  const { html, raw, icon } = UI;

  const FLOORS_TOP_DOWN = ['3F', '2F', '1F', 'B1'];

  function bar(value, max, cls) {
    const w = Math.max(0, Math.min(100, (value / (max || 100)) * 100));
    return html`<span class="bar ${cls || ''}"><span class="bar-fill" data-w="${w.toFixed(1)}"></span></span>`;
  }

  /** 数值好坏的配色：高于 good 为好，低于 bad 为差 */
  function tone(v, good, bad) {
    return v >= good ? 'tone-good' : v < bad ? 'tone-bad' : 'tone-warn';
  }

  function emptyState(app) {
    const t = app.t;
    return html`<div class="empty-state">
      ${icon('logo', 'ic-xl')}
      <h2>${t('welcome.title')}</h2>
      <p>${t('welcome.body')}</p>
      <div class="row-actions">
        <button type="button" class="btn btn-primary" data-action="new-game">${icon('play')}${t('welcome.new')}</button>
        <button type="button" class="btn" data-action="open-saves">${icon('save')}${t('welcome.load')}</button>
      </div>
    </div>`;
  }

  // ———————————————————— 仪表盘 ————————————————————

  function kpi(o) {
    return html`<article class="kpi ${o.cls || ''}">
      <div class="kpi-head">${icon(o.icon)}<span>${o.label}</span></div>
      <div class="kpi-value ${o.tone || ''}">${o.value}</div>
      <div class="kpi-sub">${o.sub || ''}</div>
      ${o.extra || ''}
    </article>`;
  }

  function alertsOf(app, d) {
    const { s, t, F, B, E } = app;
    const list = [];
    if (s.pending.length) {
      list.push({
        kind: 'event',
        text: t('dash.pending', { n: s.pending.length }),
        action: 'open-event',
        label: t('dash.handle')
      });
    }
    if (s.fire.closed)
      list.push({
        kind: 'bad',
        text: t('alert.closed', { v: B.safety.inspection.fixThreshold }),
        action: 'tab',
        tab: 'ops'
      });
    else if (s.fire.deadline) {
      list.push({
        kind: 'bad',
        text: t('alert.fireDeadline', { m: s.fire.deadline, v: B.safety.inspection.fixThreshold }),
        action: 'tab',
        tab: 'ops'
      });
    }
    const fc = d.forecast;
    if (fc.expense > 0 && s.cash < B.finance.cashWarnMonths * fc.expense) {
      list.push({
        kind: 'warn',
        text: t('alert.cashLow', { v: F.num(Math.max(0, s.cash) / fc.expense, 1) }),
        action: 'tab',
        tab: 'finance'
      });
    }
    for (const x of d.expiring) {
      const us = E.unitState(s, x.unitId);
      list.push({
        kind: 'info',
        text: t('alert.renewal', { tenant: app.tenantName(us.lease.tenant.name), unit: x.unitId, end: x.end }),
        action: 'open-unit',
        unit: x.unitId
      });
    }
    if (d.inspection.quarterEnd)
      list.push({
        kind: 'info',
        text: t('alert.inspection', { p: F.pct(d.inspection.chance, 0) }),
        action: 'tab',
        tab: 'ops'
      });
    for (const id of E.EQUIP) {
      const eq = d.equipment[id];
      if (eq.cond < 40) {
        list.push({
          kind: 'warn',
          text: t('alert.equipLow', { equip: t('equip.' + id), v: Math.round(eq.cond), p: F.pct(eq.breakChance, 0) }),
          action: 'tab',
          tab: 'ops'
        });
      }
    }
    for (const dept of E.DEPTS) {
      if (d.coverage[dept] < 0.85) {
        list.push({
          kind: 'warn',
          text: t('alert.staffLow', { dept: t('dept.' + dept), v: F.pct(d.coverage[dept], 0) }),
          action: 'tab',
          tab: 'ops'
        });
      }
    }
    const vacant = s.units.filter((u) => !u.lease).length;
    if (vacant)
      list.push({
        kind: 'info',
        text: t('alert.vacant', { n: vacant, p: s.prospects.length }),
        action: 'tab',
        tab: 'floor'
      });
    return list;
  }

  function dashboard(app) {
    const { s, t, F, E, B } = app;
    if (!s) return emptyState(app);
    const d = app.derived();
    const h = s.history;
    const last = h.length ? h[h.length - 1] : null;
    const fc = d.forecast;
    const occ = d.occupancy;
    const openSats = E.openLeases(s, s.month).map((x) => x.l.sat);
    const satNow = last
      ? last.satisfaction
      : openSats.length
        ? openSats.reduce((a, b) => a + b, 0) / openSats.length
        : 50;
    const recent = h.slice(-12);
    const cashDelta = last ? last.cashEnd - last.cashStart : 0;
    const kpis = [
      kpi({
        icon: 'cash',
        label: t('dash.cash'),
        value: F.money(s.cash),
        tone: s.cash < 0 ? 'tone-bad' : '',
        sub: last ? t('dash.cashDelta', { v: F.moneySigned(cashDelta) }) : '',
        extra: raw(
          UI.sparkline(
            recent.map((r) => r.cashEnd),
            's-cash'
          )
        )
      }),
      kpi({
        icon: 'finance',
        label: t('dash.forecast'),
        value: F.moneySigned(fc.net),
        tone: fc.net >= 0 ? 'tone-good' : 'tone-bad',
        sub: t('dash.forecastLine', { inc: F.moneyShort(fc.income), exp: F.moneyShort(fc.expense) })
      }),
      kpi({
        icon: 'store',
        label: t('dash.occupancy'),
        value: F.pct(occ.area, 0),
        tone: tone(occ.area * 100, 85, 60),
        sub: t('dash.occupancyUnits', { n: occ.leasedCount, total: occ.total }),
        extra: raw(
          UI.sparkline(
            recent.map((r) => r.occupancy),
            's-occ'
          )
        )
      }),
      kpi({
        icon: 'people',
        label: t('dash.traffic'),
        value: F.int(last ? last.traffic : s.lastTraffic),
        sub: t('dash.trafficIndex', { v: F.num(last ? last.index : s.lastIndex, 2) }),
        extra: raw(
          UI.sparkline(
            recent.map((r) => r.index),
            's-traffic'
          )
        )
      }),
      kpi({
        icon: 'smile',
        label: t('dash.satisfaction'),
        value: F.num(satNow, 0),
        tone: tone(satNow, 65, 45),
        extra: bar(satNow, 100, 'b-sat')
      }),
      kpi({
        icon: 'shield',
        label: t('dash.security'),
        value: F.num(s.idx.security, 0),
        tone: tone(s.idx.security, 75, 55),
        extra: bar(s.idx.security, 100, 'b-sec')
      }),
      kpi({
        icon: 'star',
        label: t('dash.rep'),
        value: F.num(s.idx.rep, 0),
        tone: tone(s.idx.rep, 65, 40),
        extra: bar(s.idx.rep, 100, 'b-rep')
      }),
      kpi({
        icon: 'trophy',
        label: t('dash.score'),
        value: h.length ? F.num(d.score.total, 1) : '—',
        sub: h.length ? t('dash.grade', { g: d.score.grade }) : t('dash.noHistory'),
        tone: h.length ? tone(d.score.total, B.game.passScore + 10, B.game.passScore) : ''
      })
    ];
    const alerts = alertsOf(app, d);
    const alertList = alerts.length
      ? html`<ul class="alerts">
          ${alerts.map(
            (a) =>
              html`<li class="alert alert-${a.kind}">
                ${icon(a.kind === 'event' ? 'event' : a.kind === 'bad' || a.kind === 'warn' ? 'alert' : 'calendar')}
                <span>${a.text}</span>
                <button
                  type="button"
                  class="btn btn-sm ${a.kind === 'event' ? 'btn-primary' : ''}"
                  data-action="${a.action}"
                  data-tab="${a.tab || ''}"
                  data-unit="${a.unit || ''}"
                >
                  ${a.label || t('alert.go')}
                </button>
              </li>`
          )}
        </ul>`
      : html`<p class="muted">${t('dash.todoEmpty')}</p>`;
    const factors = Object.keys(fc.factors).filter((k) => k !== 'noise');
    const factorRows = factors.map((k) => {
      const v = fc.factors[k];
      const dev = Math.max(-1, Math.min(1, Math.log(v) / Math.log(1.5)));
      return html`<li class="factor">
        <span class="factor-name">${t('factor.' + k)}</span>
        <span class="factor-bar"
          ><span class="factor-fill ${dev >= 0 ? 'pos' : 'neg'}" data-w="${(Math.abs(dev) * 50).toFixed(1)}"></span
        ></span>
        <span class="factor-val ${v >= 1.0005 ? 'tone-good' : v <= 0.9995 ? 'tone-bad' : ''}">×${F.num(v, 2)}</span>
      </li>`;
    });
    const trend = h.length
      ? raw(
          UI.lineChart({
            title: t('dash.trend'),
            months: recent.map((r) => r.month),
            series: [
              { name: t('chart.cash'), cls: 's-cash', values: recent.map((r) => r.cashEnd) },
              { name: t('fin.net'), cls: 's-net', values: recent.map((r) => r.net) }
            ],
            format: (v) => F.moneyShort(v),
            zero: true,
            height: 200
          })
        )
      : html`<p class="muted">${t('dash.trendEmpty')}</p>`;
    return html`<div class="dash">
      <section class="kpis" aria-label="${t('dash.kpis')}">${kpis}</section>
      <div class="dash-cols">
        <section class="panel" aria-labelledby="todoTitle">
          <h2 class="panel-title" id="todoTitle">${t('dash.todo')}</h2>
          ${alertList}
        </section>
        <section class="panel" aria-labelledby="factorTitle">
          <h2 class="panel-title" id="factorTitle">${t('dash.factors')}</h2>
          <p class="muted small">${t('dash.factorsHint', { ref: F.int(B.traffic.ref), traffic: F.int(fc.traffic) })}</p>
          <ul class="factors">
            ${factorRows}
          </ul>
        </section>
        <section class="panel panel-wide" aria-labelledby="trendTitle">
          <h2 class="panel-title" id="trendTitle">${t('dash.trend')}</h2>
          ${trend}
        </section>
      </div>
    </div>`;
  }

  // ———————————————————— 平面图 ————————————————————

  function unitStatus(app, us) {
    const { s, t, E } = app;
    const l = us.lease;
    if (us.works) return { cls: 'is-works', badge: t('floor.works') };
    if (!l) return { cls: 'is-vacant', badge: '' }; // 名称位置已经写着「空置」
    if (s.month < l.opensAt) return { cls: '', badge: t('floor.fitout', { m: l.opensAt }) };
    if (E.inRenewalWindow(l, s.month)) return { cls: 'is-expiring', badge: t('floor.expiring') };
    if (l.sat < 40) return { cls: 'is-lowsat', badge: t('floor.lowSat') };
    if (s.month < l.start + l.free) return { cls: '', badge: t('floor.freeRent') };
    return { cls: '', badge: '' };
  }

  function floorPlan(app) {
    const { s, t, F, B, E } = app;
    if (!s) return emptyState(app);
    const legend = E.FORMATS.map(
      (f) => html`<span class="legend-item"><span class="swatch fmt-${f}"></span>${t('format.' + f)}</span>`
    );
    legend.push(html`<span class="legend-item"><span class="swatch fmt-vacant"></span>${t('floor.vacant')}</span>`);
    const floors = FLOORS_TOP_DOWN.map((fl) => {
      const tiles = [];
      for (const u of B.mall.units.filter((x) => x.floor === fl)) {
        const us = E.unitState(s, u.id);
        const l = us.lease;
        const st = unitStatus(app, us);
        const fmt = l ? l.tenant.format : 'vacant';
        const name = l ? app.tenantName(l.tenant.name) : t('floor.vacant');
        const line2 = l ? t('common.perM2', { v: F.money(l.rent) }) : t('common.m2', { v: u.area });
        tiles.push(
          html`<button
            type="button"
            class="unit fmt-${fmt} ${st.cls} type-${u.type}"
            data-action="open-unit"
            data-unit="${u.id}"
            data-grid="${u.grid.join(' ')}"
            aria-label="${t('floor.unitAria', { id: u.id, status: name + (st.badge ? t('fx.sep') + st.badge : '') })}"
          >
            <span class="unit-id">${u.id}</span>
            <span class="unit-name">${name}</span>
            <span class="unit-meta">${line2}</span>
            ${st.badge ? html`<span class="unit-badge">${st.badge}</span>` : ''}
          </button>`
        );
      }
      for (const dcr of B.mall.decor.filter((x) => x.floor === fl)) {
        tiles.push(
          html`<div class="decor decor-${dcr.kind}" data-grid="${dcr.grid.join(' ')}" aria-hidden="true">
            ${icon(dcr.kind)}<span>${t('decor.' + dcr.kind)}</span>
          </div>`
        );
      }
      return html`<section class="floor-card" aria-label="${t('floor.' + fl)}">
        <h3 class="floor-name">${t('floor.' + fl)}</h3>
        <div class="floor-grid">${tiles}</div>
      </section>`;
    });
    return html`<div class="floorplan">
      <div class="panel floor-head">
        <div>
          <h2 class="panel-title">${t('floor.title')}</h2>
          <p class="muted small">${t('floor.hint')}</p>
        </div>
        <div class="floor-side">
          <span class="chip">${icon('people')}${t('floor.prospects', { n: s.prospects.length })}</span>
          <div class="legend" aria-label="${t('floor.legend')}">${legend}</div>
        </div>
      </div>
      <div class="floors">${floors}</div>
    </div>`;
  }

  // ———————————————————— 人事与运营 ————————————————————

  function ops(app) {
    const { s, t, F, B, E } = app;
    if (!s) return emptyState(app);
    const d = app.derived();
    const plan = app.ui.staffPlan || {};
    const planFull = {};
    for (const dept of E.DEPTS) planFull[dept] = plan[dept] !== undefined ? plan[dept] : s.staff[dept].n;
    const pc = E.staffPlanCost(s, planFull);
    const changed = E.DEPTS.some((dept) => planFull[dept] !== s.staff[dept].n);
    const staffRows = E.DEPTS.map((dept) => {
      const st = s.staff[dept];
      const cov = d.coverage[dept];
      const trained = st.trainedAt === s.month;
      const maxed = st.skill >= B.staff.trainMax;
      return html`<tr>
        <th scope="row">${t('dept.' + dept)}</th>
        <td>
          <span class="stepper">
            <button
              type="button"
              class="icon-btn"
              data-action="staff-dec"
              data-dept="${dept}"
              aria-label="${t('ops.minus', { dept: t('dept.' + dept) })}"
            >
              ${icon('minus')}
            </button>
            <output class="stepper-val ${planFull[dept] !== st.n ? 'is-changed' : ''}">${planFull[dept]}</output>
            <button
              type="button"
              class="icon-btn"
              data-action="staff-inc"
              data-dept="${dept}"
              aria-label="${t('ops.plus', { dept: t('dept.' + dept) })}"
            >
              ${icon('plus')}
            </button>
          </span>
        </td>
        <td>${F.num(d.needs[dept], 1)}</td>
        <td><span class="${tone(cov * 100, 100, 85)}">${F.pct(cov, 0)}</span></td>
        <td>${F.num(st.skill, 1)} / ${B.staff.trainMax}</td>
        <td>${F.money(B.staff.depts[dept].salary * s.salaryMul[dept])}</td>
        <td>
          <button
            type="button"
            class="btn btn-sm"
            data-action="train"
            data-dept="${dept}"
            ${trained || maxed || !st.n ? 'disabled' : ''}
          >
            ${trained ? t('ops.trained') : maxed ? t('ops.maxSkill') : t('ops.train', { cost: F.money(E.trainCost(s, dept)) })}
          </button>
        </td>
      </tr>`;
    });
    const idxRows = [
      ['security', 'dash.security', s.idx.security, d.targets.security],
      ['clean', 'factor.clean', s.idx.clean, d.targets.clean],
      ['service', 'dept.service', s.idx.service, d.targets.service]
    ].map(
      ([k, label, cur, tgt]) =>
        html`<li class="idx-row">
          <span>${t(label)}</span>${bar(cur, 100, 'b-' + k)}
          <span class="idx-val"
            >${F.num(cur, 0)} → <b class="${tgt >= cur ? 'tone-good' : 'tone-bad'}">${F.num(tgt, 0)}</b></span
          >
        </li>`
    );
    const equipRows = E.EQUIP.map((id) => {
      const eq = d.equipment[id];
      return html`<tr>
        <th scope="row">${t('equip.' + id)}</th>
        <td>
          <div class="cond-cell">
            ${bar(eq.cond, 100, eq.cond < 40 ? 'b-bad' : eq.cond < 60 ? 'b-warn' : 'b-good')}<span
              >${F.num(eq.cond, 0)}</span
            >
          </div>
        </td>
        <td class="small">
          ${t('ops.wear', { v: F.num(eq.wear, 1) })}<br />${t('ops.break', { p: F.pct(eq.breakChance, 1) })}
        </td>
        <td>
          <span class="seg" role="group" aria-label="${t('equip.' + id)}">
            <button
              type="button"
              class="seg-btn"
              data-action="maint"
              data-equip="${id}"
              data-mode="routine"
              aria-pressed="${eq.mode === 'routine'}"
            >
              ${t('ops.routine', { cost: F.moneyShort(eq.routineCost) })}
            </button>
            <button
              type="button"
              class="seg-btn"
              data-action="maint"
              data-equip="${id}"
              data-mode="defer"
              aria-pressed="${eq.mode === 'defer'}"
            >
              ${t('ops.defer')}
            </button>
          </span>
        </td>
        <td>
          <button
            type="button"
            class="btn btn-sm"
            data-action="overhaul"
            data-equip="${id}"
            ${eq.overhaul ? 'disabled' : ''}
          >
            ${eq.overhaul ? t('ops.overhaulPlanned') : t('ops.overhaul', { cost: F.money(eq.overhaulCost) })}
          </button>
        </td>
      </tr>`;
    });
    const I = B.safety.inspection;
    const insBtns = E.INSURANCE_TIERS.map((tier) => {
      const ins = B.finance.insurance[tier];
      return html`<button
        type="button"
        class="choice"
        data-action="insurance"
        data-tier="${tier}"
        aria-pressed="${s.insuranceNext === tier}"
      >
        <b>${t('ins.' + tier)}</b>
        <span class="small muted">${t('ins.desc', { premium: F.money(ins.premium), cover: F.pct(ins.cover, 0) })}</span>
      </button>`;
    });
    return html`<div class="ops">
      <section class="panel panel-wide" aria-labelledby="staffTitle">
        <h2 class="panel-title" id="staffTitle">${t('ops.staff')}</h2>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th scope="col">${t('ops.dept')}</th>
                <th scope="col">${t('ops.headcount')}</th>
                <th scope="col">${t('ops.need')}</th>
                <th scope="col">${t('ops.coverage')}</th>
                <th scope="col">${t('ops.skill')}</th>
                <th scope="col">${t('ops.salary')}</th>
                <th scope="col"></th>
              </tr>
            </thead>
            <tbody>
              ${staffRows}
            </tbody>
          </table>
        </div>
        <div class="row-actions between">
          <span class="muted small"
            >${changed && pc.ok ? t('ops.planCost', { cost: F.money(pc.cost) }) : t('ops.planNone')}</span
          >
          <span class="row-actions">
            <button type="button" class="btn" data-action="staff-reset" ${changed ? '' : 'disabled'}>
              ${t('common.reset')}
            </button>
            <button type="button" class="btn btn-primary" data-action="staff-apply" ${changed ? '' : 'disabled'}>
              ${t('ops.apply')}
            </button>
          </span>
        </div>
        <h3 class="sub-title">${t('ops.indices')}</h3>
        <ul class="idx-list">
          ${idxRows}
        </ul>
      </section>
      <section class="panel panel-wide" aria-labelledby="equipTitle">
        <h2 class="panel-title" id="equipTitle">${t('ops.equipment')}</h2>
        <div class="table-wrap">
          <table class="table">
            <thead>
              <tr>
                <th scope="col">${t('ops.equipment')}</th>
                <th scope="col">${t('ops.cond')}</th>
                <th scope="col"></th>
                <th scope="col">${t('maint.routine')} / ${t('maint.defer')}</th>
                <th scope="col"></th>
              </tr>
            </thead>
            <tbody>
              ${equipRows}
            </tbody>
          </table>
        </div>
        <div class="row-actions between">
          <span class="muted small"
            >${t('ops.energyLine', { v: F.num(s.energyPrice, 2), state: s.retrofit ? t('ops.retrofitDone') : t('ops.retrofitNo') })}</span
          >
          <button type="button" class="btn btn-sm" data-action="retrofit" ${s.retrofit ? 'disabled' : ''}>
            ${t('ops.retrofit', { cost: F.money(B.energy.retrofitCost), v: F.pct(B.energy.retrofitSaving, 0) })}
          </button>
        </div>
      </section>
      <section class="panel" aria-labelledby="safetyTitle">
        <h2 class="panel-title" id="safetyTitle">${t('ops.safety')}</h2>
        <p class="small">
          ${t('ops.inspection', {
            months: I.months.join(' / '),
            p: F.pct(I.chance, 0),
            wf: I.weights.fire,
            ws: I.weights.security,
            wc: I.weights.clean,
            prep: I.prepBonus
          })}
        </p>
        <p><b>${t('ops.passChance', { p: F.pct(d.inspection.chance, 0), score: F.num(d.inspection.score, 1) })}</b></p>
        ${s.fire.deadline ? html`<p class="tone-bad">${t('ops.deadline', { m: s.fire.deadline, v: I.fixThreshold })}</p>` : ''}
        ${s.fire.closed ? html`<p class="tone-bad">${t('ops.closedNow', { v: I.fixThreshold })}</p>` : ''}
        <p class="small muted">${t('ops.hazard', { p: F.pct(d.hazard, 2) })}</p>
        <button type="button" class="btn btn-sm" data-action="fire-prep" ${s.fire.prep ? 'disabled' : ''}>
          ${s.fire.prep ? t('ops.prepDone', { v: I.prepBonus }) : t('ops.prep', { cost: F.money(Math.round(I.prepCost * B.difficulty[s.settings.difficulty].costMul)) })}
        </button>
      </section>
      <section class="panel" aria-labelledby="insTitle">
        <h2 class="panel-title" id="insTitle">${t('ops.insurance')}</h2>
        <p class="small muted">${t('ops.insCurrent', { tier: t('ins.' + s.insurance) })} · ${t('ops.insNext')}</p>
        <div class="choices">${insBtns}</div>
      </section>
    </div>`;
  }

  // ———————————————————— 营销 ————————————————————

  function marketing(app) {
    const { s, t, F, B, E } = app;
    if (!s) return emptyState(app);
    const d = app.derived();
    const mk = d.marketing;
    const holiday = B.calendar.holidays.includes(d.cal);
    const cards = E.CHANNELS.map((c) => {
      const ch = B.marketing.channels[c];
      const spend = s.marketing[c] || 0;
      const curve = UI.curveChart({
        title: t('mk.curveAria', { channel: t('channel.' + c) }),
        maxSpend: ch.maxSpend,
        fn: (x) => E.channelBoost(c, x, d.cal),
        current: spend,
        cls: 's-' + c,
        formatX: (v) => F.moneyShort(v),
        formatY: (v) => F.pct(v, 0)
      });
      return html`<section class="panel mk-card" aria-labelledby="mk-${c}">
        <h2 class="panel-title" id="mk-${c}">${t('channel.' + c)}</h2>
        <p class="small muted">${t('channel.' + c + '.desc', { mul: ch.holidayMul || 1 })}</p>
        <label class="field">
          <span>${t('help.colon', { v: t('mk.spend') })}<b data-live="mk-${c}">${F.money(spend)}</b></span>
          <input
            type="range"
            min="0"
            max="${ch.maxSpend}"
            step="${B.marketing.step}"
            value="${spend}"
            data-input="mk-spend"
            data-channel="${c}"
            aria-label="${t('channel.' + c)}"
          />
        </label>
        <p class="mk-boost"><b data-live="mk-${c}-boost">${t('mk.channelBoost', { v: F.pct(mk.per[c], 1) })}</b></p>
        <div class="curve-wrap" aria-label="${t('mk.curve')}">${raw(curve)}</div>
      </section>`;
    });
    return html`<div class="marketing">
      <section class="panel panel-wide">
        <h2 class="panel-title">${t('mk.title')}</h2>
        <p class="small muted">${t('mk.hint')}</p>
        ${holiday ? html`<p class="chip chip-good">${icon('calendar')}${t('mk.holiday', { v: B.marketing.channels.themed.holidayMul })}</p>` : ''}
      </section>
      <div class="mk-grid">${cards}</div>
      <section class="panel panel-wide" aria-labelledby="mkSum">
        <h2 class="panel-title" id="mkSum">${t('mk.summary')}</h2>
        <ul class="stat-list">
          <li>${t('mk.total', { v: F.money(mk.spend) })}</li>
          <li>${t('mk.raw', { v: F.pct(mk.raw, 1) })}</li>
          <li>${t('mk.fatigue', { v: F.pct(mk.fatigue, 1) })}</li>
          <li>${t('mk.fresh', { v: F.pct(mk.fresh, 1) })}</li>
          <li>${t('mk.carry', { v: F.pct(mk.boost - mk.fresh, 1) })}</li>
          <li><b>${t('mk.final', { v: F.pct(mk.boost, 1) })}</b></li>
          <li>${t('mk.extras', { sales: F.pct(mk.salesBoost, 1), rep: F.num(mk.rep, 1), sat: F.num(mk.sat, 0) })}</li>
        </ul>
      </section>
    </div>`;
  }

  // ———————————————————— 财务 ————————————————————

  function plTable(app, report, ledger) {
    const { t, F, E } = app;
    const col = (src, cat, kind) => (src ? F.money(src[kind][cat]) : '—');
    const sumOf = (src, kind, cats) => (src ? cats.reduce((a, c) => a + src[kind][c], 0) : 0);
    const repSrc = report ? { income: report.income, expense: report.expense } : null;
    const rows = [];
    rows.push(
      html`<tr class="group">
        <th scope="rowgroup" colspan="3">${t('fin.income')}</th>
      </tr>`
    );
    for (const c of E.INCOME_CATS) {
      rows.push(
        html`<tr>
          <th scope="row">${t('income.' + c)}</th>
          <td>${col(repSrc, c, 'income')}</td>
          <td>${col(ledger, c, 'income')}</td>
        </tr>`
      );
    }
    const incR = sumOf(repSrc, 'income', E.INCOME_CATS);
    const incL = sumOf(ledger, 'income', E.INCOME_CATS);
    rows.push(
      html`<tr class="total">
        <th scope="row">${t('fin.totalIncome')}</th>
        <td>${report ? F.money(incR) : '—'}</td>
        <td>${F.money(incL)}</td>
      </tr>`
    );
    rows.push(
      html`<tr class="group">
        <th scope="rowgroup" colspan="3">${t('fin.expense')}</th>
      </tr>`
    );
    for (const c of E.EXPENSE_CATS) {
      const a = repSrc ? repSrc.expense[c] : 0;
      const b = ledger.expense[c];
      if (!a && !b) continue;
      rows.push(
        html`<tr>
          <th scope="row">${t('expense.' + c)}</th>
          <td>${col(repSrc, c, 'expense')}</td>
          <td>${col(ledger, c, 'expense')}</td>
        </tr>`
      );
    }
    const expR = sumOf(repSrc, 'expense', E.EXPENSE_CATS);
    const expL = sumOf(ledger, 'expense', E.EXPENSE_CATS);
    rows.push(
      html`<tr class="total">
        <th scope="row">${t('fin.totalExpense')}</th>
        <td>${report ? F.money(expR) : '—'}</td>
        <td>${F.money(expL)}</td>
      </tr>`
    );
    rows.push(
      html`<tr class="grand">
        <th scope="row">${t('fin.net')}</th>
        <td class="${incR - expR >= 0 ? 'tone-good' : 'tone-bad'}">${report ? F.moneySigned(incR - expR) : '—'}</td>
        <td class="${incL - expL >= 0 ? 'tone-good' : 'tone-bad'}">${F.moneySigned(incL - expL)}</td>
      </tr>`
    );
    rows.push(
      html`<tr>
        <th scope="row">${t('fin.loanFlow')}</th>
        <td>${report ? F.moneySigned(report.loanFlow) : '—'}</td>
        <td>${F.moneySigned(ledger.loanFlow)}</td>
      </tr>`
    );
    rows.push(
      html`<tr>
        <th scope="row">${t('fin.depositFlow')}</th>
        <td>${report ? F.moneySigned(report.depositFlow) : '—'}</td>
        <td>${F.moneySigned(ledger.depositFlow)}</td>
      </tr>`
    );
    if (report) {
      rows.push(
        html`<tr class="total">
          <th scope="row">${t('fin.cashChange')}</th>
          <td>${F.moneySigned(report.cashEnd - report.cashStart)}</td>
          <td>—</td>
        </tr>`
      );
    }
    return html`<div class="table-wrap">
      <table class="table table-num">
        <thead>
          <tr>
            <th scope="col">${t('fin.item')}</th>
            <th scope="col">${report ? t('fin.lastMonth', { m: report.month }) : t('fin.empty')}</th>
            <th scope="col">${t('fin.thisMonth')}</th>
          </tr>
        </thead>
        <tbody>
          ${rows}
        </tbody>
      </table>
    </div>`;
  }

  function finance(app) {
    const { s, t, F, B } = app;
    if (!s) return emptyState(app);
    const d = app.derived();
    const h = s.history;
    const last = h.length ? h[h.length - 1] : null;
    const cumNet = h.reduce((a, r) => a + r.net, 0);
    const loan = d.loan;
    const step = B.finance.loanStep;
    const amounts = [];
    for (let v = step; v <= Math.max(loan.available, s.loan, step) && amounts.length < 30; v += step) amounts.push(v);
    const sel = app.ui.loanAmount || step;
    const months = h.map((r) => r.month);
    const charts = h.length
      ? [
          UI.lineChart({
            title: t('fin.chartCash'),
            months,
            series: [
              { name: t('chart.cash'), cls: 's-cash', values: h.map((r) => r.cashEnd) },
              { name: t('chart.loan'), cls: 's-loan', values: h.map((r) => r.loan) }
            ],
            format: (v) => F.moneyShort(v),
            zero: true
          }),
          UI.lineChart({
            title: t('fin.chartPL'),
            months,
            series: [
              { name: t('chart.income'), cls: 's-income', values: h.map((r) => r.totalIncome) },
              { name: t('chart.expense'), cls: 's-expense', values: h.map((r) => r.totalExpense) }
            ],
            format: (v) => F.moneyShort(v),
            zero: true
          }),
          UI.lineChart({
            title: t('fin.chartOps'),
            months,
            series: [
              { name: t('chart.traffic'), cls: 's-traffic', values: h.map((r) => r.index) },
              { name: t('chart.occupancy'), cls: 's-occ', values: h.map((r) => r.occupancy) }
            ],
            format: (v) => F.num(v, 2),
            zero: true
          }),
          UI.lineChart({
            title: t('fin.chartIdx'),
            months,
            series: [
              { name: t('chart.satisfaction'), cls: 's-sat', values: h.map((r) => r.satisfaction) },
              { name: t('chart.security'), cls: 's-sec', values: h.map((r) => r.security) },
              { name: t('chart.rep'), cls: 's-rep', values: h.map((r) => r.rep) }
            ],
            format: (v) => F.num(v, 0),
            yMin: 0,
            yMax: 100
          })
        ]
      : null;
    const chartTitles = [t('fin.chartCash'), t('fin.chartPL'), t('fin.chartOps'), t('fin.chartIdx')];
    return html`<div class="finance">
      <section class="panel panel-wide" aria-labelledby="plTitle">
        <h2 class="panel-title" id="plTitle">${t('fin.pl')}</h2>
        ${plTable(app, last, s.ledger)}
        <p class="small muted">${t('fin.cashflowHint')}</p>
      </section>
      <section class="panel" aria-labelledby="bsTitle">
        <h2 class="panel-title" id="bsTitle">${t('fin.bs')}</h2>
        <dl class="kv">
          <dt>${t('fin.cash')}</dt>
          <dd>${F.money(s.cash)}</dd>
          <dt>${t('fin.loan')}</dt>
          <dd>${F.money(s.loan)}</dd>
          <dt>${t('fin.deposits')}</dt>
          <dd>${F.money(d.deposits)}</dd>
          <dt><b>${t('fin.netAssets')}</b></dt>
          <dd><b class="${d.netAssets >= 0 ? 'tone-good' : 'tone-bad'}">${F.money(d.netAssets)}</b></dd>
          <dt>${t('fin.cumNet')}</dt>
          <dd class="${cumNet >= 0 ? 'tone-good' : 'tone-bad'}">${F.moneySigned(cumNet)}</dd>
        </dl>
      </section>
      <section class="panel" aria-labelledby="loanTitle">
        <h2 class="panel-title" id="loanTitle">${t('fin.loanBox')}</h2>
        <p class="small">
          ${t('fin.loanLine', { limit: F.money(loan.limit), rate: F.pct(loan.rate, 1), avail: F.money(loan.available) })}
        </p>
        <p class="small muted">${t('fin.interest', { v: F.money((s.loan * loan.rate) / 12) })}</p>
        <label class="field">
          <span>${t('fin.amountLabel')}</span>
          <select data-input="loan-amount" aria-label="${t('fin.amountLabel')}">
            ${amounts.map((v) => html`<option value="${v}" ${v === sel ? 'selected' : ''}>${F.money(v)}</option>`)}
          </select>
        </label>
        <div class="row-actions">
          <button type="button" class="btn btn-primary" data-action="borrow" ${loan.available < step ? 'disabled' : ''}>
            ${t('fin.borrow')}
          </button>
          <button type="button" class="btn" data-action="repay" ${s.loan <= 0 ? 'disabled' : ''}>
            ${t('fin.repay')}
          </button>
        </div>
      </section>
      <section class="panel panel-wide" aria-labelledby="chartsTitle">
        <h2 class="panel-title" id="chartsTitle">${t('fin.charts')}</h2>
        ${
          charts
            ? html`<div class="charts-grid">
                ${charts.map(
                  (c, i) =>
                    html`<div class="chart-box">
                      <h3 class="sub-title">${chartTitles[i]}</h3>
                      ${raw(c)}
                    </div>`
                )}
              </div>`
            : html`<p class="muted">${t('chart.empty')}</p>`
        }
      </section>
    </div>`;
  }

  // ———————————————————— 日志 ————————————————————

  const LOG_FILTERS = ['all', 'leasing', 'ops', 'finance', 'safety', 'event', 'system'];

  function logView(app) {
    const { s, t } = app;
    if (!s) return emptyState(app);
    const f = app.ui.logFilter || 'all';
    const items = s.log
      .filter((x) => f === 'all' || x.type === f)
      .slice()
      .reverse();
    const chips = LOG_FILTERS.map(
      (k) =>
        html`<button
          type="button"
          class="chip-btn"
          data-action="log-filter"
          data-filter="${k}"
          aria-pressed="${k === f}"
        >
          ${t('logType.' + k)}
        </button>`
    );
    return html`<section class="panel panel-wide log" aria-labelledby="logTitle">
      <h2 class="panel-title" id="logTitle">${t('logv.title')}</h2>
      <div class="chips" role="group" aria-label="${t('logv.filter')}">${chips}</div>
      ${
        items.length
          ? html`<ol class="log-list">
              ${items.map(
                (x) =>
                  html`<li class="log-item log-${x.type}">
                    <span class="log-month">${t('common.monthN', { m: x.m })}</span>
                    <span class="log-type">${t('logType.' + x.type)}</span>
                    <span class="log-text">${app.logText(x)}</span>
                  </li>`
              )}
            </ol>`
          : html`<p class="muted">${t('logv.empty')}</p>`
      }
    </section>`;
  }

  UI.views = { dashboard, floor: floorPlan, ops, marketing, finance, log: logView, bar, tone, LOG_FILTERS };
})(typeof self !== 'undefined' ? self : this);
