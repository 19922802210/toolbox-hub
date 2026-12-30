/* 预览器工具栏（截图模式不显示）：切主题、换设备、换语言、跳页面。Preview toolbar: theme, device, language, pages. */
(function () {
  const bar = document.getElementById('wxp-toolbar');
  if (!bar || document.documentElement.hasAttribute('data-shot')) return;
  const params = new URLSearchParams(location.search);
  const go = (k, v) => {
    params.set(k, v);
    location.search = params.toString();
  };
  const add = (text, fn) => {
    const a = document.createElement('a');
    a.textContent = text;
    a.onclick = fn;
    bar.appendChild(a);
  };
  add('深 / 浅色 Theme', () => window.__wxPreview.setTheme(window.__wx.theme === 'dark' ? 'light' : 'dark'));
  for (const d of ['iphone14', 'iphonese', 'android', 'ipad']) add('设备 Device: ' + d, () => go('device', d));
  add('中文', () => go('lang', 'zh_CN'));
  add('English', () => go('lang', 'en'));
  fetch('/__pages.json')
    .then((r) => r.json())
    .then((info) => {
      for (const p of info.pages) add(p, () => window.__wxPreview.navigate('/' + p));
    });
})();
