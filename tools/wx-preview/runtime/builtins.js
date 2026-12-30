/* wx-preview 内置组件：view / text / image / button / input / scroll-view / swiper / switch ……
 * 只实现外观和常用事件。void 组件的内部结构放在宿主的子节点里（虚拟 DOM 不管它们）。 */
(function () {
  'use strict';
  const W = window.__wx;
  const B = (W.builtins = {});
  const truthy = (v) => v !== undefined && v !== null && v !== false && v !== 'false' && v !== '';

  // 在元素上派发小程序事件（wx-xxx），detail 放在 detail.detail 里
  function emit(el, name, detail, opts) {
    const o = opts || {};
    el.dispatchEvent(
      new CustomEvent('wx-' + name, {
        bubbles: !!o.bubbles,
        composed: !!o.composed,
        cancelable: true,
        detail: { detail: detail || {} }
      })
    );
  }
  W.emit = emit;

  function assetUrl(src, owner) {
    if (!src) return '';
    const s = String(src);
    if (/^(data:|https?:|blob:)/.test(s)) return s;
    if (/^(wxfile|cloud):/.test(s)) return '';
    const base = owner ? owner.def.path : '';
    return '/__mp/' + W.resolve(base, s);
  }
  W.assetUrl = assetUrl;

  const plain = [
    'view',
    'text',
    'block',
    'cover-view',
    'swiper-item',
    'movable-area',
    'movable-view',
    'root-portal',
    'list-view',
    'grid-view',
    'sticky-header',
    'sticky-section',
    'navigation-bar',
    'picker-view',
    'picker-view-column',
    'functional-page-navigator',
    'share-element',
    'keyboard-accessory'
  ];
  for (const t of plain) B[t] = {};

  /* text：decode 与 space */
  B.text = {
    update(el, p) {
      if (truthy(p['user-select']) || truthy(p.selectable)) el.setAttribute('data-select', '');
    }
  };

  /* image */
  const MODE_SIZE = {
    scaleToFill: '100% 100%',
    aspectFit: 'contain',
    aspectFill: 'cover',
    widthFix: '100% 100%',
    heightFix: '100% 100%'
  };
  B.image = {
    void: true,
    create(el) {
      const inner = document.createElement('div');
      inner.className = 'wxp-image-inner';
      inner.__wxInternal = true;
      el.appendChild(inner);
      el.__img = inner;
    },
    update(el, p, o, owner) {
      const url = assetUrl(p.src, owner);
      const mode = p.mode || 'scaleToFill';
      const inner = el.__img;
      inner.style.backgroundImage = url ? `url("${url}")` : 'none';
      inner.style.backgroundSize = MODE_SIZE[mode] || 'auto';
      inner.style.backgroundPosition = MODE_SIZE[mode]
        ? 'center'
        : mode.replace(/^(top|bottom|left|right|center)\s*/, '$1 ') || 'center';
      el.setAttribute('data-mode', mode);
      if (url && url !== el.__lastUrl) {
        el.__lastUrl = url;
        const probe = new Image();
        probe.onload = () => {
          el.__natural = { width: probe.naturalWidth, height: probe.naturalHeight };
          B.image.fit(el);
          emit(el, 'load', { width: probe.naturalWidth, height: probe.naturalHeight });
        };
        probe.onerror = () => emit(el, 'error', { errMsg: 'GET ' + url + ' 404 (Not Found)' });
        probe.src = url;
      } else B.image.fit(el);
    },
    fit(el) {
      const n = el.__natural;
      const mode = el.getAttribute('data-mode');
      if (!n || !n.width) return;
      if (mode === 'widthFix') el.style.height = (el.clientWidth * n.height) / n.width + 'px';
      if (mode === 'heightFix') el.style.width = (el.clientHeight * n.width) / n.height + 'px';
    }
  };
  B['cover-image'] = B.image;

  /* button */
  B.button = {
    create(el, p, owner) {
      el.addEventListener('wx-tap', (e) => {
        const props = el.__props || {};
        if (truthy(props.disabled)) {
          e.stopImmediatePropagation();
          return;
        }
        const openType = props['open-type'];
        if (openType) W.openType(el, openType, owner);
        const formType = props['form-type'];
        if (formType === 'submit' || formType === 'reset') W.formAction(el, formType);
      });
    },
    update(el, p) {
      for (const a of ['type', 'size']) {
        if (p[a]) el.setAttribute('data-' + a, p[a]);
        else el.removeAttribute('data-' + a);
      }
      for (const a of ['plain', 'disabled', 'loading']) {
        if (truthy(p[a])) el.setAttribute('data-' + a, '');
        else el.removeAttribute('data-' + a);
      }
    }
  };

  /* navigator */
  B.navigator = {
    create(el) {
      el.addEventListener('wx-tap', () => {
        const p = el.__props || {};
        const t = p['open-type'] || 'navigate';
        const url = p.url ? String(p.url) : '';
        const api = W.globals.wx;
        if (t === 'navigateBack') api.navigateBack({ delta: +p.delta || 1 });
        else if (t === 'switchTab') api.switchTab({ url });
        else if (t === 'redirect') api.redirectTo({ url });
        else if (t === 'reLaunch') api.reLaunch({ url });
        else if (t === 'exit') W.record('exit', {});
        else if (p.target === 'miniProgram') api.navigateToMiniProgram({ appId: p['app-id'], path: p.path });
        else api.navigateTo({ url });
      });
    }
  };

  /* input / textarea */
  function fieldCreate(el, multi) {
    const wrap = document.createElement('div');
    wrap.className = 'wxp-field';
    wrap.__wxInternal = true;
    const ph = document.createElement('div');
    ph.className = 'wxp-placeholder';
    const native = document.createElement(multi ? 'textarea' : 'input');
    native.className = 'wxp-native';
    wrap.appendChild(ph);
    wrap.appendChild(native);
    el.appendChild(wrap);
    el.__native = native;
    el.__ph = ph;
    const value = () => native.value;
    native.addEventListener('input', () => {
      const p = el.__props || {};
      el.__wxValue = value();
      el.__userValue = value();
      ph.style.display = value() ? 'none' : '';
      if (multi && truthy(p['auto-height'])) autoHeight(el);
      emit(el, 'input', { value: value(), cursor: native.selectionStart, keyCode: 0 });
    });
    native.addEventListener('focus', () => emit(el, 'focus', { value: value(), height: 0 }));
    native.addEventListener('blur', () => emit(el, 'blur', { value: value() }));
    native.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (!multi || e.ctrlKey || e.metaKey)) {
        if (!multi) e.preventDefault();
        emit(el, 'confirm', { value: value() });
      }
    });
  }
  function autoHeight(el) {
    const n = el.__native;
    n.style.height = 'auto';
    el.style.height = Math.max(n.scrollHeight, 20) + 'px';
    n.style.height = '100%';
  }
  function fieldUpdate(el, p, o, multi) {
    const n = el.__native;
    if (!multi) {
      const t =
        truthy(p.password) || p.type === 'safe-password'
          ? 'password'
          : p.type === 'number' || p.type === 'digit'
            ? 'text'
            : 'text';
      if (n.type !== t) n.type = t;
      n.inputMode = p.type === 'number' ? 'numeric' : p.type === 'digit' ? 'decimal' : '';
    }
    const v = p.value == null ? '' : String(p.value);
    // 受控：属性变化才覆盖用户输入
    if (o.value !== p.value || n.__init !== true) {
      if (n.value !== v) n.value = v;
      n.__init = true;
    }
    el.__wxValue = n.value;
    n.disabled = truthy(p.disabled);
    const max = p.maxlength === undefined ? 140 : +p.maxlength;
    if (max > 0) n.maxLength = max;
    else n.removeAttribute('maxlength');
    const ph = el.__ph;
    ph.textContent = p.placeholder == null ? '' : String(p.placeholder);
    ph.className = 'wxp-placeholder ' + (p['placeholder-class'] ? String(p['placeholder-class']) : 'input-placeholder');
    ph.setAttribute('style', p['placeholder-style'] ? W.convertCss(String(p['placeholder-style'])) : '');
    ph.style.display = n.value ? 'none' : '';
    if (multi && truthy(p['auto-height'])) {
      el.setAttribute('data-auto-height', '');
      requestAnimationFrame(() => autoHeight(el));
    }
    if ((truthy(p.focus) || truthy(p['auto-focus'])) && !o.focus && !W.shotMode) setTimeout(() => n.focus(), 0);
  }
  B.input = { void: true, create: (el) => fieldCreate(el, false), update: (el, p, o) => fieldUpdate(el, p, o, false) };
  B.textarea = { void: true, create: (el) => fieldCreate(el, true), update: (el, p, o) => fieldUpdate(el, p, o, true) };

  /* scroll-view */
  B['scroll-view'] = {
    create(el) {
      let lastTop = 0;
      let lastLeft = 0;
      el.addEventListener(
        'scroll',
        () => {
          const p = el.__props || {};
          emit(el, 'scroll', {
            scrollLeft: el.scrollLeft,
            scrollTop: el.scrollTop,
            scrollHeight: el.scrollHeight,
            scrollWidth: el.scrollWidth,
            deltaX: el.scrollLeft - lastLeft,
            deltaY: el.scrollTop - lastTop
          });
          const lower = p['lower-threshold'] === undefined ? 50 : +p['lower-threshold'];
          if (el.scrollTop > lastTop && el.scrollHeight - el.clientHeight - el.scrollTop <= lower)
            emit(el, 'scrolltolower', { direction: 'bottom' });
          if (el.scrollLeft > lastLeft && el.scrollWidth - el.clientWidth - el.scrollLeft <= lower)
            emit(el, 'scrolltolower', { direction: 'right' });
          lastTop = el.scrollTop;
          lastLeft = el.scrollLeft;
        },
        { passive: true }
      );
    },
    update(el, p, o, owner, initial) {
      el.style.overflowX = truthy(p['scroll-x']) ? 'auto' : 'hidden';
      el.style.overflowY = truthy(p['scroll-y']) ? 'auto' : 'hidden';
      if (p['scroll-top'] !== undefined && p['scroll-top'] !== o['scroll-top'])
        requestAnimationFrame(() => (el.scrollTop = +p['scroll-top'] || 0));
      if (p['scroll-left'] !== undefined && p['scroll-left'] !== o['scroll-left'])
        requestAnimationFrame(() => (el.scrollLeft = +p['scroll-left'] || 0));
      const into = p['scroll-into-view'];
      if (into && (into !== o['scroll-into-view'] || initial)) {
        requestAnimationFrame(() => {
          const root = el.getRootNode();
          const target = root.getElementById ? root.getElementById(String(into)) : null;
          if (target) {
            const behavior = truthy(p['scroll-with-animation']) && !W.shotMode ? 'smooth' : 'auto';
            const t = target.getBoundingClientRect();
            const c = el.getBoundingClientRect();
            el.scrollTo({ top: el.scrollTop + t.top - c.top, left: el.scrollLeft + t.left - c.left, behavior });
          }
        });
      }
    }
  };

  /* swiper：每个 swiper-item 平移，点状指示器挂在宿主末尾 */
  B.swiper = {
    create(el) {
      const dots = document.createElement('div');
      dots.className = 'wxp-swiper-dots';
      dots.__wxInternal = true;
      el.appendChild(dots);
      el.__dots = dots;
      el.__current = 0;
      let startX = null;
      let startCur = 0;
      el.addEventListener('pointerdown', (e) => {
        startX = e.clientX;
        startCur = el.__current;
      });
      el.addEventListener('pointerup', (e) => {
        if (startX === null) return;
        const dx = e.clientX - startX;
        startX = null;
        const n = B.swiper.items(el).length;
        if (Math.abs(dx) < 30 || !n) return;
        let next = startCur + (dx < 0 ? 1 : -1);
        if (truthy((el.__props || {}).circular)) next = (next + n) % n;
        next = Math.max(0, Math.min(n - 1, next));
        B.swiper.go(el, next, 'touch');
      });
    },
    items(el) {
      return Array.from(el.children).filter((c) => c.tagName === 'WX-SWIPER-ITEM');
    },
    go(el, idx, source) {
      if (idx === el.__current) return;
      el.__current = idx;
      B.swiper.layout(el);
      emit(el, 'change', { current: idx, currentItemId: '', source });
    },
    layout(el) {
      const p = el.__props || {};
      const items = B.swiper.items(el);
      const vertical = truthy(p.vertical);
      const prev = parseFloat(W.convertCss(String(p['previous-margin'] || '0px'))) || 0;
      const next = parseFloat(W.convertCss(String(p['next-margin'] || '0px'))) || 0;
      const multi = +p['display-multiple-items'] || 1;
      items.forEach((it, i) => {
        const off = i - el.__current;
        it.style.position = 'absolute';
        it.style.top = vertical ? `${prev}px` : '0';
        it.style.left = vertical ? '0' : `${prev}px`;
        it.style.width = vertical ? '100%' : `calc((100% - ${prev + next}px) / ${multi})`;
        it.style.height = vertical ? `calc((100% - ${prev + next}px) / ${multi})` : '100%';
        it.style.transform = vertical ? `translateY(${off * 100}%)` : `translateX(${off * 100}%)`;
        it.style.transition = W.shotMode ? 'none' : `transform ${+p.duration || 500}ms ease`;
      });
      const dots = el.__dots;
      dots.style.display = truthy(p['indicator-dots']) ? '' : 'none';
      dots.innerHTML = '';
      items.forEach((it, i) => {
        const d = document.createElement('span');
        d.style.background =
          i === el.__current ? p['indicator-active-color'] || '#000000' : p['indicator-color'] || 'rgba(0,0,0,.3)';
        dots.appendChild(d);
      });
    },
    update(el, p, o) {
      if (p.current !== undefined && p.current !== o.current) el.__current = +p.current || 0;
      requestAnimationFrame(() => B.swiper.layout(el));
      clearInterval(el.__timer);
      if (truthy(p.autoplay) && !W.shotMode) {
        el.__timer = setInterval(() => {
          const n = B.swiper.items(el).length;
          if (!n) return;
          let next = el.__current + 1;
          if (next >= n) next = truthy(p.circular) ? 0 : n - 1;
          B.swiper.go(el, next, 'autoplay');
        }, +p.interval || 5000);
      }
    },
    destroy(el) {
      clearInterval(el.__timer);
    }
  };

  /* switch */
  B.switch = {
    void: true,
    create(el) {
      const box = document.createElement('div');
      box.className = 'wxp-switch';
      box.__wxInternal = true;
      el.appendChild(box);
      el.__box = box;
      el.addEventListener('wx-tap', () => {
        const p = el.__props || {};
        if (truthy(p.disabled)) return;
        el.__checked = !el.__checked;
        B.switch.paint(el);
        el.__wxValue = el.__checked;
        emit(el, 'change', { value: el.__checked });
      });
    },
    paint(el) {
      const p = el.__props || {};
      const color = p.color || '#07C160';
      el.__box.classList.toggle('on', !!el.__checked);
      el.__box.classList.toggle('checkbox', p.type === 'checkbox');
      el.__box.style.setProperty('--wxp-switch-color', color);
      el.toggleAttribute('data-disabled', truthy(p.disabled));
    },
    update(el, p, o, owner, initial) {
      if (initial || p.checked !== o.checked) el.__checked = truthy(p.checked);
      el.__wxValue = !!el.__checked;
      B.switch.paint(el);
    }
  };

  /* checkbox / radio 与分组 */
  function choiceCreate(kind) {
    return function (el) {
      const box = document.createElement('div');
      box.className = 'wxp-' + kind;
      box.__wxInternal = true;
      el.appendChild(box);
      el.__box = box;
      el.addEventListener('wx-tap', () => toggleChoice(el, kind));
    };
  }
  function toggleChoice(el, kind) {
    const p = el.__props || {};
    if (truthy(p.disabled)) return;
    const group = el.closest(kind === 'radio' ? 'wx-radio-group' : 'wx-checkbox-group');
    if (kind === 'radio') {
      if (group) group.querySelectorAll('wx-radio').forEach((r) => paintChoice(r, false));
      paintChoice(el, true);
    } else paintChoice(el, !el.__checked);
    if (group) {
      const vals = Array.from(group.querySelectorAll(kind === 'radio' ? 'wx-radio' : 'wx-checkbox'))
        .filter((c) => c.__checked)
        .map((c) => (c.__props && c.__props.value != null ? String(c.__props.value) : ''));
      group.__wxValue = kind === 'radio' ? vals[0] || '' : vals;
      emit(group, 'change', { value: group.__wxValue });
    }
  }
  W.toggleChoice = toggleChoice;
  function paintChoice(el, on) {
    el.__checked = !!on;
    el.__box.classList.toggle('on', !!on);
    const p = el.__props || {};
    el.__box.style.setProperty('--wxp-choice-color', p.color || '#07C160');
  }
  B.checkbox = {
    void: false,
    create: choiceCreate('checkbox'),
    update(el, p, o, owner, initial) {
      if (initial || p.checked !== o.checked) paintChoice(el, truthy(p.checked));
    }
  };
  B.radio = {
    create: choiceCreate('radio'),
    update(el, p, o, owner, initial) {
      if (initial || p.checked !== o.checked) paintChoice(el, truthy(p.checked));
    }
  };
  B['checkbox-group'] = {};
  B['radio-group'] = {};
  B.label = {
    create(el) {
      el.addEventListener('wx-tap', (e) => {
        const p = el.__props || {};
        let target = null;
        if (p.for) target = el.getRootNode().getElementById(String(p.for));
        if (!target) target = el.querySelector('wx-checkbox, wx-radio, wx-switch');
        if (!target || e.composedPath().includes(target)) return;
        if (target.tagName === 'WX-SWITCH') target.dispatchEvent(new CustomEvent('wx-tap', { detail: { detail: {} } }));
        else toggleChoice(target, target.tagName === 'WX-RADIO' ? 'radio' : 'checkbox');
      });
    }
  };

  /* slider */
  B.slider = {
    void: true,
    create(el) {
      const wrap = document.createElement('div');
      wrap.className = 'wxp-slider';
      wrap.__wxInternal = true;
      wrap.innerHTML =
        '<div class="wxp-slider-track"><div class="wxp-slider-fill"></div><div class="wxp-slider-thumb"></div></div><div class="wxp-slider-value"></div>';
      el.appendChild(wrap);
      el.__wrap = wrap;
      const track = wrap.firstChild;
      const setFromX = (x, final) => {
        const p = el.__props || {};
        const min = +p.min || 0;
        const max = p.max === undefined ? 100 : +p.max;
        const step = +p.step || 1;
        const r = track.getBoundingClientRect();
        let v = min + ((x - r.left) / r.width) * (max - min);
        v = Math.round(v / step) * step;
        v = Math.max(min, Math.min(max, v));
        el.__value = v;
        B.slider.paint(el);
        emit(el, final ? 'change' : 'changing', { value: v });
        el.__wxValue = v;
      };
      let dragging = false;
      track.addEventListener('pointerdown', (e) => {
        if (truthy((el.__props || {}).disabled)) return;
        dragging = true;
        track.setPointerCapture(e.pointerId);
        setFromX(e.clientX, false);
      });
      track.addEventListener('pointermove', (e) => dragging && setFromX(e.clientX, false));
      track.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        dragging = false;
        setFromX(e.clientX, true);
      });
    },
    paint(el) {
      const p = el.__props || {};
      const min = +p.min || 0;
      const max = p.max === undefined ? 100 : +p.max;
      const pct = max > min ? ((el.__value - min) / (max - min)) * 100 : 0;
      const w = el.__wrap;
      w.style.setProperty('--pct', pct + '%');
      w.style.setProperty('--active', p.activeColor || p['active-color'] || p['selected-color'] || '#07C160');
      w.style.setProperty('--bg', p.backgroundColor || p['background-color'] || '#E9E9E9');
      w.style.setProperty('--block', p['block-color'] || '#FFFFFF');
      w.style.setProperty('--size', (+p['block-size'] || 28) + 'px');
      w.lastChild.textContent = truthy(p['show-value']) ? String(el.__value) : '';
    },
    update(el, p, o, owner, initial) {
      if (initial || p.value !== o.value) el.__value = +p.value || +p.min || 0;
      el.__wxValue = el.__value;
      B.slider.paint(el);
    }
  };

  /* progress */
  B.progress = {
    void: true,
    create(el) {
      const w = document.createElement('div');
      w.className = 'wxp-progress';
      w.__wxInternal = true;
      w.innerHTML =
        '<div class="wxp-progress-bar"><div class="wxp-progress-inner"></div></div><span class="wxp-progress-info"></span>';
      el.appendChild(w);
      el.__w = w;
    },
    update(el, p) {
      const pct = Math.max(0, Math.min(100, +p.percent || 0));
      const w = el.__w;
      const bar = w.firstChild;
      bar.style.height = (+p['stroke-width'] || 6) + 'px';
      bar.style.background = p.backgroundColor || p['background-color'] || '#EBEBEB';
      bar.style.borderRadius = p['border-radius'] !== undefined ? (+p['border-radius'] || 0) + 'px' : '0';
      const inner = bar.firstChild;
      inner.style.width = pct + '%';
      inner.style.background = p.activeColor || p['active-color'] || p.color || '#09BB07';
      inner.style.borderRadius = bar.style.borderRadius;
      w.lastChild.textContent = truthy(p['show-info']) ? pct + '%' : '';
      w.lastChild.style.fontSize = (+p['font-size'] || 16) + 'px';
    }
  };

  /* icon */
  const ICON_PATHS = {
    success: [
      '#07C160',
      '<circle cx="12" cy="12" r="11"/><path d="M6.5 12.5l3.5 3.5 7.5-8" stroke="#fff" stroke-width="2" fill="none"/>'
    ],
    success_no_circle: [
      '#07C160',
      '<path d="M4 12.5l5 5 11-11" stroke="currentColor" stroke-width="2.2" fill="none"/>'
    ],
    info: [
      '#10AEFF',
      '<circle cx="12" cy="12" r="11"/><path d="M12 10v8M12 6.5v1.5" stroke="#fff" stroke-width="2.2"/>'
    ],
    warn: [
      '#F76260',
      '<circle cx="12" cy="12" r="11"/><path d="M12 6v8M12 16.5v1.5" stroke="#fff" stroke-width="2.2"/>'
    ],
    waiting: [
      '#10AEFF',
      '<circle cx="12" cy="12" r="11"/><path d="M12 6v6l4 3" stroke="#fff" stroke-width="2" fill="none"/>'
    ],
    cancel: [
      '#F43530',
      '<circle cx="12" cy="12" r="11"/><path d="M8 8l8 8M16 8l-8 8" stroke="#fff" stroke-width="2"/>'
    ],
    download: [
      '#09BB07',
      '<circle cx="12" cy="12" r="11"/><path d="M12 6v9M8 11l4 4 4-4" stroke="#fff" stroke-width="2" fill="none"/>'
    ],
    search: [
      '#B2B2B2',
      '<circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M15.5 15.5l5 5" stroke="currentColor" stroke-width="2"/>'
    ],
    clear: [
      '#B2B2B2',
      '<circle cx="12" cy="12" r="11"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" stroke-width="2"/>'
    ]
  };
  B.icon = {
    void: true,
    update(el, p) {
      const def = ICON_PATHS[p.type] || ICON_PATHS.info;
      const size = W.convertCss(String(p.size || 23).match(/^\d+(\.\d+)?$/) ? (p.size || 23) + 'px' : String(p.size));
      const color = p.color || def[0];
      el.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" style="color:${color};fill:${color}">${def[1]}</svg>`;
      el.style.width = size;
      el.style.height = size;
    }
  };

  /* rich-text：只保留小程序 rich-text 支持的标签与属性（审查 U-06）。
     真机的 rich-text 不执行事件、不打开 javascript: 链接；预览页和预览文件同源，这里必须同样拦掉。 */
  const RICH_TAGS = new Set(
    'a abbr address article aside b bdi bdo big blockquote br caption center cite code col colgroup dd del div dl dt em fieldset font footer h1 h2 h3 h4 h5 h6 header hr i img ins label legend li mark nav ol p pre q rt ruby s section small span strong sub sup table tbody td tfoot th thead tr tt u ul'.split(
      ' '
    )
  );
  const RICH_ATTRS = new Set([
    'class',
    'style',
    'src',
    'alt',
    'width',
    'height',
    'title',
    'href',
    'colspan',
    'rowspan',
    'align',
    'start',
    'type',
    'span'
  ]);
  // 协议白名单见 runtime/safe-url.js（U-11：交给 URL 解析器判断，不用正则匹配协议）
  const safeUrl = (v, attr) => window.__wxSafeUrl(v, attr, location.href);
  function buildRich(parent, nodes) {
    for (const n of nodes || []) {
      if (!n) continue;
      if (n.type === 'text') {
        parent.appendChild(document.createTextNode(String(n.text || '')));
        continue;
      }
      const name = String(n.name || '').toLowerCase();
      if (!RICH_TAGS.has(name)) {
        // 不认识的标签只保留子节点
        buildRich(parent, n.children);
        continue;
      }
      const el = document.createElement(name);
      for (const k of Object.keys(n.attrs || {})) {
        const key = k.toLowerCase();
        const v = n.attrs[k];
        if (!RICH_ATTRS.has(key)) continue;
        if ((key === 'href' || key === 'src') && !safeUrl(v, key)) continue;
        el.setAttribute(key, key === 'style' ? W.convertCss(String(v)) : String(v));
      }
      buildRich(el, n.children);
      parent.appendChild(el);
    }
  }
  // 字符串节点：用 DOMParser 解析成惰性文档（不执行脚本、不加载资源），再按白名单转成节点数组
  function parseRich(html) {
    const doc = new DOMParser().parseFromString('<body>' + String(html) + '</body>', 'text/html');
    const walk = (node) =>
      Array.from(node.childNodes).map((c) => {
        if (c.nodeType === 3) return { type: 'text', text: c.nodeValue };
        if (c.nodeType !== 1) return null;
        const attrs = {};
        for (const a of Array.from(c.attributes)) attrs[a.name] = a.value;
        return { name: c.tagName.toLowerCase(), attrs, children: walk(c) };
      });
    return walk(doc.body);
  }
  B['rich-text'] = {
    void: true,
    update(el, p, o) {
      if (p.nodes !== o.nodes || !el.__rt) {
        el.textContent = '';
        buildRich(el, typeof p.nodes === 'string' ? parseRich(p.nodes) : Array.isArray(p.nodes) ? p.nodes : []);
        el.__rt = true;
      }
    }
  };
  W.parseRich = parseRich;

  /* canvas：真实 canvas，2d 节点可直接绘制 */
  B.canvas = {
    void: true,
    create(el) {
      const c = document.createElement('canvas');
      c.__wxInternal = true;
      c.style.width = '100%';
      c.style.height = '100%';
      c.style.display = 'block';
      c.createImage = () => new Image();
      c.requestAnimationFrame = (fn) => requestAnimationFrame(fn);
      c.cancelAnimationFrame = (id) => cancelAnimationFrame(id);
      el.appendChild(c);
      el.__canvas = c;
    }
  };

  /* page-meta：page-style 作用到页面根节点 */
  B['page-meta'] = {
    update(el, p, o, owner) {
      const page = owner.page;
      const root = page.pageEl;
      if (!root) return;
      if (p['page-style'] !== o['page-style'] || p['page-font-size'] !== o['page-font-size']) {
        let style = p['page-style'] ? W.convertCss(String(p['page-style'])) : '';
        if (p['page-font-size']) style += ';font-size:' + W.convertCss(String(p['page-font-size']));
        root.setAttribute('style', style);
      }
      if (p['background-color']) W.shell && W.shell.setBackground(page, String(p['background-color']));
      if (p['scroll-top'] !== undefined && p['scroll-top'] !== o['scroll-top'] && page.scroller) {
        const v = parseFloat(W.convertCss(String(p['scroll-top'])));
        if (!isNaN(v)) page.scroller.scrollTop = v;
      }
    }
  };
  B['navigation-bar'] = {
    update(el, p, o, owner) {
      if (!W.shell) return;
      const conf = {};
      if (p.title !== undefined) conf.title = String(p.title);
      if (p['front-color']) conf.frontColor = String(p['front-color']);
      if (p['background-color']) conf.backgroundColor = String(p['background-color']);
      if (p.loading !== undefined) conf.loading = truthy(p.loading);
      W.shell.updateNav(owner.page, conf);
    }
  };

  /* match-media */
  B['match-media'] = {
    update(el, p) {
      const w = W.device.width;
      const h = W.device.height;
      const num = (v) => parseFloat(W.convertCss(String(v)));
      let ok = true;
      if (p['min-width'] !== undefined && w < num(p['min-width'])) ok = false;
      if (p['max-width'] !== undefined && w > num(p['max-width'])) ok = false;
      if (p['min-height'] !== undefined && h < num(p['min-height'])) ok = false;
      if (p['max-height'] !== undefined && h > num(p['max-height'])) ok = false;
      if (p.orientation === 'landscape' && w < h) ok = false;
      if (p.orientation === 'portrait' && w > h) ok = false;
      el.style.display = ok ? 'contents' : 'none';
    }
  };

  /* picker：点一下弹出预览器自带的选择面板 */
  B.picker = {
    create(el) {
      el.addEventListener('wx-tap', () => {
        const p = el.__props || {};
        if (truthy(p.disabled)) return;
        W.shell.openPicker(el, p);
      });
    }
  };

  /* form */
  B.form = {};
  W.formAction = function (btn, type) {
    const form = btn.closest('wx-form');
    if (!form) return;
    if (type === 'reset') {
      W.emit(form, 'reset', {});
      return;
    }
    const value = {};
    form.querySelectorAll('[name]').forEach((n) => {
      const name = n.__props && n.__props.name;
      if (name === undefined) return;
      if (n.__wxValue !== undefined) value[name] = n.__wxValue;
      else if (n.tagName === 'WX-PICKER') value[name] = n.__props.value;
    });
    W.emit(form, 'submit', { value, target: { id: form.id, dataset: {} } });
  };

  /* 原生能力占位：video / map / web-view 等 */
  for (const t of [
    'video',
    'map',
    'camera',
    'live-player',
    'live-pusher',
    'web-view',
    'ad',
    'ad-custom',
    'official-account',
    'open-data',
    'editor',
    'channel-video',
    'voip-room',
    'xr-frame',
    'audio',
    'store-product'
  ]) {
    B[t] = {
      void: true,
      update(el) {
        if (!el.__ph) {
          el.__ph = true;
          el.setAttribute('data-native', t);
          el.textContent = '';
        }
      }
    };
  }
})();
