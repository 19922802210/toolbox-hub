/* wx-preview 外壳：设备参数、状态栏 / 导航栏 / 胶囊、页面栈、toast / modal / actionSheet、wx API、启动。 */
(function () {
  'use strict';
  const W = window.__wx;
  const params = new URLSearchParams(location.search);

  /* ---------------- 设备 ---------------- */
  const DEVICES = {
    iphone14: {
      name: 'iPhone 14',
      width: 390,
      height: 844,
      dpr: 3,
      status: 47,
      safeBottom: 34,
      platform: 'ios',
      system: 'iOS 17.5',
      nav: 44
    },
    iphonese: {
      name: 'iPhone SE',
      width: 375,
      height: 667,
      dpr: 2,
      status: 20,
      safeBottom: 0,
      platform: 'ios',
      system: 'iOS 17.5',
      nav: 44
    },
    iphone15promax: {
      name: 'iPhone 15 Pro Max',
      width: 430,
      height: 932,
      dpr: 3,
      status: 59,
      safeBottom: 34,
      platform: 'ios',
      system: 'iOS 17.5',
      nav: 44
    },
    android: {
      name: 'Android',
      width: 393,
      height: 851,
      dpr: 2.75,
      status: 32,
      safeBottom: 0,
      platform: 'android',
      system: 'Android 14',
      nav: 48
    },
    ipad: {
      name: 'iPad Air',
      width: 820,
      height: 1180,
      dpr: 2,
      status: 24,
      safeBottom: 20,
      platform: 'ios',
      system: 'iPadOS 17.5',
      nav: 50
    }
  };
  const dev = Object.assign({}, DEVICES[params.get('device')] || DEVICES.iphone14);
  if (params.get('w')) dev.width = +params.get('w');
  if (params.get('h')) dev.height = +params.get('h');
  dev.safe = { top: dev.status, bottom: dev.safeBottom, left: 0, right: 0 };
  W.device = dev;
  W.theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  W.shotMode = params.get('shot') === '1';
  W.lang = params.get('lang') || 'zh_CN';
  // 模拟的微信原生界面（弹窗按钮、操作菜单、复制提示……）跟着 lang 参数走：lang=en 时相当于英文版微信
  const N = /^en/i.test(W.lang)
    ? {
        cancel: 'Cancel',
        ok: 'OK',
        back: 'Back',
        home: 'Home',
        pickDate: 'Select date',
        pickTime: 'Select time',
        copied: 'Copied',
        shared: 'Preview: share simulated',
        openType: 'Preview: open-type=',
        openApp: 'Preview: open another mini program',
        call: 'Preview: call ',
        previewImage: 'Preview: image preview',
        menu: ['Forward', 'Add to My Mini Programs', 'Settings', 'Restart']
      }
    : {
        cancel: '取消',
        ok: '确定',
        back: '返回',
        home: '首页',
        pickDate: '选择日期',
        pickTime: '选择时间',
        copied: '内容已复制',
        shared: '预览器：已模拟分享',
        openType: '预览器：open-type=',
        openApp: '预览器：打开其他小程序',
        call: '预览器：拨打 ',
        previewImage: '预览器：预览图片',
        menu: ['转发给朋友', '添加到我的小程序', '设置', '重新进入小程序']
      };
  W.nativeText = N;
  document.documentElement.style.setProperty('--wxp-w', dev.width + 'px');
  document.documentElement.style.setProperty('--wxp-h', dev.height + 'px');
  document.documentElement.setAttribute('data-theme', W.theme);
  if (W.shotMode) document.documentElement.setAttribute('data-shot', '');

  /* 固定时间：截图可复现。now=2026-12-30T09:41:00+08:00 */
  if (params.get('now')) {
    const RealDate = Date;
    const fixed = new RealDate(params.get('now')).getTime();
    const start = RealDate.now();
    const now = () => fixed + (RealDate.now() - start);
    window.Date = class extends RealDate {
      constructor(...a) {
        if (a.length === 0) super(now());
        else super(...a);
      }
      static now() {
        return now();
      }
    };
  }

  /* ---------------- 内置样式表 ---------------- */
  let builtinSheetObj = null;
  W.builtinSheet = function () {
    if (!builtinSheetObj) builtinSheetObj = W.sheetFromText('__builtins', W.builtinCss || '');
    return builtinSheetObj;
  };

  /* ---------------- app.json / theme.json ---------------- */
  const appJson = W.jsons['app.json'] || {};
  const themeJson = (appJson.themeLocation && W.jsons[appJson.themeLocation]) || {};
  const themeVal = (v) => {
    if (typeof v === 'string' && v.startsWith('@')) {
      const t = themeJson[W.theme] || themeJson.light || {};
      return t[v.slice(1)] !== undefined ? t[v.slice(1)] : v;
    }
    return v;
  };
  const tabList = ((appJson.tabBar && appJson.tabBar.list) || []).map((t) =>
    String(t.pagePath)
      .replace(/^\//, '')
      .replace(/\.html$/, '')
  );
  const isTab = (route) => tabList.includes(route);
  W.isTabPage = isTab;

  /* ---------------- DOM 外壳 ---------------- */
  const screen = document.getElementById('wxp-screen');
  const statusBar = document.getElementById('wxp-status');
  const capsule = document.getElementById('wxp-capsule');
  const overlay = document.getElementById('wxp-overlay');
  const navH = dev.status + dev.nav;

  const timeText = (() => {
    const d = new Date();
    return params.get('now') ? `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : '9:41';
  })();
  statusBar.innerHTML =
    `<span class="wxp-time">${timeText}</span><span class="wxp-status-icons">` +
    '<svg viewBox="0 0 18 12" width="18" height="12"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>' +
    '<svg viewBox="0 0 16 12" width="16" height="12"><path d="M8 2.3c2.3 0 4.4.9 6 2.4l1.2-1.3A10.2 10.2 0 0 0 8 .5C5.2.5 2.6 1.6.8 3.4L2 4.7a8.4 8.4 0 0 1 6-2.4zm0 3.6c1.4 0 2.6.5 3.5 1.4l1.3-1.3A6.6 6.6 0 0 0 8 4.1c-1.9 0-3.6.7-4.8 1.9l1.3 1.3c.9-.9 2.1-1.4 3.5-1.4zm0 3.6c.5 0 1 .2 1.3.5L8 11.4 6.7 10c.3-.3.8-.5 1.3-.5z"/></svg>' +
    '<span class="wxp-battery"><span></span></span></span>';
  statusBar.style.height = dev.status + 'px';
  if (dev.platform === 'android') statusBar.classList.add('android');
  const capTop = dev.status + Math.round((dev.nav - 32) / 2);
  const capRect = {
    width: 87,
    height: 32,
    top: capTop,
    bottom: capTop + 32,
    right: dev.width - 7,
    left: dev.width - 7 - 87
  };
  capsule.style.top = capRect.top + 'px';
  capsule.style.left = capRect.left + 'px';

  function setChromeFront(front) {
    const white = /^#?fff(fff)?$/i.test(String(front || '').trim());
    statusBar.classList.toggle('light', white);
    capsule.classList.toggle('light', white);
  }

  /* ---------------- 页面栈 ---------------- */
  const stack = [];
  const tabCache = new Map();
  W.stack = stack;

  function parseUrl(url, from) {
    const u = String(url || '');
    const qi = u.indexOf('?');
    const q = qi === -1 ? '' : u.slice(qi + 1);
    let route = qi === -1 ? u : u.slice(0, qi);
    if (!route.startsWith('/') && from) route = W.resolve(from, route);
    route = route.replace(/^\//, '');
    const query = {};
    for (const part of q.split('&')) {
      if (!part) continue;
      const [k, v = ''] = part.split('=');
      query[decodeURIComponent(k)] = decodeURIComponent(v);
    }
    return { route, query };
  }

  function pageConf(route) {
    const win = Object.assign(
      {
        navigationBarBackgroundColor: '#000000',
        navigationBarTextStyle: 'white',
        navigationBarTitleText: '',
        backgroundColor: '#ffffff',
        navigationStyle: 'default'
      },
      appJson.window || {}
    );
    const pj = W.jsons[route + '.json'] || {};
    const c = Object.assign({}, win, pj);
    for (const k of Object.keys(c)) c[k] = themeVal(c[k]);
    return c;
  }

  function buildFrame(route) {
    const conf = pageConf(route);
    const frame = document.createElement('div');
    frame.className = 'wxp-frame';
    frame.dataset.route = route;
    const custom = conf.navigationStyle === 'custom';
    const nav = document.createElement('div');
    nav.className = 'wxp-nav';
    nav.style.height = navH + 'px';
    nav.style.paddingTop = dev.status + 'px';
    nav.innerHTML =
      '<div class="wxp-nav-inner"><div class="wxp-nav-left"></div><div class="wxp-nav-title"><span class="wxp-nav-loading"></span><span class="t"></span></div></div>';
    if (custom) nav.style.display = 'none';
    const area = document.createElement('div');
    area.className = 'wxp-area';
    area.style.top = custom ? '0' : navH + 'px';
    const winH = dev.height - (custom ? 0 : navH);
    area.style.setProperty('--wxp-vh', winH / 100 + 'px');
    const shadow = area.attachShadow({ mode: 'open' });
    const scroller = document.createElement('div');
    scroller.className = 'wxp-scroller';
    const pageEl = document.createElement('wx-page');
    scroller.appendChild(pageEl);
    shadow.appendChild(scroller);
    frame.appendChild(area);
    frame.appendChild(nav);
    screen.appendChild(frame);
    return { frame, nav, area, shadow, scroller, pageEl, conf, custom, winH };
  }

  function applyNav(entry) {
    const c = entry.nav;
    const navEl = entry.dom.nav;
    navEl.style.background = c.backgroundColor;
    navEl.style.color = c.frontColor;
    navEl.querySelector('.t').textContent = c.title || '';
    navEl.classList.toggle('loading', !!c.loading);
    const left = navEl.querySelector('.wxp-nav-left');
    const idx = stack.indexOf(entry);
    if (idx > 0)
      left.innerHTML = `<span class="wxp-back" title="${N.back}"><svg viewBox="0 0 12 24" width="12" height="24"><path d="M10 3L2 12l8 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
    else if (!isTab(entry.route) && entry.route !== (appJson.entryPagePath || appJson.pages[0]))
      left.innerHTML = `<span class="wxp-home" title="${N.home}"><svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></span>`;
    else left.innerHTML = '';
    const back = left.querySelector('.wxp-back');
    if (back) back.onclick = () => W.globals.wx.navigateBack({});
    const home = left.querySelector('.wxp-home');
    if (home) home.onclick = () => W.globals.wx.reLaunch({ url: '/' + (appJson.entryPagePath || appJson.pages[0]) });
    if (stack[stack.length - 1] === entry) setChromeFront(entry.custom ? entry.nav.frontColor : c.frontColor);
  }

  W.shell = {
    updateNav(page, conf) {
      const entry = stack.find((e) => e.ctl === page) || Array.from(tabCache.values()).find((e) => e.ctl === page);
      if (!entry) return;
      Object.assign(entry.nav, conf);
      applyNav(entry);
    },
    setBackground(page, color) {
      const entry = stack.find((e) => e.ctl === page);
      if (entry) entry.dom.scroller.style.background = color;
    },
    openPicker(el, p) {
      openPicker(el, p);
    }
  };

  function createPage(route, query) {
    if (!W.modules[route + '.js']) {
      W.reportError('打开页面', new Error('页面不存在：' + route));
      return null;
    }
    const dom = buildFrame(route);
    const def = W.getDef(route, 'page');
    const ctl = new W.Ctl(def, { root: dom.pageEl });
    ctl.pageEl = dom.pageEl;
    ctl.scroller = dom.scroller;
    ctl.route = route;
    ctl.instance.options = query;
    const appSheet = W.sheet('app.wxss');
    const pageSheet = W.sheet(def.cssFile);
    dom.shadow.adoptedStyleSheets = [W.builtinSheet(), W.frameSheet()].concat(
      appSheet ? [appSheet] : [],
      pageSheet ? [pageSheet] : []
    );
    dom.pageEl.__wxData = { id: '', dataset: {}, mark: {} };
    const conf = dom.conf;
    const entry = {
      route,
      query,
      ctl,
      dom,
      custom: dom.custom,
      nav: {
        title: conf.navigationBarTitleText,
        frontColor: conf.navigationBarTextStyle === 'black' ? '#000000' : '#ffffff',
        backgroundColor: conf.navigationBarBackgroundColor,
        loading: false
      }
    };
    dom.scroller.style.background = conf.backgroundColor;
    // 页面滚动事件
    let reachLock = false;
    dom.scroller.addEventListener(
      'scroll',
      () => {
        const top = dom.scroller.scrollTop;
        ctl.callMethod('onPageScroll', [{ scrollTop: top }]);
        const dist = conf.onReachBottomDistance === undefined ? 50 : +conf.onReachBottomDistance;
        const atBottom = dom.scroller.scrollHeight - dom.scroller.clientHeight - top <= dist;
        if (atBottom && !reachLock) {
          reachLock = true;
          ctl.callMethod('onReachBottom');
        } else if (!atBottom) reachLock = false;
      },
      { passive: true }
    );
    // Component 构造的页面：query 作为属性
    if (def.kind === 'page-component') {
      const props = {};
      for (const k of Object.keys(query)) if (def.properties[k]) props[k] = query[k];
      ctl.setProps(props, true);
    }
    // 页面也是组件：behaviors 里的 created / attached 在 onLoad 之前执行（基础库 2.9.2+）
    ctl.callHook('created');
    ctl.callHook('attached');
    ctl.render();
    // 自定义 tabBar
    if (isTab(route) && appJson.tabBar && appJson.tabBar.custom && W.modules['custom-tab-bar/index.js']) {
      const tdef = W.getDef('custom-tab-bar/index', 'component');
      const host = document.createElement('wx-c-custom-tab-bar');
      const shadow = host.attachShadow({ mode: 'open' });
      const tctl = new W.Ctl(tdef, { host, root: shadow, parent: ctl, page: ctl });
      host.__wxComp = tctl;
      const own = W.sheet(tdef.cssFile);
      const sheets = [W.builtinSheet()];
      if (tdef.options.styleIsolation === 'apply-shared' || tdef.options.styleIsolation === 'shared') {
        if (appSheet) sheets.push(appSheet);
      }
      if (own) sheets.push(own);
      shadow.adoptedStyleSheets = sheets;
      dom.pageEl.appendChild(host);
      tctl.callHook('created');
      tctl.callHook('attached');
      tctl.render();
      ctl.tabBar = tctl;
      W.afterRender(() => tctl.callHook('ready'));
    }
    return entry;
  }

  function showEntry(entry, anim) {
    for (const e of stack) e.dom.frame.classList.remove('top');
    for (const e of tabCache.values()) e.dom.frame.classList.remove('top');
    entry.dom.frame.classList.add('top');
    if (anim && !W.shotMode) {
      entry.dom.frame.classList.add('enter');
      setTimeout(() => entry.dom.frame.classList.remove('enter'), 320);
    }
    applyNav(entry);
  }

  function pageShow(entry) {
    entry.ctl.callMethod('onShow');
    entry.ctl.callPageLifetime('show');
    walkComponents(entry.ctl, (c) => c.callPageLifetime('show'));
  }
  function pageHide(entry) {
    entry.ctl.callMethod('onHide');
    walkComponents(entry.ctl, (c) => c.callPageLifetime('hide'));
  }
  function pageUnload(entry) {
    entry.ctl.callMethod('onUnload');
    entry.ctl.destroy();
    entry.dom.frame.remove();
  }
  function walkComponents(ctl, fn) {
    const visit = (vnodes) => {
      for (const v of vnodes || []) {
        if (v.k !== 'e') continue;
        if (v.el && v.el.__wxComp) {
          fn(v.el.__wxComp);
          visit(v.el.__wxComp.vnodes);
        }
        visit(v.children);
      }
    };
    visit(ctl.vnodes);
    if (ctl.tabBar) fn(ctl.tabBar);
  }

  function openNew(route, query, anim) {
    const entry = createPage(route, query);
    if (!entry) return null;
    stack.push(entry);
    W.record('navigate', { route, query });
    try {
      entry.ctl.callMethod('onLoad', [query]);
    } catch (e) {
      W.reportError('onLoad', e);
    }
    pageShow(entry);
    showEntry(entry, anim);
    W.afterRender(() => {
      entry.ctl.callMethod('onReady');
      entry.ready = true;
    });
    return entry;
  }

  const ok = (name, res) => Object.assign({ errMsg: name + ':ok' }, res || {});
  const fail = (name, msg) => ({ errMsg: name + ':fail ' + msg });
  // 统一回调与 Promise
  function api(name, impl) {
    return function (opts) {
      const o = opts || {};
      let res;
      let isFail = false;
      try {
        res = impl(o);
      } catch (e) {
        isFail = true;
        res = fail(name, e.message);
      }
      const finish = (r, bad) => {
        try {
          if (bad) o.fail && o.fail(r);
          else o.success && o.success(r);
          o.complete && o.complete(r);
        } catch (e) {
          W.reportError(name + ' 回调', e);
        }
        return r;
      };
      const p = Promise.resolve(res).then(
        (r) => {
          if (r && r.__fail) return Promise.reject(finish(r.res, true));
          return finish(r || ok(name), isFail || false);
        },
        (r) => Promise.reject(finish(r, true))
      );
      if (o.success || o.fail || o.complete) {
        p.catch(() => {});
        return undefined;
      }
      return p;
    };
  }
  const rej = (name, msg) => ({ __fail: true, res: fail(name, msg) });

  function navigateTo(o) {
    const top = stack[stack.length - 1];
    const { route, query } = parseUrl(o.url, top && top.route);
    if (!W.modules[route + '.js']) return rej('navigateTo', `page "${route}" is not found`);
    if (isTab(route)) return rej('navigateTo', `can not navigateTo a tabbar page`);
    if (stack.length >= 10) return rej('navigateTo', 'webview count limit exceed');
    if (top) pageHide(top);
    const entry = openNew(route, query, true);
    if (entry && o.events) entry.ctl.eventChannel = W.makeEventChannel(o.events);
    return ok('navigateTo', {
      eventChannel: entry && entry.ctl.eventChannel ? entry.ctl.eventChannel : W.makeEventChannel()
    });
  }
  function navigateBack(o) {
    const delta = Math.max(1, +o.delta || 1);
    if (stack.length <= 1) return rej('navigateBack', 'cannot navigate back at first page.');
    for (let i = 0; i < delta && stack.length > 1; i += 1) {
      const e = stack.pop();
      if (tabCache.get(e.route) === e) {
        pageHide(e);
        e.dom.frame.classList.remove('top');
      } else pageUnload(e);
    }
    const top = stack[stack.length - 1];
    W.record('navigateBack', { route: top.route });
    pageShow(top);
    showEntry(top, false);
    return ok('navigateBack');
  }
  function clearStack(keepTabs) {
    while (stack.length) {
      const e = stack.pop();
      if (keepTabs && tabCache.get(e.route) === e) {
        pageHide(e);
        e.dom.frame.classList.remove('top');
      } else {
        if (tabCache.get(e.route) === e) tabCache.delete(e.route);
        pageUnload(e);
      }
    }
  }
  function switchTab(o) {
    const { route } = parseUrl(o.url);
    if (!isTab(route)) return rej('switchTab', `can not switch to no-tabBar page`);
    const top = stack[stack.length - 1];
    if (top && top.route === route && stack.length === 1) return ok('switchTab');
    clearStack(true);
    let entry = tabCache.get(route);
    W.record('switchTab', { route });
    if (entry) {
      stack.push(entry);
      pageShow(entry);
      showEntry(entry, false);
    } else {
      entry = openNew(route, {}, false);
      if (entry) tabCache.set(route, entry);
    }
    if (entry) entry.ctl.callMethod('onTabItemTap', [{ index: tabList.indexOf(route), pagePath: route, text: '' }]);
    return ok('switchTab');
  }
  function redirectTo(o) {
    const top = stack[stack.length - 1];
    const { route, query } = parseUrl(o.url, top && top.route);
    if (!W.modules[route + '.js']) return rej('redirectTo', `page "${route}" is not found`);
    if (isTab(route)) return rej('redirectTo', 'can not redirectTo a tabbar page');
    if (top) {
      stack.pop();
      if (tabCache.get(top.route) === top) {
        pageHide(top);
        top.dom.frame.classList.remove('top');
      } else pageUnload(top);
    }
    openNew(route, query, false);
    return ok('redirectTo');
  }
  function reLaunch(o) {
    const { route, query } = parseUrl(o.url);
    if (!W.modules[route + '.js']) return rej('reLaunch', `page "${route}" is not found`);
    clearStack(false);
    for (const e of tabCache.values()) pageUnload(e);
    tabCache.clear();
    const entry = openNew(route, query, false);
    if (entry && isTab(route)) tabCache.set(route, entry);
    return ok('reLaunch');
  }

  /* ---------------- 弹层：toast / loading / modal / actionSheet / picker ---------------- */
  let toastTimer = null;
  function showToast(o) {
    clearTimeout(toastTimer);
    const icon = o.icon === undefined ? 'success' : o.icon;
    const box = document.getElementById('wxp-toast');
    const iconSvg = {
      success:
        '<svg viewBox="0 0 40 40" width="40" height="40"><path d="M9 21l7 7 15-16" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      error:
        '<svg viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="20" r="15" fill="none" stroke="#fff" stroke-width="2.6"/><path d="M20 12v10M20 26.5v1" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>',
      loading: '<span class="wxp-spinner"></span>'
    }[icon];
    box.className = 'wxp-toast show ' + (iconSvg ? 'with-icon' : 'text-only');
    box.innerHTML = (iconSvg ? `<div class="i">${iconSvg}</div>` : '') + `<div class="t"></div>`;
    box.querySelector('.t').textContent = o.title || '';
    document.getElementById('wxp-toast-mask').style.display = o.mask ? 'block' : 'none';
    W.record('toast', { title: o.title, icon });
    if (icon !== 'loading' || o.duration)
      toastTimer = setTimeout(hideToast, o.duration === undefined ? 1500 : +o.duration);
  }
  function hideToast() {
    const box = document.getElementById('wxp-toast');
    box.className = 'wxp-toast';
    document.getElementById('wxp-toast-mask').style.display = 'none';
  }
  function dialog(html, onMount) {
    const mask = document.createElement('div');
    mask.className = 'wxp-mask';
    mask.innerHTML = html;
    overlay.appendChild(mask);
    requestAnimationFrame(() => mask.classList.add('show'));
    const close = () => {
      mask.classList.remove('show');
      setTimeout(() => mask.remove(), W.shotMode ? 0 : 200);
    };
    onMount(mask, close);
    return close;
  }
  const esc = (s) =>
    String(s == null ? '' : s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
    );
  function showModal(o) {
    W.record('modal', { title: o.title, content: o.content });
    return new Promise((resolve) => {
      const showCancel = o.showCancel !== false;
      dialog(
        `<div class="wxp-modal"><div class="wxp-modal-body">${o.title ? `<div class="wxp-modal-title">${esc(o.title)}</div>` : ''}` +
          (o.editable
            ? `<textarea class="wxp-modal-input" placeholder="${esc(o.placeholderText || '')}">${esc(o.content || '')}</textarea>`
            : o.content
              ? `<div class="wxp-modal-content">${esc(o.content)}</div>`
              : '') +
          `</div><div class="wxp-modal-ft">${showCancel ? `<a class="c" style="color:${esc(o.cancelColor || '')}">${esc(o.cancelText || N.cancel)}</a>` : ''}<a class="o" style="color:${esc(o.confirmColor || '')}">${esc(o.confirmText || N.ok)}</a></div></div>`,
        (mask, close) => {
          const done = (confirm) => {
            close();
            const input = mask.querySelector('textarea');
            resolve(ok('showModal', { confirm, cancel: !confirm, content: input ? input.value : undefined }));
          };
          const c = mask.querySelector('.c');
          if (c) c.onclick = () => done(false);
          mask.querySelector('.o').onclick = () => done(true);
          W.pendingDialog = { confirm: () => done(true), cancel: () => done(false) };
        }
      );
    });
  }
  function showActionSheet(o) {
    W.record('actionSheet', { itemList: o.itemList });
    return new Promise((resolve) => {
      const items = (o.itemList || [])
        .map((t, i) => `<a data-i="${i}" style="color:${esc(o.itemColor || '')}">${esc(t)}</a>`)
        .join('');
      dialog(
        `<div class="wxp-sheet">${o.alertText ? `<div class="wxp-sheet-title">${esc(o.alertText)}</div>` : ''}<div class="wxp-sheet-list">${items}</div><a class="wxp-sheet-cancel">${N.cancel}</a></div>`,
        (mask, close) => {
          mask.querySelectorAll('[data-i]').forEach((a) => {
            a.onclick = () => {
              close();
              resolve(ok('showActionSheet', { tapIndex: +a.dataset.i }));
            };
          });
          mask.querySelector('.wxp-sheet-cancel').onclick = () => {
            close();
            resolve(rej('showActionSheet', 'cancel'));
          };
          mask.onclick = (e) => {
            if (e.target === mask) {
              close();
              resolve(rej('showActionSheet', 'cancel'));
            }
          };
          W.pendingDialog = {
            confirm: () => mask.querySelector('[data-i]') && mask.querySelector('[data-i]').onclick(),
            cancel: () => mask.querySelector('.wxp-sheet-cancel').onclick()
          };
        }
      );
    });
  }
  function openPicker(el, p) {
    W.record('picker', { mode: p.mode || 'selector' });
    const mode = p.mode || 'selector';
    if (mode === 'date' || mode === 'time') {
      const input = document.createElement('input');
      input.type = mode;
      input.value = p.value || '';
      dialog(
        `<div class="wxp-sheet"><div class="wxp-sheet-title">${esc(p['header-text'] || (mode === 'date' ? N.pickDate : N.pickTime))}</div><div class="wxp-sheet-list wxp-sheet-native"></div><a class="wxp-sheet-ok">${N.ok}</a><a class="wxp-sheet-cancel">${N.cancel}</a></div>`,
        (mask, close) => {
          mask.querySelector('.wxp-sheet-native').appendChild(input);
          mask.querySelector('.wxp-sheet-ok').onclick = () => {
            close();
            W.emit(el, 'change', { value: input.value });
          };
          mask.querySelector('.wxp-sheet-cancel').onclick = () => {
            close();
            W.emit(el, 'cancel', {});
          };
          W.pendingDialog = {
            confirm: () => mask.querySelector('.wxp-sheet-ok').onclick(),
            cancel: () => mask.querySelector('.wxp-sheet-cancel').onclick()
          };
        }
      );
      return;
    }
    const range = Array.isArray(p.range) ? p.range : [];
    const key = p['range-key'];
    const label = (v) => (v && typeof v === 'object' ? (key ? v[key] : JSON.stringify(v)) : v);
    const list = mode === 'multiSelector' ? range[0] || [] : range;
    const items = list
      .map((v, i) => `<a data-i="${i}" class="${+p.value === i ? 'on' : ''}">${esc(label(v))}</a>`)
      .join('');
    dialog(
      `<div class="wxp-sheet">${p['header-text'] ? `<div class="wxp-sheet-title">${esc(p['header-text'])}</div>` : ''}<div class="wxp-sheet-list">${items}</div><a class="wxp-sheet-cancel">${N.cancel}</a></div>`,
      (mask, close) => {
        mask.querySelectorAll('[data-i]').forEach((a) => {
          a.onclick = () => {
            close();
            const i = +a.dataset.i;
            W.emit(el, 'change', { value: mode === 'multiSelector' ? [i] : i });
          };
        });
        mask.querySelector('.wxp-sheet-cancel').onclick = () => {
          close();
          W.emit(el, 'cancel', {});
        };
        W.pendingDialog = {
          confirm: () => mask.querySelector('[data-i]') && mask.querySelector('[data-i]').onclick(),
          cancel: () => mask.querySelector('.wxp-sheet-cancel').onclick()
        };
      }
    );
  }

  /* ---------------- 存储 ---------------- */
  // 规则（大小上限、Date、副本、缺省值）在 runtime/storage.js，这里只负责存进浏览器的 sessionStorage。
  // 保存格式 { v: 2, items: { key: JSON 文本 } }；旧版直接存值的格式照常读取
  const STORE_KEY = 'wxp-storage';
  let saved = {};
  if (params.get('fresh') !== '1') {
    try {
      saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || '{}') || {};
    } catch (e) {
      W.warn('上次保存的本地存储读不出来，已清空 / saved storage was unreadable and has been cleared');
      saved = {};
    }
  }
  let preset = {};
  if (params.get('storage')) {
    try {
      preset = JSON.parse(params.get('storage'));
    } catch (e) {
      W.warn('storage 参数不是 JSON / the storage URL parameter is not JSON');
    }
  }
  const isV2 = saved && saved.v === 2 && saved.items && typeof saved.items === 'object';
  const storage = window.__wxStorage.createStorage({
    texts: isV2 ? saved.items : {},
    values: Object.assign({}, isV2 ? {} : saved, preset),
    save: (items) => sessionStorage.setItem(STORE_KEY, JSON.stringify({ v: 2, items })),
    warn: (msg) => W.warn(msg)
  });

  /* ---------------- 选择器查询 ---------------- */
  function scopeOf(inst) {
    const ctl = inst && inst.__ctl;
    if (ctl) return { root: ctl.root, page: ctl.page };
    const top = stack[stack.length - 1];
    return top ? { root: top.ctl.root, page: top.ctl } : { root: document, page: null };
  }
  function rectOf(el, page) {
    const r = el.getBoundingClientRect();
    const area = page && page.scroller ? page.scroller.getBoundingClientRect() : { left: 0, top: 0 };
    return {
      left: r.left - area.left,
      right: r.right - area.left,
      top: r.top - area.top,
      bottom: r.bottom - area.top,
      width: r.width,
      height: r.height
    };
  }
  function nodeInfo(el, fields, page) {
    if (!el) return null;
    const out = {};
    const data = el.__wxData || { id: el.id || '', dataset: {} };
    if (fields.id) out.id = data.id;
    if (fields.dataset) out.dataset = data.dataset;
    if (fields.rect || fields.size) {
      const r = rectOf(el, page);
      if (fields.rect) Object.assign(out, { left: r.left, right: r.right, top: r.top, bottom: r.bottom });
      if (fields.size) Object.assign(out, { width: r.width, height: r.height });
    }
    if (fields.scrollOffset)
      Object.assign(out, {
        scrollLeft: el.scrollLeft || 0,
        scrollTop: el.scrollTop || 0,
        scrollWidth: el.scrollWidth,
        scrollHeight: el.scrollHeight
      });
    if (fields.computedStyle) {
      const cs = getComputedStyle(el);
      for (const k of fields.computedStyle) out[k] = cs.getPropertyValue(W.util.kebab(k));
    }
    if (fields.properties && el.__props) for (const k of fields.properties) out[k] = el.__props[k];
    if (fields.node)
      out.node =
        el.__canvas ||
        (el.tagName === 'WX-SCROLL-VIEW'
          ? {
              scrollTo: (o) => el.scrollTo(o),
              scrollIntoView: (sel) => {
                const t = el.querySelector(sel);
                if (t) t.scrollIntoView();
              }
            }
          : el);
    if (fields.context) out.context = {};
    return out;
  }
  W.createSelectorQuery = function () {
    const q = { scope: null, tasks: [] };
    const nodesRef = (sel, all, viewport) => {
      const ref = {
        fields(f, cb) {
          q.tasks.push({ sel, all, viewport, fields: f, cb });
          return q.api;
        },
        boundingClientRect(cb) {
          return ref.fields({ id: true, dataset: true, rect: true, size: true }, cb);
        },
        scrollOffset(cb) {
          return ref.fields({ id: true, dataset: true, scrollOffset: true }, cb);
        },
        node(cb) {
          return ref.fields({ node: true }, cb);
        },
        context(cb) {
          return ref.fields({ context: true }, cb);
        }
      };
      return ref;
    };
    q.api = {
      in(inst) {
        q.scope = inst;
        return q.api;
      },
      select: (sel) => nodesRef(sel, false, false),
      selectAll: (sel) => nodesRef(sel, true, false),
      selectViewport: () => nodesRef(null, false, true),
      exec(cb) {
        setTimeout(() => {
          const { root, page } = scopeOf(q.scope);
          const res = q.tasks.map((t) => {
            let r;
            if (t.viewport) {
              const sc = page && page.scroller;
              r = {
                id: '',
                dataset: {},
                left: 0,
                top: 0,
                right: dev.width,
                bottom: sc ? sc.clientHeight : dev.height,
                width: dev.width,
                height: sc ? sc.clientHeight : dev.height,
                scrollTop: sc ? sc.scrollTop : 0,
                scrollLeft: 0,
                scrollHeight: sc ? sc.scrollHeight : 0,
                scrollWidth: dev.width
              };
            } else {
              let list;
              try {
                list = Array.from(root.querySelectorAll(String(t.sel).replace(/>>>/g, ' ')));
              } catch (e) {
                list = [];
              }
              r = t.all ? list.map((el) => nodeInfo(el, t.fields, page)) : nodeInfo(list[0], t.fields, page);
            }
            if (t.cb) t.cb(r);
            return r;
          });
          if (cb) cb(res);
        }, 16);
        return q.api;
      }
    };
    return q.api;
  };
  W.createIntersectionObserver = function (inst, opts) {
    const o = opts || {};
    let rootSel = null;
    let margins = {};
    const observers = [];
    const self = {
      relativeTo(sel, m) {
        rootSel = sel;
        margins = m || {};
        return self;
      },
      relativeToViewport(m) {
        rootSel = null;
        margins = m || {};
        return self;
      },
      observe(sel, cb) {
        setTimeout(() => {
          const { root, page } = scopeOf(inst);
          const rootEl = rootSel ? root.querySelector(rootSel) : page && page.scroller;
          const m = margins;
          const io = new IntersectionObserver(
            (entries) => {
              for (const en of entries) {
                const d = en.target.__wxData || { id: '', dataset: {} };
                cb({
                  id: d.id,
                  dataset: d.dataset,
                  intersectionRatio: en.intersectionRatio,
                  intersectionRect: en.intersectionRect,
                  boundingClientRect: en.boundingClientRect,
                  relativeRect: en.rootBounds,
                  time: Date.now()
                });
              }
            },
            {
              root: rootEl || null,
              rootMargin: `${m.top || 0}px ${m.right || 0}px ${m.bottom || 0}px ${m.left || 0}px`,
              threshold: o.thresholds || [0]
            }
          );
          const targets = o.observeAll ? root.querySelectorAll(sel) : [root.querySelector(sel)];
          targets.forEach((t) => t && io.observe(t));
          observers.push(io);
        }, 0);
        return self;
      },
      disconnect() {
        observers.forEach((io) => io.disconnect());
      }
    };
    return self;
  };
  W.makeEventChannel = function (events) {
    const listeners = {};
    const map = Object.assign({}, events || {});
    return {
      emit(name, data) {
        (listeners[name] || []).forEach((f) => f(data));
        if (map[name]) map[name](data);
      },
      on(name, fn) {
        (listeners[name] = listeners[name] || []).push(fn);
      },
      once(name, fn) {
        const w = (d) => {
          this.off(name, w);
          fn(d);
        };
        this.on(name, w);
      },
      off(name, fn) {
        listeners[name] = (listeners[name] || []).filter((f) => f !== fn);
      }
    };
  };

  W.openType = function (el, type) {
    W.record('openType', { type });
    const top = stack[stack.length - 1];
    if (type === 'share' && top) {
      const r = top.ctl.callMethod('onShareAppMessage', [{ from: 'button', target: el.__wxData }]);
      showToast({ title: N.shared, icon: 'none' });
      return r;
    }
    if (type === 'chooseAvatar') return W.emit(el, 'chooseavatar', { avatarUrl: '' });
    if (type === 'getPhoneNumber' || type === 'getRealtimePhoneNumber')
      return W.emit(el, type.toLowerCase(), { errMsg: 'getPhoneNumber:fail 预览器不支持' });
    if (type === 'agreePrivacyAuthorization') return W.emit(el, 'agreeprivacyauthorization', {});
    showToast({ title: N.openType + type, icon: 'none' });
  };

  /* ---------------- wx 对象 ---------------- */
  const listeners = { theme: [], appShow: [], appHide: [], error: [], network: [], resize: [] };
  const baseInfo = () => ({
    SDKVersion: '3.8.12',
    enableDebug: false,
    host: { env: 'WeChat' },
    language: W.lang,
    version: '8.0.54',
    theme: W.theme,
    fontSizeSetting: 16
  });
  const windowInfo = () => {
    const top = stack[stack.length - 1];
    const custom = top ? top.custom : false;
    return {
      pixelRatio: dev.dpr,
      screenWidth: dev.width,
      screenHeight: dev.height,
      windowWidth: dev.width,
      windowHeight: dev.height - (custom ? 0 : navH),
      statusBarHeight: dev.status,
      safeArea: {
        left: 0,
        right: dev.width,
        top: dev.status,
        bottom: dev.height - dev.safeBottom,
        width: dev.width,
        height: dev.height - dev.safeBottom - dev.status
      },
      screenTop: custom ? 0 : navH
    };
  };
  const deviceInfo = () => ({
    abi: '',
    benchmarkLevel: 30,
    brand: dev.platform === 'ios' ? 'iPhone' : 'Android',
    model: dev.name,
    system: dev.system,
    platform: W.shotMode ? dev.platform : dev.platform,
    memorySize: 8192
  });

  const wxImpl = {
    // 路由
    navigateTo: api('navigateTo', navigateTo),
    navigateBack: api('navigateBack', navigateBack),
    switchTab: api('switchTab', switchTab),
    redirectTo: api('redirectTo', redirectTo),
    reLaunch: api('reLaunch', reLaunch),
    navigateToMiniProgram: api('navigateToMiniProgram', (o) => {
      W.record('navigateToMiniProgram', { appId: o.appId });
      showToast({ title: N.openApp, icon: 'none' });
    }),
    // 界面
    showToast: api('showToast', (o) => showToast(o)),
    hideToast: api('hideToast', () => hideToast()),
    showLoading: api('showLoading', (o) => showToast({ title: o.title, icon: 'loading', mask: o.mask, duration: 0 })),
    hideLoading: api('hideLoading', () => hideToast()),
    showModal: api('showModal', (o) => showModal(o)),
    showActionSheet: api('showActionSheet', (o) => showActionSheet(o)),
    setNavigationBarTitle: api('setNavigationBarTitle', (o) => {
      const top = stack[stack.length - 1];
      if (top) W.shell.updateNav(top.ctl, { title: o.title });
    }),
    setNavigationBarColor: api('setNavigationBarColor', (o) => {
      const top = stack[stack.length - 1];
      if (top) W.shell.updateNav(top.ctl, { frontColor: o.frontColor, backgroundColor: o.backgroundColor });
    }),
    showNavigationBarLoading: api('showNavigationBarLoading', () => {
      const top = stack[stack.length - 1];
      if (top) W.shell.updateNav(top.ctl, { loading: true });
    }),
    hideNavigationBarLoading: api('hideNavigationBarLoading', () => {
      const top = stack[stack.length - 1];
      if (top) W.shell.updateNav(top.ctl, { loading: false });
    }),
    hideHomeButton: api('hideHomeButton', () => {}),
    setBackgroundColor: api('setBackgroundColor', (o) => {
      const top = stack[stack.length - 1];
      if (top && o.backgroundColor) top.dom.scroller.style.background = o.backgroundColor;
    }),
    setBackgroundTextStyle: api('setBackgroundTextStyle', () => {}),
    pageScrollTo: api('pageScrollTo', (o) => {
      W.record('pageScrollTo', { scrollTop: o.scrollTop, selector: o.selector });
      const top = stack[stack.length - 1];
      if (!top) return;
      const sc = top.dom.scroller;
      if (o.selector) {
        const t = top.ctl.root.querySelector(o.selector);
        if (t)
          sc.scrollTo({
            top: sc.scrollTop + t.getBoundingClientRect().top - sc.getBoundingClientRect().top + (o.offsetTop || 0),
            behavior: W.shotMode ? 'auto' : 'smooth'
          });
      } else sc.scrollTo({ top: +o.scrollTop || 0, behavior: W.shotMode || o.duration === 0 ? 'auto' : 'smooth' });
    }),
    startPullDownRefresh: api('startPullDownRefresh', () => {
      const top = stack[stack.length - 1];
      if (top) top.ctl.callMethod('onPullDownRefresh');
    }),
    stopPullDownRefresh: api('stopPullDownRefresh', () => {}),
    showTabBar: api('showTabBar', () => {}),
    hideTabBar: api('hideTabBar', () => {}),
    setTabBarBadge: api('setTabBarBadge', () => {}),
    removeTabBarBadge: api('removeTabBarBadge', () => {}),
    showTabBarRedDot: api('showTabBarRedDot', () => {}),
    hideTabBarRedDot: api('hideTabBarRedDot', () => {}),
    setTabBarStyle: api('setTabBarStyle', () => {}),
    setTabBarItem: api('setTabBarItem', () => {}),
    nextTick: (fn) => setTimeout(fn, 0),
    createSelectorQuery: () => W.createSelectorQuery(),
    createIntersectionObserver: (inst, o) => W.createIntersectionObserver(inst, o),
    createAnimation: () => {
      const a = {
        export: () => ({ actions: [] }),
        step: () => a
      };
      return new Proxy(a, { get: (t, k) => (k in t ? t[k] : () => a) });
    },
    getMenuButtonBoundingClientRect: () => Object.assign({}, capRect),
    // 系统信息
    getSystemInfoSync: () => Object.assign({}, deviceInfo(), windowInfo(), baseInfo(), { platform: dev.platform }),
    getSystemInfo: api('getSystemInfo', () =>
      ok('getSystemInfo', Object.assign({}, deviceInfo(), windowInfo(), baseInfo()))
    ),
    getSystemInfoAsync: api('getSystemInfoAsync', () =>
      ok('getSystemInfoAsync', Object.assign({}, deviceInfo(), windowInfo(), baseInfo()))
    ),
    getWindowInfo: () => windowInfo(),
    getDeviceInfo: () => deviceInfo(),
    getAppBaseInfo: () => baseInfo(),
    getSystemSetting: () => ({
      bluetoothEnabled: false,
      locationEnabled: false,
      wifiEnabled: true,
      deviceOrientation: 'portrait'
    }),
    getAppAuthorizeSetting: () => ({
      albumAuthorized: 'authorized',
      cameraAuthorized: 'not determined',
      clipboardAuthorized: 'authorized',
      notificationAuthorized: 'authorized'
    }),
    getAccountInfoSync: () => ({
      miniProgram: { appId: 'wx-preview-appid', envVersion: 'develop', version: '' },
      plugin: {}
    }),
    getLaunchOptionsSync: () => ({ path: stack[0] ? stack[0].route : '', query: {}, scene: 1001, referrerInfo: {} }),
    getEnterOptionsSync: () => ({ path: stack[0] ? stack[0].route : '', query: {}, scene: 1001, referrerInfo: {} }),
    canIUse: () => true,
    getUpdateManager: () => ({ onCheckForUpdate() {}, onUpdateReady() {}, onUpdateFailed() {}, applyUpdate() {} }),
    onThemeChange: (fn) => listeners.theme.push(fn),
    offThemeChange: (fn) => (listeners.theme = listeners.theme.filter((f) => f !== fn)),
    onAppShow: (fn) => listeners.appShow.push(fn),
    offAppShow: (fn) => (listeners.appShow = listeners.appShow.filter((f) => f !== fn)),
    onAppHide: (fn) => listeners.appHide.push(fn),
    offAppHide: (fn) => (listeners.appHide = listeners.appHide.filter((f) => f !== fn)),
    onError: (fn) => listeners.error.push(fn),
    offError: () => {},
    onUnhandledRejection: () => {},
    onPageNotFound: () => {},
    onWindowResize: (fn) => listeners.resize.push(fn),
    offWindowResize: () => {},
    onMemoryWarning: () => {},
    onNetworkStatusChange: (fn) => listeners.network.push(fn),
    offNetworkStatusChange: () => {},
    getNetworkType: api('getNetworkType', () => ok('getNetworkType', { networkType: 'wifi', signalStrength: 4 })),
    // 存储
    setStorageSync: (k, v) => {
      storage.set(k, v);
      W.record('storage', { op: 'set', key: k });
    },
    getStorageSync: (k) => storage.get(k),
    removeStorageSync: (k) => {
      storage.remove(k);
      W.record('storage', { op: 'remove', key: k });
    },
    clearStorageSync: () => {
      storage.clear();
      W.record('storage', { op: 'clear' });
    },
    getStorageInfoSync: () => storage.info(),
    setStorage: api('setStorage', (o) => wxImpl.setStorageSync(o.key, o.data)),
    getStorage: api('getStorage', (o) =>
      storage.has(o.key)
        ? ok('getStorage', { data: wxImpl.getStorageSync(o.key) })
        : rej('getStorage', 'data not found')
    ),
    removeStorage: api('removeStorage', (o) => wxImpl.removeStorageSync(o.key)),
    clearStorage: api('clearStorage', () => wxImpl.clearStorageSync()),
    getStorageInfo: api('getStorageInfo', () => ok('getStorageInfo', wxImpl.getStorageInfoSync())),
    // 剪贴板与反馈
    setClipboardData: api('setClipboardData', (o) => {
      W.clipboard = String(o.data);
      W.record('clipboard', { length: String(o.data).length });
      showToast({ title: N.copied, icon: 'none' });
    }),
    getClipboardData: api('getClipboardData', () => ok('getClipboardData', { data: W.clipboard || '' })),
    vibrateShort: api('vibrateShort', () => W.record('vibrate', {})),
    vibrateLong: api('vibrateLong', () => W.record('vibrate', {})),
    makePhoneCall: api('makePhoneCall', (o) => {
      W.record('phoneCall', {});
      showToast({ title: N.call + o.phoneNumber, icon: 'none' });
    }),
    setKeepScreenOn: api('setKeepScreenOn', () => {}),
    setScreenBrightness: api('setScreenBrightness', () => {}),
    loadFontFace: api('loadFontFace', () => {}),
    reportEvent: () => {},
    reportAnalytics: () => {},
    reportMonitor: () => {},
    getLogManager: () => ({ log: console.log, info: console.info, warn: console.warn, debug: console.debug }),
    getRealtimeLogManager: () => ({
      info: console.info,
      warn: console.warn,
      error: console.error,
      setFilterMsg() {},
      addFilterMsg() {},
      in: () => wxImpl.getRealtimeLogManager()
    }),
    // 媒体与文件：预览器里一律失败或提示
    previewImage: api('previewImage', (o) => {
      W.record('previewImage', { count: (o.urls || []).length });
      showToast({ title: N.previewImage, icon: 'none' });
    }),
    saveImageToPhotosAlbum: api('saveImageToPhotosAlbum', () => W.record('saveImage', {})),
    chooseImage: api('chooseImage', () => rej('chooseImage', 'cancel')),
    chooseMedia: api('chooseMedia', () => rej('chooseMedia', 'cancel')),
    chooseMessageFile: api('chooseMessageFile', () => rej('chooseMessageFile', 'cancel')),
    downloadFile: api('downloadFile', () => rej('downloadFile', '预览器不下载文件')),
    uploadFile: api('uploadFile', () => rej('uploadFile', '预览器不上传文件')),
    request: api('request', (o) => {
      W.record('request', { url: o.url });
      if (W.mockRequest) return W.mockRequest(o);
      return rej('request', '预览器不发网络请求');
    }),
    openDocument: api('openDocument', () => rej('openDocument', '预览器不支持')),
    shareFileMessage: api('shareFileMessage', () => rej('shareFileMessage', '预览器不支持')),
    canvasToTempFilePath: api('canvasToTempFilePath', () => rej('canvasToTempFilePath', '预览器不支持')),
    getFileSystemManager: () => ({
      writeFileSync() {},
      readFileSync() {
        throw new Error('预览器没有文件系统');
      },
      writeFile: (o) => o && o.fail && o.fail({ errMsg: 'writeFile:fail 预览器没有文件系统' }),
      readFile: (o) => o && o.fail && o.fail({ errMsg: 'readFile:fail 预览器没有文件系统' }),
      accessSync() {
        throw new Error('no such file');
      },
      mkdirSync() {},
      unlinkSync() {}
    }),
    env: { USER_DATA_PATH: 'wxfile://usr' },
    login: api('login', () => rej('login', '预览器不支持登录')),
    getUserProfile: api('getUserProfile', () => rej('getUserProfile', '预览器不支持')),
    getSetting: api('getSetting', () => ok('getSetting', { authSetting: {} })),
    openSetting: api('openSetting', () => ok('openSetting', { authSetting: {} })),
    authorize: api('authorize', () => {}),
    requirePrivacyAuthorize: api('requirePrivacyAuthorize', () => {}),
    getPrivacySetting: api('getPrivacySetting', () =>
      ok('getPrivacySetting', { needAuthorization: false, privacyContractName: '' })
    ),
    onNeedPrivacyAuthorization: () => {},
    showShareMenu: api('showShareMenu', () => {}),
    hideShareMenu: api('hideShareMenu', () => {}),
    updateShareMenu: api('updateShareMenu', () => {}),
    createInnerAudioContext: () => new Proxy({}, { get: () => () => {} }),
    getBackgroundAudioManager: () => new Proxy({}, { get: () => () => {} }),
    createCanvasContext: () => new Proxy({}, { get: () => () => {} }),
    getBatteryInfoSync: () => ({ level: 100, isCharging: false }),
    // 云开发：预览器不连云，调用一律失败（业务代码应走演示模式）
    cloud: {
      init() {},
      callFunction: api('cloud.callFunction', () => rej('cloud.callFunction', '预览器未连接云开发')),
      callContainer: api('cloud.callContainer', () => rej('cloud.callContainer', '预览器未连接云开发')),
      uploadFile: api('cloud.uploadFile', () => rej('cloud.uploadFile', '预览器未连接云开发')),
      downloadFile: api('cloud.downloadFile', () => rej('cloud.downloadFile', '预览器未连接云开发')),
      getTempFileURL: api('cloud.getTempFileURL', () => rej('cloud.getTempFileURL', '预览器未连接云开发')),
      database() {
        throw new Error('预览器未连接云开发');
      },
      extend: {}
    }
  };
  W.wxImpl = wxImpl;
  const wx = new Proxy(wxImpl, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      W.warn('未模拟的 wx API：wx.' + k);
      return function (o) {
        W.record('unmockedApi', { name: k });
        const r = fail(k, '预览器未模拟此接口');
        if (o && o.fail) o.fail(r);
        if (o && o.complete) o.complete(r);
        return o && (o.success || o.fail) ? undefined : Promise.reject(r);
      };
    }
  });

  /* ---------------- 全局 ---------------- */
  let appInst = null;
  const globals = {
    App(def) {
      appInst = def || {};
    },
    Page: W.globalsBase.Page,
    Component: W.globalsBase.Component,
    Behavior: W.globalsBase.Behavior,
    getApp: () => appInst,
    getCurrentPages: () => stack.map((e) => e.ctl.instance),
    wx,
    requirePlugin: () => ({}),
    __wxConfig: { envVersion: 'develop', platform: dev.platform, theme: W.theme },
    global: window
  };
  W.globals = globals;
  window.wx = wx;
  window.getApp = globals.getApp;
  window.getCurrentPages = globals.getCurrentPages;

  /* ---------------- 主题切换（预览器工具栏 / 脚本调用） ---------------- */
  W.setTheme = function (t) {
    W.theme = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', W.theme);
    // 重建所有样式表（媒体查询条件已替换）
    for (const key of Object.keys(W.sheetCache)) {
      const src = key === '__builtins' ? W.builtinCss : key === '__frame' ? W.frameCss : W.wxsss[key];
      if (src != null) W.sheetCache[key].replaceSync(W.convertCss(src));
    }
    for (const fn of listeners.theme.slice()) {
      try {
        fn({ theme: W.theme });
      } catch (e) {
        W.reportError('onThemeChange', e);
      }
    }
    if (appInst && appInst.onThemeChange) appInst.onThemeChange({ theme: W.theme });
    for (const e of stack) {
      e.ctl.callMethod('onThemeChange', [{ theme: W.theme }]);
      const c = pageConf(e.route);
      Object.assign(e.nav, {
        frontColor: c.navigationBarTextStyle === 'black' ? '#000000' : '#ffffff',
        backgroundColor: c.navigationBarBackgroundColor
      });
      applyNav(e);
    }
  };

  /* ---------------- 手势：tap / longpress / touch / hover ---------------- */
  let downInfo = null;
  let lpTimer = null;
  let suppressTap = false;
  // 事件目标可能在多层组件的 shadow root 里：沿着 parentNode / host 一路往上找外壳
  const inApp = (t) => {
    for (let n = t; n; n = n.parentNode || n.host) if (n === screen) return true;
    return false;
  };
  const touchOf = (e) => [
    { identifier: 0, pageX: e.clientX, pageY: e.clientY, clientX: e.clientX, clientY: e.clientY, force: 1 }
  ];
  function dispatchWx(target, name, detail, touches) {
    target.dispatchEvent(
      new CustomEvent('wx-' + name, {
        bubbles: true,
        composed: true,
        cancelable: true,
        detail: { detail, touches, changedTouches: touches }
      })
    );
  }
  function hoverTargets(path) {
    const list = [];
    for (const n of path) {
      if (!n.__props) continue;
      const tag = n.tagName;
      let hc = n.__props['hover-class'];
      if (hc === undefined && tag === 'WX-BUTTON') hc = 'button-hover';
      if (hc === undefined && tag === 'WX-NAVIGATOR') hc = 'navigator-hover';
      if (hc && hc !== 'none' && !(n.__props.disabled && n.__props.disabled !== 'false')) {
        list.push([n, String(hc)]);
        if (n.__props['hover-stop-propagation']) break;
      }
    }
    return list;
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      const path = e.composedPath();
      const t = path[0];
      if (!(t instanceof Element) || !inApp(t)) return;
      downInfo = { x: e.clientX, y: e.clientY, target: t, time: Date.now() };
      W.longpressHandled = false;
      dispatchWx(t, 'touchstart', {}, touchOf(e));
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => {
        if (!downInfo) return;
        dispatchWx(t, 'longpress', { x: downInfo.x, y: downInfo.y }, touchOf(e));
        if (W.longpressHandled) suppressTap = true;
      }, 350);
      const hov = hoverTargets(path);
      for (const [n, cls] of hov) {
        n.__hoverOn = cls;
        n.classList.add(...cls.split(/\s+/).filter(Boolean));
      }
      downInfo.hover = hov;
    },
    true
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!downInfo) return;
      if (Math.abs(e.clientX - downInfo.x) > 10 || Math.abs(e.clientY - downInfo.y) > 10) clearTimeout(lpTimer);
      dispatchWx(downInfo.target, 'touchmove', {}, touchOf(e));
    },
    true
  );
  const endPress = (e, cancel) => {
    clearTimeout(lpTimer);
    if (!downInfo) return;
    dispatchWx(downInfo.target, cancel ? 'touchcancel' : 'touchend', {}, touchOf(e));
    const hov = downInfo.hover || [];
    setTimeout(() => {
      for (const [n, cls] of hov) {
        n.__hoverOn = '';
        n.classList.remove(...cls.split(/\s+/).filter(Boolean));
      }
    }, 120);
    downInfo = null;
  };
  document.addEventListener('pointerup', (e) => endPress(e, false), true);
  document.addEventListener('pointercancel', (e) => endPress(e, true), true);
  document.addEventListener(
    'click',
    (e) => {
      const t = e.composedPath()[0];
      if (!(t instanceof Element) || !inApp(t)) return;
      if (t.closest && (t.closest('.wxp-nav') || t.closest('#wxp-capsule'))) return;
      if (suppressTap) {
        suppressTap = false;
        return;
      }
      dispatchWx(t, 'tap', { x: e.clientX, y: e.clientY }, touchOf(e));
    },
    true
  );
  capsule.addEventListener('click', () => {
    W.record('capsule', {});
    showActionSheet({ itemList: N.menu }).then(
      (r) => {
        if (r.tapIndex === 3) wxImpl.reLaunch({ url: '/' + (stack[0] ? stack[0].route : appJson.pages[0]) });
      },
      () => {}
    );
  });

  /* ---------------- 启动 ---------------- */
  W.boot = function () {
    if (W.warnings && W.warnings.length) W.warnings.forEach((w) => W.warn('编译：' + w));
    if (!W.modules['app.js']) W.warn('没有 app.js');
    else W.loadModule('app.js');
    appInst = appInst || {};
    const launch = {
      path: params.get('page') || appJson.entryPagePath || (appJson.pages || [])[0],
      query: {},
      scene: 1001
    };
    try {
      if (appInst.onLaunch) appInst.onLaunch.call(appInst, launch);
      if (appInst.onShow) appInst.onShow.call(appInst, launch);
    } catch (e) {
      W.reportError('App.onLaunch', e);
    }
    const route = String(launch.path || '').replace(/^\//, '');
    const q = params.get('q') || '';
    const url = '/' + route + (q ? '?' + q : '');
    if (isTab(route)) wxImpl.switchTab({ url: '/' + route });
    else wxImpl.reLaunch({ url });
    W.booted = true;
  };

  // 给自动化脚本用的入口
  window.__wxPreview = {
    get W() {
      return W;
    },
    stack: () => stack.map((e) => ({ route: e.route, query: e.query })),
    effects: () => W.effects.slice(),
    clearEffects: () => (W.effects.length = 0),
    errors: () => W.errors.slice(),
    navigate: (url) => wxImpl.reLaunch({ url }),
    switchTab: (url) => wxImpl.switchTab({ url }),
    setTheme: (t) => W.setTheme(t),
    closeDialogs: () => {
      if (W.pendingDialog) {
        const d = W.pendingDialog;
        W.pendingDialog = null;
        try {
          d.cancel();
        } catch (e) {
          /* 忽略 */
        }
      }
      hideToast();
      overlay.innerHTML = '';
    },
    topPage: () => (stack.length ? stack[stack.length - 1] : null),
    // 调试用：当前存储的全部内容（读出来的副本，Date 仍是 Date）
    storage: () => Object.fromEntries(storage.info().keys.map((k) => [k, storage.get(k)])),
    resetStorage: (s) => storage.reset(s || {})
  };
})();
