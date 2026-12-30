// C3 页面：静态检查（事件有方法、入口可达、无硬编码环境 ID）+ 假 wx 页面流程（Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const PAGES = ['home', 'mine', 'favorites', 'usage', 'about', 'settings', 'backup'];
const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('C3 页面四件套齐全，wxml 含 themeClass，tab 页声明 tabIndex', () => {
  PAGES.forEach((p) => {
    ['js', 'json', 'wxml', 'wxss'].forEach((ext) =>
      assert.ok(fs.existsSync(path.join(ROOT, `pages/${p}/index.${ext}`)), `${p}.${ext}`)
    );
    assert.match(read(`pages/${p}/index.wxml`), /themeClass/, p);
    assert.match(read(`pages/${p}/index.js`), /createPage/, p);
  });
  assert.match(read('pages/home/index.js'), /tabIndex: 0/);
  assert.match(read('pages/mine/index.js'), /tabIndex: 4/);
});

test('WXML 的每个事件绑定在页面 js 里都有同名方法，且没有空绑定', () => {
  PAGES.forEach((p) => {
    const wxml = read(`pages/${p}/index.wxml`);
    const js = read(`pages/${p}/index.js`);
    assert.ok(!/(bind|catch)[a-z:-]*=""/.test(wxml), p + ' 有空绑定');
    // 只检查页面自己的绑定；dl-* 组件标签上的 bindretry/bindaction 同样要有方法
    const names = [...wxml.matchAll(/\b(?:bind|catch|mut-bind)(?::)?[a-z-]+="([^"{}]+)"/g)].map((m) => m[1]);
    assert.ok(names.length > 0 || p === 'about', p + ' 没有任何事件');
    names.forEach((n) => assert.match(js, new RegExp(`(^|\\n)\\s*(async\\s+)?${n}\\s*\\(`), `${p}: 缺少方法 ${n}`));
  });
});

test('入口都真实可达：我的页、首页入口路径全部在 app.json 且文件齐全', () => {
  const mine = require('../pages/mine/logic');
  const home = require('../pages/home/logic');
  const pages = new Set(appJson.pages.map((x) => '/' + x));
  const all = [...mine.ENTRIES, ...home.MAIN_ENTRIES, ...home.toolEntries()];
  all.forEach((e) => {
    assert.ok(pages.has(e.path), '未注册的页面 ' + e.path);
    ['js', 'json', 'wxml', 'wxss'].forEach((ext) =>
      assert.ok(fs.existsSync(path.join(ROOT, e.path.slice(1).replace(/index$/, 'index.' + ext))), e.path + ext)
    );
  });
  assert.deepStrictEqual(mine.ENTRIES.map((e) => e.id).sort(), [
    'about',
    'backup',
    'favorites',
    'settings',
    'setup',
    'usage'
  ]);
});

test('关于页：不硬编码环境 ID，额度说明含四模型、下线日期与自动转 1214 计费风险', () => {
  const envLiteral = /envId\s*[:=]\s*['"][^'"]+['"]/;
  PAGES.forEach((p) =>
    ['js', 'wxml', 'wxss'].forEach((ext) => {
      assert.ok(!envLiteral.test(read(`pages/${p}/index.${ext}`)), `${p}/index.${ext} 含环境 ID`);
    })
  );
  assert.ok(!envLiteral.test(read('pages/about/logic.js')));
  assert.match(read('pages/about/index.js'), /globalData/);
  const A = require('../pages/about/logic');
  const dec = A.quotaParagraphs(Date.parse('2026-12-30T00:00:00+08:00')).join('\n') + A.LIMIT_NOTE;
  [
    '混元 4 Flash',
    '混元 4',
    'DeepSeek V4.1 Flash',
    'DeepSeek V4.1 Flash 1017',
    'DeepSeek V4.1 Flash 1214',
    '2027-01-01',
    '2027-01-22',
    '套餐',
    '个人主体',
    '2026-12-24',
    '50k'
  ].forEach((s) => assert.ok(dec.includes(s), '缺少：' + s));
  assert.match(dec, /只覆盖这 4 个模型/);
  const jan = A.quotaParagraphs(Date.parse('2027-01-02T00:00:00+08:00')).join('\n');
  assert.match(jan, /只覆盖这 3 个模型：混元 4 Flash、混元 4、DeepSeek V4\.1 Flash 1214/);
  assert.deepStrictEqual(
    A.infoRows({ envId: 'env-x', version: '0.1.0', sdkVersion: '3.17.4' }).map((r) => r.value),
    ['env-x', '0.1.0', '3.17.4']
  );
  assert.ok(A.LIBS.every((l) => l.name && l.use && l.license));
  assert.ok(A.PRIVACY.length >= 3);
});

// ---------- 假 wx 页面流程 ----------

function setup(file) {
  const store = new Map();
  const log = { toasts: [], confirm: true, clip: null, nav: [], tab: [], menu: null, menuPick: null, theme: '' };
  const app = {
    globalData: { theme: 'light', envId: 'env-test', version: '0.1.0', pendingPrompt: null },
    themeListeners: [],
    refreshTheme() {
      return 'light';
    },
    refreshLang() {
      return 'zh';
    },
    setTheme(pref) {
      log.theme = pref;
      return { ok: true };
    }
  };
  global.getApp = () => app;
  global.wx = {
    getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
    setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
    removeStorageSync: (k) => store.delete(k),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    setNavigationBarColor() {},
    setBackgroundColor() {},
    setBackgroundTextStyle() {},
    onAppHide() {},
    offAppHide() {},
    getAppBaseInfo: () => ({ SDKVersion: '3.17.4' }),
    showModal: (o) => o.success({ confirm: log.confirm }),
    setClipboardData: (o) => {
      log.clip = o.data;
      o.success();
    },
    navigateTo: (o) => log.nav.push(o.url),
    switchTab: (o) => log.tab.push(o.url)
  };
  let def;
  global.Page = (d) => {
    def = d;
  };
  [require.resolve('../pages/' + file + '/index'), require.resolve('../utils/page')].forEach(
    (f) => delete require.cache[f]
  );
  require('../pages/' + file + '/index');
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) =>
        k.startsWith('locks.') ? (this.data.locks[k.slice(6)] = p[k]) : (this.data[k] = p[k])
      );
    },
    getTabBar: () => ({ setData() {} }),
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
  return { inst, log, store, app };
}
const cleanup = () => {
  delete global.Page;
  delete global.getApp;
  delete global.wx;
};
const ev = (dataset = {}, detail = {}) => ({ currentTarget: { dataset }, detail });
const { storage } = require('../utils/storage');

test('首页：三态进入 ready；长按最近使用删除；点收藏提示词写 pendingPrompt 并跳转', async () => {
  const env = setup('home');
  try {
    assert.strictEqual(env.inst.data.state, 'ready');
    assert.strictEqual(env.inst.data.recent.length, 0);
    storage.pushRecent({ key: 'copy:weekly', type: 'copy', title: '周报', path: '/pages/copy/editor/index?id=weekly' });
    storage.addFav({ type: 'prompt', title: '周报', content: '帮张三写周报' });
    storage.addFav({ type: 'image-prompt', title: '海报', content: '示例公司海报' });
    env.inst.onShow();
    assert.strictEqual(env.inst.data.recent.length, 1);
    assert.strictEqual(env.inst.data.prompts.length, 2);
    env.log.menuPick = 'delete';
    await env.inst.onRecentLong(ev({ key: 'copy:weekly' }));
    assert.strictEqual(env.inst.data.recent.length, 0);
    assert.strictEqual(storage.listRecent().length, 0);
    const chatRow = env.inst.data.prompts.find((x) => x.target === 'chat');
    env.inst.onUsePrompt(ev({ id: chatRow.id }));
    assert.deepStrictEqual(env.app.globalData.pendingPrompt, { target: 'chat', text: '帮张三写周报' });
    assert.deepStrictEqual(env.log.tab, ['/pages/chat/index']);
    await new Promise((r) => setTimeout(r, 250)); // $go 有 200ms 防抖
    env.inst.onOpenEntry(ev({ path: '/pages/copy/index' }));
    assert.ok(env.log.nav.includes('/pages/copy/index') || env.log.tab.includes('/pages/copy/index'));
  } finally {
    storage.clear('all-data');
    cleanup();
  }
});

test('收藏页：筛选、复制、带入、删除需确认、取消不删', async () => {
  const env = setup('favorites');
  try {
    storage.addFav({ type: 'prompt', title: '周报', content: '帮李四写周报' });
    storage.addFav({ type: 'copy', title: '通知', content: '示例公司放假通知' });
    env.inst.onShow();
    assert.strictEqual(env.inst.data.state, 'ready');
    assert.strictEqual(env.inst.data.list.length, 2);
    env.inst.onPickType(ev({ key: 'copy' }));
    assert.strictEqual(env.inst.data.list.length, 1);
    await env.inst.onCopy(ev({ id: env.inst.data.list[0].id }));
    assert.strictEqual(env.log.clip, '示例公司放假通知');
    env.inst.onPickType(ev({ key: 'prompt' }));
    env.inst.onCarry(ev({ id: env.inst.data.list[0].id }));
    assert.deepStrictEqual(env.app.globalData.pendingPrompt, { target: 'chat', text: '帮李四写周报' });
    env.log.confirm = false;
    await env.inst.onDelete(ev({ id: env.inst.data.list[0].id }));
    assert.strictEqual(storage.listFavs().length, 2);
    env.log.confirm = true;
    await env.inst.onDelete(ev({ id: env.inst.data.list[0].id }));
    assert.strictEqual(storage.listFavs().length, 1);
    assert.strictEqual(env.inst.data.state, 'empty');
    env.log.menuPick = 'delete';
    env.inst.onPickType(ev({ key: 'all' }));
    await env.inst.onLongPress(ev({ id: env.inst.data.list[0].id }));
    assert.strictEqual(env.inst.data.state, 'empty');
    assert.strictEqual(storage.listFavs().length, 0);
  } finally {
    storage.clear('all-data');
    cleanup();
  }
});

test('设置页：主题走 app.setTheme；下线模型不可选；清空二次确认且不清设置', async () => {
  const env = setup('settings');
  try {
    storage.addFav({ type: 'prompt', content: '示例' });
    env.inst.onPickTheme(ev({ key: 'dark' }));
    assert.strictEqual(env.log.theme, 'dark');
    env.inst.onPickModel(ev({ id: 'hy4', disabled: false }));
    assert.strictEqual(storage.getSettings().model, 'hy4');
    env.inst.onRoundsChange(ev({}, { value: 12 }));
    env.inst.onTempChange(ev({}, { value: 3 }));
    const s = storage.getSettings();
    assert.deepStrictEqual([s.rounds, s.temperature], [12, 0.3]);
    env.inst.onPickModel(ev({ id: 'deepseek-v4.1-flash', disabled: true }));
    assert.strictEqual(storage.getSettings().model, 'hy4');
    env.log.confirm = false;
    await env.inst.onClear(ev({ key: 'favs' }));
    assert.strictEqual(storage.listFavs().length, 1);
    env.log.confirm = true;
    await env.inst.onClear(ev({ key: 'favs' }));
    assert.strictEqual(storage.listFavs().length, 0);
    assert.strictEqual(storage.getSettings().model, 'hy4');
  } finally {
    storage.clear('all-data');
    storage.remove('settings');
    cleanup();
  }
});

test('用量页：空状态 → 有数据 → 重置需确认', async () => {
  const usage = require('../services/usage');
  const env = setup('usage');
  try {
    assert.strictEqual(env.inst.data.state, 'empty');
    usage.record({ model: 'hy4-flash', promptTokens: 3, completionTokens: 4, estimated: true });
    env.inst.onShow();
    assert.strictEqual(env.inst.data.state, 'ready');
    assert.strictEqual(env.inst.data.rows.length, 1);
    env.log.confirm = false;
    await env.inst.onReset();
    assert.strictEqual(env.inst.data.state, 'ready');
    env.log.confirm = true;
    await env.inst.onReset();
    assert.strictEqual(env.inst.data.state, 'empty');
  } finally {
    storage.clear('all-data');
    cleanup();
  }
});

test('关于页与我的页：环境 ID 来自 globalData；入口跳转；主题快捷切换', () => {
  let env = setup('about');
  assert.strictEqual(env.inst.data.rows[0].value, 'env-test');
  assert.strictEqual(env.inst.data.rows[2].value, '3.17.4');
  cleanup();
  env = setup('mine');
  try {
    env.inst.onOpenEntry(ev({ path: '/pages/backup/index' }));
    assert.deepStrictEqual(env.log.nav, ['/pages/backup/index']);
    env.inst.onPickTheme(ev({ key: 'light' }));
    assert.strictEqual(env.log.theme, 'light');
    assert.strictEqual(env.inst.data.version, '0.1.0');
  } finally {
    cleanup();
  }
});

test('备份页：校验失败不改现有数据；取消确认不改；确认后覆盖并给出结果', async () => {
  const B = require('../pages/backup/logic');
  const other = require('./helpers').memory();
  other.storage.addFav({ type: 'copy', content: '备份里的收藏李四' });
  const goodText = B.buildExport(other.storage).text;
  const env = setup('backup');
  try {
    storage.addFav({ type: 'prompt', content: '现有收藏张三' });
    assert.strictEqual(env.inst.data.state, 'ready');
    env.inst.onImportInput(ev({}, { value: '{坏的' }));
    await env.inst.onImport();
    assert.strictEqual(env.inst.data.result.ok, false);
    assert.strictEqual(storage.listFavs()[0].content, '现有收藏张三');
    env.inst.onImportInput(ev({}, { value: goodText }));
    env.log.confirm = false;
    await env.inst.onImport();
    assert.strictEqual(storage.listFavs()[0].content, '现有收藏张三');
    env.log.confirm = true;
    await env.inst.onImport();
    assert.strictEqual(env.inst.data.result.ok, true);
    assert.deepStrictEqual(
      storage.listFavs().map((f) => f.content),
      ['备份里的收藏李四']
    );
    await env.inst.onCopyJson();
    assert.ok(JSON.parse(env.log.clip).app === 'miniapp-toolbox'); // 综合工具箱的备份标识
  } finally {
    storage.clear('all-data');
    storage.remove('settings');
    cleanup();
  }
});
