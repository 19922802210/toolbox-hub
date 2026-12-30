/* 启动入口：页面加载完成后初始化应用 */
(function () {
  'use strict';
  function start() {
    window.ShiftApp.init();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
