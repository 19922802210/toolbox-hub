/* 品牌设计生成器 · 一键生成弹窗：品牌名 + 行业 + 风格关键词 + 种子 → 6 个候选方案（纯本地规则，不联网、不调用 AI） */
(function (root) {
  'use strict';

  const BS = root.BrandStudio;
  const UI = BS.UI;
  const { Generator, Svg, Doc, Fonts } = BS;
  const { $, html, icon, setHtml, svgDataUrl } = UI.dom;

  let App;
  let t;
  const st = {
    name: '',
    slogan: '',
    industry: 'general',
    styles: [],
    extra: '',
    seed: 1,
    results: null,
    error: null,
    busy: false
  };

  function init(app) {
    App = app;
    t = app.t;
    App.registerActions({
      'open-generate': () => open(),
      'gen-style': (el) => {
        readForm();
        const id = el.dataset.style;
        st.styles = st.styles.includes(id) ? st.styles.filter((x) => x !== id) : st.styles.concat(id);
        renderForm();
      },
      'gen-run': () => run(false),
      'gen-more': () => run(true),
      'gen-dice': () => {
        readForm();
        st.seed = 1 + Math.floor(Math.random() * 99999);
        renderForm();
      },
      'gen-use': (el) => use(Number(el.dataset.index))
    });
  }

  function readForm() {
    const v = (id) => {
      const el = $('#' + id);
      return el ? el.value : '';
    };
    if (!$('#genName')) return;
    st.name = v('genName').trim().slice(0, Doc.LIMITS.maxText);
    st.slogan = v('genSlogan').trim().slice(0, Doc.LIMITS.maxText);
    st.industry = v('genIndustry') || 'general';
    st.extra = v('genExtra').slice(0, 120);
    const seed = Number(v('genSeed'));
    st.seed = Number.isFinite(seed) && seed >= 0 ? Math.floor(seed) : 1;
  }

  function open() {
    if (!st.name) st.name = Doc.brandName(App.doc()) || App.state.project.name || '';
    UI.dialogs.open({
      id: 'generate',
      size: 'xl',
      title: t('gen.title'),
      subtitle: t('gen.subtitle'),
      body: html`<div class="gen-layout">
        <div id="genForm"></div>
        <div id="genResults"></div>
      </div>`,
      initialFocus: '#genName'
    });
    renderForm();
    renderResults();
  }

  function renderForm() {
    const host = $('#genForm');
    if (!host) return;
    const lang = App.state.lang;
    setHtml(
      host,
      html`<div class="form-stack">
        <label class="field"
          ><span>${t('gen.name')} *</span
          ><input
            id="genName"
            class="input"
            maxlength="${Doc.LIMITS.maxText}"
            value="${st.name}"
            placeholder="${t('gen.namePh')}"
            required
        /></label>
        <label class="field"
          ><span>${t('gen.slogan')}</span
          ><input
            id="genSlogan"
            class="input"
            maxlength="${Doc.LIMITS.maxText}"
            value="${st.slogan}"
            placeholder="${t('gen.sloganPh')}"
        /></label>
        <label class="field"
          ><span>${t('gen.industry')}</span
          ><select id="genIndustry" class="select">
            ${Generator.INDUSTRIES.map((x) => html`<option value="${x.id}" ${x.id === st.industry ? 'selected' : ''}>${lang === 'en' ? x.en : x.zh}</option>`)}
          </select></label
        >
        <div class="field">
          <span>${t('gen.styles')}</span>
          <div class="chips" role="group" aria-label="${t('gen.styles')}">
            ${Generator.STYLES.map((s) => html`<button type="button" class="chip" data-action="gen-style" data-style="${s.id}" aria-pressed="${st.styles.includes(s.id)}">${lang === 'en' ? s.en : s.zh}</button>`)}
          </div>
        </div>
        <label class="field"
          ><span>${t('gen.extra')}</span
          ><input id="genExtra" class="input" maxlength="120" value="${st.extra}" placeholder="${t('gen.extraPh')}"
        /></label>
        <div class="field">
          <span>${t('gen.seed')}</span>
          <div class="color-field">
            <input
              id="genSeed"
              class="input mono"
              type="number"
              min="0"
              step="1"
              value="${st.seed}"
              aria-label="${t('gen.seed')}"
            /><button
              type="button"
              class="icon-btn bordered"
              data-action="gen-dice"
              aria-label="${t('gen.randomSeed')}"
              title="${t('gen.randomSeed')}"
            >
              ${icon('dice')}
            </button>
          </div>
          <span class="muted">${t('gen.seedHint')}</span>
        </div>
        <div class="btn-row">
          <button type="button" class="btn primary lg" data-action="gen-run">
            ${icon('sparkles', 'sm')}${t('gen.run')}</button
          >${st.results ? html`<button type="button" class="btn lg" data-action="gen-more">${icon('refresh', 'sm')}${t('gen.more')}</button>` : ''}
        </div>
        <p class="muted m0">${t('gen.localNote')}</p>
      </div>`
    );
  }

  function summary(c) {
    const lang = App.state.lang;
    const ic = BS.Icons.get(c.icon);
    const fam = Fonts.getFamily(c.font);
    return [
      t('layout.' + c.layout),
      ic ? (lang === 'en' ? ic.en : ic.zh) : '',
      lang === 'en' ? fam.en : fam.zh,
      t('scheme.' + c.scheme)
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function renderResults() {
    const host = $('#genResults');
    if (!host) return;
    if (st.busy) {
      setHtml(
        host,
        html`<div class="gen-results">
          ${[0, 1, 2, 3, 4, 5].map(
            () =>
              html`<div class="gen-card">
                <div class="thumb skeleton"></div>
                <div class="info"><span class="skeleton">&nbsp;</span></div>
              </div>`
          )}
        </div>`
      );
      return;
    }
    if (st.error) {
      setHtml(
        host,
        html`<div class="state error">
          <div class="state-icon">${icon('warning')}</div>
          <h3>${t('gen.errorTitle')}</h3>
          <p class="m0">${st.error}</p>
          <button type="button" class="btn" data-action="gen-run">${icon('refresh', 'sm')}${t('common.retry')}</button>
        </div>`
      );
      return;
    }
    if (!st.results) {
      setHtml(
        host,
        html`<div class="state">
          <div class="state-icon">${icon('sparkles')}</div>
          <h3>${t('gen.emptyTitle')}</h3>
          <p class="m0">${t('gen.emptyBody')}</p>
        </div>`
      );
      return;
    }
    setHtml(
      host,
      html`<div class="gen-results">
          ${st.results.map(
            (c, i) =>
              html`<article class="gen-card">
                <div class="thumb">
                  <img
                    alt="${t('gen.candidate', { n: i + 1 })}"
                    src="${svgDataUrl(Svg.toSvg(c.doc, { measure: App.measure, xmlDecl: false }))}"
                  />
                </div>
                <div class="info">
                  <span>${summary(c)}</span>
                  <span class="swatches"
                    >${c.palette.colors.map((x) => html`<i data-bg="${x.hex}" title="${x.name} ${x.hex}"></i>`)}</span
                  >
                  <button type="button" class="btn sm primary" data-action="gen-use" data-index="${i}">
                    ${t('gen.use')}
                  </button>
                </div>
              </article>`
          )}
        </div>
        <p class="muted">${t('gen.seedUsed', { seed: st.seed })}</p>`
    );
  }

  function run(next) {
    readForm();
    if (!st.name) {
      const el = $('#genName');
      if (el) {
        el.classList.add('is-invalid');
        el.focus();
      }
      App.toast(t('gen.needName'), 'error');
      return;
    }
    if (next) st.seed += 1;
    st.busy = true;
    st.error = null;
    renderForm();
    renderResults();
    // 让骨架屏先画出来，再做计算
    setTimeout(() => {
      try {
        st.results = Generator.generate({
          name: st.name,
          slogan: st.slogan,
          industry: st.industry,
          keywords: st.styles.concat(st.extra ? [st.extra] : []),
          seed: st.seed,
          lang: App.state.lang,
          measure: App.measure
        });
      } catch (e) {
        st.results = null;
        st.error = App.errorText(e);
      }
      st.busy = false;
      renderForm();
      renderResults();
    }, 30);
  }

  async function use(i) {
    const c = st.results && st.results[i];
    if (!c) return;
    UI.dialogs.close('generate');
    await App.useDesign({
      name: st.name,
      doc: BS.Util.deepClone(c.doc),
      palette: BS.Util.deepClone(c.palette),
      preset: 'custom'
    });
  }

  UI.Generate = { init, open };
})(typeof self !== 'undefined' ? self : this);
