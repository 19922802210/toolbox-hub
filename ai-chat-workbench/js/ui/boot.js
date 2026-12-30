/**
 * 在样式生效前确定主题和语言，避免页面先闪一下浅色再变深色。
 * 只读 localStorage 里的界面偏好，读不到就跟随系统。
 */
(function () {
  'use strict';
  let prefs;
  try {
    prefs = JSON.parse(window.localStorage.getItem('aiwb.prefs') || '{}') || {};
  } catch (e) {
    prefs = {};
  }
  const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = prefs.theme === 'light' || prefs.theme === 'dark' ? prefs.theme : sysDark ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('lang', prefs.lang === 'en' ? 'en' : 'zh-CN');
})();
