'use strict';
/**
 * Service Worker：外壳清单完整、构建指纹最新，并在模拟环境里跑一遍安装 / 激活 / 请求 / 更新。
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const stamp = require('../scripts/stamp-sw.js');

const ROOT = path.join(__dirname, '..');
const SW_SRC = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');

/** 在沙箱里执行 sw.js，拿到它导出的常量（Node 里没有 self，不能直接 require） */
function swConstants() {
  const ctx = vm.createContext({ module: { exports: {} }, self: { addEventListener() {} } });
  vm.runInContext(SW_SRC, ctx, { filename: 'sw.js' });
  return ctx.module.exports;
}
const { SHELL, CACHE, PREFIX } = swConstants();

function runtimeFiles() {
  const out = ['index.html', 'manifest.webmanifest'];
  const walk = (dir, re) => {
    for (const name of fs.readdirSync(path.join(ROOT, dir))) {
      const rel = dir + '/' + name;
      if (fs.statSync(path.join(ROOT, rel)).isDirectory()) walk(rel, re);
      else if (re.test(name)) out.push(rel);
    }
  };
  walk('js', /\.js$/);
  walk('css', /\.css$/);
  walk('lib', /\.js$/);
  walk('icons', /\.png$/);
  return out;
}

test('外壳清单覆盖全部运行时文件，且每一项都存在', () => {
  const listed = new Set(SHELL.map((u) => u.replace(/^\.\//, '')));
  for (const f of runtimeFiles()) assert.ok(listed.has(f), 'sw.js 的 SHELL 缺少 ' + f);
  for (const u of SHELL) {
    if (u === './') continue;
    assert.ok(fs.existsSync(path.join(ROOT, u)), '列在 SHELL 里但文件不存在：' + u);
  }
  assert.equal(new Set(SHELL).size, SHELL.length, '没有重复项');
});

test('构建指纹与外壳文件内容一致（改了外壳文件请运行 npm run stamp）', () => {
  assert.equal(stamp.currentBuild(), stamp.computeBuild(), '请运行 npm run stamp 更新 sw.js 的 BUILD');
  assert.match(CACHE, new RegExp('^' + PREFIX + '0\\.1\\.0-[0-9a-f]{10}$'));
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.ok(CACHE.includes(pkg.version), '缓存名带上 package.json 的版本号');
});

/** 极简的 Cache Storage / fetch 模拟 */
function makeEnv(origin) {
  const handlers = {};
  const stores = new Map();
  const network = [];
  class FakeRequest {
    constructor(input, init) {
      const u = typeof input === 'string' ? input : input.url;
      this.url = new URL(u, origin + '/').href;
      this.method = (init && init.method) || 'GET';
      this.mode = (init && init.mode) || 'cors';
    }
  }
  class FakeResponse {
    constructor(body, init) {
      this.body = body;
      this.status = (init && init.status) || 200;
      this.ok = this.status >= 200 && this.status < 300;
      this.type = (init && init.type) || 'basic';
    }
    clone() {
      return new FakeResponse(this.body, { status: this.status, type: this.type });
    }
  }
  const keyOf = (req, ignoreSearch) => {
    const u = new URL(typeof req === 'string' ? new URL(req, origin + '/').href : req.url);
    if (ignoreSearch) u.search = '';
    return u.href;
  };
  function cacheObj() {
    const map = new Map();
    return {
      map,
      async addAll(reqs) {
        for (const r of reqs) {
          const res = await env.fetch(r);
          if (!res.ok) throw new Error('addAll 失败：' + r.url);
          map.set(keyOf(r), res);
        }
      },
      async put(req, res) {
        map.set(keyOf(req), res);
      },
      async match(req, opts) {
        const want = keyOf(req, opts && opts.ignoreSearch);
        for (const [k, v] of map) {
          const kk = opts && opts.ignoreSearch ? keyOf(k, true) : k;
          if (kk === want) return v;
        }
        return undefined;
      }
    };
  }
  const env = {
    handlers,
    stores,
    network,
    skipped: false,
    claimed: false,
    Request: FakeRequest,
    Response: FakeResponse,
    URL,
    caches: {
      async open(name) {
        if (!stores.has(name)) stores.set(name, cacheObj());
        return stores.get(name);
      },
      async keys() {
        return Array.from(stores.keys());
      },
      async delete(name) {
        return stores.delete(name);
      }
    },
    async fetch(req) {
      const url = typeof req === 'string' ? req : req.url;
      network.push(url);
      if (env.offline) throw new TypeError('Failed to fetch');
      return new FakeResponse('net:' + url);
    },
    self: null
  };
  env.self = {
    location: new URL(origin + '/sw.js'),
    addEventListener: (type, fn) => (handlers[type] = fn),
    skipWaiting: () => {
      env.skipped = true;
    },
    clients: {
      claim: async () => {
        env.claimed = true;
      }
    }
  };
  return env;
}

async function dispatch(env, type, init) {
  let waited = null;
  let responded = null;
  const ev = Object.assign(
    {
      waitUntil: (p) => (waited = p),
      respondWith: (p) => (responded = p)
    },
    init || {}
  );
  env.handlers[type](ev);
  if (waited) await waited;
  return responded ? await responded : null;
}

function load(env) {
  const ctx = vm.createContext({
    self: env.self,
    caches: env.caches,
    fetch: env.fetch,
    Request: env.Request,
    Response: env.Response,
    URL: env.URL,
    Promise
  });
  vm.runInContext(SW_SRC, ctx, { filename: 'sw.js' });
}

test('模拟：安装预缓存外壳 → 激活清理旧缓存（不动别的应用）→ 接管页面', async () => {
  const env = makeEnv('http://127.0.0.1:9999');
  await env.caches.open('patrol-pwa-shell-0.0.9-old');
  await env.caches.open('other-app-cache');
  load(env);
  await dispatch(env, 'install');
  const cache = env.stores.get(CACHE);
  assert.ok(cache, '创建了当前版本的缓存');
  assert.equal(cache.map.size, SHELL.length);
  assert.ok(!env.skipped, '安装后不自动 skipWaiting，等用户确认更新');
  await dispatch(env, 'activate');
  const keys = await env.caches.keys();
  assert.ok(!keys.includes('patrol-pwa-shell-0.0.9-old'), '旧版本缓存被删除');
  assert.ok(keys.includes('other-app-cache'), '同源下其他应用的缓存保留');
  assert.ok(env.claimed);
});

test('模拟：离线优先——导航返回缓存的 index.html，静态文件缓存命中不走网络', async () => {
  const env = makeEnv('http://127.0.0.1:9999');
  load(env);
  await dispatch(env, 'install');
  env.network.length = 0;
  env.offline = true;
  const nav = await dispatch(env, 'fetch', { request: new env.Request('/index.html#/stats', { mode: 'navigate' }) });
  assert.match(nav.body, /index\.html$/);
  const deep = await dispatch(env, 'fetch', { request: new env.Request('/some/deep/link', { mode: 'navigate' }) });
  assert.match(deep.body, /index\.html$/, '任何页面导航都回到应用外壳');
  const js = await dispatch(env, 'fetch', { request: new env.Request('/js/app.js?v=2') });
  assert.match(js.body, /js\/app\.js$/, '忽略查询参数命中缓存');
  assert.deepEqual(env.network, [], '离线时没有发出网络请求');
});

test('模拟：缓存未命中走网络并回填；跨域和非 GET 请求不拦截', async () => {
  const env = makeEnv('http://127.0.0.1:9999');
  load(env);
  await dispatch(env, 'install');
  env.network.length = 0;
  const res = await dispatch(env, 'fetch', { request: new env.Request('/docs/design.md') });
  assert.match(res.body, /^net:/);
  assert.ok(env.stores.get(CACHE).map.has('http://127.0.0.1:9999/docs/design.md'), '回填缓存');
  assert.equal(await dispatch(env, 'fetch', { request: new env.Request('https://example.com/x.js') }), null);
  assert.equal(await dispatch(env, 'fetch', { request: new env.Request('/api', { method: 'POST' }) }), null);
});

test('模拟：页面发 SKIP_WAITING 后才切换到新版本', async () => {
  const env = makeEnv('http://127.0.0.1:9999');
  load(env);
  env.handlers.message({ data: { type: 'other' } });
  assert.equal(env.skipped, false);
  env.handlers.message({ data: { type: 'SKIP_WAITING' } });
  assert.equal(env.skipped, true);
});
