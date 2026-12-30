/* 输入编辑页面：项目与周期、人员、班次、每日需求、规则、目标、数据与备份
 * 所有改动通过 ShiftApp.update() 写回项目，自动保存到本机。
 */
(function (root) {
  'use strict';
  const App = root.ShiftApp;
  const { h, icon, button, clear } = root.ShiftDom;
  const M = root.ShiftModel;
  const T = root.ShiftTime;
  const Samples = root.ShiftSamples;

  const t = (k, p) => App.t(k, p);

  // ---------- 通用部件 ----------

  function page(titleKey, leadKey, actions) {
    return h(
      'section',
      { class: 'page', 'aria-labelledby': 'page-title' },
      h(
        'header',
        { class: 'page-head' },
        h(
          'div',
          null,
          h('h1', { id: 'page-title', class: 'page-title', text: t(titleKey) }),
          leadKey ? h('p', { class: 'page-lead', text: t(leadKey) }) : null
        ),
        actions ? h('div', { class: 'page-actions' }, actions) : null
      )
    );
  }

  function card(title, body, opts) {
    const o = opts || {};
    return h(
      'section',
      { class: 'card' + (o.cls ? ' ' + o.cls : '') },
      title || o.actions
        ? h(
            'header',
            { class: 'card-head' },
            h(
              'div',
              null,
              title ? h('h2', { class: 'card-title', text: title }) : null,
              o.sub ? h('p', { class: 'card-sub', text: o.sub }) : null
            ),
            o.actions ? h('div', { class: 'card-actions' }, o.actions) : null
          )
        : null,
      h('div', { class: 'card-body' }, body)
    );
  }

  function field(label, control, hint, opts) {
    return h(
      'label',
      { class: 'field' + (opts && opts.inline ? ' field-inline' : '') },
      h('span', { class: 'field-label', text: label }),
      control,
      hint ? h('span', { class: 'field-hint', text: hint }) : null
    );
  }

  /**
   * 数字输入：空值返回 null（allowNull 时），否则裁剪到范围。
   */
  function numInput(o) {
    const el = h('input', {
      type: 'number',
      class: 'input input-num' + (o.cls ? ' ' + o.cls : ''),
      min: o.min,
      max: o.max,
      step: o.step || 1,
      inputmode: 'numeric',
      value: o.value === null || o.value === undefined ? '' : String(o.value),
      placeholder: o.placeholder || '',
      title: o.title || null,
      'aria-label': o.ariaLabel,
      'data-fk': o.fk,
      disabled: !!o.disabled
    });
    el.addEventListener('change', () => {
      const raw = el.value.trim();
      if (raw === '') {
        if (o.allowNull) o.onChange(null);
        else App.render();
        return;
      }
      let v = Number(raw);
      if (!Number.isFinite(v)) {
        App.render();
        return;
      }
      if (o.step && o.step < 1) v = Math.round(v / o.step) * o.step;
      else v = Math.round(v);
      v = Math.min(o.max, Math.max(o.min, v));
      o.onChange(v);
    });
    return el;
  }

  function textInput(o) {
    const el = h('input', {
      type: 'text',
      class: 'input' + (o.cls ? ' ' + o.cls : ''),
      value: o.value || '',
      maxlength: o.maxLength || 40,
      placeholder: o.placeholder || '',
      'aria-label': o.ariaLabel,
      'data-fk': o.fk
    });
    el.addEventListener('change', () => {
      const v = el.value.trim();
      if (!v && o.required) {
        el.value = o.value || '';
        return;
      }
      o.onChange(v);
    });
    return el;
  }

  function select(o) {
    const el = h(
      'select',
      { class: 'input select', 'aria-label': o.ariaLabel, 'data-fk': o.fk, disabled: !!o.disabled },
      o.options.map((op) =>
        h('option', { value: op.value, selected: String(op.value) === String(o.value), text: op.label })
      )
    );
    el.addEventListener('change', () => o.onChange(el.value));
    return el;
  }

  function toggle(o) {
    const input = h('input', {
      type: 'checkbox',
      role: 'switch',
      class: 'switch-input',
      checked: !!o.checked,
      'aria-label': o.ariaLabel || o.label,
      'data-fk': o.fk
    });
    input.addEventListener('change', () => o.onChange(input.checked));
    return h(
      'label',
      { class: 'switch' },
      input,
      h('span', { class: 'switch-track', 'aria-hidden': 'true' }),
      o.label ? h('span', { class: 'switch-label', text: o.label }) : null
    );
  }

  function checkbox(o) {
    const input = h('input', {
      type: 'checkbox',
      class: 'check',
      checked: !!o.checked,
      'aria-label': o.ariaLabel || o.label,
      'data-fk': o.fk
    });
    input.addEventListener('change', () => o.onChange(input.checked));
    return h('label', { class: 'check-label' }, input, o.label ? h('span', { text: o.label }) : null);
  }

  function chipToggle(o) {
    const b = h('button', {
      type: 'button',
      class: 'chip chip-toggle' + (o.pressed ? ' is-on' : ''),
      'aria-pressed': o.pressed ? 'true' : 'false',
      'aria-label': o.ariaLabel || null,
      'data-fk': o.fk,
      onClick: o.onClick
    });
    if (o.color) {
      b.style.setProperty('--chip-c', o.color);
      b.classList.add('has-color');
    }
    b.appendChild(h('span', { text: o.label }));
    return b;
  }

  function emptyState(o) {
    return h(
      'div',
      { class: 'state state-empty' },
      icon(o.icon || 'info', 32),
      h('h2', { text: o.title }),
      o.text ? h('p', { text: o.text }) : null,
      o.actions ? h('div', { class: 'state-actions' }, o.actions) : null
    );
  }

  /** 数字框的占位文字：只显示默认值本身（窄输入框放不下长文字），完整说明放在 title 里 */
  function defaultHint(v) {
    return v === null || v === undefined ? '—' : String(v);
  }

  function defaultTitle(v) {
    return v === null || v === undefined ? t('common.unlimited') : t('common.defaultValue', { value: v });
  }

  /**
   * 周期日历：按周排列（周一开头），点击日期切换。
   * @param {{dates: string[], cls: function(string): string, label: function(string): string, onToggle: function(string), pressed: function(string): boolean, caption?: string, fkPrefix: string}} o
   */
  function calendar(o) {
    const wrap = h('div', { class: 'cal', role: 'group', 'aria-label': o.caption || '' });
    const head = h('div', { class: 'cal-row cal-head', 'aria-hidden': 'true' });
    for (let i = 0; i < 7; i++) head.appendChild(h('span', { class: 'cal-wd', text: App.i18n.weekday((i + 1) % 7) }));
    wrap.appendChild(head);
    const first = o.dates[0];
    const lead = (T.weekday(first) + 6) % 7;
    let row = h('div', { class: 'cal-row' });
    for (let i = 0; i < lead; i++) row.appendChild(h('span', { class: 'cal-pad' }));
    o.dates.forEach((d) => {
      if (row.children.length === 7) {
        wrap.appendChild(row);
        row = h('div', { class: 'cal-row' });
      }
      const parts = T.dateParts(d);
      const b = h(
        'button',
        {
          type: 'button',
          class: 'cal-day ' + (o.cls ? o.cls(d) : ''),
          'aria-pressed': o.pressed(d) ? 'true' : 'false',
          'aria-label': App.i18n.fmtDate(d, 'week') + (o.label ? ' · ' + o.label(d) : ''),
          'data-fk': o.fkPrefix + d,
          onClick: () => o.onToggle(d)
        },
        h('span', { class: 'cal-num', text: String(parts.d) }),
        parts.d === 1 || d === first
          ? h('span', {
              class: 'cal-month',
              text: App.i18n.lang === 'en' ? App.i18n.fmtDate(d).split(' ')[0] : parts.m + t('common.monthSuffix')
            })
          : null,
        o.mark ? o.mark(d) : null
      );
      row.appendChild(b);
    });
    if (row.children.length) wrap.appendChild(row);
    return wrap;
  }

  App.ui = { page, card, field, numInput, textInput, select, toggle, checkbox, chipToggle, emptyState, calendar };

  // ---------- 项目与周期 ----------

  App.views.period = {
    render(main) {
      const p = App.state.project;
      const sec = page('period.title', 'period.lead');
      if (App.state.firstRun && !App.state.prefs.welcomeDismissed) sec.appendChild(welcomeCard());

      sec.appendChild(
        card(
          t('period.projectCard'),
          h(
            'div',
            { class: 'form-grid' },
            field(
              t('period.name'),
              textInput({
                value: p.meta.name,
                maxLength: 60,
                fk: 'meta.name',
                ariaLabel: t('period.name'),
                placeholder: t('app.untitled'),
                onChange: (v) => App.update((q) => (q.meta.name = v))
              })
            ),
            field(
              t('period.org'),
              textInput({
                value: p.meta.org,
                maxLength: 60,
                fk: 'meta.org',
                ariaLabel: t('period.org'),
                placeholder: t('period.orgPh'),
                onChange: (v) => App.update((q) => (q.meta.org = v))
              }),
              t('period.orgHint')
            ),
            field(
              t('period.note'),
              (() => {
                const ta = h('textarea', {
                  class: 'input textarea',
                  rows: 2,
                  maxlength: 500,
                  'data-fk': 'meta.note',
                  'aria-label': t('period.note')
                });
                ta.value = p.meta.note || '';
                ta.addEventListener('change', () => App.update((q) => (q.meta.note = ta.value.trim())));
                return ta;
              })()
            )
          )
        )
      );

      const dates = T.periodDates(p.period.start, p.period.days);
      const types = { workday: 0, weekend: 0, holiday: 0 };
      dates.forEach((d) => types[M.dayTypeOf(p, d)]++);
      const startInput = h('input', {
        type: 'date',
        class: 'input',
        value: p.period.start,
        'data-fk': 'period.start',
        'aria-label': t('period.start'),
        required: true
      });
      startInput.addEventListener('change', () => {
        if (T.isValidDate(startInput.value)) App.update((q) => (q.period.start = startInput.value));
        else App.render();
      });
      const end = dates[dates.length - 1];
      sec.appendChild(
        card(t('period.periodCard'), [
          h(
            'div',
            { class: 'form-grid' },
            field(t('period.start'), startInput),
            field(
              t('period.days'),
              numInput({
                value: p.period.days,
                min: M.LIMITS.minDays,
                max: M.LIMITS.maxDays,
                fk: 'period.days',
                ariaLabel: t('period.days'),
                onChange: (v) => App.update((q) => (q.period.days = v))
              }),
              t('period.daysHint', { min: M.LIMITS.minDays, max: M.LIMITS.maxDays })
            ),
            h(
              'div',
              { class: 'field' },
              h('span', { class: 'field-label', text: t('period.quick') }),
              h(
                'div',
                { class: 'btn-row' },
                button({
                  label: t('period.wholeMonth'),
                  kind: 'secondary',
                  cls: 'btn-sm',
                  onClick: () =>
                    App.update((q) => {
                      const pp = T.dateParts(q.period.start);
                      q.period.start = pp.y + '-' + String(pp.m).padStart(2, '0') + '-01';
                      q.period.days = M.daysInMonth(q.period.start);
                    })
                }),
                button({
                  label: t('period.nextMonth'),
                  kind: 'secondary',
                  cls: 'btn-sm',
                  onClick: () =>
                    App.update((q) => {
                      const pp = T.dateParts(q.period.start);
                      const y = pp.m === 12 ? pp.y + 1 : pp.y;
                      const m = pp.m === 12 ? 1 : pp.m + 1;
                      q.period.start = y + '-' + String(m).padStart(2, '0') + '-01';
                      q.period.days = M.daysInMonth(q.period.start);
                    })
                }),
                button({
                  label: t('period.fourWeeks'),
                  kind: 'secondary',
                  cls: 'btn-sm',
                  onClick: () => App.update((q) => (q.period.days = 28))
                })
              )
            )
          ),
          h(
            'p',
            { class: 'summary-line' },
            t('period.summary', {
              from: App.i18n.fmtDate(p.period.start, 'long'),
              to: App.i18n.fmtDate(end, 'long'),
              days: dates.length,
              workday: types.workday,
              weekend: types.weekend,
              holiday: types.holiday
            })
          ),
          h(
            'div',
            { class: 'field' },
            h('span', { class: 'field-label', text: t('period.weekendDays') }),
            h(
              'div',
              { class: 'chip-row' },
              [1, 2, 3, 4, 5, 6, 0].map((w) =>
                chipToggle({
                  label: App.i18n.weekday(w),
                  pressed: p.period.weekendDays.includes(w),
                  fk: 'wk' + w,
                  ariaLabel: t('period.weekendToggle', { day: App.i18n.weekday(w) }),
                  onClick: () =>
                    App.update((q) => {
                      const s = new Set(q.period.weekendDays);
                      if (s.has(w)) s.delete(w);
                      else s.add(w);
                      q.period.weekendDays = [...s];
                    })
                })
              )
            )
          )
        ])
      );

      sec.appendChild(
        card(
          t('period.holidayCard'),
          [
            h('p', { class: 'card-sub', text: t('period.holidayHint') }),
            calendar({
              dates,
              caption: t('period.holidayCard'),
              fkPrefix: 'hol:',
              pressed: (d) => p.period.holidays.includes(d),
              cls: (d) => {
                const ty = M.dayTypeOf(p, d);
                return 'is-' + ty;
              },
              label: (d) => t('dayType.' + M.dayTypeOf(p, d)),
              onToggle: (d) =>
                App.update((q) => {
                  const s = new Set(q.period.holidays);
                  if (s.has(d)) s.delete(d);
                  else s.add(d);
                  q.period.holidays = [...s];
                })
            }),
            h(
              'div',
              { class: 'legend' },
              h('span', { class: 'legend-item' }, h('span', { class: 'swatch is-workday' }), t('dayType.workday')),
              h('span', { class: 'legend-item' }, h('span', { class: 'swatch is-weekend' }), t('dayType.weekend')),
              h('span', { class: 'legend-item' }, h('span', { class: 'swatch is-holiday' }), t('dayType.holiday'))
            )
          ],
          {
            actions: p.period.holidays.length
              ? [
                  button({
                    label: t('period.clearHolidays'),
                    kind: 'ghost',
                    cls: 'btn-sm',
                    onClick: () => App.undoable(t('period.holidaysCleared'), (q) => (q.period.holidays = []))
                  })
                ]
              : null
          }
        )
      );
      main.appendChild(sec);
    }
  };

  function welcomeCard() {
    const list = Samples.list(App.i18n.lang);
    return card(
      t('welcome.title'),
      [
        h('p', { class: 'welcome-text', text: t('welcome.text') }),
        h(
          'div',
          { class: 'sample-grid' },
          list.map((s) =>
            h(
              'article',
              { class: 'sample-card' },
              h(
                'div',
                { class: 'sample-head' },
                h('h3', { text: s.name }),
                h('span', {
                  class: 'badge ' + (s.feasible ? 'badge-ok' : 'badge-warn'),
                  text: s.feasible ? t('data.feasible') : t('data.infeasible')
                })
              ),
              h('p', { text: s.note }),
              button({
                label: t('data.load'),
                kind: s.feasible ? 'primary' : 'secondary',
                icon: 'download',
                cls: 'btn-sm',
                onClick: () => App.loadSample(s.id)
              })
            )
          )
        ),
        h(
          'div',
          { class: 'btn-row' },
          button({
            label: t('welcome.blank'),
            kind: 'ghost',
            onClick: () => {
              App.state.prefs.welcomeDismissed = true;
              App.state.firstRun = false;
              App.savePrefs();
              App.render();
            }
          })
        )
      ],
      { cls: 'card-welcome' }
    );
  }

  // ---------- 人员 ----------

  function personSummary(p, per) {
    const parts = [];
    if (per.wantShifts.length)
      parts.push(t('people.prefWant', { list: App.i18n.list(per.wantShifts.map((s) => shiftName(p, s))) }));
    if (per.avoidShifts.length)
      parts.push(t('people.prefAvoid', { list: App.i18n.list(per.avoidShifts.map((s) => shiftName(p, s))) }));
    const nd = per.wantDates.length + per.avoidDates.length;
    if (nd) parts.push(t('people.prefDates', { n: nd }));
    return parts.length ? parts.join(' · ') : t('people.prefNone');
  }

  function shiftName(p, sid) {
    const s = p.shifts.find((x) => x.id === sid);
    return s ? s.name : sid;
  }

  App.views.people = {
    render(main) {
      const p = App.state.project;
      const lim = p.rules;
      const sec = page('people.title', 'people.lead');

      // 技能标签
      const skillInput = h('input', {
        type: 'text',
        class: 'input',
        maxlength: 40,
        placeholder: t('people.skillPh'),
        'aria-label': t('people.skillPh'),
        'data-fk': 'skill.new'
      });
      const addSkill = () => {
        const name = skillInput.value.trim();
        if (!name) return;
        if (p.skills.length >= M.LIMITS.maxSkills) {
          App.toast(t('people.skillLimit', { n: M.LIMITS.maxSkills }), { kind: 'error' });
          return;
        }
        if (p.skills.some((k) => k.name === name)) {
          App.toast(t('people.skillExists'), { kind: 'error' });
          return;
        }
        App.update((q) => q.skills.push({ id: M.uid('k'), name }));
      };
      skillInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addSkill();
      });
      sec.appendChild(
        card(
          t('people.skillsCard'),
          [
            p.skills.length
              ? h(
                  'div',
                  { class: 'chip-row' },
                  p.skills.map((k) =>
                    h(
                      'span',
                      { class: 'chip chip-static' },
                      h('span', { text: k.name + ' · ' + p.people.filter((x) => x.skills.includes(k.id)).length }),
                      button({
                        icon: 'edit',
                        kind: 'ghost',
                        cls: 'btn-xs',
                        ariaLabel: t('people.renameSkill', { name: k.name }),
                        onClick: async () => {
                          const v = await App.prompt({
                            title: t('people.renameSkill', { name: k.name }),
                            label: t('people.skillName'),
                            value: k.name
                          });
                          if (v) App.update((q) => (q.skills.find((x) => x.id === k.id).name = v));
                        }
                      }),
                      button({
                        icon: 'x',
                        kind: 'ghost',
                        cls: 'btn-xs',
                        ariaLabel: t('people.deleteSkill', { name: k.name }),
                        onClick: async () => {
                          const ok = await App.confirm({
                            title: t('people.deleteSkill', { name: k.name }),
                            message: t('people.deleteSkillConfirm', { name: k.name }),
                            confirmLabel: t('common.delete'),
                            danger: true
                          });
                          if (ok)
                            App.undoable(
                              t('people.skillDeleted', { name: k.name }),
                              (q) => (q.skills = q.skills.filter((x) => x.id !== k.id))
                            );
                        }
                      })
                    )
                  )
                )
              : h('p', { class: 'muted', text: t('people.noSkills') }),
            h(
              'div',
              { class: 'inline-form' },
              skillInput,
              button({ label: t('people.addSkill'), icon: 'plus', kind: 'secondary', onClick: addSkill })
            )
          ],
          { sub: t('people.skillsSub') }
        )
      );

      const addPerson = () => {
        if (p.people.length >= M.LIMITS.maxPeople) {
          App.toast(t('people.limit', { n: M.LIMITS.maxPeople }), { kind: 'error' });
          return;
        }
        const id = M.uid('p');
        App.update((q) =>
          q.people.push({
            id,
            name: t('people.defaultName', { n: q.people.length + 1 }),
            skills: [],
            minShifts: null,
            maxShifts: null,
            maxConsecutive: null,
            maxNights: null,
            dayOnly: false,
            leave: [],
            wantShifts: [],
            avoidShifts: [],
            wantDates: [],
            avoidDates: [],
            note: ''
          })
        );
        const el = document.querySelector('[data-fk="p:' + id + ':name"]');
        if (el) {
          el.focus();
          el.select();
        }
      };

      const actions = [
        button({ label: t('people.add'), icon: 'plus', kind: 'primary', onClick: addPerson }),
        button({ label: t('people.bulkAdd'), icon: 'users', kind: 'secondary', onClick: bulkAddDialog })
      ];
      if (!p.people.length) {
        sec.appendChild(
          card(
            null,
            emptyState({
              icon: 'users',
              title: t('people.emptyTitle'),
              text: t('people.emptyText'),
              actions: actions.concat([
                button({ label: t('data.loadSample'), kind: 'ghost', onClick: () => App.go('data') })
              ])
            })
          )
        );
        main.appendChild(sec);
        return;
      }

      const dates = new Set(T.periodDates(p.period.start, p.period.days));
      const table = h(
        'table',
        { class: 'table people-table' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', { scope: 'col', class: 'col-name', text: t('people.name') }),
            h('th', { scope: 'col', text: t('people.skills') }),
            h('th', { scope: 'col', text: t('people.minShifts') }),
            h('th', { scope: 'col', text: t('people.maxShifts') }),
            h('th', { scope: 'col', text: t('people.maxConsecutive') }),
            h('th', { scope: 'col', text: t('people.maxNights') }),
            h('th', { scope: 'col', text: t('people.dayOnly') }),
            h('th', { scope: 'col', class: 'col-prefs', text: t('people.leaveAndPrefs') }),
            h('th', { scope: 'col', class: 'col-actions', text: t('common.actions') })
          )
        )
      );
      const tbody = h('tbody');
      p.people.forEach((per, i) => {
        const setField = (f) => (v) => App.update((q) => (q.people.find((x) => x.id === per.id)[f] = v));
        const leaveIn = per.leave.filter((d) => dates.has(d)).length;
        tbody.appendChild(
          h(
            'tr',
            null,
            h(
              'td',
              { class: 'col-name' },
              textInput({
                value: per.name,
                required: true,
                fk: 'p:' + per.id + ':name',
                ariaLabel: t('people.nameOf', { n: i + 1 }),
                onChange: setField('name')
              })
            ),
            h(
              'td',
              null,
              p.skills.length
                ? h(
                    'div',
                    { class: 'chip-row chip-row-tight' },
                    p.skills.map((k) =>
                      chipToggle({
                        label: k.name,
                        pressed: per.skills.includes(k.id),
                        fk: 'p:' + per.id + ':sk:' + k.id,
                        ariaLabel: t('people.skillToggle', { name: per.name, skill: k.name }),
                        onClick: () =>
                          App.update((q) => {
                            const x = q.people.find((y) => y.id === per.id);
                            x.skills = x.skills.includes(k.id)
                              ? x.skills.filter((s) => s !== k.id)
                              : x.skills.concat([k.id]);
                          })
                      })
                    )
                  )
                : h('span', { class: 'muted', text: '—' })
            ),
            h(
              'td',
              null,
              numInput({
                value: per.minShifts,
                min: 0,
                max: 248,
                allowNull: true,
                placeholder: defaultHint(lim.shiftBounds.min),
                title: defaultTitle(lim.shiftBounds.min),
                fk: 'p:' + per.id + ':min',
                ariaLabel: t('people.minOf', { name: per.name }),
                onChange: setField('minShifts')
              })
            ),
            h(
              'td',
              null,
              numInput({
                value: per.maxShifts,
                min: 0,
                max: 248,
                allowNull: true,
                placeholder: defaultHint(lim.shiftBounds.max),
                title: defaultTitle(lim.shiftBounds.max),
                fk: 'p:' + per.id + ':max',
                ariaLabel: t('people.maxOf', { name: per.name }),
                onChange: setField('maxShifts')
              })
            ),
            h(
              'td',
              null,
              numInput({
                value: per.maxConsecutive,
                min: 1,
                max: 62,
                allowNull: true,
                placeholder: defaultHint(lim.maxConsecutive.days),
                title: defaultTitle(lim.maxConsecutive.days),
                fk: 'p:' + per.id + ':consec',
                ariaLabel: t('people.consecOf', { name: per.name }),
                onChange: setField('maxConsecutive')
              })
            ),
            h(
              'td',
              null,
              numInput({
                value: per.maxNights,
                min: 0,
                max: 62,
                allowNull: true,
                placeholder: defaultHint(lim.maxNights.value),
                title: defaultTitle(lim.maxNights.value),
                fk: 'p:' + per.id + ':nights',
                ariaLabel: t('people.nightsOf', { name: per.name }),
                onChange: setField('maxNights')
              })
            ),
            h(
              'td',
              { class: 'center' },
              checkbox({
                checked: per.dayOnly,
                fk: 'p:' + per.id + ':dayOnly',
                ariaLabel: t('people.dayOnlyOf', { name: per.name }),
                onChange: setField('dayOnly')
              })
            ),
            h(
              'td',
              { class: 'col-prefs' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'link-btn',
                  'data-fk': 'p:' + per.id + ':prefs',
                  onClick: () => personDialog(per.id)
                },
                h('span', {
                  class: 'pill' + (leaveIn ? ' pill-warn' : ''),
                  text: t('people.leaveDays', { n: leaveIn })
                }),
                h('span', { class: 'muted small', text: personSummary(p, per) })
              )
            ),
            h(
              'td',
              { class: 'col-actions' },
              h(
                'div',
                { class: 'btn-row btn-row-tight' },
                button({
                  icon: 'edit',
                  kind: 'ghost',
                  ariaLabel: t('people.editOf', { name: per.name }),
                  onClick: () => personDialog(per.id)
                }),
                button({
                  icon: 'copy',
                  kind: 'ghost',
                  ariaLabel: t('people.dupOf', { name: per.name }),
                  onClick: () =>
                    App.update((q) => {
                      if (q.people.length >= M.LIMITS.maxPeople) return;
                      const idx = q.people.findIndex((x) => x.id === per.id);
                      const copy = M.clone(q.people[idx]);
                      copy.id = M.uid('p');
                      copy.name = t('people.copyName', { name: per.name });
                      q.people.splice(idx + 1, 0, copy);
                    })
                }),
                button({
                  icon: 'trash',
                  kind: 'ghost',
                  cls: 'btn-danger-ghost',
                  ariaLabel: t('people.deleteOf', { name: per.name }),
                  onClick: async () => {
                    const ok = await App.confirm({
                      title: t('people.deleteOf', { name: per.name }),
                      message: t('people.deleteConfirm', { name: per.name }),
                      confirmLabel: t('common.delete'),
                      danger: true
                    });
                    if (ok)
                      App.undoable(
                        t('people.deleted', { name: per.name }),
                        (q) => (q.people = q.people.filter((x) => x.id !== per.id))
                      );
                  }
                })
              )
            )
          )
        );
      });
      table.appendChild(tbody);
      sec.appendChild(
        card(
          t('people.listCard', { n: p.people.length }),
          h('div', { class: 'table-wrap', 'data-scroll-key': 'people' }, table),
          {
            actions,
            sub: t('people.listSub')
          }
        )
      );
      main.appendChild(sec);
    }
  };

  function bulkAddDialog() {
    const ta = h('textarea', {
      class: 'input textarea',
      rows: 8,
      placeholder: t('people.bulkPh'),
      'aria-label': t('people.bulkAdd')
    });
    App.modal({
      title: t('people.bulkAdd'),
      body: h('div', null, h('p', { class: 'muted', text: t('people.bulkHint') }), ta),
      actions: [
        { label: t('common.cancel') },
        {
          label: t('people.bulkBtn'),
          kind: 'primary',
          onClick: () => {
            const names = ta.value
              .split(/[\r\n,，、]+/)
              .map((s) => s.trim())
              .filter(Boolean);
            if (!names.length) return false;
            const room = M.LIMITS.maxPeople - App.state.project.people.length;
            const list = names.slice(0, room);
            App.update((q) => {
              for (const name of list) {
                q.people.push({
                  id: M.uid('p'),
                  name: name.slice(0, 40),
                  skills: [],
                  minShifts: null,
                  maxShifts: null,
                  maxConsecutive: null,
                  maxNights: null,
                  dayOnly: false,
                  leave: [],
                  wantShifts: [],
                  avoidShifts: [],
                  wantDates: [],
                  avoidDates: [],
                  note: ''
                });
              }
            });
            App.toast(t('people.bulkDone', { n: list.length }), { kind: 'success' });
            return true;
          }
        }
      ]
    });
    ta.focus();
  }

  /** 人员详情：技能、限制、请假 / 想上班 / 想休息日期、班次偏好 */
  function personDialog(pid) {
    const p = App.state.project;
    const orig = p.people.find((x) => x.id === pid);
    if (!orig) return;
    const draft = M.clone(orig);
    let mode = 'leave';
    const body = h('div', { class: 'person-editor' });
    const dates = T.periodDates(p.period.start, p.period.days);

    function draw() {
      clear(body);
      const nameIn = h('input', {
        type: 'text',
        class: 'input',
        value: draft.name,
        maxlength: 40,
        'aria-label': t('people.name')
      });
      nameIn.addEventListener('input', () => (draft.name = nameIn.value));
      const num = (f, min, max, ph) => {
        const el = h('input', {
          type: 'number',
          class: 'input input-num',
          min,
          max,
          value: draft[f] === null ? '' : String(draft[f]),
          placeholder: ph,
          'aria-label': t('people.' + f)
        });
        el.addEventListener('change', () => {
          const v = el.value.trim();
          draft[f] = v === '' ? null : Math.min(max, Math.max(min, Math.round(Number(v)) || 0));
        });
        return el;
      };
      const noteIn = h('input', {
        type: 'text',
        class: 'input',
        value: draft.note,
        maxlength: 500,
        'aria-label': t('people.note')
      });
      noteIn.addEventListener('input', () => (draft.note = noteIn.value));
      const dayOnly = h('input', {
        type: 'checkbox',
        class: 'check',
        checked: draft.dayOnly,
        'aria-label': t('people.dayOnly')
      });
      dayOnly.addEventListener('change', () => (draft.dayOnly = dayOnly.checked));
      body.appendChild(
        h(
          'div',
          { class: 'form-grid' },
          field(t('people.name'), nameIn),
          field(t('people.note'), noteIn),
          field(t('people.minShifts'), num('minShifts', 0, 248, defaultHint(p.rules.shiftBounds.min))),
          field(t('people.maxShifts'), num('maxShifts', 0, 248, defaultHint(p.rules.shiftBounds.max))),
          field(t('people.maxConsecutive'), num('maxConsecutive', 1, 62, defaultHint(p.rules.maxConsecutive.days))),
          field(t('people.maxNights'), num('maxNights', 0, 62, defaultHint(p.rules.maxNights.value))),
          h('label', { class: 'check-label field-check' }, dayOnly, h('span', { text: t('people.dayOnlyLong') }))
        )
      );
      if (p.skills.length) {
        body.appendChild(
          h(
            'div',
            { class: 'field' },
            h('span', { class: 'field-label', text: t('people.skills') }),
            h(
              'div',
              { class: 'chip-row' },
              p.skills.map((k) =>
                chipToggle({
                  label: k.name,
                  pressed: draft.skills.includes(k.id),
                  onClick: () => {
                    draft.skills = draft.skills.includes(k.id)
                      ? draft.skills.filter((x) => x !== k.id)
                      : draft.skills.concat([k.id]);
                    draw();
                  }
                })
              )
            )
          )
        );
      }
      // 班次偏好
      body.appendChild(
        h(
          'div',
          { class: 'field' },
          h('span', { class: 'field-label', text: t('people.shiftPrefs') }),
          h(
            'div',
            { class: 'pref-grid' },
            p.shifts.map((s) => {
              const state = draft.wantShifts.includes(s.id)
                ? 'want'
                : draft.avoidShifts.includes(s.id)
                  ? 'avoid'
                  : 'none';
              const set = (v) => {
                draft.wantShifts = draft.wantShifts.filter((x) => x !== s.id);
                draft.avoidShifts = draft.avoidShifts.filter((x) => x !== s.id);
                if (v === 'want') draft.wantShifts.push(s.id);
                if (v === 'avoid') draft.avoidShifts.push(s.id);
                draw();
              };
              return h(
                'div',
                { class: 'pref-row' },
                h('span', { class: 'shift-dot', style: { '--c': s.color } }),
                h('span', { class: 'pref-name', text: s.name }),
                h(
                  'div',
                  { class: 'seg', role: 'group', 'aria-label': t('people.prefFor', { shift: s.name }) },
                  ['none', 'want', 'avoid'].map((v) =>
                    h('button', {
                      type: 'button',
                      class: 'seg-btn' + (state === v ? ' is-on' : ''),
                      'aria-pressed': state === v ? 'true' : 'false',
                      text: t('people.pref.' + v),
                      onClick: () => set(v)
                    })
                  )
                )
              );
            })
          )
        )
      );
      // 日期：请假 / 想上班 / 想休息
      const lists = { leave: 'leave', want: 'wantDates', avoid: 'avoidDates' };
      body.appendChild(
        h(
          'div',
          { class: 'field' },
          h('span', { class: 'field-label', text: t('people.dates') }),
          h(
            'div',
            { class: 'seg seg-wide', role: 'group', 'aria-label': t('people.dateMode') },
            Object.keys(lists).map((k) =>
              h('button', {
                type: 'button',
                class: 'seg-btn' + (mode === k ? ' is-on' : ''),
                'aria-pressed': mode === k ? 'true' : 'false',
                text: t('people.mode.' + k) + ' (' + draft[lists[k]].filter((d) => dates.includes(d)).length + ')',
                onClick: () => {
                  mode = k;
                  draw();
                }
              })
            )
          ),
          h('p', { class: 'field-hint', text: t('people.modeHint.' + mode) }),
          calendar({
            dates,
            caption: t('people.dates'),
            fkPrefix: 'pd:',
            pressed: (d) => draft[lists[mode]].includes(d),
            cls: (d) => {
              const c = ['is-' + M.dayTypeOf(p, d)];
              if (draft.leave.includes(d)) c.push('mark-leave');
              if (draft.wantDates.includes(d)) c.push('mark-want');
              if (draft.avoidDates.includes(d)) c.push('mark-avoid');
              return c.join(' ');
            },
            label: (d) => {
              const out = [];
              if (draft.leave.includes(d)) out.push(t('people.mode.leave'));
              if (draft.wantDates.includes(d)) out.push(t('people.mode.want'));
              if (draft.avoidDates.includes(d)) out.push(t('people.mode.avoid'));
              return out.join(' · ') || t('dayType.' + M.dayTypeOf(p, d));
            },
            onToggle: (d) => {
              const key = lists[mode];
              draft[key] = draft[key].includes(d) ? draft[key].filter((x) => x !== d) : draft[key].concat([d]);
              // 同一天不能既请假又想上班
              if (mode === 'leave' && draft.leave.includes(d)) draft.wantDates = draft.wantDates.filter((x) => x !== d);
              if (mode === 'want' && draft.wantDates.includes(d)) {
                draft.leave = draft.leave.filter((x) => x !== d);
                draft.avoidDates = draft.avoidDates.filter((x) => x !== d);
              }
              if (mode === 'avoid' && draft.avoidDates.includes(d))
                draft.wantDates = draft.wantDates.filter((x) => x !== d);
              draw();
              const again = body.querySelector('[data-fk="pd:' + d + '"]');
              if (again) again.focus();
            }
          }),
          h(
            'div',
            { class: 'legend' },
            h('span', { class: 'legend-item' }, h('span', { class: 'swatch mark-leave' }), t('people.mode.leave')),
            h('span', { class: 'legend-item' }, h('span', { class: 'swatch mark-want' }), t('people.mode.want')),
            h('span', { class: 'legend-item' }, h('span', { class: 'swatch mark-avoid' }), t('people.mode.avoid'))
          )
        )
      );
    }
    draw();
    App.modal({
      title: t('people.editOf', { name: orig.name }),
      body,
      wide: true,
      actions: [
        { label: t('common.cancel') },
        {
          label: t('common.save'),
          kind: 'primary',
          onClick: () => {
            if (!draft.name.trim()) draft.name = orig.name;
            App.update((q) => {
              const i = q.people.findIndex((x) => x.id === pid);
              if (i >= 0) q.people[i] = draft;
            });
            App.toast(t('common.saved'), { kind: 'success' });
          }
        }
      ]
    });
  }
  App.personDialog = personDialog;

  // ---------- 班次 ----------

  const TEMPLATES = {
    three: [
      ['early', '07:00', '15:00'],
      ['late', '15:00', '23:00'],
      ['night', '23:00', '07:00']
    ],
    two12: [
      ['day12', '08:00', '20:00'],
      ['night12', '20:00', '08:00']
    ],
    office: [['office', '09:00', '17:00']]
  };

  function applyTemplate(key) {
    const list = TEMPLATES[key];
    App.undoable(t('shifts.templateApplied'), (q) => {
      q.shifts = list.map((x, i) => ({
        id: M.uid('s'),
        name: t('shifts.tpl.' + x[0]),
        code: t('shifts.tplCode.' + x[0]),
        color: M.PALETTE[i],
        start: x[1],
        end: x[2],
        night: 'auto',
        category: ''
      }));
      for (const ty of M.DAY_TYPES) {
        q.demand.defaults[ty] = {};
        for (const s of q.shifts) q.demand.defaults[ty][s.id] = 1;
      }
      q.demand.overrides = {};
    });
  }

  App.views.shifts = {
    render(main) {
      const p = App.state.project;
      const sec = page('shifts.title', 'shifts.lead');
      const addShift = () => {
        if (p.shifts.length >= M.LIMITS.maxShifts) {
          App.toast(t('shifts.limit', { n: M.LIMITS.maxShifts }), { kind: 'error' });
          return;
        }
        App.update((q) => {
          const id = M.uid('s');
          q.shifts.push({
            id,
            name: t('shifts.newName', { n: q.shifts.length + 1 }),
            code: String(q.shifts.length + 1),
            color: M.PALETTE[q.shifts.length % M.PALETTE.length],
            start: '09:00',
            end: '17:00',
            night: 'auto',
            category: ''
          });
          for (const ty of M.DAY_TYPES) q.demand.defaults[ty][id] = 1;
        });
      };
      const tplActions = [
        button({ label: t('shifts.add'), icon: 'plus', kind: 'primary', onClick: addShift }),
        h(
          'div',
          { class: 'btn-group', role: 'group', 'aria-label': t('shifts.templates') },
          h('span', { class: 'btn-group-label', text: t('shifts.templates') }),
          Object.keys(TEMPLATES).map((k) =>
            button({
              label: t('shifts.tplName.' + k),
              kind: 'secondary',
              cls: 'btn-sm',
              onClick: async () => {
                const ok = await App.confirm({
                  title: t('shifts.tplName.' + k),
                  message: t('shifts.templateConfirm'),
                  confirmLabel: t('shifts.templateBtn'),
                  danger: true
                });
                if (ok) applyTemplate(k);
              }
            })
          )
        )
      ];
      if (!p.shifts.length) {
        sec.appendChild(
          card(
            null,
            emptyState({
              icon: 'clock',
              title: t('shifts.emptyTitle'),
              text: t('shifts.emptyText'),
              actions: tplActions
            })
          )
        );
        main.appendChild(sec);
        return;
      }
      const tbody = h('tbody');
      p.shifts.forEach((s, i) => {
        const span = T.shiftSpan(s.start, s.end);
        const setF = (f) => (v) => App.update((q) => (q.shifts.find((x) => x.id === s.id)[f] = v));
        const timeIn = (f) => {
          const el = h('input', {
            type: 'time',
            class: 'input input-time',
            value: s[f] === '24:00' ? '00:00' : s[f],
            'data-fk': 's:' + s.id + ':' + f,
            'aria-label': t('shifts.' + f + 'Of', { name: s.name }),
            required: true
          });
          el.addEventListener('change', () => {
            if (T.parseTime(el.value) !== null) setF(f)(el.value);
            else App.render();
          });
          return el;
        };
        const color = h('input', {
          type: 'color',
          class: 'color-input',
          value: s.color,
          'data-fk': 's:' + s.id + ':color',
          'aria-label': t('shifts.colorOf', { name: s.name })
        });
        color.addEventListener('change', () => setF('color')(color.value));
        tbody.appendChild(
          h(
            'tr',
            null,
            h('td', null, color),
            h(
              'td',
              null,
              textInput({
                value: s.name,
                required: true,
                fk: 's:' + s.id + ':name',
                ariaLabel: t('shifts.nameOf', { n: i + 1 }),
                onChange: setF('name')
              })
            ),
            h(
              'td',
              null,
              textInput({
                value: s.code,
                required: true,
                maxLength: 3,
                cls: 'input-code',
                fk: 's:' + s.id + ':code',
                ariaLabel: t('shifts.codeOf', { name: s.name }),
                onChange: setF('code')
              })
            ),
            h('td', null, timeIn('start')),
            h('td', null, timeIn('end')),
            h(
              'td',
              { class: 'nowrap' },
              h('span', { text: t('common.hours', { n: T.hours(span.durMin) }) }),
              span.crossesMidnight ? h('span', { class: 'badge badge-info', text: t('shifts.crosses') }) : null
            ),
            h(
              'td',
              null,
              select({
                value: s.night,
                fk: 's:' + s.id + ':night',
                ariaLabel: t('shifts.nightOf', { name: s.name }),
                options: [
                  {
                    value: 'auto',
                    label: t('shifts.nightAuto', { v: span.autoNight ? t('common.yes') : t('common.no') })
                  },
                  { value: 'yes', label: t('shifts.nightYes') },
                  { value: 'no', label: t('shifts.nightNo') }
                ],
                onChange: setF('night')
              })
            ),
            h(
              'td',
              null,
              textInput({
                value: s.category,
                fk: 's:' + s.id + ':cat',
                ariaLabel: t('shifts.categoryOf', { name: s.name }),
                placeholder: t('shifts.categoryPh'),
                onChange: setF('category')
              })
            ),
            h(
              'td',
              { class: 'col-actions' },
              h(
                'div',
                { class: 'btn-row btn-row-tight' },
                button({
                  icon: 'up',
                  kind: 'ghost',
                  ariaLabel: t('shifts.moveUp', { name: s.name }),
                  disabled: i === 0,
                  onClick: () =>
                    App.update((q) => {
                      const a = q.shifts.splice(i, 1)[0];
                      q.shifts.splice(i - 1, 0, a);
                    })
                }),
                button({
                  icon: 'down',
                  kind: 'ghost',
                  ariaLabel: t('shifts.moveDown', { name: s.name }),
                  disabled: i === p.shifts.length - 1,
                  onClick: () =>
                    App.update((q) => {
                      const a = q.shifts.splice(i, 1)[0];
                      q.shifts.splice(i + 1, 0, a);
                    })
                }),
                button({
                  icon: 'trash',
                  kind: 'ghost',
                  cls: 'btn-danger-ghost',
                  ariaLabel: t('shifts.deleteOf', { name: s.name }),
                  onClick: async () => {
                    const ok = await App.confirm({
                      title: t('shifts.deleteOf', { name: s.name }),
                      message: t('shifts.deleteConfirm', { name: s.name }),
                      confirmLabel: t('common.delete'),
                      danger: true
                    });
                    if (ok)
                      App.undoable(
                        t('shifts.deleted', { name: s.name }),
                        (q) => (q.shifts = q.shifts.filter((x) => x.id !== s.id))
                      );
                  }
                })
              )
            )
          )
        );
      });
      const table = h(
        'table',
        { class: 'table shifts-table' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            ['color', 'name', 'code', 'start', 'end', 'duration', 'night', 'category'].map((k) =>
              h('th', { scope: 'col', text: t('shifts.' + k) })
            ),
            h('th', { scope: 'col', class: 'col-actions', text: t('common.actions') })
          )
        ),
        tbody
      );
      sec.appendChild(
        card(
          t('shifts.listCard', { n: p.shifts.length }),
          [
            h('div', { class: 'table-wrap', 'data-scroll-key': 'shifts' }, table),
            h('p', { class: 'field-hint', text: t('shifts.hint') })
          ],
          { actions: tplActions }
        )
      );
      main.appendChild(sec);
    }
  };

  // ---------- 每日需求 ----------

  App.views.demand = {
    render(main) {
      const p = App.state.project;
      const sec = page('demand.title', 'demand.lead');
      if (!p.shifts.length) {
        sec.appendChild(
          card(
            null,
            emptyState({
              icon: 'clock',
              title: t('shifts.emptyTitle'),
              text: t('demand.needShifts'),
              actions: [button({ label: t('nav.shifts'), kind: 'primary', onClick: () => App.go('shifts') })]
            })
          )
        );
        main.appendChild(sec);
        return;
      }
      // 默认值
      const defTable = h(
        'table',
        { class: 'table table-compact' },
        h(
          'thead',
          null,
          h(
            'tr',
            null,
            h('th', { scope: 'col', text: t('demand.shift') }),
            M.DAY_TYPES.map((ty) => h('th', { scope: 'col', text: t('dayType.' + ty) }))
          )
        ),
        h(
          'tbody',
          null,
          p.shifts.map((s) =>
            h(
              'tr',
              null,
              h('th', { scope: 'row' }, h('span', { class: 'shift-dot', style: { '--c': s.color } }), s.name),
              M.DAY_TYPES.map((ty) =>
                h(
                  'td',
                  null,
                  numInput({
                    value: p.demand.defaults[ty][s.id] || 0,
                    min: 0,
                    max: M.LIMITS.maxDemand,
                    fk: 'def:' + ty + ':' + s.id,
                    ariaLabel: t('demand.defaultOf', { shift: s.name, type: t('dayType.' + ty) }),
                    onChange: (v) => App.update((q) => (q.demand.defaults[ty][s.id] = v))
                  })
                )
              )
            )
          )
        )
      );
      sec.appendChild(
        card(t('demand.defaultsCard'), h('div', { class: 'table-wrap' }, defTable), { sub: t('demand.defaultsSub') })
      );

      // 按日调整
      const dates = T.periodDates(p.period.start, p.period.days);
      const K = p.rules.maxPerDay.on ? p.rules.maxPerDay.value : p.shifts.length;
      const head1 = h('tr', null, h('th', { scope: 'col', class: 'sticky-col', text: t('demand.shift') }));
      const head2 = h('tr', null, h('th', { class: 'sticky-col', text: '' }));
      dates.forEach((d) => {
        const ty = M.dayTypeOf(p, d);
        const has = !!p.demand.overrides[d];
        head1.appendChild(
          h(
            'th',
            { scope: 'col', class: 'day-head is-' + ty, title: App.i18n.fmtDate(d, 'week') },
            h('span', { text: App.i18n.fmtDate(d, 'md') })
          )
        );
        head2.appendChild(
          h(
            'th',
            { class: 'day-head is-' + ty },
            h('span', { class: 'wd', text: App.i18n.weekday(T.weekday(d)) }),
            has
              ? button({
                  icon: 'refresh',
                  kind: 'ghost',
                  cls: 'btn-xs',
                  ariaLabel: t('demand.resetDay', { date: App.i18n.fmtDate(d) }),
                  onClick: () =>
                    App.update((q) => {
                      delete q.demand.overrides[d];
                    })
                })
              : null
          )
        );
      });
      const body = h('tbody');
      p.shifts.forEach((s) => {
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
        dates.forEach((d) => {
          const ov = p.demand.overrides[d];
          const isOv = !!(ov && ov[s.id] !== undefined);
          tr.appendChild(
            h(
              'td',
              { class: 'is-' + M.dayTypeOf(p, d) + (isOv ? ' is-override' : '') },
              numInput({
                value: M.demandFor(p, d, s.id),
                min: 0,
                max: M.LIMITS.maxDemand,
                cls: 'input-cell',
                fk: 'ov:' + d + ':' + s.id,
                ariaLabel: t('demand.cellOf', { date: App.i18n.fmtDate(d, 'week'), shift: s.name }),
                onChange: (v) =>
                  App.update((q) => {
                    const def = q.demand.defaults[M.dayTypeOf(q, d)][s.id] || 0;
                    if (!q.demand.overrides[d]) q.demand.overrides[d] = {};
                    if (v === def) delete q.demand.overrides[d][s.id];
                    else q.demand.overrides[d][s.id] = v;
                    if (!Object.keys(q.demand.overrides[d]).length) delete q.demand.overrides[d];
                  })
              })
            )
          );
        });
        body.appendChild(tr);
      });
      // 合计与可上班人数
      const foot = h('tfoot');
      const totalRow = h('tr', null, h('th', { scope: 'row', class: 'sticky-col', text: t('demand.total') }));
      const availRow = h('tr', null, h('th', { scope: 'row', class: 'sticky-col', text: t('demand.available') }));
      let warnDays = 0;
      dates.forEach((d) => {
        let total = 0;
        for (const s of p.shifts) total += M.demandFor(p, d, s.id);
        const avail = p.people.filter((x) => !(p.rules.leave.on && x.leave.includes(d))).length;
        const short = total > avail * K;
        if (short) warnDays++;
        totalRow.appendChild(h('td', { class: 'num' + (short ? ' is-bad' : ''), text: String(total) }));
        availRow.appendChild(h('td', { class: 'num muted', text: String(avail) }));
      });
      foot.appendChild(totalRow);
      foot.appendChild(availRow);
      const grid = h('table', { class: 'table demand-grid' }, h('thead', null, head1, head2), body, foot);
      const ovCount = Object.keys(p.demand.overrides).length;
      sec.appendChild(
        card(
          t('demand.dailyCard'),
          [
            warnDays
              ? h(
                  'p',
                  { class: 'inline-alert', role: 'status' },
                  icon('alert', 16),
                  t('demand.warnDays', { n: warnDays })
                )
              : null,
            h('div', { class: 'table-wrap', 'data-scroll-key': 'demand' }, grid),
            h(
              'div',
              { class: 'legend' },
              h(
                'span',
                { class: 'legend-item' },
                h('span', { class: 'swatch is-override' }),
                t('demand.overrideLegend')
              )
            )
          ],
          {
            sub: t('demand.dailySub'),
            actions: ovCount
              ? [
                  button({
                    label: t('demand.clearOverrides', { n: ovCount }),
                    kind: 'ghost',
                    cls: 'btn-sm',
                    onClick: () => App.undoable(t('demand.overridesCleared'), (q) => (q.demand.overrides = {}))
                  })
                ]
              : null
          }
        )
      );

      // 技能要求
      const rules = p.demand.skillRules;
      const shiftOpts = [{ value: '*', label: t('demand.eachShift') }].concat(
        p.shifts.map((s) => ({ value: s.id, label: s.name }))
      );
      const skillOpts = p.skills.map((k) => ({ value: k.id, label: k.name }));
      const scopeOpts = M.SKILL_SCOPES.map((s) => ({ value: s, label: t('scope.' + s) }));
      const setR = (id, f) => (v) => App.update((q) => (q.demand.skillRules.find((x) => x.id === id)[f] = v));
      const ruleList = rules.length
        ? h(
            'ul',
            { class: 'rule-list' },
            rules.map((r) =>
              h(
                'li',
                { class: 'rule-item' },
                select({
                  value: r.shiftId,
                  options: shiftOpts,
                  fk: 'sr:' + r.id + ':shift',
                  ariaLabel: t('demand.ruleShift'),
                  onChange: setR(r.id, 'shiftId')
                }),
                h('span', { class: 'rule-word', text: t('demand.atLeast') }),
                numInput({
                  value: r.min,
                  min: 1,
                  max: 99,
                  fk: 'sr:' + r.id + ':min',
                  ariaLabel: t('demand.ruleMin'),
                  onChange: setR(r.id, 'min')
                }),
                h('span', { class: 'rule-word', text: t('demand.peopleWith') }),
                select({
                  value: r.skillId,
                  options: skillOpts,
                  fk: 'sr:' + r.id + ':skill',
                  ariaLabel: t('demand.ruleSkill'),
                  onChange: setR(r.id, 'skillId')
                }),
                select({
                  value: r.scope,
                  options: scopeOpts,
                  fk: 'sr:' + r.id + ':scope',
                  ariaLabel: t('demand.ruleScope'),
                  onChange: setR(r.id, 'scope')
                }),
                r.exceptDates.length
                  ? h(
                      'span',
                      { class: 'badge badge-info', title: r.exceptDates.join(' ') },
                      t('demand.exceptions', { n: r.exceptDates.length }),
                      button({
                        icon: 'x',
                        kind: 'ghost',
                        cls: 'btn-xs',
                        ariaLabel: t('demand.clearExceptions'),
                        onClick: () =>
                          App.update((q) => (q.demand.skillRules.find((x) => x.id === r.id).exceptDates = []))
                      })
                    )
                  : null,
                button({
                  icon: 'trash',
                  kind: 'ghost',
                  cls: 'btn-danger-ghost',
                  ariaLabel: t('demand.deleteRule'),
                  onClick: () =>
                    App.undoable(
                      t('demand.ruleDeleted'),
                      (q) => (q.demand.skillRules = q.demand.skillRules.filter((x) => x.id !== r.id))
                    )
                })
              )
            )
          )
        : h('p', { class: 'muted', text: p.skills.length ? t('demand.noRules') : t('demand.noSkills') });
      sec.appendChild(
        card(t('demand.skillCard'), ruleList, {
          sub: t('demand.skillSub'),
          actions: [
            button({
              label: t('demand.addRule'),
              icon: 'plus',
              kind: 'secondary',
              disabled: !p.skills.length || rules.length >= M.LIMITS.maxSkillRules,
              onClick: () =>
                App.update((q) =>
                  q.demand.skillRules.push({
                    id: M.uid('r'),
                    shiftId: '*',
                    skillId: q.skills[0].id,
                    min: 1,
                    scope: 'all',
                    exceptDates: []
                  })
                )
            }),
            !p.skills.length
              ? button({ label: t('people.addSkill'), kind: 'ghost', onClick: () => App.go('people') })
              : null
          ]
        })
      );
      main.appendChild(sec);
    }
  };

  // ---------- 规则 ----------

  App.views.rules = {
    render(main) {
      const p = App.state.project;
      const r = p.rules;
      const sec = page('rules.title', 'rules.lead');
      const setR = (rule, f) => (v) => App.update((q) => (q.rules[rule][f] = v));
      const ruleCard = (key, params) =>
        h(
          'article',
          { class: 'rule-card' + (r[key].on ? '' : ' is-off') },
          h(
            'div',
            { class: 'rule-card-head' },
            h('h2', { class: 'rule-title', text: t('rules.' + key + '.title') }),
            toggle({
              checked: r[key].on,
              fk: 'rule:' + key,
              ariaLabel: t('rules.toggle', { name: t('rules.' + key + '.title') }),
              onChange: setR(key, 'on')
            })
          ),
          h('p', { class: 'rule-desc', text: t('rules.' + key + '.desc') }),
          params ? h('div', { class: 'rule-params' }, params) : null
        );
      const grid = h(
        'div',
        { class: 'rule-grid' },
        ruleCard(
          'maxPerDay',
          field(
            t('rules.maxPerDay.label'),
            numInput({
              value: r.maxPerDay.value,
              min: 1,
              max: M.LIMITS.maxPerDay,
              fk: 'rp:maxPerDay',
              ariaLabel: t('rules.maxPerDay.label'),
              disabled: !r.maxPerDay.on,
              onChange: setR('maxPerDay', 'value')
            })
          )
        ),
        ruleCard(
          'minRest',
          field(
            t('rules.minRest.label'),
            numInput({
              value: r.minRest.hours,
              min: 0,
              max: M.LIMITS.maxRestHours,
              step: 0.5,
              fk: 'rp:minRest',
              ariaLabel: t('rules.minRest.label'),
              disabled: !r.minRest.on,
              onChange: setR('minRest', 'hours')
            })
          )
        ),
        ruleCard(
          'maxConsecutive',
          field(
            t('rules.maxConsecutive.label'),
            numInput({
              value: r.maxConsecutive.days,
              min: 1,
              max: M.LIMITS.maxDays,
              fk: 'rp:maxConsecutive',
              ariaLabel: t('rules.maxConsecutive.label'),
              disabled: !r.maxConsecutive.on,
              onChange: setR('maxConsecutive', 'days')
            }),
            t('rules.personOverride')
          )
        ),
        ruleCard(
          'maxNights',
          field(
            t('rules.maxNights.label'),
            numInput({
              value: r.maxNights.value,
              min: 0,
              max: M.LIMITS.maxDays,
              allowNull: true,
              placeholder: t('common.unlimited'),
              fk: 'rp:maxNights',
              ariaLabel: t('rules.maxNights.label'),
              disabled: !r.maxNights.on,
              onChange: setR('maxNights', 'value')
            }),
            t('rules.personOverride')
          )
        ),
        ruleCard('shiftBounds', [
          field(
            t('rules.shiftBounds.min'),
            numInput({
              value: r.shiftBounds.min,
              min: 0,
              max: 248,
              allowNull: true,
              placeholder: '0',
              fk: 'rp:boundsMin',
              ariaLabel: t('rules.shiftBounds.min'),
              disabled: !r.shiftBounds.on,
              onChange: setR('shiftBounds', 'min')
            })
          ),
          field(
            t('rules.shiftBounds.max'),
            numInput({
              value: r.shiftBounds.max,
              min: 0,
              max: 248,
              allowNull: true,
              placeholder: t('common.unlimited'),
              fk: 'rp:boundsMax',
              ariaLabel: t('rules.shiftBounds.max'),
              disabled: !r.shiftBounds.on,
              onChange: setR('shiftBounds', 'max')
            }),
            t('rules.personOverride')
          )
        ]),
        ruleCard('leave'),
        ruleCard('dayOnly'),
        ruleCard(
          'skills',
          h('button', {
            type: 'button',
            class: 'link-btn',
            text: t('rules.skills.link'),
            onClick: () => App.go('demand')
          })
        ),
        ruleCard('noOverstaff')
      );
      sec.appendChild(grid);
      main.appendChild(sec);
    }
  };

  // ---------- 目标（软约束权重） ----------

  App.views.objectives = {
    render(main) {
      const p = App.state.project;
      const sec = page('obj.title', 'obj.lead', [
        button({
          label: t('obj.reset'),
          icon: 'refresh',
          kind: 'secondary',
          onClick: () => App.undoable(t('obj.resetDone'), (q) => (q.weights = M.clone(M.DEFAULT_WEIGHTS)))
        })
      ]);
      const list = h('div', { class: 'weight-list' });
      for (const k of root.ShiftScore.PARTS) {
        const id = 'w-' + k;
        const range = h('input', {
          type: 'range',
          id,
          class: 'range',
          min: 0,
          max: 10,
          step: 1,
          value: String(p.weights[k]),
          'data-fk': 'w:' + k,
          'aria-describedby': id + '-desc'
        });
        const out = h('output', { class: 'range-value', for: id, text: String(p.weights[k]) });
        range.addEventListener('input', () => (out.textContent = range.value));
        range.addEventListener('change', () => App.update((q) => (q.weights[k] = Number(range.value))));
        list.appendChild(
          h(
            'div',
            { class: 'weight-row' },
            h('label', { class: 'weight-label', for: id, text: t('obj.' + k + '.title') }),
            h('div', { class: 'weight-control' }, range, out),
            h('p', { class: 'weight-desc', id: id + '-desc', text: t('obj.' + k + '.desc') })
          )
        );
      }
      sec.appendChild(card(t('obj.weightsCard'), list, { sub: t('obj.weightsSub') }));
      main.appendChild(sec);
    }
  };

  // ---------- 数据与备份 ----------

  App.views.data = {
    render(main) {
      const sec = page('data.title', 'data.lead');
      const list = Samples.list(App.i18n.lang);
      sec.appendChild(
        card(
          t('data.samplesCard'),
          h(
            'div',
            { class: 'sample-grid' },
            list.map((s) =>
              h(
                'article',
                { class: 'sample-card' },
                h(
                  'div',
                  { class: 'sample-head' },
                  h('h3', { text: s.name }),
                  h('span', {
                    class: 'badge ' + (s.feasible ? 'badge-ok' : 'badge-warn'),
                    text: s.feasible ? t('data.feasible') : t('data.infeasible')
                  })
                ),
                h('p', { text: s.note }),
                button({
                  label: t('data.load'),
                  icon: 'download',
                  kind: 'secondary',
                  cls: 'btn-sm',
                  attrs: { 'data-sample': s.id },
                  onClick: () => App.loadSample(s.id)
                })
              )
            )
          ),
          { sub: t('data.samplesSub') }
        )
      );
      sec.appendChild(
        card(
          t('data.backupCard'),
          [
            h('p', { class: 'muted', text: t('data.backupText') }),
            h(
              'div',
              { class: 'btn-row' },
              button({ label: t('data.exportJson'), icon: 'download', kind: 'primary', onClick: App.exportJson }),
              button({ label: t('data.importJson'), icon: 'upload', kind: 'secondary', onClick: App.importJson }),
              button({ label: t('data.newBtn'), icon: 'file', kind: 'secondary', onClick: App.newProject })
            )
          ],
          { sub: t('data.backupSub') }
        )
      );
      const st = App.store;
      let size;
      try {
        size = JSON.stringify(App.state.project).length;
      } catch (e) {
        size = 0;
      }
      sec.appendChild(
        card(t('data.storageCard'), [
          h(
            'dl',
            { class: 'kv' },
            h('dt', { text: t('data.storageMode') }),
            h('dd', { text: st.mode === 'local' ? t('data.modeLocal') : t('data.modeMemory') }),
            h('dt', { text: t('data.storageSize') }),
            h('dd', { text: t('data.kb', { n: Math.max(1, Math.round(size / 1024)) }) }),
            h('dt', { text: t('data.storageKey') }),
            h('dd', null, h('code', { text: root.ShiftStorage.KEY }))
          ),
          h('p', { class: 'muted', text: t('data.storageText') }),
          h(
            'div',
            { class: 'btn-row' },
            button({ label: t('data.clearBtn'), icon: 'trash', kind: 'danger', onClick: App.clearLocal })
          )
        ])
      );
      sec.appendChild(
        card(
          t('data.uiCard'),
          h(
            'div',
            { class: 'form-grid' },
            field(
              t('data.theme'),
              select({
                value: App.state.prefs.theme,
                fk: 'pref.theme',
                ariaLabel: t('data.theme'),
                options: [
                  { value: 'system', label: t('theme.system') },
                  { value: 'light', label: t('theme.light') },
                  { value: 'dark', label: t('theme.dark') }
                ],
                onChange: (v) => {
                  App.setTheme(v);
                  App.render();
                }
              })
            ),
            field(
              t('data.lang'),
              select({
                value: App.i18n.lang,
                fk: 'pref.lang',
                ariaLabel: t('data.lang'),
                options: [
                  { value: 'zh-CN', label: '简体中文' },
                  { value: 'en', label: 'English' }
                ],
                onChange: (v) => App.setLang(v)
              })
            )
          )
        )
      );
      sec.appendChild(
        card(t('data.aboutCard'), [
          h('p', { class: 'muted', text: t('data.aboutText') }),
          h('p', { class: 'muted small', text: t('data.privacy') })
        ])
      );
      main.appendChild(sec);
    }
  };
})(window);
