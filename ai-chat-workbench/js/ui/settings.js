/**
 * 设置视图：接口（模板、编辑、获取模型、测试连接、配置文件导入导出、清除 Key）、提示词预设、通用、数据（备份 / 导入 / 清除）、关于。
 */
(function (root) {
  'use strict';
  const AIWB = root.AIWB;
  const core = root.AIWBCore;
  const { util, providers: P, storage: S, client } = core;
  const { $, $$, esc, toast } = AIWB.dom;
  const icon = AIWB.icon;
  const t = (k, p) => AIWB.i18n.t(k, p);
  const app = () => AIWB.app;
  const act = AIWB.act;

  const MAX_CONFIG_BYTES = 2 * 1024 * 1024;
  const MAX_BACKUP_BYTES = 100 * 1024 * 1024;
  const TABS = [
    { id: 'providers', icon: 'plug' },
    { id: 'presets', icon: 'book' },
    { id: 'general', icon: 'settings' },
    { id: 'data', icon: 'database' },
    { id: 'about', icon: 'shield' }
  ];

  /** 正在编辑的接口 / 预设：{id: null 表示新建, draft, snapshot} */
  let editing = null;
  let editingPreset = null;
  const testResults = new Map();

  function tplName(tpl) {
    return tpl.nameKey ? t(tpl.nameKey) : tpl.name;
  }

  /* ---------- 骨架 ---------- */

  function render(main) {
    const tab = app().state.settingsTab;
    const section = main.querySelector('.view-settings');
    if (!section || section.getAttribute('data-lang') !== AIWB.i18n.getLang()) {
      main.innerHTML =
        '<section class="view view-settings" data-lang="' +
        esc(AIWB.i18n.getLang()) +
        '" aria-labelledby="settings-title"><div class="view-head"><div class="head-title">' +
        '<button type="button" class="icon-btn" data-action="settings-back" aria-label="' +
        esc(t('settings.back')) +
        '" title="' +
        esc(t('settings.back')) +
        '">' +
        icon('arrowLeft') +
        '</button><h1 id="settings-title" class="title-text">' +
        esc(t('settings.title')) +
        '</h1></div></div><div class="settings-layout"><nav class="settings-nav" role="tablist" aria-label="' +
        esc(t('settings.navAria')) +
        '" id="settings-nav"></nav><div class="settings-body" id="settings-panel" role="tabpanel" tabindex="-1"></div></div></section>';
    }
    $('#settings-nav').innerHTML = TABS.map(
      (tb) =>
        '<button type="button" role="tab" class="settings-tab' +
        (tb.id === tab ? ' is-active' : '') +
        '" data-action="settings-tab" data-tab="' +
        tb.id +
        '" aria-selected="' +
        (tb.id === tab) +
        '" aria-controls="settings-panel">' +
        icon(tb.icon) +
        '<span>' +
        esc(t('settings.tab.' + tb.id)) +
        '</span></button>'
    ).join('');
    renderPanel();
  }

  function renderPanel() {
    const panel = $('#settings-panel');
    if (!panel) return;
    const tab = app().state.settingsTab;
    // 重绘前把表单里还没保存的内容收进草稿，避免被整体重绘冲掉
    const form = $('#prov-form', panel);
    if (editing && form) editing.draft = readProviderForm(form).provider;
    if (tab === 'presets') panel.innerHTML = presetsHtml();
    else if (tab === 'general') panel.innerHTML = generalHtml();
    else if (tab === 'data') {
      panel.innerHTML = dataHtml();
      fillStorageInfo();
    } else if (tab === 'about') panel.innerHTML = aboutHtml();
    else {
      panel.innerHTML = providersHtml();
      if (editing) afterFormRender();
    }
  }

  /* ---------- 接口 ---------- */

  function keyLine(p) {
    if (!p.key) return t('prov.keyNone');
    return util.maskKey(p.key) + (p.keyPersist === 'session' ? ' ' + t('prov.keySession') : '');
  }

  function testResultHtml(r) {
    if (!r) return '';
    if (r.loading)
      return (
        '<span class="test-res is-loading"><span class="spinner spinner-sm" aria-hidden="true"></span>' +
        esc(t('prov.testing')) +
        '</span>'
      );
    if (r.ok) {
      const msg =
        r.method === 'models'
          ? t('prov.testOkModels', { n: r.count, ms: util.formatDuration(r.ms) })
          : t('prov.testOkChat', { model: r.model, ms: util.formatDuration(r.ms) });
      return (
        '<span class="test-res is-ok">' +
        icon('check') +
        esc(msg) +
        (r.missing && r.missing.length ? ' ' + esc(t('prov.testMissing', { list: r.missing.join(', ') })) : '') +
        '</span>'
      );
    }
    return (
      '<span class="test-res is-err">' +
      icon('alert') +
      '<span>' +
      esc(t(r.local && r.kind === 'network' ? 'err.networkLocal' : 'err.' + r.kind, { status: r.status || '—' })) +
      (r.detail ? ' ' + esc(t('err.detail', { detail: r.detail })) : '') +
      '</span></span>'
    );
  }

  function providerCardHtml(p) {
    const models = p.models
      .slice(0, 6)
      .map((m) => '<span class="model-chip">' + esc(m) + '</span>')
      .join('');
    const more = p.models.length > 6 ? '<span class="model-chip is-more">+' + (p.models.length - 6) + '</span>' : '';
    return (
      '<article class="prov-card card' +
      (p.enabled ? '' : ' is-disabled') +
      '" data-prov="' +
      esc(p.id) +
      '"><div class="prov-main"><div class="prov-title"><h3>' +
      esc(p.name) +
      '</h3><span class="tag">' +
      esc(t('prov.type.' + p.type)) +
      '</span>' +
      (p.enabled ? '' : '<span class="tag tag-muted">' + esc(t('prov.disabled')) + '</span>') +
      '</div><div class="prov-url">' +
      esc(p.baseUrl || '—') +
      '</div><div class="prov-meta"><span>' +
      icon('key') +
      esc(t('prov.keyLine', { v: keyLine(p) })) +
      '</span><span>' +
      esc(p.models.length ? t('prov.modelsCount', { n: p.models.length }) : t('prov.noModels')) +
      '</span></div>' +
      (models ? '<div class="prov-models">' + models + more + '</div>' : '') +
      '<div class="prov-test" aria-live="polite">' +
      testResultHtml(testResults.get(p.id)) +
      '</div></div><div class="prov-actions"><label class="switch" title="' +
      esc(t('prov.enabled')) +
      '"><input type="checkbox" data-change="prov-toggle" data-id="' +
      esc(p.id) +
      '"' +
      (p.enabled ? ' checked' : '') +
      '><span class="switch-track" aria-hidden="true"></span><span class="switch-label">' +
      esc(t('prov.enabled')) +
      '</span></label><button type="button" class="btn btn-sm" data-action="prov-test" data-id="' +
      esc(p.id) +
      '">' +
      icon('plug') +
      '<span>' +
      esc(t('prov.test')) +
      '</span></button><button type="button" class="btn btn-sm" data-action="prov-edit" data-id="' +
      esc(p.id) +
      '">' +
      icon('edit') +
      '<span>' +
      esc(t('prov.edit')) +
      '</span></button><button type="button" class="btn btn-sm btn-ghost is-danger-text" data-action="prov-delete" data-id="' +
      esc(p.id) +
      '">' +
      icon('trash') +
      '<span>' +
      esc(t('prov.delete')) +
      '</span></button></div></article>'
    );
  }

  function headerRowHtml(h, i) {
    const secret = P.isSensitiveHeader(h.name);
    return (
      '<div class="header-row" data-row="' +
      i +
      '"><input class="input" name="hname" placeholder="' +
      esc(t('form.headerName')) +
      '" aria-label="' +
      esc(t('form.headerName')) +
      '" value="' +
      esc(h.name) +
      '" maxlength="100" spellcheck="false"><input class="input" name="hval" type="' +
      (secret ? 'password' : 'text') +
      '" autocomplete="off" placeholder="' +
      esc(t('form.headerValue')) +
      '" aria-label="' +
      esc(t('form.headerValue')) +
      '" value="' +
      esc(h.value) +
      '" spellcheck="false"><button type="button" class="icon-btn icon-btn-sm" data-action="prov-header-remove" data-row="' +
      i +
      '" aria-label="' +
      esc(t('form.removeHeader')) +
      '">' +
      icon('close') +
      '</button></div>'
    );
  }

  function num(name, label, v, attrs) {
    return (
      '<label class="field"><span class="field-label">' +
      esc(label) +
      '</span><input class="input" type="number" name="' +
      name +
      '" ' +
      attrs +
      ' value="' +
      esc(v == null ? '' : v) +
      '" placeholder="' +
      esc(t('params.default')) +
      '"></label>'
    );
  }

  function providerFormHtml(d, isNew) {
    const typeOpt = (v) =>
      '<option value="' + v + '"' + (d.type === v ? ' selected' : '') + '>' + esc(t('prov.type.' + v)) + '</option>';
    return (
      '<form class="prov-form card" id="prov-form" data-submit="prov-save" novalidate><div class="form-head"><h3>' +
      esc(t(isNew ? 'form.titleNew' : 'form.titleEdit')) +
      '</h3></div><div class="field-grid"><label class="field"><span class="field-label">' +
      esc(t('form.name')) +
      '</span><input class="input" name="name" maxlength="60" value="' +
      esc(d.name) +
      '" required></label><label class="field"><span class="field-label">' +
      esc(t('form.type')) +
      '</span><select class="input" name="type" data-change="prov-form-type">' +
      P.TYPES.map(typeOpt).join('') +
      '</select></label></div><label class="field"><span class="field-label">Base URL</span><input class="input mono" name="baseUrl" inputmode="url" spellcheck="false" autocomplete="off" placeholder="https://api.example.com/v1" value="' +
      esc(d.baseUrl) +
      '" data-input="prov-form-url"><span class="field-hint" id="url-hint"></span><span class="field-warn" id="url-warn" role="status"></span></label>' +
      '<div class="field"><label class="field-label" for="prov-key">' +
      esc(t('form.key')) +
      '</label><div class="input-group"><input class="input mono" id="prov-key" name="key" type="password" autocomplete="off" spellcheck="false" placeholder="' +
      esc(t('form.keyPlaceholder')) +
      '" value="' +
      esc(d.key || '') +
      '"><button type="button" class="icon-btn" data-action="prov-key-toggle" aria-pressed="false" aria-label="' +
      esc(t('form.keyShow')) +
      '" title="' +
      esc(t('form.keyShow')) +
      '">' +
      icon('eye') +
      '</button></div></div><fieldset class="field radios"><legend class="field-label">' +
      esc(t('form.keyPersist')) +
      '</legend><label class="radio"><input type="radio" name="keyPersist" value="local"' +
      (d.keyPersist !== 'session' ? ' checked' : '') +
      '><span>' +
      esc(t('form.keyLocal')) +
      '</span></label><label class="radio"><input type="radio" name="keyPersist" value="session"' +
      (d.keyPersist === 'session' ? ' checked' : '') +
      '><span>' +
      esc(t('form.keySession')) +
      '</span></label><p class="field-warn is-static">' +
      icon('alert') +
      esc(t('prov.keyWarn')) +
      '</p></fieldset><label class="field"><span class="field-label">' +
      esc(t('form.models')) +
      '</span><textarea class="input mono" name="models" rows="3" spellcheck="false">' +
      esc(d.models.join('\n')) +
      '</textarea></label><div class="fetch-row"><button type="button" class="btn btn-sm" data-action="prov-fetch-models">' +
      icon('download') +
      '<span>' +
      esc(t('form.fetchModels')) +
      '</span></button><span id="fetch-status" class="fetch-status" aria-live="polite"></span></div><div id="fetch-result"></div>' +
      '<details class="advanced"' +
      (d.headers.length ? ' open' : '') +
      '><summary>' +
      esc(t('form.advanced')) +
      '</summary><div class="advanced-body"><div class="field"><span class="field-label">' +
      esc(t('form.headers')) +
      '</span><div id="header-rows">' +
      d.headers.map(headerRowHtml).join('') +
      '</div><button type="button" class="btn btn-sm btn-ghost" data-action="prov-header-add">' +
      icon('plus') +
      '<span>' +
      esc(t('form.addHeader')) +
      '</span></button><p class="field-hint">' +
      esc(t('form.headersHint')) +
      '</p></div><div class="field-grid"><label class="field"><span class="field-label">' +
      esc(t('form.timeout')) +
      '</span><input class="input" type="number" name="timeoutSec" min="5" max="600" step="1" value="' +
      esc(d.timeoutSec) +
      '"><span class="field-hint">' +
      esc(t('form.timeoutHint')) +
      '</span></label></div><div class="field"><span class="field-label">' +
      esc(t('form.defaults')) +
      '</span><div class="field-grid">' +
      num('temperature', 'temperature', d.params.temperature, 'min="0" max="2" step="0.1"') +
      num('topP', 'top_p', d.params.topP, 'min="0" max="1" step="0.05"') +
      num('maxTokens', 'max tokens', d.params.maxTokens, 'min="1" step="1"') +
      '</div></div><label class="check"><input type="checkbox" name="stream"' +
      (d.stream ? ' checked' : '') +
      '><span>' +
      esc(t('form.stream')) +
      '</span></label><label class="check" data-only="openai"><input type="checkbox" name="streamUsage"' +
      (d.streamUsage ? ' checked' : '') +
      '><span>' +
      esc(t('form.streamUsage')) +
      '</span></label><label class="field" data-only="openai"><span class="field-label">' +
      esc(t('form.maxTokensField')) +
      '</span><select class="input" name="maxTokensField"><option value="max_tokens"' +
      (d.maxTokensField !== 'max_completion_tokens' ? ' selected' : '') +
      '>max_tokens</option><option value="max_completion_tokens"' +
      (d.maxTokensField === 'max_completion_tokens' ? ' selected' : '') +
      '>max_completion_tokens</option></select></label><div class="field-grid" data-only="anthropic"><label class="field"><span class="field-label">' +
      esc(t('form.anthropicVersion')) +
      '</span><input class="input mono" name="anthropicVersion" maxlength="40" value="' +
      esc(d.anthropicVersion) +
      '"><span class="field-hint">' +
      esc(t('form.anthropicVersionHint')) +
      '</span></label><label class="field"><span class="field-label">' +
      esc(t('form.authScheme')) +
      '</span><select class="input" name="authScheme"><option value="x-api-key"' +
      (d.authScheme !== 'bearer' ? ' selected' : '') +
      '>' +
      esc(t('form.authXApiKey')) +
      '</option><option value="bearer"' +
      (d.authScheme === 'bearer' ? ' selected' : '') +
      '>' +
      esc(t('form.authBearer')) +
      '</option></select></label></div></div></details><div class="form-actions"><button type="button" class="btn" data-action="prov-form-test">' +
      icon('plug') +
      '<span>' +
      esc(t('prov.test')) +
      '</span></button><span id="form-test" class="form-test" aria-live="polite"></span><span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="prov-cancel">' +
      esc(t('form.cancel')) +
      '</button><button type="submit" class="btn btn-primary">' +
      icon('check') +
      '<span>' +
      esc(t('form.save')) +
      '</span></button></div></form>'
    );
  }

  function providersHtml() {
    const list = app().state.settings.providers;
    const tpls = P.TEMPLATES.map((tp) => '<option value="' + esc(tp.id) + '">' + esc(tplName(tp)) + '</option>').join(
      ''
    );
    let cards = '';
    if (editing && editing.id === null) cards += providerFormHtml(editing.draft, true);
    list.forEach((p) => {
      cards += editing && editing.id === p.id ? providerFormHtml(editing.draft, false) : providerCardHtml(p);
    });
    if (!list.length && !editing)
      cards = '<div class="empty-card card">' + icon('plug') + '<p>' + esc(t('prov.empty')) + '</p></div>';
    return (
      '<div class="panel"><h2 class="panel-title">' +
      esc(t('settings.tab.providers')) +
      '</h2><div class="notice notice-info">' +
      icon('info') +
      '<p>' +
      esc(t('prov.intro')) +
      '</p></div><div class="notice notice-warn">' +
      icon('shield') +
      '<p>' +
      esc(t('prov.growth')) +
      '</p></div><div class="toolbar"><label class="field-inline"><span class="field-label">' +
      esc(t('prov.template')) +
      '</span><select class="input" id="tpl-select">' +
      tpls +
      '</select></label><button type="button" class="btn btn-primary" data-action="prov-new-from-tpl">' +
      icon('plus') +
      '<span>' +
      esc(t('prov.fromTemplate')) +
      // 次要操作放进一组：空间不够时整组换行，不会只把最后一个按钮挤到下一行
      '</span></button><div class="toolbar-group"><button type="button" class="btn btn-ghost" data-action="prov-import-config">' +
      icon('upload') +
      '<span>' +
      esc(t('prov.importConfig')) +
      '</span></button><button type="button" class="btn btn-ghost" data-action="prov-export-config">' +
      icon('download') +
      '<span>' +
      esc(t('prov.exportConfig')) +
      '</span></button><button type="button" class="btn btn-ghost is-danger-text" data-action="prov-clear-keys">' +
      icon('key') +
      '<span>' +
      esc(t('prov.clearKeys')) +
      '</span></button></div></div><div class="prov-list">' +
      cards +
      '</div></div>'
    );
  }

  /** 表单渲染后：按类型显示 / 隐藏字段，更新地址提示 */
  function afterFormRender() {
    const form = $('#prov-form');
    if (!form) return;
    applyTypeVisibility(form);
    updateUrlHint(form);
    if (!editing.focused) {
      editing.focused = true;
      const first = form.querySelector(editing.id === null ? 'input[name="key"]' : 'input[name="name"]');
      if (first) first.focus();
      form.scrollIntoView({ block: 'nearest' });
    }
  }

  function applyTypeVisibility(form) {
    const type = form.elements.type.value;
    $$('[data-only]', form).forEach((el) => {
      el.hidden = el.getAttribute('data-only') !== type;
    });
  }

  function updateUrlHint(form) {
    const type = form.elements.type.value;
    const hint = $('#url-hint', form);
    const warn = $('#url-warn', form);
    if (hint) hint.textContent = t('form.baseUrlHint.' + type);
    if (!warn) return;
    const raw = form.elements.baseUrl.value;
    if (!raw.trim()) {
      warn.textContent = '';
      return;
    }
    const n = P.normalizeBaseUrl(type, raw);
    const msgs = [];
    if (n.error && n.error !== 'empty') msgs.push(t('form.err.baseUrl.' + n.error));
    n.warnings.forEach((w) => msgs.push(t('form.warn.' + w)));
    warn.textContent = msgs.join(' ');
  }

  /** 读取接口表单，返回 {provider, errors} */
  function readProviderForm(form) {
    const el = form.elements;
    const errors = [];
    const type = el.type.value;
    const name = el.name.value.trim();
    if (!name) errors.push(t('form.err.name'));
    const norm = P.normalizeBaseUrl(type, el.baseUrl.value);
    if (norm.error) errors.push(t('form.err.baseUrl.' + norm.error));
    const headers = $$('.header-row', form)
      .map((row) => ({
        name: row.querySelector('[name="hname"]').value.trim(),
        value: row.querySelector('[name="hval"]').value
      }))
      .filter((h) => h.name);
    const numOrNull = (v) => (String(v).trim() === '' ? null : Number(v));
    const params = {
      temperature: numOrNull(el.temperature.value),
      topP: numOrNull(el.topP.value),
      maxTokens: numOrNull(el.maxTokens.value)
    };
    if (Object.values(params).some((v) => v !== null && !isFinite(v))) errors.push(t('form.err.number'));
    const persist = form.querySelector('input[name="keyPersist"]:checked');
    const base = editing && editing.draft ? editing.draft : {};
    const provider = S.normalizeProvider({
      id: base.id,
      name,
      type,
      baseUrl: norm.error ? el.baseUrl.value.trim() : norm.url,
      key: el.key.value,
      keyPersist: persist ? persist.value : 'local',
      models: el.models.value,
      headers,
      timeoutSec: el.timeoutSec.value,
      params,
      stream: el.stream.checked,
      streamUsage: el.streamUsage.checked,
      maxTokensField: el.maxTokensField.value,
      anthropicVersion: el.anthropicVersion.value,
      authScheme: el.authScheme.value,
      enabled: base.enabled !== false,
      templateId: base.templateId,
      createdAt: base.createdAt
    });
    provider.updatedAt = Date.now();
    return { provider, errors };
  }

  function formSnapshot(form) {
    return JSON.stringify(readProviderForm(form).provider, (k, v) =>
      k === 'updatedAt' || k === 'createdAt' ? undefined : v
    );
  }

  function startEditing(id, draft) {
    editing = { id, draft, focused: false, snapshot: null };
    renderPanel();
    const form = $('#prov-form');
    if (form) editing.snapshot = formSnapshot(form);
  }

  async function closeForm(force) {
    const form = $('#prov-form');
    if (!force && form && editing && editing.snapshot && formSnapshot(form) !== editing.snapshot) {
      const ok = await AIWB.dom.confirmDialog({
        title: t('form.discardTitle'),
        message: t('form.unsaved'),
        okText: t('form.discard'),
        danger: true
      });
      if (!ok) return false;
    }
    editing = null;
    renderPanel();
    return true;
  }

  function testErrorInfo(e, provider) {
    const kind = e && e.kind ? e.kind : 'unknown';
    return {
      ok: false,
      kind,
      status: e && e.status,
      detail: util.maskSecrets((e && e.detail) || '', [provider.key]),
      local: util.isLocalUrl(provider.baseUrl)
    };
  }

  async function runTest(provider) {
    try {
      const r = await client.testConnection({
        provider,
        online: () => !(root.navigator && root.navigator.onLine === false),
        isCspBlocked: app().isCspBlocked
      });
      return r;
    } catch (e) {
      return testErrorInfo(e, provider);
    }
  }

  act('prov-new-from-tpl', () => {
    const sel = $('#tpl-select');
    const tpl = P.getTemplate(sel ? sel.value : 'openai-compatible') || P.TEMPLATES[0];
    const draft = S.normalizeProvider({
      name: tplName(tpl),
      type: tpl.type,
      baseUrl: tpl.baseUrl,
      models: tpl.models || [],
      maxTokensField: tpl.maxTokensField,
      anthropicVersion: tpl.anthropicVersion,
      templateId: tpl.id
    });
    startEditing(null, draft);
  });
  act('prov-edit', async (el) => {
    if (editing && !(await closeForm(false))) return;
    const p = app().providerById(el.getAttribute('data-id'));
    if (p) startEditing(p.id, util.clone(p));
  });
  act('prov-cancel', () => closeForm(false));
  act('prov-save', (form) => {
    const r = readProviderForm(form);
    if (r.errors.length) {
      toast(r.errors[0], 'error');
      return;
    }
    const s = app().state.settings;
    const idx = s.providers.findIndex((p) => p.id === r.provider.id);
    if (idx === -1) s.providers.push(r.provider);
    else s.providers[idx] = r.provider;
    app().saveSettings();
    testResults.delete(r.provider.id);
    editing = null;
    toast(t('prov.saved'), 'success');
    app().renderAll();
  });
  AIWB.onChange('prov-form-type', (el) => {
    const form = el.closest('form');
    applyTypeVisibility(form);
    updateUrlHint(form);
  });
  AIWB.onInput('prov-form-url', (el) => updateUrlHint(el.closest('form')));
  act('prov-key-toggle', (el) => {
    const input = $('#prov-key');
    if (!input) return;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    el.setAttribute('aria-pressed', String(show));
    el.setAttribute('aria-label', t(show ? 'form.keyHide' : 'form.keyShow'));
    el.setAttribute('title', t(show ? 'form.keyHide' : 'form.keyShow'));
    el.innerHTML = icon(show ? 'eyeOff' : 'eye');
  });
  act('prov-header-add', () => {
    const rows = $('#header-rows');
    if (!rows) return;
    if (rows.children.length >= 20) return;
    rows.insertAdjacentHTML('beforeend', headerRowHtml({ name: '', value: '' }, rows.children.length));
    const last = rows.lastElementChild.querySelector('input');
    if (last) last.focus();
  });
  act('prov-header-remove', (el) => {
    const row = el.closest('.header-row');
    if (row) row.remove();
  });
  act('prov-fetch-models', async (el) => {
    const form = $('#prov-form');
    if (!form) return;
    const r = readProviderForm(form);
    const status = $('#fetch-status');
    const out = $('#fetch-result');
    if (P.normalizeBaseUrl(r.provider.type, r.provider.baseUrl).error) {
      status.textContent = t('form.err.baseUrl.empty');
      return;
    }
    await AIWB.dom.busy(el, async () => {
      status.innerHTML = '<span class="spinner spinner-sm" aria-hidden="true"></span>' + esc(t('form.fetching'));
      out.innerHTML = '';
      try {
        const list = await client.fetchModels({
          provider: r.provider,
          online: () => !(root.navigator && root.navigator.onLine === false),
          isCspBlocked: app().isCspBlocked
        });
        if (!list.length) {
          status.textContent = t('form.fetchedNone');
          return;
        }
        status.textContent = t('form.fetchedCount', { n: list.length });
        const current = new Set(S.normalizeProvider({ models: form.elements.models.value }).models);
        out.innerHTML =
          '<div class="fetched card"><p class="field-label">' +
          esc(t('form.fetchedPick')) +
          '</p><div class="fetched-list">' +
          list
            .map(
              (m) =>
                '<label class="check"><input type="checkbox" name="fetched" value="' +
                esc(m) +
                '"' +
                (current.has(m) ? ' checked' : '') +
                '><span class="mono">' +
                esc(m) +
                '</span></label>'
            )
            .join('') +
          '</div><div class="fetched-actions"><button type="button" class="btn btn-sm btn-ghost" data-action="prov-fetched-all">' +
          esc(t('form.selectAll')) +
          '</button><button type="button" class="btn btn-sm btn-primary" data-action="prov-fetched-add">' +
          esc(t('form.addPicked')) +
          '</button></div></div>';
      } catch (e) {
        const info = testErrorInfo(e, r.provider);
        status.innerHTML = testResultHtml(info);
      }
    });
  });
  act('prov-fetched-all', () => {
    const boxes = $$('#fetch-result input[name="fetched"]');
    const all = boxes.every((b) => b.checked);
    boxes.forEach((b) => (b.checked = !all));
  });
  act('prov-fetched-add', () => {
    const form = $('#prov-form');
    if (!form) return;
    const picked = $$('#fetch-result input[name="fetched"]')
      .filter((b) => b.checked)
      .map((b) => b.value);
    const current = S.normalizeProvider({ models: form.elements.models.value }).models;
    const merged = Array.from(new Set(current.concat(picked)));
    form.elements.models.value = merged.join('\n');
    toast(t('form.modelsAdded', { n: merged.length }), 'success');
  });
  act('prov-form-test', async (el) => {
    const form = $('#prov-form');
    if (!form) return;
    const r = readProviderForm(form);
    const out = $('#form-test');
    if (r.errors.length) {
      out.innerHTML = '<span class="test-res is-err">' + icon('alert') + esc(r.errors[0]) + '</span>';
      return;
    }
    await AIWB.dom.busy(el, async () => {
      out.innerHTML = testResultHtml({ loading: true });
      out.innerHTML = testResultHtml(await runTest(r.provider));
    });
  });
  act('prov-test', async (el) => {
    const p = app().providerById(el.getAttribute('data-id'));
    if (!p) return;
    await AIWB.dom.busy(el, async () => {
      testResults.set(p.id, { loading: true });
      const box = el.closest('.prov-card').querySelector('.prov-test');
      if (box) box.innerHTML = testResultHtml({ loading: true });
      const r = await runTest(p);
      testResults.set(p.id, r);
      const card = document.querySelector(
        '.prov-card[data-prov="' + (root.CSS && root.CSS.escape ? root.CSS.escape(p.id) : p.id) + '"] .prov-test'
      );
      if (card) card.innerHTML = testResultHtml(r);
    });
  });
  act('prov-delete', async (el) => {
    const p = app().providerById(el.getAttribute('data-id'));
    if (!p) return;
    const ok = await AIWB.dom.confirmDialog({
      title: t('prov.deleteTitle'),
      message: t('prov.deleteConfirm', { name: p.name }),
      okText: t('prov.delete'),
      danger: true
    });
    if (!ok) return;
    const s = app().state.settings;
    s.providers = s.providers.filter((x) => x.id !== p.id);
    app().saveSettings();
    testResults.delete(p.id);
    toast(t('prov.deleted'), 'success');
    app().renderAll();
  });
  AIWB.onChange('prov-toggle', (el) => {
    const p = app().providerById(el.getAttribute('data-id'));
    if (!p) return;
    p.enabled = el.checked;
    app().saveSettings();
    app().renderAll();
  });
  act('prov-clear-keys', async () => {
    const ok = await AIWB.dom.confirmDialog({
      title: t('prov.clearKeysTitle'),
      message: t('prov.clearKeysConfirm'),
      okText: t('prov.clearKeys'),
      danger: true
    });
    if (!ok) return;
    app().state.settings.providers.forEach((p) => {
      delete p.key;
      p.headers.forEach((h) => {
        if (P.isSensitiveHeader(h.name)) h.value = '';
      });
    });
    AIWB.persist.clearSecrets();
    app().saveSettings();
    toast(t('prov.keysCleared'), 'success');
    renderPanel();
  });
  act('prov-export-config', () => {
    const cfg = S.buildConfigExport(app().state.settings);
    AIWB.dom.download('ai-chat-workbench-config.json', JSON.stringify(cfg, null, 2) + '\n', 'application/json');
    toast(t('prov.configExported'), 'success');
  });
  act('prov-import-config', async (el) => {
    await AIWB.dom.busy(el, async () => {
      const file = await AIWB.dom.pickFile('.json,application/json');
      if (!file) return;
      let text;
      try {
        text = await AIWB.dom.readFileText(file, MAX_CONFIG_BYTES);
      } catch (e) {
        toast(t('prov.importFailed', { reason: t('fileErr.' + (e.code || 'read'), { mb: 2 }) }), 'error');
        return;
      }
      const parsed = util.safeJsonParse(text);
      if (!parsed.ok) {
        toast(t('prov.importFailed', { reason: t('fileErr.parse') }), 'error');
        return;
      }
      const cfg = S.parseConfigFile(parsed.value);
      if (!cfg.ok) {
        toast(t('prov.importFailed', { reason: t('configErr.' + cfg.errors[0]) }), 'error');
        return;
      }
      const withKeys = cfg.providers.filter((p) => p.key).length;
      const ok = await AIWB.dom.confirmDialog({
        title: t('prov.importConfig'),
        message: t('prov.importConfirm', { n: cfg.providers.length, p: cfg.presets.length, k: withKeys }),
        okText: t('prov.importOk')
      });
      if (!ok) return;
      const s = app().state.settings;
      cfg.providers.forEach((p) => s.providers.push(p));
      cfg.presets.forEach((p) => s.presets.push(p));
      if (cfg.ui && cfg.ui.title) s.ui.title = cfg.ui.title;
      if (cfg.defaults) Object.assign(s.defaults, cfg.defaults);
      app().saveSettings();
      toast(t('prov.imported', { n: cfg.providers.length, p: cfg.presets.length }), 'success');
      app().renderAll();
    });
  });

  /* ---------- 提示词预设 ---------- */

  function presetFormHtml(p, isNew) {
    return (
      '<form class="preset-form card" id="preset-form" data-submit="preset-save" novalidate><h3>' +
      esc(t(isNew ? 'preset.new' : 'preset.editTitle')) +
      '</h3><label class="field"><span class="field-label">' +
      esc(t('preset.name')) +
      '</span><input class="input" name="name" maxlength="60" value="' +
      esc(p.name) +
      '" required></label><label class="field"><span class="field-label">' +
      esc(t('preset.content')) +
      '</span><textarea class="input" name="content" rows="6" maxlength="20000">' +
      esc(p.content) +
      '</textarea></label><div class="form-actions"><span class="spacer"></span><button type="button" class="btn btn-ghost" data-action="preset-cancel">' +
      esc(t('form.cancel')) +
      '</button><button type="submit" class="btn btn-primary">' +
      icon('check') +
      '<span>' +
      esc(t('form.save')) +
      '</span></button></div></form>'
    );
  }

  function presetsHtml() {
    const list = app().state.settings.presets;
    let html = '';
    if (editingPreset && editingPreset.id === null) html += presetFormHtml(editingPreset.draft, true);
    list.forEach((p) => {
      if (editingPreset && editingPreset.id === p.id) {
        html += presetFormHtml(editingPreset.draft, false);
        return;
      }
      html +=
        '<article class="preset-card card"><div class="preset-main"><div class="prov-title"><h3>' +
        esc(app().presetName(p)) +
        '</h3>' +
        (p.builtin ? '<span class="tag">' + esc(t('preset.builtin')) + '</span>' : '') +
        '</div><p class="preset-text">' +
        esc(app().presetContent(p)) +
        '</p></div><div class="prov-actions"><button type="button" class="btn btn-sm" data-action="preset-edit" data-id="' +
        esc(p.id) +
        '">' +
        icon('edit') +
        '<span>' +
        esc(t('preset.edit')) +
        '</span></button><button type="button" class="btn btn-sm btn-ghost is-danger-text" data-action="preset-delete" data-id="' +
        esc(p.id) +
        '">' +
        icon('trash') +
        '<span>' +
        esc(t('preset.delete')) +
        '</span></button></div></article>';
    });
    if (!list.length && !editingPreset)
      html = '<div class="empty-card card">' + icon('book') + '<p>' + esc(t('preset.empty')) + '</p></div>';
    return (
      '<div class="panel"><h2 class="panel-title">' +
      esc(t('settings.tab.presets')) +
      '</h2><p class="muted">' +
      esc(t('preset.intro')) +
      '</p><div class="toolbar"><button type="button" class="btn btn-primary" data-action="preset-new">' +
      icon('plus') +
      '<span>' +
      esc(t('preset.new')) +
      '</span></button><button type="button" class="btn btn-ghost" data-action="preset-restore">' +
      icon('refresh') +
      '<span>' +
      esc(t('preset.restore')) +
      '</span></button></div><div class="preset-list">' +
      html +
      '</div></div>'
    );
  }

  function focusPresetForm() {
    const form = $('#preset-form');
    if (form) {
      form.querySelector('input').focus();
      form.scrollIntoView({ block: 'nearest' });
    }
  }

  act('preset-new', () => {
    editingPreset = { id: null, draft: { id: util.uid('preset'), builtin: '', name: '', content: '' } };
    renderPanel();
    focusPresetForm();
  });
  act('preset-edit', (el) => {
    const p = app().presetById(el.getAttribute('data-id'));
    if (!p) return;
    editingPreset = {
      id: p.id,
      draft: { id: p.id, builtin: p.builtin, name: app().presetName(p), content: app().presetContent(p) }
    };
    renderPanel();
    focusPresetForm();
  });
  act('preset-cancel', () => {
    editingPreset = null;
    renderPanel();
  });
  act('preset-save', (form) => {
    const name = form.elements.name.value.trim();
    if (!name) {
      toast(t('preset.err.name'), 'error');
      return;
    }
    const content = form.elements.content.value;
    const s = app().state.settings;
    const draft = editingPreset.draft;
    const next = { id: draft.id, builtin: draft.builtin, name, content };
    // 内置预设没改动时保持「跟随语言包」
    if (
      draft.builtin &&
      name === t('preset.' + draft.builtin + '.name') &&
      content === t('preset.' + draft.builtin + '.content')
    ) {
      next.name = '';
      next.content = '';
    }
    const idx = s.presets.findIndex((p) => p.id === draft.id);
    if (idx === -1) s.presets.push(next);
    else s.presets[idx] = next;
    app().saveSettings();
    editingPreset = null;
    toast(t('preset.saved'), 'success');
    renderPanel();
  });
  act('preset-delete', async (el) => {
    const p = app().presetById(el.getAttribute('data-id'));
    if (!p) return;
    const ok = await AIWB.dom.confirmDialog({
      title: t('preset.deleteTitle'),
      message: t('preset.deleteConfirm', { name: app().presetName(p) }),
      okText: t('preset.delete'),
      danger: true
    });
    if (!ok) return;
    const s = app().state.settings;
    s.presets = s.presets.filter((x) => x.id !== p.id);
    app().saveSettings();
    renderPanel();
  });
  act('preset-restore', async () => {
    const ok = await AIWB.dom.confirmDialog({
      title: t('preset.restore'),
      message: t('preset.restoreConfirm'),
      okText: t('preset.restore')
    });
    if (!ok) return;
    const s = app().state.settings;
    S.defaultPresets().forEach((def) => {
      const existing = s.presets.find((p) => p.builtin === def.builtin);
      if (existing) {
        existing.name = '';
        existing.content = '';
      } else s.presets.push(def);
    });
    app().saveSettings();
    toast(t('preset.restored'), 'success');
    renderPanel();
  });

  /* ---------- 通用 ---------- */

  function generalHtml() {
    const st = app().state;
    const s = st.settings;
    const opt = (v, label, cur) =>
      '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>';
    const shortcuts = [
      ['Enter', t('about.sc.send')],
      ['Shift + Enter', t('about.sc.newline')],
      ['Ctrl / ⌘ + K', t('about.sc.search')],
      ['Esc', t('about.sc.stop')]
    ];
    return (
      '<div class="panel"><h2 class="panel-title">' +
      esc(t('settings.tab.general')) +
      '</h2><div class="card form-card"><div class="field-grid"><label class="field"><span class="field-label">' +
      esc(t('gen.theme')) +
      '</span><select class="input" data-change="gen-theme">' +
      opt('system', t('gen.themeSystem'), st.prefs.theme) +
      opt('light', t('gen.themeLight'), st.prefs.theme) +
      opt('dark', t('gen.themeDark'), st.prefs.theme) +
      '</select></label><label class="field"><span class="field-label">' +
      esc(t('gen.lang')) +
      '</span><select class="input" data-change="gen-lang">' +
      opt('zh-CN', '简体中文', st.prefs.lang) +
      opt('en', 'English', st.prefs.lang) +
      '</select></label></div><label class="field"><span class="field-label">' +
      esc(t('gen.title')) +
      '</span><input class="input" maxlength="40" data-change="gen-title" value="' +
      esc(s.ui.title) +
      '" placeholder="' +
      esc(t('app.title')) +
      '"><span class="field-hint">' +
      esc(t('gen.titleHint')) +
      '</span></label><div class="field-grid"><label class="field"><span class="field-label">' +
      esc(t('gen.defaultModel')) +
      '</span><select class="input" data-change="gen-default-model"><option value=""' +
      (!s.defaults.modelKey ? ' selected' : '') +
      '>' +
      esc(t('gen.defaultModelAuto')) +
      '</option>' +
      (s.defaults.modelKey
        ? app().modelOptionsHtml(s.defaults.modelKey)
        : app()
            .modelOptionsHtml('')
            .replace(/ selected/g, '')) +
      '</select></label><label class="field"><span class="field-label">' +
      esc(t('gen.defaultPreset')) +
      '</span><select class="input" data-change="gen-default-preset">' +
      app().presetOptionsHtml(s.defaults.presetId, false) +
      '</select></label></div><div class="field-grid"><label class="field"><span class="field-label">' +
      esc(t('gen.contextLimit')) +
      '</span><input class="input" type="number" min="0" max="500" step="1" data-change="gen-context" value="' +
      esc(s.defaults.contextLimit) +
      '"></label><label class="field"><span class="field-label">' +
      esc(t('gen.contextTokenLimit')) +
      '</span><input class="input" type="number" min="0" step="100" data-change="gen-context-tokens" value="' +
      esc(s.defaults.contextTokenLimit) +
      '"></label></div><label class="check"><input type="checkbox" data-change="gen-show-demo"' +
      (s.ui.showDemoModels ? ' checked' : '') +
      '><span>' +
      esc(t('gen.showDemo')) +
      '</span></label></div><h3 class="sub-title">' +
      esc(t('gen.shortcuts')) +
      '</h3><div class="card"><table class="kv-table"><tbody>' +
      shortcuts.map((r) => '<tr><td><kbd>' + esc(r[0]) + '</kbd></td><td>' + esc(r[1]) + '</td></tr>').join('') +
      '</tbody></table></div></div>'
    );
  }

  function saved() {
    toast(t('gen.saved'), 'success');
  }

  AIWB.onChange('gen-theme', (el) => {
    app().state.prefs.theme = ['system', 'light', 'dark'].includes(el.value) ? el.value : 'system';
    app().savePrefs();
    app().applyTheme();
    app().renderHeader();
    saved();
  });
  AIWB.onChange('gen-lang', (el) => app().setLang(el.value));
  AIWB.onChange('gen-title', (el) => {
    app().state.settings.ui.title = el.value.trim().slice(0, 40);
    app().saveSettings();
    app().renderHeader();
    saved();
  });
  AIWB.onChange('gen-default-model', (el) => {
    app().state.settings.defaults.modelKey = el.value;
    app().saveSettings();
    saved();
  });
  AIWB.onChange('gen-default-preset', (el) => {
    app().state.settings.defaults.presetId = el.value;
    app().saveSettings();
    saved();
  });
  AIWB.onChange('gen-context', (el) => {
    app().state.settings.defaults.contextLimit = AIWB.chatParts.intField(el.value, 0, 500, 20);
    el.value = app().state.settings.defaults.contextLimit;
    app().saveSettings();
    saved();
  });
  AIWB.onChange('gen-context-tokens', (el) => {
    app().state.settings.defaults.contextTokenLimit = AIWB.chatParts.intField(el.value, 0, 2000000, 0);
    el.value = app().state.settings.defaults.contextTokenLimit;
    app().saveSettings();
    saved();
  });
  AIWB.onChange('gen-show-demo', (el) => {
    app().state.settings.ui.showDemoModels = el.checked;
    app().saveSettings();
    saved();
  });

  /* ---------- 数据 ---------- */

  function dataHtml() {
    const st = app().state;
    const convs = Array.from(st.conversations.values()).filter((c) => c.messages.length).length;
    return (
      '<div class="panel"><h2 class="panel-title">' +
      esc(t('settings.tab.data')) +
      '</h2><div class="card"><h3 class="card-title">' +
      icon('database') +
      esc(t('data.storage')) +
      '</h3><table class="kv-table"><tbody><tr><td>' +
      esc(t('data.mode')) +
      '</td><td>' +
      esc(t('data.mode.' + st.storageMode)) +
      '</td></tr><tr><td>' +
      esc(t('data.usageLabel')) +
      '</td><td id="storage-usage">' +
      esc(t('common.loading')) +
      '</td></tr><tr><td>' +
      esc(t('data.countsLabel')) +
      '</td><td>' +
      esc(t('data.counts', { c: convs, m: st.compares.size, p: st.settings.providers.length })) +
      '</td></tr></tbody></table>' +
      (st.corrupt
        ? '<p class="field-warn is-static">' + icon('alert') + esc(t('data.corrupt', { n: st.corrupt })) + '</p>'
        : '') +
      '</div><div class="card"><h3 class="card-title">' +
      icon('download') +
      esc(t('data.backup')) +
      '</h3><p class="muted">' +
      esc(t('data.backupDesc')) +
      '</p><label class="check"><input type="checkbox" id="include-keys"><span>' +
      esc(t('data.includeKeys')) +
      '</span></label><div class="toolbar"><button type="button" class="btn btn-primary" data-action="data-export">' +
      icon('download') +
      '<span>' +
      esc(t('data.export')) +
      '</span></button><button type="button" class="btn" data-action="data-import">' +
      icon('upload') +
      '<span>' +
      esc(t('data.import')) +
      '</span></button></div></div><div class="card card-danger"><h3 class="card-title">' +
      icon('alert') +
      esc(t('data.danger')) +
      '</h3><p class="muted">' +
      esc(t('data.clearDesc')) +
      '</p><div class="toolbar"><button type="button" class="btn btn-danger" data-action="data-clear">' +
      icon('trash') +
      '<span>' +
      esc(t('data.clear')) +
      '</span></button></div></div></div>'
    );
  }

  async function fillStorageInfo() {
    const est = await AIWB.persist.estimate();
    const cell = $('#storage-usage');
    if (!cell) return;
    cell.textContent =
      est && typeof est.usage === 'number'
        ? t('data.usage', { used: util.formatBytes(est.usage), quota: util.formatBytes(est.quota) })
        : t('data.usageUnknown');
  }

  act('data-export', async (el) => {
    const st = app().state;
    const includeKeys = !!($('#include-keys') && $('#include-keys').checked);
    if (includeKeys) {
      const ok = await AIWB.dom.confirmDialog({
        title: t('data.includeKeysConfirmTitle'),
        message: t('data.includeKeysConfirm'),
        okText: t('data.includeKeysOk'),
        danger: true
      });
      if (!ok) return;
    }
    await AIWB.dom.busy(el, async () => {
      await AIWB.persist.flush();
      const backup = S.buildBackup({
        settings: st.settings,
        prefs: st.prefs,
        conversations: Array.from(st.conversations.values()).filter((c) => c.messages.length),
        compares: Array.from(st.compares.values()),
        includeKeys,
        appVersion: app().VERSION
      });
      const file = core.exporter.safeFileName('ai-chat-workbench-backup', 'json');
      AIWB.dom.download(file, JSON.stringify(backup, null, 2) + '\n', 'application/json');
      toast(t(backup.includesKeys ? 'data.exportedWithKeys' : 'data.exported', { file }), 'success');
    });
  });

  act('data-import', async (el) => {
    await AIWB.dom.busy(el, async () => {
      const file = await AIWB.dom.pickFile('.json,application/json');
      if (!file) return;
      let text;
      try {
        text = await AIWB.dom.readFileText(file, MAX_BACKUP_BYTES);
      } catch (e) {
        toast(t('data.importFailed', { reason: t('fileErr.' + (e.code || 'read'), { mb: 100 }) }), 'error');
        return;
      }
      const parsed = util.safeJsonParse(text);
      if (!parsed.ok) {
        toast(t('data.importFailed', { reason: t('fileErr.parse') }), 'error');
        return;
      }
      const v = S.validateBackup(parsed.value);
      if (!v.ok) {
        toast(t('data.importFailed', { reason: t('backupErr.' + v.errors[0]) }), 'error');
        return;
      }
      const skipped = v.warnings
        .filter((w) => /^skipped/.test(w))
        .reduce((n, w) => n + Number(w.split(':')[1] || 0), 0);
      const r = await AIWB.dom.openDialog({
        title: t('data.importTitle'),
        bodyHtml:
          '<p class="dialog-text">' +
          esc(
            t('data.importSummary', {
              c: v.summary.conversations,
              m: v.summary.compares,
              p: v.summary.providers,
              s: v.summary.presets,
              keys: t(v.summary.includesKeys ? 'data.importHasKeys' : 'data.importNoKeys')
            })
          ) +
          '</p>' +
          (skipped
            ? '<p class="field-warn is-static">' +
              icon('alert') +
              esc(t('data.importWarnSkipped', { n: skipped })) +
              '</p>'
            : '') +
          '<fieldset class="field radios"><legend class="field-label">' +
          esc(t('data.importMode')) +
          '</legend><label class="radio"><input type="radio" name="mode" value="merge" checked><span><strong>' +
          esc(t('data.importMerge')) +
          '</strong> ' +
          esc(t('data.importMergeDesc')) +
          '</span></label><label class="radio"><input type="radio" name="mode" value="replace"><span><strong>' +
          esc(t('data.importReplace')) +
          '</strong> ' +
          esc(t('data.importReplaceDesc')) +
          '</span></label></fieldset>',
        buttons: [
          { value: 'cancel', label: t('common.cancel') },
          { value: 'import', label: t('data.importOk'), kind: 'primary' }
        ]
      });
      if (r.value !== 'import') return;
      const mode = r.fields.mode === 'replace' ? 'replace' : 'merge';
      if (mode === 'replace') {
        const ok = await AIWB.dom.confirmDialog({
          title: t('data.importReplace'),
          message: t('data.importReplaceConfirm'),
          okText: t('data.importReplace'),
          danger: true
        });
        if (!ok) return;
      }
      await applyImport(v.data, mode);
    });
  });

  async function applyImport(data, mode) {
    const st = app().state;
    AIWB.runner.stopPrefix('');
    const split = S.splitSecrets(st.settings);
    const current = {
      settings: split.settings,
      secrets: split.secrets,
      conversations: Array.from(st.conversations.values()).filter((c) => c.messages.length),
      compares: Array.from(st.compares.values()),
      prefs: st.prefs
    };
    const merged = S.mergeImport(current, data, mode);
    st.settings = S.mergeSecrets(merged.settings, merged.secrets);
    st.conversations = new Map(merged.conversations.map((c) => [c.id, c]));
    st.compares = new Map(merged.compares.map((c) => [c.id, c]));
    if (mode === 'replace') {
      st.prefs = S.normalizePrefs(Object.assign({}, merged.prefs));
      await AIWB.persist.replaceAll(merged.conversations, merged.compares);
    } else {
      // 只写新增和被更新的记录；比本机旧的备份记录不能写进存储，否则刷新后会覆盖本机较新的版本
      await AIWB.persist.putMany(merged.changed.conversations, merged.changed.compares);
    }
    app().saveSettings();
    app().savePrefs();
    const recent = merged.conversations.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0];
    st.activeConvId = recent ? recent.id : null;
    st.activeCmpId = null;
    editing = null;
    editingPreset = null;
    AIWB.i18n.setLang(st.prefs.lang);
    app().applyTheme();
    AIWB.i18n.apply(document);
    const s = merged.stats;
    toast(
      t('data.imported', { a: s.conversationsAdded + s.comparesAdded, u: s.conversationsUpdated + s.comparesUpdated }),
      'success'
    );
    app().renderAll();
  }

  act('data-clear', async (el) => {
    const ok1 = await AIWB.dom.confirmDialog({
      title: t('data.clearTitle'),
      message: t('data.clearConfirm'),
      okText: t('data.clear'),
      danger: true
    });
    if (!ok1) return;
    const ok2 = await AIWB.dom.confirmDialog({
      title: t('data.clearTitle'),
      message: t('data.clearConfirm2'),
      okText: t('data.clear'),
      danger: true
    });
    if (!ok2) return;
    await AIWB.dom.busy(el, async () => {
      AIWB.runner.stopPrefix('');
      await AIWB.persist.clearAll();
      const st = app().state;
      st.settings = S.defaultSettings();
      st.prefs = Object.assign(S.defaultPrefs(), { lang: st.prefs.lang });
      st.conversations = new Map();
      st.compares = new Map();
      st.activeConvId = null;
      st.activeCmpId = null;
      st.corrupt = 0;
      st.settingsWarning = null;
      st.storageWarning = null;
      editing = null;
      editingPreset = null;
      testResults.clear();
      app().applyTheme();
      toast(t('data.cleared'), 'success');
      app().renderAll();
    });
  });

  /* ---------- 关于 ---------- */

  function aboutHtml() {
    const sec = (title, iconName, items) =>
      '<div class="card"><h3 class="card-title">' +
      icon(iconName) +
      esc(title) +
      '</h3><ul class="about-list">' +
      items.map((i) => '<li>' + esc(i) + '</li>').join('') +
      '</ul></div>';
    return (
      '<div class="panel"><h2 class="panel-title">' +
      esc(t('settings.tab.about')) +
      '</h2><div class="card about-hero"><span class="about-logo" aria-hidden="true">' +
      icon('sparkle') +
      '</span><div><h3>' +
      esc(app().appTitle()) +
      '</h3><p class="muted">' +
      esc(t('about.desc')) +
      '</p><p class="muted">' +
      esc(t('about.version', { v: app().VERSION })) +
      '</p></div></div>' +
      sec(t('about.compliance'), 'shield', [t('about.compliance1'), t('about.compliance2')]) +
      sec(t('about.privacy'), 'key', [
        t('about.privacy1'),
        t('about.privacy2'),
        t('about.privacy3'),
        t('about.privacy4')
      ]) +
      sec(t('about.cors'), 'plug', [t('about.cors1'), t('about.cors2'), t('about.cors3')]) +
      '<div class="card"><p class="muted">' +
      esc(t('about.license')) +
      '</p><p class="muted">' +
      esc(t('about.docs')) +
      '</p></div></div>'
    );
  }

  /* ---------- 导航 ---------- */

  act('settings-tab', async (el) => {
    const tab = el.getAttribute('data-tab');
    if (editing && !(await closeForm(false))) return;
    editingPreset = null;
    app().state.settingsTab = TABS.some((x) => x.id === tab) ? tab : 'providers';
    render($('#main'));
    app().renderBanners();
    const active = $('.settings-tab.is-active');
    if (active) active.focus();
  });
  act('settings-back', async () => {
    if (editing && !(await closeForm(false))) return;
    editingPreset = null;
    app().setView(app().state.prefs.sidebarTab === 'compares' ? 'compare' : 'chat');
  });

  AIWB.views.settings = { render };
})(typeof self !== 'undefined' ? self : this);
