'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createServer, listen, resolvePath, parseArgs } = require('../scripts/serve.js');

const ROOT = path.join(__dirname, '..');

function request(port, method, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: rawPath }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('静态服务器：MIME、缓存头、Service Worker 头、目录默认页', async (t) => {
  const server = createServer();
  const info = await listen(server, 0, '127.0.0.1', false);
  t.after(() => server.close());
  assert.match(info.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  const get = (p) => request(info.port, 'GET', p);

  const root = await get('/');
  assert.equal(root.status, 200);
  assert.match(root.headers['content-type'], /^text\/html/);
  assert.match(String(root.body), /物业安全巡检/);

  const mf = await get('/manifest.webmanifest');
  assert.equal(mf.headers['content-type'], 'application/manifest+json; charset=utf-8');
  JSON.parse(String(mf.body));

  const sw = await get('/sw.js');
  assert.match(sw.headers['content-type'], /^text\/javascript/);
  assert.equal(sw.headers['cache-control'], 'no-cache');
  assert.equal(sw.headers['service-worker-allowed'], './');

  const js = await get('/js/app.js?v=1');
  assert.equal(js.status, 200, '忽略查询参数');
  assert.equal(js.headers['x-content-type-options'], 'nosniff');

  const png = await get('/icons/icon-192.png');
  assert.equal(png.headers['content-type'], 'image/png');
  assert.equal(Number(png.headers['content-length']), fs.statSync(path.join(ROOT, 'icons/icon-192.png')).size);

  const css = await get('/css/app.css');
  assert.match(css.headers['content-type'], /^text\/css/);
});

test('静态服务器：HEAD 无正文、只允许 GET/HEAD、404', async (t) => {
  const server = createServer();
  const info = await listen(server, 0, '127.0.0.1', false);
  t.after(() => server.close());
  const head = await request(info.port, 'HEAD', '/index.html');
  assert.equal(head.status, 200);
  assert.equal(head.body.length, 0);
  assert.ok(Number(head.headers['content-length']) > 0);
  const post = await request(info.port, 'POST', '/index.html');
  assert.equal(post.status, 405);
  assert.equal(post.headers.allow, 'GET, HEAD');
  assert.equal((await request(info.port, 'GET', '/nope.html')).status, 404);
});

test('静态服务器：路径穿越、隐藏文件、编码绕过都被拒绝', async (t) => {
  const server = createServer();
  const info = await listen(server, 0, '127.0.0.1', false);
  t.after(() => server.close());
  for (const p of [
    '/../package.json',
    '/%2e%2e/%2e%2e/etc/passwd',
    '/js/../../README.md',
    '/.tmp/x',
    '/.git/config',
    '/%00index.html',
    '/%E0%A4%A'
  ]) {
    const r = await request(info.port, 'GET', p);
    assert.equal(r.status, 404, p);
  }
  assert.equal(resolvePath(ROOT, '/js/app.js'), path.join(ROOT, 'js', 'app.js'));
  assert.equal(resolvePath(ROOT, '/a/../b'), null, '.. 段直接拒绝');
});

test('端口被占用时自动换端口（仅在没有明确指定端口时）', async (t) => {
  const a = createServer();
  const ia = await listen(a, 0, '127.0.0.1', false);
  t.after(() => a.close());
  const b = createServer();
  const ib = await listen(b, ia.port, '127.0.0.1', true);
  t.after(() => b.close());
  assert.notEqual(ib.port, ia.port);
  const c = createServer();
  await assert.rejects(listen(c, ia.port, '127.0.0.1', false), { code: 'EADDRINUSE' });
});

test('命令行参数', () => {
  const env = process.env.PORT;
  delete process.env.PORT;
  try {
    assert.deepEqual(parseArgs([]), { port: 8080, host: '127.0.0.1', explicitPort: false, log: false });
    assert.deepEqual(parseArgs(['--port', '0', '--host', '0.0.0.0', '--log']), {
      port: 0,
      host: '0.0.0.0',
      explicitPort: true,
      log: true
    });
    assert.throws(() => parseArgs(['--port', 'abc']));
  } finally {
    if (env !== undefined) process.env.PORT = env;
  }
});
