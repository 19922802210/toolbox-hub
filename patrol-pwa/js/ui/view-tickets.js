/**
 * 异常工单：列表（筛选 / 排序 / 搜索 / 超期高亮）、详情与时间线、新建 / 编辑、状态流转。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const F = root.PatrolFmt;
  const U = root.PatrolUtil;
  const T = root.PatrolTickets;
  const Photos = root.PatrolPhotos;
  const { html, icon, badge } = UI;
  const t = (k, p) => App.t(k, p);

  const state = { status: 'active', priority: 'all', areaId: 'all', overdue: false, q: '', sort: 'created_desc' };
  const STATUS_FILTERS = ['active', 'open', 'processing', 'review', 'closed', 'all'];
  const ACTION_ICON = {
    create: 'plus',
    start: 'play',
    submit: 'upload',
    close: 'check',
    reject: 'undo',
    sendBack: 'undo',
    edit: 'edit'
  };

  function overdueBadge(tk, now) {
    if (!T.isOverdue(tk, now)) return '';
    const days = Math.max(1, Math.round(T.overdueBy(tk, now) / U.DAY_MS));
    const hours = Math.max(1, Math.round(T.overdueBy(tk, now) / 3600000));
    return badge(
      'danger',
      T.overdueBy(tk, now) >= U.DAY_MS ? t('ticket.overdueDays', { n: days }) : t('ticket.overdueHours', { n: hours })
    );
  }

  function ticketCard(tk, areas, now) {
    const area = tk.areaId && areas.get(tk.areaId);
    const photos = T.allPhotoIds(tk).length;
    return html`<li>
      <a
        class="ticket-card ${T.isOverdue(tk, now) && tk.status !== 'closed' ? 'is-overdue' : ''}"
        href="#/ticket/${tk.id}"
      >
        <div class="ticket-top">
          <span class="ticket-no">${tk.no}</span>${badge(F.ticketBadge(tk.status), F.ticketStatus(tk.status))}${badge(
            F.priorityBadge(tk.priority),
            F.priority(tk.priority)
          )}${overdueBadge(tk, now)}
        </div>
        <h3>${tk.title}</h3>
        <p class="muted small">
          ${[
            tk.location || (area ? area.name : ''),
            tk.assignee ? t('ticket.assigneeShort', { name: tk.assignee }) : t('ticket.unassigned')
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p class="muted small ticket-foot">
          <span>${t('ticket.createdShort', { by: tk.createdBy, when: F.when(tk.createdAt, now) })}</span>${
            tk.dueAt ? html`<span>${t('ticket.dueShort', { when: F.dateTime(tk.dueAt) })}</span>` : ''
          }${photos ? html`<span>${icon('camera')}${photos}</span>` : ''}
        </p>
      </a>
    </li>`;
  }

  async function resultsHtml() {
    const [all, areas] = await Promise.all([App.svc.listTickets(), App.svc.listAreas()]);
    const now = Date.now();
    const list = T.sort(T.filter(all, state, now), state.sort);
    const am = U.indexById(areas);
    if (!all.length)
      return UI.empty(
        'ticket',
        t('ticket.emptyTitle'),
        t('ticket.emptyDesc'),
        html`<button type="button" class="btn btn-primary" data-action="tickets:new">
          ${icon('plus')}${t('ticket.new')}
        </button>`
      );
    if (!list.length) return UI.empty('search', t('ticket.noMatch'), t('ticket.noMatchDesc'));
    return html`<p class="muted small" role="status">${t('ticket.count', { n: list.length, total: all.length })}</p>
      <ul class="ticket-list" role="list">
        ${list.map((tk) => ticketCard(tk, am, now))}
      </ul>`;
  }

  async function refreshResults() {
    const box = UI.$('#ticket-results');
    if (!box) return;
    box.innerHTML = UI.toHtml(await resultsHtml());
  }

  App.view('tickets', {
    title: () => t('nav.tickets'),
    async render() {
      const [all, areas] = await Promise.all([App.svc.listTickets(), App.svc.listAreas()]);
      const now = Date.now();
      const counts = {};
      for (const s of STATUS_FILTERS) counts[s] = T.filter(all, { status: s }, now).length;
      const overdueN = T.filter(all, { status: 'active', overdue: true }, now).length;
      const sel = (v, cur) => UI.raw(v === cur ? 'selected' : '');
      return html`<div class="toolbar">
          <div class="search">
            ${icon('search')}<input
              type="search"
              id="ticket-q"
              value="${state.q}"
              data-input="tickets:q"
              placeholder="${t('ticket.searchPlaceholder')}"
              aria-label="${t('ticket.search')}"
            />
          </div>
          <button type="button" class="btn btn-primary" data-action="tickets:new">
            ${icon('plus')}<span>${t('ticket.new')}</span>
          </button>
        </div>
        <div class="chips" role="group" aria-label="${t('ticket.statusFilter')}">
          ${STATUS_FILTERS.map(
            (s) =>
              html`<button
                type="button"
                class="chip-btn"
                data-action="tickets:status"
                data-value="${s}"
                aria-pressed="${state.status === s ? 'true' : 'false'}"
              >
                ${t('ticket.filter.' + s)}<span class="chip-count">${counts[s]}</span>
              </button>`
          )}
        </div>
        <div class="filters">
          <label class="select-wrap"
            ><span class="sr-only">${t('ticket.priorityFilter')}</span
            ><select data-change="tickets:priority" aria-label="${t('ticket.priorityFilter')}">
              <option value="all" ${sel('all', state.priority)}>${t('ticket.allPriorities')}</option>
              ${T.PRIORITIES.slice()
                .reverse()
                .map((p) => html`<option value="${p}" ${sel(p, state.priority)}>${F.priority(p)}</option>`)}
            </select></label
          >
          <label class="select-wrap"
            ><span class="sr-only">${t('ticket.areaFilter')}</span
            ><select data-change="tickets:area" aria-label="${t('ticket.areaFilter')}">
              <option value="all" ${sel('all', state.areaId)}>${t('ticket.allAreas')}</option>
              ${areas.map((a) => html`<option value="${a.id}" ${sel(a.id, state.areaId)}>${a.name}</option>`)}
            </select></label
          >
          <label class="select-wrap"
            ><span class="sr-only">${t('ticket.sort')}</span
            ><select data-change="tickets:sort" aria-label="${t('ticket.sort')}">
              ${T.SORTS.map((s) => html`<option value="${s}" ${sel(s, state.sort)}>${t('ticket.sortBy.' + s)}</option>`)}
            </select></label
          >
          <label class="check"
            ><input type="checkbox" data-change="tickets:overdue" ${UI.raw(state.overdue ? 'checked' : '')} /><span
              >${t('ticket.onlyOverdue', {
                n: overdueN
              })}</span
            ></label
          >
        </div>
        <div id="ticket-results">${await resultsHtml()}</div>`;
    }
  });

  const searchLater = UI.debounce(() => refreshResults().catch(UI.showError), 200);

  App.on({
    'tickets:q': (el) => {
      state.q = el.value;
      searchLater();
    },
    'tickets:status': async (el) => {
      state.status = el.dataset.value;
      UI.$$('[data-action="tickets:status"]').forEach((b) =>
        b.setAttribute('aria-pressed', b === el ? 'true' : 'false')
      );
      await refreshResults();
    },
    'tickets:priority': async (el) => {
      state.priority = el.value;
      await refreshResults();
    },
    'tickets:area': async (el) => {
      state.areaId = el.value;
      await refreshResults();
    },
    'tickets:sort': async (el) => {
      state.sort = el.value;
      await refreshResults();
    },
    'tickets:overdue': async (el) => {
      state.overdue = el.checked;
      await refreshResults();
    },
    'tickets:new': () => ticketForm(null)
  });

  // ---------- 新建 / 编辑 ----------

  function peopleDatalist(id) {
    const names = new Set((App.people || []).map((p) => p.name));
    return html`<datalist id="${id}">${Array.from(names).map((n) => html`<option value="${n}"></option>`)}</datalist>`;
  }

  async function ticketForm(ticket) {
    const m = await App.svc.baseMaps();
    const isNew = !ticket;
    const now = Date.now();
    const tk = ticket || {
      title: '',
      description: '',
      areaId: '',
      pointId: '',
      location: '',
      priority: App.settings.defaultPriority,
      assignee: '',
      dueAt: T.defaultDue(App.settings.defaultPriority, now, App.settings.slaHours)
    };
    const sel = (v, cur) => UI.raw(v === cur ? 'selected' : '');
    const points = U.sortBy(m.points, (p) => p.code);
    const pointOptions = (areaId) =>
      html`<option value="">${t('ticket.noPoint')}</option>
        ${points
          .filter((p) => !areaId || p.areaId === areaId)
          .map((p) => html`<option value="${p.id}" ${sel(p.id, tk.pointId)}>${p.code} · ${p.name}</option>`)}`;
    App.ticketFormPoints = pointOptions;
    const d = UI.openDialog({
      title: isNew ? t('ticket.newTitle') : t('ticket.editTitle', { no: ticket.no }),
      size: 'lg',
      body: html`<div class="form-grid">
        <div class="field span-2" data-field="title">
          <label for="tf-title">${t('ticket.fieldTitle')}</label
          ><input id="tf-title" name="title" required maxlength="80" value="${tk.title}" autofocus />
        </div>
        <div class="field span-2" data-field="description">
          <label for="tf-desc">${t('ticket.fieldDesc')}</label
          ><textarea id="tf-desc" name="description" rows="3" maxlength="1000">${tk.description}</textarea>
        </div>
        <div class="field" data-field="areaId">
          <label for="tf-area">${t('ticket.fieldArea')}</label
          ><select id="tf-area" name="areaId" data-change="ticketform:area">
            <option value="">${t('ticket.noArea')}</option>
            ${m.areas.map((a) => html`<option value="${a.id}" ${sel(a.id, tk.areaId)}>${a.name}</option>`)}
          </select>
        </div>
        <div class="field" data-field="pointId">
          <label for="tf-point">${t('ticket.fieldPoint')}</label
          ><select id="tf-point" name="pointId" data-change="ticketform:point">
            ${pointOptions(tk.areaId)}
          </select>
        </div>
        <div class="field span-2" data-field="location">
          <label for="tf-loc">${t('ticket.fieldLocation')}</label
          ><input
            id="tf-loc"
            name="location"
            maxlength="120"
            value="${tk.location}"
            placeholder="${t('ticket.locationPlaceholder')}"
          />
        </div>
        <div class="field" data-field="priority">
          <label for="tf-pri">${t('ticket.fieldPriority')}</label
          ><select id="tf-pri" name="priority" data-change="ticketform:priority">
            ${T.PRIORITIES.map((p) => html`<option value="${p}" ${sel(p, tk.priority)}>${F.priority(p)}</option>`)}
          </select>
        </div>
        <div class="field" data-field="assignee">
          <label for="tf-assignee">${t('ticket.fieldAssignee')}</label
          ><input
            id="tf-assignee"
            name="assignee"
            maxlength="40"
            list="tf-people"
            value="${tk.assignee}"
          />${peopleDatalist('tf-people')}
        </div>
        <div class="field" data-field="dueAt">
          <label for="tf-due">${t('ticket.fieldDue')}</label
          ><input
            id="tf-due"
            name="dueAt"
            type="datetime-local"
            value="${U.toLocalInput(tk.dueAt)}"
            ${UI.raw(isNew ? 'data-auto="1"' : '')}
            data-change="ticketform:due"
          />
          <p class="hint">${t('ticket.dueHint')}</p>
        </div>
        ${
          isNew
            ? html`<div class="field" data-field="photos">
                <label for="tf-photos">${t('ticket.fieldPhotos')}</label
                ><input id="tf-photos" name="photos" type="file" accept="image/*" multiple />
                <p class="hint">${t('photo.compressHint')}</p>
              </div>`
            : ''
        }
      </div>`,
      actions: html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button
        ><button type="submit" class="btn btn-primary">${isNew ? t('ticket.create') : t('common.save')}</button>`,
      onSubmit: async (form, data) => {
        const due = U.fromLocalInput(data.get('dueAt'));
        if (Number.isNaN(due))
          throw U.makeError('validation', { errors: [{ field: 'dueAt', code: 'ticket_bad_due' }] });
        const fields = {
          title: data.get('title'),
          description: data.get('description'),
          areaId: data.get('areaId') || null,
          pointId: data.get('pointId') || null,
          location: data.get('location'),
          priority: data.get('priority'),
          assignee: data.get('assignee'),
          dueAt: due
        };
        const by = (App.currentPerson() || {}).name || t('ticket.someone');
        if (isNew) {
          const files = form.querySelector('#tf-photos').files;
          const res = await Photos.compressAll(files);
          if (res.failed) UI.toast(t('photo.someFailed', { n: res.failed }), { type: 'warn' });
          const created = await App.svc.createTicket({ fields, photos: res.photos, by });
          UI.toast(t('ticket.created', { no: created.no }), { type: 'ok' });
          setTimeout(() => App.go('#/ticket/' + created.id), 0);
        } else {
          await App.svc.editTicket({ ticketId: ticket.id, patch: fields, by });
          UI.toast(t('common.saved'), { type: 'ok' });
          setTimeout(() => App.refresh(), 0);
        }
      }
    });
    return d.result;
  }

  App.on({
    'ticketform:area': (el) => {
      const sel = UI.$('#tf-point', el.form);
      if (sel) sel.innerHTML = UI.toHtml(App.ticketFormPoints(el.value));
    },
    'ticketform:point': async (el) => {
      // 选了点位但位置还空着时，自动填上「区域 · 点位」
      const loc = UI.$('#tf-loc', el.form);
      if (!el.value || !loc || loc.value) return;
      const m = await App.svc.baseMaps();
      const p = m.pointsById.get(el.value);
      const a = p && m.areasById.get(p.areaId);
      if (p) loc.value = (a ? a.name + ' · ' : '') + p.name;
    },
    'ticketform:priority': (el) => {
      const due = UI.$('#tf-due', el.form);
      if (due && due.dataset.auto)
        due.value = U.toLocalInput(T.defaultDue(el.value, Date.now(), App.settings.slaHours));
    },
    'ticketform:due': (el) => {
      delete el.dataset.auto;
    }
  });

  // ---------- 详情 ----------

  function eventLine(ev) {
    const key = 'ticket.event.' + ev.action;
    const changes = ev.changes ? ev.changes.map((c) => t('ticket.field.' + c)).join(t('common.listSep')) : '';
    return html`<li class="tl-item tl-${ev.action}">
      <span class="tl-dot" aria-hidden="true">${icon(ACTION_ICON[ev.action] || 'dot')}</span>
      <div class="tl-body">
        <p>
          <strong>${ev.by || t('ticket.someone')}</strong> ${t(key, { changes })}${
            ev.to && ev.from && ev.from !== ev.to
              ? html` <span class="muted small">${F.ticketStatus(ev.from)} → ${F.ticketStatus(ev.to)}</span>`
              : ''
          }
        </p>
        ${ev.note ? html`<p class="tl-note">${ev.note}</p>` : ''} ${Photos.thumbs(ev.photoIds)}
        <time class="muted small" datetime="${new Date(ev.at).toISOString()}">${F.dateTime(ev.at)}</time>
      </div>
    </li>`;
  }

  App.view('ticket', {
    title: () => t('ticket.title'),
    async render(params) {
      const tk = await App.svc.getTicket(params[0]);
      const m = await App.svc.baseMaps();
      const now = Date.now();
      const area = tk.areaId && m.areasById.get(tk.areaId);
      const point = tk.pointId && m.pointsById.get(tk.pointId);
      const actions = T.availableActions(tk.status);
      const row = (label, value) =>
        value
          ? html`<div>
              <dt>${label}</dt>
              <dd>${value}</dd>
            </div>`
          : '';
      return html`<div class="page-actions">
          <a class="btn btn-ghost btn-sm" href="#/tickets">${icon('chevron-left')}${t('common.back')}</a>
        </div>
        <section class="card ticket-detail ${T.isOverdue(tk, now) && tk.status !== 'closed' ? 'is-overdue' : ''}">
          <div class="ticket-top">
            <span class="ticket-no">${tk.no}</span>${badge(F.ticketBadge(tk.status), F.ticketStatus(tk.status))}${badge(
              F.priorityBadge(tk.priority),
              F.priority(tk.priority)
            )}${overdueBadge(tk, now)}
          </div>
          <h2>${tk.title}</h2>
          ${tk.description ? html`<p class="ticket-desc">${tk.description}</p>` : ''}
          <dl class="meta-grid">
            ${row(t('ticket.fieldLocation'), tk.location)} ${row(t('ticket.fieldArea'), area ? area.name : '')}
            ${row(t('ticket.fieldPoint'), point ? point.code + ' · ' + point.name : '')}
            ${row(t('ticket.fieldAssignee'), tk.assignee || t('ticket.unassigned'))}
            ${row(t('ticket.fieldDue'), tk.dueAt ? F.dateTime(tk.dueAt) : t('ticket.noDue'))}
            ${row(t('ticket.createdAt'), F.dateTime(tk.createdAt) + ' · ' + tk.createdBy)}
            ${tk.closedAt ? row(t('ticket.closedAt'), F.dateTime(tk.closedAt) + ' · ' + t('ticket.handleTime', { d: F.duration(tk.closedAt - tk.createdAt) })) : ''}
            ${tk.renumberedFrom ? row(t('ticket.renumbered'), tk.renumberedFrom) : ''}
          </dl>
          ${
            tk.source
              ? html`<p class="small">
                  <a class="link" href="#/record/${tk.source.runId}">${icon('list')}${t('ticket.fromRecord')}</a>
                </p>`
              : ''
          }
          ${
            tk.photoIds.length
              ? html`<h3 class="section-title">${t('ticket.photos')}</h3>
                  ${Photos.thumbs(tk.photoIds)}`
              : ''
          }
          ${tk.photosPurged ? html`<p class="muted small">${t('photo.purgedN', { n: tk.photosPurged })}</p>` : ''}
          <div class="ticket-actions">
            ${actions.map(
              (a) =>
                html`<button
                  type="button"
                  class="btn ${a === 'reject' || a === 'sendBack' ? 'btn-secondary' : 'btn-primary'}"
                  data-action="ticket:transition"
                  data-id="${tk.id}"
                  data-transition="${a}"
                >
                  ${icon(ACTION_ICON[a])}${t('ticket.action.' + a)}
                </button>`
            )}
            ${tk.status !== 'closed' ? html`<button type="button" class="btn btn-ghost" data-action="ticket:edit" data-id="${tk.id}">${icon('edit')}${t('common.edit')}</button>` : ''}
            <button type="button" class="btn btn-ghost btn-danger-text" data-action="ticket:delete" data-id="${tk.id}">
              ${icon('trash')}${t('common.delete')}
            </button>
          </div>
        </section>
        <section class="card">
          <h3 class="section-title">${t('ticket.timeline')}</h3>
          <ol class="timeline" role="list">
            ${tk.events.slice().reverse().map(eventLine)}
          </ol>
        </section>`;
    }
  });

  async function transitionDialog(ticketId, action) {
    const tk = await App.svc.getTicket(ticketId);
    const tr = T.TRANSITIONS[action];
    const me = App.currentPerson();
    const withPhotos = action === 'submit';
    return UI.openDialog({
      title: t('ticket.action.' + action),
      body: html`<p class="muted small">${tk.no} · ${tk.title}</p>
        <div class="field" data-field="by">
          <label for="tr-by">${t('ticket.operator')}</label
          ><input
            id="tr-by"
            name="by"
            required
            maxlength="40"
            list="tr-people"
            value="${me ? me.name : ''}"
          />${peopleDatalist('tr-people')}
        </div>
        <div class="field" data-field="note">
          <label for="tr-note">${tr.noteRequired ? t('ticket.noteRequired') : t('ticket.noteOptional')}</label
          ><textarea
            id="tr-note"
            name="note"
            rows="3"
            maxlength="500"
            ${UI.raw(tr.noteRequired ? 'required' : '')}
            placeholder="${t('ticket.notePlaceholder.' + action)}"
          ></textarea>
        </div>
        ${
          withPhotos
            ? html`<div class="field" data-field="photos">
                <label for="tr-photos">${t('ticket.afterPhotos')}</label
                ><input id="tr-photos" name="photos" type="file" accept="image/*" multiple />
                <p class="hint">${t('photo.compressHint')}</p>
              </div>`
            : ''
        }`,
      actions: html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button
        ><button type="submit" class="btn btn-primary">${t('ticket.action.' + action)}</button>`,
      onSubmit: async (form, data) => {
        let photos = [];
        if (withPhotos) {
          const res = await Photos.compressAll(form.querySelector('#tr-photos').files);
          if (res.failed) UI.toast(t('photo.someFailed', { n: res.failed }), { type: 'warn' });
          photos = res.photos;
        }
        try {
          await App.svc.transitionTicket({ ticketId, action, by: data.get('by'), note: data.get('note'), photos });
        } catch (err) {
          if (err.code === 'ticket_note_required')
            throw U.makeError('validation', { errors: [{ field: 'note', code: 'ticket_note_required' }] });
          if (err.code === 'ticket_by_required')
            throw U.makeError('validation', { errors: [{ field: 'by', code: 'ticket_by_required' }] });
          throw err;
        }
        UI.toast(t('ticket.transitioned.' + action), { type: 'ok' });
        setTimeout(() => App.refresh(), 0);
      }
    }).result;
  }

  App.on({
    'ticket:transition': (el) => transitionDialog(el.dataset.id, el.dataset.transition),
    'ticket:edit': async (el) => ticketForm(await App.svc.getTicket(el.dataset.id)),
    'ticket:delete': async (el) => {
      const tk = await App.svc.getTicket(el.dataset.id);
      const ok = await UI.confirmDialog({
        title: t('ticket.deleteTitle'),
        message: t('ticket.deleteMsg', { no: tk.no }),
        confirmText: t('common.delete'),
        danger: true
      });
      if (!ok) return;
      await App.svc.deleteTicket({ ticketId: tk.id });
      UI.toast(t('ticket.deleted', { no: tk.no }), { type: 'ok' });
      App.go('#/tickets');
    }
  });
})(typeof self !== 'undefined' ? self : this);
