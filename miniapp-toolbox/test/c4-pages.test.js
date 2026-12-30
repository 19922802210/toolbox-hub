// C4 工具箱页面：静态检查 + 假 wx 页面流程（Node 模拟，不是真机，不代表 WXML 渲染正确）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { TOOLS } = require('../config/tools');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const appJson = JSON.parse(read('app.json'));
const IDS = TOOLS.map((t) => t.id);
const ALL = ['', ...IDS]; // '' 是工具箱首页

const dir = (id) => (id ? `pages/tools/${id}` : 'pages/tools');

// ---------- 静态检查 ----------
test('config/tools.js 的 path 全在 app.json 的 pages 中，四件套齐全', () => {
  const pages = new Set(appJson.pages.map((p) => '/' + p));
  assert.strictEqual(TOOLS.length, 19); // 底座 11 个 + 综合工具箱新增 8 个
  TOOLS.forEach((t) => {
    assert.ok(pages.has(t.path), '未注册：' + t.path);
    ['js', 'json', 'wxml', 'wxss'].forEach((ext) =>
      assert.ok(fs.existsSync(path.join(ROOT, t.path.slice(1) + '.' + ext)), t.path + '.' + ext)
    );
    assert.ok(fs.existsSync(path.join(ROOT, `pages/tools/${t.id}/logic.js`)), t.id + ' 缺 logic.js');
  });
});

test('每个页面：根节点带 themeClass、使用 createPage、三个公共节点齐全；首页声明 tabIndex 3', () => {
  ALL.forEach((id) => {
    const wxml = read(dir(id) + '/index.wxml');
    assert.match(wxml, /class="page \{\{themeClass\}\}"/, id);
    assert.match(wxml, /id="dl-toast"/, id);
    assert.match(wxml, /id="dl-menu"/, id);
    assert.match(wxml, /id="dl-loading"/, id);
    assert.match(read(dir(id) + '/index.js'), /createPage\(/, id);
    assert.ok(!/开发中/.test(wxml), id + ' 还是占位页');
  });
  assert.match(read('pages/tools/index.js'), /tabIndex: 3/);
  assert.match(read('pages/tools/index.wxml'), /has-tabbar/);
});

test('WXML 里每个事件绑定在 js 里都有同名方法，没有空绑定（无假按钮）', () => {
  ALL.forEach((id) => {
    const wxml = read(dir(id) + '/index.wxml');
    const js = read(dir(id) + '/index.js');
    assert.ok(!/(bind|catch)[a-z:-]*=""/.test(wxml), id + ' 有空绑定');
    const names = [...wxml.matchAll(/\b(?:bind|catch|mut-bind)(?::)?[a-z-]+="([^"{}]+)"/g)].map((m) => m[1]);
    assert.ok(names.length > 0, id + ' 没有任何事件');
    names.forEach((n) =>
      assert.match(js, new RegExp(`(^|\\n)\\s*(async\\s+)?${n}\\s*\\(`), `${id || 'index'}: 缺少方法 ${n}`)
    );
  });
});

test('每个子页都有复制入口，且进入时写最近使用（onLoad 里 pushRecent）', () => {
  IDS.forEach((id) => {
    assert.match(read(dir(id) + '/index.js'), new RegExp(`pushRecent\\(tools\\.recentEntry\\('${id}'\\)\\)`), id);
    assert.match(read(dir(id) + '/index.js'), /\$copy\(/, id + ' 没有复制');
    assert.match(read(dir(id) + '/index.wxml'), /复制|\{\{t\.copy/, id + ' 页面没有复制按钮');
  });
});

test('textarea 都设置了 maxlength="-1"（默认只能输入 140 字）', () => {
  ALL.forEach((id) => {
    [...read(dir(id) + '/index.wxml').matchAll(/<textarea[^>]*>/g)].forEach((m) =>
      assert.match(m[0], /maxlength="-1"/, id)
    );
  });
});

test('样式用主题变量，不自定义 dl- 开头的类名，没有写死的深色色值', () => {
  ['pages/tools/tools.wxss'].concat(ALL.map((id) => dir(id) + '/index.wxss')).forEach((f) => {
    const css = read(f);
    assert.ok(!/\.dl-/.test(css), f + ' 使用了 dl- 类名');
    assert.ok(!/#(15110E|241E19|1D1814)/i.test(css), f + ' 写死了深色色值');
  });
  assert.match(read('pages/tools/tools.wxss'), /var\(--text\)|var\(--card\)/);
  assert.match(read('pages/tools/qrcode/index.wxss'), /#FFFFFF/i); // 二维码固定白底，是有意为之
});

test('二维码页：canvas 2d、保存相册、纠错等级、白底', () => {
  const wxml = read('pages/tools/qrcode/index.wxml');
  assert.match(wxml, /<canvas[^>]*type="2d"/);
  assert.match(wxml, /bindtap="onSave"/);
  assert.match(wxml, /wx:for="\{\{levels\}\}"/);
  assert.match(read('pages/tools/qrcode/index.js'), /saveImageToPhotosAlbum/);
  assert.match(read('pages/tools/qrcode/logic.js'), /stringToBytes = qrcode\.stringToBytesFuncs\['UTF-8'\]/);
});

// ---------- 假 wx 页面流程 ----------
function setNested(obj, key, value) {
  const parts = key.split('.');
  let o = obj;
  parts.slice(0, -1).forEach((p) => {
    o = o[p];
  });
  o[parts[parts.length - 1]] = value;
}

function setup(id, extraWx = {}) {
  const store = new Map();
  const log = { toasts: [], clip: null, tab: [], nav: [], confirm: true, openSetting: 0 };
  const app = {
    globalData: { theme: 'light' },
    themeListeners: [],
    refreshTheme() {
      return 'light';
    }
  };
  global.getApp = () => app;
  global.wx = Object.assign(
    {
      getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
      setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
      removeStorageSync: (k) => store.delete(k),
      getStorageInfoSync: () => ({ keys: [...store.keys()] }),
      setNavigationBarColor() {},
      setBackgroundColor() {},
      setBackgroundTextStyle() {},
      onAppHide() {},
      offAppHide() {},
      showModal: (o) => o.success({ confirm: log.confirm }),
      setClipboardData: (o) => {
        log.clip = o.data;
        o.success();
      },
      openSetting: () => {
        log.openSetting += 1;
      },
      navigateTo: (o) => log.nav.push(o.url),
      switchTab: (o) => log.tab.push(o.url)
    },
    extraWx
  );
  let def;
  global.Page = (d) => {
    def = d;
  };
  [
    require.resolve('../' + dir(id) + '/index'),
    require.resolve('../utils/page'),
    require.resolve('../utils/storage'),
    require.resolve('../utils/clipboard')
  ].forEach((f) => delete require.cache[f]);
  require('../' + dir(id) + '/index');
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) =>
        k.startsWith('locks.') ? (this.data.locks[k.slice(6)] = p[k]) : setNested(this.data, k, p[k])
      );
    },
    getTabBar: () => ({ setData() {} }),
    selectComponent(sel) {
      return sel === '#dl-toast' ? { show: (o) => log.toasts.push(o.text) } : null;
    },
    createSelectorQuery: extraWx.createSelectorQuery
  });
  inst.onLoad();
  inst.onShow();
  const input = (name, value) => inst[name]({ detail: { value }, currentTarget: { dataset: {} } });
  const tap = (name, dataset = {}) => inst[name]({ currentTarget: { dataset }, detail: {} });
  const recent = () => require('../utils/storage').storage.listRecent(10);
  return { inst, log, input, tap, recent, store };
}

test('每个子页进入时都写入最近使用，且路径指向自己', () => {
  IDS.forEach((id) => {
    const { recent } = setup(id);
    const r = recent();
    assert.strictEqual(r.length, 1, id);
    assert.strictEqual(r[0].key, 'tool:' + id);
    assert.strictEqual(r[0].path, TOOLS.find((t) => t.id === id).path);
    assert.strictEqual(r[0].type, 'tool');
  });
});

test('每个子页：没有结果时点复制只提示，不写剪贴板', async () => {
  for (const id of IDS) {
    const s = setup(id);
    const name = id === 'timestamp' ? 'onCopyRow' : 'onCopy';
    const before = s.log.toasts.length;
    await s.inst[name]({ currentTarget: { dataset: {} } });
    assert.strictEqual(s.log.clip, null, id);
    if (id !== 'timestamp') assert.ok(s.log.toasts.length > before, id + ' 没有提示');
  }
});

test('工具箱首页：搜索过滤、清除、点击跳转（无结果显示空状态）', () => {
  const s = setup('');
  assert.strictEqual(s.inst.data.list.length, 19);
  s.input('onSearch', '编码');
  assert.ok(s.inst.data.list.length >= 2);
  s.input('onSearch', 'zzzz');
  assert.strictEqual(s.inst.data.list.length, 0);
  s.tap('onClear');
  assert.strictEqual(s.inst.data.list.length, 19);
  assert.strictEqual(s.inst.data.keyword, '');
  s.tap('onOpenTool', { path: '/pages/tools/json/index' });
  assert.deepStrictEqual(s.log.nav, ['/pages/tools/json/index']);
});

test('JSON 页：格式化、非法给行列、复制、清空', async () => {
  const s = setup('json');
  s.tap('onFormat');
  assert.match(s.inst.data.error, /请先输入/);
  s.input('onInput', '{"a":1,\n"b":}');
  s.tap('onFormat');
  assert.match(s.inst.data.error, /第 2 行/);
  s.input('onInput', '{"name":"张三"}');
  s.tap('onPickIndent', { n: 4 });
  s.tap('onFormat');
  assert.strictEqual(s.inst.data.output, '{\n    "name": "张三"\n}');
  await s.inst.onCopy();
  assert.strictEqual(s.log.clip, '{\n    "name": "张三"\n}');
  s.tap('onMinify');
  assert.strictEqual(s.inst.data.output, '{"name":"张三"}');
  s.tap('onUseOutput');
  assert.strictEqual(s.inst.data.input, '{"name":"张三"}');
  s.tap('onClear');
  assert.strictEqual(s.inst.data.output, '');
});

test('时间戳页：现在按钮同时填两个框；非法输入提示；复制单行', async () => {
  const s = setup('timestamp');
  s.input('onTsInput', 'abc');
  assert.match(s.inst.data.tsError, /只能是数字/);
  s.input('onTsInput', '');
  assert.strictEqual(s.inst.data.tsError, '');
  s.input('onDtInput', '2025-02-30');
  assert.match(s.inst.data.dtError, /不存在/);
  s.tap('onNowTs');
  assert.ok(s.inst.data.tsRows.length === 5);
  assert.ok(s.inst.data.dtRows.length === 2);
  assert.strictEqual(s.inst.data.tsError, '');
  s.input('onTsInput', '0');
  await s.inst.onCopyRow({ currentTarget: { dataset: { value: '0' } } });
  assert.strictEqual(s.log.clip, '0');
});

test('去重排序页：选项切换、处理、复制', async () => {
  const s = setup('textlines');
  s.tap('onRun');
  assert.match(s.inst.data.error, /请先输入/);
  s.input('onInput', '张三\n李四\n张三\n\n王五');
  s.tap('onPickSort', { key: 'asc' });
  s.tap('onToggle', { key: 'ignoreCase' });
  assert.strictEqual(s.inst.data.opts.ignoreCase, true);
  s.tap('onRun');
  assert.strictEqual(s.inst.data.output, '李四\n王五\n张三');
  assert.match(s.inst.data.note, /处理前 5 行，处理后 3 行/);
  await s.inst.onCopy();
  assert.strictEqual(s.log.clip, '李四\n王五\n张三');
});

test('大小写、URL、Base64 页：转换、非法提示、复制', async () => {
  const c = setup('case');
  c.tap('onRun');
  assert.match(c.inst.data.error, /请先输入/);
  c.input('onInput', 'hello world');
  c.tap('onPickMode', { id: 'camel' });
  assert.strictEqual(c.inst.data.output, 'helloWorld');
  await c.inst.onCopy();
  assert.strictEqual(c.log.clip, 'helloWorld');

  const u = setup('url');
  u.tap('onDecode');
  assert.match(u.inst.data.error, /请先输入/);
  u.input('onInput', '%E4%B8');
  u.tap('onDecode');
  assert.match(u.inst.data.error, /不是有效的 URL 编码/);
  u.input('onInput', '张三 1');
  u.tap('onEncode');
  assert.strictEqual(u.inst.data.output, '%E5%BC%A0%E4%B8%89%201');
  u.tap('onPickMode', { id: 'full' });
  assert.strictEqual(u.inst.data.mode, 'full');
  await u.inst.onCopy();
  assert.strictEqual(u.log.clip, '%E5%BC%A0%E4%B8%89%201');

  const b = setup('base64');
  b.input('onInput', '你好');
  b.tap('onEncode');
  assert.strictEqual(b.inst.data.output, '5L2g5aW9');
  b.tap('onUseOutput');
  b.tap('onDecode');
  assert.strictEqual(b.inst.data.output, '你好');
  b.input('onInput', '@@@');
  b.tap('onDecode');
  assert.match(b.inst.data.error, /解码失败/);
});

test('字数统计页：输入即统计，复制摘要', async () => {
  const s = setup('wordcount');
  assert.strictEqual(s.inst.data.empty, true);
  s.input('onInput', '你好 world');
  assert.strictEqual(s.inst.data.rows.find((r) => r.label === '中文字').value, 2);
  await s.inst.onCopy();
  assert.match(s.log.clip, /英文词：1/);
});

test('单位换算页：双向实时、切换类型、交换、非法输入', async () => {
  const s = setup('unit');
  s.input('onInputA', '1');
  assert.strictEqual(s.inst.data.bText, '100'); // 1 米 = 100 厘米
  s.input('onInputB', '250');
  assert.strictEqual(s.inst.data.aText, '2.5');
  s.input('onInputA', 'abc');
  assert.match(s.inst.data.error, /只能输入数字/);
  s.input('onInputA', '');
  assert.strictEqual(s.inst.data.bText, '');
  assert.strictEqual(s.inst.data.error, '');
  s.tap('onPickCat', { id: 'temperature' });
  s.input('onInputA', '-40');
  assert.strictEqual(s.inst.data.bText, '-40');
  s.input('onInputA', '100');
  assert.strictEqual(s.inst.data.bText, '212');
  s.tap('onSwap');
  assert.strictEqual(s.inst.data.aText, '212');
  assert.strictEqual(s.inst.data.bText, '100');
  await s.inst.onCopy();
  assert.strictEqual(s.log.clip, '212 华氏度 ℉ = 100 摄氏度 ℃');
  s.input('onInputA', '-500'); // -500 华氏度低于绝对零度
  assert.match(s.inst.data.error, /绝对零度/);
});

test('日期间隔页：选日期自动计算、含结束日、复制', async () => {
  const s = setup('datediff');
  s.tap('onCopy');
  s.input('onPickStart', '2025-01-06');
  assert.strictEqual(s.inst.data.rows.length, 0); // 只选了一个，不算
  s.input('onPickEnd', '2025-01-13');
  assert.strictEqual(s.inst.data.rows[0].value, '7 天');
  assert.strictEqual(s.inst.data.rows[3].value, '5 天');
  s.tap('onToggleEnd');
  assert.strictEqual(s.inst.data.rows[0].value, '8 天');
  s.input('onPickStart', '2025-02-01');
  assert.match(s.inst.data.reversedNote, /相反顺序/);
  await s.inst.onCopy();
  assert.match(s.log.clip, /相差 /);
  s.tap('onStartToday');
  assert.match(s.inst.data.start, /^\d{4}-\d{2}-\d{2}$/);
  s.tap('onClear');
  assert.strictEqual(s.inst.data.rows.length, 0);
});

test('密码页：用 wx.getRandomValues 取字节；失败/缺失时降级并标注；参数错误不取随机数', async () => {
  let asked = 0;
  const s = setup('password', {
    getRandomValues: ({ length, success }) => {
      asked = length;
      success({ randomValues: require('node:crypto').randomBytes(length).buffer.slice(0) });
    }
  });
  s.input('onLenChange', 20);
  await s.inst.onGenerate();
  assert.strictEqual(s.inst.data.password.length, 20);
  assert.ok(asked >= 20);
  assert.strictEqual(s.inst.data.sourceNote, '');
  await s.inst.onCopy();
  assert.strictEqual(s.log.clip, s.inst.data.password);

  // 没有选任何类型：提示且不请求随机数
  asked = 0;
  ['lower', 'upper', 'digit'].forEach((k) => s.tap('onToggle', { key: k }));
  await s.inst.onGenerate();
  assert.match(s.inst.data.error, /至少选择/);
  assert.strictEqual(asked, 0);

  // 没有 getRandomValues：降级并标注
  const f = setup('password', { getRandomValues: undefined });
  await f.inst.onGenerate();
  assert.strictEqual(f.inst.data.password.length, 16);
  assert.match(f.inst.data.sourceNote, /Math\.random/);

  // 接口调用失败：同样降级
  const g = setup('password', { getRandomValues: ({ fail }) => fail({ errMsg: 'fail' }) });
  await g.inst.onGenerate();
  assert.match(g.inst.data.sourceNote, /Math\.random/);
  assert.strictEqual(g.inst.data.password.length, 16);
});

test('密码页：连点生成只执行一次（防重复点击）', async () => {
  let calls = 0;
  const s = setup('password', {
    getRandomValues: ({ length, success }) => {
      calls += 1;
      setTimeout(() => success({ randomValues: new Uint8Array(length).fill(7).buffer }), 5);
    }
  });
  const a = s.inst.onGenerate();
  const b = s.inst.onGenerate();
  assert.strictEqual(b, undefined);
  await a;
  assert.strictEqual(calls, 1);
});

// 假的 canvas：记录 fillRect
function fakeCanvas() {
  const rects = [];
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      fillRect: (...a) => rects.push(a),
      clearRect() {},
      set fillStyle(v) {
        rects.style = v;
      }
    })
  };
  const query = { select: () => ({ fields: () => ({ exec: (cb) => cb([{ node: canvas }]) }) }) };
  return { canvas, rects, createSelectorQuery: () => query };
}

test('二维码页：生成并绘制到 canvas、保存到相册、权限被拒时引导去设置', async () => {
  const fc = fakeCanvas();
  let saved = null;
  let saveError = null;
  const s = setup('qrcode', {
    createSelectorQuery: fc.createSelectorQuery,
    canvasToTempFilePath: ({ canvas, success }) => {
      assert.strictEqual(canvas, fc.canvas);
      success({ tempFilePath: '/tmp/qr.png' });
    },
    saveImageToPhotosAlbum: ({ filePath, success, fail }) => {
      if (saveError) fail({ errMsg: saveError });
      else {
        saved = filePath;
        success();
      }
    }
  });
  await s.inst.onMake();
  assert.match(s.inst.data.error, /请先输入/);
  assert.strictEqual(s.inst.data.hasQr, false);
  s.tap('onSave');
  assert.match(s.log.toasts.pop(), /请先生成/);

  s.input('onInput', '示例公司工具箱 张三');
  await s.inst.onMake();
  assert.strictEqual(s.inst.data.hasQr, true);
  assert.strictEqual(fc.canvas.width, 600);
  assert.ok(fc.rects.length > 20);
  assert.deepStrictEqual(fc.rects[0], [0, 0, 600, 600]); // 先铺白底
  assert.match(s.inst.data.info, /版本 \d+/);

  await s.inst.onPickLevel({ currentTarget: { dataset: { id: 'H' } } });
  assert.strictEqual(s.inst.data.level, 'H');

  await s.inst.onSave();
  assert.strictEqual(saved, '/tmp/qr.png');
  assert.match(s.log.toasts.pop(), /已保存/);

  saveError = 'saveImageToPhotosAlbum:fail auth deny';
  await s.inst.onSave();
  assert.strictEqual(s.log.openSetting, 1);

  saveError = 'saveImageToPhotosAlbum:fail cancel';
  const n = s.log.toasts.length;
  await s.inst.onSave();
  assert.strictEqual(s.log.toasts.length, n); // 用户取消不提示

  saveError = 'saveImageToPhotosAlbum:fail system error';
  await s.inst.onSave();
  assert.match(s.log.toasts.pop(), /保存失败/);

  await s.inst.onCopy();
  assert.strictEqual(s.log.clip, '示例公司工具箱 张三');
  await s.inst.onClear();
  assert.strictEqual(s.inst.data.hasQr, false);
});

test('二维码页：超过 1000 字符给出提示，太长装不下给出人话错误；画布取不到时提示', async () => {
  const fc = fakeCanvas();
  const s = setup('qrcode', { createSelectorQuery: fc.createSelectorQuery });
  s.input('onInput', 'a'.repeat(1200));
  await s.inst.onMake();
  assert.match(s.inst.data.warning, /超过 1000/);
  assert.strictEqual(s.inst.data.hasQr, true);
  s.input('onInput', 'a'.repeat(4000));
  await s.inst.onMake();
  assert.match(s.inst.data.error, /内容太长/);
  assert.strictEqual(s.inst.data.hasQr, false);

  const bad = setup('qrcode', {
    createSelectorQuery: () => ({ select: () => ({ fields: () => ({ exec: (cb) => cb([null]) }) }) })
  });
  bad.input('onInput', 'abc');
  await bad.inst.onMake();
  assert.match(bad.inst.data.error, /画布没有准备好/);
});
