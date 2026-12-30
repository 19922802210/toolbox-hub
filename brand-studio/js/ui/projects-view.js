/* 品牌设计生成器 · 项目页：本机项目列表（缩略图）、新建（选尺寸与模板）、导入导出 JSON、示例项目、清空数据 */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { Doc, Templates, Svg, Project } = BS;
  // 单个项目的 JSON 导出走 App.exportProjectJson（与顶栏、出错提示条共用一套下载逻辑）
  const { $, html, icon, setHtml, formatTime, svgDataUrl } = UI.dom;

  let App;
  let t;
  let loading = false;
  let loadError = null;
  const thumbs = new Map();
  const newState = { preset: 'square', template: 'blank', name: '' };

  function init(app) {
    App = app;
    t = app.t;
    App.registerActions({
      'project-new': () => openNewDialog(),
      'project-open': (el) => App.openProject(el.dataset.id),
      'project-rename': (el) => renameProject(el.dataset.id),
      'project-duplicate': (el) => App.duplicateProject(el.dataset.id),
      'project-export': (el) => App.exportProjectJson(el.dataset.id),
      'project-delete': (el) => deleteProject(el.dataset.id),
      'project-more': (el) =>
        UI.dialogs.menu(el, [
          { label: t('projects.rename'), action: 'project-rename', data: { id: el.dataset.id }, icon: 'edit' },
          {
            label: t('projects.duplicate'),
            action: 'project-duplicate',
            data: { id: el.dataset.id },
            icon: 'duplicate'
          },
          { label: t('projects.exportJson'), action: 'project-export', data: { id: el.dataset.id }, icon: 'download' },
          '-',
          {
            label: t('common.delete'),
            action: 'project-delete',
            data: { id: el.dataset.id },
            icon: 'trash',
            danger: true
          }
        ]),
      'project-import': () => App.importJson(),
      'project-backup': () => App.exportBackup(),
      'project-samples': () => App.loadSamples(),
      'projects-retry': () => refresh(),
      'clear-all': () => App.clearAllData(),
      'new-preset': (el) => {
        newState.preset = el.dataset.preset;
        renderNewDialog();
      },
      'new-template': (el) => {
        newState.template = el.dataset.template;
        renderNewDialog();
      },
      'new-create': () => createFromDialog()
    });
  }

  async function refresh() {
    loading = true;
    loadError = null;
    render();
    try {
      const list = App.store.list();
      await Promise.all(
        list.map(async (item) => {
          if (thumbs.has(item.id + item.updatedAt)) return;
          const url = await App.store.loadThumb(item.id).catch(() => null);
          thumbs.set(item.id + item.updatedAt, url || '');
        })
      );
    } catch (e) {
      loadError = e;
    }
    loading = false;
    render();
    if (!loadError) fillMissingThumbs();
  }

  let filling = false;

  /** 没有缩略图的项目逐个补画（一次一个，不卡界面），画好后只替换对应卡片里的图片 */
  async function fillMissingThumbs() {
    if (filling) return;
    filling = true;
    try {
      for (const item of App.store.list()) {
        const key = item.id + item.updatedAt;
        if (thumbs.get(key) || (App.state.project && item.id === App.state.project.id)) continue;
        const url = await App.ensureThumb(item.id);
        if (!url) continue;
        thumbs.set(key, url);
        const btn = document.querySelector('#projectsView .project-thumb[data-id="' + CSS.escape(item.id) + '"]');
        if (btn) setHtml(btn, html`<img alt="" src="${url}" />`);
      }
    } finally {
      filling = false;
    }
  }

  function thumbFor(item) {
    if (App.state.project && item.id === App.state.project.id) {
      return svgDataUrl(Svg.toSvg(App.doc(), { measure: App.measure, xmlDecl: false }));
    }
    return thumbs.get(item.id + item.updatedAt) || '';
  }

  function render() {
    const host = $('#projectsView');
    if (!host) return;
    const list = App.store ? App.store.list() : [];
    const cur = App.state.project ? App.state.project.id : null;
    let body;
    if (loading && !list.length) {
      body = html`<div class="state">
        <div class="spinner"></div>
        <p class="m0">${t('common.loading')}</p>
      </div>`;
    } else if (loadError) {
      body = html`<div class="state error">
        <div class="state-icon">${icon('warning')}</div>
        <h3>${t('projects.loadError')}</h3>
        <p class="m0">${App.errorText(loadError)}</p>
        <button type="button" class="btn" data-action="projects-retry">
          ${icon('refresh', 'sm')}${t('common.retry')}
        </button>
      </div>`;
    } else if (!list.length) {
      body = html`<div class="card">
        <div class="state">
          <div class="state-icon">${icon('folder')}</div>
          <h3>${t('projects.emptyTitle')}</h3>
          <p class="m0">${t('projects.emptyBody')}</p>
          <div class="btn-row">
            <button type="button" class="btn primary" data-action="project-new">
              ${icon('plus', 'sm')}${t('projects.new')}</button
            ><button type="button" class="btn" data-action="project-samples">
              ${icon('sparkles', 'sm')}${t('projects.samples')}
            </button>
          </div>
        </div>
      </div>`;
    } else {
      body = html`<div class="project-grid">
        ${list.map((item) => {
          const src = thumbFor(item);
          return html`<article class="card project-card ${item.id === cur ? 'is-current' : ''}">
            <button
              type="button"
              class="project-thumb"
              data-action="project-open"
              data-id="${item.id}"
              aria-label="${t('projects.open')} ${item.name}"
            >
              ${src ? html`<img alt="" src="${src}" />` : html`<span class="muted">${icon('image', 'lg')}</span>`}
            </button>
            <div class="project-meta">
              <span class="name" title="${item.name}">${item.name}</span>
              <span class="sub"
                >${formatTime(item.updatedAt)} · ${item.size || ''} ·
                ${t('projects.elements', { n: item.count })}${item.where === 'idb' ? ' · IndexedDB' : ''}</span
              >
            </div>
            <div class="project-actions">
              ${item.id === cur ? html`<span class="badge accent">${t('projects.current')}</span>` : html`<button type="button" class="btn sm" data-action="project-open" data-id="${item.id}">${t('projects.open')}</button>`}
              <span class="grow"></span>
              <button
                type="button"
                class="icon-btn sm"
                data-action="project-export"
                data-id="${item.id}"
                aria-label="${t('projects.exportJson')}"
                title="${t('projects.exportJson')}"
              >
                ${icon('download', 'sm')}
              </button>
              <button
                type="button"
                class="icon-btn sm"
                data-action="project-more"
                data-id="${item.id}"
                aria-label="${t('common.more')}"
                title="${t('common.more')}"
                aria-haspopup="menu"
                aria-expanded="false"
              >
                ${icon('more', 'sm')}
              </button>
            </div>
          </article>`;
        })}
      </div>`;
    }
    setHtml(
      host,
      html`<div class="page">
        <div class="page-inner">
          <div class="page-head">
            <div>
              <h1>${t('projects.title')}</h1>
              <p>${t('projects.subtitle')}</p>
            </div>
            <div class="btn-row">
              <button type="button" class="btn primary" data-action="project-new">
                ${icon('plus', 'sm')}${t('projects.new')}
              </button>
              <button type="button" class="btn" data-action="project-import">
                ${icon('upload', 'sm')}${t('projects.import')}
              </button>
              <button type="button" class="btn" data-action="project-backup" ${list.length ? '' : 'disabled'}>
                ${icon('download', 'sm')}${t('projects.backup')}
              </button>
              <button type="button" class="btn" data-action="project-samples">
                ${icon('sparkles', 'sm')}${t('projects.samples')}
              </button>
            </div>
          </div>
          ${App.store && !App.store.persistent ? html`<div class="notice error">${icon('warning', 'sm')}<span>${t('storage.memoryMode')}</span></div>` : ''}
          ${body}
          <div class="danger-zone">
            <div>
              <b>${t('projects.dangerTitle')}</b>
              <p>${t('projects.dangerBody')}</p>
            </div>
            <button type="button" class="btn danger" data-action="clear-all">
              ${icon('trash', 'sm')}${t('projects.clearAll')}
            </button>
          </div>
        </div>
      </div>`
    );
  }

  async function renameProject(id) {
    const item = App.store.entry(id);
    if (!item) return;
    const dlg = UI.dialogs.open({
      id: 'rename',
      size: 'sm',
      title: t('projects.rename'),
      body: html`<label class="field"
        ><span>${t('projects.name')}</span
        ><input id="renameInput" class="input" maxlength="${Project.MAX_NAME}" value="${item.name}"
      /></label>`,
      footer: html`<button type="button" class="btn" data-action="dialog-close" data-dialog-id="rename">
          ${t('common.cancel')}</button
        ><button type="button" class="btn primary" data-action="rename-ok">${t('common.save')}</button>`,
      initialFocus: '#renameInput'
    });
    const input = dlg.el.querySelector('#renameInput');
    input.select();
    const ok = async () => {
      const v = input.value.trim();
      if (!v) {
        input.classList.add('is-invalid');
        return;
      }
      dlg.close();
      await App.renameProject(id, v);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') ok();
    });
    App.registerActions({ 'rename-ok': ok });
  }

  async function deleteProject(id) {
    const item = App.store.entry(id);
    if (!item) return;
    const yes = await UI.dialogs.confirm({
      title: t('projects.deleteTitle'),
      message: t('projects.deleteBody', { name: item.name }),
      ok: t('common.delete'),
      danger: true
    });
    if (yes) await App.deleteProject(id);
  }

  // ---------- 新建项目 ----------

  function openNewDialog(defaults) {
    newState.preset = (defaults && defaults.preset) || 'square';
    newState.template = (defaults && defaults.template) || 'blank';
    newState.name = '';
    UI.dialogs.open({
      id: 'newProject',
      size: 'xl',
      title: t('new.title'),
      subtitle: t('new.subtitle'),
      body: html`<div id="newProjectBody"></div>`,
      footer: html`<span class="grow muted" id="newSummary"></span
        ><button type="button" class="btn" data-action="dialog-close" data-dialog-id="newProject">
          ${t('common.cancel')}</button
        ><button type="button" class="btn primary" data-action="new-create" data-tour-id="new-create">
          ${t('new.create')}
        </button>`,
      initialFocus: '#newName'
    });
    renderNewDialog();
  }

  function renderNewDialog() {
    const host = $('#newProjectBody');
    if (!host) return;
    const nameInput = $('#newName');
    if (nameInput) newState.name = nameInput.value;
    const lang = App.state.lang;
    const tplCards = [
      html`<button
        type="button"
        class="tpl-card blank"
        data-action="new-template"
        data-template="blank"
        aria-pressed="${newState.template === 'blank'}"
      >
        <span class="thumb">${icon('plus', 'lg')}</span><span>${t('new.blank')}</span>
      </button>`
    ].concat(
      Templates.TEMPLATES.map(
        (tpl) =>
          html`<button
            type="button"
            class="tpl-card ${newState.template === tpl.id ? 'is-picked' : ''}"
            data-action="new-template"
            data-template="${tpl.id}"
            aria-pressed="${newState.template === tpl.id}"
          >
            <span class="thumb"><img alt="" src="${UI.Panels.templateThumb(tpl)}" /></span
            ><span>${tpl[lang].title}</span>
          </button>`
      )
    );
    setHtml(
      host,
      html`<div class="form-stack">
        <label class="field"
          ><span>${t('new.name')}</span
          ><input
            id="newName"
            class="input"
            maxlength="${Project.MAX_NAME}"
            value="${newState.name}"
            placeholder="${t('new.namePh')}"
        /></label>
        <div class="field">
          <span
            >${t('new.size')}
            ${newState.template !== 'blank' ? html`<span class="muted">· ${t('new.sizeFromTemplate')}</span>` : ''}</span
          >
          <div class="chips" role="group">
            ${Doc.PRESETS.map((p) => html`<button type="button" class="chip" data-action="new-preset" data-preset="${p.id}" aria-pressed="${newState.preset === p.id}" ${newState.template !== 'blank' ? 'disabled' : ''}>${t('preset.' + p.id)} · ${p.w}×${p.h}</button>`)}
          </div>
        </div>
        <div class="field">
          <span>${t('new.template')}</span>
          <div class="tpl-grid new-tpl-grid">${tplCards}</div>
        </div>
      </div>`
    );
    const sum = $('#newSummary');
    if (sum) {
      const tpl = Templates.getTemplate(newState.template);
      sum.textContent = tpl
        ? t('new.summaryTemplate', { name: tpl[lang].title })
        : t('new.summaryBlank', { size: t('preset.' + newState.preset) });
    }
  }

  async function createFromDialog() {
    const nameInput = $('#newName');
    const name = (nameInput ? nameInput.value : '').trim();
    UI.dialogs.close('newProject');
    await App.createProject({
      name,
      preset: newState.preset,
      template: newState.template === 'blank' ? null : newState.template
    });
  }

  UI.ProjectsView = { init, render, refresh, openNewDialog };
})(typeof self !== 'undefined' ? self : this);
