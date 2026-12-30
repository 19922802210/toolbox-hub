/**
 * 首屏前执行：按保存的偏好设置主题和语言，避免页面先白后黑的闪烁。
 * 放在 <head> 里同步加载；只读 localStorage，不写入。
 */
(function () {
  'use strict';
  let prefs;
  try {
    prefs = JSON.parse(localStorage.getItem('dlb-kb:prefs') || '{}') || {};
  } catch (e) {
    prefs = {};
  }
  const root = document.documentElement;
  const theme = prefs.theme === 'light' || prefs.theme === 'dark' ? prefs.theme : null;
  const dark = theme
    ? theme === 'dark'
    : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  root.setAttribute('lang', prefs.lang === 'en' ? 'en' : 'zh-CN');
  if (typeof prefs.fontSize === 'number' && prefs.fontSize >= 12 && prefs.fontSize <= 24) {
    root.style.setProperty('--editor-font-size', prefs.fontSize + 'px');
  }
})();
