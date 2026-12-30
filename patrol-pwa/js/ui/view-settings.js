/**
 * 设置与数据管理：外观、单位与标签、工单默认值、存储用量与持久化、备份导出 / 导入、照片清理、
 * 演示数据与清空、应用（离线缓存、安装、更新）与关于。
 */
(function (root) {
  'use strict';

  const App = root.PatrolApp;
  const UI = root.PatrolUI;
  const F = root.PatrolFmt;
  const U = root.PatrolUtil;
  const T = root.PatrolTickets;
  const B = root.PatrolBackup;
  const { html, icon } = UI;
  const t = (k, p) => App.t(k, p);

  const MAX_IMPORT_BYTES = 300 * 1024 * 1024;

  function section(id, title, body, desc) {
    return html`<section class="card settings-card" id="set-${id}" aria-labelledby="set-${id}-title">
      <h2 id="set-${id}-title">${title}</h2>
      ${desc ? html`<p class="muted small">${desc}</p>` : ''}${body}
    </section>`;
  }

  function appearance() {
    const p = App.prefs;
    return section(
      'look',
      t('settings.appearance'),
      html`<div class="setting-row">
          <span class="setting-label" id="lbl-theme">${t('settings.theme')}</span>
          <div class="seg seg-sm" role="group" aria-labelledby="lbl-theme">
            ${['system', 'light', 'dark'].map(
              (v) =>
                html`<button
                  type="button"
                  class="seg-btn"
                  data-action="settings:theme"
                  data-value="${v}"
                  aria-pressed="${p.theme === v ? 'true' : 'false'}"
                >
                  ${icon(v === 'dark' ? 'moon' : v === 'light' ? 'sun' : 'monitor')}<span
                    >${t('settings.theme.' + v)}</span
                  >
                </button>`
            )}
          </div>
        </div>
        <div class="setting-row">
          <label class="setting-label" for="set-lang">${t('settings.language')}</label
          ><select id="set-lang" data-change="settings:lang">
            <option value="zh" ${UI.raw(App.lang === 'zh' ? 'selected' : '')}>中文</option>
            <option value="en" ${UI.raw(App.lang === 'en' ? 'selected' : '')}>English</option>
          </select>
        </div>
        <div class="setting-row">
          <label class="setting-label" for="set-large"
            >${t('settings.large')}<small class="muted">${t('settings.largeHint')}</small></label
          ><input
            id="set-large"
            type="checkbox"
            class="switch"
            data-change="settings:large"
            ${UI.raw(p.large ? 'checked' : '')}
          />
        </div>`
    );
  }

  function orgSection() {
    const s = App.settings;
    return section(
      'org',
      t('settings.org'),
      html`<form class="form-grid" data-submit="settings:org">
        <div class="field" data-field="orgName">
          <label for="set-org">${t('settings.orgName')}</label
          ><input
            id="set-org"
            name="orgName"
            maxlength="40"
            value="${s.orgName}"
            placeholder="${t('settings.orgNamePh')}"
          />
          <p class="hint">${t('settings.orgNameHint')}</p>
        </div>
        <div class="field" data-field="labelHint">
          <label for="set-hint">${t('settings.labelHint')}</label
          ><input
            id="set-hint"
            name="labelHint"
            maxlength="80"
            value="${s.labelHint}"
            placeholder="${t('labels.defaultHint')}"
          />
        </div>
        <div class="span-2"><button type="submit" class="btn btn-primary">${t('common.save')}</button></div>
      </form>`,
      t('settings.orgDesc')
    );
  }

  function ticketSection() {
    const s = App.settings;
    return section(
      'tickets',
      t('settings.ticketDefaults'),
      html`<form class="form-grid" data-submit="settings:tickets">
        <div class="field" data-field="defaultPriority">
          <label for="set-pri">${t('settings.defaultPriority')}</label
          ><select id="set-pri" name="defaultPriority">
            ${T.PRIORITIES.map(
              (p) =>
                html`<option value="${p}" ${UI.raw(s.defaultPriority === p ? 'selected' : '')}>
                  ${F.priority(p)}
                </option>`
            )}
          </select>
        </div>
        <fieldset class="field span-2">
          <legend>${t('settings.sla')}</legend>
          <div class="sla-grid">
            ${T.PRIORITIES.slice()
              .reverse()
              .map(
                (p) =>
                  html`<label class="field-inline"
                    ><span>${F.priority(p)}</span
                    ><input
                      type="number"
                      name="sla-${p}"
                      min="1"
                      max="2160"
                      step="1"
                      required
                      value="${s.slaHours[p]}"
                    /><span class="muted small">${t('settings.hours')}</span></label
                  >`
              )}
          </div>
        </fieldset>
        <div class="span-2"><button type="submit" class="btn btn-primary">${t('common.save')}</button></div>
      </form>`,
      t('settings.ticketDesc')
    );
  }

  function storageSection(sum) {
    const hasApi = !!(navigator.storage && navigator.storage.estimate);
    const counts = [
      ['points', sum.points],
      ['routes', sum.routes],
      ['runs', sum.runs],
      ['checkins', sum.checkins],
      ['tickets', sum.tickets],
      ['photos', sum.photos]
    ];
    return section(
      'storage',
      t('settings.storage'),
      html`<p class="storage-mode ${App.storageMode === 'memory' ? 'note note-danger' : 'muted small'}">
          ${
            App.storageMode === 'memory'
              ? t('settings.storageMemory', { reason: App.storageError || '' })
              : t('settings.storageIdb')
          }
        </p>
        <dl class="count-grid">
          ${counts.map(
            ([k, v]) =>
              html`<div>
                <dt>${t('settings.count.' + k)}</dt>
                <dd>${v}</dd>
              </div>`
          )}
          <div>
            <dt>${t('settings.photoBytes')}</dt>
            <dd>${F.bytes(sum.photoBytes)}</dd>
          </div>
        </dl>
        ${
          hasApi
            ? html`<div class="estimate" id="storage-estimate" aria-live="polite">
                <p class="muted small">${t('common.loading')}</p>
              </div>`
            : html`<p class="muted small">${t('settings.noEstimate')}</p>`
        }`,
      t('settings.storageDesc')
    );
  }

  function backupSection() {
    return section(
      'backup',
      t('settings.backup'),
      html`<form class="backup-form" data-submit="settings:export">
          <fieldset class="field">
            <legend>${t('settings.exportScope')}</legend>
            <label class="radio-row"
              ><input type="radio" name="scope" value="all" checked /><span
                >${t('settings.scopeAll')}<small class="muted">${t('settings.scopeAllHint')}</small></span
              ></label
            >
            <label class="radio-row"
              ><input type="radio" name="scope" value="base" /><span
                >${t('settings.scopeBase')}<small class="muted">${t('settings.scopeBaseHint')}</small></span
              ></label
            >
          </fieldset>
          <label class="check"
            ><input type="checkbox" name="photos" checked /><span>${t('settings.includePhotos')}</span></label
          >
          <div>
            <button type="submit" class="btn btn-primary">${icon('download')}${t('settings.exportBtn')}</button>
          </div>
        </form>
        <hr class="sep" />
        <div class="field">
          <label for="set-import">${t('settings.importLabel')}</label
          ><input id="set-import" type="file" accept=".json,application/json" data-change="settings:importFile" />
          <p class="hint">${t('settings.importHint')}</p>
        </div>`,
      t('settings.backupDesc')
    );
  }

  function cleanupSection() {
    const s = App.settings;
    return section(
      'cleanup',
      t('settings.cleanup'),
      html`<form class="inline-form" data-submit="settings:purge">
        <label class="field-inline" for="set-days"
          ><span>${t('settings.purgeBefore')}</span
          ><input
            id="set-days"
            name="days"
            type="number"
            min="1"
            max="3650"
            step="1"
            required
            value="${s.purgeDays}"
          /><span class="muted small">${t('settings.days')}</span></label
        ><button type="submit" class="btn btn-secondary">${icon('trash')}${t('settings.purgeBtn')}</button>
      </form>`,
      t('settings.cleanupDesc')
    );
  }

  function demoSection() {
    return section(
      'demo',
      t('settings.demoReset'),
      html`<div class="btn-row">
        <button type="button" class="btn btn-secondary" data-action="settings:loadDemo">
          ${icon('sparkle')}${t('settings.loadDemo')}</button
        ><button type="button" class="btn btn-danger" data-action="settings:clearAll">
          ${icon('trash')}${t('settings.clearAll')}
        </button>
      </div>`,
      App.demo ? t('settings.demoOn') : t('settings.demoDesc')
    );
  }

  function appSection() {
    const sw = App.sw;
    const mode = /^https?:$/.test(location.protocol)
      ? t('settings.modeHttp', { origin: location.origin })
      : t('settings.modeFile');
    const swText = t('settings.sw.' + (sw.state || 'none'));
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = root.matchMedia && root.matchMedia('(display-mode: standalone)').matches;
    return section(
      'app',
      t('settings.app'),
      html`<dl class="meta-grid">
          <div>
            <dt>${t('settings.version')}</dt>
            <dd>${App.APP_VERSION}</dd>
          </div>
          <div>
            <dt>${t('settings.runMode')}</dt>
            <dd>${mode}</dd>
          </div>
          <div>
            <dt>${t('settings.offlineCache')}</dt>
            <dd>${swText}</dd>
          </div>
          <div>
            <dt>${t('settings.network')}</dt>
            <dd>${navigator.onLine === false ? t('net.offline') : t('net.online')}</dd>
          </div>
        </dl>
        <div class="btn-row">
          ${sw.registration ? html`<button type="button" class="btn btn-secondary" data-action="settings:checkUpdate">${icon('refresh')}${t('settings.checkUpdate')}</button>` : ''}
          ${App.installPrompt ? html`<button type="button" class="btn btn-primary" data-action="settings:install">${icon('download')}${t('settings.install')}</button>` : ''}
        </div>
        ${standalone ? html`<p class="muted small">${t('settings.installedHint')}</p>` : ''}
        ${!standalone && ios ? html`<p class="muted small">${t('settings.iosHint')}</p>` : ''}
        ${sw.state === 'file' ? html`<p class="note small">${icon('info')}${t('settings.fileHint')}</p>` : ''}`
    );
  }

  function aboutSection() {
    return section(
      'about',
      t('settings.about'),
      html`<p>${t('settings.aboutText')}</p>
        <ul class="plain-list small">
          <li>${t('settings.license')}</li>
          <li>SheetJS Community Edition 0.20.3 · Apache-2.0 · <span class="muted">lib/xlsx.full.min.js</span></li>
          <li>qrcode-generator 2.0.4 (Kazuhiko Arase) · MIT · <span class="muted">lib/qrcode.js</span></li>
        </ul>
        <p class="muted small">${t('settings.privacy')}</p>`
    );
  }

  App.view('settings', {
    title: () => t('nav.settings'),
    async render() {
      const sum = await App.svc.storageSummary();
      return html`<div class="settings-grid">
        ${appearance()}${orgSection()}${ticketSection()}${storageSection(sum)}${backupSection()}${cleanupSection()}${demoSection()}${appSection()}${aboutSection()}
      </div>`;
    },
    async mount(rootEl) {
      const box = UI.$('#storage-estimate', rootEl);
      if (!box) return;
      try {
        const est = await navigator.storage.estimate();
        const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        const pct = est.quota ? est.usage / est.quota : 0;
        box.innerHTML = UI.toHtml(
          html`<p class="small">
              ${t('settings.usage', { used: F.bytes(est.usage || 0), quota: F.bytes(est.quota || 0), pct: U.formatPercent(pct, 1) })}
            </p>
            <meter
              min="0"
              max="1"
              low="0.7"
              high="0.9"
              optimum="0.1"
              value="${pct}"
              aria-label="${t('settings.usageLabel')}"
            ></meter>
            <p class="small">${persisted ? t('settings.persisted') : t('settings.notPersisted')}</p>
            ${
              !persisted && navigator.storage.persist
                ? html`<button type="button" class="btn btn-secondary btn-sm" data-action="settings:persist">
                    ${icon('lock')}${t('settings.persistBtn')}
                  </button>`
                : ''
            }`
        );
      } catch (e) {
        box.innerHTML = UI.toHtml(html`<p class="muted small">${t('settings.noEstimate')}</p>`);
      }
    }
  });

  // ---------- 导入 ----------

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result));
      r.onerror = () => reject(U.makeError('file_read_failed'));
      r.readAsText(file, 'utf-8');
    });
  }

  async function importFlow(file) {
    if (file.size > MAX_IMPORT_BYTES) throw U.makeError('backup_too_large', { max: F.bytes(MAX_IMPORT_BYTES) });
    const text = await readFile(file);
    const obj = B.parse(text);
    const v = B.validate(obj);
    if (!v.ok) {
      await UI.openDialog({
        title: t('import.invalidTitle'),
        body: html`<p>${t('import.invalidLead')}</p>
          <ul class="error-list">
            ${v.errors.map((e) => html`<li>${t('error.' + e.code, e.params)}</li>`)}
          </ul>
          <p class="muted small">${t('import.untouched')}</p>`,
        actions: html`<button type="button" class="btn btn-primary" data-dialog="close">${t('common.ok')}</button>`
      }).result;
      return;
    }
    const c = v.counts;
    const b = v.backup;
    const keys = ['areas', 'points', 'routes', 'people', 'runs', 'checkins', 'tickets', 'photos'];
    const res = await UI.openDialog({
      title: t('import.title'),
      body: html`<p class="small">
          ${t('import.meta', {
            when: b.exportedAt ? F.dateTime(b.exportedAt) : '—',
            version: b.appVersion || '—',
            scope: b.scope === 'base' ? t('settings.scopeBase') : t('settings.scopeAll')
          })}${v.fromVersion !== b.schemaVersion ? ' · ' + t('import.migrated', { from: v.fromVersion, to: b.schemaVersion }) : ''}
        </p>
        <dl class="count-grid">
          ${keys.map(
            (k) =>
              html`<div>
                <dt>${t('settings.count.' + k)}</dt>
                <dd>${c[k] || 0}</dd>
              </div>`
          )}
        </dl>
        ${
          v.warnings.length
            ? html`<ul class="warn-list small">
                ${v.warnings.map((w) => html`<li>${t('warn.' + w.code, w.params)}</li>`)}
              </ul>`
            : ''
        }
        <fieldset class="field">
          <legend>${t('import.mode')}</legend>
          <label class="radio-row"
            ><input type="radio" name="mode" value="merge" checked /><span
              >${t('import.merge')}<small class="muted">${t('import.mergeHint')}</small></span
            ></label
          >
          <label class="radio-row"
            ><input type="radio" name="mode" value="replace" /><span
              >${t('import.replace')}<small class="muted">${t('import.replaceHint')}</small></span
            ></label
          >
        </fieldset>`,
      actions: html`<button type="button" class="btn btn-ghost" data-dialog="close">${t('common.cancel')}</button
        ><button type="submit" class="btn btn-primary">${t('import.go')}</button>`,
      onSubmit: async (form, data) => data.get('mode')
    }).result;
    if (!res) return;
    if (res === 'replace') {
      const ok = await UI.confirmDialog({
        title: t('import.replaceTitle'),
        message: t('import.replaceMsg'),
        confirmText: t('import.replaceConfirm'),
        danger: true
      });
      if (!ok) return;
    }
    const out = await App.svc.importBackup(obj, { mode: res });
    const added = Object.values(out.stats).reduce((s, x) => s + x.added, 0);
    const updated = Object.values(out.stats).reduce((s, x) => s + x.updated, 0);
    UI.toast(
      t('import.done', { added, updated }) +
        (out.renumbered ? ' ' + t('import.renumbered', { n: out.renumbered }) : ''),
      { type: 'ok', timeout: 6000 }
    );
    await App.reloadContext();
    await App.refresh();
  }

  App.on({
    'settings:theme': (el) => {
      App.savePrefs({ theme: el.dataset.value });
      UI.$$('[data-action="settings:theme"]').forEach((b) =>
        b.setAttribute('aria-pressed', b === el ? 'true' : 'false')
      );
    },
    'settings:lang': (el) => App.setLanguage(el.value),
    'settings:large': (el) => App.savePrefs({ large: el.checked }),
    'settings:org': async (form) => {
      const d = new FormData(form);
      await App.svc.saveSettings({ orgName: d.get('orgName'), labelHint: d.get('labelHint') });
      await App.reloadContext();
      UI.toast(t('common.saved'), { type: 'ok' });
    },
    'settings:tickets': async (form) => {
      const d = new FormData(form);
      const sla = {};
      for (const p of T.PRIORITIES) sla[p] = Number(d.get('sla-' + p));
      await App.svc.saveSettings({ defaultPriority: d.get('defaultPriority'), slaHours: sla });
      await App.reloadContext();
      UI.toast(t('common.saved'), { type: 'ok' });
    },
    'settings:persist': (el) =>
      UI.busy(el, async () => {
        const ok = await navigator.storage.persist();
        UI.toast(ok ? t('settings.persistOk') : t('settings.persistNo'), { type: ok ? 'ok' : 'warn', timeout: 6000 });
        await App.refresh();
      }),
    'settings:export': async (form) => {
      const d = new FormData(form);
      const scope = d.get('scope') === 'base' ? 'base' : 'all';
      const backup = await App.svc.exportBackup({ scope, includePhotos: d.get('photos') === 'on' });
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const name = (scope === 'base' ? 'patrol-base-' : 'patrol-backup-') + UI.stamp() + '.json';
      UI.download(blob, name);
      UI.toast(t('settings.exported', { size: F.bytes(blob.size) }), { type: 'ok' });
    },
    'settings:importFile': async (el) => {
      const file = el.files && el.files[0];
      el.value = '';
      if (!file) return;
      await importFlow(file);
    },
    'settings:purge': async (form) => {
      const days = Number(new FormData(form).get('days'));
      const prev = await App.svc.purgePreview({ days });
      await App.svc.saveSettings({ purgeDays: days });
      await App.reloadContext();
      if (!prev.photos) {
        UI.toast(t('settings.purgeNone', { days }), { type: 'info' });
        return;
      }
      const ok = await UI.confirmDialog({
        title: t('settings.purgeTitle'),
        message: t('settings.purgeMsg', {
          tickets: prev.tickets,
          photos: prev.photos,
          size: F.bytes(prev.bytes),
          days
        }),
        detail: t('settings.purgeDetail'),
        confirmText: t('settings.purgeBtn'),
        danger: true
      });
      if (!ok) return;
      const res = await App.svc.purgeClosedTicketPhotos({ days });
      UI.toast(t('settings.purged', { photos: res.photos, size: F.bytes(res.bytes) }), { type: 'ok' });
      await App.refresh();
    },
    'settings:loadDemo': (el) => UI.busy(el, () => App.loadDemo(true)),
    'settings:clearAll': async (el) => {
      const word = t('settings.clearWord');
      const ok = await UI.confirmDialog({
        title: t('settings.clearTitle'),
        message: t('settings.clearMsg'),
        confirmText: t('settings.clearAll'),
        danger: true,
        typeToConfirm: word
      });
      if (!ok) return;
      await UI.busy(el, async () => {
        await App.svc.clearAll();
        await App.reloadContext();
        UI.toast(t('settings.cleared'), { type: 'ok' });
        App.go('#/today');
      });
    },
    'settings:checkUpdate': (el) =>
      UI.busy(el, async () => {
        try {
          await App.sw.registration.update();
          UI.toast(App.sw.waiting ? t('banner.update') : t('settings.upToDate'), { type: 'info' });
        } catch (e) {
          UI.toast(t('settings.updateFailed'), { type: 'warn' });
        }
      }),
    'settings:install': async () => {
      const ev = App.installPrompt;
      if (!ev) return;
      ev.prompt();
      try {
        await ev.userChoice;
      } finally {
        App.installPrompt = null;
        App.refresh();
      }
    }
  });
})(typeof self !== 'undefined' ? self : this);
