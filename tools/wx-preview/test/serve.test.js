'use strict';
// 预览服务的安全回归测试（审查 U-01～U-05）：只用 Node 内置模块，在临时目录里起服务
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { start, safeJoin, isLocalHost } = require('../serve');

function request(port, pathname, host) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: pathname, headers: { Host: host || `127.0.0.1:${port}` } },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}

let tmp;
let server;
let port;

test.before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wxp-serve-'));
  const mini = path.join(tmp, 'mini');
  const priv = path.join(tmp, 'mini-private');
  fs.mkdirSync(path.join(mini, 'pages', 'index'), { recursive: true });
  fs.mkdirSync(priv);
  fs.writeFileSync(path.join(mini, 'app.json'), JSON.stringify({ pages: ['pages/index/index'] }));
  fs.writeFileSync(path.join(mini, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  fs.writeFileSync(path.join(priv, 'config.js'), 'module.exports = { secretish: 1 };');
  server = await start(mini, 0);
  port = server.address().port;
});

test.after(() => {
  if (server) server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('safeJoin：只放行根目录里面的路径（带分隔符比较）', () => {
  const base = path.resolve('/a/mini');
  assert.equal(safeJoin(base, 'x/y.png'), path.join(base, 'x/y.png'));
  assert.equal(safeJoin(base, '../mini-private/config.js'), null);
  assert.equal(safeJoin(base, '../../etc/passwd'), null);
});

test('isLocalHost：只认本机地址', () => {
  assert.ok(isLocalHost('127.0.0.1:5178'));
  assert.ok(isLocalHost('localhost'));
  assert.ok(isLocalHost('[::1]:80'));
  assert.ok(!isLocalHost('evil.example'));
  assert.ok(!isLocalHost('127.0.0.1.evil.example:5178'));
  assert.ok(!isLocalHost(''));
});

test('U-01：编码过的 ../ 读不到隔壁目录', async () => {
  const r = await request(port, '/__mp/..%2fmini-private%2fconfig.js');
  assert.equal(r.status, 404);
  assert.doesNotMatch(r.body, /secretish/);
});

test('U-02：坏编码返回 400，服务不退出', async () => {
  assert.equal((await request(port, '/__mp/%E0%A4%A')).status, 400);
  assert.equal((await request(port, '/__mp/logo.svg')).status, 200);
});

test('U-03：请求目录返回 404，服务不退出', async () => {
  assert.equal((await request(port, '/__wxp/')).status, 404);
  assert.equal((await request(port, '/__wxp/fonts/')).status, 404);
  assert.equal((await request(port, '/__mp/pages')).status, 404);
  assert.equal((await request(port, '/')).status, 200);
});

test('U-04：Host 不是本机时拒绝（防 DNS 重绑定）', async () => {
  assert.equal((await request(port, '/__mp/logo.svg', 'evil.example')).status, 403);
  assert.equal((await request(port, '/', 'evil.example:' + port)).status, 403);
});

test('正常请求：打包脚本和静态文件可用', async () => {
  const b = await request(port, '/__bundle.js');
  assert.equal(b.status, 200);
  assert.match(b.body, /__wx\.json\("app\.json"/);
  const svg = await request(port, '/__mp/logo.svg');
  assert.equal(svg.status, 200);
});
