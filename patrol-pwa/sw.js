/**
 * Service Worker：应用外壳预缓存 + 离线优先。
 *
 * - 缓存名带版本号和构建指纹（BUILD 由 `npm run stamp` 按外壳文件内容计算写入），
 *   外壳任何文件变化都会得到新的缓存名，浏览器据此安装新版本；
 * - 新版本安装后进入等待状态，页面提示「刷新以更新」，用户点了才 skipWaiting 并刷新，不打断正在进行的巡检；
 * - 激活时删除本应用的旧缓存，不碰同源下其他应用的缓存；
 * - 请求策略：页面导航返回缓存的 index.html；同源静态文件缓存优先，没有再走网络并回填缓存；
 *   不缓存跨域请求和非 GET 请求（本应用本来也没有）。
 */
'use strict';

const VERSION = '0.1.0';
const BUILD = '0491b552f2';
const PREFIX = 'patrol-pwa-shell-';
const CACHE = PREFIX + VERSION + '-' + BUILD;

/** 应用外壳：单测会核对这个列表覆盖了 js / css / lib / icons 下的全部运行时文件 */
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/boot.js',
  './js/core/util.js',
  './js/core/schedule.js',
  './js/core/workorder.js',
  './js/core/store.js',
  './js/core/backup.js',
  './js/core/service.js',
  './js/core/stats.js',
  './js/core/chart-math.js',
  './js/core/image-math.js',
  './js/core/csv.js',
  './js/core/demo.js',
  './js/core/i18n.js',
  './js/i18n/zh.js',
  './js/i18n/en.js',
  './js/idb-store.js',
  './js/charts.js',
  './js/ui/ui.js',
  './js/ui/format.js',
  './js/ui/photos.js',
  './js/ui/scanner.js',
  './js/ui/export.js',
  './js/ui/view-today.js',
  './js/ui/view-run.js',
  './js/ui/view-tickets.js',
  './js/ui/view-stats.js',
  './js/ui/view-setup.js',
  './js/ui/view-labels.js',
  './js/ui/view-settings.js',
  './js/app.js',
  './lib/qrcode.js',
  './lib/xlsx.full.min.js',
  './icons/favicon-32.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        const hit = await cache.match('./index.html');
        if (hit) return hit;
        return fetch(req);
      })()
    );
    return;
  }
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    })()
  );
});

// 供单测读取（Service Worker 环境里没有 module，这一段不会执行）
if (typeof module === 'object' && module.exports) module.exports = { VERSION, BUILD, PREFIX, CACHE, SHELL };
