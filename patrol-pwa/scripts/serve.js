#!/usr/bin/env node
'use strict';
/**
 * 本地静态服务器：只用 Node 内置模块，用于「安装到桌面」和离线测试（Service Worker 只能在 http(s) 下注册）。
 *
 * 用法：
 *   npm run serve                     监听 127.0.0.1:8080（被占用时自动换一个空闲端口）
 *   npm run serve -- --port 0         让系统分配端口
 *   npm run serve -- --host 0.0.0.0   允许局域网访问（注意：手机通过局域网 IP 访问不是 https，浏览器不会启用离线缓存和安装，见 README）
 *
 * 安全：只响应 GET / HEAD；路径限制在模块目录内；不提供以 . 开头的文件和目录；不列目录。
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

/** 把 URL 路径解析成模块目录里的文件；越界或含隐藏段返回 null */
function resolvePath(root, urlPath) {
  let p;
  try {
    p = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  } catch (e) {
    return null;
  }
  if (p.includes('\0')) return null;
  const segments = p.split('/').filter(Boolean);
  if (segments.some((s) => s.startsWith('.'))) return null;
  const abs = path.resolve(root, '.' + path.sep + segments.join(path.sep));
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}

/**
 * 创建服务器（不监听）。
 * @param {{root?:string, log?:boolean}} [opts]
 * @returns {http.Server}
 */
function createServer(opts) {
  const o = opts || {};
  const root = path.resolve(o.root || ROOT);
  return http.createServer((req, res) => {
    const send = (status, body, headers) => {
      res.writeHead(
        status,
        Object.assign({ 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' }, headers)
      );
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    let file = resolvePath(root, req.url || '/');
    if (!file) return send(404, 'Not Found');
    fs.stat(file, (err, st) => {
      if (!err && st.isDirectory()) {
        file = path.join(file, 'index.html');
        try {
          st = fs.statSync(file);
        } catch (e) {
          return send(404, 'Not Found');
        }
      } else if (err) return send(404, 'Not Found');
      if (!st.isFile()) return send(404, 'Not Found');
      const ext = path.extname(file).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': st.size,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        // 开发服务器不让浏览器 HTTP 缓存，离线缓存交给 Service Worker
        'Cache-Control': 'no-cache'
      };
      if (path.basename(file) === 'sw.js') headers['Service-Worker-Allowed'] = './';
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(file);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
      if (o.log) console.log(new Date().toISOString(), req.method, req.url);
      return undefined;
    });
    return undefined;
  });
}

/**
 * 开始监听；端口被占用且没有明确指定端口时，改用系统分配的空闲端口。
 * @returns {Promise<{port:number, host:string, url:string}>}
 */
function listen(server, port, host, allowFallback) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      if (err.code === 'EADDRINUSE' && allowFallback) {
        server.removeListener('error', onError);
        resolve(listen(server, 0, host, false));
      } else reject(err);
    };
    server.once('error', onError);
    server.listen(port, host, () => {
      server.removeListener('error', onError);
      const addr = server.address();
      const shown = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
      resolve({
        port: addr.port,
        host,
        url: 'http://' + (shown.includes(':') ? '[' + shown + ']' : shown) + ':' + addr.port + '/'
      });
    });
  });
}

function parseArgs(argv) {
  const args = {
    port: process.env.PORT ? Number(process.env.PORT) : 8080,
    host: '127.0.0.1',
    explicitPort: !!process.env.PORT,
    log: false
  };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port') {
      args.port = Number(argv[++i]);
      args.explicitPort = true;
    } else if (argv[i] === '--host') args.host = argv[++i];
    else if (argv[i] === '--log') args.log = true;
  }
  if (!Number.isInteger(args.port) || args.port < 0 || args.port > 65535) throw new Error('端口无效：' + args.port);
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const server = createServer({ log: args.log });
  const info = await listen(server, args.port, args.host, !args.explicitPort);
  console.log('物业安全巡检 PWA 已启动 / Patrol PWA is running:');
  console.log('  ' + info.url);
  if (args.host === '0.0.0.0' || args.host === '::') {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) {
        if (a.family === 'IPv4' && !a.internal)
          console.log('  http://' + a.address + ':' + info.port + '/  （局域网 / LAN）');
      }
    }
    console.log('提示：局域网 IP 不是 https，手机浏览器不会启用离线缓存和「安装」，业务功能照常可用。详见 README。');
  }
  console.log('按 Ctrl+C 停止 / Press Ctrl+C to stop.');
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
  });
}

module.exports = { createServer, listen, resolvePath, parseArgs, MIME, ROOT };
