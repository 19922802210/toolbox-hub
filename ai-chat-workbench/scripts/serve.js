#!/usr/bin/env node
'use strict';
/**
 * 本地静态文件服务器（只用 Node 内置模块，只监听 127.0.0.1）。
 *
 * 为什么需要：双击打开 index.html 时页面来源是 file://，浏览器发出的 Origin 是 "null"；
 * 本机 Ollama 默认只放行 localhost / 127.0.0.1 来源。用这个脚本在 http://127.0.0.1:端口 打开工作台，
 * 就不用改 OLLAMA_ORIGINS。其余功能双击打开即可使用。
 *
 * 注意：浏览器按「来源」隔离存储，file:// 和 http://127.0.0.1:端口 是两份独立的数据，
 * 换端口也会换一份数据。所以这里默认用固定端口 5178；要换数据请先导出备份。
 *
 * 用法：node scripts/serve.js [--port 5178]
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

/**
 * 把请求路径解析成 ROOT 里的文件；越界、隐藏文件、不存在都返回 null。
 * @param {string} urlPath
 * @returns {string|null}
 */
function resolveFile(urlPath) {
  let p;
  try {
    p = decodeURIComponent(urlPath.split('?')[0]);
  } catch (e) {
    return null;
  }
  if (p.includes('\0')) return null;
  if (p === '/' || p === '') p = '/index.html';
  const file = path.resolve(ROOT, '.' + p);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return null;
  const rel = path.relative(ROOT, file);
  // 不提供隐藏文件、依赖目录和本机配置
  if (rel.split(path.sep).some((seg) => seg.startsWith('.') || seg === 'node_modules')) return null;
  if (/^config\.local\./.test(path.basename(file))) return null;
  try {
    if (!fs.statSync(file).isFile()) return null;
  } catch (e) {
    return null;
  }
  return file;
}

function createServer() {
  return http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-cache');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    const file = resolveFile(req.url || '/');
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(file).pipe(res);
  });
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--port');
  const port = i >= 0 ? Number(argv[i + 1]) : 5178;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error('端口必须是 0~65535 的整数 / --port must be an integer between 0 and 65535');
    process.exit(1);
  }
  const server = createServer();
  server.on('error', (e) => {
    if (e.code === 'EADDRINUSE') {
      console.error(
        '端口 ' + port + ' 已被占用，请换一个：npm run serve -- --port 5179（注意：换端口等于换一份浏览器数据）'
      );
      console.error(
        'Port ' +
          port +
          ' is in use. Try another one: npm run serve -- --port 5179 (a new port means separate browser data)'
      );
    } else console.error('启动失败 / Failed to start: ' + e.message);
    process.exitCode = 1;
  });
  server.listen(port, '127.0.0.1', () => {
    const p = server.address().port;
    console.log('AI 聊天工作台已启动 / AI Chat Workbench is running: http://127.0.0.1:' + p + '/');
    console.log('按 Ctrl+C 停止 / Press Ctrl+C to stop');
  });
}

module.exports = { createServer, resolveFile };
