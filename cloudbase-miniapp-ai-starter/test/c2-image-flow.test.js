// C2 生图页：真实页面对象 + 假 wx（Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const ai = require('../services/ai');
ai.setDemo(false); // 本文件测真实调用路径，不走演示模式

const PNG = { url: 'https://img.example.com/x.png', width: 1024, height: 1024 };

function setup(opts = {}) {
  const store = new Map();
  const log = {
    toasts: [],
    menuKey: null,
    confirm: true,
    album: [],
    openSetting: 0,
    preview: [],
    removed: [],
    albumErr: null,
    downloadFail: null,
    calls: []
  };
  const app = {
    globalData: { theme: 'light', pendingPrompt: null },
    themeListeners: [],
    refreshTheme() {
      return 'light';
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
    getAppBaseInfo: () => ({ SDKVersion: opts.sdk || '3.17.4' }),
    cloud: {
      extend: {
        AI: {
          createModel: () => ({
            generateText: async (req) => {
              log.calls.push(req);
              if (opts.fail) throw opts.fail;
              return { choices: [{ delta: { image: PNG } }] };
            }
          })
        }
      }
    },
    showModal: (o) => o.success({ confirm: log.confirm }),
    previewImage: (o) => log.preview.push(o.urls[0]),
    downloadFile: (o) =>
      log.downloadFail
        ? o.fail({ errMsg: log.downloadFail })
        : o.success({ statusCode: 200, tempFilePath: 'tmp://dl.png' }),
    saveImageToPhotosAlbum: (o) =>
      log.albumErr ? o.fail({ errMsg: log.albumErr }) : (log.album.push(o.filePath), o.success({})),
    openSetting: () => {
      log.openSetting++;
    },
    getFileSystemManager: () => ({
      saveFile: ({ success }) => success({ savedFilePath: 'wxfile://saved.png' }),
      removeSavedFile: ({ filePath }) => log.removed.push(filePath)
    })
  };
  // 假 wx 只在页面里用；ai 单例读取全局 wx
  let def;
  global.Page = (d) => {
    def = d;
  };
  [require.resolve('../pages/image/index'), require.resolve('../utils/page')].forEach((f) => delete require.cache[f]);
  require('../pages/image/index');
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
      if (sel === '#dl-menu') return { open: async () => log.menuKey };
      return null;
    }
  });
  inst.onLoad({});
  inst.onShow();
  return { inst, app, log, store };
}

const cleanup = () => {
  ai.setMock(null);
  delete global.Page;
  delete global.getApp;
  delete global.wx;
};
const tap = (inst, name, dataset = {}, extra = {}) =>
  inst[name](Object.assign({ currentTarget: { dataset }, detail: {} }, extra));

test('生成：空提示词被拦截，成功后进画廊，风格词拼进提示词', async () => {
  const env = setup();
  try {
    assert.strictEqual(env.inst.data.state, 'ready');
    await env.inst.onGenerate();
    assert.ok(env.log.toasts.includes('先写一句想要的画面吧'));
    assert.strictEqual(env.log.calls.length, 0);

    tap(env.inst, 'onInput', {}, { detail: { value: '示例公司开业海报' } });
    tap(env.inst, 'onPickStyle', { key: 'poster' });
    tap(env.inst, 'onPickSize', { ratio: '3:4' });
    await env.inst.onGenerate();
    assert.strictEqual(env.log.calls.length, 1);
    assert.strictEqual(env.log.calls[0].size, '960x1280');
    assert.ok(env.log.calls[0].messages[0].content[0].text.includes('海报设计风格'));
    assert.strictEqual(env.inst.data.gallery.length, 1);
    assert.strictEqual(env.inst.data.generating, false);
    assert.strictEqual(env.inst.data.locks.generate, false);
  } finally {
    cleanup();
  }
});

test('生成失败显示错误并可重试；基础库太旧进入错误状态', async () => {
  const env = setup({ fail: { message: 'network error' } });
  try {
    tap(env.inst, 'onInput', {}, { detail: { value: '李四的头像' } });
    await env.inst.onGenerate();
    assert.ok(env.inst.data.genError && env.inst.data.genError.retryable);
    assert.strictEqual(env.inst.data.gallery.length, 0);
    assert.strictEqual(env.inst.data.generating, false);
    await env.inst.onGenerate(); // 同一个按钮再次点击即重试
    assert.strictEqual(env.log.calls.length, 2);
  } finally {
    cleanup();
  }
  const old = setup({ sdk: '3.10.0' });
  try {
    assert.strictEqual(old.inst.data.state, 'error');
    assert.strictEqual(old.inst.data.errorInfo.code, 'E_SDK_MISSING');
  } finally {
    cleanup();
  }
});

test('防重复点击：并发三次只调用一次生图', async () => {
  const env = setup();
  try {
    tap(env.inst, 'onInput', {}, { detail: { value: '张三的海报' } });
    await Promise.all([env.inst.onGenerate(), env.inst.onGenerate(), env.inst.onGenerate()]);
    assert.strictEqual(env.log.calls.length, 1);
  } finally {
    cleanup();
  }
});

test('画廊：预览、复用、收藏、保存相册、拒绝授权引导设置、删除删文件', async () => {
  const env = setup();
  try {
    tap(env.inst, 'onInput', {}, { detail: { value: '示例公司海报' } });
    await env.inst.onGenerate();
    const id = env.inst.data.gallery[0].id;

    tap(env.inst, 'onTapItem', { id });
    assert.deepStrictEqual(env.log.preview, ['wxfile://saved.png']);

    tap(env.inst, 'onClearPrompt');
    env.log.menuKey = 'reuse';
    await tap(env.inst, 'onLongPressItem', { id });
    assert.strictEqual(env.inst.data.prompt, '示例公司海报');

    env.log.menuKey = 'fav';
    await tap(env.inst, 'onItemMore', { id });
    const { storage } = require('../utils/storage');
    assert.strictEqual(storage.listFavs('image-prompt').length, 1);
    assert.strictEqual(storage.listFavs('image-prompt')[0].content, '示例公司海报');
    env.log.menuKey = 'unfav';
    await tap(env.inst, 'onItemMore', { id });
    assert.strictEqual(storage.listFavs('image-prompt').length, 0);

    env.log.menuKey = 'save';
    await tap(env.inst, 'onItemMore', { id });
    assert.deepStrictEqual(env.log.album, ['wxfile://saved.png']);

    env.log.albumErr = 'saveImageToPhotosAlbum:fail auth deny';
    await tap(env.inst, 'onItemMore', { id });
    assert.strictEqual(env.log.openSetting, 1);
    env.log.albumErr = null;

    env.log.menuKey = 'delete';
    await tap(env.inst, 'onItemMore', { id });
    assert.strictEqual(env.inst.data.gallery.length, 0);
    assert.deepStrictEqual(env.log.removed, ['wxfile://saved.png']);
  } finally {
    cleanup();
  }
});

test('远程图先下载再存相册；域名不合法提示域名；missingFile 菜单只有复用和删除', async () => {
  const env = setup();
  try {
    const { storage } = require('../utils/storage');
    storage.addGallery({
      prompt: '远程图',
      size: '1024x1024',
      path: PNG.url,
      remoteUrl: PNG.url,
      persisted: false,
      expiresAt: Date.now() + 1e6
    });
    storage.addGallery({ prompt: '丢失图', size: '1024x1024', missingFile: true, persisted: true });
    env.inst.onShow();
    const remote = env.inst.data.gallery.find((g) => g.prompt === '远程图');
    const lost = env.inst.data.gallery.find((g) => g.prompt === '丢失图');
    assert.strictEqual(lost.status, 'missing');

    env.log.menuKey = 'save';
    await tap(env.inst, 'onItemMore', { id: remote.id });
    assert.deepStrictEqual(env.log.album, ['tmp://dl.png']);

    env.log.downloadFail = 'downloadFile:fail url not in domain list';
    await tap(env.inst, 'onItemMore', { id: remote.id });
    assert.ok(env.log.toasts.some((t) => t.includes('img.example.com')));

    tap(env.inst, 'onTapItem', { id: lost.id });
    assert.deepStrictEqual(env.log.preview, []); // 不可用的图不预览
  } finally {
    cleanup();
  }
});

test('读取 pendingPrompt（target=image）并清空', () => {
  const env = setup();
  try {
    env.app.globalData.pendingPrompt = { target: 'image', text: '张三的猫' };
    env.inst.onShow();
    assert.strictEqual(env.inst.data.prompt, '张三的猫');
    assert.strictEqual(env.app.globalData.pendingPrompt, null);
    env.app.globalData.pendingPrompt = { target: 'chat', text: '不是我的' };
    env.inst.onShow();
    assert.strictEqual(env.inst.data.prompt, '张三的猫');
    assert.ok(env.app.globalData.pendingPrompt);
  } finally {
    cleanup();
  }
});

test('页面文件齐全，wxml 里的事件都有对应方法', () => {
  const dir = path.join(__dirname, '..', 'pages', 'image');
  ['index.js', 'index.json', 'index.wxml', 'index.wxss', 'logic.js'].forEach((f) =>
    assert.ok(fs.existsSync(path.join(dir, f)), f)
  );
  const wxml = fs.readFileSync(path.join(dir, 'index.wxml'), 'utf8');
  const env = setup();
  try {
    const names = [...wxml.matchAll(/\b(?:bind|catch)(?:tap|input|longpress|retry|action)="(\w+)"/g)].map((m) => m[1]);
    assert.ok(names.length >= 8);
    names.forEach((n) => assert.strictEqual(typeof env.inst[n], 'function', n));
  } finally {
    cleanup();
  }
});
