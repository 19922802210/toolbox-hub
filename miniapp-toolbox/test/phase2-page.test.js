// 二期页面：云同步页与设置页入口，用假 wx / 假 Page 走完整流程（Node 模拟，不是真机）：
// 默认关闭、开启二次确认、立即同步防重复、用量与占用三态、导出、删除二次确认、关闭、诊断、大批量删除、语言切换、错误态。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { USER_A, cloudEnv } = require('./phase2-helpers');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function setPath(obj, key, value) {
  const parts = key.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}

/**
 * 加载一个页面：假 wx（内存存储）、假 App、云同步实例接到内存「云端」。
 * @param {string} page 'cloud' | 'settings'
 */
function setup(page, { cloud = cloudEnv(), demo = false } = {}) {
  const store = new Map();
  const log = {
    toasts: [],
    confirms: [],
    confirm: true,
    clip: null,
    nav: [],
    menu: null,
    menuPick: null,
    refreshLang: 0
  };
  const app = {
    globalData: { theme: 'light', envId: demo ? '' : 'env-test', demo, version: '0.2.0' },
    themeListeners: [],
    langListeners: [],
    refreshTheme: () => 'light',
    refreshLang() {
      log.refreshLang += 1;
      return 'zh';
    }
  };
  global.getApp = () => app;
  global.wx = {
    getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
    setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
    removeStorageSync: (k) => store.delete(k),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    setNavigationBarColor() {},
    setNavigationBarTitle() {},
    setBackgroundColor() {},
    setBackgroundTextStyle() {},
    onAppHide() {},
    offAppHide() {},
    getAppBaseInfo: () => ({ SDKVersion: '3.17.4', language: 'zh_CN' }),
    showModal: (o) => {
      log.confirms.push(o.title);
      o.success({ confirm: typeof log.confirm === 'function' ? log.confirm(o) : log.confirm });
    },
    setClipboardData: (o) => {
      log.clip = o.data;
      o.success();
    },
    navigateTo: (o) => log.nav.push(o.url),
    switchTab: (o) => log.nav.push(o.url)
  };
  // 共享的存储实例走假 wx；云同步实例换成接到内存「云端」的版本
  for (const m of ['../utils/storage', '../services/cloud-sync', '../utils/page', `../pages/${page}/index`])
    delete require.cache[require.resolve(m)];
  const { storage } = require('../utils/storage');
  const modPath = require.resolve('../services/cloud-sync');
  const real = require(modPath);
  const sync = real.createCloudSync({
    storage,
    transport: cloud.transportFor(USER_A),
    isDemo: () => demo,
    now: cloud.now,
    demoDelay: 0
  });
  require.cache[modPath].exports = Object.assign(sync, { createCloudSync: real.createCloudSync });
  let def;
  global.Page = (d) => {
    def = d;
  };
  require(`../pages/${page}/index`);
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) => setPath(this.data, k, p[k]));
    },
    selectComponent(sel) {
      if (sel === '#dl-toast') return { show: (o) => log.toasts.push(o.text) };
      if (sel === '#dl-menu')
        return {
          open: (o) => {
            log.menu = o;
            return Promise.resolve(log.menuPick);
          }
        };
      return null;
    }
  });
  inst.onLoad({});
  inst.onShow();
  return { inst, log, store, app, cloud, sync, storage };
}

function cleanup() {
  delete global.Page;
  delete global.getApp;
  delete global.wx;
  for (const m of ['../utils/storage', '../services/cloud-sync', '../utils/page'])
    delete require.cache[require.resolve(m)];
}

const ev = (detail = {}, dataset = {}) => ({ detail, currentTarget: { dataset } });

test('云同步页：默认关闭，只显示说明；开启需要确认，取消则开关复位，不调用云端', async () => {
  const env = setup('cloud');
  try {
    const d = env.inst.data;
    assert.strictEqual(d.state, 'ready');
    assert.strictEqual(d.enabled, false);
    assert.strictEqual(d.badge.tone, 'off');
    assert.strictEqual(d.cost.length, 4);
    assert.match(d.cost[2], /12–19/);
    assert.strictEqual(d.privacy.length, 4);
    assert.strictEqual(d.everEnabled, false);
    env.log.confirm = false;
    await env.inst.onToggle(ev({ value: true }));
    assert.strictEqual(env.inst.data.enabled, false);
    assert.deepStrictEqual(env.log.confirms, ['开启云同步？']);
    assert.strictEqual(env.cloud.fake.stats.ops, 0, '取消后没有任何云端调用');
  } finally {
    cleanup();
  }
});

test('云同步页：确认开启后立即首次同步；立即同步防重复；状态行展示结果', async () => {
  const env = setup('cloud');
  try {
    env.storage.addFav({ type: 'prompt', content: '帮张三写周报' });
    await env.inst.onToggle(ev({ value: true }));
    assert.strictEqual(env.inst.data.enabled, true);
    assert.ok(env.log.toasts.includes('云同步已开启'));
    assert.ok(
      env.log.toasts.some((x) => /同步完成/.test(x)),
      env.log.toasts.join('|')
    );
    const rows = env.inst.data.statusRows;
    assert.strictEqual(rows[1].value, '成功：下载 0 项，上传 2 项');
    assert.strictEqual(rows[2].value, '没有');
    assert.strictEqual(env.inst.data.everEnabled, true);
    // 连点两次：第二次被锁挡住
    env.storage.addFav({ type: 'prompt', content: '再来一条' });
    const p1 = env.inst.onSyncNow();
    const p2 = env.inst.onSyncNow();
    assert.strictEqual(p2, undefined);
    await p1;
    assert.strictEqual(env.inst.data.statusRows[1].value, '成功：下载 0 项，上传 1 项');
  } finally {
    cleanup();
  }
});

test('云同步页：我的云端用量与占用的加载、空、就绪状态', async () => {
  const env = setup('cloud');
  try {
    await env.inst.onToggle(ev({ value: true }));
    assert.strictEqual(env.inst.data.usage.state, 'idle');
    await env.inst.onRefreshUsage();
    assert.strictEqual(env.inst.data.usage.state, 'empty');
    const { createUsage } = require('../services/usage');
    createUsage(env.storage).record({ model: 'hy4-flash', promptTokens: 30, completionTokens: 20 });
    await env.inst.onSyncNow();
    await env.inst.onRefreshUsage();
    const u = env.inst.data.usage;
    assert.strictEqual(u.state, 'ready');
    assert.strictEqual(u.bars[0].text, '调用 1 / 300 次');
    assert.strictEqual(u.days.length, 1);
    await env.inst.onRefreshStats();
    assert.match(env.inst.data.stats.text, /^共 \d+ 项，约 .+（上限 10\.0 MB）$/);
    // 出错时显示错误态
    const { cloudError } = require('../services/cloud-transport');
    env.sync.fetchUsage = () => Promise.reject(cloudError('E_NETWORK', true));
    await env.inst.onRefreshUsage();
    assert.strictEqual(env.inst.data.usage.state, 'error');
    assert.strictEqual(env.inst.data.usage.error, '网络不可用，恢复后会自动重试');
  } finally {
    cleanup();
  }
});

test('云同步页：导出（复制 JSON）；删除需要两次确认，任意一次取消都不删', async () => {
  const env = setup('cloud');
  try {
    env.storage.addFav({ type: 'prompt', content: '帮李四写通知' });
    await env.inst.onToggle(ev({ value: true }));
    env.log.menuPick = 'copy';
    await env.inst.onExport();
    const exported = JSON.parse(env.log.clip);
    assert.strictEqual(exported.kind, 'cloud-export');
    assert.ok(exported.items.some((i) => i.data && i.data.content === '帮李四写通知'));
    assert.deepStrictEqual(
      env.log.menu.items.map((i) => i.key),
      ['copy', 'share']
    );
    // 第二次确认取消
    let n = 0;
    env.log.confirm = () => ++n === 1;
    await env.inst.onDelete();
    assert.ok(env.cloud.fake.dump('hub_items').length > 0, '取消后没删');
    env.log.confirm = true;
    await env.inst.onDelete();
    assert.strictEqual(env.cloud.fake.dump('hub_items').length, 0);
    assert.strictEqual(env.inst.data.enabled, false);
    assert.strictEqual(env.inst.data.notice, '云端数据已删除，云同步已关闭。本机数据没有变化。');
    assert.strictEqual(env.storage.listFavs().length, 1);
    env.inst.onDismissNotice();
    assert.strictEqual(env.inst.data.notice, '');
  } finally {
    cleanup();
  }
});

test('云同步页：关闭需要确认；关闭后不再自动同步，但「我的云端数据」仍可手动导出', async () => {
  const env = setup('cloud');
  try {
    await env.inst.onToggle(ev({ value: true }));
    env.log.confirm = false;
    await env.inst.onToggle(ev({ value: false }));
    assert.strictEqual(env.inst.data.enabled, true, '取消关闭：开关复位');
    env.log.confirm = true;
    await env.inst.onToggle(ev({ value: false }));
    assert.strictEqual(env.inst.data.enabled, false);
    assert.strictEqual(env.inst.data.everEnabled, true);
    const ops = env.cloud.fake.stats.ops;
    env.cloud.now.add(60 * 60 * 1000);
    await env.sync.maybeAutoSync('app-show');
    assert.strictEqual(env.cloud.fake.stats.ops, ops, '关闭后自动同步不调用云端');
  } finally {
    cleanup();
  }
});

test('云同步页：诊断与测试云端生成', async () => {
  const env = setup('cloud');
  try {
    await env.inst.onToggle(ev({ value: true }));
    await env.inst.onPing();
    assert.deepStrictEqual(
      env.inst.data.diag.rows.map((r) => [r.fn, r.ok]),
      [
        ['hub-sync', true],
        ['hub-usage', true],
        ['hub-ai', true]
      ]
    );
    await env.inst.onTestAi();
    assert.match(env.inst.data.aiTest.text, /^云端回复：/);
  } finally {
    cleanup();
  }
});

test('云同步页：大批量删除先暂停，可以从云端恢复', async () => {
  const env = setup('cloud');
  try {
    for (let i = 0; i < 11; i++) env.storage.addFav({ type: 'prompt', content: '收藏' + i });
    await env.inst.onToggle(ev({ value: true }));
    env.storage.clear('favs');
    env.cloud.now.add(60 * 1000);
    await env.inst.onSyncNow();
    assert.ok(env.inst.data.held);
    assert.match(env.inst.data.held.text, /本机删除了 11 项/);
    await env.inst.onRestoreHeld();
    assert.strictEqual(env.inst.data.held, null);
    assert.strictEqual(env.storage.listFavs().length, 11);
  } finally {
    cleanup();
  }
});

test('云同步页：演示模式显示提示并可模拟另一台设备', async () => {
  const env = setup('cloud', { demo: true });
  try {
    assert.strictEqual(env.inst.data.demo, true);
    await env.inst.onToggle(ev({ value: true }));
    assert.strictEqual(env.inst.data.badge.tone, 'demo');
    await env.inst.onSimulateRemote();
    await env.inst.onSyncNow();
    assert.ok(env.storage.listFavs().some((f) => f.title === '来自另一台设备的示例收藏'));
    env.inst.onGoSetup();
    await new Promise((r) => setTimeout(r, 10));
    assert.deepStrictEqual(env.log.nav, ['/pages/setup/index']);
    assert.strictEqual(env.cloud.fake.stats.ops, 0, '演示模式不碰真实云端');
  } finally {
    cleanup();
  }
});

test('云同步页：切换英文后文案随之变化；读取失败显示错误态并可重试', async () => {
  const env = setup('cloud');
  try {
    const i18n = require('../utils/i18n');
    i18n.setLang('en');
    env.inst.$syncLang();
    assert.strictEqual(env.inst.data.t.heroTitle, 'Cloud sync (beta)');
    assert.strictEqual(env.inst.data.badge.text, 'Off');
    i18n.setLang('zh');
    env.inst.$syncLang();
    const view = env.sync.view;
    env.sync.view = () => {
      throw new Error('boom');
    };
    env.inst.refresh();
    assert.strictEqual(env.inst.data.state, 'error');
    env.sync.view = view;
    env.inst.onRetry();
    assert.strictEqual(env.inst.data.state, 'ready');
  } finally {
    require('../utils/i18n').setLang('zh');
    cleanup();
  }
});

test('设置页入口：显示云同步状态，点击进入云同步页；不调用云端', async () => {
  const env = setup('settings');
  try {
    assert.strictEqual(env.inst.data.cloudStatus, '未开启');
    assert.strictEqual(env.inst.data.t.cloudEntryTitle, '云同步（实验）');
    assert.strictEqual(env.inst.data.t.navTitle, '设置', '入口文案不覆盖设置页的标题');
    env.inst.onOpenCloud();
    await new Promise((r) => setTimeout(r, 10));
    assert.deepStrictEqual(env.log.nav, ['/pages/cloud/index']);
    env.sync.enable();
    env.inst.onShow();
    assert.strictEqual(env.inst.data.cloudStatus, '已开启');
    assert.strictEqual(env.cloud.fake.stats.ops, 0);
  } finally {
    cleanup();
  }
});

test('页面静态检查：注册在 app.json；按钮都有绑定与无障碍标签；WXML 没有硬编码中文；开关有标签', () => {
  const app = JSON.parse(read('app.json'));
  assert.ok(app.pages.includes('pages/cloud/index'));
  const wxml = read('pages/cloud/index.wxml');
  const js = read('pages/cloud/index.js');
  const buttons = wxml.match(/<button[^>]*>/g) || [];
  assert.ok(buttons.length >= 10);
  buttons.forEach((b) => {
    assert.match(b, /bindtap="(\w+)"/, b);
    assert.match(b, /aria-label="\{\{t\.\w+\}\}"/, b);
    const name = /bindtap="(\w+)"/.exec(b)[1];
    assert.match(js, new RegExp(`\\n  ${name}\\(`), name);
  });
  assert.match(wxml, /<switch[^>]*bindchange="onToggle"[^>]*aria-label=/);
  assert.doesNotMatch(wxml.replace(/<!--[\s\S]*?-->/g, ''), /[\u3400-\u9fff]/);
  assert.match(wxml, /themeClass/);
  assert.match(read('pages/cloud/index.wxss'), /prefers-reduced-motion/);
  const settings = read('pages/settings/index.wxml');
  assert.match(settings, /bindtap="onOpenCloud"/);
});

test('估算数字：页面上的每月资源点与 scripts/resource-estimate.js 的结果一致', () => {
  const { ESTIMATE } = require('../pages/cloud/logic');
  const { estimate } = require('../scripts/resource-estimate');
  const r = estimate();
  const range = (x) => `${Math.round(x.monthMinimal)}–${Math.round(x.monthConservative)}`;
  assert.strictEqual(ESTIMATE.light, range(r.light));
  assert.strictEqual(ESTIMATE.medium, range(r.medium));
});
