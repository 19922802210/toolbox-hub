/**
 * 可复用的编辑器：班次类型、抽查点位 / 时间段列表、节假日。
 * 排班页、抽查页的弹窗和「设置」页共用同一套编辑器，修改立即保存。
 * 所有修改都按 id（或当前值）定位，不依赖渲染时的下标，避免别的标签页同步后改错项。
 */
/* global PMUI, PMCore -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;
  const Core = PMCore;

  function t(k, p) {
    return root.PMApp.t(k, p);
  }

  function te(e) {
    return root.PMApp.te(e);
  }

  function store() {
    return root.PMApp.store;
  }

  const PALETTE = [
    '#fcd34d',
    '#a5b4fc',
    '#86efac',
    '#fca5a5',
    '#fdba74',
    '#93c5fd',
    '#c4b5fd',
    '#f9a8d4',
    '#5eead4',
    '#cbd5e1'
  ];

  function errLine() {
    return h('p', { class: 'field-error', role: 'alert' });
  }

  /* ---------- 班次类型 ---------- */

  /**
   * @param {object} [opt] { onChange: 修改后回调 }
   * @returns {HTMLElement}
   */
  function shiftEditor(opt) {
    const o = opt || {};
    const wrap = h('div', { class: 'editor shift-editor' });
    const changed = function () {
      if (o.onChange) o.onChange();
    };

    function draw() {
      PMUI.clear(wrap);
      const d = store().get();
      const types = d.shiftTypes;
      wrap.appendChild(h('p', { class: 'muted' }, t('shift.help')));
      const list = h('div', { class: 'edit-list', role: 'list' });
      types.forEach(function (tp, i) {
        const msg = errLine();
        const name = PMUI.input({ value: tp.name, maxlength: Core.LIMITS.shiftName, 'aria-label': t('shift.name') });
        const short = PMUI.input({
          value: tp.short || '',
          maxlength: Core.LIMITS.shiftShort,
          placeholder: Core.shiftShort({ name: tp.name }),
          'aria-label': t('shift.short'),
          class: 'input input-short'
        });
        const color = h('input', {
          type: 'color',
          value: tp.color,
          class: 'input-color',
          'aria-label': t('shift.color')
        });
        const kind = PMUI.select(
          Core.KINDS.map(function (k) {
            return { value: k, label: t('kind.' + k) };
          }),
          tp.kind,
          { 'aria-label': t('shift.kind') }
        );
        const save = function () {
          const cand = { name: name.value.trim(), short: short.value.trim(), color: color.value, kind: kind.value };
          const errs = Core.validateShiftType(store().get().shiftTypes, cand, tp.id);
          if (errs.length) {
            msg.textContent = errs.map(te).join(t('list.sep'));
            name.value = tp.name;
            short.value = tp.short || '';
            color.value = tp.color;
            kind.value = tp.kind;
            return;
          }
          msg.textContent = '';
          store().update(function (x) {
            const target = x.shiftTypes.find(function (y) {
              return y.id === tp.id;
            });
            if (target) Object.assign(target, cand);
          });
          draw();
          changed();
        };
        [name, short, color, kind].forEach(function (el) {
          el.addEventListener('change', save);
        });
        const move = function (delta) {
          return function () {
            store().update(function (x) {
              Core.moveItem(
                x.shiftTypes,
                x.shiftTypes.findIndex(function (y) {
                  return y.id === tp.id;
                }),
                delta
              );
            });
            draw();
            changed();
          };
        };
        list.appendChild(
          h(
            'div',
            { class: 'edit-row', role: 'listitem', dataset: { id: tp.id } },
            PMUI.chip(Core.shiftShort(tp), tp.color, 'chip-preview'),
            name,
            short,
            color,
            kind,
            h(
              'span',
              { class: 'row-actions' },
              PMUI.button(t('common.moveUp'), { icon: 'up', iconOnly: true, size: 'sm' }, move(-1)),
              PMUI.button(t('common.moveDown'), { icon: 'down', iconOnly: true, size: 'sm' }, move(1)),
              PMUI.button(
                t('common.delete'),
                { icon: 'trash', iconOnly: true, size: 'sm', kind: 'danger-ghost' },
                function () {
                  return removeShift(tp).then(function (ok) {
                    if (ok) {
                      draw();
                      changed();
                    }
                  });
                }
              )
            ),
            msg
          )
        );
        if (i === 0) name.setAttribute('data-first', '1');
      });
      wrap.appendChild(list);

      // 新增
      const msg = errLine();
      const nm = PMUI.input({
        maxlength: Core.LIMITS.shiftName,
        placeholder: t('shift.newPlaceholder'),
        'aria-label': t('shift.newName')
      });
      const sh = PMUI.input({
        maxlength: Core.LIMITS.shiftShort,
        placeholder: t('shift.short'),
        'aria-label': t('shift.short'),
        class: 'input input-short'
      });
      const col = h('input', {
        type: 'color',
        value: PALETTE[types.length % PALETTE.length],
        class: 'input-color',
        'aria-label': t('shift.color')
      });
      const kd = PMUI.select(
        Core.KINDS.map(function (k) {
          return { value: k, label: t('kind.' + k) };
        }),
        'work',
        { 'aria-label': t('shift.kind') }
      );
      const add = function () {
        const cur = store().get().shiftTypes;
        if (cur.length >= Core.LIMITS.shiftTypes) {
          msg.textContent = t('err.shift.tooMany', { max: Core.LIMITS.shiftTypes });
          return;
        }
        const cand = { name: nm.value.trim(), short: sh.value.trim(), color: col.value, kind: kd.value };
        const errs = Core.validateShiftType(cur, cand, null);
        if (errs.length) {
          msg.textContent = errs.map(te).join(t('list.sep'));
          nm.focus();
          return;
        }
        store().update(function (x) {
          x.shiftTypes.push(Object.assign({ id: Core.genId('t') }, cand));
        });
        draw();
        changed();
        PMUI.toast(t('shift.added', { name: cand.name }), 'success');
      };
      nm.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') add();
      });
      wrap.appendChild(
        h(
          'div',
          { class: 'edit-row edit-new' },
          h('span', { class: 'edit-new-label' }, t('shift.addTitle')),
          nm,
          sh,
          col,
          kd,
          PMUI.button(t('common.add'), { kind: 'primary', icon: 'plus', size: 'sm' }, add),
          msg
        )
      );
    }

    draw();
    return wrap;
  }

  /** 删除班次：已使用的格子变为空白，快速填充模板里的引用一并清掉 */
  function removeShift(tp) {
    const d = store().get();
    if (d.shiftTypes.length <= 1) {
      PMUI.toast(t('shift.keepOne'), 'error');
      return Promise.resolve(false);
    }
    const used = Core.shiftUsage(d.schedule, tp.id);
    return PMUI.confirm({
      title: t('shift.deleteTitle'),
      message: t('shift.deleteMsg', { name: tp.name, n: used }),
      danger: true,
      okText: t('common.delete')
    }).then(function (ok) {
      if (!ok) return false;
      store().update(function (x) {
        x.shiftTypes = x.shiftTypes.filter(function (y) {
          return y.id !== tp.id;
        });
        Object.keys(x.schedule).forEach(function (ym) {
          Object.keys(x.schedule[ym]).forEach(function (sid) {
            const row = x.schedule[ym][sid];
            Object.keys(row).forEach(function (day) {
              if (row[day] === tp.id) delete row[day];
            });
          });
        });
        x.fill.week = x.fill.week.map(function (v) {
          return v === tp.id ? '' : v;
        });
        x.fill.pattern = x.fill.pattern.map(function (v) {
          return v === tp.id ? '' : v;
        });
        if (x.fill.holidayShift === tp.id) x.fill.holidayShift = '';
      });
      PMUI.toast(t('shift.deleted', { name: tp.name }), 'success');
      return true;
    });
  }

  /* ---------- 名称列表（抽查点位 / 时间段） ---------- */

  /**
   * @param {object} cfg
   * @param {string} cfg.title
   * @param {function(object): string[]} cfg.names 从数据取名称数组
   * @param {function(object, number, string): void} cfg.rename
   * @param {function(object, number, number): void} cfg.move
   * @param {function(object, number): void} cfg.remove
   * @param {function(object, string): void} cfg.add
   * @param {number} cfg.max 单项最大长度
   * @param {string} cfg.placeholder
   * @param {string} [cfg.hint]
   * @param {function} [cfg.onChange]
   */
  function listEditor(cfg) {
    const wrap = h('div', { class: 'editor list-editor' });
    function draw() {
      PMUI.clear(wrap);
      wrap.appendChild(h('h3', { class: 'editor-title' }, cfg.title));
      if (cfg.hint) wrap.appendChild(h('p', { class: 'muted' }, cfg.hint));
      const names = cfg.names(store().get());
      const list = h('ol', { class: 'edit-list numbered' });
      names.forEach(function (n) {
        const msg = errLine();
        const inp = PMUI.input({ value: n, maxlength: cfg.max, 'aria-label': cfg.title });
        // 按当前值找下标，防止并发修改后下标错位
        const idx = function () {
          return cfg.names(store().get()).indexOf(n);
        };
        inp.addEventListener('change', function () {
          const cur = cfg.names(store().get());
          const e = Core.validateListName(cur, inp.value, idx(), cfg.max);
          if (e) {
            msg.textContent = te(e);
            inp.value = n;
            return;
          }
          msg.textContent = '';
          store().update(function (x) {
            const i = cfg.names(x).indexOf(n);
            if (i >= 0) cfg.rename(x, i, inp.value.trim());
          });
          draw();
          if (cfg.onChange) cfg.onChange();
        });
        const mv = function (delta) {
          return function () {
            store().update(function (x) {
              cfg.move(x, cfg.names(x).indexOf(n), delta);
            });
            draw();
            if (cfg.onChange) cfg.onChange();
          };
        };
        list.appendChild(
          h(
            'li',
            { class: 'edit-row' },
            inp,
            h(
              'span',
              { class: 'row-actions' },
              PMUI.button(t('common.moveUp'), { icon: 'up', iconOnly: true, size: 'sm' }, mv(-1)),
              PMUI.button(t('common.moveDown'), { icon: 'down', iconOnly: true, size: 'sm' }, mv(1)),
              PMUI.button(
                t('common.delete'),
                { icon: 'trash', iconOnly: true, size: 'sm', kind: 'danger-ghost' },
                function () {
                  if (cfg.names(store().get()).length <= 1) {
                    PMUI.toast(t('list.keepOne'), 'error');
                    return;
                  }
                  store().update(function (x) {
                    const i = cfg.names(x).indexOf(n);
                    if (i >= 0) cfg.remove(x, i);
                  });
                  draw();
                  if (cfg.onChange) cfg.onChange();
                }
              )
            ),
            msg
          )
        );
      });
      wrap.appendChild(list);
      const msg = errLine();
      const np = PMUI.input({ maxlength: cfg.max, placeholder: cfg.placeholder, 'aria-label': cfg.placeholder });
      const add = function () {
        const cur = cfg.names(store().get());
        if (cur.length >= Core.LIMITS.listItems) {
          msg.textContent = t('list.tooMany', { max: Core.LIMITS.listItems });
          return;
        }
        const e = Core.validateListName(cur, np.value, -1, cfg.max);
        if (e) {
          msg.textContent = te(e);
          np.focus();
          return;
        }
        store().update(function (x) {
          cfg.add(x, np.value.trim());
        });
        draw();
        if (cfg.onChange) cfg.onChange();
        const again = wrap.querySelector('.edit-new input');
        if (again) again.focus();
      };
      np.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') add();
      });
      wrap.appendChild(
        h(
          'div',
          { class: 'edit-row edit-new' },
          np,
          PMUI.button(t('common.add'), { kind: 'primary', icon: 'plus', size: 'sm' }, add),
          msg
        )
      );
    }
    draw();
    return wrap;
  }

  function pointsEditor(onChange) {
    return listEditor({
      title: t('insp.points'),
      hint: t('insp.pointsHint'),
      max: Core.LIMITS.pointName,
      placeholder: t('insp.newPoint'),
      onChange: onChange,
      names: function (d) {
        return d.inspection.points.map(function (p) {
          return p.name;
        });
      },
      rename: function (d, i, v) {
        d.inspection.points[i].name = v;
      },
      move: function (d, i, delta) {
        Core.moveItem(d.inspection.points, i, delta);
      },
      remove: function (d, i) {
        d.inspection.points.splice(i, 1);
      },
      add: function (d, v) {
        d.inspection.points.push({ id: Core.genId('p'), name: v });
      }
    });
  }

  function slotsEditor(onChange) {
    return listEditor({
      title: t('insp.slots'),
      hint: t('insp.slotsHint'),
      max: Core.LIMITS.slotName,
      placeholder: t('insp.newSlot'),
      onChange: onChange,
      names: function (d) {
        return d.inspection.slots.slice();
      },
      rename: function (d, i, v) {
        d.inspection.slots[i] = v;
      },
      move: function (d, i, delta) {
        Core.moveItem(d.inspection.slots, i, delta);
      },
      remove: function (d, i) {
        d.inspection.slots.splice(i, 1);
      },
      add: function (d, v) {
        d.inspection.slots.push(v);
      }
    });
  }

  /* ---------- 节假日 ---------- */

  function holidayEditor(opt) {
    const o = opt || {};
    const wrap = h('div', { class: 'editor holiday-editor' });
    const listArea = h('div');
    let year = Number((o.year || root.PMApp.today()).slice(0, 4));
    const changed = function () {
      if (o.onChange) o.onChange();
    };

    function drawList() {
      PMUI.clear(listArea);
      const d = store().get();
      const years = {};
      [year - 1, year, year + 1].forEach(function (y) {
        years[y] = true;
      });
      Object.keys(d.holidays).forEach(function (k) {
        years[Number(k.slice(0, 4))] = true;
      });
      const ysel = PMUI.select(
        Object.keys(years)
          .sort()
          .map(function (y) {
            return { value: y, label: t('hol.year', { year: y }) };
          }),
        String(year),
        { 'aria-label': t('hol.pickYear') }
      );
      ysel.addEventListener('change', function () {
        year = Number(ysel.value);
        drawList();
      });
      const keys = Object.keys(d.holidays)
        .filter(function (k) {
          return Number(k.slice(0, 4)) === year;
        })
        .sort();
      listArea.appendChild(
        h(
          'div',
          { class: 'toolbar' },
          ysel,
          h('span', { class: 'muted' }, t('hol.count', { n: keys.length })),
          h('span', { class: 'spacer' }),
          keys.length
            ? PMUI.button(
                t('hol.clearYear', { year: year }),
                { size: 'sm', kind: 'danger-ghost', icon: 'trash' },
                function () {
                  return PMUI.confirm({
                    title: t('hol.clearYear', { year: year }),
                    message: t('hol.clearYearMsg', { year: year, n: keys.length }),
                    danger: true,
                    okText: t('common.delete')
                  }).then(function (ok) {
                    if (!ok) return;
                    store().update(function (x) {
                      keys.forEach(function (k) {
                        delete x.holidays[k];
                      });
                    });
                    drawList();
                    changed();
                  });
                }
              )
            : null
        )
      );
      if (!keys.length) listArea.appendChild(h('p', { class: 'muted empty-line' }, t('hol.none')));
      else {
        const tb = h('tbody');
        keys.forEach(function (k) {
          const hd = d.holidays[k];
          tb.appendChild(
            h(
              'tr',
              null,
              h('td', null, k),
              h('td', null, t('week.long.' + Core.weekday(k.slice(0, 7), Core.dayOf(k)))),
              h('td', { class: 'left' }, hd.name),
              h(
                'td',
                null,
                h('span', { class: 'tag ' + (hd.off ? 'tag-off' : 'tag-work') }, t(hd.off ? 'hol.off' : 'hol.work'))
              ),
              h(
                'td',
                null,
                PMUI.button(
                  t('hol.deleteOne', { date: k }),
                  { icon: 'trash', iconOnly: true, size: 'sm', kind: 'danger-ghost' },
                  function () {
                    store().update(function (x) {
                      delete x.holidays[k];
                    });
                    drawList();
                    changed();
                  }
                )
              )
            )
          );
        });
        listArea.appendChild(
          h(
            'div',
            { class: 'table-wrap' },
            h(
              'table',
              { class: 'tbl tbl-compact' },
              h(
                'thead',
                null,
                h(
                  'tr',
                  null,
                  h('th', { scope: 'col' }, t('hol.date')),
                  h('th', { scope: 'col' }, t('hol.weekday')),
                  h('th', { scope: 'col', class: 'left' }, t('hol.name')),
                  h('th', { scope: 'col' }, t('hol.type')),
                  h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, t('common.actions')))
                )
              ),
              tb
            )
          )
        );
      }
    }

    // 单条添加
    const msg = errLine();
    const di = h('input', { type: 'date', class: 'input', 'aria-label': t('hol.date') });
    const ni = PMUI.input({
      maxlength: Core.LIMITS.holidayName,
      placeholder: t('hol.namePlaceholder'),
      'aria-label': t('hol.name')
    });
    const ti = PMUI.select(
      [
        { value: 'off', label: t('hol.off') },
        { value: 'work', label: t('hol.work') }
      ],
      'off',
      { 'aria-label': t('hol.type') }
    );
    const addOne = h(
      'div',
      { class: 'edit-row edit-new' },
      h('span', { class: 'edit-new-label' }, t('hol.addOne')),
      di,
      ni,
      ti,
      PMUI.button(t('common.add'), { kind: 'primary', icon: 'plus', size: 'sm' }, function () {
        if (!Core.isDateStr(di.value)) {
          msg.textContent = t('err.holiday.date', { text: di.value || '—' });
          return;
        }
        if (!ni.value.trim()) {
          msg.textContent = t('err.holiday.name');
          return;
        }
        msg.textContent = '';
        store().update(function (x) {
          x.holidays[di.value] = { name: ni.value.trim(), off: ti.value === 'off' };
        });
        year = Number(di.value.slice(0, 4));
        ni.value = '';
        drawList();
        changed();
      }),
      msg
    );

    // 批量添加
    const ta = h('textarea', {
      class: 'input',
      rows: 4,
      placeholder: t('hol.batchPlaceholder'),
      'aria-label': t('hol.batch')
    });
    const bmsg = h('div', { class: 'batch-msg' });
    const batch = h(
      'details',
      { class: 'batch' },
      h('summary', null, t('hol.batch')),
      h('p', { class: 'muted' }, t('hol.batchHelp')),
      ta,
      h(
        'div',
        { class: 'edit-row' },
        PMUI.button(t('hol.batchAdd'), { kind: 'primary', icon: 'plus', size: 'sm' }, function () {
          const r = Core.parseHolidayText(ta.value);
          PMUI.clear(bmsg);
          if (r.errors.length) {
            const ul = h('ul', { class: 'errlist' });
            r.errors.slice(0, 20).forEach(function (e) {
              ul.appendChild(h('li', null, t('imp.lineError', { line: e.line, msg: te(e) })));
            });
            bmsg.appendChild(ul);
          }
          if (!r.items.length) {
            if (!r.errors.length) bmsg.appendChild(h('p', { class: 'field-error' }, t('hol.batchEmpty')));
            return;
          }
          store().update(function (x) {
            r.items.forEach(function (it) {
              x.holidays[it.date] = { name: it.name, off: it.off };
            });
          });
          year = Number(r.items[0].date.slice(0, 4));
          PMUI.toast(
            t('hol.batchDone', { n: r.items.length, bad: r.errors.length }),
            r.errors.length ? 'info' : 'success'
          );
          if (!r.errors.length) ta.value = '';
          drawList();
          changed();
        })
      ),
      bmsg
    );

    wrap.appendChild(h('p', { class: 'muted' }, t('hol.help')));
    wrap.appendChild(listArea);
    wrap.appendChild(addOne);
    wrap.appendChild(batch);
    wrap.appendChild(h('p', { class: 'muted small' }, t('hol.source')));
    drawList();
    return wrap;
  }

  root.PMEditors = {
    shiftEditor: shiftEditor,
    removeShift: removeShift,
    pointsEditor: pointsEditor,
    slotsEditor: slotsEditor,
    holidayEditor: holidayEditor
  };
})(window);
