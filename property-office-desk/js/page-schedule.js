/**
 * 排班页：月历表格（点击循环、右键 / 长按菜单、键盘操作）、人员管理（停用 / 删除）、班次类型、
 * 快速填充（按星期 / 按轮换）、复制上月（按日号 / 按星期）、统计、导出 Excel、A4 横向打印。
 */
/* global PMUI, PMCore, PMEditors, PMData, PMXlsx -- 由 index.html 中先加载的经典脚本提供 */
(function (root) {
  'use strict';

  const h = PMUI.h;
  const Core = PMCore;
  root.PMPages = root.PMPages || {};

  let ym = Core.fmtDate(new Date()).slice(0, 7);
  let host = null;
  let lastLongPress = 0;

  function App() {
    return root.PMApp;
  }

  function t(k, p) {
    return App().t(k, p);
  }

  function data() {
    return App().store.get();
  }

  function monthLabel(m) {
    const p = Core.ymParts(m);
    return t('common.monthLabel', { year: p.year, month: p.month });
  }

  function dayLabel(d) {
    const p = Core.ymParts(ym);
    return t('common.dayLabel', { year: p.year, month: p.month, day: d });
  }

  /* ---------- 格子读写 ---------- */

  function cellValue(d, sid, day) {
    return ((d.schedule[ym] || {})[sid] || {})[day] || '';
  }

  /**
   * 修改一个格子。next 可以是班次 id，或 (当前值, 数据) => 新值 的函数：
   * 函数在写入前、用同步过别的标签页之后的最新数据计算，所以并发编辑同一格不会基于过期值。
   */
  function setCell(sid, day, next) {
    let value = '';
    const r = App().store.update(function (d) {
      const m = (d.schedule[ym] = d.schedule[ym] || {});
      const row = (m[sid] = m[sid] || {});
      value = typeof next === 'function' ? next(row[day] || '', d) : next;
      if (value) row[day] = value;
      else delete row[day];
    });
    if (r.synced) redraw({ sid: sid, day: day });
    else updateCell(sid, day);
    return value;
  }

  function cellAria(d, s, day, st) {
    const hol = Core.holidaysInMonth(d.holidays, ym)[day];
    return (
      s.name +
      ' ' +
      dayLabel(day) +
      ' ' +
      t('week.long.' + Core.weekday(ym, day)) +
      (hol ? ' ' + hol.name : '') +
      ' · ' +
      (st ? st.name : t('sched.unassigned'))
    );
  }

  function paintCell(td, d, s, day) {
    const st = Core.shiftById(d.shiftTypes, cellValue(d, s.id, day));
    td.textContent = st ? Core.shiftShort(st) : '';
    td.classList.toggle('filled', !!st);
    if (st) {
      td.style.background = st.color;
      td.style.color = Core.readableTextColor(st.color);
    } else {
      td.style.background = '';
      td.style.color = '';
    }
    td.title = (st ? st.name : t('sched.unassigned')) + ' · ' + dayLabel(day);
    td.setAttribute('aria-label', cellAria(d, s, day, st));
  }

  function statCells(d, s) {
    const c = Core.countShifts(d.schedule[ym], s.id, d.shiftTypes, ym);
    return d.shiftTypes
      .map(function (x) {
        return c.byShift[x.id];
      })
      .concat([c.attend, c.night]);
  }

  function updateCell(sid, day) {
    if (!host) return;
    const d = data();
    const s = d.staff.find(function (x) {
      return x.id === sid;
    });
    const td = host.querySelector('td.cell[data-sid="' + sid + '"][data-day="' + day + '"]');
    if (!s || !td) return redraw({ sid: sid, day: day });
    paintCell(td, d, s, day);
    const stats = td.parentNode.querySelectorAll('td.stat');
    statCells(d, s).forEach(function (v, i) {
      if (stats[i]) stats[i].textContent = String(v);
    });
  }

  /* ---------- 弹出菜单 ---------- */

  function openMenu(x, y, sid, day, td) {
    const d = data();
    const items = d.shiftTypes.map(function (st, i) {
      return {
        label: st.name,
        swatch: st.color,
        hint: i < 9 ? String(i + 1) : '',
        onSelect: function () {
          setCell(sid, day, st.id);
        }
      };
    });
    items.push({
      label: t('sched.clearCell'),
      swatch: '',
      hint: 'Del',
      onSelect: function () {
        setCell(sid, day, '');
      }
    });
    PMUI.popMenu(x, y, items, { label: t('sched.menuLabel'), returnFocus: td });
  }

  /* ---------- 表格 ---------- */

  function focusCell(td) {
    if (!td) return;
    const old = host.querySelector('td.cell[tabindex="0"]');
    if (old && old !== td) old.tabIndex = -1;
    td.tabIndex = 0;
    td.focus();
  }

  function bindTable(table) {
    let timer = null;
    let sx = 0;
    let sy = 0;
    const cellOf = function (e) {
      return e.target.closest ? e.target.closest('td.cell') : null;
    };
    table.addEventListener('click', function (e) {
      const td = cellOf(e);
      if (!td) return;
      if (Date.now() - lastLongPress < 700) return; // 长按松手后浏览器还会补一个点击，忽略
      focusCell(td);
      setCell(td.dataset.sid, td.dataset.day, function (cur, d) {
        return Core.nextShiftId(d.shiftTypes, cur);
      });
    });
    table.addEventListener('contextmenu', function (e) {
      const td = cellOf(e);
      if (!td) return;
      e.preventDefault();
      if (Date.now() - lastLongPress < 900) return; // 触屏长按已弹出菜单
      focusCell(td);
      openMenu(e.clientX, e.clientY, td.dataset.sid, td.dataset.day, td);
    });
    table.addEventListener('pointerdown', function (e) {
      const td = cellOf(e);
      if (!td || e.pointerType === 'mouse') return;
      sx = e.clientX;
      sy = e.clientY;
      clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        lastLongPress = Date.now();
        focusCell(td);
        openMenu(sx, sy, td.dataset.sid, td.dataset.day, td);
      }, 500);
    });
    table.addEventListener('pointermove', function (e) {
      if (timer && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) {
        clearTimeout(timer);
        timer = null;
      }
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) {
      table.addEventListener(n, function () {
        clearTimeout(timer);
        timer = null;
      });
    });
    // 悬停时高亮所在列的表头
    table.addEventListener('mouseover', function (e) {
      const td = cellOf(e);
      const day = td ? td.dataset.day : '';
      Array.prototype.forEach.call(table.querySelectorAll('thead th.col-hover'), function (th) {
        th.classList.remove('col-hover');
      });
      if (day)
        Array.prototype.forEach.call(table.querySelectorAll('thead th[data-day="' + day + '"]'), function (th) {
          th.classList.add('col-hover');
        });
    });
    // 键盘：方向键移动，Enter / 空格循环，数字键直接选班次，Delete 清空，Shift+F10 / 菜单键弹出菜单
    table.addEventListener('keydown', function (e) {
      const td = e.target.closest ? e.target.closest('td.cell') : null;
      if (!td) return;
      const sid = td.dataset.sid;
      const day = Number(td.dataset.day);
      const rows = Array.prototype.slice.call(table.querySelectorAll('tbody tr'));
      const ri = rows.indexOf(td.parentNode);
      const n = Core.daysInMonth(ym);
      const go = function (r, dd) {
        const row = rows[Math.max(0, Math.min(rows.length - 1, r))];
        const target = row && row.querySelector('td.cell[data-day="' + Math.max(1, Math.min(n, dd)) + '"]');
        if (target) focusCell(target);
      };
      const k = e.key;
      if (k === 'ArrowRight') go(ri, day + 1);
      else if (k === 'ArrowLeft') go(ri, day - 1);
      else if (k === 'ArrowDown') go(ri + 1, day);
      else if (k === 'ArrowUp') go(ri - 1, day);
      else if (k === 'Home') go(ri, 1);
      else if (k === 'End') go(ri, n);
      else if (k === 'Enter' || k === ' ') {
        setCell(sid, day, function (cur, d) {
          return Core.nextShiftId(d.shiftTypes, cur);
        });
      } else if (k === 'Delete' || k === 'Backspace') setCell(sid, day, '');
      else if (/^[1-9]$/.test(k)) {
        const st = data().shiftTypes[Number(k) - 1];
        if (!st) return;
        setCell(sid, day, st.id);
      } else if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) {
        const r = td.getBoundingClientRect();
        openMenu(r.left, r.bottom, sid, day, td);
      } else return;
      e.preventDefault();
    });
  }

  function buildTable(d) {
    const n = Core.daysInMonth(ym);
    const types = d.shiftTypes;
    const hol = Core.holidaysInMonth(d.holidays, ym);
    const today = App().today();
    const staff = Core.staffForMonth(d, ym);
    const colgroup = h('colgroup', null, h('col', { class: 'c-name' }));
    const tr1 = h('tr', null, h('th', { class: 'col-name', rowspan: 2, scope: 'col' }, t('sched.name')));
    const tr2 = h('tr');
    for (let i = 1; i <= n; i++) {
      colgroup.appendChild(h('col', { class: 'c-day' }));
      const wd = Core.weekday(ym, i);
      const cls = ['day'];
      if (wd === 0 || wd === 6) cls.push('wk');
      if (hol[i]) cls.push(hol[i].off ? 'hol-off' : 'hol-work');
      if (Core.dateOf(ym, i) === today) cls.push('today');
      const title = hol[i] ? hol[i].name + ' · ' + t(hol[i].off ? 'hol.off' : 'hol.work') : null;
      tr1.appendChild(
        h(
          'th',
          { class: cls.join(' '), scope: 'col', dataset: { day: i }, title: title },
          String(i),
          hol[i] ? h('span', { class: 'hol-dot', 'aria-hidden': 'true' }) : null
        )
      );
      tr2.appendChild(
        h(
          'th',
          { class: cls.join(' ') + ' wd', scope: 'col', dataset: { day: i }, title: title },
          hol[i] ? Array.from(hol[i].name)[0] : t('week.short.' + wd)
        )
      );
    }
    types.forEach(function (x) {
      colgroup.appendChild(h('col', { class: 'c-stat' }));
      tr1.appendChild(h('th', { class: 'stat', rowspan: 2, scope: 'col', title: x.name }, x.name));
    });
    colgroup.appendChild(h('col', { class: 'c-stat' }));
    colgroup.appendChild(h('col', { class: 'c-stat' }));
    tr1.appendChild(h('th', { class: 'stat', rowspan: 2, scope: 'col' }, t('stat.attend')));
    tr1.appendChild(h('th', { class: 'stat', rowspan: 2, scope: 'col' }, t('sched.nightCount')));
    const tbody = h('tbody');
    let first = true;
    staff.forEach(function (s) {
      const tr = h(
        'tr',
        { dataset: { sid: s.id } },
        h(
          'th',
          { class: 'col-name', scope: 'row' },
          h('span', { class: 'name-text', title: s.name }, s.name),
          s.archived ? h('span', { class: 'tag tag-muted' }, t('staff.archivedTag')) : null
        )
      );
      for (let i = 1; i <= n; i++) {
        const wd = Core.weekday(ym, i);
        const cls = ['cell'];
        if (wd === 0 || wd === 6) cls.push('wk');
        if (hol[i] && hol[i].off) cls.push('hol-off');
        if (Core.dateOf(ym, i) === today) cls.push('today');
        const td = h('td', {
          class: cls.join(' '),
          role: 'gridcell',
          tabindex: first ? '0' : '-1',
          dataset: { sid: s.id, day: i }
        });
        first = false;
        paintCell(td, d, s, i);
        tr.appendChild(td);
      }
      statCells(d, s).forEach(function (v, i, arr) {
        tr.appendChild(h('td', { class: 'stat' + (i === arr.length - 1 ? ' stat-strong' : '') }, String(v)));
      });
      tbody.appendChild(tr);
    });
    const table = h(
      'table',
      {
        class: 'tbl sched',
        role: 'grid',
        'aria-label': t('sched.gridLabel', { month: monthLabel(ym) }),
        dataset: { days: n },
        style: { '--days': String(n), '--stats': String(types.length + 2) }
      },
      colgroup,
      h('thead', null, tr1, tr2),
      tbody
    );
    bindTable(table);
    return table;
  }

  function buildContent() {
    const d = data();
    const staff = Core.staffForMonth(d, ym);
    if (!staff.length) {
      return PMUI.emptyBlock(
        d.staff.length ? t('sched.emptyAllArchived') : t('sched.empty'),
        [
          PMUI.button(t('staff.manage'), { kind: 'primary', icon: 'users' }, openStaff),
          d.meta.demo || d.staff.length ? null : PMUI.linkButton(t('sched.loadDemo'), '#/settings/data', {})
        ],
        'users'
      );
    }
    const legend = h('div', { class: 'legend' });
    d.shiftTypes.forEach(function (x, i) {
      legend.appendChild(
        h(
          'span',
          { class: 'legend-item' },
          PMUI.chip(Core.shiftShort(x), x.color),
          h('span', null, x.name),
          h('kbd', { class: 'no-print' }, String(i + 1))
        )
      );
    });
    const hol = Core.holidaysInMonth(d.holidays, ym);
    const holKeys = Object.keys(hol);
    if (holKeys.length) {
      legend.appendChild(
        h(
          'span',
          { class: 'legend-item legend-hol' },
          h('span', { class: 'hol-dot', 'aria-hidden': 'true' }),
          holKeys
            .map(function (k) {
              return t('sched.holItem', { day: k, name: hol[k].name, type: t(hol[k].off ? 'hol.off' : 'hol.work') });
            })
            .join(t('list.sep'))
        )
      );
    }
    const frag = h('div', { class: 'sched-content' });
    frag.appendChild(legend);
    frag.appendChild(h('p', { class: 'muted hint no-print' }, t('sched.hint')));
    frag.appendChild(h('div', { class: 'table-wrap sched-wrap' }, buildTable(d)));
    return frag;
  }

  function redraw(focus) {
    if (!host || !host.isConnected) return;
    const wrap = host.querySelector('.table-wrap');
    const sl = wrap ? wrap.scrollLeft : 0;
    const st = wrap ? wrap.scrollTop : 0;
    PMUI.clear(host);
    host.appendChild(buildContent());
    const w2 = host.querySelector('.table-wrap');
    if (w2) {
      w2.scrollLeft = sl;
      w2.scrollTop = st;
    }
    if (focus) {
      const td = host.querySelector('td.cell[data-sid="' + focus.sid + '"][data-day="' + focus.day + '"]');
      if (td) focusCell(td);
    }
  }

  /* ---------- 人员管理 ---------- */

  function openStaff() {
    const body = h('div', { class: 'staff-editor' });
    function draw() {
      PMUI.clear(body);
      const d = data();
      const active = d.staff.filter(function (s) {
        return !s.archived;
      });
      const archived = d.staff.filter(function (s) {
        return s.archived;
      });
      body.appendChild(h('p', { class: 'muted' }, t('staff.help')));
      const list = h('ol', { class: 'edit-list numbered' });
      if (!active.length) body.appendChild(h('p', { class: 'muted empty-line' }, t('staff.none')));
      active.forEach(function (s) {
        const msg = h('p', { class: 'field-error', role: 'alert' });
        const inp = PMUI.input({ value: s.name, maxlength: Core.LIMITS.staffName, 'aria-label': t('staff.name') });
        inp.addEventListener('change', function () {
          const e = Core.validateStaffName(data().staff, inp.value, s.id);
          if (e) {
            msg.textContent = App().te(e);
            inp.value = s.name;
            return;
          }
          msg.textContent = '';
          App().store.update(function (x) {
            const p = x.staff.find(function (y) {
              return y.id === s.id;
            });
            if (p) p.name = inp.value.trim();
          });
          redraw();
        });
        const mv = function (delta) {
          return function () {
            App().store.update(function (x) {
              // 只在在岗人员之间移动
              const ids = x.staff
                .filter(function (y) {
                  return !y.archived;
                })
                .map(function (y) {
                  return y.id;
                });
              const i = ids.indexOf(s.id);
              const j = i + delta;
              if (i < 0 || j < 0 || j >= ids.length) return;
              const a = x.staff.findIndex(function (y) {
                return y.id === ids[i];
              });
              const b = x.staff.findIndex(function (y) {
                return y.id === ids[j];
              });
              const tmp = x.staff[a];
              x.staff[a] = x.staff[b];
              x.staff[b] = tmp;
            });
            draw();
            redraw();
          };
        };
        list.appendChild(
          h(
            'li',
            { class: 'edit-row', dataset: { id: s.id } },
            inp,
            h(
              'span',
              { class: 'row-actions' },
              PMUI.button(t('common.moveUp'), { icon: 'up', iconOnly: true, size: 'sm' }, mv(-1)),
              PMUI.button(t('common.moveDown'), { icon: 'down', iconOnly: true, size: 'sm' }, mv(1)),
              PMUI.button(
                t('staff.archive'),
                { icon: 'userOff', size: 'sm', title: t('staff.archiveHint') },
                function () {
                  App().store.update(function (x) {
                    const p = x.staff.find(function (y) {
                      return y.id === s.id;
                    });
                    if (p) p.archived = true;
                  });
                  PMUI.toast(t('staff.archived', { name: s.name }), 'success');
                  draw();
                  redraw();
                }
              ),
              PMUI.button(
                t('common.delete'),
                { icon: 'trash', iconOnly: true, size: 'sm', kind: 'danger-ghost' },
                function () {
                  return deleteStaff(s).then(function () {
                    draw();
                    redraw();
                  });
                }
              )
            ),
            msg
          )
        );
      });
      body.appendChild(list);

      const msg = h('p', { class: 'field-error', role: 'alert' });
      const nameInp = PMUI.input({
        maxlength: Core.LIMITS.staffName,
        placeholder: t('staff.newPlaceholder'),
        'aria-label': t('staff.newName')
      });
      const add = function () {
        const e = Core.validateStaffName(data().staff, nameInp.value, null);
        if (e) {
          msg.textContent = App().te(e);
          nameInp.focus();
          return;
        }
        App().store.update(function (x) {
          x.staff.push({ id: Core.genId('s'), name: nameInp.value.trim() });
        });
        draw();
        redraw();
        const again = body.querySelector('.edit-new input');
        if (again) again.focus();
      };
      nameInp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') add();
      });
      body.appendChild(
        h(
          'div',
          { class: 'edit-row edit-new' },
          nameInp,
          PMUI.button(t('common.add'), { kind: 'primary', icon: 'plus', size: 'sm' }, add),
          msg
        )
      );

      // 批量添加
      const ta = h('textarea', {
        class: 'input',
        rows: 3,
        placeholder: t('staff.batchPlaceholder'),
        'aria-label': t('staff.batch')
      });
      const bmsg = h('p', { class: 'field-error', role: 'alert' });
      body.appendChild(
        h(
          'details',
          { class: 'batch' },
          h('summary', null, t('staff.batch')),
          ta,
          h(
            'div',
            { class: 'edit-row' },
            PMUI.button(t('staff.batchAdd'), { size: 'sm', icon: 'plus' }, function () {
              const names = ta.value
                .split(/[\n,，、;；]+/)
                .map(function (x) {
                  return x.trim();
                })
                .filter(Boolean);
              const cur = data().staff.slice();
              const ok = [];
              const bad = [];
              names.forEach(function (nm) {
                const e = Core.validateStaffName(cur.concat(ok), nm, null);
                if (e) bad.push(nm + '：' + App().te(e));
                else ok.push({ id: Core.genId('s'), name: nm });
              });
              if (ok.length)
                App().store.update(function (x) {
                  x.staff = x.staff.concat(ok);
                });
              bmsg.textContent = bad.join('；');
              PMUI.toast(t('staff.batchDone', { n: ok.length, bad: bad.length }), bad.length ? 'info' : 'success');
              if (!bad.length) {
                draw();
                redraw();
              } else redraw();
            })
          ),
          bmsg
        )
      );

      if (archived.length) {
        const al = h('ul', { class: 'edit-list' });
        archived.forEach(function (s) {
          al.appendChild(
            h(
              'li',
              { class: 'edit-row archived' },
              h('span', { class: 'grow' }, s.name),
              PMUI.button(t('staff.restore'), { icon: 'userOn', size: 'sm' }, function () {
                App().store.update(function (x) {
                  const p = x.staff.find(function (y) {
                    return y.id === s.id;
                  });
                  if (p) delete p.archived;
                });
                draw();
                redraw();
              }),
              PMUI.button(
                t('common.delete'),
                { icon: 'trash', iconOnly: true, size: 'sm', kind: 'danger-ghost' },
                function () {
                  return deleteStaff(s).then(function () {
                    draw();
                    redraw();
                  });
                }
              )
            )
          );
        });
        body.appendChild(h('h3', { class: 'editor-title' }, t('staff.archivedTitle', { n: archived.length })));
        body.appendChild(h('p', { class: 'muted' }, t('staff.archivedHelp')));
        body.appendChild(al);
      }
    }
    draw();
    PMUI.modal({
      title: t('staff.manage'),
      body: body,
      onClose: function () {
        App().refresh();
      }
    });
  }

  function deleteStaff(s) {
    const d = data();
    let cells = 0;
    Object.keys(d.schedule).forEach(function (m) {
      cells += Object.keys((d.schedule[m] || {})[s.id] || {}).length;
    });
    return PMUI.confirm({
      title: t('staff.deleteTitle'),
      message: t('staff.deleteMsg', { name: s.name, n: cells }),
      danger: true,
      okText: t('common.delete')
    }).then(function (ok) {
      if (!ok) return;
      App().store.update(function (x) {
        x.staff = x.staff.filter(function (y) {
          return y.id !== s.id;
        });
        Object.keys(x.schedule).forEach(function (m) {
          delete x.schedule[m][s.id];
        });
        Object.keys(x.adjustments).forEach(function (m) {
          delete x.adjustments[m][s.id];
        });
        delete x.fill.offsets[s.id];
      });
      PMUI.toast(t('staff.deleted', { name: s.name }), 'success');
    });
  }

  /* ---------- 班次类型 ---------- */

  function openShifts() {
    PMUI.modal({
      title: t('shift.title'),
      body: PMEditors.shiftEditor({ onChange: redraw }),
      wide: true,
      onClose: function () {
        App().refresh();
      }
    });
  }

  /* ---------- 复制上月 ---------- */

  function openCopy() {
    const d = data();
    const prev = Core.prevMonth(ym);
    const staff = Core.staffForMonth(d, ym).filter(function (s) {
      return !s.archived;
    });
    if (!staff.length) {
      PMUI.toast(t('sched.needStaff'), 'error');
      return;
    }
    const ids = staff.map(function (s) {
      return s.id;
    });
    if (!Core.monthHasData(d.schedule[prev], ids)) {
      PMUI.toast(t('copy.noSource', { month: monthLabel(prev) }), 'error');
      return;
    }
    let mode = 'date';
    const only = PMUI.checkbox(t('copy.onlyEmpty'), false);
    const info = h('p', { class: 'muted' });
    const upd = function () {
      const r = Core.copyMonthSchedule(d.schedule[prev], ids, prev, ym, mode);
      const miss = r.missingDays.length
        ? t('copy.missing', { days: r.missingDays.join(t('list.sep')) })
        : t('copy.noMissing');
      info.textContent = t('copy.summary', { from: monthLabel(prev), to: monthLabel(ym), n: r.cells }) + ' ' + miss;
    };
    const body = h(
      'div',
      null,
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, t('copy.mode'))),
      PMUI.segmented(
        [
          { value: 'date', label: t('copy.byDate') },
          { value: 'weekday', label: t('copy.byWeekday') }
        ],
        mode,
        function (v) {
          mode = v;
          upd();
        },
        t('copy.mode')
      ),
      h('p', { class: 'muted small' }, t('copy.modeHelp')),
      only.el,
      info
    );
    upd();
    PMUI.modal({
      title: t('copy.title', { from: monthLabel(prev) }),
      body: body,
      actions: [
        { text: t('common.cancel') },
        {
          text: t('copy.go'),
          kind: 'primary',
          icon: 'copy',
          data: { role: 'copy-go' },
          onClick: function () {
            const doCopy = function () {
              let res = null;
              let changed = 0;
              App().store.update(function (x) {
                res = Core.copyMonthSchedule(x.schedule[prev], ids, prev, ym, mode);
                const merged = Core.mergeMonthRows(x.schedule[ym], res.month, only.input.checked);
                x.schedule[ym] = merged.month;
                changed = merged.changed;
              });
              PMUI.toast(t('copy.done', { n: changed }), 'success');
              App().refresh();
            };
            if (!only.input.checked && Core.monthHasData(data().schedule[ym], ids)) {
              return PMUI.confirm({
                title: t('copy.overwriteTitle'),
                message: t('copy.overwriteMsg', { month: monthLabel(ym) }),
                danger: true,
                okText: t('copy.overwrite')
              }).then(function (ok) {
                if (!ok) return false;
                doCopy();
              });
            }
            doCopy();
          }
        }
      ]
    });
  }

  /* ---------- 快速填充 ---------- */

  function openFill() {
    const d = data();
    const staff = Core.staffForMonth(d, ym).filter(function (s) {
      return !s.archived;
    });
    if (!staff.length) {
      PMUI.toast(t('sched.needStaff'), 'error');
      return;
    }
    const saved = d.fill || PMData.defaultFill();
    const st = {
      mode: saved.pattern && saved.pattern.length && !saved.week.some(Boolean) ? 'cycle' : 'week',
      week: saved.week.slice(),
      pattern: saved.pattern.length ? saved.pattern.slice() : [d.shiftTypes[0].id, ''],
      anchor: saved.anchor || ym + '-01',
      offsets: Object.assign({}, saved.offsets),
      holidayShift: saved.holidayShift || '',
      onlyEmpty: true,
      staffIds: staff.map(function (s) {
        return s.id;
      })
    };
    const shiftOpts = [{ value: '', label: t('fill.keep') }].concat(
      d.shiftTypes.map(function (x) {
        return { value: x.id, label: x.name };
      })
    );
    const body = h('div', { class: 'fill' });
    const preview = h('p', { class: 'fill-preview', role: 'status' });
    const errBox = h('p', { class: 'field-error', role: 'alert' });

    function opt() {
      return {
        ym: ym,
        mode: st.mode,
        week: st.week,
        pattern: st.pattern,
        anchor: st.anchor,
        offsets: st.offsets,
        staffIds: st.staffIds,
        holidays: data().holidays,
        holidayShift: st.holidayShift
      };
    }

    function updPreview() {
      const errs = Core.validateFill(opt(), data().shiftTypes);
      if (errs.length) {
        errBox.textContent = errs.map(App().te).join(t('list.sep'));
        preview.textContent = '';
        return false;
      }
      errBox.textContent = '';
      const rows = Core.buildFillRows(opt());
      const merged = Core.mergeMonthRows(data().schedule[ym], rows, st.onlyEmpty);
      preview.textContent = t('fill.preview', { n: merged.changed, people: st.staffIds.length });
      return true;
    }

    function draw() {
      PMUI.clear(body);
      body.appendChild(
        PMUI.segmented(
          [
            { value: 'week', label: t('fill.byWeek') },
            { value: 'cycle', label: t('fill.byCycle') }
          ],
          st.mode,
          function (v) {
            st.mode = v;
            draw();
          },
          t('fill.mode')
        )
      );
      if (st.mode === 'week') {
        body.appendChild(h('p', { class: 'muted small' }, t('fill.weekHelp')));
        const grid = h('div', { class: 'fill-grid week' });
        for (let i = 0; i < 7; i++) {
          const sel = PMUI.select(shiftOpts, st.week[i], { 'aria-label': t('week.long.' + ((i + 1) % 7)) });
          sel.addEventListener('change', function () {
            st.week[i] = sel.value;
            updPreview();
          });
          grid.appendChild(h('label', { class: 'fill-cell' }, h('span', null, t('week.long.' + ((i + 1) % 7))), sel));
        }
        body.appendChild(grid);
      } else {
        body.appendChild(h('p', { class: 'muted small' }, t('fill.cycleHelp')));
        const len = PMUI.select(
          Array.from({ length: 14 }, function (_, i) {
            return { value: String(i + 1), label: t('fill.days', { n: i + 1 }) };
          }),
          String(st.pattern.length),
          { 'aria-label': t('fill.length') }
        );
        len.addEventListener('change', function () {
          const n = Number(len.value);
          while (st.pattern.length < n) st.pattern.push('');
          st.pattern.length = n;
          draw();
        });
        const anchor = h('input', { type: 'date', class: 'input', value: st.anchor, 'aria-label': t('fill.anchor') });
        anchor.addEventListener('change', function () {
          if (Core.isDateStr(anchor.value)) st.anchor = anchor.value;
          updPreview();
        });
        body.appendChild(
          h(
            'div',
            { class: 'edit-row' },
            PMUI.field(t('fill.length'), len),
            PMUI.field(t('fill.anchor'), anchor, { hint: t('fill.anchorHint') })
          )
        );
        const grid = h('div', { class: 'fill-grid' });
        st.pattern.forEach(function (v, i) {
          const sel = PMUI.select(shiftOpts, v, { 'aria-label': t('fill.dayN', { n: i + 1 }) });
          sel.addEventListener('change', function () {
            st.pattern[i] = sel.value;
            updPreview();
          });
          grid.appendChild(h('label', { class: 'fill-cell' }, h('span', null, t('fill.dayN', { n: i + 1 })), sel));
        });
        body.appendChild(grid);
      }

      // 人员与错位
      const tbl = h('tbody');
      staff.forEach(function (s, idx) {
        const cb = h('input', {
          type: 'checkbox',
          checked: st.staffIds.indexOf(s.id) >= 0,
          'aria-label': t('fill.include', { name: s.name })
        });
        cb.addEventListener('change', function () {
          st.staffIds = staff
            .filter(function (x) {
              const box = tbl.querySelector('input[data-sid="' + x.id + '"]');
              return box && box.checked;
            })
            .map(function (x) {
              return x.id;
            });
          updPreview();
        });
        cb.dataset.sid = s.id;
        const cells = [h('td', null, cb), h('th', { scope: 'row', class: 'left' }, s.name)];
        if (st.mode === 'cycle') {
          const off = PMUI.select(
            st.pattern.map(function (_, i) {
              return { value: String(i), label: t('fill.startAt', { n: i + 1 }) };
            }),
            String((st.offsets[s.id] || 0) % st.pattern.length),
            { 'aria-label': t('fill.offsetFor', { name: s.name }) }
          );
          off.dataset.sid = s.id;
          off.addEventListener('change', function () {
            st.offsets[s.id] = Number(off.value);
            updPreview();
          });
          cells.push(h('td', null, off));
        }
        tbl.appendChild(h('tr', { dataset: { idx: idx } }, cells));
      });
      const headCells = [
        h('th', { scope: 'col' }, h('span', { class: 'sr-only' }, t('fill.include', { name: '' }))),
        h('th', { scope: 'col', class: 'left' }, t('sched.name'))
      ];
      if (st.mode === 'cycle') headCells.push(h('th', { scope: 'col' }, t('fill.offset')));
      body.appendChild(h('h3', { class: 'editor-title' }, t('fill.people')));
      if (st.mode === 'cycle')
        body.appendChild(
          h(
            'div',
            { class: 'edit-row' },
            PMUI.button(t('fill.stagger'), { size: 'sm', icon: 'refresh' }, function () {
              staff.forEach(function (s, i) {
                st.offsets[s.id] = i % st.pattern.length;
              });
              draw();
            }),
            h('span', { class: 'muted small' }, t('fill.staggerHelp'))
          )
        );
      body.appendChild(
        h(
          'div',
          { class: 'table-wrap' },
          h('table', { class: 'tbl tbl-compact' }, h('thead', null, h('tr', null, headCells)), tbl)
        )
      );

      // 节假日与覆盖方式
      const hasHol = Object.keys(Core.holidaysInMonth(data().holidays, ym)).length > 0;
      if (hasHol) {
        const hs = PMUI.select(
          [{ value: '', label: t('fill.holidayKeep') }].concat(shiftOpts.slice(1)),
          st.holidayShift,
          {
            'aria-label': t('fill.holiday')
          }
        );
        hs.addEventListener('change', function () {
          st.holidayShift = hs.value;
          updPreview();
        });
        body.appendChild(PMUI.field(t('fill.holiday'), hs, { hint: t('fill.holidayHint') }));
      }
      const only = PMUI.checkbox(t('fill.onlyEmpty'), st.onlyEmpty);
      only.input.addEventListener('change', function () {
        st.onlyEmpty = only.input.checked;
        updPreview();
      });
      body.appendChild(only.el);
      body.appendChild(preview);
      body.appendChild(errBox);
      updPreview();
    }

    draw();
    PMUI.modal({
      title: t('fill.title', { month: monthLabel(ym) }),
      body: body,
      wide: true,
      actions: [
        { text: t('common.cancel') },
        {
          text: t('fill.go'),
          kind: 'primary',
          icon: 'wand',
          data: { role: 'fill-go' },
          onClick: function () {
            if (!updPreview()) return false;
            let changed = 0;
            App().store.update(function (x) {
              const rows = Core.buildFillRows(Object.assign(opt(), { holidays: x.holidays }));
              const merged = Core.mergeMonthRows(x.schedule[ym], rows, st.onlyEmpty);
              x.schedule[ym] = merged.month;
              changed = merged.changed;
              x.fill = {
                week: st.week.slice(),
                pattern: st.mode === 'cycle' ? st.pattern.slice() : x.fill.pattern,
                anchor: st.anchor,
                offsets: Object.assign({}, st.offsets),
                holidayShift: st.holidayShift
              };
              if (st.mode === 'cycle') x.fill.week = ['', '', '', '', '', '', ''];
            });
            PMUI.toast(t('fill.done', { n: changed }), 'success');
            App().refresh();
          }
        }
      ]
    });
  }

  /* ---------- 清空本月 ---------- */

  function clearMonth() {
    const d = data();
    if (!Core.monthHasData(d.schedule[ym])) {
      PMUI.toast(t('sched.nothingToClear'), 'info');
      return;
    }
    return PMUI.confirm({
      title: t('sched.clearMonth'),
      message: t('sched.clearMonthMsg', { month: monthLabel(ym) }),
      danger: true,
      okText: t('sched.clearMonth')
    }).then(function (ok) {
      if (!ok) return;
      App().store.update(function (x) {
        delete x.schedule[ym];
      });
      App().refresh();
    });
  }

  /* ---------- 导出与页面 ---------- */

  function exportXlsx() {
    const d = data();
    if (!Core.staffForMonth(d, ym).length) {
      PMUI.toast(t('sched.needStaff'), 'error');
      return;
    }
    PMUI.downloadXlsx([PMXlsx.scheduleSheet(d, ym, App().t)], App().fileName(t('file.schedule'), ym));
    PMUI.toast(t('common.exported'), 'success');
  }

  function moreMenu(btn) {
    const r = btn.getBoundingClientRect();
    PMUI.popMenu(
      r.left,
      r.bottom + 4,
      [
        { label: t('shift.title'), icon: 'layers', onSelect: openShifts },
        { label: t('sched.clearMonth'), icon: 'trash', onSelect: clearMonth }
      ],
      { label: t('common.more'), returnFocus: btn }
    );
  }

  root.PMPages.schedule = {
    render: function (view, ctx) {
      if (ctx && ctx.query && Core.isYm(ctx.query.m)) ym = ctx.query.m;
      const d = data();
      const p = Core.ymParts(ym);
      view.appendChild(
        h(
          'div',
          { class: 'page-head no-print' },
          h(
            'div',
            null,
            h('h1', { class: 'page-title' }, t('nav.schedule')),
            h('p', { class: 'page-sub' }, App().docTitle('schedule', { year: p.year, month: p.month }))
          )
        )
      );
      const more = PMUI.button(t('common.more'), { icon: 'more', iconOnly: true }, function () {
        moreMenu(more);
      });
      view.appendChild(
        h(
          'div',
          { class: 'toolbar no-print' },
          PMUI.monthBar(ym, function (v) {
            ym = v;
            App().refresh();
          }),
          h('span', { class: 'spacer' }),
          PMUI.button(t('staff.manage'), { icon: 'users' }, openStaff),
          PMUI.button(t('fill.button'), { icon: 'wand' }, openFill),
          PMUI.button(t('copy.button'), { icon: 'copy' }, openCopy),
          PMUI.button(t('common.exportXlsx'), { kind: 'primary', icon: 'download' }, exportXlsx),
          PMUI.button(t('common.print'), { icon: 'printer' }, App().print),
          more
        )
      );
      view.appendChild(
        h(
          'header',
          { class: 'print-head' },
          h('h2', null, App().docTitle('schedule', { year: p.year, month: p.month })),
          h('p', null, t('print.generated', { time: PMUI.fmtDateTime(Date.now()) }))
        )
      );
      host = h('div', { class: 'sched-host' });
      host.appendChild(buildContent());
      view.appendChild(host);
      const line = PMXlsx.signLine(d.settings, App().t);
      if (line) view.appendChild(h('footer', { class: 'print-sign' }, line));
    },
    getMonth: function () {
      return ym;
    },
    setMonth: function (v) {
      ym = v;
    }
  };
})(window);
