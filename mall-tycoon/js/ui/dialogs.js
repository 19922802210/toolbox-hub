/* 商场物业经营模拟 · 弹窗内容：铺位与招商、月末结算、事件、存档、新游戏、帮助、快捷键、结局、新手引导 */
(function (root) {
  'use strict';

  const Mall = (root.Mall = root.Mall || {});
  const UI = (Mall.UI = Mall.UI || {});
  const { html, raw, icon } = UI;

  const PCT_OPTIONS = [0, 0.05, 0.08, 0.1, 0.12, 0.15];
  const TOUR = [
    { key: 'welcome', tab: 'dashboard', target: null },
    { key: 'dashboard', tab: 'dashboard', target: '#tab-dashboard' },
    { key: 'floor', tab: 'floor', target: '#tab-floor' },
    { key: 'ops', tab: 'ops', target: '#tab-ops' },
    { key: 'marketing', tab: 'marketing', target: '#tab-marketing' },
    { key: 'finance', tab: 'finance', target: '#tab-finance' },
    { key: 'end', tab: 'dashboard', target: '#endMonthBtn' }
  ];
  const SHORTCUTS = [
    ['Space / Enter', 'endMonth'],
    ['?', 'help'],
    ['1 – 6', 'tabs'],
    ['S', 'saves'],
    ['H', 'helpPage'],
    ['T', 'theme'],
    ['L', 'lang'],
    ['Esc', 'esc']
  ];

  const stars = (q) => '★'.repeat(Math.max(1, Math.round(q * 5))) + '☆'.repeat(5 - Math.max(1, Math.round(q * 5)));

  // ———————————————————— 欢迎 / 新游戏 ————————————————————

  function welcome(app) {
    const t = app.t;
    const auto = app.autosaveInfo();
    return {
      title: html`${icon('logo')} ${t('welcome.title')}`,
      body: html`<p class="lead">${t('welcome.body')}</p>
        <div class="stack">
          ${
            auto
              ? html`<button type="button" class="btn btn-primary btn-lg" data-action="welcome-continue">
                  ${icon('play')}${t('welcome.continue', { m: auto.month })}
                </button>`
              : ''
          }
          <button type="button" class="btn ${auto ? '' : 'btn-primary'} btn-lg" data-action="new-game">
            ${icon('plus')}${t('welcome.new')}
          </button>
          <button type="button" class="btn btn-lg" data-action="open-saves">${icon('save')}${t('welcome.load')}</button>
        </div>`,
      footer: ''
    };
  }

  function newGame(app) {
    const { t, F, B } = app;
    const ng = app.ui.ng;
    const D = B.difficulty[ng.difficulty];
    const seg = (key, values, label) =>
      html`<div class="field">
        <span class="field-label">${label}</span>
        <span class="seg" role="group" aria-label="${label}">
          ${values.map(
            (v) =>
              html`<button
                type="button"
                class="seg-btn"
                data-action="ng-set"
                data-key="${key}"
                data-value="${v}"
                aria-pressed="${ng[key] === v}"
              >
                ${t((key === 'funds' ? 'funds.' : 'cond.') + v)}
              </button>`
          )}
        </span>
      </div>`;
    return {
      title: t('ng.title'),
      body: html`<p class="small">${t('ng.intro')}</p>
        <div class="field">
          <span class="field-label">${t('ng.difficulty')}</span>
          <div class="choices choices-3">
            ${Object.keys(B.difficulty).map(
              (k) =>
                html`<button
                  type="button"
                  class="choice"
                  data-action="ng-set"
                  data-key="difficulty"
                  data-value="${k}"
                  aria-pressed="${ng.difficulty === k}"
                >
                  <b>${t('diff.' + k)}</b><span class="small muted">${t('diff.' + k + '.desc')}</span>
                </button>`
            )}
          </div>
        </div>
        ${seg('funds', Object.keys(B.funds), t('funds.label'))}
        ${seg('trafficCond', Object.keys(B.trafficCond), t('cond.label'))}
        <label class="field">
          <span class="field-label">${t('ng.seed')}</span>
          <input
            type="text"
            class="input"
            maxlength="40"
            data-input="ng-seed"
            value="${ng.seed}"
            autocomplete="off"
            spellcheck="false"
          />
          <span class="small muted">${t('ng.seedHint')}</span>
        </label>
        <p class="summary-line">
          ${t('ng.summary', { cash: F.money(D.cash * B.funds[ng.funds]), loan: F.money(D.loanLimit), rate: F.pct(D.loanRate, 1) })}
        </p>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="newgame">
          ${t('common.cancel')}
        </button>
        <button type="button" class="btn btn-primary" data-action="ng-start">${icon('play')}${t('ng.start')}</button>`
    };
  }

  // ———————————————————— 铺位 ————————————————————

  function negoBox(app, u, us) {
    const { s, t, F, B, E } = app;
    const n = app.ui.nego;
    const p = s.prospects.find((x) => x.uid === n.uid);
    if (!p) return '';
    const q = E.quote(s, u.id, p.uid, { rent: n.rent, lease: n.lease, free: n.free, pct: n.pct });
    const leaseOpts = E.leaseOptionsFor(p.format);
    const maxFree = p.format === 'popup' ? 0 : Math.min(B.leasing.maxFree, n.lease - 1);
    const frees = [];
    for (let i = 0; i <= maxFree; i++) frees.push(i);
    const pcts = p.format === 'popup' ? [0] : PCT_OPTIONS;
    const market = E.marketRent(s, u, us, p.format);
    const result = q.ok
      ? html`<div class="quote">
          <div class="quote-main">
            <span>${t('nego.chance')}</span>
            <b class="${q.chance >= 0.6 ? 'tone-good' : q.chance >= 0.3 ? 'tone-warn' : 'tone-bad'}"
              >${F.pct(q.chance, 0)}</b
            >
          </div>
          <dl class="kv kv-2">
            <dt>${t('nego.monthlyRent')}</dt>
            <dd>${F.money(q.monthlyRent)}</dd>
            <dt>${t('nego.deposit', { n: B.leasing.depositMonths })}</dt>
            <dd>${F.money(q.deposit)}</dd>
            <dt>${t('nego.expSales')}</dt>
            <dd>${F.money(q.expSales)}</dd>
            <dt>${t('nego.burden')}</dt>
            <dd class="${q.burden > q.healthy ? 'tone-bad' : 'tone-good'}">
              ${t('unitDlg.burdenValue', { v: F.pct(q.burden, 1), h: F.pct(q.healthy, 0) })}
            </dd>
          </dl>
        </div>`
      : html`<p class="tone-bad">${app.errText(q)}</p>`;
    return html`<section class="nego" aria-labelledby="negoTitle">
      <h3 class="sub-title" id="negoTitle">${t('nego.title')} · ${app.tenantName(p.name)}</h3>
      <div class="nego-grid">
        <label class="field">
          <span class="field-label">${t('nego.rent')}</span>
          <input
            type="number"
            class="input"
            min="1"
            max="5000"
            step="1"
            value="${n.rent}"
            data-input="nego-rent"
            data-focus-key="nego-rent"
          />
          <span class="small muted">${t('nego.market', { v: F.money(market) })}</span>
        </label>
        <label class="field">
          <span class="field-label">${t('nego.lease')}</span>
          <select class="input" data-input="nego-lease" data-focus-key="nego-lease">
            ${leaseOpts.map((v) => html`<option value="${v}" ${v === n.lease ? 'selected' : ''}>${t('common.months', { n: v })}</option>`)}
          </select>
        </label>
        <label class="field">
          <span class="field-label">${t('nego.free')}</span>
          <select class="input" data-input="nego-free" data-focus-key="nego-free">
            ${frees.map((v) => html`<option value="${v}" ${v === n.free ? 'selected' : ''}>${v ? t('common.months', { n: v }) : t('nego.free0')}</option>`)}
          </select>
        </label>
        <label class="field">
          <span class="field-label">${t('nego.pct')}</span>
          <select class="input" data-input="nego-pct" data-focus-key="nego-pct">
            ${pcts.map((v) => html`<option value="${v}" ${Math.abs(v - n.pct) < 1e-9 ? 'selected' : ''}>${F.pct(v, 0)}</option>`)}
          </select>
        </label>
      </div>
      <p class="small muted">${t('nego.pctHint')}</p>
      ${result}
      <div class="row-actions end">
        <button
          type="button"
          class="btn btn-primary"
          data-action="negotiate"
          data-busy-guard="1"
          ${q.ok ? '' : 'disabled'}
        >
          ${icon('check')}${t('nego.submit')}
        </button>
      </div>
    </section>`;
  }

  function unitDialog(app) {
    const { s, t, F, B, E } = app;
    const id = app.ui.unitId;
    const u = E.UNIT[id];
    if (!s || !u) return null;
    const us = E.unitState(s, id);
    const l = us.lease;
    const info = html`<dl class="kv kv-4">
      <dt>${t('unitDlg.floor')}</dt>
      <dd>${t('floor.' + u.floor)}</dd>
      <dt>${t('unitDlg.area')}</dt>
      <dd>${t('common.m2', { v: u.area })}</dd>
      <dt>${t('unitDlg.type')}</dt>
      <dd>${t('unitType.' + u.type)}</dd>
      <dt>${t('unitDlg.loc')}</dt>
      <dd>×${F.num(u.loc, 2)}</dd>
      <dt>${t('unitDlg.kitchen')}</dt>
      <dd>${us.kitchen ? t('common.yes') : t('common.no')}</dd>
      <dt>${t('unitDlg.refurb')}</dt>
      <dd>${us.refurb} / ${B.leasing.refurbMax}</dd>
    </dl>`;
    let main;
    if (l) {
      const T = l.tenant;
      const F_ = B.formats[T.format];
      const inWin = E.inRenewalWindow(l, s.month);
      const renewal = inWin
        ? html`<section class="renewal">
            <h3 class="sub-title">${t('unitDlg.renewal')}</h3>
            <p class="small">${t('unitDlg.renewalHint', { end: l.end })}</p>
            <div class="choices choices-4">
              ${B.leasing.renewalOptions.map((c) => {
                const picked = l.renewal !== null && Math.abs(l.renewal - c) < 1e-9;
                return html`<button
                  type="button"
                  class="choice"
                  data-action="renewal"
                  data-change="${c}"
                  aria-pressed="${picked}"
                >
                  <b>${t('unitDlg.renewalChange', { v: F.pctSigned(c, 0) })}</b>
                  <span class="small muted">${t('unitDlg.renewalChance', { p: F.pct(E.renewalChance(l, c), 0) })}</span>
                </button>`;
              })}
            </div>
          </section>`
        : html`<p class="small muted">
            ${l.end >= B.game.months ? t('unitDlg.renewalLast') : t('unitDlg.renewalNotYet', { end: l.end })}
          </p>`;
      const comp = Math.round(B.leasing.terminationMonths * l.rent * u.area);
      main = html`<section>
          <h3 class="sub-title"><span class="swatch fmt-${T.format}"></span>${app.tenantName(T.name)}</h3>
          <dl class="kv kv-4">
            <dt>${t('unitDlg.format')}</dt>
            <dd>${t('format.' + T.format)}</dd>
            <dt>${t('unitDlg.quality')}</dt>
            <dd><span class="stars" aria-label="${F.num(T.quality, 2)}">${stars(T.quality)}</span></dd>
            <dt>${t('unitDlg.resilience')}</dt>
            <dd>${T.resilience}</dd>
            <dt>${t('unitDlg.rent')}</dt>
            <dd>${t('common.perM2', { v: F.money(l.rent) })}</dd>
            <dt>${t('unitDlg.monthlyRent')}</dt>
            <dd>${F.money(l.rent * u.area)}</dd>
            <dt>${t('unitDlg.pct')}</dt>
            <dd>${F.pct(l.pct, 0)}</dd>
            <dt>${t('unitDlg.term')}</dt>
            <dd>${t('unitDlg.termValue', { start: l.start, end: l.end })}</dd>
            <dt>${t('unitDlg.free')}</dt>
            <dd>${l.free ? t('common.months', { n: l.free }) : t('common.none')}</dd>
            <dt>${t('unitDlg.deposit')}</dt>
            <dd>${F.money(l.deposit)}</dd>
            <dt>${t('unitDlg.opens')}</dt>
            <dd>${t('common.monthN', { m: Math.max(1, l.opensAt) })}</dd>
            <dt>${t('unitDlg.sales')}</dt>
            <dd>${F.money(l.last.sales)}</dd>
            <dt>${t('unitDlg.burden')}</dt>
            <dd class="${l.last.burden > F_.healthy ? 'tone-bad' : ''}">
              ${t('unitDlg.burdenValue', { v: F.pct(l.last.burden, 1), h: F.pct(F_.healthy, 0) })}
            </dd>
          </dl>
          <div class="sat-line">
            <span>${t('unitDlg.sat')} ${F.num(l.sat, 0)}</span
            >${UI.views.bar(l.sat, 100, l.sat < 40 ? 'b-bad' : 'b-sat')}
          </div>
        </section>
        ${renewal}
        <section class="danger-zone">
          <p class="small muted">
            ${t('unitDlg.terminateHint', { cost: F.money(comp), n: B.leasing.terminationMonths, deposit: F.money(l.deposit) })}
          </p>
          <button type="button" class="btn btn-danger btn-sm" data-action="terminate">${t('unitDlg.terminate')}</button>
        </section>`;
    } else if (us.works) {
      main = html`<p class="chip">
        ${icon('wrench')}${t('unitDlg.worksTitle', { kind: t('reno.' + us.works.kind) })}
      </p>`;
    } else {
      const refurb = E.canRenovate(s, id, 'refurb');
      const kitchen = E.canRenovate(s, id, 'kitchen');
      const cands = s.prospects.filter((p) => E.fits(u, us, p.format));
      const n = app.ui.nego;
      const list = cands.length
        ? html`<ul class="prospects">
            ${cands.map((p) => {
              const picked = n && n.unitId === id && n.uid === p.uid;
              return html`<li class="prospect ${picked ? 'is-picked' : ''}">
                <span class="swatch fmt-${p.format}"></span>
                <div class="prospect-main">
                  <b>${app.tenantName(p.name)}</b> <span class="tag">${t('format.' + p.format)}</span>
                  <div class="small muted">
                    ${t('unitDlg.prospectMeta', { q: stars(p.quality), r: p.resilience, lease: p.leasePref, fitout: p.fitout })}
                  </div>
                  <div class="small muted">${t('unitDlg.prospectLeft', { n: p.patience, m: p.expires })}</div>
                </div>
                <button
                  type="button"
                  class="btn btn-sm ${picked ? 'btn-primary' : ''}"
                  data-action="pick-prospect"
                  data-uid="${p.uid}"
                  aria-pressed="${picked}"
                >
                  ${picked ? t('unitDlg.picked') : t('unitDlg.pick')}
                </button>
              </li>`;
            })}
          </ul>`
        : html`<p class="muted">${t('unitDlg.noProspects')}</p>`;
      main = html`<section>
          <h3 class="sub-title">${t('unitDlg.prospects')}</h3>
          ${list} ${n && n.unitId === id ? negoBox(app, u, us) : ''}
        </section>
        <section>
          <h3 class="sub-title">${t('unitDlg.renovate')}</h3>
          <p class="small muted">
            ${t('unitDlg.refurbHint', { wtp: F.pct(B.leasing.refurbWtp, 0), sales: F.pct(B.leasing.refurbSales, 0) })}
          </p>
          <div class="row-actions">
            <button
              type="button"
              class="btn btn-sm"
              data-action="renovate"
              data-kind="refurb"
              ${refurb.ok ? '' : 'disabled'}
            >
              ${t('unitDlg.refurbBtn', { cost: F.money(E.renovationCost(u, 'refurb')) })}
            </button>
            ${
              u.type === 'shop' && !us.kitchen
                ? html`<button
                    type="button"
                    class="btn btn-sm"
                    data-action="renovate"
                    data-kind="kitchen"
                    ${kitchen.ok ? '' : 'disabled'}
                    title="${t('unitDlg.kitchenHint')}"
                  >
                    ${t('unitDlg.kitchenBtn', { cost: F.money(E.renovationCost(u, 'kitchen')) })}
                  </button>`
                : ''
            }
          </div>
          ${!refurb.ok && refurb.error !== 'maxRefurb' ? html`<p class="small muted">${app.errText(refurb)}</p>` : ''}
        </section>`;
    }
    return {
      title: html`${t('unitDlg.title', { id })}
        <span class="tag">${l ? t('format.' + l.tenant.format) : t('floor.vacant')}</span>`,
      body: html`${info}${main}`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="unit">
        ${t('common.close')}
      </button>`
    };
  }

  // ———————————————————— 月末结算 ————————————————————

  function delta(app, cur, prev, kind) {
    if (prev === undefined || prev === null) return '';
    const { F } = app;
    const d = cur - prev;
    const txt = kind === 'pct' ? F.pctSigned(d, 1) : kind === 'int' ? F.signed(d, 0) : F.signed(d, 1);
    const cls = Math.abs(d) < 1e-9 ? '' : d > 0 ? 'tone-good' : 'tone-bad';
    return html`<span class="delta ${cls}">${app.t('settle.vs', { v: txt })}</span>`;
  }

  function settlement(app) {
    const { s, t, F, B } = app;
    const r = app.ui.report;
    if (!s || !r) return null;
    const prev = s.history[r.month - 2] || null;
    const metric = (label, value, d) =>
      html`<li class="metric"><span class="metric-label">${label}</span><b>${value}</b>${d}</li>`;
    const hl = [];
    if (r.signed) hl.push(['good', 'store', t('settle.signed', { n: r.signed })]);
    if (r.renewals.length) hl.push(['good', 'check', t('settle.renewed', { n: r.renewals.length })]);
    if (r.exits.length) hl.push(['bad', 'door', t('settle.exits', { n: r.exits.length })]);
    if (r.inspection) {
      hl.push(
        r.inspection.passed
          ? ['good', 'shield', t('settle.inspectionPass')]
          : ['bad', 'alert', t('settle.inspectionFail', { fine: F.money(B.safety.inspection.fine) })]
      );
    }
    if (r.accident) hl.push(['bad', 'alert', t('settle.accident')]);
    if (r.emergency) hl.push(['warn', 'cash', t('settle.emergency', { v: F.money(r.emergency) })]);
    if (r.events.length && !s.ended) hl.push(['info', 'event', t('settle.events', { n: s.pending.length })]);
    const sc = app.E.scoreOf(s);
    let next;
    if (s.ended)
      next = html`<button type="button" class="btn btn-primary" data-action="settle-ending">
        ${icon('trophy')}${t('settle.toEnding')}
      </button>`;
    else if (s.pending.length)
      next = html`<button type="button" class="btn btn-primary" data-action="settle-events">
        ${icon('event')}${t('settle.toEvents')}
      </button>`;
    else
      next = html`<button type="button" class="btn btn-primary" data-action="settle-close">
        ${icon('play')}${t('settle.next')}
      </button>`;
    return {
      title: html`${icon('calendar')} ${t('settle.title', { m: r.month })}`,
      body: html`<div class="settle-hero ${r.net >= 0 ? 'is-good' : 'is-bad'}">
          <span class="settle-label">${t('settle.net')}</span>
          <b class="settle-net" data-count="${r.net}">${F.moneySigned(r.net)}</b>
          <span class="small"
            >${t('settle.lineIncome', { v: F.money(r.totalIncome) })} ·
            ${t('settle.lineExpense', { v: F.money(r.totalExpense) })}</span
          >
          <span class="small">${t('settle.cash', { v: F.money(r.cashEnd) })}</span>
        </div>
        <h3 class="sub-title">${t('settle.metrics')}</h3>
        <ul class="metrics">
          ${metric(t('settle.traffic'), F.int(r.traffic), delta(app, r.traffic, prev && prev.traffic, 'int'))}
          ${metric(t('dash.occupancy'), F.pct(r.occupancy, 0), delta(app, r.occupancy, prev && prev.occupancy, 'pct'))}
          ${metric(t('dash.satisfaction'), F.num(r.satisfaction, 0), delta(app, r.satisfaction, prev && prev.satisfaction))}
          ${metric(t('dash.security'), F.num(r.security, 0), delta(app, r.security, prev && prev.security))}
          ${metric(t('dash.rep'), F.num(r.rep, 0), delta(app, r.rep, prev && prev.rep))}
          ${metric(t('dash.score'), F.num(r.score, 1), delta(app, r.score, prev && prev.score))}
        </ul>
        <h3 class="sub-title">${t('settle.highlights')}</h3>
        ${
          hl.length
            ? html`<ul class="highlights">
                ${hl.map(([k, ic, txt]) => html`<li class="hl hl-${k}">${icon(ic)}<span>${txt}</span></li>`)}
              </ul>`
            : html`<p class="muted">${t('settle.quiet')}</p>`
        }
        <p class="small muted">${t('settle.score', { v: F.num(sc.total, 1), g: sc.grade })}</p>`,
      footer: next
    };
  }

  // ———————————————————— 事件 ————————————————————

  function eventDialog(app) {
    const { s, t, F, B, E } = app;
    if (!s || !s.pending.length) return null;
    const ev = s.pending.find((x) => x.uid === app.ui.eventUid) || s.pending[0];
    app.ui.eventUid = ev.uid;
    const P = B.events[ev.id];
    const ctx = ev.ctx || {};
    const ctxLines = [];
    if (ctx.unitId) ctxLines.push(t('evt.ctx.unit', { unit: ctx.unitId }));
    if (ctx.tenant) ctxLines.push(t('evt.ctx.tenant', { tenant: app.tenantName(ctx.tenant) }));
    if (ctx.equip) ctxLines.push(t('evt.ctx.equip', { equip: t('equip.' + ctx.equip) }));
    if (ctx.dept) ctxLines.push(t('evt.ctx.dept', { dept: t('dept.' + ctx.dept) }));
    const opts = E.eventOptions(s, ev).map(({ opt, av }) => {
      const effects = app.rules.optionTexts(opt, t, F);
      const req = app.rules.requiresText(opt, t);
      let note = '';
      if (!av.ok)
        note =
          av.reason === 'cash'
            ? t('evt.noCash', { cost: F.money(av.cost) })
            : t('evt.needs', { req: req || app.errText({ error: av.reason }) });
      else if (av.forced) note = t('evt.forced');
      return html`<li class="option ${av.ok ? '' : 'is-disabled'}">
        <div class="option-main">
          <b>${t('event.' + ev.id + '.opt.' + opt.id)}</b>
          ${av.cost ? html`<span class="tag">${t('evt.cost', { v: F.money(av.cost) })}</span>` : ''}
          <ul class="effects">
            ${effects.map((x) => html`<li>${x}</li>`)}
          </ul>
          ${req && av.ok ? html`<p class="small muted">${t('evt.needs', { req })}</p>` : ''}
          ${note ? html`<p class="small ${av.ok ? 'tone-warn' : 'tone-bad'}">${note}</p>` : ''}
        </div>
        <button
          type="button"
          class="btn ${av.ok ? 'btn-primary' : ''}"
          data-action="event-choose"
          data-uid="${ev.uid}"
          data-opt="${opt.id}"
          data-busy-guard="1"
          ${av.ok ? '' : 'disabled'}
        >
          ${t('evt.choose')}
        </button>
      </li>`;
    });
    const more = s.pending.length - 1;
    return {
      title: html`<span class="tag tag-${P.kind}">${t('event.kind.' + P.kind)}</span>
        ${t('event.' + ev.id + '.title')}`,
      body: html`<p class="lead">${t('event.' + ev.id + '.desc')}</p>
        ${ctxLines.length ? html`<p class="chips">${ctxLines.map((x) => html`<span class="chip">${x}</span>`)}</p>` : ''}
        <ol class="options">
          ${opts}
        </ol>
        ${more > 0 ? html`<p class="small muted">${t('evt.queue', { n: more })}</p>` : ''}`,
      footer: ''
    };
  }

  // ———————————————————— 存档 ————————————————————

  function savesDialog(app) {
    const { t, F } = app;
    const slots = app.store.list();
    const rows = slots.map((x) => {
      const name = x.slot === 'auto' ? t('saves.auto') : t('saves.slot', { n: x.slot });
      let meta;
      if (x.status === 'empty') meta = html`<span class="muted">${t('saves.empty')}</span>`;
      else if (x.status === 'corrupt') {
        meta = html`<span class="tone-bad">${t('saves.corrupt', { reason: app.saveErrText(x) })}</span>
          <span class="small muted">${t('saves.corruptHint')}</span>`;
      } else {
        const sm = x.summary;
        meta = html`<span
            >${
              sm.ended
                ? t('saves.metaEnded', { grade: sm.ended.grade, score: F.num(sm.score, 1) })
                : t('saves.meta', { m: sm.month, cash: F.moneyShort(sm.cash), score: F.num(sm.score, 1) })
            }</span
          >
          <span class="small muted"
            >${t('diff.' + sm.difficulty)} · ${t('saves.time', { t: app.formatTime(x.savedAt) })}</span
          >`;
      }
      return html`<li class="slot slot-${x.status}" data-slot-row="${x.slot}">
        <div class="slot-main">
          <b>${name}</b>${x.slot === 'auto' ? html` <span class="small muted">${t('saves.autoHint')}</span>` : ''}
          <div class="slot-meta">${meta}</div>
        </div>
        <div class="row-actions">
          ${
            x.slot !== 'auto'
              ? html`<button
                  type="button"
                  class="btn btn-sm"
                  data-action="slot-save"
                  data-slot="${x.slot}"
                  ${app.s ? '' : 'disabled'}
                >
                  ${icon('save')}${t('saves.save')}
                </button>`
              : ''
          }
          <button
            type="button"
            class="btn btn-sm btn-primary"
            data-action="slot-load"
            data-slot="${x.slot}"
            ${x.status === 'ok' ? '' : 'disabled'}
          >
            ${t('saves.load')}
          </button>
          <button
            type="button"
            class="btn btn-sm btn-danger-ghost"
            data-action="slot-delete"
            data-slot="${x.slot}"
            ${x.status === 'empty' ? 'disabled' : ''}
            aria-label="${t('saves.delete') + ' · ' + name}"
          >
            ${icon('trash')}
          </button>
        </div>
      </li>`;
    });
    return {
      title: html`${icon('save')} ${t('saves.title')}`,
      body: html`${app.store.degraded ? html`<p class="notice notice-warn">${t('banner.storage')}</p>` : ''}
        <ul class="slots">
          ${rows}
        </ul>
        <div class="row-actions">
          <button type="button" class="btn" data-action="export-save" ${app.s ? '' : 'disabled'}>
            ${icon('download')}${t('saves.export')}
          </button>
          <button type="button" class="btn" data-action="import-save">${icon('upload')}${t('saves.import')}</button>
        </div>
        <p class="small muted">${t('saves.fileHint')}</p>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="saves">
        ${t('common.close')}
      </button>`
    };
  }

  // ———————————————————— 帮助 ————————————————————

  function helpContent(app, tab) {
    const { t, F, B } = app;
    const L = B.leasing;
    const Tr = B.traffic;
    const S = B.staff;
    const Eq = B.equipment;
    const M = B.marketing;
    const I = B.safety.inspection;
    const A = B.safety.accident;
    const Sc = B.score;
    if (tab === 'rules') {
      const P = {
        goal: { months: B.game.months, pass: B.game.passScore },
        month: {},
        leasing: {
          patience: L.patience,
          deposit: L.depositMonths,
          notice: L.renewalNotice,
          exitSat: L.earlyExitSat,
          lowMonths: L.earlyExitMonths,
          exitChance: F.pct(L.earlyExitChance, 0)
        },
        traffic: { ref: F.int(Tr.ref), crowd: Tr.crowdThreshold },
        ops: {
          skill: F.pct(S.skillBonus, 0),
          smooth: F.pct(S.indexSmoothing, 0),
          routine: F.pct(Eq.routineWearMul, 0),
          breakK: Eq.breakK
        },
        marketing: { decay: M.fatigueDecay, gain: M.fatigueGain, carry: F.pct(M.carryover, 0) },
        safety: {
          inspect: F.pct(I.chance, 0),
          fine: F.money(I.fine),
          deadline: I.deadline,
          fix: I.fixThreshold,
          lateFine: F.money(I.lateFine)
        },
        finance: {
          mgmt: F.money(B.finance.mgmtFeePerM2),
          share: F.pct(B.finance.ownerShare, 0),
          step: F.money(B.finance.loanStep),
          fee: F.pct(B.finance.emergencyFee, 0)
        }
      };
      return html`<p class="small muted">${t('help.intro')}</p>
        ${Object.keys(P).map(
          (k) =>
            html`<section class="help-sec">
              <h3 class="sub-title">${t('help.rules.' + k + '.title')}</h3>
              <p>${t('help.rules.' + k + '.body', P[k])}</p>
            </section>`
        )}`;
    }
    if (tab === 'formulas') {
      const N = B.tenants;
      const D = S.depts;
      const f = {
        attract: { exp: L.attractTrafficExp, repBase: L.attractRepBase, repK: L.attractRepK, alpha: Tr.trendAlpha },
        market: { refurb: L.refurbWtp },
        wtp: { qk: L.qualityRentK, noise: L.wtpNoise },
        chance: {
          spread: L.spread,
          min: F.pct(L.minChance, 0),
          max: F.pct(L.maxChance, 0),
          mismatch: F.pct(L.leaseMismatch, 0),
          freeShort: F.pct(L.freeShortfall, 0)
        },
        sales: { rs: L.refurbSales, q0: Tr.qualitySales[0], q1: Tr.qualitySales[1], el: Tr.salesElasticity },
        sat: { base: N.satBase, burdenK: N.burdenK, smooth: F.pct(N.smoothing, 0) },
        renewal: { mid: L.renewalSatMid, spread: L.renewalSatSpread, k: L.renewalChangeK, popup: L.popupRenewalMul },
        staff: {
          sBase: D.security.needBase,
          sPer: F.int(D.security.trafficPerHead),
          sAnchor: D.security.perAnchor,
          cBase: D.cleaning.needBase,
          cPer: F.int(D.cleaning.trafficPerHead),
          cDining: D.cleaning.perDining
        },
        wear: {
          routine: Eq.routineWearMul,
          e0: Eq.engWear[0],
          e1: Eq.engWear[1],
          cap: Eq.engCap,
          noise: F.pct(Eq.wearNoise, 0)
        },
        energy: { perM2: B.energy.perM2, ineff: B.energy.hvacInefficiency, perVisitor: B.energy.perVisitor },
        marketing: { carry: M.carryover },
        inspection: { mid: I.mid, spread: I.spread },
        accident: { base: F.pct(A.base, 2), fireK: A.fireK, secK: A.securityK, dining: A.diningK, crowdK: A.crowdK },
        owner: { base: F.money(B.difficulty.standard.ownerBase), share: F.pct(B.finance.ownerShare, 0) }
      };
      return html`<p class="small muted">${t('help.intro')}</p>
        <h3 class="sub-title">${t('help.formulas.title')}</h3>
        <ol class="formulas">
          ${Object.keys(f).map((k) => html`<li><code>${t('help.f.' + k, f[k])}</code></li>`)}
        </ol>`;
    }
    if (tab === 'params') {
      const diffRows = Object.keys(B.difficulty).map((k) => {
        const D = B.difficulty[k];
        return html`<tr>
          <th scope="row">${t('diff.' + k)}</th>
          <td>${F.money(D.cash)}</td>
          <td>${F.money(D.ownerBase)}</td>
          <td>${F.pct(D.occupancyStart, 0)}</td>
          <td>${F.money(D.loanLimit)} / ${F.pct(D.loanRate, 1)}</td>
          <td>×${D.badEventMul} / ×${D.goodEventMul}</td>
          <td>${F.money(D.profitTarget)}</td>
        </tr>`;
      });
      const fmtRows = Object.keys(B.formats).map((k) => {
        const Fm = B.formats[k];
        return html`<tr>
          <th scope="row">${t('format.' + k)}</th>
          <td>${t('common.perM2', { v: F.money(Fm.refRent) })}</td>
          <td>${t('common.perM2', { v: F.money(Fm.salesPerM2) })}</td>
          <td>${F.pct(Fm.healthy, 0)}</td>
          <td>${t('common.months', { n: Fm.fitout })}</td>
          <td>${t('common.months', { n: Fm.leasePref })}</td>
        </tr>`;
      });
      const groups = app.rules.paramRows(t, F);
      return html`<h3 class="sub-title">${t('help.diff.title')}</h3>
        <div class="table-wrap">
          <table class="table table-num">
            <thead>
              <tr>
                <th scope="col"></th>
                <th scope="col">${t('help.diff.cash')}</th>
                <th scope="col">${t('help.diff.owner')}</th>
                <th scope="col">${t('help.diff.occupancy')}</th>
                <th scope="col">${t('help.diff.loan')}</th>
                <th scope="col">${t('help.diff.events')}</th>
                <th scope="col">${t('help.diff.target')}</th>
              </tr>
            </thead>
            <tbody>
              ${diffRows}
            </tbody>
          </table>
        </div>
        <h3 class="sub-title">${t('help.formats.title')}</h3>
        <div class="table-wrap">
          <table class="table table-num">
            <thead>
              <tr>
                <th scope="col"></th>
                <th scope="col">${t('help.formats.rent')}</th>
                <th scope="col">${t('help.formats.sales')}</th>
                <th scope="col">${t('help.formats.healthy')}</th>
                <th scope="col">${t('help.formats.fitout')}</th>
                <th scope="col">${t('help.formats.lease')}</th>
              </tr>
            </thead>
            <tbody>
              ${fmtRows}
            </tbody>
          </table>
        </div>
        <h3 class="sub-title">${t('help.params.title')}</h3>
        ${groups.map(
          (g) =>
            html`<h4 class="mini-title">${g.title}</h4>
              <div class="table-wrap">
                <table class="table">
                  <thead>
                    <tr>
                      <th scope="col">${t('help.params.param')}</th>
                      <th scope="col">${t('help.params.value')}</th>
                      <th scope="col">${t('help.params.range')}</th>
                      <th scope="col">${t('help.params.unit')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${g.items.map(
                      (it) =>
                        html`<tr>
                          <th scope="row">${it.label}<br /><code class="small">${it.path}</code></th>
                          <td>${it.value}</td>
                          <td>${it.range}</td>
                          <td>${it.unit}</td>
                        </tr>`
                    )}
                  </tbody>
                </table>
              </div>`
        )}`;
    }
    if (tab === 'events') {
      const rows = app.rules.eventRows(t, F);
      return html`<p class="small muted">${t('help.intro')}</p>
        <ul class="event-table">
          ${rows.map(
            (r) =>
              html`<li class="event-card">
                <h3 class="sub-title">
                  <span class="tag tag-${r.kind}">${t('event.kind.' + r.kind)}</span> ${r.title}
                </h3>
                <p class="small">${r.desc}</p>
                <p class="small"><b>${t('help.colon', { v: t('help.events.trigger') })}</b>${r.trigger}</p>
                <p class="small muted">
                  ${r.cooldown ? t('help.events.cooldown', { n: r.cooldown }) : ''}
                  ${r.max ? ' · ' + t('help.events.max', { n: r.max }) : ''}
                </p>
                <ul class="effects">
                  ${r.options.map(
                    (o) =>
                      html`<li>
                        <b>${t('help.colon', { v: o.label })}</b>${o.effects.join(t('fx.sep'))}
                        ${o.requires ? html`<span class="muted">${t('help.paren', { v: o.requires })}</span>` : ''}
                      </li>`
                  )}
                </ul>
              </li>`
          )}
        </ul>`;
    }
    // score
    const weights = Object.keys(Sc.weights).map(
      (k) =>
        html`<tr>
          <th scope="row">${t('score.' + k)}</th>
          <td>${F.pct(Sc.weights[k], 0)}</td>
        </tr>`
    );
    const lin = (a) => a[0] + ' → 0, ' + a[1] + ' → 100';
    return html`<h3 class="sub-title">${t('help.score.title')}</h3>
      <p>
        ${t('help.score.body', {
          floor: F.money(Sc.profitFloor),
          occ: F.pct(Sc.occupancy[0], 0) + ' → 0, ' + F.pct(Sc.occupancy[1], 0) + ' → 100',
          traffic: lin(Sc.traffic),
          sat: lin(Sc.satisfaction),
          rep: lin(Sc.reputation),
          avgW: Sc.safety.avgWeight,
          restW: 1 - Sc.safety.avgWeight,
          incident: Sc.safety.incident,
          fail: Sc.safety.inspectionFail,
          acc: Sc.safety.accident
        })}
      </p>
      <p>
        ${t('help.score.grades', {
          grades: B.game.grades.map((g) => g[0] + ' ≥ ' + g[1]).join(' · '),
          pass: B.game.passScore,
          lossGrade: Sc.lossGrade
        })}
      </p>
      <h3 class="sub-title">${t('help.score.weights')}</h3>
      <div class="table-wrap">
        <table class="table table-num">
          <tbody>
            ${weights}
          </tbody>
        </table>
      </div>`;
  }

  function helpDialog(app) {
    const t = app.t;
    const tab = app.ui.helpTab || 'rules';
    const tabs = ['rules', 'formulas', 'params', 'events', 'score'];
    return {
      title: html`${icon('help')} ${t('help.title')}`,
      body: html`<div class="tabs tabs-inline" role="tablist" aria-label="${t('help.tabs')}">
          ${tabs.map(
            (k) =>
              html`<button
                type="button"
                role="tab"
                class="tab"
                data-action="help-tab"
                data-tab="${k}"
                aria-selected="${k === tab}"
              >
                ${t('help.tab.' + k)}
              </button>`
          )}
        </div>
        <div class="help-body" role="tabpanel">${helpContent(app, tab)}</div>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="help">
        ${t('common.close')}
      </button>`
    };
  }

  function shortcutsDialog(app) {
    const t = app.t;
    return {
      title: html`${icon('keyboard')} ${t('shortcuts.title')}`,
      body: html`<dl class="shortcuts">
        ${SHORTCUTS.map(
          ([k, key]) =>
            html`<dt><kbd>${k}</kbd></dt>
              <dd>${t('shortcuts.' + key)}</dd>`
        )}
      </dl>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="shortcuts">
        ${t('common.close')}
      </button>`
    };
  }

  // ———————————————————— 结局 ————————————————————

  function ending(app) {
    const { s, t, F, B } = app;
    if (!s || !s.ended) return null;
    const e = s.ended;
    const h = s.history;
    const months = h.map((r) => r.month);
    const parts = e.parts || {};
    const comment = t('end.comment.' + (['S', 'A', 'B', 'C', 'D', 'F'].includes(e.grade) ? e.grade : 'D'));
    const curves = [
      UI.lineChart({
        title: t('fin.chartCash'),
        months,
        series: [{ name: t('chart.cash'), cls: 's-cash', values: h.map((r) => r.cashEnd) }],
        format: (v) => F.moneyShort(v),
        zero: true,
        height: 180
      }),
      UI.lineChart({
        title: t('fin.chartOps'),
        months,
        series: [
          { name: t('chart.traffic'), cls: 's-traffic', values: h.map((r) => r.index) },
          { name: t('chart.occupancy'), cls: 's-occ', values: h.map((r) => r.occupancy) }
        ],
        format: (v) => F.num(v, 2),
        zero: true,
        height: 180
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
        yMax: 100,
        height: 180
      })
    ];
    return {
      title: html`${icon('trophy')} ${t('end.title')}`,
      body: html`<div class="ending-hero grade-${e.grade}">
          <div class="grade-badge" aria-label="${e.grade}">${e.grade}</div>
          <div>
            <p class="ending-score">${t('end.score', { v: F.num(e.score, 1) })}</p>
            <p>
              <span class="tag ${e.passed ? 'tag-good' : 'tag-bad'}"
                >${e.passed ? t('end.passed') : t('end.failed')}</span
              >
              ${t('end.reason', { v: t('end.reason.' + e.reason) })}
            </p>
            <p class="lead">${comment}</p>
            ${e.loss && e.reason === 'completed' ? html`<p class="tone-bad small">${t('end.loss', { g: B.score.lossGrade })}</p>` : ''}
          </div>
        </div>
        <h3 class="sub-title">${t('end.parts')}</h3>
        <ul class="parts">
          ${Object.keys(B.score.weights).map(
            (k) =>
              html`<li class="part">
                <span
                  >${t('end.partLine', { name: t('score.' + k), v: F.num(parts[k] || 0, 0), w: F.pct(B.score.weights[k], 0) })}</span
                >
                ${UI.views.bar(parts[k] || 0, 100, 'b-score')}
              </li>`
          )}
        </ul>
        <h3 class="sub-title">${t('end.stats')}</h3>
        <ul class="stat-list">
          <li>${t('end.stat.months', { v: e.month })}</li>
          <li>${t('end.stat.cumNet', { v: F.moneySigned(e.cumNet) })}</li>
          <li>${t('end.stat.signed', { v: s.stats.leasesSigned })}</li>
          <li>${t('end.stat.incidents', { v: s.stats.incidents })}</li>
          <li>${t('end.stat.accidents', { v: s.stats.accidents })}</li>
          <li>${t('end.stat.inspections', { v: s.stats.inspectionsFailed })}</li>
        </ul>
        <h3 class="sub-title">${t('end.curves')}</h3>
        <div class="charts-grid">${curves.map((c) => html`<div class="chart-box">${raw(c)}</div>`)}</div>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="ending">
          ${t('end.review')}
        </button>
        <button type="button" class="btn" data-action="export-save">${icon('download')}${t('end.export')}</button>
        <button type="button" class="btn btn-primary" data-action="new-game">
          ${icon('play')}${t('end.newGame')}
        </button>`
    };
  }

  // ———————————————————— 新手引导 ————————————————————

  function tour(app) {
    const t = app.t;
    const i = Math.max(0, Math.min(TOUR.length - 1, app.ui.tourStep || 0));
    const st = TOUR[i];
    const last = i === TOUR.length - 1;
    return {
      title: t('tour.' + st.key + '.title'),
      body: html`<p class="small muted">${t('tour.step', { n: i + 1, total: TOUR.length })}</p>
        <p>${t('tour.' + st.key + '.body')}</p>`,
      footer: html`<button type="button" class="btn btn-ghost" data-action="tour-skip">${t('tour.skip')}</button>
        <span class="spacer"></span>
        <button type="button" class="btn" data-action="tour-prev" ${i === 0 ? 'disabled' : ''}>
          ${t('tour.prev')}
        </button>
        <button type="button" class="btn btn-primary" data-action="${last ? 'tour-skip' : 'tour-next'}">
          ${last ? t('tour.done') : t('tour.next')}
        </button>`
    };
  }

  UI.dialogs = {
    welcome,
    newGame,
    unit: unitDialog,
    settlement,
    event: eventDialog,
    saves: savesDialog,
    help: helpDialog,
    shortcuts: shortcutsDialog,
    ending,
    tour,
    TOUR,
    SHORTCUTS,
    PCT_OPTIONS
  };
})(typeof self !== 'undefined' ? self : this);
