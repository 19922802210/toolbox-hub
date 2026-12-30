#!/usr/bin/env node
'use strict';
/**
 * 本地静态服务器（只用 Node 内置模块）：用 http://127.0.0.1 打开时浏览器允许 Web Worker，求解在后台线程里跑。
 * 双击 index.html（file://）也能用，只是求解改在主线程分片执行。
 *
 * 用法：npm run serve            随机空闲端口
 *       PORT=8080 npm run serve  指定端口
 *       node scripts/serve.js --port 8080
 * 只监听 127.0.0.1，不对局域网开放；只读、只允许 GET / HEAD，禁止访问模块目录以外的文件。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

/**
 * 创建服务器（不监听），e2e 测试也用它。
 * @param {string} [root] 根目录
 * @returns {http.Server}
 */
function createServer(root) {
  const base = path.resolve(root || ROOT);
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end();
      return;
    }
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch (e) {
      res.writeHead(400);
      res.end('bad request');
      return;
    }
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.resolve(base, '.' + rel);
    // 防目录穿越：解析后的路径必须仍在根目录里；隐藏目录（.tmp 等）不提供
    if ((file !== base && !file.startsWith(base + path.sep)) || /[\\/]\./.test(file.slice(base.length))) {
      res.writeHead(403);
      res.end('forbidden');
      return;
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff'
      });
      if (req.method === 'HEAD') res.end();
      else fs.createReadStream(file).pipe(res);
    });
  });
}

function parsePort(argv, env) {
  const i = argv.indexOf('--port');
  const raw = i >= 0 ? argv[i + 1] : env.PORT;
  const n = raw === undefined ? 0 : Number(raw);
  return Number.isInteger(n) && n >= 0 && n < 65536 ? n : 0;
}

if (require.main === module) {
  const server = createServer(ROOT);
  server.listen(parsePort(process.argv.slice(2), process.env), '127.0.0.1', () => {
    const { port } = server.address();
    console.log('智能排班求解器 / Shift Scheduler: http://127.0.0.1:' + port + '/');
    console.log('按 Ctrl+C 停止 / Press Ctrl+C to stop.');
  });
}

module.exports = { createServer, parsePort };
