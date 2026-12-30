/**
 * 巡检执行：路线进度与打卡（扫码 / 选择点位 / 输入编码）、点位检查清单、结束后的小结。
 * 每次操作都立即写库；文字说明输入时防抖 400 毫秒保存，离开页面或切到后台时立刻保存。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const F = root.PatrolFmt;
  const U = root.PatrolUtil;
  const Svc = root.PatrolService;
  const Photos = root.PatrolPhotos;
  const Scanner = root.PatrolScanner;
  const { html, icon, badge } = UI;
  const t = (k, p) => App.t(k, p);

  // ---------- 待保存的文字（防抖） ----------

  const pending = new Map();

  function queueSave(key, fn) {
    let d = pending.get(key);
    if (!d) {
      d = UI.debounce((f) => {
        pending.delete(key);
        f().catch(UI.showError);
      }, 400);
      pending.set(key, d);
    }
    d(fn);
  }

  /** 立刻保存所有还没保存的文字 */
  async function flushAll() {
    const list = Array.from(pending.values());
    pending.clear();
    for (const d of list) d.flush();
    // flush 里的保存已排进服务层的串行队列，等队列处理完
    await App.svc.idle();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll();
  });

  // ---------- 路线页 ----------

  let timer = null;

  function elapsedText(run) {
    return F.duration(Date.now() - run.startedAt);
  }

  App.view('run', {
    title: () => t('run.title'),
    async render(params) {
      const { run, checkins } = await App.svc.getRun(params[0]);
      const m = await App.svc.baseMaps();
      if (run.status !== 'active') {
        return html`<div class="page-actions">
            <a class="btn btn-ghost btn-sm" href="#/today">${icon('chevron-left')}${t('common.back')}</a>
          </div>
          ${App.runReport(run, checkins, m.pointsById)}`;
      }
      const byPoint = new Map(checkins.map((c) => [c.pointId, c]));
      const expected = Svc.expectedNextPoint(run, checkins);
      const ep = expected ? m.pointsById.get(expected) : null;
      const scanOk = await Scanner.isSupported();
      const done = byPoint.size;
      const rows = run.pointIds.map((pid, i) => {
        const c = byPoint.get(pid);
        const p = m.pointsById.get(pid);
        const name = c ? c.pointName : p ? p.name : t('record.deletedPoint');
        const code = c ? c.pointCode : p ? p.code : '';
        const area = c ? c.areaName : p && m.areasById.get(p.areaId) ? m.areasById.get(p.areaId).name : '';
        let state;
        if (c) {
          const prob = Svc.checkinProblems(c);
          const ab = c.results.filter((r) => r.status === 'abnormal').length;
          if (!prob.ok) state = badge('warn', t('run.pointIncomplete'));
          else if (ab) state = badge('danger', t('record.abnormalN', { n: ab }));
          else state = badge('ok', t('run.pointDone', { time: F.clock(c.checkedAt) }));
        } else
          state = badge(
            pid === expected ? 'primary' : 'muted',
            pid === expected ? t('run.pointNext') : t('run.pointTodo')
          );
        const cls = c ? 'point-done' : pid === expected ? 'point-next' : 'point-todo';
        return html`<li class="point-row ${cls}">
          <button
            type="button"
            class="point-btn"
            data-action="run:point"
            data-run="${run.id}"
            data-point="${pid}"
            ${UI.raw(!p && !c ? 'disabled' : '')}
          >
            <span class="seq">${i + 1}</span
            ><span class="pt-name">${name}<small class="muted">${code}${area ? ' · ' + area : ''}</small></span
            >${state}${icon('chevron-right', 'row-chevron')}
          </button>
        </li>`;
      });
      return html`<section class="card run-head">
          <div class="run-title">
            <p class="eyebrow">
              ${t('run.eyebrow', { person: run.personName })}${run.slotKey ? ' · ' + t('record.planned', { time: F.clock(run.plannedAt) }) : ' · ' + t('record.adhoc')}
            </p>
            <h2>${run.routeName}</h2>
            <p class="muted small">
              ${t('run.startedAt', { time: F.clock(run.startedAt) })} · ${t('run.elapsed')}
              <span class="elapsed" data-start="${run.startedAt}">${elapsedText(run)}</span>
            </p>
          </div>
          <div class="run-progress">
            <strong>${done}<span class="muted">/${run.pointIds.length}</span></strong
            ><progress max="${run.pointIds.length}" value="${done}" aria-label="${t('run.progress')}"></progress>
          </div>
        </section>
        <section class="card next-card">
          ${
            ep
              ? html`<p class="eyebrow">${t('run.nextPoint')}</p>
                  <h3>${ep.name} <code>${ep.code}</code></h3>
                  <p class="muted small">${ep.location || ''}</p>`
              : html`<p class="eyebrow">${t('run.allChecked')}</p>
                  <h3>${t('run.allCheckedHint')}</h3>`
          }
          <div class="checkin-actions">
            ${
              scanOk
                ? html`<button type="button" class="btn btn-primary btn-lg" data-action="run:scan" data-run="${run.id}">
                    ${icon('scan')}${t('run.scan')}
                  </button>`
                : ''
            }
            ${
              ep
                ? html`<button
                    type="button"
                    class="btn ${scanOk ? 'btn-secondary' : 'btn-primary'} btn-lg"
                    data-action="run:point"
                    data-run="${run.id}"
                    data-point="${ep.id}"
                  >
                    ${icon('pin')}${t('run.checkinNext')}
                  </button>`
                : ''
            }
            <button type="button" class="btn btn-ghost btn-lg" data-action="run:code" data-run="${run.id}">
              ${icon('keyboard')}${t('run.enterCode')}
            </button>
          </div>
          ${scanOk ? '' : html`<p class="muted small">${t('run.noScanner')}</p>`}
        </section>
        <h3 class="section-title">${t('run.pointsTitle')}</h3>
        <ol class="point-list" role="list">
          ${rows}
        </ol>
        <div class="sticky-footer">
          ${
            checkins.length
              ? ''
              : html`<button type="button" class="btn btn-ghost" data-action="run:cancel" data-run="${run.id}">
                  ${t('run.cancel')}
                </button>`
          }
          <button type="button" class="btn btn-primary btn-lg grow" data-action="run:finish" data-run="${run.id}">
            ${icon('flag')}${t('run.finish')}
          </button>
        </div>`;
    },
    mount(rootEl) {
      clearInterval(timer);
      const el = UI.$('.elapsed', rootEl);
      if (el) {
        timer = setInterval(() => {
          if (!el.isConnected) return clearInterval(timer);
          el.textContent = F.duration(Date.now() - Number(el.dataset.start));
        }, 20000);
      }
    },
    unmount() {
      clearInterval(timer);
    }
  });

  /**
   * 打卡：顺序不对时先提示，确认后继续。
   */
  async function doCheckIn(runId, pointId, method) {
    const { run, checkins } = await App.svc.getRun(runId);
    const existing = checkins.find((c) => c.pointId === pointId);
    if (existing) {
      App.go('#/checkin/' + existing.id);
      return;
    }
    const expected = Svc.expectedNextPoint(run, checkins);
    const m = await App.svc.baseMaps();
    const p = m.pointsById.get(pointId);
    if (expected && expected !== pointId) {
      const ep = m.pointsById.get(expected);
      const go = await UI.confirmDialog({
        title: t('run.orderTitle'),
        message: t('run.orderMsg', { expected: ep ? ep.name : '', point: p ? p.name : '' }),
        detail: t('run.orderDetail'),
        confirmText: t('run.orderContinue')
      });
      if (!go) return;
    }
    const res = await App.svc.checkIn({ runId, pointId, method });
    UI.toast(
      res.outOfOrder
        ? t('run.checkedInOutOfOrder', { point: res.checkin.pointName })
        : t('run.checkedIn', { point: res.checkin.pointName }),
      {
        type: res.outOfOrder ? 'warn' : 'ok'
      }
    );
    App.go('#/checkin/' + res.checkin.id);
  }

  async function checkInByCode(runId, text, method) {
    const code = U.parseScanText(text);
    if (!code) throw U.makeError('scan_bad_code');
    const point = await App.svc.findPointByCode(code);
    const { run } = await App.svc.getRun(runId);
    if (!point) throw U.makeError('scan_unknown_code', { code });
    if (!run.pointIds.includes(point.id)) throw U.makeError('scan_not_in_route', { code, name: point.name });
    await doCheckIn(runId, point.id, method);
  }

  App.on({
    'run:point': (el) => UI.busy(el, () => doCheckIn(el.dataset.run, el.dataset.point, 'manual')),
    'run:scan': (el) =>
      UI.busy(el, async () => {
        const text = await Scanner.scan();
        if (text) await checkInByCode(el.dataset.run, text, 'scan');
      }),
    'run:code': async (el) => {
      const runId = el.dataset.run;
      const { run } = await App.svc.getRun(runId);
      const m = await App.svc.baseMaps();
      const codes = run.pointIds.map((id) => m.pointsById.get(id)).filter(Boolean);
      await UI.openDialog({
        title: t('run.enterCode'),
        size: 'sm',
        body: html`<div class="field" data-field="code">
          <label for="code-input">${t('run.codeLabel')}</label
          ><input
            id="code-input"
            name="code"
            class="input-code"
            autocomplete="off"
            autocapitalize="characters"
            spellcheck="false"
            list="code-list"
            required
            maxlength="32"
            placeholder="B1-01"
          /><datalist id="code-list">${codes.map((p) => html`<option value="${p.code}">${p.name}</option>`)}</datalist>
          <p class="hint">${t('run.codeHint')}</p>
        </div>`,
        actions: html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button
          ><button type="submit" class="btn btn-primary">${t('run.checkinBtn')}</button>`,
        onSubmit: async (form, data) => {
          const text = String(data.get('code') || '');
          const code = U.parseScanText(text);
          if (!code) throw U.makeError('validation', { errors: [{ field: 'code', code: 'scan_bad_code' }] });
          const point = await App.svc.findPointByCode(code);
          if (!point)
            throw U.makeError('validation', {
              errors: [{ field: 'code', code: 'scan_unknown_code', params: { code } }]
            });
          if (!run.pointIds.includes(point.id))
            throw U.makeError('validation', {
              errors: [{ field: 'code', code: 'scan_not_in_route', params: { code, name: point.name } }]
            });
          setTimeout(() => doCheckIn(runId, point.id, 'code').catch(UI.showError), 0);
          return true;
        }
      }).result;
    },
    'run:finish': (el) =>
      UI.busy(el, async () => {
        await flushAll();
        const { run, checkins } = await App.svc.getRun(el.dataset.run);
        const bad = checkins.filter((c) => !Svc.checkinProblems(c).ok);
        if (bad.length) {
          const go = await UI.confirmDialog({
            title: t('run.incompleteTitle'),
            message: t('run.incompleteMsg', { points: bad.map((c) => c.pointName).join(t('common.listSep')) }),
            confirmText: t('run.incompleteGo')
          });
          if (go) App.go('#/checkin/' + bad[0].id);
          return;
        }
        const left = run.pointIds.length - new Set(checkins.map((c) => c.pointId)).size;
        const ok = await UI.confirmDialog({
          title: t('run.finishTitle'),
          message: left ? t('run.finishLeft', { n: left }) : t('run.finishAll'),
          confirmText: t('run.finish'),
          danger: left > 0
        });
        if (!ok) return;
        await App.svc.finishRun({ runId: run.id });
        App.go('#/summary/' + run.id);
      }),
    'run:cancel': async (el) => {
      const ok = await UI.confirmDialog({
        title: t('run.cancelTitle'),
        message: t('run.cancelMsg'),
        confirmText: t('run.cancel'),
        danger: true
      });
      if (!ok) return;
      await UI.busy(el, async () => {
        await App.svc.cancelRun({ runId: el.dataset.run });
        UI.toast(t('run.cancelled'), { type: 'ok' });
        App.go('#/today');
      });
    }
  });

  // ---------- 点位检查清单 ----------

  function itemCard(checkin, r, locked) {
    const st = r.status || 'unset';
    const lockedItem = locked || !!r.ticketId;
    const seg = ['ok', 'abnormal', 'na'].map(
      (s) =>
        html`<button
          type="button"
          class="seg-btn seg-${s}"
          data-action="checkin:set"
          data-checkin="${checkin.id}"
          data-item="${r.itemId}"
          data-status="${s}"
          aria-pressed="${r.status === s ? 'true' : 'false'}"
          ${UI.raw(lockedItem ? 'disabled' : '')}
        >
          ${icon(s === 'ok' ? 'check' : s === 'abnormal' ? 'alert' : 'minus')}<span>${t('result.' + s)}</span>
        </button>`
    );
    const nid = 'note-' + r.itemId;
    const abnormal =
      r.status === 'abnormal'
        ? html`<div class="item-abnormal">
            <div class="field" data-field="${nid}">
              <label for="${nid}">${t('checkin.noteLabel')}</label
              ><textarea
                id="${nid}"
                rows="2"
                maxlength="500"
                data-input="checkin:note"
                data-checkin="${checkin.id}"
                data-item="${r.itemId}"
                placeholder="${t('checkin.notePlaceholder')}"
                ${UI.raw(lockedItem ? 'readonly' : '')}
              >
${r.note}</textarea>
            </div>
            ${Photos.thumbs(r.photoIds, lockedItem ? {} : { removeAction: 'checkin:removePhoto', removeAttrs: 'data-checkin="' + U.escapeHtml(checkin.id) + '" data-item="' + U.escapeHtml(r.itemId) + '"' })}
            ${r.photosPurged ? html`<p class="muted small">${t('photo.purgedN', { n: r.photosPurged })}</p>` : ''}
            ${
              lockedItem
                ? ''
                : html`<div class="photo-tools">
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      data-action="checkin:camera"
                      data-item="${r.itemId}"
                    >
                      ${icon('camera')}${t('checkin.camera')}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm"
                      data-action="checkin:gallery"
                      data-item="${r.itemId}"
                    >
                      ${icon('image')}${t('checkin.gallery')}
                    </button>
                    <input
                      type="file"
                      class="sr-only"
                      tabindex="-1"
                      aria-hidden="true"
                      accept="image/*"
                      capture="environment"
                      id="cam-${r.itemId}"
                      data-change="checkin:photos"
                      data-checkin="${checkin.id}"
                      data-item="${r.itemId}"
                    />
                    <input
                      type="file"
                      class="sr-only"
                      tabindex="-1"
                      aria-hidden="true"
                      accept="image/*"
                      multiple
                      id="gal-${r.itemId}"
                      data-change="checkin:photos"
                      data-checkin="${checkin.id}"
                      data-item="${r.itemId}"
                    />
                  </div>`
            }
            ${
              r.ticketId
                ? html`<a class="btn btn-ghost btn-sm ticket-link" href="#/ticket/${r.ticketId}"
                    >${icon('ticket')}${t('checkin.ticketCreated')}</a
                  >`
                : locked
                  ? ''
                  : html`<button
                      type="button"
                      class="btn btn-danger-soft btn-sm"
                      data-action="checkin:ticket"
                      data-checkin="${checkin.id}"
                      data-item="${r.itemId}"
                    >
                      ${icon('ticket')}${t('checkin.toTicket')}
                    </button>`
            }
          </div>`
        : '';
    return html`<li class="item-card item-${st}" data-item-card="${r.itemId}">
      <div class="item-head">
        <h3>${r.itemName}</h3>
        ${r.hint ? html`<p class="muted small">${r.hint}</p>` : ''}
      </div>
      <div class="seg" role="group" aria-label="${t('checkin.resultFor', { item: r.itemName })}">${seg}</div>
      ${abnormal}
    </li>`;
  }

  async function rerenderItem(checkin, itemId, focusStatus) {
    const { run } = await App.svc.getRun(checkin.runId);
    const r = checkin.results.find((x) => x.itemId === itemId);
    const li = UI.$('[data-item-card="' + CSS.escape(itemId) + '"]');
    if (!li || !r) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = UI.toHtml(itemCard(checkin, r, run.status !== 'active'));
    const fresh = tmp.firstElementChild;
    li.replaceWith(fresh);
    Photos.hydrate(fresh);
    updateProgress(checkin);
    if (focusStatus) {
      const btn = UI.$('[data-status="' + focusStatus + '"]', fresh);
      if (btn) btn.focus();
      if (focusStatus === 'abnormal') {
        const ta = UI.$('textarea', fresh);
        if (ta && !ta.value) ta.focus();
      }
    }
  }

  function updateProgress(checkin) {
    const el = UI.$('.checkin-progress');
    if (!el) return;
    const done = checkin.results.filter((r) => r.status).length;
    el.textContent = t('checkin.progress', { done, total: checkin.results.length });
  }

  App.view('checkin', {
    title: () => t('checkin.title'),
    async render(params) {
      const { checkin, run } = await App.svc.getCheckin(params[0]);
      const locked = run.status !== 'active';
      const done = checkin.results.filter((r) => r.status).length;
      return html`<div class="page-actions">
          <a class="btn btn-ghost btn-sm" href="#/run/${run.id}">${icon('chevron-left')}${t('checkin.back')}</a
          ><span class="muted small checkin-progress"
            >${t('checkin.progress', { done, total: checkin.results.length })}</span
          >
        </div>
        <section class="card checkin-head">
          <p class="eyebrow">
            ${t('checkin.eyebrow', { n: checkin.seq + 1, total: run.pointIds.length, time: F.clock(checkin.checkedAt), method: F.method(checkin.method) })}
          </p>
          <h2>${checkin.pointName} <code>${checkin.pointCode}</code></h2>
          <p class="muted">${checkin.areaName}${checkin.location ? ' · ' + checkin.location : ''}</p>
          ${checkin.outOfOrder ? html`<p class="note note-warn small">${icon('alert')}${t('record.outOfOrder')}</p>` : ''}
          ${locked ? html`<p class="note small">${icon('lock')}${t('checkin.locked')}</p>` : ''}
          ${
            locked
              ? ''
              : html`<div class="checkin-tools">
                  <button
                    type="button"
                    class="btn btn-secondary btn-sm"
                    data-action="checkin:allOk"
                    data-checkin="${checkin.id}"
                  >
                    ${icon('check-all')}${t('checkin.allOk')}</button
                  ><span class="muted small">${t('checkin.allOkHint')}</span>
                </div>`
          }
        </section>
        <ol class="item-list" role="list">
          ${checkin.results.map((r) => itemCard(checkin, r, locked))}
        </ol>
        <section class="card">
          <div class="field">
            <label for="remark">${t('checkin.remark')}</label
            ><textarea
              id="remark"
              rows="2"
              maxlength="500"
              data-input="checkin:remark"
              data-checkin="${checkin.id}"
              placeholder="${t('checkin.remarkPlaceholder')}"
              ${UI.raw(locked ? 'readonly' : '')}
            >
${checkin.remark}</textarea>
          </div>
        </section>
        ${
          locked
            ? ''
            : html`<div class="sticky-footer">
                <button
                  type="button"
                  class="btn btn-primary btn-lg grow"
                  data-action="checkin:done"
                  data-checkin="${checkin.id}"
                >
                  ${icon('check')}${t('checkin.done')}
                </button>
              </div>`
        }`;
    },
    unmount() {
      flushAll();
    }
  });

  App.on({
    'checkin:set': (el) =>
      UI.busy(el, async () => {
        const checkin = await App.svc.setResult({
          checkinId: el.dataset.checkin,
          itemId: el.dataset.item,
          status: el.dataset.status
        });
        await rerenderItem(checkin, el.dataset.item, el.dataset.status);
      }),
    'checkin:note': (el) => {
      const { checkin: checkinId, item } = el.dataset;
      const value = el.value;
      queueSave('note:' + checkinId + ':' + item, () => App.svc.setResult({ checkinId, itemId: item, note: value }));
    },
    'checkin:remark': (el) => {
      const checkinId = el.dataset.checkin;
      const value = el.value;
      queueSave('remark:' + checkinId, () => App.svc.setRemark({ checkinId, remark: value }));
    },
    'checkin:allOk': (el) =>
      UI.busy(el, async () => {
        await flushAll();
        const { changed } = await App.svc.setAllOk({ checkinId: el.dataset.checkin });
        UI.toast(t('checkin.allOkDone', { n: changed }), { type: 'ok' });
        await App.refresh();
      }),
    'checkin:camera': (el) => {
      const input = UI.$('#cam-' + CSS.escape(el.dataset.item));
      if (input) input.click();
    },
    'checkin:gallery': (el) => {
      const input = UI.$('#gal-' + CSS.escape(el.dataset.item));
      if (input) input.click();
    },
    'checkin:photos': async (el) => {
      const files = Array.from(el.files || []);
      el.value = '';
      if (!files.length) return;
      const { checkin: checkinId, item } = el.dataset;
      UI.toast(t('photo.compressing', { n: files.length }), { type: 'info', timeout: 1500 });
      const res = await Photos.compressAll(files);
      let latest = null;
      for (const p of res.photos) {
        try {
          latest = (await App.svc.addResultPhoto({ checkinId, itemId: item, photo: p })).checkin;
        } catch (err) {
          UI.showError(err);
          break;
        }
      }
      if (res.failed)
        UI.toast(t('photo.someFailed', { n: res.failed }) + ' ' + UI.errorText(res.lastError), { type: 'error' });
      if (latest) {
        UI.toast(t('photo.added', { n: res.photos.length }), { type: 'ok' });
        await rerenderItem(latest, item);
      }
    },
    'checkin:removePhoto': async (el) => {
      const ok = await UI.confirmDialog({
        title: t('photo.removeTitle'),
        message: t('photo.removeMsg'),
        confirmText: t('photo.remove'),
        danger: true
      });
      if (!ok) return;
      const checkin = await App.svc.removeResultPhoto({
        checkinId: el.dataset.checkin,
        itemId: el.dataset.item,
        photoId: el.dataset.photoId
      });
      await rerenderItem(checkin, el.dataset.item);
    },
    'checkin:ticket': (el) =>
      UI.busy(el, async () => {
        await flushAll();
        const person = await App.requirePerson();
        if (!person) return;
        const { ticket, existed } = await App.svc.createTicketFromResult({
          checkinId: el.dataset.checkin,
          itemId: el.dataset.item,
          by: person.name
        });
        UI.toast(existed ? t('checkin.ticketExists', { no: ticket.no }) : t('checkin.ticketDone', { no: ticket.no }), {
          type: 'ok',
          action: { label: t('checkin.viewTicket'), href: '#/ticket/' + ticket.id }
        });
        const { checkin } = await App.svc.getCheckin(el.dataset.checkin);
        await rerenderItem(checkin, el.dataset.item);
      }),
    'checkin:done': (el) =>
      UI.busy(el, async () => {
        await flushAll();
        const { checkin, run } = await App.svc.getCheckin(el.dataset.checkin);
        UI.$$('.item-invalid').forEach((x) => x.classList.remove('item-invalid'));
        const bad = checkin.results.filter((r) => !r.status || (r.status === 'abnormal' && !U.cleanMultiline(r.note)));
        if (bad.length) {
          for (const r of bad) {
            const li = UI.$('[data-item-card="' + CSS.escape(r.itemId) + '"]');
            if (li) li.classList.add('item-invalid');
          }
          const first = bad[0];
          const li = UI.$('[data-item-card="' + CSS.escape(first.itemId) + '"]');
          if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' });
          const p = Svc.checkinProblems(checkin);
          UI.toast(p.unset ? t('checkin.unsetLeft', { n: p.unset }) : t('checkin.noteMissing', { n: p.missingNote }), {
            type: 'warn'
          });
          return;
        }
        UI.toast(t('checkin.pointDone', { point: checkin.pointName }), { type: 'ok' });
        App.go('#/run/' + run.id);
      })
  });

  // ---------- 小结 ----------

  App.view('summary', {
    title: () => t('summary.title'),
    async render(params) {
      const { run, checkins } = await App.svc.getRun(params[0]);
      const m = await App.svc.baseMaps();
      const sm = run.summary || Svc.runSummary(run, checkins, Date.now());
      return html`<section class="card done-hero">
          <div class="done-icon" aria-hidden="true">${icon('check')}</div>
          <div>
            <h2>${t('summary.heading')}</h2>
            <p class="muted">
              ${t('summary.lead', {
                duration: F.duration(sm.durationMs),
                rate: F.percent(sm.completionRate),
                abnormal: sm.abnormalCount
              })}
            </p>
          </div>
        </section>
        ${App.runReport(run, checkins, m.pointsById)}
        <div class="sticky-footer">
          <a class="btn btn-secondary grow" href="#/today">${t('summary.backToday')}</a>
          ${sm.ticketCount ? html`<a class="btn btn-primary grow" href="#/tickets">${t('summary.viewTickets', { n: sm.ticketCount })}</a>` : ''}
        </div>`;
    }
  });

  App.flushPendingSaves = flushAll;
})(typeof self !== 'undefined' ? self : this);
