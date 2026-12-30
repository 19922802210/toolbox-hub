/**
 * 基础数据：点位、区域、检查项、点位类型（检查项模板）、路线（有序点位 + 计划时间）、巡检人员。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const F = root.PatrolFmt;
  const U = root.PatrolUtil;
  const S = root.PatrolSchedule;
  const Svc = root.PatrolService;
  const { html, icon } = UI;
  const t = (k, p) => App.t(k, p);

  const TABS = ['points', 'areas', 'items', 'templates', 'routes', 'people'];
  const pointFilter = { q: '', areaId: 'all' };

  function tabNav(active) {
    return html`<nav class="subtabs scroll-x" aria-label="${t('setup.tabsLabel')}">
      ${TABS.map(
        (k) =>
          html`<a class="subtab" href="#/setup/${k}" ${UI.raw(k === active ? 'aria-current="page"' : '')}
            >${t('setup.tab.' + k)}</a
          >`
      )}<a class="subtab" href="#/labels">${icon('qr')}${t('setup.tab.labels')}</a>
    </nav>`;
  }

  function head(title, desc, actions) {
    return html`<div class="section-head">
      <div>
        <h2>${title}</h2>
        ${desc ? html`<p class="muted small">${desc}</p>` : ''}
      </div>
      <div class="section-actions">${actions}</div>
    </div>`;
  }

  function rowActions(kind, id) {
    return html`<div class="row-actions">
      <button type="button" class="btn btn-ghost btn-sm" data-action="setup:edit" data-kind="${kind}" data-id="${id}">
        ${icon('edit')}<span>${t('common.edit')}</span></button
      ><button
        type="button"
        class="btn btn-ghost btn-sm btn-danger-text"
        data-action="setup:delete"
        data-kind="${kind}"
        data-id="${id}"
      >
        ${icon('trash')}<span>${t('common.delete')}</span>
      </button>
    </div>`;
  }

  const addBtn = (kind, label) =>
    html`<button type="button" class="btn btn-primary" data-action="setup:add" data-kind="${kind}">
      ${icon('plus')}<span>${label}</span>
    </button>`;

  // ---------- 各标签页 ----------

  async function pointsTab(m) {
    const tplName = (id) => (id && m.templatesById.get(id) ? m.templatesById.get(id).name : t('point.noType'));
    if (!m.areas.length)
      return html`${head(t('setup.tab.points'), t('point.desc'), '')}${UI.empty(
        'map',
        t('point.needArea'),
        t('point.needAreaDesc'),
        html`<a class="btn btn-primary" href="#/setup/areas">${t('area.add')}</a>`
      )}`;
    const q = pointFilter.q.trim().toLowerCase();
    const list = U.sortBy(m.points, (p) => p.code).filter(
      (p) =>
        (pointFilter.areaId === 'all' || p.areaId === pointFilter.areaId) &&
        (!q || (p.name + ' ' + p.code + ' ' + (p.location || '')).toLowerCase().includes(q))
    );
    const groups = m.areas
      .map((a) => ({ area: a, points: list.filter((p) => p.areaId === a.id) }))
      .filter((g) => g.points.length);
    const body = !m.points.length
      ? UI.empty('pin', t('point.emptyTitle'), t('point.emptyDesc'), addBtn('point', t('point.add')))
      : !list.length
        ? UI.empty('search', t('point.noMatch'), '')
        : groups.map(
            (g) =>
              html`<section class="group">
                <h3 class="group-title">
                  ${g.area.name}<span class="muted small">${t('point.countN', { n: g.points.length })}</span>
                </h3>
                <ul class="data-list" role="list">
                  ${g.points.map((p) => {
                    const items = Svc.effectiveItems(p, m.templatesById, m.itemsById);
                    return html`<li class="data-row">
                      <code class="code-chip">${p.code}</code>
                      <div class="data-main">
                        <strong>${p.name}</strong
                        ><span class="muted small"
                          >${[p.location, tplName(p.templateId), t('point.itemsN', { n: items.length })]
                            .filter(Boolean)
                            .join(' · ')}</span
                        >
                      </div>
                      ${rowActions('point', p.id)}
                    </li>`;
                  })}
                </ul>
              </section>`
          );
    return html`${head(
        t('setup.tab.points'),
        t('point.desc'),
        html`<a class="btn btn-secondary" href="#/labels">${icon('qr')}<span>${t('point.printLabels')}</span></a
          >${addBtn('point', t('point.add'))}`
      )}
      <div class="filters">
        <div class="search">
          ${icon('search')}<input
            type="search"
            value="${pointFilter.q}"
            data-input="setup:pointQ"
            placeholder="${t('point.search')}"
            aria-label="${t('point.search')}"
          />
        </div>
        <label class="select-wrap"
          ><span class="sr-only">${t('ticket.areaFilter')}</span
          ><select data-change="setup:pointArea" aria-label="${t('ticket.areaFilter')}">
            <option value="all">${t('ticket.allAreas')}</option>
            ${m.areas.map((a) => html`<option value="${a.id}" ${UI.raw(pointFilter.areaId === a.id ? 'selected' : '')}>${a.name}</option>`)}
          </select></label
        >
      </div>
      <div id="point-results">${body}</div>`;
  }

  function areasTab(m) {
    const count = (id) => m.points.filter((p) => p.areaId === id).length;
    return html`${head(t('setup.tab.areas'), t('area.desc'), addBtn('area', t('area.add')))}${
      m.areas.length
        ? html`<ul class="data-list" role="list">
            ${m.areas.map(
              (a) =>
                html`<li class="data-row">
                  <div class="data-main">
                    <strong>${a.name}</strong
                    ><span class="muted small"
                      >${[a.note, t('point.countN', { n: count(a.id) })].filter(Boolean).join(' · ')}</span
                    >
                  </div>
                  ${rowActions('area', a.id)}
                </li>`
            )}
          </ul>`
        : UI.empty('map', t('area.emptyTitle'), t('area.emptyDesc'), addBtn('area', t('area.add')))
    }`;
  }

  function itemsTab(m) {
    const usage = (id) => ({
      templates: m.templates.filter((x) => x.itemIds.includes(id)).length,
      points: m.points.filter((p) => (p.itemIds || []).includes(id)).length
    });
    return html`${head(t('setup.tab.items'), t('item.desc'), addBtn('item', t('item.add')))}${
      m.items.length
        ? html`<ul class="data-list" role="list">
            ${m.items.map((it) => {
              const u = usage(it.id);
              return html`<li class="data-row">
                <div class="data-main">
                  <strong>${it.name}</strong
                  ><span class="muted small">${[it.hint, t('item.usage', u)].filter(Boolean).join(' · ')}</span>
                </div>
                ${rowActions('item', it.id)}
              </li>`;
            })}
          </ul>`
        : UI.empty('check-all', t('item.emptyTitle'), t('item.emptyDesc'), addBtn('item', t('item.add')))
    }`;
  }

  function templatesTab(m) {
    return html`${head(t('setup.tab.templates'), t('template.desc'), addBtn('template', t('template.add')))}${
      m.templates.length
        ? html`<ul class="data-list" role="list">
            ${m.templates.map((tp) => {
              const n = m.points.filter((p) => p.templateId === tp.id).length;
              return html`<li class="data-row">
                <div class="data-main">
                  <strong>${tp.name}<span class="muted small"> · ${t('template.usedBy', { n })}</span></strong
                  ><span class="chip-row"
                    >${tp.itemIds
                      .map((id) => m.itemsById.get(id))
                      .filter(Boolean)
                      .map((it) => html`<span class="tag">${it.name}</span>`)}</span
                  >
                </div>
                ${rowActions('template', tp.id)}
              </li>`;
            })}
          </ul>`
        : UI.empty('layers', t('template.emptyTitle'), t('template.emptyDesc'), addBtn('template', t('template.add')))
    }`;
  }

  async function routesTab(m) {
    const routes = await App.svc.listRoutes();
    const now = Date.now();
    return html`${head(t('setup.tab.routes'), t('route.desc'), addBtn('route', t('route.add')))}${
      routes.length
        ? html`<ul class="data-list" role="list">
            ${routes.map((r) => {
              const plan = S.planAt(r, now);
              const names = r.pointIds.map((id) => m.pointsById.get(id)).filter(Boolean);
              return html`<li class="data-row data-row-top">
                <div class="data-main">
                  <strong
                    >${r.name}${
                      plan && !plan.enabled ? html` <span class="badge badge-muted">${t('route.disabled')}</span>` : ''
                    }</strong
                  ><span class="muted small">${F.plan(plan)}</span
                  ><span class="muted small route-points"
                    >${t('route.pointList', { n: names.length, names: names.map((p) => p.name).join(' → ') })}</span
                  >${r.note ? html`<span class="muted small">${r.note}</span>` : ''}
                </div>
                ${rowActions('route', r.id)}
              </li>`;
            })}
          </ul>`
        : UI.empty(
            'route',
            t('route.emptyTitle'),
            m.points.length ? t('route.emptyDesc') : t('route.needPoints'),
            m.points.length
              ? addBtn('route', t('route.add'))
              : html`<a class="btn btn-primary" href="#/setup/points">${t('point.add')}</a>`
          )
    }`;
  }

  function peopleTab() {
    const cur = App.settings.currentPersonId;
    const people = App.people || [];
    return html`${head(t('setup.tab.people'), t('person.desc'), addBtn('person', t('person.add')))}${
      people.length
        ? html`<ul class="data-list" role="list">
            ${people.map(
              (p) =>
                html`<li class="data-row">
                  <div class="data-main">
                    <strong>${p.name}</strong>${
                      p.id === cur ? html`<span class="badge badge-primary">${t('person.current')}</span>` : ''
                    }
                  </div>
                  <div class="row-actions">
                    ${
                      p.id === cur
                        ? ''
                        : html`<button
                            type="button"
                            class="btn btn-secondary btn-sm"
                            data-action="setup:setCurrent"
                            data-id="${p.id}"
                          >
                            ${t('person.setCurrent')}
                          </button>`
                    }
                  </div>
                  ${rowActions('person', p.id)}
                </li>`
            )}
          </ul>`
        : UI.empty('user', t('person.emptyTitle'), t('person.emptyDesc'), addBtn('person', t('person.add')))
    }`;
  }

  App.view('setup', {
    title: () => t('nav.setup'),
    async render(params) {
      const tab = TABS.includes(params[0]) ? params[0] : 'points';
      const m = await App.svc.baseMaps();
      let body;
      if (tab === 'points') body = await pointsTab(m);
      else if (tab === 'areas') body = areasTab(m);
      else if (tab === 'items') body = itemsTab(m);
      else if (tab === 'templates') body = templatesTab(m);
      else if (tab === 'routes') body = await routesTab(m);
      else body = peopleTab();
      return html`${tabNav(tab)}${body}`;
    }
  });

  // ---------- 表单 ----------

  function field(id, label, input, hint) {
    return html`<div class="field" data-field="${id}">
      <label for="f-${id}">${label}</label>${input}${hint ? html`<p class="hint">${hint}</p>` : ''}
    </div>`;
  }

  function checkboxes(name, items, selected) {
    const set = new Set(selected || []);
    return html`<div class="check-grid">
      ${items.map(
        (it) =>
          html`<label class="check"
            ><input type="checkbox" name="${name}" value="${it.id}" ${UI.raw(set.has(it.id) ? 'checked' : '')} /><span
              >${it.name}</span
            ></label
          >`
      )}
    </div>`;
  }

  async function save(promise, msg) {
    await promise;
    UI.toast(msg || t('common.saved'), { type: 'ok' });
    await App.reloadContext();
    setTimeout(() => App.refresh(), 0);
  }

  function formActions(isNew) {
    return html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button
      ><button type="submit" class="btn btn-primary">${isNew ? t('common.add') : t('common.save')}</button>`;
  }

  function areaForm(a) {
    return UI.openDialog({
      title: a ? t('area.edit') : t('area.add'),
      size: 'sm',
      body: html`${field('name', t('area.name'), html`<input id="f-name" name="name" required maxlength="40" value="${a ? a.name : ''}" placeholder="${t('area.namePh')}" />`)}
      ${field('note', t('area.note'), html`<input id="f-note" name="note" maxlength="80" value="${a ? a.note : ''}" />`)}`,
      actions: formActions(!a),
      onSubmit: (form, d) => save(App.svc.saveArea({ id: a && a.id, name: d.get('name'), note: d.get('note') }))
    }).result;
  }

  function itemForm(it) {
    return UI.openDialog({
      title: it ? t('item.edit') : t('item.add'),
      size: 'sm',
      body: html`${field('name', t('item.name'), html`<input id="f-name" name="name" required maxlength="40" value="${it ? it.name : ''}" placeholder="${t('item.namePh')}" />`)}
      ${field('hint', t('item.hint'), html`<input id="f-hint" name="hint" maxlength="80" value="${it ? it.hint : ''}" placeholder="${t('item.hintPh')}" />`, t('item.hintHelp'))}`,
      actions: formActions(!it),
      onSubmit: (form, d) => save(App.svc.saveItem({ id: it && it.id, name: d.get('name'), hint: d.get('hint') }))
    }).result;
  }

  function templateForm(tp, m) {
    return UI.openDialog({
      title: tp ? t('template.edit') : t('template.add'),
      body: html`${field('name', t('template.name'), html`<input id="f-name" name="name" required maxlength="40" value="${tp ? tp.name : ''}" placeholder="${t('template.namePh')}" />`)}
        <fieldset class="field" data-field="itemIds">
          <legend>${t('template.items')}</legend>
          ${
            m.items.length
              ? checkboxes('itemIds', m.items, tp ? tp.itemIds : [])
              : html`<p class="muted small">${t('template.noItems')}</p>`
          }
        </fieldset>`,
      actions: formActions(!tp),
      onSubmit: (form, d) =>
        save(App.svc.saveTemplate({ id: tp && tp.id, name: d.get('name'), itemIds: d.getAll('itemIds') }))
    }).result;
  }

  function pointPreview(form, m) {
    const draft = {
      templateId: form.elements.templateId.value || null,
      itemIds: Array.from(form.querySelectorAll('input[name="itemIds"]:checked')).map((x) => x.value)
    };
    const items = Svc.effectiveItems(draft, m.templatesById, m.itemsById);
    const box = form.querySelector('.point-preview');
    if (box)
      box.textContent = items.length
        ? t('point.preview', { items: items.map((i) => i.name).join(t('common.listSep')) })
        : t('point.previewEmpty');
  }

  function pointForm(p, m) {
    const sel = (v, cur) => UI.raw(v === cur ? 'selected' : '');
    const d = UI.openDialog({
      title: p ? t('point.edit') : t('point.add'),
      size: 'lg',
      body: html`<div class="form-grid">
        ${field('name', t('point.name'), html`<input id="f-name" name="name" required maxlength="40" value="${p ? p.name : ''}" placeholder="${t('point.namePh')}" />`)}
        ${field(
          'code',
          t('point.code'),
          html`<input
            id="f-code"
            name="code"
            required
            maxlength="32"
            class="input-code"
            autocapitalize="characters"
            spellcheck="false"
            value="${p ? p.code : ''}"
            placeholder="B1-01"
          />`,
          t('point.codeHint')
        )}
        ${field(
          'areaId',
          t('point.area'),
          html`<select id="f-areaId" name="areaId" required>
            ${m.areas.map((a) => html`<option value="${a.id}" ${sel(a.id, p ? p.areaId : pointFilter.areaId)}>${a.name}</option>`)}
          </select>`
        )}
        ${field('location', t('point.location'), html`<input id="f-location" name="location" maxlength="80" value="${p ? p.location : ''}" placeholder="${t('point.locationPh')}" />`)}
        ${field(
          'templateId',
          t('point.type'),
          html`<select id="f-templateId" name="templateId" data-change="pointform:preview">
            <option value="">${t('point.noType')}</option>
            ${m.templates.map(
              (tp) => html`<option value="${tp.id}" ${sel(tp.id, p ? p.templateId : '')}>${tp.name}</option>`
            )}
          </select>`,
          t('point.typeHint')
        )}
        <fieldset class="field span-2" data-field="itemIds">
          <legend>${t('point.extraItems')}</legend>
          ${
            m.items.length
              ? checkboxes('itemIds', m.items, p ? p.itemIds : [])
              : html`<p class="muted small">${t('template.noItems')}</p>`
          }
        </fieldset>
        <p class="point-preview span-2 note small" role="status"></p>
      </div>`,
      actions: formActions(!p),
      onSubmit: (form, data) =>
        save(
          App.svc.savePoint({
            id: p && p.id,
            name: data.get('name'),
            code: data.get('code'),
            areaId: data.get('areaId'),
            location: data.get('location'),
            templateId: data.get('templateId') || null,
            itemIds: data.getAll('itemIds')
          })
        )
    });
    const form = UI.$('form', d.el);
    form.addEventListener('change', (ev) => {
      if (ev.target.name === 'itemIds') pointPreview(form, m);
    });
    App.pointFormMaps = m;
    pointPreview(form, m);
    return d.result;
  }

  // 路线表单：点位顺序与计划时间都在弹窗里编辑
  function routePointsHtml(ids, m) {
    if (!ids.length) return html`<p class="muted small">${t('route.noPointsYet')}</p>`;
    return html`<ol class="order-list" role="list">
      ${ids.map((id, i) => {
        const p = m.pointsById.get(id);
        return html`<li class="order-row">
          <span class="seq">${i + 1}</span
          ><span class="order-name">${p ? p.name : '?'}<small class="muted"> ${p ? p.code : ''}</small></span>
          <button
            type="button"
            class="icon-btn"
            data-action="routeform:move"
            data-index="${i}"
            data-delta="-1"
            aria-label="${t('route.moveUp')}"
            ${UI.raw(i === 0 ? 'disabled' : '')}
          >
            ${icon('arrow-up')}
          </button>
          <button
            type="button"
            class="icon-btn"
            data-action="routeform:move"
            data-index="${i}"
            data-delta="1"
            aria-label="${t('route.moveDown')}"
            ${UI.raw(i === ids.length - 1 ? 'disabled' : '')}
          >
            ${icon('arrow-down')}
          </button>
          <button
            type="button"
            class="icon-btn"
            data-action="routeform:remove"
            data-index="${i}"
            aria-label="${t('route.removePoint')}"
          >
            ${icon('x')}
          </button>
        </li>`;
      })}
    </ol>`;
  }

  function timeRow(value) {
    return html`<li class="time-row">
      <input type="time" name="times" value="${value}" required aria-label="${t('route.time')}" /><button
        type="button"
        class="icon-btn"
        data-action="routeform:removeTime"
        aria-label="${t('route.removeTime')}"
      >
        ${icon('x')}
      </button>
    </li>`;
  }

  function refreshRouteForm(form) {
    const m = App.routeFormMaps;
    const ids = form.elements.pointIds.value ? form.elements.pointIds.value.split(',') : [];
    UI.$('.order-box', form).innerHTML = UI.toHtml(routePointsHtml(ids, m));
    const avail = U.sortBy(
      m.points.filter((p) => !ids.includes(p.id)),
      (p) => p.code
    );
    UI.$('#f-addPoint', form).innerHTML = UI.toHtml(
      html`<option value="">${avail.length ? t('route.addPointPh') : t('route.allAdded')}</option>
        ${avail.map((p) => html`<option value="${p.id}">${p.code} · ${p.name}</option>`)}`
    );
  }

  function routeForm(r, m) {
    const now = Date.now();
    const plan = r
      ? S.planAt(r, now) || {}
      : { type: 'daily', times: ['09:00'], graceMinutes: 30, enabled: true, weekdays: [1, 2, 3, 4, 5] };
    App.routeFormMaps = m;
    const d = UI.openDialog({
      title: r ? t('route.edit') : t('route.add'),
      size: 'lg',
      body: html`<div class="form-grid">
        ${field('name', t('route.name'), html`<input id="f-name" name="name" required maxlength="40" value="${r ? r.name : ''}" placeholder="${t('route.namePh')}" />`)}
        ${field('note', t('route.note'), html`<input id="f-note" name="note" maxlength="80" value="${r ? r.note : ''}" />`)}
        <fieldset class="field span-2" data-field="pointIds">
          <legend>${t('route.points')}</legend>
          <input type="hidden" name="pointIds" value="${r ? r.pointIds.join(',') : ''}" />
          <div class="order-box"></div>
          <div class="inline-add">
            <label class="sr-only" for="f-addPoint">${t('route.addPoint')}</label
            ><select id="f-addPoint" data-change="routeform:add"></select>
          </div>
          <p class="hint">${t('route.pointsHint')}</p>
        </fieldset>
        <fieldset class="field span-2" data-field="plan">
          <legend>${t('route.schedule')}</legend>
          <div class="seg seg-sm" role="radiogroup" aria-label="${t('route.repeat')}">
            <label class="seg-radio"
              ><input
                type="radio"
                name="type"
                value="daily"
                data-change="routeform:type"
                ${UI.raw(plan.type !== 'weekly' ? 'checked' : '')}
              /><span>${t('route.daily')}</span></label
            >
            <label class="seg-radio"
              ><input
                type="radio"
                name="type"
                value="weekly"
                data-change="routeform:type"
                ${UI.raw(plan.type === 'weekly' ? 'checked' : '')}
              /><span>${t('route.weekly')}</span></label
            >
          </div>
          <div class="weekday-box" ${UI.raw(plan.type === 'weekly' ? '' : 'hidden')}>
            ${[1, 2, 3, 4, 5, 6, 7].map(
              (wd) =>
                html`<label class="check check-pill"
                  ><input
                    type="checkbox"
                    name="weekdays"
                    value="${wd}"
                    ${UI.raw((plan.weekdays || []).includes(wd) ? 'checked' : '')}
                  /><span>${t('weekday.' + wd)}</span></label
                >`
            )}
          </div>
          <p class="label-like">${t('route.times')}</p>
          <ul class="time-list" role="list">
            ${(plan.times && plan.times.length ? plan.times : ['09:00']).map(timeRow)}
          </ul>
          <button type="button" class="btn btn-ghost btn-sm" data-action="routeform:addTime">
            ${icon('plus')}${t('route.addTime')}
          </button>
          <div class="field-row">
            <label class="field-inline" for="f-grace"
              ><span>${t('route.grace')}</span
              ><input
                id="f-grace"
                name="graceMinutes"
                type="number"
                min="0"
                max="${S.MAX_GRACE}"
                step="1"
                required
                value="${plan.graceMinutes == null ? 30 : plan.graceMinutes}"
              /><span class="muted small">${t('route.minutes')}</span></label
            >
            <label class="check"
              ><input type="checkbox" name="enabled" ${UI.raw(plan.enabled === false ? '' : 'checked')} /><span
                >${t('route.enabled')}</span
              ></label
            >
          </div>
          <p class="hint">${t('route.graceHint')}</p>
          ${r ? html`<p class="note small">${icon('info')}${t('route.changeNote')}</p>` : ''}
        </fieldset>
      </div>`,
      actions: formActions(!r),
      onSubmit: (form, data) => {
        const ids = data.get('pointIds') ? String(data.get('pointIds')).split(',') : [];
        return save(
          App.svc.saveRoute({
            id: r && r.id,
            name: data.get('name'),
            note: data.get('note'),
            pointIds: ids,
            plan: {
              type: data.get('type'),
              weekdays: data.getAll('weekdays').map(Number),
              times: data.getAll('times').filter(Boolean),
              graceMinutes: Number(data.get('graceMinutes')),
              enabled: data.get('enabled') === 'on'
            }
          })
        );
      }
    });
    refreshRouteForm(UI.$('form', d.el));
    return d.result;
  }

  function personForm(p) {
    return UI.openDialog({
      title: p ? t('person.edit') : t('person.add'),
      size: 'sm',
      body: field(
        'name',
        t('person.name'),
        html`<input
          id="f-name"
          name="name"
          required
          maxlength="20"
          value="${p ? p.name : ''}"
          placeholder="${t('person.namePh')}"
        />`,
        t('person.nameHint')
      ),
      actions: formActions(!p),
      onSubmit: async (form, d) => {
        const rec = await App.svc.savePerson({ id: p && p.id, name: d.get('name') });
        if (!App.settings.currentPersonId) await App.svc.saveSettings({ currentPersonId: rec.id });
        await save(Promise.resolve());
      }
    }).result;
  }

  async function openForm(kind, id) {
    const m = await App.svc.baseMaps();
    if (kind === 'area') return areaForm(id ? m.areasById.get(id) : null);
    if (kind === 'item') return itemForm(id ? m.itemsById.get(id) : null);
    if (kind === 'template') return templateForm(id ? m.templatesById.get(id) : null, m);
    if (kind === 'point') return pointForm(id ? m.pointsById.get(id) : null, m);
    if (kind === 'route') {
      const routes = await App.svc.listRoutes();
      return routeForm(id ? routes.find((r) => r.id === id) : null, m);
    }
    if (kind === 'person') return personForm(id ? (App.people || []).find((p) => p.id === id) : null);
    return undefined;
  }

  async function remove(kind, id) {
    const m = await App.svc.baseMaps();
    const svc = App.svc;
    const confirm = (message, detail) =>
      UI.confirmDialog({
        title: t('common.deleteTitle'),
        message,
        detail,
        confirmText: t('common.delete'),
        danger: true
      });
    if (kind === 'area') {
      const a = m.areasById.get(id);
      if (!(await confirm(t('area.deleteMsg', { name: a.name })))) return;
      await svc.deleteArea(id);
    } else if (kind === 'item') {
      const it = m.itemsById.get(id);
      const u = await svc.itemUsage(id);
      const used = u.templates + u.points;
      if (!(await confirm(t('item.deleteMsg', { name: it.name }), used ? t('item.deleteUsed', u) : ''))) return;
      await svc.deleteItem(id, { force: true });
    } else if (kind === 'template') {
      const tp = m.templatesById.get(id);
      const n = m.points.filter((p) => p.templateId === id).length;
      if (!(await confirm(t('template.deleteMsg', { name: tp.name }), n ? t('template.deleteUsed', { n }) : '')))
        return;
      await svc.deleteTemplate(id, { force: true });
    } else if (kind === 'point') {
      const p = m.pointsById.get(id);
      const routes = (await svc.listRoutes()).filter((r) => r.pointIds.includes(id)).length;
      if (
        !(await confirm(
          t('point.deleteMsg', { name: p.name }),
          routes ? t('point.deleteUsed', { n: routes }) : t('point.deleteHistory')
        ))
      )
        return;
      await svc.deletePoint(id, { force: true });
    } else if (kind === 'route') {
      const r = (await svc.listRoutes()).find((x) => x.id === id);
      if (!(await confirm(t('route.deleteMsg', { name: r.name }), t('route.deleteDetail')))) return;
      const res = await svc.deleteRoute(id);
      UI.toast(res.archived ? t('route.archived') : t('common.deleted'), { type: 'ok' });
      await App.reloadContext();
      await App.refresh();
      return;
    } else if (kind === 'person') {
      const p = (App.people || []).find((x) => x.id === id);
      if (!(await confirm(t('person.deleteMsg', { name: p.name }), t('person.deleteDetail')))) return;
      await svc.deletePerson(id);
    }
    UI.toast(t('common.deleted'), { type: 'ok' });
    await App.reloadContext();
    await App.refresh();
  }

  const pointSearchLater = UI.debounce(() => App.refresh(), 250);

  App.on({
    'setup:add': (el) => openForm(el.dataset.kind, null),
    'setup:edit': (el) => openForm(el.dataset.kind, el.dataset.id),
    'setup:delete': (el) => UI.busy(el, () => remove(el.dataset.kind, el.dataset.id)),
    'setup:setCurrent': (el) =>
      UI.busy(el, async () => {
        await App.svc.saveSettings({ currentPersonId: el.dataset.id });
        await App.reloadContext();
        await App.refresh();
      }),
    'setup:pointQ': (el) => {
      pointFilter.q = el.value;
      pointSearchLater();
    },
    'setup:pointArea': (el) => {
      pointFilter.areaId = el.value;
      App.refresh();
    },
    'pointform:preview': (el) => pointPreview(el.form, App.pointFormMaps),
    'routeform:add': (el) => {
      const form = el.form;
      if (!el.value) return;
      const ids = form.elements.pointIds.value ? form.elements.pointIds.value.split(',') : [];
      ids.push(el.value);
      form.elements.pointIds.value = ids.join(',');
      refreshRouteForm(form);
    },
    'routeform:move': (el) => {
      const form = el.closest('form');
      const ids = form.elements.pointIds.value.split(',');
      const i = Number(el.dataset.index);
      const j = i + Number(el.dataset.delta);
      if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      form.elements.pointIds.value = ids.join(',');
      refreshRouteForm(form);
      const btn = UI.$(
        '[data-action="routeform:move"][data-index="' + j + '"][data-delta="' + el.dataset.delta + '"]',
        form
      );
      if (btn && !btn.disabled) btn.focus();
    },
    'routeform:remove': (el) => {
      const form = el.closest('form');
      const ids = form.elements.pointIds.value.split(',');
      ids.splice(Number(el.dataset.index), 1);
      form.elements.pointIds.value = ids.join(',');
      refreshRouteForm(form);
    },
    'routeform:type': (el) => {
      const box = UI.$('.weekday-box', el.form);
      if (box) box.hidden = el.value !== 'weekly';
    },
    'routeform:addTime': (el) => {
      const list = UI.$('.time-list', el.closest('form'));
      if (list.children.length >= S.MAX_TIMES) {
        UI.toast(t('error.plan_too_many_times', { max: S.MAX_TIMES }), { type: 'warn' });
        return;
      }
      list.insertAdjacentHTML('beforeend', UI.toHtml(timeRow('')));
      const inputs = UI.$$('input', list);
      inputs[inputs.length - 1].focus();
    },
    'routeform:removeTime': (el) => {
      const list = el.closest('.time-list');
      if (list.children.length <= 1) {
        UI.toast(t('error.plan_no_time'), { type: 'warn' });
        return;
      }
      el.closest('li').remove();
    }
  });
})(typeof self !== 'undefined' ? self : this);
