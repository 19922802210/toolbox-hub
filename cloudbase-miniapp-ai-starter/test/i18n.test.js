// FEAT-003：中英双语界面（utils/i18n.js、locales、各页面的切换）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const i18n = require('../utils/i18n');
const zh = require('../locales/zh');
const en = require('../locales/en');
const { memory } = require('./helpers');

const ROOT = path.join(__dirname, '..');
const CJK = /[\u3400-\u9fff]/;
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function walk(dir, out = []) {
  fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach((e) => {
    const rel = path.posix.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out);
    else out.push(rel);
  });
  return out;
}

test.afterEach(() => {
  i18n.setLang('zh');
});

// ---------- 语言包 ----------

test('zh 与 en 的 key 完全一致，无空值，数组长度一致', () => {
  const a = i18n.flatten(zh);
  const b = i18n.flatten(en);
  assert.deepStrictEqual(Object.keys(a).sort(), Object.keys(b).sort());
  Object.keys(a).forEach((k) => {
    assert.ok(String(a[k]).trim() !== '', 'zh 空值 ' + k);
    assert.ok(String(b[k]).trim() !== '', 'en 空值 ' + k);
  });
  assert.ok(Object.keys(a).length > 800, '文案条数应覆盖全部界面');
});

test('英文包里没有汉字（示例数据 demoUi 之外的说明文字都是英文）', () => {
  const b = i18n.flatten(en);
  const hits = Object.keys(b).filter((k) => CJK.test(String(b[k])));
  // 允许的例外：语言选项本身的「中文」「语言 / Language」，以及说明模型输入示例的中文字样
  const allowed = new Set(['common.langZh', 'settings.language', 'tool_wordcount.cjk']);
  const bad = hits.filter((k) => !allowed.has(k));
  assert.deepStrictEqual(bad, []);
});

test('英文模板、预设、风格、快捷提问都没有汉字，也不含人名示例以外的中文', () => {
  i18n.setLang('en');
  const { TEMPLATES } = require('../config/copy-templates');
  const { PROMPT_PRESETS, CHIPS } = require('../config/chat-presets');
  const { STYLES } = require('../config/image-options');
  const { MODELS } = require('../config/models');
  const { TOOLS } = require('../config/tools');
  const L = require('../pages/copy/logic');
  TEMPLATES.forEach((t) => {
    assert.ok(!CJK.test(t.name + t.desc + t.category), t.id);
    t.fields.forEach((f) => assert.ok(!CJK.test(f.label + f.placeholder + (f.options || []).join('')), t.id + f.key));
    assert.ok(!CJK.test(t.buildPrompt({})), t.id + ' 空表单的英文提示词不应有中文');
  });
  PROMPT_PRESETS.forEach((p) => assert.ok(!CJK.test(p.name + p.text), p.id));
  CHIPS.forEach((c) => assert.ok(!CJK.test(c.label + c.text), c.id));
  STYLES.forEach((s) => assert.ok(!CJK.test(s.name + s.words), s.key));
  MODELS.forEach((m) => assert.ok(!CJK.test(m.name + m.desc + (m.tag || '')), m.id));
  TOOLS.forEach((t) => assert.ok(!CJK.test(t.name + t.desc), t.id));
  assert.ok(!CJK.test(L.systemPrompt()));
});

// ---------- t()、语言判定 ----------

test('t：取词、参数替换、缺 key 回退中文再回退 key 本身', () => {
  i18n.setLang('en');
  assert.strictEqual(i18n.t('common.copied'), 'Copied');
  assert.strictEqual(i18n.t('storage.sessionFull', { n: 50 }), 'You already have 50 chats. Delete an old one first');
  assert.strictEqual(i18n.t('no.such.key'), 'no.such.key');
  assert.strictEqual(i18n.t('common.copied', null, 'zh'), '已复制');
  assert.strictEqual(i18n.t('storage.sessionFull', { n: 7 }, 'zh'), '会话已满 7 个，请先删除旧会话');
  // 缺失的参数保持原样，不抛错
  assert.strictEqual(i18n.fill('a {x} b {y}', { x: 1 }), 'a 1 b {y}');
  // 数组取词
  assert.strictEqual(i18n.t('fmt.weekdays').length, 7);
  // 当前语言缺 key 时回退中文
  const saved = en.__probe;
  en.__probe = undefined;
  zh.__probe = '只有中文';
  assert.strictEqual(i18n.t('__probe'), '只有中文');
  delete zh.__probe;
  en.__probe = saved;
  delete en.__probe;
});

test('语言判定：zh 开头为中文，其余为英文，读不到用中文；auto 跟随系统，手动选择优先', () => {
  const sys = (language) => () => ({ getAppBaseInfo: () => ({ language }) });
  assert.strictEqual(i18n.detectLang(sys('zh_CN')), 'zh');
  assert.strictEqual(i18n.detectLang(sys('zh-TW')), 'zh');
  assert.strictEqual(i18n.detectLang(sys('en')), 'en');
  assert.strictEqual(i18n.detectLang(sys('ja')), 'en');
  assert.strictEqual(
    i18n.detectLang(() => null),
    'zh'
  );
  assert.strictEqual(
    i18n.detectLang(() => ({ getSystemInfoSync: () => ({ language: 'fr' }) })),
    'en'
  );
  assert.strictEqual(i18n.setLang('auto', sys('en_US')), 'en');
  assert.strictEqual(i18n.getPref(), 'auto');
  assert.strictEqual(i18n.setLang('zh', sys('en_US')), 'zh');
  assert.strictEqual(i18n.setLang('en', sys('zh_CN')), 'en');
  assert.strictEqual(i18n.getPref(), 'en');
  assert.strictEqual(i18n.setLang('klingon'), 'zh');
  assert.strictEqual(i18n.getPref(), 'auto');
  assert.deepStrictEqual(i18n.PREFS, ['auto', 'zh', 'en']);
});

test('config/demo 的 detectLang 与 i18n 是同一套判定', () => {
  const demo = require('../config/demo');
  const sys = (language) => () => ({ getAppBaseInfo: () => ({ language }) });
  assert.strictEqual(demo.detectLang(sys('en')), i18n.detectLang(sys('en')));
  i18n.setLang('en');
  assert.strictEqual(demo.detectLang(), 'en');
  assert.strictEqual(demo.ui(demo.detectLang()).bannerAction, 'How to enable real AI');
  i18n.setLang('zh');
  assert.strictEqual(demo.detectLang(), 'zh');
});

// ---------- 设置与备份 ----------

test('设置：lang 默认 auto，可保存；备份导出带 lang，旧备份缺该字段仍可导入并回到 auto', () => {
  const { storage } = memory();
  assert.strictEqual(storage.getSettings().lang, 'auto');
  assert.strictEqual(storage.patchSettings({ lang: 'en' }).ok, true);
  assert.strictEqual(storage.getSettings().lang, 'en');
  const backupLib = require('../utils/backup');
  const out = backupLib.buildBackup(storage);
  assert.strictEqual(out.data.settings.lang, 'en');
  assert.strictEqual(backupLib.validateBackup(out).ok, true);

  // 旧版本备份：settings 里没有 lang
  const old = JSON.parse(JSON.stringify(out));
  delete old.data.settings.lang;
  assert.strictEqual(backupLib.validateBackup(old).ok, true);
  const target = memory().storage;
  assert.strictEqual(backupLib.applyBackup(target, old).ok, true);
  assert.strictEqual(target.getSettings().lang, 'auto');

  // 非法取值被拦下
  const bad = JSON.parse(JSON.stringify(out));
  bad.data.settings.lang = 'xx';
  const res = backupLib.validateBackup(bad);
  assert.strictEqual(res.ok, false);
  assert.ok(res.errors.some((e) => /语言/.test(e)));
});

test('英文界面的存储和备份错误提示是英文', () => {
  i18n.setLang('en');
  const { storage } = memory();
  assert.strictEqual(storage.renameSession('nope', 'x').message, 'Chat not found');
  assert.strictEqual(storage.addFav({ type: 'copy', content: ' ' }).message, 'Nothing to favorite');
  const backupLib = require('../utils/backup');
  assert.deepStrictEqual(backupLib.validateBackup({}).errors, ['This is not a backup file from this app']);
  const core = require('../services/ai-core');
  const e = core.normalizeError({ message: 'request:fail timeout' });
  assert.strictEqual(e.code, 'E_TIMEOUT');
  assert.match(e.message, /Waited too long/);
  i18n.setLang('zh');
  assert.match(core.normalizeError({ message: 'request:fail timeout' }).message, /等太久了/);
});

// ---------- 发给模型的内容 ----------

test('12 个模板在中英文下 buildPrompt 都非空，且带入填写内容', () => {
  const { TEMPLATES } = require('../config/copy-templates');
  ['zh', 'en'].forEach((lang) => {
    i18n.setLang(lang);
    assert.strictEqual(TEMPLATES.length, 12);
    TEMPLATES.forEach((t) => {
      const values = {};
      t.fields.forEach((f) => {
        values[f.key] = 'VAL_' + f.key;
      });
      const prompt = t.buildPrompt(values);
      assert.ok(prompt.trim().length > 20, `${lang} ${t.id}`);
      t.fields.forEach((f) => assert.ok(prompt.includes('VAL_' + f.key), `${lang} ${t.id} 缺 ${f.key}`));
      assert.ok(!/\{\w+\}/.test(prompt), `${lang} ${t.id} 有未替换的占位符`);
      assert.ok(t.buildPrompt({}).trim().length > 20, `${lang} ${t.id} 空表单`);
    });
  });
});

test('英文界面：系统提示词、文案写作要求、生图风格词都是英文，模型被要求用英文回复', () => {
  i18n.setLang('en');
  const chat = require('../pages/chat/logic');
  const copy = require('../pages/copy/logic');
  const image = require('../pages/image/logic');
  assert.match(chat.systemPromptText('general', []), /Reply in English/);
  assert.match(chat.systemPromptText('coder', []), /Reply in English/);
  const msgs = copy.buildMessages(copy.getTemplate('weekly'), {});
  assert.match(msgs[0].content, /English/);
  assert.match(msgs[1].content, /^Please write a weekly work report/);
  assert.strictEqual(
    image.composePrompt('a cat', 'photo'),
    'a cat, realistic photography style, natural light, sharp details'
  );
  i18n.setLang('zh');
  assert.match(chat.systemPromptText('general', []), /中文助手/);
  assert.strictEqual(image.composePrompt('一只猫', 'water'), '一只猫，水彩画风格，柔和晕染');
});

test('下拉值跨语言：草稿里存的是另一种语言的选项，按序号换成当前语言', () => {
  const copy = require('../pages/copy/logic');
  const { getTemplate } = require('../config/copy-templates');
  const tpl = getTemplate('moments');
  i18n.setLang('zh');
  const zhValues = { tone: '幽默', size: '长（200 字左右）', topic: '周年庆' };
  i18n.setLang('en');
  const norm = copy.normalizeSelects(tpl, zhValues);
  assert.strictEqual(norm.tone, 'Humorous');
  assert.strictEqual(norm.size, 'Long (about 200 words)');
  assert.strictEqual(norm.topic, '周年庆');
  assert.strictEqual(copy.normalizeSelects(tpl, { tone: '不存在' }).tone, 'Relaxed');
  assert.deepStrictEqual(copy.restoreDraft(tpl, { tone: '商务' }), { tone: 'Business' });
  i18n.setLang('zh');
  assert.strictEqual(copy.normalizeSelects(tpl, { tone: 'Humorous' }).tone, '幽默');
});

test('演示模式：英文提示词得到英文成稿，中文提示词得到中文成稿', () => {
  const demoService = require('../services/demo');
  const { TEMPLATES } = require('../config/copy-templates');
  TEMPLATES.forEach((t) => {
    i18n.setLang('en');
    const en1 = demoService.createReplier().pick([{ role: 'user', content: t.buildPrompt({}) }]);
    assert.ok(en1.kind.startsWith('copy:') && en1.kind !== 'copy:other', 'en ' + t.id + ' ' + en1.kind);
    assert.ok(!/[\u4e00-\u9fff]{4}/.test(en1.text.replace(/张三|李四|王五|示例公司/g, '')), 'en 成稿含中文 ' + t.id);
    i18n.setLang('zh');
    const zh1 = demoService.createReplier().pick([{ role: 'user', content: t.buildPrompt({}) }]);
    assert.strictEqual(zh1.kind, en1.kind);
    assert.ok(/[\u4e00-\u9fff]/.test(zh1.text));
  });
  // 英文界面下泛用的英文提示词也走英文兜底
  const other = demoService.createReplier().pick([{ role: 'user', content: 'Please write something nice' }]);
  assert.strictEqual(other.kind, 'copy:other');
  assert.match(other.text, /Demo result/);
});

// ---------- WXML 与源码引用的 key 都存在 ----------

// 页面或组件声明的文案分区
function sectionsOf(jsText) {
  const m = /i18n:\s*\[([^\]]*)\]/.exec(jsText) || /i18nBehavior\(\[([^\]]*)\]\)/.exec(jsText);
  return m ? (m[1].match(/'([\w]+)'/g) || []).map((s) => s.slice(1, -1)) : [];
}

test('每个 WXML 里用到的 {{t.xxx}} 在中英文两个语言包里都有定义', () => {
  const wxmls = walk('pages')
    .concat(walk('components'), ['custom-tab-bar/index.wxml'])
    .filter((f) => f.endsWith('.wxml'));
  let checked = 0;
  wxmls.forEach((f) => {
    const text = read(f).replace(/<!--[\s\S]*?-->/g, '');
    const used = new Set();
    let m;
    const re = /\bt\.(\w+)/g;
    while ((m = re.exec(text))) used.add(m[1]);
    if (!used.size) return;
    const js = f.replace(/\.wxml$/, '.js');
    const sections = sectionsOf(read(js));
    ['zh', 'en'].forEach((lang) => {
      i18n.setLang(lang);
      const dict = i18n.dict(sections);
      used.forEach((k) => {
        checked += 1;
        assert.ok(dict[k] !== undefined && dict[k] !== '', `${f} 用了 t.${k}，但 ${lang} 的分区 [${sections}] 里没有`);
      });
    });
  });
  assert.ok(checked > 300, '检查数量: ' + checked);
});

test("源码里 t('字面量') 的 key 在两个语言包里都存在", () => {
  const files = ['app.js', 'custom-tab-bar/index.js']
    .concat(['pages', 'components', 'utils', 'services', 'config'].reduce((acc, d) => acc.concat(walk(d)), []))
    .filter((f) => f.endsWith('.js') && f !== 'utils/qrcode.js' && f !== 'utils/i18n.js');
  const flatZh = i18n.flatten(zh);
  const flatEn = i18n.flatten(en);
  const has = (flat, key) => Object.keys(flat).some((k) => k === key || k.startsWith(key + '.'));
  let checked = 0;
  files.forEach((f) => {
    const text = read(f);
    const re = /\bt\(\s*'([A-Za-z_][\w.]*)'(?!\s*\+)/g; // 排除 t('about.privacy' + i) 这类拼接
    let m;
    while ((m = re.exec(text))) {
      checked += 1;
      assert.ok(has(flatZh, m[1]), `${f}: zh 缺 ${m[1]}`);
      assert.ok(has(flatEn, m[1]), `${f}: en 缺 ${m[1]}`);
    }
  });
  assert.ok(checked > 300, '检查数量: ' + checked);
});

test('源码里用字符串拼出来的 key（tools.xxx、tpl.xxx 等）对每个 id 都存在', () => {
  const flat = i18n.flatten(en);
  const ids = require('../config/tools').TOOLS.map((t) => t.id);
  ids.forEach((id) => {
    ['name', 'desc'].forEach((f) => assert.ok(flat[`tools.${id}.${f}`], id + f));
  });
  ['photo', 'illust', 'poster', 'guofeng', 'cyber', 'water', 'render3d', 'pixel'].forEach((k) =>
    assert.ok(flat[`styles.${k}.words`], k)
  );
  ['E_SDK_MISSING', 'E_QUOTA', 'E_UNKNOWN', 'E_NET', 'E_AUTH'].forEach((c) => assert.ok(flat['errors.' + c], c));
  ['L', 'M', 'Q', 'H'].forEach((l) => assert.ok(flat['tool_qrcode.level' + l], l));
  ['upper', 'lower', 'title', 'camel', 'snake', 'kebab'].forEach((m) => assert.ok(flat['tool_case.' + m], m));
  [
    'length',
    'weight',
    'temperature',
    'mm',
    'cm',
    'm',
    'km',
    'in',
    'ft',
    'yd',
    'mi',
    'chi',
    'li',
    'mg',
    'g',
    'kg',
    't',
    'jin',
    'liang',
    'lb',
    'oz',
    'C',
    'F',
    'K'
  ].forEach((u) => assert.ok(flat['tool_unit.' + u], u));
  ['chat', 'image', 'copy', 'tools', 'mine'].forEach((e) => assert.ok(flat['home.entries.' + e], e));
  ['favorites', 'usage', 'backup', 'settings', 'setup', 'about'].forEach((e) =>
    assert.ok(flat[`mine.entries.${e}.name`], e)
  );
  ['chat', 'gallery', 'usage', 'favs', 'cache'].forEach((e) => assert.ok(flat[`settings.clearItems.${e}.name`], e));
});

test('WXML 与 json 里没有硬编码中文（注释除外），例外清单为空', () => {
  const files = walk('pages')
    .concat(walk('components'), ['custom-tab-bar/index.wxml', 'custom-tab-bar/index.json', 'app.json'])
    .filter((f) => /\.(wxml|json)$/.test(f));
  const hits = [];
  files.forEach((f) => {
    read(f)
      .replace(/<!--[\s\S]*?-->/g, '')
      .split('\n')
      .forEach((ln, i) => {
        if (CJK.test(ln)) hits.push(`${f}:${i + 1}`);
      });
  });
  assert.deepStrictEqual(hits, []);
});

// ---------- 切换语言立即生效 ----------

// 假 Page/getApp/wx：与 b-page.test.js 同一套路
function setupPage(options) {
  const app = {
    globalData: { theme: 'light' },
    themeListeners: [],
    langListeners: [],
    refreshTheme() {
      return 'light';
    }
  };
  const titles = [];
  global.getApp = () => app;
  global.wx = {
    setNavigationBarColor() {},
    setBackgroundColor() {},
    setBackgroundTextStyle() {},
    setNavigationBarTitle: (o) => titles.push(o.title),
    onAppHide() {},
    offAppHide() {}
  };
  let def;
  global.Page = (d) => {
    def = d;
  };
  delete require.cache[require.resolve('../utils/page')];
  require('../utils/page').createPage(options);
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) => {
        this.data[k] = p[k];
      });
    }
  });
  return { inst, app, titles };
}
const cleanup = () => {
  delete global.Page;
  delete global.getApp;
  delete global.wx;
};

test('页面：onLoad 取当前语言文案并设置导航栏标题；语言切换监听触发后立即更新 t、lang、标题，并调用页面的 onLangChange', () => {
  const calls = [];
  const { inst, app, titles } = setupPage({
    i18n: ['settings'],
    data: {},
    onLangChange(lang) {
      calls.push(lang);
    }
  });
  try {
    inst.onLoad({});
    assert.strictEqual(inst.data.t.navTitle, '设置');
    assert.strictEqual(inst.data.lang, 'zh');
    assert.strictEqual(titles[titles.length - 1], '设置');
    assert.strictEqual(app.langListeners.length, 1);
    i18n.setLang('en');
    app.langListeners.forEach((fn) => fn('en'));
    assert.strictEqual(inst.data.t.navTitle, 'Settings');
    assert.strictEqual(inst.data.t.language, '语言 / Language');
    assert.strictEqual(inst.data.lang, 'en');
    assert.strictEqual(titles[titles.length - 1], 'Settings');
    assert.deepStrictEqual(calls, ['zh', 'en']);
    // 卸载后监听被移除
    inst.onUnload();
    assert.strictEqual(app.langListeners.length, 0);
  } finally {
    cleanup();
  }
});

test('页面：回到页面时发现语言已变（别处改的），onShow 补一次同步；工具页用工具名作标题', () => {
  const { inst, titles } = setupPage({ i18n: ['tl', 'tool_json'], navTitleKey: 'tools.json.name', data: {} });
  try {
    inst.onLoad({});
    assert.strictEqual(titles[titles.length - 1], 'JSON 格式化');
    i18n.setLang('en');
    inst.onShow();
    assert.strictEqual(inst.data.t.format, 'Format');
    assert.strictEqual(titles[titles.length - 1], 'JSON formatter');
  } finally {
    cleanup();
  }
});

test('$confirm 的按钮文字：中文最多 4 字，英文最多 8 个字符；$fail 带错误码', () => {
  const { inst } = setupPage({ data: {} });
  try {
    inst.onLoad({});
    let modal;
    global.wx.showModal = (o) => {
      modal = o;
      o.success({ confirm: true });
    };
    i18n.setLang('en');
    return inst.$confirm({ confirmText: 'Delete everything' }).then(() => {
      assert.strictEqual(modal.confirmText, 'Delete e');
      const toasts = [];
      inst.$toast = (text) => toasts.push(text);
      inst.$fail({ message: 'Too many requests', code: 'E_RATE' });
      assert.strictEqual(toasts[0], 'Too many requests (E_RATE)');
      i18n.setLang('zh');
      inst.$fail({ message: '请求太频繁', code: 'E_RATE' });
      assert.strictEqual(toasts[1], '请求太频繁（E_RATE）');
    });
  } finally {
    cleanup();
  }
});

test('app.setLang：保存到设置、立即生效并通知所有监听；refreshLang 读设置（导入备份后调用）', () => {
  const store = new Map();
  global.wx = {
    getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
    setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
    removeStorageSync: (k) => store.delete(k),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    getAppBaseInfo: () => ({ language: 'en_US', theme: 'light' }),
    setNavigationBarColor() {},
    setBackgroundColor() {},
    setBackgroundTextStyle() {}
  };
  let def;
  global.App = (d) => {
    def = d;
  };
  ['../app', '../utils/config', '../utils/storage'].forEach((m) => {
    delete require.cache[require.resolve(m)];
  });
  try {
    require('../app');
    const app = Object.assign({}, def, { langListeners: [], themeListeners: [] });
    const seen = [];
    app.langListeners.push((lang) => seen.push(lang));
    // 首次启动：没有保存过语言，跟随系统（这里是英文）
    app.onLaunch();
    assert.strictEqual(i18n.getLang(), 'en');
    assert.strictEqual(i18n.getPref(), 'auto');
    // 用户选中文：保存、立即生效、通知监听
    const res = app.setLang('zh');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(i18n.getLang(), 'zh');
    assert.strictEqual(JSON.parse(store.get('dl:settings')).lang, 'zh');
    assert.deepStrictEqual(seen, ['zh']);
    app.setLang('en');
    assert.strictEqual(i18n.getLang(), 'en');
    assert.deepStrictEqual(seen, ['zh', 'en']);
    // 再次启动：读到保存的偏好
    i18n.setLang('zh');
    app.onLaunch();
    assert.strictEqual(i18n.getLang(), 'en');
    // 非法取值回到 auto
    app.setLang('xx');
    assert.strictEqual(i18n.getPref(), 'auto');
  } finally {
    delete global.wx;
    delete global.App;
  }
});

test('设置页：语言三选一，选后调用 app.setLang 并标出选中项；选项文字不随界面语言变化', () => {
  const L = require('../pages/settings/logic');
  i18n.setLang('en');
  const rows = L.langRows('en');
  assert.deepStrictEqual(
    rows.map((r) => r.key),
    ['auto', 'zh', 'en']
  );
  assert.deepStrictEqual(
    rows.map((r) => r.selected),
    [false, false, true]
  );
  assert.deepStrictEqual(
    rows.map((r) => r.name),
    ['Follow system', '中文', 'English']
  );
  assert.match(read('pages/settings/index.wxml'), /onPickLang/);
  assert.match(read('pages/settings/index.wxml'), /\{\{t\.language\}\}/);
  assert.strictEqual(i18n.t('settings.language'), '语言 / Language');
  assert.strictEqual(i18n.t('settings.language', null, 'zh'), '语言 / Language');
});

test('自定义 tabBar：文字随语言切换', () => {
  let def;
  global.Component = (d) => {
    def = d;
  };
  global.getApp = () => ({ globalData: { theme: 'light' }, themeListeners: [], langListeners: [] });
  global.wx = {};
  const file = path.join(ROOT, 'custom-tab-bar/index.js');
  delete require.cache[file];
  try {
    require(file);
    assert.deepStrictEqual(
      def.data.list.map((x) => x.text),
      ['首页', '对话', '生图', '工具箱', '我的']
    );
    const app = getApp();
    const self = Object.assign({}, def.methods, {
      data: JSON.parse(JSON.stringify(def.data)),
      setData(p) {
        Object.assign(this.data, p);
      }
    });
    def.lifetimes.attached.call(self);
    i18n.setLang('en');
    self.langListener();
    assert.deepStrictEqual(
      self.data.list.map((x) => x.text),
      ['Home', 'Chat', 'Image', 'Toolbox'.replace('Toolbox', 'Tools'), 'Me']
    );
    assert.strictEqual(app.langListeners.length, 0); // getApp 每次返回新对象，这里只验证不抛错
  } finally {
    delete global.Component;
    delete global.getApp;
    delete global.wx;
  }
});

test('组件语言混入：attached 取当前语言文案，监听触发后刷新', () => {
  const { i18nBehavior } = require('../utils/i18n-behavior');
  const app = { langListeners: [] };
  global.getApp = () => app;
  try {
    const b = i18nBehavior(['demoUi']);
    const self = {
      data: Object.assign({}, b.data),
      setData(p) {
        Object.assign(this.data, p);
      }
    };
    b.lifetimes.attached.call(self);
    assert.strictEqual(self.data.t.bannerAction, '如何开启真实 AI');
    i18n.setLang('en');
    app.langListeners.forEach((fn) => fn());
    assert.strictEqual(self.data.t.bannerAction, 'How to enable real AI');
    b.lifetimes.detached.call(self);
    assert.strictEqual(app.langListeners.length, 0);
  } finally {
    delete global.getApp;
  }
});

test('格式化：问候、星期、数量单位随语言变化', () => {
  const f = require('../utils/format');
  const d = new Date(2026, 0, 5, 9, 0, 0); // 周一早上
  assert.strictEqual(f.greeting(d), '早上好');
  assert.strictEqual(f.weekday(d), '星期一');
  assert.strictEqual(f.formatNumber(123456), '12.3 万');
  assert.strictEqual(f.formatNumber(250000000), '2.50 亿');
  i18n.setLang('en');
  assert.strictEqual(f.greeting(d), 'Good morning');
  assert.strictEqual(f.weekday(d), 'Monday');
  assert.strictEqual(f.formatNumber(123456), '123.5K');
  assert.strictEqual(f.formatNumber(2500000), '2.5M');
  assert.strictEqual(f.formatNumber(3200000000), '3.20B');
  assert.strictEqual(f.formatNumber(999), '999');
});

test('英文界面下的页面逻辑文案：对话、生图、设置、收藏、用量、备份、关于', () => {
  i18n.setLang('en');
  const chat = require('../pages/chat/logic');
  assert.strictEqual(chat.deriveTitle(''), 'New chat');
  assert.strictEqual(chat.displayTitle('新对话'), 'New chat'); // 中文界面存下的默认标题，英文界面里显示英文
  assert.strictEqual(chat.displayTitle('My plan'), 'My plan');
  assert.match(chat.retireDate('2027-01-22T00:00:00+08:00'), /^2027-1-22$/);
  assert.strictEqual(chat.addCustomPrompt([], { name: '', text: 'x' }, 'c1').item.name, 'Custom 1');
  assert.strictEqual(chat.addCustomPrompt([], { name: '', text: '' }).message, 'The prompt cannot be empty');
  assert.deepStrictEqual(
    chat.menuItems({ role: 'user' }, false).map((x) => x.text),
    ['Copy', 'Save as prompt', 'Delete']
  );

  const image = require('../pages/image/logic');
  assert.strictEqual(image.validatePrompt('').message, 'Describe the picture you want first');
  assert.strictEqual(image.styleRows('photo')[0].name, 'Photo');
  assert.strictEqual(
    image
      .menuItems({ usable: false }, false)
      .map((x) => x.text)
      .join('|'),
    'Reuse prompt|Delete'
  );
  assert.match(
    image.downloadFailText('downloadFile:fail domain list', 'https://a.example.com/x.png'),
    /a\.example\.com/
  );

  const settings = require('../pages/settings/logic');
  assert.deepStrictEqual(
    settings.themeRows('dark').map((r) => r.name),
    ['Follow system', 'Light', 'Dark']
  );
  assert.strictEqual(settings.CLEAR_ITEMS[0].name, 'Chat history');
  const rowsFeb = settings.modelRows('hy4-flash', Date.parse('2027-02-01'));
  assert.strictEqual(rowsFeb.find((r) => r.id === 'deepseek-v4.1-flash').note, 'Retired');
  assert.strictEqual(settings.modelRows('hy4-flash', Date.parse('2026-12-01'))[2].note, 'Available from 2027-1-1');

  const favorites = require('../pages/favorites/logic');
  const rows = favorites.toRows([{ id: 'f1', type: 'prompt', content: 'hello', ts: 1 }]);
  assert.strictEqual(rows[0].typeName, 'Chat prompts');
  assert.strictEqual(rows[0].carryText, 'Use in Chat');
  assert.deepStrictEqual(
    favorites.menuItems(rows[0]).map((x) => x.text),
    ['Copy', 'Use in Chat', 'Delete']
  );

  const usage = require('../pages/usage/logic');
  const view = usage.shapeSummary({
    total: { calls: 2, tokens: 1500, images: 0 },
    byModel: [{ model: 'hy4', calls: 2, tokens: 1500, promptTokens: 1000, completionTokens: 500 }]
  });
  assert.strictEqual(view.total.name, 'Total');
  assert.strictEqual(view.rows[0].callsText, '2 calls');
  assert.strictEqual(view.rows[0].name, 'Hunyuan 4');

  const backup = require('../pages/backup/logic');
  assert.strictEqual(backup.parseImport('').error, 'Nothing to import. Paste the backup JSON or pick a file first');
  assert.strictEqual(backup.summaryLines({ sessions: 1, messages: 2, favs: 3, gallery: 4 })[0], '1 chats, 2 messages');

  const about = require('../pages/about/logic');
  assert.match(about.quotaParagraphs()[0], /Hunyuan 4 Flash, Hunyuan 4, DeepSeek V4\.1 Flash/);
  assert.match(about.quotaParagraphs()[3], /"Hunyuan 4 Flash"/);
  assert.strictEqual(about.infoRows({ envId: '', version: '0.1.0', sdkVersion: '3.17.4' })[0].value, 'Not configured');

  const home = require('../pages/home/logic');
  assert.strictEqual(home.mainEntries()[2].name, 'Copy Studio');
  assert.strictEqual(
    home.overviewFrom({ total: { calls: 3, estimatedCalls: 1 } }).estimateHint,
    '1 calls use estimated Token counts'
  );
  // 最近使用里的工具和模板按当前语言显示名称
  const recent = home.recentRows([
    { key: 'tool:json', title: 'JSON 格式化', path: '/p', type: 'tool', ts: 2 },
    { key: 'copy:weekly', title: '工作周报', path: '/q', type: 'copy', ts: 1 }
  ]);
  assert.deepStrictEqual(
    recent.map((r) => r.title),
    ['JSON formatter', 'Weekly report']
  );
});

test('英文界面下的工具逻辑文案', () => {
  i18n.setLang('en');
  const json = require('../pages/tools/json/logic');
  assert.strictEqual(json.run('').message, 'Enter or paste JSON first');
  assert.match(json.run('{"a":}').message, /^Line 1, column 6: unexpected character "}"/);
  assert.strictEqual(json.run('[1,2]', 'check').message, 'Valid JSON (array, 2 items)');
  assert.strictEqual(json.run('{"a":1}', 'minify').message, 'Minified (object, 1 properties)');
  const unit = require('../pages/tools/unit/logic');
  assert.strictEqual(unit.CATEGORIES[0].name, 'Length');
  assert.strictEqual(unit.convertText('temperature', 'C', 'K', 'abc').message, 'Numbers only, e.g. 12.5 or -3');
  const pwd = require('../pages/tools/password/logic');
  assert.strictEqual(pwd.strengthLabel(90), 'Strong');
  assert.strictEqual(pwd.check({ length: 2, lower: true }), 'Length must be a whole number from 4 to 64');
  const dd = require('../pages/tools/datediff/logic');
  assert.strictEqual(dd.diff('', '').message, 'Pick a start date and an end date');
  assert.strictEqual(
    dd.toText(dd.diff('2025-01-01', '2025-01-08'), '2025-01-01', '2025-01-08').split('\n')[1],
    '7 days apart'
  );
  const ts = require('../pages/tools/timestamp/logic');
  assert.strictEqual(
    ts.parseTimestamp('abc').message,
    'A timestamp must be a number, e.g. 1700000000 or 1700000000000'
  );
  const qr = require('../pages/tools/qrcode/logic');
  assert.deepStrictEqual(
    qr.levelRows().map((l) => l.name),
    ['L about 7%', 'M about 15%', 'Q about 25%', 'H about 30%']
  );
  const wc = require('../pages/tools/wordcount/logic');
  assert.strictEqual(wc.rows(wc.count('hi there'))[3].label, 'English words');
  assert.strictEqual(wc.toText(wc.count('hi')).split('\n')[0], 'Characters: 2');
  const base64 = require('../pages/tools/base64/logic');
  assert.match(base64.run('!!!', 'decode').message, /^Decoding failed/);
  const url = require('../pages/tools/url/logic');
  assert.strictEqual(url.run('', 'encode', 'component').message, 'Enter the text to process first');
  const cs = require('../pages/tools/case/logic');
  assert.deepStrictEqual(
    cs.modeRows().map((m) => m.name),
    ['UPPERCASE', 'lowercase', 'Title Case', 'camelCase', 'snake_case', 'kebab-case']
  );
  const tl = require('../pages/tools/textlines/logic');
  assert.strictEqual(tl.process('').message, 'Enter the text to process first, one item per line');
  const tools = require('../pages/tools/logic');
  assert.ok(tools.filterTools('json').length >= 1);
  assert.ok(tools.filterTools('二维码').length === 1, '中文关键词在英文界面仍可搜到');
  assert.ok(tools.filterTools('qr').length === 1, '英文关键词在中文界面也可搜到');
});
