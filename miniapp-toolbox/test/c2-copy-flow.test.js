// C2 文案工坊页面：列表页与编辑页，真实页面对象 + 假 wx（Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
// 模拟 SDK 抛出的普通对象（不是 Error 实例）
const plain = (o) => o;
const fs = require('node:fs');
const path = require('node:path');
const ai = require('../services/ai');
ai.setDemo(false); // 本文件测真实调用路径，不走演示模式

function setup(file, opts = {}) {
  const store = new Map();
  const log = { toasts: [], confirm: true, clip: null, nav: [], title: '' };
  const app = {
    globalData: { theme: 'light' },
    themeListeners: [],
    refreshTheme() {
      return 'light';
    }
  };
  global.getApp = () => app;
  global.getCurrentPages = () => [{}];
  global.wx = {
    getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
    setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
    removeStorageSync: (k) => store.delete(k),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    setNavigationBarColor() {},
    setBackgroundColor() {},
    setBackgroundTextStyle() {},
    setNavigationBarTitle: (o) => {
      log.title = o.title;
    },
    onAppHide() {},
    offAppHide() {},
    showModal: (o) => o.success({ confirm: log.confirm }),
    setClipboardData: (o) => {
      log.clip = o.data;
      o.success();
    },
    navigateTo: (o) => log.nav.push(o.url),
    switchTab() {},
    redirectTo: (o) => log.nav.push('redirect:' + o.url)
  };
  let def;
  global.Page = (d) => {
    def = d;
  };
  [require.resolve('../pages/' + file), require.resolve('../utils/page')].forEach((f) => delete require.cache[f]);
  require('../pages/' + file);
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) =>
        k.startsWith('locks.') ? (this.data.locks[k.slice(6)] = p[k]) : (this.data[k] = p[k])
      );
    },
    getTabBar: () => ({ setData() {} }),
    selectComponent(sel) {
      return sel === '#dl-toast' ? { show: (o) => log.toasts.push(o.text) } : null;
    }
  });
  inst.onLoad(opts.query || {});
  inst.onShow();
  return { inst, log, store };
}

const cleanup = () => {
  ai.setMock(null);
  delete global.Page;
  delete global.getApp;
  delete global.wx;
  delete global.getCurrentPages;
};
const ev = (dataset = {}, detail = {}) => ({ currentTarget: { dataset }, detail });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('列表页：分类、搜索、无结果、清除条件、点击进入编辑页', () => {
  const env = setup('copy/index');
  try {
    assert.strictEqual(env.inst.data.list.length, 12);
    env.inst.onPickCategory(ev({ key: 'language' }));
    assert.deepStrictEqual(env.inst.data.list.map((t) => t.name).sort(), ['中英翻译', '文章润色']);
    env.inst.onSearch(ev({}, { value: '翻译' }));
    assert.strictEqual(env.inst.data.list.length, 1);
    env.inst.onSearch(ev({}, { value: '没有这个' }));
    assert.strictEqual(env.inst.data.state, 'empty');
    env.inst.onResetFilter();
    assert.strictEqual(env.inst.data.state, 'ready');
    assert.strictEqual(env.inst.data.list.length, 12);
    env.inst.onSearch(ev({}, { value: '周报' }));
    env.inst.onClearSearch();
    assert.strictEqual(env.inst.data.list.length, 12);
    env.inst.onOpen(ev({ id: 'weekly' }));
    assert.deepStrictEqual(env.log.nav, ['/pages/copy/editor/index?id=weekly']);
  } finally {
    cleanup();
  }
});

test('编辑页：找不到模板进入错误状态', () => {
  const env = setup('copy/editor/index', { query: { id: 'nope' } });
  try {
    assert.strictEqual(env.inst.data.state, 'error');
    env.inst.onBack();
    assert.deepStrictEqual(env.log.nav, ['redirect:/pages/copy/index']);
  } finally {
    cleanup();
  }
});

test('编辑页：必填拦截 → mock 流式生成 → 编辑 → 复制 → 收藏 → pushRecent', async () => {
  const env = setup('copy/editor/index', { query: { id: 'weekly' } });
  try {
    ai.setMock(true);
    const { storage } = require('../utils/storage');
    assert.strictEqual(env.inst.data.state, 'ready');
    assert.strictEqual(env.log.title, '工作周报');
    assert.strictEqual(storage.listRecent()[0].key, 'copy:weekly');

    await env.inst.onGenerate();
    assert.ok(env.log.toasts.some((t) => t.startsWith('请先填写')));
    assert.strictEqual(env.inst.data.generating, false);

    env.inst.onFieldInput(ev({ key: 'name' }, { value: '张三' }));
    env.inst.onFieldInput(ev({ key: 'dept' }, { value: '示例公司 行政部' }));
    env.inst.onFieldInput(ev({ key: 'done' }, { value: '整理考勤表' }));
    env.inst.onFieldInput(ev({ key: 'plan' }, { value: '盘点设备' }));
    env.inst.onPickChoice(ev({ key: 'style', name: '详细' }));
    await Promise.all([env.inst.onGenerate(), env.inst.onGenerate()]); // 重复点击只生成一次
    assert.strictEqual(env.inst.data.hasResult, true);
    assert.ok(env.inst.data.result.includes('张三'));
    assert.strictEqual(env.inst.data.generating, false);

    env.inst.onResultInput(ev({}, { value: '张三的周报（已修改）' }));
    await env.inst.onCopy();
    assert.strictEqual(env.log.clip, '张三的周报（已修改）');
    await env.inst.onFav();
    assert.strictEqual(env.inst.data.faved, true);
    assert.strictEqual(storage.listFavs('copy')[0].content, '张三的周报（已修改）');
    await env.inst.onFav(); // 再点取消收藏
    assert.strictEqual(storage.listFavs('copy').length, 0);

    // 重新生成会覆盖结果
    await env.inst.onGenerate();
    assert.ok(env.inst.data.result.includes('示例回复'));
  } finally {
    cleanup();
  }
});

test('编辑页：生成失败保留表单并可重试', async () => {
  const env = setup('copy/editor/index', { query: { id: 'leave' } });
  try {
    ai.setMock({
      stream: async () => {
        throw plain({ message: 'quota exceeded' });
      },
      chat: async () => {
        throw plain({ message: 'quota exceeded' });
      }
    });
    env.inst.onFieldInput(ev({ key: 'name' }, { value: '李四' }));
    env.inst.onFieldInput(ev({ key: 'range' }, { value: '3 月 1 日' }));
    env.inst.onFieldInput(ev({ key: 'reason' }, { value: '家中有事' }));
    await env.inst.onGenerate();
    assert.ok(env.inst.data.genError.includes('E_QUOTA'));
    assert.strictEqual(env.inst.data.hasResult, false);
    assert.strictEqual(env.inst.data.generating, false);
    ai.setMock(true);
    await env.inst.onGenerate();
    assert.strictEqual(env.inst.data.genError, '');
    assert.strictEqual(env.inst.data.hasResult, true);
  } finally {
    cleanup();
  }
});

test('编辑页：草稿记忆（离开时保存，再进入恢复，清空后删除）', async () => {
  const first = setup('copy/editor/index', { query: { id: 'notice' } });
  let saved;
  try {
    first.inst.onFieldInput(ev({ key: 'title' }, { value: '清明放假通知' }));
    first.inst.onLeave(); // 小程序进后台或页面卸载时立刻保存
    saved = [...first.store.entries()];
    assert.ok(saved.some(([k, v]) => k === 'dl:draft:copy:notice' && v.includes('清明放假通知')));
  } finally {
    cleanup();
  }

  const second = setup('copy/editor/index', { query: { id: 'notice' } });
  try {
    saved.forEach(([k, v]) => second.store.set(k, v));
    second.inst.onLoad({ id: 'notice' });
    assert.strictEqual(second.inst.data.fields.find((f) => f.key === 'title').value, '清明放假通知');
    await second.inst.onResetForm();
    assert.strictEqual(second.inst.data.fields.find((f) => f.key === 'title').value, '');
    assert.ok(![...second.store.keys()].includes('dl:draft:copy:notice'));
  } finally {
    cleanup();
  }
});

test('编辑页：生成中离开会停止任务', async () => {
  const env = setup('copy/editor/index', { query: { id: 'minutes' } });
  try {
    ai.setMock({
      stream: () =>
        new Promise((resolve) =>
          resolve({
            textStream: {
              [Symbol.asyncIterator]: () => ({
                next: () => new Promise(() => {}),
                return: async () => ({ done: true })
              })
            }
          })
        )
    });
    ['topic', 'time', 'people', 'notes'].forEach((k) => env.inst.onFieldInput(ev({ key: k }, { value: '内容' })));
    const p = env.inst.onGenerate();
    await wait(20);
    assert.strictEqual(env.inst.data.generating, true);
    env.inst.onLeave();
    await p;
    assert.strictEqual(env.inst.data.generating, false);
  } finally {
    cleanup();
  }
});

test('列表页与编辑页：wxml 事件都有对应方法', () => {
  [
    ['copy/index', { query: {} }],
    ['copy/editor/index', { query: { id: 'weekly' } }]
  ].forEach(([file, opts]) => {
    const wxml = fs.readFileSync(path.join(__dirname, '..', 'pages', file.replace('index', 'index.wxml')), 'utf8');
    const env = setup(file, opts);
    try {
      const names = [...wxml.matchAll(/\b(?:bind|catch)(?:tap|input|longpress|retry|action)="(\w+)"/g)].map(
        (m) => m[1]
      );
      assert.ok(names.length >= 3, file);
      names.forEach((n) => assert.strictEqual(typeof env.inst[n], 'function', `${file} ${n}`));
      ['index.js', 'index.json', 'index.wxml', 'index.wxss'].forEach((f) =>
        assert.ok(fs.existsSync(path.join(__dirname, '..', 'pages', path.dirname(file), f)))
      );
    } finally {
      cleanup();
    }
  });
});
