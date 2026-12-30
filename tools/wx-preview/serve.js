#!/usr/bin/env node
/**
 * wx-preview 本地服务：node tools/wx-preview/serve.js <小程序根目录> [--port 5178]
 *
 * 浏览器打开 http://127.0.0.1:5178/?page=pages/home/index&theme=dark&device=iphone14
 * 参数：page 页面路径；q 页面 query（URL 编码）；theme light|dark；device iphone14|iphonese|iphone15promax|android|ipad；
 *       shot=1 截图模式（隐藏工具栏、关动画）；now=ISO 时间 固定时间；fresh=1 清空本地存储；storage=JSON 预置存储。
 * 只监听 127.0.0.1，不对外提供服务。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { build } = require('./lib/bundle');

const RUNTIME = path.join(__dirname, 'runtime');
const FONTS = path.join(__dirname, '.cache', 'fonts');
const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2'
};

const INDEX = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>wx-preview</title><link rel="stylesheet" href="/__wxp/shell.css"></head>
<body>
<div id="wxp-screen">
  <div id="wxp-status"></div>
  <div id="wxp-capsule"><span class="dots"><i></i><i></i><i></i></span><span class="sep"></span><span class="close"><i></i></span></div>
  <div id="wxp-overlay"></div>
  <div id="wxp-toast-layer"><div id="wxp-toast-mask"></div><div id="wxp-toast" class="wxp-toast"></div></div>
</div>
<div id="wxp-toolbar"></div>
<script src="/__wxp/core.js"></script>
<script src="/__wxp/safe-url.js"></script>
<script src="/__wxp/storage.js"></script>
<script src="/__wxp/builtins.js"></script>
<script src="/__wxp/styles.js"></script>
<script src="/__bundle.js"></script>
<script src="/__wxp/shell.js"></script>
<script src="/__wxp/toolbar.js"></script>
<script>document.fonts.load('16px "Noto Sans SC"').finally(function(){ __wx.boot(); });</script>
</body></html>`;

function send(res, code, type, body) {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

// 只允许 base 目录里面的路径。比较时必须带上分隔符：只比前缀的话，
// 根目录是 /a/mini 时 /a/mini-private/x 也会被放行（审查 U-01）
function safeJoin(base, rel) {
  const p = path.resolve(base, '.' + path.sep + rel);
  return p === base || p.startsWith(base + path.sep) ? p : null;
}

// 只接受 Host 为本机的请求。服务只监听 127.0.0.1，但不校验 Host 的话，
// 网页可以用 DNS 重绑定把自己的域名解析到 127.0.0.1，读走预览目录里的文件（包括本机真实的 config.js）（U-04）
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
function isLocalHost(hostHeader) {
  return LOCAL_HOSTS.has(
    String(hostHeader || '')
      .replace(/:\d+$/, '')
      .toLowerCase()
  );
}

// 只发送普通文件；目录、不存在的路径一律 404。读流出错时结束响应，不让进程崩溃（U-03）
function sendFile(res, file, type, cacheControl) {
  let st;
  try {
    st = fs.statSync(file);
  } catch (e) {
    st = null;
  }
  if (!st || !st.isFile()) return send(res, 404, 'text/plain', 'not found');
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': cacheControl });
  return fs
    .createReadStream(file)
    .on('error', () => res.destroy())
    .pipe(res);
}

function createServer(root) {
  return http.createServer((req, res) => {
    if (!isLocalHost(req.headers.host)) return send(res, 403, 'text/plain', 'forbidden host');
    try {
      // 坏编码（例如 %E0%A4%A）会让 decodeURIComponent 抛错，放在 try 里返回 400（U-02）
      const url = new URL(req.url, 'http://x');
      const p = decodeURIComponent(url.pathname);
      if (p === '/') return send(res, 200, TYPES['.html'], INDEX);
      if (p === '/__bundle.js') {
        const out = build(root);
        return send(res, 200, TYPES['.js'], out.code);
      }
      if (p === '/__pages.json') {
        const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
        const pages = (app.pages || []).slice();
        for (const sp of app.subPackages || app.subpackages || [])
          for (const sub of sp.pages || []) pages.push(sp.root.replace(/\/$/, '') + '/' + sub);
        return send(res, 200, TYPES['.json'], JSON.stringify({ pages, tabBar: app.tabBar || null }));
      }
      if (p === '/__wxp/styles.js') {
        const css = fs.readFileSync(path.join(RUNTIME, 'builtins.css'), 'utf8');
        const frame = fs.readFileSync(path.join(RUNTIME, 'frame.css'), 'utf8');
        return send(
          res,
          200,
          TYPES['.js'],
          `__wx.builtinCss = ${JSON.stringify(css)};\n__wx.frameCss = ${JSON.stringify(frame)};\n__wx.frameSheet = function(){ return __wx.sheetFromText('__frame', __wx.frameCss); };`
        );
      }
      if (p.startsWith('/__wxp/fonts/')) {
        const f = safeJoin(FONTS, p.slice('/__wxp/fonts/'.length));
        if (!f) return send(res, 404, 'text/plain', 'font not found');
        return sendFile(res, f, TYPES[path.extname(f)] || 'application/octet-stream', 'max-age=86400');
      }
      if (p.startsWith('/__wxp/')) {
        const f = safeJoin(RUNTIME, p.slice('/__wxp/'.length));
        if (!f) return send(res, 404, 'text/plain', 'not found');
        return sendFile(res, f, TYPES[path.extname(f)] || 'text/plain', 'no-store');
      }
      if (p.startsWith('/__mp/')) {
        const f = safeJoin(root, p.slice('/__mp/'.length));
        if (!f) return send(res, 404, 'text/plain', 'not found');
        return sendFile(res, f, TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'no-store');
      }
      return send(res, 404, 'text/plain', 'not found');
    } catch (e) {
      if (e instanceof URIError) return send(res, 400, 'text/plain', 'bad request');
      // 堆栈留在终端；浏览器里只给错误信息（编译 WXML 出错时开发者要看到原因），去掉本机路径（U-05）
      console.error(e);
      return send(
        res,
        500,
        'text/plain; charset=utf-8',
        String((e && e.message) || e)
          .split(path.dirname(root))
          .join('…')
      );
    }
  });
}

function start(root, port = 5178) {
  const abs = path.resolve(root);
  if (!fs.existsSync(path.join(abs, 'app.json'))) throw new Error('不是小程序根目录（缺少 app.json）：' + abs);
  const server = createServer(abs);
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const root = args.find((a) => !a.startsWith('--')) || path.join(__dirname, '../../miniprogram');
  const pi = args.indexOf('--port');
  const port = pi >= 0 ? +args[pi + 1] : 5178;
  start(root, port).then(() =>
    console.log(`wx-preview: http://127.0.0.1:${port}/  （根目录 root: ${path.resolve(root)}）`)
  );
}

module.exports = { start, createServer, safeJoin, isLocalHost };
