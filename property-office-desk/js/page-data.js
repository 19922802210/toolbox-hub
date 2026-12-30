/**
 * 设置 → 数据与备份：存储状态与用量、JSON 备份导出 / 导入（导入前校验）、设置文件导出 / 导入、
 * 演示数据、清空（二次确认 + 输入确认词）、外观（主题、语言）、旧版数据清理、关于与第三方库。
 */
/* global PMUI, PMXlsx, PMData, PMPresets -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;
  const MAX_JSON_BYTES = 20 * 1024 * 1024;
  const QUOTA_HINT = 5 * 1024 * 1024;

  function App() {
    return root.PMApp;
  }

  function t(k, p) {
    return App().t(k, p);
  }

  function readJson(file) {
    if (file.size > MAX_JSON_BYTES) return Promise.reject(new Error(t('err.import.fileTooBig', { maxMb: 20 })));
    return PMUI.readFile(file).then(function (buf) {
      const text = PMXlsx.decodeText(buf).text;
      try {
        return JSON.parse(text);
      } catch (e) {
        throw new Error(t('err.backup.notJson'), { cause: e });
      }
    });
  }

  function errUl(errors) {
    const ul = h('ul', { class: 'errlist' });
    errors.forEach(function (e) {
      ul.appendChild(h('li', null, App().te(e)));
    });
    return ul;
  }

  function card(title, iconName, children, cls) {
    return h(
      'section',
      { class: 'card' + (cls ? ' ' + cls : '') },
      h('h2', { class: 'card-title' }, PMUI.icon(iconName), h('span', null, title)),
      children
    );
  }

  function render(view) {
    const store = App().store;
    const d = store.get();
    const st = store.state();
    const grid = h('div', { class: 'grid' });

    // 数据状态
    const used = store.usage();
    const pct = Math.min(100, Math.round((used / QUOTA_HINT) * 100));
    grid.appendChild(
      card(t('data.status'), 'database', [
        h(
          'div',
          { class: 'kv' },
          h('span', { class: 'kv-k' }, t('data.mode')),
          h(
            'b',
            { class: 'kv-v' + (st.mode === 'local' ? '' : ' danger') },
            t(st.mode === 'local' ? 'data.modeLocal' : 'data.modeMemory')
          )
        ),
        h(
          'div',
          { class: 'kv' },
          h('span', { class: 'kv-k' }, t('data.lastBackup')),
          h('b', { class: 'kv-v' }, d.meta.lastBackupAt ? PMUI.fmtDateTime(d.meta.lastBackupAt) : t('data.never'))
        ),
        h(
          'div',
          { class: 'kv' },
          h('span', { class: 'kv-k' }, t('data.counts')),
          h(
            'b',
            { class: 'kv-v' },
            t('data.countsValue', {
              staff: d.staff.length,
              months: Object.keys(d.schedule).length,
              boxes: d.boxes.length,
              records: Object.keys(d.inspection.records).length
            })
          )
        ),
        h(
          'div',
          { class: 'kv' },
          h('span', { class: 'kv-k' }, t('data.usage')),
          h('b', { class: 'kv-v' }, PMUI.fmtBytes(used))
        ),
        h(
          'span',
          {
            class: 'progress' + (pct > 80 ? ' warn' : ''),
            role: 'progressbar',
            'aria-valuemin': '0',
            'aria-valuemax': '100',
            'aria-valuenow': String(pct),
            'aria-label': t('data.usage')
          },
          h('span', { class: 'bar', style: { width: Math.max(2, pct) + '%' } })
        ),
        h('p', { class: 'muted small' }, t('data.usageHint')),
        h('p', { class: 'muted small' }, t('data.where'))
      ])
    );

    // 备份与恢复
    const file = h('input', {
      type: 'file',
      class: 'input-file',
      accept: '.json,application/json',
      'aria-label': t('data.pickBackup')
    });
    const msg = h('div', { class: 'imp-result', 'aria-live': 'polite' });
    grid.appendChild(
      card(t('data.backup'), 'download', [
        h('p', { class: 'muted small' }, t('data.backupHelp')),
        h(
          'div',
          { class: 'edit-row' },
          PMUI.button(
            t('data.exportBackup'),
            { kind: 'primary', icon: 'download', data: { role: 'export-backup' } },
            function () {
              App().exportBackup();
              App().refresh();
            }
          )
        ),
        PMUI.field(t('data.pickBackup'), file),
        h(
          'div',
          { class: 'edit-row' },
          PMUI.button(t('data.importBackup'), { icon: 'upload', data: { role: 'import-backup' } }, function () {
            PMUI.clear(msg);
            const f = file.files && file.files[0];
            if (!f) {
              PMUI.toast(t('data.needFile'), 'error');
              return;
            }
            msg.appendChild(PMUI.loadingBlock(t('data.checking')));
            return readJson(f)
              .then(function (obj) {
                const r = PMData.parseData(obj, { now: Date.now() });
                PMUI.clear(msg);
                if (!r.ok) {
                  msg.appendChild(h('p', { class: 'field-error' }, t('data.invalid')));
                  msg.appendChild(errUl(r.errors));
                  return;
                }
                const x = r.data;
                return PMUI.confirm({
                  title: t('data.importTitle'),
                  message: t('data.importMsg', {
                    staff: x.staff.length,
                    months: Object.keys(x.schedule).length,
                    boxes: x.boxes.length,
                    records: Object.keys(x.inspection.records).length
                  }),
                  detail: r.migratedFrom
                    ? h('p', { class: 'muted' }, t('data.importMigrated', { from: r.migratedFrom }))
                    : null,
                  danger: true,
                  okText: t('data.importOk')
                }).then(function (ok) {
                  if (!ok) return;
                  x.meta.setupDone = true;
                  store.replaceAll(x);
                  PMUI.toast(t('data.imported'), 'success');
                  App().refresh();
                });
              })
              .catch(function (e) {
                PMUI.clear(msg).appendChild(PMUI.errorBlock(e.message || String(e)));
              });
          })
        ),
        msg
      ])
    );

    // 设置文件
    const sfile = h('input', {
      type: 'file',
      class: 'input-file',
      accept: '.json,application/json',
      'aria-label': t('data.pickSettings')
    });
    const withShifts = PMUI.checkbox(t('data.settingsWithShifts'), false);
    const smsg = h('div', { 'aria-live': 'polite' });
    grid.appendChild(
      card(t('data.settingsFile'), 'sliders', [
        h('p', { class: 'muted small' }, t('data.settingsFileHelp')),
        h(
          'div',
          { class: 'edit-row' },
          PMUI.button(t('data.exportSettings'), { icon: 'download' }, function () {
            const name = App().fileName(t('file.settings'), '', 'json');
            PMUI.download(
              new Blob([JSON.stringify(PMData.exportSettings(store.get()), null, 2)], { type: 'application/json' }),
              name
            );
            PMUI.toast(t('common.exported'), 'success');
          })
        ),
        PMUI.field(t('data.pickSettings'), sfile),
        withShifts.el,
        h(
          'div',
          { class: 'edit-row' },
          PMUI.button(t('data.importSettings'), { icon: 'upload' }, function () {
            PMUI.clear(smsg);
            const f = sfile.files && sfile.files[0];
            if (!f) {
              PMUI.toast(t('data.needFile'), 'error');
              return;
            }
            return readJson(f)
              .then(function (obj) {
                const r = PMData.parseSettingsFile(obj);
                if (!r.ok) {
                  smsg.appendChild(errUl(r.errors));
                  return;
                }
                return PMUI.confirm({
                  title: t('data.importSettings'),
                  message: t('data.importSettingsMsg'),
                  okText: t('data.importSettings')
                }).then(function (ok) {
                  if (!ok) return;
                  store.update(function (x) {
                    x.settings = r.value.settings;
                    x.inspection.points = r.value.points;
                    x.inspection.slots = r.value.slots;
                    Object.assign(x.holidays, r.value.holidays);
                    if (withShifts.input.checked) {
                      x.shiftTypes = r.value.shiftTypes;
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
                  PMUI.toast(t('data.settingsImported'), 'success');
                  App().refresh();
                });
              })
              .catch(function (e) {
                PMUI.clear(smsg).appendChild(PMUI.errorBlock(e.message || String(e)));
              });
          })
        ),
        smsg
      ])
    );

    // 演示数据与清空
    const keep = PMUI.checkbox(t('data.clearKeepSettings'), true);
    grid.appendChild(
      card(t('data.demoAndClear'), 'sparkles', [
        h('p', { class: 'muted small' }, t('data.demoHelp')),
        h(
          'div',
          { class: 'edit-row' },
          PMUI.button(t('data.loadDemo'), { icon: 'sparkles', data: { role: 'load-demo' } }, function () {
            return PMUI.confirm({
              title: t('data.loadDemo'),
              message: t('data.loadDemoMsg'),
              danger: true,
              okText: t('data.loadDemoOk')
            }).then(function (ok) {
              if (!ok) return;
              const cur = store.get().settings;
              const demo = PMData.demoData(
                App().thisMonth(),
                App().i18n.lang(),
                PMPresets.IDS.indexOf(cur.preset) >= 0 ? cur.preset : PMPresets.DEFAULT_ID,
                App().today(),
                Date.now()
              );
              store.replaceAll(demo);
              PMUI.toast(t('data.demoLoaded'), 'success');
              App().refresh();
            });
          })
        ),
        h('hr'),
        keep.el,
        h(
          'div',
          { class: 'edit-row' },
          PMUI.button(t('data.clearAll'), { kind: 'danger', icon: 'trash', data: { role: 'clear-all' } }, function () {
            const word = t('data.clearWord');
            return PMUI.confirm({
              title: t('data.clearAll'),
              message: t('data.clearMsg'),
              danger: true,
              okText: t('data.clearOk'),
              requireText: word
            }).then(function (ok) {
              if (!ok) return;
              store.clearAll(keep.input.checked);
              PMUI.toast(t('data.cleared'), 'success');
              App().refresh();
            });
          })
        )
      ])
    );

    // 外观
    const theme = PMUI.select(
      ['auto', 'light', 'dark'].map(function (x) {
        return { value: x, label: t('theme.' + x) };
      }),
      store.prefs().theme,
      { name: 'theme' }
    );
    theme.addEventListener('change', function () {
      App().setTheme(theme.value);
    });
    const lang = PMUI.select(
      [
        { value: 'zh-CN', label: '中文（简体）' },
        { value: 'en', label: 'English' }
      ],
      App().i18n.lang(),
      { name: 'lang' }
    );
    lang.addEventListener('change', function () {
      App().setLang(lang.value);
    });
    grid.appendChild(
      card(t('data.appearance'), 'sun', [
        PMUI.field(t('data.theme'), theme),
        PMUI.field(t('data.language'), lang, { hint: t('data.languageHint') })
      ])
    );

    // 旧版数据
    if (store.hasLegacy()) {
      grid.appendChild(
        card(t('data.legacy'), 'info', [
          h('p', { class: 'muted small' }, t('data.legacyHelp')),
          PMUI.button(t('data.legacyRemove'), { size: 'sm', icon: 'trash' }, function () {
            return PMUI.confirm({
              title: t('data.legacy'),
              message: t('data.legacyConfirm'),
              danger: true,
              okText: t('common.delete')
            }).then(function (ok) {
              if (!ok) return;
              store.removeLegacy();
              PMUI.toast(t('common.deleted'), 'success');
              App().refresh();
            });
          })
        ])
      );
    }

    // 关于
    grid.appendChild(
      card(t('data.about'), 'info', [
        h('p', null, t('data.aboutText', { version: '0.1.0' })),
        h('p', { class: 'muted small' }, t('data.license')),
        h(
          'p',
          { class: 'muted small' },
          t('data.thirdParty', { version: typeof root.XLSX !== 'undefined' ? root.XLSX.version : '—' }),
          ' ',
          h('a', { href: 'lib/SheetJS.LICENSE.txt' }, t('data.licenseFile'))
        ),
        h('p', { class: 'muted small' }, t('data.privacy'))
      ])
    );
    view.appendChild(grid);
  }

  root.PMDataPage = { render: render };
})(window);
