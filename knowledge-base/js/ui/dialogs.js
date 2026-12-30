/**
 * 对话框与菜单流程：重命名确认、移动、文件夹、导入（Markdown / 文件夹 / JSON 备份）、导出（ZIP / JSON / .md / HTML）、
 * 设置、历史版本与差异、快速切换器、快捷键与搜索语法帮助。
 */
(function () {
  'use strict';
  const U = window.KBUtil;
  const MD = window.KBMarkdown;
  const NT = window.KBNotes;
  const IO = window.KBIO;
  const Z = window.KBZip;
  const DF = window.KBDiff;
  const F = window.KBFuzzy;
  const M = window.KBMigrate;
  const DEMO = window.KBDemo;
  const D = window.KBDom;
  const { html, raw, icon, setHtml, $, $$, defineAction } = D;
  const KB = window.KB;
  const state = KB.state;
  const t = (k, p) => KB.t(k, p);
  const V = () => KB.views;

  const Dl = (KB.dialogs = {});
  const stamp = () => U.formatDate(Date.now(), 'YYYYMMDD-HHmm');
  const baseFileName = () => U.sanitizeFileName(KB.kbName(), 'knowledge-base');

  // ---------- 重命名确认 ----------

  /**
   * @returns {Promise<{updateLinks: boolean}|null>}
   */
  Dl.confirmRename = function (note, newTitle, plan) {
    const shown = plan.sources.slice(0, 12);
    const dlg = D.openDialog({
      title: t('rename.title'),
      size: 'md',
      closeLabel: t('common.cancel'),
      body: html`<p>${t('rename.text', { old: note.title, title: newTitle })}</p>
        <p class="muted">${t('rename.affected', { notes: plan.sources.length, links: plan.total })}</p>
        <ul class="affected-list">
          ${shown.map((s) => html`<li>${icon('note')}<span>${s.title}</span><span class="nav-count">${s.count}</span></li>`)}${
            plan.sources.length > shown.length
              ? html`<li class="muted">${t('rename.more', { n: plan.sources.length - shown.length })}</li>`
              : ''
          }
        </ul>
        <label class="check"
          ><input type="checkbox" id="renameUpdate" checked /><span>${t('rename.update')}</span></label
        >
        <p class="muted small">${t('rename.hint')}</p>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close">${t('common.cancel')}</button
        ><button type="button" class="btn btn-primary" data-action="rename-ok">${t('rename.ok')}</button>`
    });
    return dlg.result.then((v) => (v && typeof v === 'object' ? v : null));
  };
  defineAction('rename-ok', (el) => {
    const d = el.closest('dialog');
    d._api.close({ updateLinks: $('#renameUpdate', d).checked });
  });

  // ---------- 菜单 ----------

  Dl.noteMenu = function (anchor, note) {
    if (note.deleted) {
      D.menu(
        anchor,
        [
          { label: t('trash.restore'), icon: 'refresh', run: () => restoreNote(note.id) },
          { separator: true },
          { label: t('trash.purge'), icon: 'trash', danger: true, run: () => purgeNote(note.id) }
        ],
        { align: 'right' }
      );
      return;
    }
    D.menu(
      anchor,
      [
        { label: t('menu.rename'), icon: 'edit', run: () => V().renameCurrent() },
        { label: t('menu.move'), icon: 'folder', run: () => Dl.moveNote(note) },
        { label: note.pinned ? t('menu.unpin') : t('menu.pin'), icon: 'pin', run: () => togglePin(note) },
        { label: t('menu.copyLink'), icon: 'link', run: () => copyLink(note) },
        { label: t('menu.history'), icon: 'history', run: () => Dl.openHistory(note) },
        { separator: true },
        { label: t('menu.exportMd'), icon: 'download', run: () => Dl.exportNoteMd(note) },
        { label: t('menu.exportHtml'), icon: 'download', run: () => Dl.exportNoteHtml(note) },
        { separator: true },
        { label: t('menu.delete'), icon: 'trash', danger: true, run: () => trashNote(note) }
      ],
      { align: 'right' }
    );
  };

  Dl.noteItemMenu = function (anchor, note, pos) {
    D.menu(
      anchor,
      [
        { label: t('menu.open'), icon: 'note', run: () => V().openNote(note.id) },
        { label: note.pinned ? t('menu.unpin') : t('menu.pin'), icon: 'pin', run: () => togglePin(note) },
        { label: note.starred ? t('menu.unstar') : t('menu.star'), icon: 'star', run: () => toggleStar(note) },
        { label: t('menu.move'), icon: 'folder', run: () => Dl.moveNote(note) },
        { label: t('menu.rename'), icon: 'edit', run: () => V().openNote(note.id, { focus: 'title' }) },
        { separator: true },
        { label: t('menu.delete'), icon: 'trash', danger: true, run: () => trashNote(note) }
      ],
      Object.assign({ align: 'right' }, pos || {})
    );
  };

  Dl.folderMenu = function (anchor, path) {
    D.menu(
      anchor,
      [
        { label: t('folder.newNote'), icon: 'plus', run: () => V().newNote(path) },
        { label: t('folder.newSub'), icon: 'folder', run: () => Dl.newFolder(path) },
        { label: t('folder.rename'), icon: 'edit', run: () => Dl.renameFolder(path) },
        { label: t('folder.move'), icon: 'folder', run: () => Dl.moveFolder(path) },
        { separator: true },
        { label: t('folder.delete'), icon: 'trash', danger: true, run: () => Dl.deleteFolder(path) }
      ],
      { align: 'right' }
    );
  };

  Dl.sortMenu = function (anchor) {
    const cur = state.prefs.sort;
    const item = (k) => ({
      label: t('sort.' + k),
      checked: cur === k,
      run: () => {
        KB.setPref('sort', k);
        V().renderList();
      }
    });
    D.menu(anchor, [item('updated'), item('created'), item('title')], { align: 'right' });
  };

  async function togglePin(note) {
    await KB.data.updateMeta(note.id, { pinned: !note.pinned });
    V().refresh();
    D.toast(note.pinned ? t('note.unpinned') : t('note.pinned'), { timeout: 1600 });
  }

  async function toggleStar(note) {
    await KB.data.updateMeta(note.id, { starred: !note.starred });
    V().refresh();
  }

  async function copyLink(note) {
    const ok = await D.copyText('[[' + note.title + ']]');
    D.toast(ok ? t('menu.linkCopied') : t('md.copyFailed'), { type: ok ? 'success' : 'warning', timeout: 1600 });
  }

  async function trashNote(note) {
    if (note.id === state.currentId) await V().flushSave();
    await KB.data.trash(note.id);
    if (state.currentId === note.id) {
      state.currentId = null;
      V().showView(KB.activeNotes().length ? 'empty' : 'welcome');
      V().applyLayout();
    }
    V().refresh();
    D.toast(t('trash.moved', { title: note.title }), {
      action: {
        label: t('common.undo'),
        run: async () => {
          await KB.data.restore(note.id);
          V().refresh();
          V().openNote(note.id);
        }
      }
    });
  }

  async function restoreNote(id) {
    const renamed = await KB.data.restore(id);
    D.toast(renamed ? t('trash.restoredRenamed', { title: renamed }) : t('trash.restored'), { type: 'success' });
    V().refresh();
    V().openNote(id);
  }

  async function purgeNote(id) {
    const n = KB.getNote(id);
    const ok = await D.confirm({
      title: t('trash.purgeTitle'),
      message: t('trash.purgeText', { title: n.title }),
      okLabel: t('trash.purge'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok) return;
    await KB.data.purge(id);
    state.currentId = null;
    V().showView(KB.activeNotes().length ? 'empty' : 'welcome');
    V().refresh();
  }

  // ---------- 文件夹 ----------

  /**
   * 选择文件夹（含根目录），返回路径；取消返回 null。
   */
  Dl.pickFolder = function (o) {
    const paths = KB.folderPaths().filter((p) => !o.exclude || !NT.isUnder(p, o.exclude));
    const dlg = D.openDialog({
      title: o.title,
      size: 'sm',
      closeLabel: t('common.cancel'),
      body: html`<div class="folder-pick" role="radiogroup" aria-label="${o.title}">
        <label class="pick-row"
          ><input type="radio" name="pick" value="" ${o.current === '' ? raw(' checked') : ''} />${icon('note')}<span
            >${t('nav.root')}</span
          ></label
        >
        ${paths.map(
          (p) =>
            html`<label class="pick-row" data-depth="${Math.min(p.split('/').length - 1, 6)}"
              ><input
                type="radio"
                name="pick"
                value="${p}"
                ${p === o.current ? raw(' checked') : ''}
              />${icon('folder')}<span>${U.baseName(p)}</span></label
            >`
        )}
      </div>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close">${t('common.cancel')}</button
        ><button type="button" class="btn btn-primary" data-action="pick-ok">${t('common.ok')}</button>`,
      onOpen: (d) => {
        const checked = $('input:checked', d) || $('input', d);
        if (checked) checked.focus();
      }
    });
    return dlg.result.then((v) => (typeof v === 'string' ? v : null));
  };
  defineAction('pick-ok', (el) => {
    const d = el.closest('dialog');
    const c = $('input[name="pick"]:checked', d);
    d._api.close(c ? c.value : '');
  });

  Dl.moveNote = async function (note) {
    const dest = await Dl.pickFolder({ title: t('move.noteTitle', { title: note.title }), current: note.folder });
    if (dest === null) return;
    await V().moveNote(note.id, dest);
  };

  Dl.moveFolder = async function (path) {
    const dest = await Dl.pickFolder({
      title: t('move.folderTitle', { name: U.baseName(path) }),
      current: U.parentFolder(path),
      exclude: path
    });
    if (dest === null) return;
    await V().moveFolderInto(path, dest);
  };

  Dl.newFolder = async function (parent) {
    const name = await D.prompt({
      title: parent ? t('folder.newSubIn', { name: U.baseName(parent) }) : t('action.newFolder'),
      label: t('folder.name'),
      placeholder: t('folder.placeholder'),
      okLabel: t('common.create'),
      cancelLabel: t('common.cancel'),
      validate: (v) => KB.validateFolderName(v, parent)
    });
    if (!name) return;
    const path = U.normalizeFolder((parent ? parent + '/' : '') + name);
    await KB.data.createFolder(path);
    if (parent) state.collapsed.delete('f:' + parent);
    V().renderSidebar();
    D.toast(t('folder.created', { name }), { type: 'success' });
  };

  Dl.renameFolder = async function (path) {
    const parent = U.parentFolder(path);
    const name = await D.prompt({
      title: t('folder.rename'),
      label: t('folder.name'),
      value: U.baseName(path),
      okLabel: t('common.save'),
      cancelLabel: t('common.cancel'),
      validate: (v) => KB.validateFolderName(v, parent, path)
    });
    if (!name || name === U.baseName(path)) return;
    await KB.data.moveFolder(path, U.normalizeFolder((parent ? parent + '/' : '') + name));
    V().refresh();
  };

  Dl.deleteFolder = async function (path) {
    const n = KB.notesUnder(path).length;
    const ok = await D.confirm({
      title: t('folder.deleteTitle'),
      message: n
        ? t('folder.deleteText', { name: U.baseName(path), n })
        : t('folder.deleteEmpty', { name: U.baseName(path) }),
      okLabel: t('folder.delete'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok) return;
    const cur = state.currentId ? KB.getNote(state.currentId) : null;
    if (cur && cur.folder && NT.isUnder(cur.folder, path)) await V().flushSave();
    const moved = await KB.data.deleteFolder(path);
    if (state.filter.kind === 'folder' && NT.isUnder(state.filter.value, path))
      state.filter = { kind: 'all', value: '' };
    const now = state.currentId ? KB.getNote(state.currentId) : null;
    if (now && now.deleted) {
      state.currentId = null;
      V().showView(KB.activeNotes().length ? 'empty' : 'welcome');
    }
    V().refresh();
    D.toast(t('folder.deleted', { name: U.baseName(path), n: moved }), { type: 'success' });
  };

  // ---------- 导入 ----------

  Dl.openImport = function () {
    D.openDialog({
      title: t('import.title'),
      size: 'md',
      closeLabel: t('common.close'),
      body: html`<div class="choice-grid">
          <button type="button" class="choice" data-action="import-pick" data-input="fileMd">
            ${icon('note')}<span class="choice-title">${t('import.files')}</span
            ><span class="choice-text">${t('import.filesHint')}</span>
          </button>
          <button type="button" class="choice" data-action="import-pick" data-input="fileDir">
            ${icon('folder')}<span class="choice-title">${t('import.folder')}</span
            ><span class="choice-text">${t('import.folderHint')}</span>
          </button>
          <button type="button" class="choice" data-action="import-pick" data-input="fileJson">
            ${icon('database')}<span class="choice-title">${t('import.json')}</span
            ><span class="choice-text">${t('import.jsonHint')}</span>
          </button>
        </div>
        <p class="muted small">${t('import.obsidian')}</p>`
    });
  };
  defineAction('import-pick', (el) => {
    const id = el.getAttribute('data-input');
    const d = el.closest('dialog');
    if (d && d._api) d._api.close(null);
    const input = $('#' + id);
    input.value = '';
    input.click();
  });

  async function readMdFiles(fileList) {
    const files = [];
    const images = [];
    for (const f of fileList) {
      const path = f.webkitRelativePath || f.name;
      if (IO.IMG_EXT.test(path) || /^image\//.test(f.type)) images.push({ path, size: f.size, type: f.type, file: f });
      else if (IO.MD_EXT.test(path)) files.push({ path, text: await f.text(), lastModified: f.lastModified });
      else files.push({ path, text: '', lastModified: f.lastModified });
    }
    return { files, images };
  }

  function existingTitleMap() {
    const m = new Map();
    for (const n of KB.activeNotes()) m.set(U.titleKey(n.title), { id: n.id, title: n.title });
    return m;
  }

  /** 预览导入结果：选择同名处理方式与目标文件夹，确认后执行。 */
  Dl.reviewImport = async function (fileList) {
    const { files, images } = await readMdFiles(fileList);
    if (!files.some((f) => IO.MD_EXT.test(f.path))) {
      D.toast(t('import.noMarkdown'), { type: 'warning' });
      return;
    }
    let policy = 'rename';
    let target = '';
    const plan = () =>
      IO.planImport({
        files,
        images: images.map((i) => ({ path: i.path, size: i.size, type: i.type })),
        existing: existingTitleMap(),
        policy,
        targetFolder: target
      });
    let p = plan();
    const summary = () => {
      const s = p.stats;
      return html`<div class="stat-row">
          <span class="stat"><b>${s.create}</b>${t('import.statCreate')}</span
          ><span class="stat"><b>${s.overwrite}</b>${t('import.statOverwrite')}</span
          ><span class="stat"><b>${s.skip}</b>${t('import.statSkip')}</span
          ><span class="stat"><b>${s.attachments}</b>${t('import.statAttachments')}</span>
        </div>
        ${
          s.renamed ? html`<p class="muted small">${t('import.renamedInfo', { n: s.renamed })}</p>` : ''
        }${s.ignored ? html`<p class="muted small">${t('import.ignoredInfo', { n: s.ignored })}</p>` : ''}${
          p.conflicts.length
            ? html`<p class="field-label">${t('import.conflicts', { n: p.conflicts.length })}</p>
                <ul class="affected-list">
                  ${p.conflicts
                    .slice(0, 8)
                    .map(
                      (c) => html`<li>${icon('alert')}<span>${c.title}</span></li>`
                    )}${p.conflicts.length > 8 ? html`<li class="muted">${t('rename.more', { n: p.conflicts.length - 8 })}</li>` : ''}
                </ul>`
            : ''
        }`;
    };
    const dlg = D.openDialog({
      title: t('import.reviewTitle'),
      size: 'md',
      closeLabel: t('common.cancel'),
      body: html`<div id="importSummary">${summary()}</div>
        <fieldset class="fieldset">
          <legend>${t('import.policy')}</legend>
          <label class="check"
            ><input type="radio" name="policy" value="rename" checked /><span>${t('import.policyRename')}</span></label
          >
          <label class="check"
            ><input type="radio" name="policy" value="skip" /><span>${t('import.policySkip')}</span></label
          >
          <label class="check"
            ><input type="radio" name="policy" value="overwrite" /><span>${t('import.policyOverwrite')}</span></label
          >
        </fieldset>
        <label class="field"
          ><span class="field-label">${t('import.target')}</span
          ><select id="importTarget" class="input">
            <option value="">${t('nav.root')}</option>
            ${KB.folderPaths().map((f) => html`<option value="${f}">${f}</option>`)}
          </select></label
        >`,
      footer: html`<button type="button" class="btn" data-action="dialog-close">${t('common.cancel')}</button
        ><button type="button" class="btn btn-primary" data-action="dialog-result" data-value="go">
          ${t('import.start')}
        </button>`,
      onOpen: (d) => {
        const update = () => {
          p = plan();
          setHtml($('#importSummary', d), summary());
        };
        $$('input[name="policy"]', d).forEach((r) =>
          r.addEventListener('change', () => {
            policy = r.value;
            update();
          })
        );
        $('#importTarget', d).addEventListener('change', (e) => {
          target = e.target.value;
          update();
        });
      }
    });
    if ((await dlg.result) !== 'go') return;
    if (policy === 'overwrite' && p.stats.overwrite) {
      const ok = await D.confirm({
        title: t('import.overwriteTitle'),
        message: t('import.overwriteText', { n: p.stats.overwrite }),
        okLabel: t('import.policyOverwrite'),
        cancelLabel: t('common.cancel'),
        danger: true
      });
      if (!ok) return;
    }
    if (state.currentId) await V().flushSave();
    const n = await KB.data.applyImport(
      p,
      images.map((i) => i.file)
    );
    V().rerenderAll();
    D.toast(t('import.done', { n, skip: p.stats.skip, att: p.stats.attachments }), { type: 'success' });
    const first = p.notes.find((x) => x.action !== 'skip');
    if (first && KB.getNote(first.id)) V().openNote(first.id);
  };

  const BACKUP_ERRORS = {
    notObject: 'import.err.notObject',
    notBackup: 'import.err.notBackup',
    tooNew: 'import.err.tooNew',
    badVersion: 'import.err.badVersion',
    notesNotArray: 'import.err.structure'
  };

  Dl.importJson = async function (file) {
    let obj;
    try {
      obj = JSON.parse(await file.text());
    } catch (e) {
      D.toast(t('import.err.json'), { type: 'error' });
      return;
    }
    const r = M.validateBackup(obj);
    if (!r.ok) {
      const msgs = [...new Set(r.errors.map((c) => t(BACKUP_ERRORS[c] || 'import.err.item', { code: c })))];
      D.openDialog({
        title: t('import.err.title'),
        size: 'sm',
        closeLabel: t('common.close'),
        body: html`<p>${t('import.err.unchanged')}</p>
          <ul class="error-list">
            ${msgs.slice(0, 6).map((m) => html`<li>${m}</li>`)}
          </ul>`,
        footer: html`<button type="button" class="btn btn-primary" data-action="dialog-close">
          ${t('common.ok')}
        </button>`
      });
      return;
    }
    const b = r.data;
    const dlg = D.openDialog({
      title: t('import.jsonTitle'),
      size: 'md',
      closeLabel: t('common.cancel'),
      body: html`<div class="stat-row">
          <span class="stat"><b>${b.notes.length}</b>${t('import.statNotes')}</span
          ><span class="stat"><b>${b.folders.length}</b>${t('import.statFolders')}</span
          ><span class="stat"><b>${b.attachments.length}</b>${t('import.statAttachments')}</span
          ><span class="stat"><b>${b.history.length}</b>${t('import.statHistory')}</span>
        </div>
        <p class="muted small">
          ${t('import.exportedAt', { time: obj.exportedAt ? U.formatDate(Date.parse(obj.exportedAt), 'YYYY-MM-DD HH:mm') : '—' })}
        </p>
        <fieldset class="fieldset">
          <legend>${t('import.mode')}</legend>
          <label class="check"
            ><input type="radio" name="mode" value="merge" checked /><span>${t('import.modeMerge')}</span></label
          >
          <label class="check"
            ><input type="radio" name="mode" value="replace" /><span>${t('import.modeReplace')}</span></label
          >
        </fieldset>
        <fieldset class="fieldset" id="mergePolicy">
          <legend>${t('import.policy')}</legend>
          <label class="check"
            ><input type="radio" name="jpolicy" value="rename" checked /><span>${t('import.policyRename')}</span></label
          >
          <label class="check"
            ><input type="radio" name="jpolicy" value="skip" /><span>${t('import.policySkip')}</span></label
          >
          <label class="check"
            ><input type="radio" name="jpolicy" value="overwrite" /><span>${t('import.policyOverwrite')}</span></label
          >
        </fieldset>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close">${t('common.cancel')}</button
        ><button type="button" class="btn btn-primary" data-action="json-import-ok">${t('import.start')}</button>`,
      onOpen: (d) => {
        $$('input[name="mode"]', d).forEach((x) =>
          x.addEventListener('change', () => {
            $('#mergePolicy', d).hidden = $('input[name="mode"]:checked', d).value !== 'merge';
          })
        );
      }
    });
    const choice = await dlg.result;
    if (!choice || typeof choice !== 'object') return;
    if (choice.mode === 'replace') {
      const ok = await D.confirm({
        title: t('import.replaceTitle'),
        message: t('import.replaceText', { n: KB.activeNotes().length }),
        okLabel: t('import.modeReplaceShort'),
        cancelLabel: t('common.cancel'),
        danger: true
      });
      if (!ok) return;
    }
    if (state.currentId) await V().flushSave();
    const res = await KB.data.applyBackup(b, choice.mode, choice.policy);
    if (choice.mode === 'replace') state.currentId = null;
    V().rerenderAll();
    D.toast(t('import.jsonDone', { n: res.notes, skip: res.skipped }), { type: 'success' });
  };
  defineAction('json-import-ok', (el) => {
    const d = el.closest('dialog');
    d._api.close({
      mode: $('input[name="mode"]:checked', d).value,
      policy: $('input[name="jpolicy"]:checked', d).value
    });
  });

  // ---------- 导出 ----------

  Dl.openExport = function () {
    const note = state.currentId ? KB.getNote(state.currentId) : null;
    const hasNotes = KB.activeNotes().length > 0;
    D.openDialog({
      title: t('export.title'),
      size: 'md',
      closeLabel: t('common.close'),
      body: html`<div class="choice-grid">
          <button type="button" class="choice" data-action="export-zip" ${hasNotes ? '' : raw(' disabled')}>
            ${icon('download')}<span class="choice-title">${t('export.zip')}</span
            ><span class="choice-text">${t('export.zipHint')}</span>
          </button>
          <button type="button" class="choice" data-action="export-json">
            ${icon('database')}<span class="choice-title">${t('export.json')}</span
            ><span class="choice-text">${t('export.jsonHint')}</span>
          </button>
          <button
            type="button"
            class="choice"
            data-action="export-note-md"
            ${note && !note.deleted ? '' : raw(' disabled')}
          >
            ${icon('note')}<span class="choice-title">${t('export.noteMd')}</span
            ><span class="choice-text">${note && !note.deleted ? note.title : t('export.noNote')}</span>
          </button>
          <button
            type="button"
            class="choice"
            data-action="export-note-html"
            ${note && !note.deleted ? '' : raw(' disabled')}
          >
            ${icon('eye')}<span class="choice-title">${t('export.noteHtml')}</span
            ><span class="choice-text">${note && !note.deleted ? note.title : t('export.noNote')}</span>
          </button>
        </div>
        <label class="check"
          ><input type="checkbox" id="exportFm" ${state.settings.exportFrontMatter ? raw(' checked') : ''} /><span
            >${t('export.frontMatter')}</span
          ></label
        >
        <label class="check"><input type="checkbox" id="exportHistory" /><span>${t('export.withHistory')}</span></label>
        <p class="muted small">${t('export.obsidian')}</p>`,
      onOpen: (d) => {
        $('#exportFm', d).addEventListener('change', (e) =>
          KB.data.saveSettings({ exportFrontMatter: e.target.checked })
        );
      }
    });
  };
  defineAction('export-zip', () => Dl.exportZip());
  defineAction('export-json', (el) => {
    const d = el.closest('dialog');
    return Dl.exportJson(!!(d && $('#exportHistory', d) && $('#exportHistory', d).checked));
  });
  defineAction('export-note-md', () => Dl.exportNoteMd(KB.getNote(state.currentId)));
  defineAction('export-note-html', () => Dl.exportNoteHtml(KB.getNote(state.currentId)));

  async function zipBlob(files, dirs, atts) {
    const entries = files.map((f) => ({ name: f.path, data: f.text, date: f.date }));
    for (const d of dirs || []) entries.push({ name: d, dir: true });
    for (const a of atts) {
      const rec = state.attachments.get(a.id);
      if (!rec || !rec.blob) continue;
      entries.push({ name: a.path, data: await KB.attachmentBytes(rec), date: rec.created });
    }
    return new Blob(Z.buildZipParts(entries), { type: 'application/zip' });
  }

  Dl.exportZip = async function () {
    if (state.currentId) await V().flushSave();
    const plan = IO.planExport({
      notes: KB.activeNotes(),
      folders: KB.folderPaths(),
      attachments: [...state.attachments.values()].filter((a) => a.blob),
      frontMatter: state.settings.exportFrontMatter
    });
    const blob = await zipBlob(plan.files, plan.dirs, plan.attachments);
    D.download(blob, baseFileName() + '-' + stamp() + '.zip');
    D.toast(
      t('export.zipDone', { n: plan.files.length, att: plan.attachments.length, size: U.formatBytes(blob.size) }),
      { type: 'success' }
    );
  };

  Dl.exportJson = async function (withHistory) {
    if (state.currentId) await V().flushSave();
    const backup = await KB.buildBackup(withHistory);
    const blob = new Blob([JSON.stringify(backup, null, 1)], { type: 'application/json' });
    D.download(blob, baseFileName() + '-backup-' + stamp() + '.json');
    D.toast(t('export.jsonDone', { n: backup.notes.length, size: U.formatBytes(blob.size) }), { type: 'success' });
  };

  Dl.exportNoteMd = async function (note) {
    if (!note) return;
    if (note.id === state.currentId) await V().flushSave();
    const n = KB.getNote(note.id);
    const p = IO.planNoteExport(
      n,
      [...state.attachments.values()].filter((a) => a.blob),
      state.settings.exportFrontMatter
    );
    if (!p.attachments.length) {
      D.download(new Blob([p.text], { type: 'text/markdown;charset=utf-8' }), p.fileName);
      return;
    }
    const blob = await zipBlob([{ path: p.fileName, text: p.text, date: n.updated }], [], p.attachments);
    D.download(blob, p.fileName.replace(/\.md$/, '') + '.zip');
    D.toast(t('export.noteZip', { n: p.attachments.length }), { type: 'info' });
  };

  Dl.exportNoteHtml = async function (note) {
    if (!note) return;
    if (note.id === state.currentId) await V().flushSave();
    const n = KB.getNote(note.id);
    const dataUrls = new Map();
    const ids = new Set(IO.referencedAttachments(n.body));
    for (const a of state.attachments.values()) {
      if (!a.blob) continue;
      const named = n.body.toLowerCase().includes(a.name.toLowerCase());
      if (!ids.has(a.id) && !named) continue;
      dataUrls.set(a.id, 'data:' + a.type + ';base64,' + U.bytesToBase64(await KB.attachmentBytes(a)));
    }
    const opts = Object.assign(V().previewOpts(n), {
      readonly: true,
      idPrefix: '',
      resolveAttachment: (id) => dataUrls.get(id) || null,
      resolveAttachmentByName: (name) => {
        const a = [...state.attachments.values()].find((x) => x.name.toLowerCase() === String(name).toLowerCase());
        return a && dataUrls.has(a.id) ? { id: a.id, url: dataUrls.get(a.id) } : null;
      }
    });
    const r = MD.render(n.body, opts);
    const doc = IO.buildHtmlDocument({
      title: n.title,
      bodyHtml: r.html,
      lang: state.prefs.lang,
      meta: t('export.htmlMeta', { time: U.formatDate(n.updated, 'YYYY-MM-DD HH:mm') })
    });
    D.download(new Blob([doc], { type: 'text/html;charset=utf-8' }), U.sanitizeFileName(n.title, 'note') + '.html');
  };

  // ---------- 设置 ----------

  Dl.openSettings = function () {
    const p = state.prefs;
    const s = state.settings;
    const today = () =>
      NT.dailyTitle(Date.now(), $('#setDailyFormat') ? $('#setDailyFormat').value : s.dailyFormat, KB.weekdays());
    const dlg = D.openDialog({
      title: t('settings.title'),
      size: 'lg',
      closeLabel: t('common.close'),
      body: html`<div class="settings">
        <section class="settings-section">
          <h3>${t('settings.appearance')}</h3>
          <div class="form-grid">
            <label class="field"
              ><span class="field-label">${t('settings.language')}</span
              ><select id="setLang" class="input">
                <option value="zh-CN" ${p.lang === 'zh-CN' ? raw(' selected') : ''}>中文</option>
                <option value="en" ${p.lang === 'en' ? raw(' selected') : ''}>English</option>
              </select></label
            >
            <label class="field"
              ><span class="field-label">${t('settings.theme')}</span
              ><select id="setTheme" class="input">
                ${['system', 'light', 'dark'].map(
                  (m) => html`<option value="${m}" ${p.theme === m ? raw(' selected') : ''}>${t('theme.' + m)}</option>`
                )}
              </select></label
            >
            <label class="field"
              ><span class="field-label"
                >${t('settings.fontSize')} <output id="setFontOut">${p.fontSize}px</output></span
              ><input id="setFont" type="range" min="12" max="24" step="1" value="${p.fontSize}"
            /></label>
            <label class="field"
              ><span class="field-label">${t('settings.defaultMode')}</span
              ><select id="setMode" class="input">
                ${['edit', 'split', 'preview'].map(
                  (m) =>
                    html`<option value="${m}" ${p.viewMode === m ? raw(' selected') : ''}>${t('mode.' + m)}</option>`
                )}
              </select></label
            >
          </div>
          <label class="check"
            ><input type="checkbox" id="setWrap" ${p.lineWrap ? raw(' checked') : ''} /><span
              >${t('settings.lineWrap')}</span
            ></label
          >
        </section>
        <section class="settings-section">
          <h3>${t('settings.kb')}</h3>
          <div class="form-grid">
            <label class="field"
              ><span class="field-label">${t('settings.kbName')}</span
              ><input
                id="setName"
                class="input"
                type="text"
                maxlength="60"
                value="${s.kbName}"
                placeholder="${t('app.name')}"
            /></label>
            <label class="field"
              ><span class="field-label">${t('settings.dailyFolder')}</span
              ><input
                id="setDailyFolder"
                class="input"
                type="text"
                value="${s.dailyFolder}"
                placeholder="${DEMO.DAILY_FOLDER[p.lang]}"
            /></label>
            <label class="field"
              ><span class="field-label"
                >${t('settings.dailyFormat')} <span class="muted" id="setDailyPreview"></span></span
              ><input id="setDailyFormat" class="input" type="text" value="${s.dailyFormat}" placeholder="YYYY-MM-DD"
            /></label>
          </div>
          <label class="field"
            ><span class="field-label">${t('settings.dailyTemplate')}</span
            ><textarea id="setDailyTemplate" class="input mono" rows="7" placeholder="${KB.dailyTemplate()}">
${s.dailyTemplate}</textarea>
          </label>
          <p class="muted small">${t('settings.templateVars')}</p>
          <div class="btn-row">
            <button type="button" class="btn btn-sm" data-action="settings-save-kb">${t('common.save')}</button
            ><button type="button" class="btn btn-sm btn-ghost" data-action="settings-reset-template">
              ${t('settings.resetTemplate')}
            </button>
          </div>
        </section>
        <section class="settings-section">
          <h3>${t('settings.data')}</h3>
          <div id="setStorage" class="storage-info"></div>
          <div class="btn-row">
            <button type="button" class="btn btn-sm" data-action="load-demo">
              ${icon('sparkle')}<span>${t('welcome.demo')}</span>
            </button>
            <button type="button" class="btn btn-sm" data-action="clear-demo" ${KB.hasDemo() ? '' : raw(' disabled')}>
              ${t('banner.clearDemo')}
            </button>
            <button type="button" class="btn btn-sm" data-action="clean-attachments">
              ${t('settings.cleanAttachments')}
            </button>
            <button type="button" class="btn btn-sm btn-danger" data-action="clear-all">
              ${t('settings.clearAll')}
            </button>
          </div>
          <p class="muted small">${t('settings.privacy')}</p>
        </section>
      </div>`,
      onOpen: (d) => {
        $('#setDailyPreview', d).textContent = '→ ' + today();
        $('#setLang', d).addEventListener('change', (e) => {
          KB.setPref('lang', e.target.value);
          KB.setLang(e.target.value);
          KB.applyTheme();
          V().rerenderAll();
          d._api.close(null);
          Dl.openSettings();
        });
        $('#setTheme', d).addEventListener('change', (e) => {
          KB.setPref('theme', e.target.value);
          KB.applyTheme();
        });
        $('#setFont', d).addEventListener('input', (e) => {
          KB.setPref('fontSize', Number(e.target.value));
          $('#setFontOut', d).textContent = e.target.value + 'px';
          KB.applyFontSize();
        });
        $('#setMode', d).addEventListener('change', (e) => V().setMode(e.target.value));
        $('#setWrap', d).addEventListener('change', (e) => {
          KB.setPref('lineWrap', e.target.checked);
          applyWrap();
        });
        $('#setDailyFormat', d).addEventListener('input', () => {
          $('#setDailyPreview', d).textContent = '→ ' + today();
        });
        renderStorageInfo(d);
      }
    });
    return dlg;
  };

  function applyWrap() {
    const ta = $('#editor');
    ta.setAttribute('wrap', state.prefs.lineWrap ? 'soft' : 'off');
    ta.classList.toggle('no-wrap', !state.prefs.lineWrap);
  }
  Dl.applyWrap = applyWrap;

  async function renderStorageInfo(d) {
    const box = $('#setStorage', d);
    if (!box) return;
    let usage = '';
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const e = await navigator.storage.estimate();
        usage = t('settings.usage', { used: U.formatBytes(e.usage || 0), quota: U.formatBytes(e.quota || 0) });
      }
    } catch (e) {
      usage = '';
    }
    const unused = KB.unusedAttachments();
    if (!box.isConnected) return;
    setHtml(
      box,
      html`<p>
          ${icon('database')}<span>${state.mode === 'idb' ? t('settings.modeIdb') : t('settings.modeMemory')}</span>
        </p>
        <p class="muted small">
          ${t('settings.counts', {
            notes: KB.activeNotes().length,
            trash: KB.trashedNotes().length,
            att: state.attachments.size,
            unused: unused.length
          })}${usage ? ' · ' + usage : ''}
        </p>`
    );
  }

  defineAction('settings-save-kb', async (el) => {
    const d = el.closest('dialog');
    const folder = $('#setDailyFolder', d).value.trim();
    if (
      folder &&
      folder
        .split('/')
        .some((seg) => seg.trim() && KB.validateFolderName(seg.trim(), '', folder) === t('folder.error.chars'))
    ) {
      D.toast(t('folder.error.chars'), { type: 'error' });
      return;
    }
    await KB.data.saveSettings({
      kbName: $('#setName', d).value.trim(),
      dailyFolder: folder,
      dailyFormat: $('#setDailyFormat', d).value.trim() || 'YYYY-MM-DD',
      dailyTemplate: $('#setDailyTemplate', d).value
    });
    V().renderSidebar();
    D.toast(t('settings.saved'), { type: 'success', timeout: 1600 });
  });
  defineAction('settings-reset-template', (el) => {
    const d = el.closest('dialog');
    $('#setDailyTemplate', d).value = DEMO.DAILY_TEMPLATE[state.prefs.lang];
  });
  defineAction('clean-attachments', async (el) => {
    const unused = KB.unusedAttachments();
    if (!unused.length) {
      D.toast(t('settings.noUnused'), { timeout: 2000 });
      return;
    }
    const size = unused.reduce((s, a) => s + (a.size || 0), 0);
    const ok = await D.confirm({
      title: t('settings.cleanAttachments'),
      message: t('settings.cleanText', { n: unused.length, size: U.formatBytes(size) }),
      okLabel: t('common.delete'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok) return;
    await KB.data.deleteAttachments(unused.map((a) => a.id));
    D.toast(t('settings.cleaned', { n: unused.length }), { type: 'success' });
    const d = el.closest('dialog');
    if (d) renderStorageInfo(d);
  });
  defineAction('clear-all', async (el) => {
    const ok = await D.confirm({
      title: t('settings.clearAllTitle'),
      message: t('settings.clearAllText', { n: state.notes.size }),
      okLabel: t('settings.clearAll'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok) return;
    const ok2 = await D.confirm({
      title: t('settings.clearAllTitle2'),
      message: t('settings.clearAllText2'),
      okLabel: t('settings.clearAllConfirm'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok2) return;
    await KB.data.clearAll();
    const d = el.closest('dialog');
    if (d && d._api) d._api.close(null);
    state.filter = { kind: 'all', value: '' };
    V().rerenderAll();
    D.toast(t('settings.cleared'), { type: 'success' });
  });

  // ---------- 示例知识库 ----------

  defineAction('load-demo', async (el) => {
    if (KB.activeNotes().length) {
      const ok = await D.confirm({
        title: t('demo.loadTitle'),
        message: t('demo.loadText'),
        okLabel: t('welcome.demo'),
        cancelLabel: t('common.cancel')
      });
      if (!ok) return;
    }
    const notes = await KB.data.loadDemo();
    const d = el.closest('dialog');
    if (d && d._api) d._api.close(null);
    state.filter = { kind: 'all', value: '' };
    V().rerenderAll();
    const welcome = notes.find((n) => n.pinned) || notes[0];
    if (welcome) await V().openNote(welcome.id);
    D.toast(t('demo.loaded', { n: notes.length }), { type: 'success' });
  });
  defineAction('clear-demo', async (el) => {
    const n = [...state.notes.values()].filter((x) => x.demo).length;
    const ok = await D.confirm({
      title: t('demo.clearTitle'),
      message: t('demo.clearText', { n }),
      okLabel: t('banner.clearDemo'),
      cancelLabel: t('common.cancel'),
      danger: true
    });
    if (!ok) return;
    const cur = state.currentId ? KB.getNote(state.currentId) : null;
    if (cur && cur.demo) {
      state.editor.dirty = false;
      state.currentId = null;
    }
    const removed = await KB.data.clearDemo();
    const d = el.closest('dialog');
    if (d && d._api) d._api.close(null);
    state.filter = { kind: 'all', value: '' };
    V().rerenderAll();
    D.toast(t('demo.cleared', { n: removed }), { type: 'success' });
  });

  // ---------- 历史版本 ----------

  const REASON_KEYS = {
    edit: 'history.reason.edit',
    rename: 'history.reason.rename',
    restore: 'history.reason.restore',
    import: 'history.reason.import',
    'link-update': 'history.reason.linkUpdate',
    manual: 'history.reason.manual',
    mention: 'history.reason.mention'
  };

  function diffHtml(oldText, newText) {
    const ops = DF.diffLines(oldText, newText);
    const st = DF.stats(ops);
    if (!st.added && !st.removed) return html`<p class="muted diff-same">${t('history.same')}</p>`;
    const rows = DF.hunks(ops, 3);
    return html`<p class="diff-stats">
        <span class="is-add">+${st.added}</span> <span class="is-del">−${st.removed}</span>
        <span class="muted small">${t('history.diffHint')}</span>
      </p>
      <div class="diff" role="table">
        ${rows.map((r) =>
          r.t === 'skip'
            ? html`<div class="diff-skip" role="row">${t('history.skipped', { n: r.count })}</div>`
            : html`<div class="diff-row is-${r.t}" role="row">
                <span class="diff-no">${r.a || ''}</span><span class="diff-no">${r.b || ''}</span
                ><span class="diff-sign">${r.t === 'add' ? '+' : r.t === 'del' ? '−' : ''}</span
                ><span class="diff-text">${r.v || ' '}</span>
              </div>`
        )}
      </div>`;
  }

  Dl.openHistory = async function (note) {
    if (note.id === state.currentId) await V().flushSave();
    let list = await KB.data.history(note.id);
    let selected = list[0] || null;
    const listHtml = () =>
      list.length
        ? html`${list.map((s) => {
            const cur = KB.getNote(note.id);
            const st = DF.stats(DF.diffLines(s.body, cur.body));
            return html`<button
              type="button"
              class="hist-item${selected && selected.id === s.id ? ' is-active' : ''}"
              data-action="history-select"
              data-id="${s.id}"
              aria-pressed="${selected && selected.id === s.id ? 'true' : 'false'}"
            >
              <span class="hist-time">${U.formatDate(s.time, 'YYYY-MM-DD HH:mm:ss')}</span
              ><span class="hist-meta"
                >${t(REASON_KEYS[s.reason] || 'history.reason.edit')} · <span class="is-add">+${st.added}</span>
                <span class="is-del">−${st.removed}</span></span
              >
            </button>`;
          })}`
        : html`<div class="panel-empty">
            ${icon('history')}
            <p>${t('history.empty')}</p>
            <p class="muted small">${t('history.emptyHint')}</p>
          </div>`;
    const diffBody = () => (selected ? diffHtml(selected.body, KB.getNote(note.id).body) : '');
    const dlg = D.openDialog({
      title: t('history.title', { title: note.title }),
      size: 'xl',
      className: 'history-dialog',
      closeLabel: t('common.close'),
      body: html`<div class="history">
        <div class="hist-list" id="histList">${listHtml()}</div>
        <div class="hist-diff" id="histDiff">${diffBody()}</div>
      </div>`,
      footer: html`<span class="muted small">${t('history.limit', { n: window.KBHistory.MAX_SNAPSHOTS })}</span
        ><span class="spacer"></span
        ><button type="button" class="btn" data-action="history-snapshot">${t('history.snapshot')}</button
        ><button
          type="button"
          class="btn btn-primary"
          data-action="history-restore"
          ${selected ? '' : raw(' disabled')}
        >
          ${t('history.restore')}
        </button>`
    });
    const d = dlg.el;
    d._hist = {
      note,
      get list() {
        return list;
      },
      select(id) {
        selected = list.find((s) => s.id === id) || null;
        setHtml($('#histList', d), listHtml());
        setHtml($('#histDiff', d), diffBody());
        $('[data-action="history-restore"]', d).disabled = !selected;
      },
      selected: () => selected,
      async reload() {
        list = await KB.data.history(note.id);
        selected = list[0] || null;
        this.select(selected ? selected.id : null);
      }
    };
  };
  defineAction('history-select', (el) => el.closest('dialog')._hist.select(el.getAttribute('data-id')));
  defineAction('history-snapshot', async (el) => {
    const h = el.closest('dialog')._hist;
    await KB.data.snapshotNow(h.note.id, 'manual');
    await h.reload();
    D.toast(t('history.saved'), { type: 'success', timeout: 1600 });
  });
  defineAction('history-restore', async (el) => {
    const d = el.closest('dialog');
    const h = d._hist;
    const snap = h.selected();
    if (!snap) return;
    const ok = await D.confirm({
      title: t('history.restoreTitle'),
      message: t('history.restoreText', { time: U.formatDate(snap.time, 'YYYY-MM-DD HH:mm:ss') }),
      okLabel: t('history.restore'),
      cancelLabel: t('common.cancel')
    });
    if (!ok) return;
    await KB.data.restoreSnapshot(h.note.id, snap);
    if (state.currentId === h.note.id) V().editor.setValue(KB.getNote(h.note.id).body);
    d._api.close(null);
    V().refresh();
    V().renderPreview();
    D.toast(t('history.restored'), { type: 'success' });
  });

  // ---------- 快速切换器 ----------

  Dl.openSwitcher = function () {
    const notes = NT.sortNotes(KB.activeNotes(), 'updated');
    let sel = 0;
    let results = [];
    const dlg = D.openDialog({
      title: t('switcher.title'),
      size: 'md',
      className: 'switcher-dialog',
      closeLabel: t('common.close'),
      body: html`<div class="switcher">
        <input
          id="switcherInput"
          class="input input-lg"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="${t('switcher.placeholder')}"
          aria-label="${t('switcher.placeholder')}"
          aria-controls="switcherList"
          role="combobox"
          aria-expanded="true"
        />
        <div id="switcherList" class="switcher-list" role="listbox"></div>
        <p class="muted small">${t('switcher.hint')}</p>
      </div>`,
      onOpen: (d) => {
        const input = $('#switcherInput', d);
        const list = $('#switcherList', d);
        const render = () => {
          const q = input.value.trim();
          results = F.rank(q, notes, (n) => n.title, 12).map((r) => ({
            kind: 'note',
            note: r.item,
            positions: r.positions
          }));
          if (q && !notes.some((n) => n.title.toLowerCase() === q.toLowerCase()))
            results.push({ kind: 'create', title: q });
          sel = Math.min(sel, Math.max(0, results.length - 1));
          setHtml(
            list,
            results.length
              ? html`${results.map((r, i) =>
                  r.kind === 'create'
                    ? html`<button
                        type="button"
                        class="switch-item${i === sel ? ' is-active' : ''}"
                        role="option"
                        aria-selected="${i === sel}"
                        data-action="switcher-pick"
                        data-index="${i}"
                      >
                        ${icon('plus')}<span>${t('switcher.create', { title: r.title })}</span>
                      </button>`
                    : html`<button
                        type="button"
                        class="switch-item${i === sel ? ' is-active' : ''}"
                        role="option"
                        aria-selected="${i === sel}"
                        data-action="switcher-pick"
                        data-index="${i}"
                      >
                        ${icon('note')}<span class="switch-title">${raw(F.highlight(r.note.title, r.positions))}</span
                        ><span class="switch-sub">${r.note.folder}</span>
                      </button>`
                )}`
              : html`<p class="muted switch-empty">${t('switcher.empty')}</p>`
          );
          const active = $('.switch-item.is-active', list);
          if (active) active.scrollIntoView({ block: 'nearest' });
        };
        input.addEventListener('input', () => {
          sel = 0;
          render();
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!results.length) return;
            sel = (sel + (e.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length;
            render();
          } else if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            pick(sel);
          }
        });
        d._pick = pick;
        render();
        input.focus();
      }
    });
    async function pick(i) {
      const r = results[i];
      if (!r) return;
      dlg.close(null);
      if (r.kind === 'create') await V().openByTitle(r.title);
      else await V().openNote(r.note.id, { focus: 'editor' });
    }
  };
  defineAction('switcher-pick', (el) => el.closest('dialog')._pick(Number(el.getAttribute('data-index'))));

  // ---------- 帮助 ----------

  Dl.openShortcuts = function () {
    const mod = window.KBEditor.isMac ? '⌘' : 'Ctrl';
    const rows = [
      ['shortcuts.switcher', mod + ' + P'],
      ['shortcuts.search', mod + ' + Shift + F'],
      ['shortcuts.newNote', 'Alt + N'],
      ['shortcuts.daily', 'Alt + D'],
      ['shortcuts.mode', mod + ' + E'],
      ['shortcuts.focus', mod + ' + .'],
      ['shortcuts.save', mod + ' + S'],
      ['shortcuts.bold', mod + ' + B'],
      ['shortcuts.italic', mod + ' + I'],
      ['shortcuts.link', mod + ' + K'],
      ['shortcuts.code', mod + ' + `'],
      ['shortcuts.codeblock', mod + ' + Shift + K'],
      ['shortcuts.task', mod + ' + Enter'],
      ['shortcuts.indent', 'Tab / Shift + Tab'],
      ['shortcuts.wikilink', '[['],
      ['shortcuts.undo', mod + ' + Z'],
      ['shortcuts.help', mod + ' + /'],
      ['shortcuts.escape', 'Esc']
    ];
    D.openDialog({
      title: t('shortcuts.title'),
      size: 'md',
      closeLabel: t('common.close'),
      body: html`<table class="kv-table">
        <tbody>
          ${rows.map(
            ([k, v]) =>
              html`<tr>
                <th scope="row">${t(k)}</th>
                <td><kbd>${v}</kbd></td>
              </tr>`
          )}
        </tbody>
      </table>`
    });
  };

  Dl.openSearchHelp = function () {
    const rows = [
      ['search.h.words', t('search.h.wordsEx')],
      ['search.h.phrase', '"' + t('search.h.phraseEx') + '"'],
      ['search.h.tag', 'tag:' + t('search.h.tagEx')],
      ['search.h.folder', 'folder:' + t('search.h.folderEx')],
      ['search.h.exclude', '-' + t('search.h.excludeEx')],
      ['search.h.hash', '#' + t('search.h.tagEx')]
    ];
    D.openDialog({
      title: t('search.help'),
      size: 'md',
      closeLabel: t('common.close'),
      body: html`<p class="muted">${t('search.h.intro')}</p>
        <table class="kv-table">
          <tbody>
            ${rows.map(
              ([k, v]) =>
                html`<tr>
                  <th scope="row">${t(k)}</th>
                  <td><code>${v}</code></td>
                </tr>`
            )}
          </tbody>
        </table>
        <p class="muted small">${t('search.h.cjk')}</p>`
    });
  };

  // ---------- 操作注册 ----------

  defineAction('open-import', () => Dl.openImport());
  defineAction('open-export', () => Dl.openExport());
  defineAction('open-settings', () => Dl.openSettings());
  defineAction('open-shortcuts', () => Dl.openShortcuts());
  defineAction('search-help', () => Dl.openSearchHelp());
  defineAction('sort-menu', (el) => Dl.sortMenu(el));
  defineAction('note-menu', (el) => {
    const n = state.currentId ? KB.getNote(state.currentId) : null;
    if (n) Dl.noteMenu(el, n);
  });
  defineAction('note-item-menu', (el) => {
    const n = KB.getNote(el.getAttribute('data-id'));
    if (n) Dl.noteItemMenu(el, n);
  });
  defineAction('folder-menu', (el) => Dl.folderMenu(el, el.getAttribute('data-path')));
  defineAction('new-folder', () => Dl.newFolder(''));

  Dl.setup = function () {
    $('#fileMd').addEventListener('change', (e) => {
      const files = [...e.target.files];
      if (files.length)
        Dl.reviewImport(files).catch((err) => D.toast(t('error.generic', { msg: err.message }), { type: 'error' }));
    });
    $('#fileDir').addEventListener('change', (e) => {
      const files = [...e.target.files];
      if (files.length)
        Dl.reviewImport(files).catch((err) => D.toast(t('error.generic', { msg: err.message }), { type: 'error' }));
    });
    $('#fileJson').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (f) Dl.importJson(f).catch((err) => D.toast(t('error.generic', { msg: err.message }), { type: 'error' }));
    });
    $('#fileImage').addEventListener('change', async (e) => {
      const files = [...e.target.files];
      if (files.length && V().editor) await V().editor.insertImages(files);
      e.target.value = '';
    });
    applyWrap();
  };
})();
