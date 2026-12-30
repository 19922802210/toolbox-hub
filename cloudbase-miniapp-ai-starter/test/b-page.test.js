const test = require('node:test');
const assert = require('node:assert');

const PAGE_PATH = require.resolve('../utils/page');

// 搭一套假的 Page/getApp/wx 环境，返回创建好的页面实例
function setup({ tabIndex, options = {}, wxExtra = {} } = {}) {
  const app = {
    globalData: { theme: 'light' },
    themeListeners: [],
    refreshTheme() {
      return this.globalData.theme;
    }
  };
  const log = { tabBar: [], modal: null, hide: [], clip: null, nav: [], switched: [] };
  global.getApp = () => app;
  global.wx = Object.assign(
    {
      setNavigationBarColor() {},
      setBackgroundColor() {},
      setBackgroundTextStyle() {},
      onAppHide: (fn) => log.hide.push(fn),
      offAppHide: (fn) => {
        log.hide = log.hide.filter((f) => f !== fn);
      },
      showModal: (o) => {
        log.modal = o;
        o.success({ confirm: true });
      },
      setClipboardData: (o) => {
        log.clip = o.data;
        o.success();
      },
      switchTab: (o) => log.switched.push(o.url),
      navigateTo: (o) => log.nav.push(o.url)
    },
    wxExtra
  );
  let def;
  global.Page = (d) => {
    def = d;
  };
  delete require.cache[PAGE_PATH];
  require('../utils/page').createPage(Object.assign({ tabIndex, data: { x: 1 } }, options));
  // 假页面实例
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) => {
        if (k.startsWith('locks.')) this.data.locks[k.slice(6)] = p[k];
        else this.data[k] = p[k];
      });
    },
    getTabBar() {
      return { setData: (p) => log.tabBar.push(p) };
    },
    selectComponent: () => null
  });
  return { inst, app, log };
}
const cleanup = () => {
  delete global.Page;
  delete global.getApp;
  delete global.wx;
};

test('onLoad/onShow 同步主题、注册监听；tab 页同步 tabBar（含 theme）', () => {
  const { inst, app, log } = setup({ tabIndex: 2 });
  app.globalData.theme = 'dark';
  inst.onLoad({});
  assert.deepStrictEqual([inst.data.theme, inst.data.themeClass], ['dark', 'theme-dark']);
  assert.strictEqual(app.themeListeners.length, 1);
  app.globalData.theme = 'light';
  inst.onShow();
  assert.strictEqual(inst.data.themeClass, 'theme-light');
  assert.deepStrictEqual(log.tabBar[0], { selected: 2, theme: 'light' });
  // 监听器触发后页面更新
  app.globalData.theme = 'dark';
  app.themeListeners[0]();
  assert.strictEqual(inst.data.themeClass, 'theme-dark');
  cleanup();
});

test('非 tab 页不调用 getTabBar；页面自己的 onShow/onLoad 仍被调用', () => {
  const calls = [];
  const { inst, log } = setup({
    options: {
      onLoad(q) {
        calls.push(['load', q.id]);
      },
      onShow() {
        calls.push(['show']);
      }
    }
  });
  inst.onLoad({ id: '7' });
  inst.onShow();
  assert.deepStrictEqual(calls, [['load', '7'], ['show']]);
  assert.strictEqual(log.tabBar.length, 0);
  cleanup();
});

test('onUnload 调 onLeave、注销主题与进后台监听；进后台也调 onLeave', () => {
  let left = 0;
  const { inst, app, log } = setup({
    options: {
      onLeave() {
        left++;
      }
    }
  });
  inst.onLoad({});
  assert.strictEqual(log.hide.length, 1);
  log.hide[0]();
  assert.strictEqual(left, 1, 'onAppHide → onLeave');
  inst.onUnload();
  assert.strictEqual(left, 2);
  assert.strictEqual(app.themeListeners.length, 0);
  assert.strictEqual(log.hide.length, 0);
  cleanup();
});

test('切 tab（onHide）不触发 onLeave，对话可继续生成', () => {
  let left = 0;
  const { inst } = setup({
    tabIndex: 1,
    options: {
      onLeave() {
        left++;
      },
      onHide() {}
    }
  });
  inst.onLoad({});
  inst.onHide();
  assert.strictEqual(left, 0);
  cleanup();
});

test('$lock：并发只执行一次，locks 状态随之变化，抛错后释放', async () => {
  const { inst } = setup();
  inst.onLoad({});
  let n = 0;
  const run = () =>
    inst.$lock('send', async () => {
      n++;
      await new Promise((r) => setTimeout(r, 10));
    });
  const a = run();
  assert.strictEqual(inst.data.locks.send, true);
  const b = run();
  const c = run();
  assert.strictEqual(b, undefined);
  assert.strictEqual(c, undefined);
  await a;
  assert.strictEqual(n, 1);
  assert.strictEqual(inst.data.locks.send, false);
  await assert.rejects(
    inst.$lock('send', async () => {
      throw new Error('x');
    })
  );
  assert.strictEqual(inst.data.locks.send, false);
  assert.strictEqual(await inst.$lock('send', async () => 5), 5);
  cleanup();
});

test('$confirm：confirmText 超过 4 个字被截断；fail 时 resolve false', async () => {
  const { inst, log } = setup();
  assert.strictEqual(await inst.$confirm({ title: 't', confirmText: '确认删除全部数据' }), true);
  assert.strictEqual(log.modal.confirmText, '确认删除');
  assert.strictEqual(await inst.$confirm({ danger: true }), true);
  assert.strictEqual(log.modal.confirmText, '确定');
  global.wx.showModal = (o) => o.fail({ errMsg: 'fail' });
  assert.strictEqual(await inst.$confirm({ confirmText: '好' }), false);
  global.wx.showModal = (o) => o.success({ confirm: false });
  assert.strictEqual(await inst.$confirm({}), false);
  cleanup();
});

test('$copy：成功提示，失败 toast 错误', async () => {
  const { inst, log } = setup();
  const toasts = [];
  inst.$toast = (t, type) => toasts.push([t, type]);
  assert.strictEqual(await inst.$copy('你好', '已复制'), true);
  assert.strictEqual(log.clip, '你好');
  assert.deepStrictEqual(toasts[0], ['已复制', 'success']);
  global.wx.setClipboardData = (o) => o.fail();
  assert.strictEqual(await inst.$copy('x'), false);
  assert.deepStrictEqual(toasts[1], ['复制失败', 'error']);
  cleanup();
});

test('$go：tab 页用 switchTab，其他 navigateTo，200ms 内重复忽略', () => {
  const { inst, log } = setup();
  inst.onLoad({});
  inst.$go('/pages/chat/index');
  inst.$go('/pages/about/index');
  assert.deepStrictEqual(log.switched, ['/pages/chat/index']);
  assert.deepStrictEqual(log.nav, []);
  cleanup();
});

test('$fail：AiError 带错误码；普通错误用兜底文案', () => {
  const { inst } = setup();
  const toasts = [];
  inst.$toast = (t, type) => toasts.push([t, type]);
  inst.$fail({ name: 'AiError', message: '网络不通', code: 'E_NET' });
  inst.$fail(new Error('x'), '保存失败');
  assert.deepStrictEqual(toasts, [
    ['网络不通（E_NET）', 'error'],
    ['保存失败', 'error']
  ]);
  cleanup();
});

test('$menu：没有菜单组件时返回 null', async () => {
  const { inst } = setup();
  assert.strictEqual(await inst.$menu({ title: 'x', items: [] }), null);
  cleanup();
});
