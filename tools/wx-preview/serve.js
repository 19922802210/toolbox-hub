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

function safeJoin(base, rel) {
  const p = path.normalize(path.join(base, rel));
  return p.startsWith(base) ? p : null;
}

function createServer(root) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = decodeURIComponent(url.pathname);
    try {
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
        if (f && fs.existsSync(f)) {
          res.writeHead(200, {
            'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream',
            'Cache-Control': 'max-age=86400'
          });
          return fs.createReadStream(f).pipe(res);
        }
        return send(res, 404, 'text/plain', 'font not found');
      }
      if (p.startsWith('/__wxp/')) {
        const f = safeJoin(RUNTIME, p.slice('/__wxp/'.length));
        if (f && fs.existsSync(f)) return send(res, 200, TYPES[path.extname(f)] || 'text/plain', fs.readFileSync(f));
        return send(res, 404, 'text/plain', 'not found');
      }
      if (p.startsWith('/__mp/')) {
        const f = safeJoin(root, p.slice('/__mp/'.length));
        if (f && fs.existsSync(f) && fs.statSync(f).isFile())
          return send(res, 200, TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', fs.readFileSync(f));
        return send(res, 404, 'text/plain', 'not found');
      }
      return send(res, 404, 'text/plain', 'not found');
    } catch (e) {
      return send(res, 500, 'text/plain; charset=utf-8', String(e && e.stack ? e.stack : e));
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
  start(root, port).then(() => console.log(`wx-preview: http://127.0.0.1:${port}/  （根目录 ${path.resolve(root)}）`));
}

module.exports = { start };
