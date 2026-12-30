/**
 * 设置页：单位与打印（单位 / 部门 / 工具名称 / 抽查名称 / 打印表头模板 / 签字栏 / 借期 / 跨夜分界）、
 * 场景预设、班次、抽查点位与时间段、节假日、数据与备份（见 page-data.js）。
 */
/* global PMUI, PMCore, PMData, PMPresets, PMWizard, PMEditors -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;
  root.PMPages = root.PMPages || {};

  function App() {
    return root.PMApp;
  }

  function t(k, p) {
    return App().t(k, p);
  }

  function renderGeneral(view) {
    const d = App().store.get();
    // 表单显示按界面语言换算后的值：没改过的默认表头在英文界面显示英文
    const s = PMCore.clone(App().settings());
    const L = PMData.SET_LIMITS;
    const f = {
      orgName: PMUI.input({ value: s.orgName, maxlength: L.orgName, name: 'orgName' }),
      deptName: PMUI.input({ value: s.deptName, maxlength: L.deptName, name: 'deptName' }),
      appTitle: PMUI.input({
        value: s.appTitle,
        maxlength: L.appTitle,
        name: 'appTitle',
        placeholder: t('app.defaultTitle')
      }),
      inspectionTitle: PMUI.input({ value: s.inspectionTitle, maxlength: L.inspectionTitle, name: 'inspectionTitle' }),
      signers: PMUI.input({
        value: (s.signers || []).join(t('set.signerSep')),
        name: 'signers',
        placeholder: t('set.signersPlaceholder')
      }),
      loanDays: h('input', {
        class: 'input input-num',
        type: 'number',
        min: 0,
        max: 365,
        step: 1,
        value: String(s.loanDays),
        name: 'loanDays'
      }),
      nightCutoff: h('input', {
        class: 'input input-num',
        type: 'number',
        min: 0,
        max: 12,
        step: 1,
        value: String(s.nightCutoff),
        name: 'nightCutoff'
      })
    };
    const show = PMUI.checkbox(t('set.showSigners'), s.showSigners);
    const tpl = {};
    const previews = {};
    const now = App().today();
    const ym = now.slice(0, 7);
    const p = PMCore.ymParts(ym);
    const extra = { year: p.year, month: p.month, date: now, ym: ym };
    const errBox = h('div', { class: 'field-error', role: 'alert' });

    function collect() {
      const out = Object.assign({}, s, {
        orgName: f.orgName.value.trim(),
        deptName: f.deptName.value.trim(),
        appTitle: f.appTitle.value.trim(),
        inspectionTitle: f.inspectionTitle.value.trim(),
        signers: PMData.parseSigners(f.signers.value),
        showSigners: show.input.checked,
        loanDays: Number(f.loanDays.value),
        nightCutoff: Number(f.nightCutoff.value),
        templates: {}
      });
      PMData.TEMPLATE_KEYS.forEach(function (k) {
        out.templates[k] = tpl[k].value;
      });
      return out;
    }

    function updPreview() {
      const c = collect();
      PMData.TEMPLATE_KEYS.forEach(function (k) {
        previews[k].textContent = PMData.docTitle(c, k, extra) || '—';
      });
    }

    const tplRows = h('div', { class: 'tpl-list' });
    PMData.TEMPLATE_KEYS.forEach(function (k) {
      tpl[k] = PMUI.input({ value: s.templates[k], maxlength: L.template, name: 'tpl-' + k });
      previews[k] = h('span', { class: 'tpl-preview' });
      tpl[k].addEventListener('input', updPreview);
      tplRows.appendChild(
        h(
          'div',
          { class: 'tpl-row' },
          PMUI.field(t('set.tpl.' + k), tpl[k]),
          h('p', { class: 'muted small' }, t('set.previewLabel'), ' ', previews[k])
        )
      );
    });
    Object.keys(f).forEach(function (k) {
      f[k].addEventListener('input', updPreview);
    });
    updPreview();

    const save = PMUI.button(
      t('common.save'),
      { kind: 'primary', icon: 'check', data: { role: 'settings-save' } },
      function () {
        const c = collect();
        const errs = PMData.validateSettings(c);
        PMUI.clear(errBox);
        if (errs.length) {
          const ul = h('ul', { class: 'errlist' });
          errs.forEach(function (e) {
            ul.appendChild(h('li', null, App().te(e)));
          });
          errBox.appendChild(ul);
          PMUI.toast(App().te(errs[0]), 'error');
          return;
        }
        App().store.update(function (x) {
          x.settings = c;
          x.settings.preset = x.settings.preset || 'custom';
        });
        App().rebuildShell();
        PMUI.toast(t('set.saved'), 'success');
      }
    );
    const resetTpl = PMUI.button(t('set.resetTpl'), { kind: 'ghost', size: 'sm', icon: 'refresh' }, function () {
      const def = PMPresets.TEMPLATES[App().i18n.lang()] || PMPresets.TEMPLATES['zh-CN'];
      PMData.TEMPLATE_KEYS.forEach(function (k) {
        tpl[k].value = def[k];
      });
      f.signers.value = (PMPresets.SIGNERS[App().i18n.lang()] || PMPresets.SIGNERS['zh-CN']).join(t('set.signerSep'));
      updPreview();
      PMUI.toast(t('set.resetTplDone'), 'info');
    });

    const basicCard = h(
      'section',
      { class: 'card' },
      h('h2', { class: 'card-title' }, PMUI.icon('home'), h('span', null, t('set.basic'))),
      h(
        'div',
        { class: 'form-grid' },
        PMUI.field(t('set.orgName'), f.orgName, { hint: t('set.orgNameHint') }),
        PMUI.field(t('set.deptName'), f.deptName),
        PMUI.field(t('set.appTitle'), f.appTitle, { hint: t('set.appTitleHint') }),
        PMUI.field(t('set.inspectionTitle'), f.inspectionTitle, { hint: t('set.inspectionTitleHint') }),
        PMUI.field(t('set.loanDays'), f.loanDays, { hint: t('set.loanDaysHint') }),
        PMUI.field(t('set.nightCutoff'), f.nightCutoff, { hint: t('set.nightCutoffHint') })
      )
    );
    const printCard = h(
      'section',
      { class: 'card' },
      h('h2', { class: 'card-title' }, PMUI.icon('printer'), h('span', null, t('set.print'))),
      h('p', { class: 'muted small' }, t('set.tplHelp')),
      tplRows,
      PMUI.field(t('set.signers'), f.signers, { hint: t('set.signersHint', { max: L.signers }) }),
      show.el,
      h('div', { class: 'edit-row' }, resetTpl)
    );

    // 场景预设
    const presetBox = h(
      'section',
      { class: 'card' },
      h('h2', { class: 'card-title' }, PMUI.icon('layers'), h('span', null, t('set.presets')))
    );
    presetBox.appendChild(h('p', { class: 'muted small' }, t('set.presetsHelp')));
    let chosen = PMPresets.IDS.indexOf(d.settings.preset) >= 0 ? d.settings.preset : PMPresets.DEFAULT_ID;
    const grid = h('div', { class: 'preset-grid', role: 'radiogroup', 'aria-label': t('set.presets') });
    const drawPresets = function () {
      PMUI.clear(grid);
      PMPresets.list(App().i18n.lang()).forEach(function (p2) {
        const on = p2.id === chosen;
        grid.appendChild(
          h(
            'button',
            {
              type: 'button',
              role: 'radio',
              'aria-checked': String(on),
              class: 'preset-card' + (on ? ' on' : ''),
              dataset: { preset: p2.id },
              onclick: function () {
                chosen = p2.id;
                drawPresets();
              }
            },
            h('b', null, p2.label),
            h('span', null, p2.desc)
          )
        );
      });
    };
    drawPresets();
    const keepOrg = PMUI.checkbox(t('set.keepOrg'), true);
    const replaceShifts = PMUI.checkbox(t('set.replaceShifts'), false);
    presetBox.appendChild(grid);
    presetBox.appendChild(keepOrg.el);
    presetBox.appendChild(replaceShifts.el);
    presetBox.appendChild(
      h(
        'div',
        { class: 'edit-row' },
        PMUI.button(t('set.applyPreset'), { icon: 'check', data: { role: 'apply-preset' } }, function () {
          const label = PMPresets.get(chosen, App().i18n.lang()).label;
          const used = replaceShifts.input.checked
            ? Object.keys(App().store.get().schedule).reduce(function (n, m) {
                return (
                  n +
                  Object.keys(App().store.get().schedule[m]).reduce(function (a, sid) {
                    return a + Object.keys(App().store.get().schedule[m][sid]).length;
                  }, 0)
                );
              }, 0)
            : 0;
          return PMUI.confirm({
            title: t('set.applyPreset'),
            message: t(replaceShifts.input.checked ? 'set.applyPresetMsgShifts' : 'set.applyPresetMsg', {
              name: label,
              n: used
            }),
            danger: replaceShifts.input.checked,
            okText: t('set.applyPreset')
          }).then(function (ok) {
            if (!ok) return;
            App().store.update(function (x) {
              PMData.applyPreset(x, chosen, App().i18n.lang(), {
                replaceShifts: replaceShifts.input.checked,
                keepOrg: keepOrg.input.checked
              });
              if (replaceShifts.input.checked) {
                const ids = x.shiftTypes.map(function (y) {
                  return y.id;
                });
                Object.keys(x.schedule).forEach(function (m) {
                  Object.keys(x.schedule[m]).forEach(function (sid) {
                    const row = x.schedule[m][sid];
                    Object.keys(row).forEach(function (day) {
                      if (ids.indexOf(row[day]) < 0) delete row[day];
                    });
                  });
                });
              }
            });
            App().rebuildShell();
            App().refresh();
            PMUI.toast(t('set.presetApplied', { name: label }), 'success');
          });
        }),
        PMUI.button(t('set.rerunWizard'), { kind: 'ghost', icon: 'wand' }, function () {
          PMWizard.open({ firstRun: false });
        })
      )
    );
    view.appendChild(
      h(
        'div',
        { class: 'settings-grid' },
        h('div', { class: 'settings-col' }, basicCard, presetBox),
        h('div', { class: 'settings-col' }, printCard)
      )
    );
    view.appendChild(errBox);
    view.appendChild(
      h('div', { class: 'sticky-actions' }, h('span', { class: 'muted small' }, t('set.saveHint')), save)
    );
  }

  const TABS = ['', 'shifts', 'inspection', 'holidays', 'data'];

  root.PMPages.settings = {
    render: function (view, ctx) {
      const sub = TABS.indexOf((ctx && ctx.sub) || '') >= 0 ? (ctx && ctx.sub) || '' : '';
      view.appendChild(
        h(
          'div',
          { class: 'page-head' },
          h(
            'div',
            null,
            h('h1', { class: 'page-title' }, t('nav.settings')),
            h('p', { class: 'page-sub' }, t('set.sub'))
          )
        )
      );
      view.appendChild(
        PMUI.tabs(
          [
            { id: '', href: '#/settings', label: t('set.tabGeneral'), icon: 'home' },
            { id: 'shifts', href: '#/settings/shifts', label: t('set.tabShifts'), icon: 'layers' },
            { id: 'inspection', href: '#/settings/inspection', label: App().inspectionTitle(), icon: 'clipboard' },
            { id: 'holidays', href: '#/settings/holidays', label: t('set.tabHolidays'), icon: 'calendar' },
            { id: 'data', href: '#/settings/data', label: t('set.tabData'), icon: 'database' }
          ],
          sub,
          t('nav.settings')
        )
      );
      if (sub === 'shifts')
        view.appendChild(
          h(
            'section',
            { class: 'card' },
            h('h2', { class: 'card-title' }, PMUI.icon('layers'), h('span', null, t('shift.title'))),
            PMEditors.shiftEditor()
          )
        );
      else if (sub === 'inspection')
        view.appendChild(
          h(
            'section',
            { class: 'card' },
            h('h2', { class: 'card-title' }, PMUI.icon('clipboard'), h('span', null, t('insp.maintain'))),
            h('p', { class: 'muted' }, t('insp.maintainHelp')),
            h('div', { class: 'two-col' }, PMEditors.pointsEditor(), PMEditors.slotsEditor())
          )
        );
      else if (sub === 'holidays')
        view.appendChild(
          h(
            'section',
            { class: 'card' },
            h('h2', { class: 'card-title' }, PMUI.icon('calendar'), h('span', null, t('set.tabHolidays'))),
            PMEditors.holidayEditor()
          )
        );
      else if (sub === 'data') root.PMDataPage.render(view);
      else renderGeneral(view);
    }
  };
})(window);
