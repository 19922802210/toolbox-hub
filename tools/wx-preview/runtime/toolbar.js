/* 预览器工具栏（截图模式不显示）：切主题、换设备、跳页面 */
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
  add('切换深 / 浅色', () => window.__wxPreview.setTheme(window.__wx.theme === 'dark' ? 'light' : 'dark'));
  for (const d of ['iphone14', 'iphonese', 'android', 'ipad']) add('设备：' + d, () => go('device', d));
  fetch('/__pages.json')
    .then((r) => r.json())
    .then((info) => {
      for (const p of info.pages) add(p, () => window.__wxPreview.navigate('/' + p));
    });
})();
