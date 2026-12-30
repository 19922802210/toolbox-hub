/**
 * 首屏前执行：按保存的偏好设置主题、字号、语言，避免页面先白后黑地闪一下。
 * 偏好存在 localStorage（带版本号）；读不到或损坏时用默认值，损坏的原值另存一份不覆盖。
 */
(function (root) {
  'use strict';

  const KEY = 'patrol-pwa.prefs';
  const VERSION = 1;
  const DEFAULTS = { v: VERSION, theme: 'system', lang: '', large: false };

  function read() {
    let rawValue;
    try {
      rawValue = root.localStorage.getItem(KEY);
    } catch (e) {
      return { prefs: Object.assign({}, DEFAULTS), storage: false, corrupt: false };
    }
    if (!rawValue) return { prefs: Object.assign({}, DEFAULTS), storage: true, corrupt: false };
    try {
      const p = JSON.parse(rawValue);
      if (!p || typeof p !== 'object') throw new Error('bad');
      return { prefs: migrate(p), storage: true, corrupt: false };
    } catch (e) {
      try {
        root.localStorage.setItem(KEY + '.corrupt', rawValue);
      } catch (ignore) {
        // 写不进去就算了，至少不覆盖原值
      }
      return { prefs: Object.assign({}, DEFAULTS), storage: true, corrupt: true };
    }
  }

  /** 偏好的版本迁移：目前只有 v1；没有版本号的旧数据按 v1 处理 */
  function migrate(p) {
    const out = Object.assign({}, DEFAULTS, p);
    out.v = VERSION;
    if (!['system', 'light', 'dark'].includes(out.theme)) out.theme = 'system';
    if (!['zh', 'en', ''].includes(out.lang)) out.lang = '';
    out.large = !!out.large;
    return out;
  }

  function save(prefs) {
    try {
      root.localStorage.setItem(KEY, JSON.stringify(Object.assign({}, prefs, { v: VERSION })));
      return true;
    } catch (e) {
      return false;
    }
  }

  function systemDark() {
    return !!(root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  function resolvedTheme(theme) {
    if (theme === 'dark' || theme === 'light') return theme;
    return systemDark() ? 'dark' : 'light';
  }

  function apply(prefs, lang) {
    const el = root.document.documentElement;
    const theme = resolvedTheme(prefs.theme);
    el.setAttribute('data-theme', theme);
    el.setAttribute('data-size', prefs.large ? 'large' : 'normal');
    if (lang) el.setAttribute('lang', lang === 'en' ? 'en' : 'zh-CN');
    const meta = root.document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#121010' : '#f2620d');
  }

  const state = read();
  apply(state.prefs, state.prefs.lang);

  // 清单文件只在 http(s) 下挂载：双击打开（file://）时浏览器会因跨域拦截清单并在控制台报错
  if (/^https?:$/.test(root.location.protocol)) {
    const link = root.document.createElement('link');
    link.rel = 'manifest';
    link.href = 'manifest.webmanifest';
    root.document.head.appendChild(link);
  }
  root.PatrolBoot = { KEY, VERSION, read, save, apply, migrate, resolvedTheme, initial: state };
})(typeof self !== 'undefined' ? self : this);
