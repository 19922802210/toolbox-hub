/**
 * 首次设置向导（3 步）：语言与场景预设 → 单位与部门 → 演示数据或空白开始。
 * 以后可以在「设置」里重新运行；已有数据时只改设置，不动数据。
 */
/* global PMUI, PMPresets, PMData, PMCore -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;

  function open(opt) {
    const App = root.PMApp;
    const store = App.store;
    const o = opt || {};
    const data = store.get();
    const hasData = !!(data.staff.length || data.boxes.length || Object.keys(data.inspection.records).length);
    const state = {
      step: 0,
      lang: App.i18n.lang(),
      preset: PMPresets.IDS.indexOf(data.settings.preset) >= 0 ? data.settings.preset : PMPresets.DEFAULT_ID,
      org: null,
      dept: null,
      insp: null,
      start: 'demo'
    };
    const steps = hasData ? 2 : 3;
    const body = h('div', { class: 'wizard' });
    let m = null;
    let reopening = false;

    function t(k, p) {
      return App.t(k, p);
    }

    function presetDefaults() {
      return PMPresets.get(state.preset, state.lang).settings;
    }

    function fill() {
      const p = presetDefaults();
      if (state.org === null) state.org = hasData ? data.settings.orgName : p.orgName;
      if (state.dept === null) state.dept = hasData ? data.settings.deptName : p.deptName;
      if (state.insp === null) state.insp = hasData ? App.settings().inspectionTitle : p.inspectionTitle;
    }

    function stepper() {
      const labels = [t('wiz.step1'), t('wiz.step2'), t('wiz.step3')].slice(0, steps);
      return h(
        'ol',
        { class: 'wiz-steps' },
        labels.map(function (l, i) {
          return h(
            'li',
            {
              class: i === state.step ? 'on' : i < state.step ? 'done' : '',
              'aria-current': i === state.step ? 'step' : null
            },
            h('span', { class: 'num' }, String(i + 1)),
            h('span', null, l)
          );
        })
      );
    }

    function draw() {
      PMUI.clear(body);
      body.appendChild(stepper());
      if (state.step === 0) {
        body.appendChild(h('p', { class: 'muted' }, t('wiz.intro')));
        body.appendChild(
          h(
            'div',
            { class: 'field' },
            h('span', { class: 'field-label' }, t('wiz.language')),
            PMUI.segmented(
              [
                { value: 'zh-CN', label: '中文' },
                { value: 'en', label: 'English' }
              ],
              state.lang,
              function (v) {
                state.lang = v;
                App.setLang(v);
                state.org = state.dept = state.insp = null;
                reopen();
              },
              t('wiz.language')
            )
          )
        );
        const grid = h('div', { class: 'preset-grid', role: 'radiogroup', 'aria-label': t('wiz.preset') });
        PMPresets.list(state.lang).forEach(function (p) {
          const on = p.id === state.preset;
          grid.appendChild(
            h(
              'button',
              {
                type: 'button',
                role: 'radio',
                'aria-checked': String(on),
                class: 'preset-card' + (on ? ' on' : ''),
                dataset: { preset: p.id },
                onclick: function () {
                  state.preset = p.id;
                  if (!hasData) state.org = state.dept = state.insp = null;
                  draw();
                }
              },
              h('b', null, p.label),
              h('span', null, p.desc)
            )
          );
        });
        body.appendChild(h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('wiz.preset')), grid));
        if (hasData) body.appendChild(h('p', { class: 'muted' }, t('wiz.hasData')));
      } else if (state.step === 1) {
        fill();
        const org = PMUI.input({ value: state.org, maxlength: PMData.SET_LIMITS.orgName, name: 'orgName' });
        const dept = PMUI.input({ value: state.dept, maxlength: PMData.SET_LIMITS.deptName, name: 'deptName' });
        const insp = PMUI.input({
          value: state.insp,
          maxlength: PMData.SET_LIMITS.inspectionTitle,
          name: 'inspectionTitle'
        });
        const preview = h('p', { class: 'wiz-preview' });
        const upd = function () {
          state.org = org.value;
          state.dept = dept.value;
          state.insp = insp.value;
          const s = Object.assign({}, presetDefaults(), {
            orgName: state.org,
            deptName: state.dept,
            inspectionTitle: state.insp
          });
          const ym = App.thisMonth();
          const p = PMCore.ymParts(ym);
          preview.textContent = PMData.docTitle(s, 'schedule', { year: p.year, month: p.month });
        };
        [org, dept, insp].forEach(function (x) {
          x.addEventListener('input', upd);
        });
        upd();
        body.appendChild(PMUI.field(t('set.orgName'), org, { hint: t('wiz.orgHint') }));
        body.appendChild(PMUI.field(t('set.deptName'), dept));
        body.appendChild(PMUI.field(t('set.inspectionTitle'), insp, { hint: t('set.inspectionTitleHint') }));
        body.appendChild(
          h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('wiz.previewLabel')), preview)
        );
      } else {
        const opts = [
          { value: 'demo', title: t('wiz.startDemo'), desc: t('wiz.startDemoDesc') },
          { value: 'empty', title: t('wiz.startEmpty'), desc: t('wiz.startEmptyDesc') }
        ];
        const grid = h('div', { class: 'preset-grid', role: 'radiogroup', 'aria-label': t('wiz.step3') });
        opts.forEach(function (x) {
          const on = x.value === state.start;
          grid.appendChild(
            h(
              'button',
              {
                type: 'button',
                role: 'radio',
                'aria-checked': String(on),
                class: 'preset-card' + (on ? ' on' : ''),
                dataset: { start: x.value },
                onclick: function () {
                  state.start = x.value;
                  draw();
                }
              },
              h('b', null, x.title),
              h('span', null, x.desc)
            )
          );
        });
        body.appendChild(grid);
        body.appendChild(h('p', { class: 'muted' }, t('wiz.later')));
      }
      if (m) {
        const foot = m.foot;
        foot.querySelector('[data-role="back"]').hidden = state.step === 0;
        foot.querySelector('[data-role="next"]').hidden = state.step === steps - 1;
        foot.querySelector('[data-role="finish"]').hidden = state.step !== steps - 1;
      }
      const first = body.querySelector('input, [aria-checked="true"]');
      if (first && m) first.focus();
    }

    function finish() {
      fill();
      const now = Date.now();
      const ym = App.thisMonth();
      const custom = {
        orgName: String(state.org || '').trim(),
        deptName: String(state.dept || '').trim(),
        inspectionTitle: String(state.insp || '').trim() || presetDefaults().inspectionTitle
      };
      if (hasData) {
        store.update(function (d) {
          PMData.applyPreset(d, state.preset, state.lang, { replaceShifts: false });
          Object.assign(d.settings, custom);
          d.meta.setupDone = true;
        });
      } else {
        const d =
          state.start === 'demo'
            ? PMData.demoData(ym, state.lang, state.preset, App.today(), now)
            : PMData.emptyData(state.lang, state.preset, now);
        Object.assign(d.settings, custom);
        d.meta.setupDone = true;
        store.replaceAll(d);
      }
      App.rebuildShell();
      PMUI.toast(t('wiz.done'), 'success');
      if (o.firstRun) App.go('');
      else App.refresh();
    }

    function skip() {
      store.update(function (d) {
        d.meta.setupDone = true;
      });
    }

    function reopen() {
      reopening = true;
      if (m) {
        m.close();
        m = null;
      }
      reopening = false;
      build();
    }

    function build() {
      draw();
      m = PMUI.modal({
        title: t('wiz.title'),
        body: body,
        wide: true,
        cls: 'modal-wizard',
        onClose: function () {
          if (!reopening && !store.get().meta.setupDone) skip();
        },
        actions: [
          { text: t('wiz.skip'), kind: 'ghost', data: { role: 'skip' }, onClick: skip },
          {
            text: t('common.back'),
            icon: 'left',
            data: { role: 'back' },
            onClick: function () {
              state.step = Math.max(0, state.step - 1);
              draw();
              return false;
            }
          },
          {
            text: t('common.next'),
            kind: 'primary',
            data: { role: 'next' },
            onClick: function () {
              state.step = Math.min(steps - 1, state.step + 1);
              draw();
              return false;
            }
          },
          { text: t('wiz.finish'), kind: 'primary', icon: 'check', data: { role: 'finish' }, onClick: finish }
        ]
      });
      draw();
    }

    build();
  }

  root.PMWizard = { open: open };
})(window);
