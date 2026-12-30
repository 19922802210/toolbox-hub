// 第四轮质量审查（核心质量线）的回归测试：每一项在修复前都会失败
// Round-4 core-quality review: regression tests, each one fails on the code before the fix
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { memory } = require('./helpers');
const B = require('../pages/backup/logic');
const backup = require('../utils/backup');
const J = require('../pages/tools/json/logic');
const R = require('../pages/tools/regex/logic');
const C = require('../pages/tools/case/logic');
const core = require('../services/ai-core');
const { estimateTokensSafe, estimateTokens } = require('../utils/token');
const { t } = require('../utils/i18n');

const ROOT = path.join(__dirname, '..');

// ---------- 对话页：假 wx + 真实页面对象（Node 模拟，不是真机） ----------

const textStream = (chunks) => ({
  textStream: {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        next: async () => (i < chunks.length ? { value: chunks[i++], done: false } : { done: true }),
        return: async () => ({ done: true })
      };
    }
  }
});

/** 加载对话页；opts.full() 返回 true 时 setStorageSync 抛出和微信一样的「存储已满」错误 */
function chatPage(opts = {}) {
  const store = new Map();
  const toasts = [];
  global.getApp = () => ({
    globalData: { theme: 'light', pendingPrompt: null },
    themeListeners: [],
    langListeners: [],
    refreshTheme: () => 'light',
    refreshLang: () => 'zh'
  });
  global.wx = {
    getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
    setStorageSync: (k, v) => {
      if (opts.full && opts.full()) throw new Error('setStorageSync:fail exceed storage max size 10Mb');
      store.set(k, JSON.stringify(v));
    },
    removeStorageSync: (k) => store.delete(k),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    setNavigationBarColor() {},
    setBackgroundColor() {},
    setBackgroundTextStyle() {},
    onAppHide() {},
    offAppHide() {},
    showModal: (o) => o.success({ confirm: true }),
    setClipboardData: (o) => o.success(),
    switchTab() {},
    navigateTo() {}
  };
  let def;
  global.Page = (d) => {
    def = d;
  };
  ['pages/chat/index', 'utils/page'].forEach((f) => delete require.cache[require.resolve(path.join(ROOT, f))]);
  require(path.join(ROOT, 'pages/chat/index'));
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) => {
        if (k.startsWith('locks.')) {
          this.data.locks[k.slice(6)] = p[k];
          return;
        }
        const m = /^(\w+)\[(\d+)\]\.(\w+)$/.exec(k);
        if (m) this.data[m[1]][Number(m[2])][m[3]] = p[k];
        else this.data[k] = p[k];
      });
    },
    getTabBar: () => ({ setData() {} }),
    selectComponent: (sel) => (sel === '#dl-toast' ? { show: (o) => toasts.push(o.text) } : null)
  });
  inst.onLoad({});
  inst.onShow();
  const send = async (text) => {
    inst.setData({ input: text, canSend: true });
    const p = inst.onSend();
    await new Promise((r) => setImmediate(r));
    await p;
  };
  return { inst, store, toasts, send };
}

const ai = require('../services/ai');
function withChat(fn, opts) {
  return async () => {
    ai.setDemo(false);
    ai.setMock({ stream: () => textStream(['好的']) });
    try {
      await fn(chatPage(opts));
    } finally {
      ai.setMock(null);
      delete global.Page;
      delete global.getApp;
      delete global.wx;
    }
  };
}
const savedAnywhere = (store, text) => [...store.values()].some((v) => v.includes(text));

// ---------- 数据层 ----------

test('备份导入：图库 id 为 constructor、toString、__proto__ 时不损坏图库 / backup import: gallery ids such as "constructor" do not corrupt the gallery', () => {
  const src = memory();
  src.storage.addGallery({ prompt: '本机原有的图', path: 'wxfile://local-1' });
  const bk = JSON.parse(B.buildExport(src.storage).text);
  // __proto__ 要写成 JSON 里的自有键，和真实的备份文件一样经过 JSON.parse
  const evil = JSON.parse(
    '[{"id":"constructor","prompt":"甲","ts":3},{"id":"toString","prompt":"乙","ts":2},{"id":"__proto__","prompt":"丙","ts":1}]'
  );
  bk.data.gallery = bk.data.gallery.concat(evil);
  const parsed = B.parseImport(JSON.stringify(bk));
  assert.ok(parsed.ok, parsed.error);

  const dst = memory();
  assert.ok(B.runImport(dst.storage, parsed.backup).ok);
  const list = dst.storage.listGallery(); // 修复前这里抛 TypeError / threw TypeError before the fix
  assert.deepEqual(
    list.map((g) => g.prompt),
    ['本机原有的图', '甲', '乙', '丙'],
    '导入的每张图都应完整保存 / every imported item must be stored intact'
  );
  assert.ok(B.buildExport(dst.storage).text.includes('"丙"'), '导入后还能再导出 / export still works after the import');
});

test(
  '对话页：在设置页清空对话后回到对话页，新消息能保存 / chat: after clearing chat history in Settings, new messages are saved',
  withChat(async ({ inst, store, toasts, send }) => {
    await send('清空前的问题');
    const SL = require('../pages/settings/logic');
    const { storage } = require('../utils/storage');
    assert.ok(SL.runClear(storage, 'chat').ok);
    inst.onShow(); // 切回对话 tab / switch back to the chat tab
    assert.equal(
      inst.data.messages.length,
      0,
      '清空后不应再显示旧对话 / the cleared conversation must not stay on screen'
    );
    toasts.length = 0;
    await send('清空后的问题');
    assert.ok(
      !toasts.includes(t('storage.sessionMissing')),
      '不应提示「会话不存在」 / must not show "session missing": ' + toasts.join(',')
    );
    assert.ok(savedAnywhere(store, '清空后的问题'), '新问题应已保存 / the new question must be saved');
  })
);

test(
  '对话页：导入另一台手机的备份后回到对话页，新消息能保存 / chat: after importing a backup from another phone, new messages are saved',
  withChat(async ({ inst, store, toasts, send }) => {
    await send('导入前的问题');
    const other = memory();
    const s = other.storage.createSession({ title: '另一台手机的会话' }).data;
    other.storage.saveMessages(s.id, [{ id: 'm1', role: 'user', content: '旧问题' }]);
    const { storage } = require('../utils/storage');
    assert.ok(B.runImport(storage, B.parseImport(B.buildExport(other.storage).text).backup).ok);
    inst.onShow();
    toasts.length = 0;
    await send('导入后的问题');
    assert.ok(
      !toasts.includes(t('storage.sessionMissing')),
      '不应提示「会话不存在」 / must not show "session missing": ' + toasts.join(',')
    );
    assert.ok(savedAnywhere(store, '导入后的问题'), '新问题应已保存 / the new question must be saved');
    assert.ok(savedAnywhere(store, '旧问题'), '导入的会话保留 / the imported session is kept');
  })
);

let storageFull = false;
test(
  '对话页：存储已满时改模型、轮数、温度会提示保存失败 / chat: changing model, rounds or temperature shows an error when storage is full',
  withChat(
    async ({ inst, toasts }) => {
      storageFull = true;
      inst.onRoundsChange({ detail: { value: 12 } });
      inst.onTempChange({ detail: { value: 3 } });
      inst.applyModel('hy3', '');
      assert.equal(
        toasts.filter((x) => x === t('storage.noSpace')).length,
        3,
        '三次写入失败都要提示 / each failed save must be reported: ' + toasts.join(',')
      );
    },
    { full: () => storageFull }
  )
);

test('备份导出：本地只保留一个导出文件，分享的文件名带时间 / backup export: one local file is reused, the shared name keeps the time', async () => {
  const written = new Set();
  const shared = [];
  global.wx = {
    env: { USER_DATA_PATH: 'wxfile://usr' },
    getFileSystemManager: () => ({ writeFileSync: (p) => written.add(p) }),
    shareFileMessage: (o) => {
      shared.push(o.fileName);
      o.success();
    }
  };
  try {
    for (const at of [1, 2, 3]) assert.ok((await backup.exportToFile({ exportedAt: at })).ok);
    assert.equal(
      written.size,
      1,
      '多次导出不应留下多个文件 / repeated exports must not leave several files: ' + [...written]
    );
    assert.deepEqual(shared, ['toolbox-backup-1.json', 'toolbox-backup-2.json', 'toolbox-backup-3.json']);
  } finally {
    delete global.wx;
  }
});

// ---------- JSON ----------

test('JSON：超出 JS 精度的数字格式化、压缩后保持原样 / json: numbers beyond JS precision are kept as written', () => {
  const src =
    '{"id": 12345678901234567890, "big": 1e400, "tiny": 1e-400, "list": [9007199254740993, 1.5], "s": "12345678901234567890"}';
  assert.equal(
    J.run(src, 'minify').text,
    '{"id":12345678901234567890,"big":1e400,"tiny":1e-400,"list":[9007199254740993,1.5],"s":"12345678901234567890"}'
  );
  const formatted = J.run(src, 'format', 2).text;
  assert.match(formatted, /\n {2}"id": 12345678901234567890,\n/);
  assert.match(formatted, /\n {4}9007199254740993,\n/);
  // 普通数字照旧由 JSON.stringify 输出 / ordinary numbers still go through JSON.stringify
  assert.equal(J.run('[1.0, 1e2, -0, 0.5]', 'minify').text, '[1,100,0,0.5]');
  // 原文里有 \u0001 转义时换用别的占位字符 / another placeholder is used when the text contains \u0001
  assert.equal(J.run('["\\u0001", 12345678901234567890]', 'minify').text, '["\\u0001",12345678901234567890]');
  // 顶层就是一个大数 / a big number at the top level
  assert.equal(J.run('12345678901234567890', 'format').text, '12345678901234567890');
});

test('JSON：出错位置是 emoji 时提示里显示完整字符 / json: the error message shows the whole emoji', () => {
  const r = J.run('😀{"a": 1}');
  assert.equal(r.ok, false);
  assert.ok(
    r.message.includes('「😀」'),
    '提示里应是完整的 emoji / the message must contain the whole emoji: ' + r.message
  );
  assert.ok(J.run('{"a": 1, 😀}').message.includes('😀'));
});

// ---------- 正则 ----------

test('正则：外层是有限次数的嵌套量词也被拦下 / regex: nested quantifiers with a small fixed outer count are blocked', () => {
  // 修复前这些都放行，3000 字以内的文本就能让页面卡住数秒到数分钟（只做静态检查，不在测试里真跑）
  ['^(.*?,){9}P', '(a+){2,9}$', '(a+){2}$', '((a{1,9}){1,9}){1,9}$', '(\\w+\\s?){3}$'].forEach((p) => {
    const r = R.analyzeRisk(p);
    assert.ok(r, '应拦下 / must block ' + p);
    assert.equal(r.reason, 'nested', p);
  });
  // 每轮以固定字符开头或结尾的写法不误报 / unambiguous repeats are still allowed
  ['(\\d{1,3}\\.){3}\\d{1,3}', '(\\d{3}-){2}\\d{4}', '(\\w+\\s){2}\\w+', '(ab|cd){3}'].forEach((p) =>
    assert.equal(R.analyzeRisk(p), null, '误报 / false positive ' + p)
  );
});

test('正则：被分组包着的相邻量词也被拦下 / regex: adjacent quantifiers wrapped in groups are blocked', () => {
  ['(\\w+)\\s*(\\w+)$', '(\\w+)(?:\\w+)$', '(\\d+)(\\d+)'].forEach((p) => {
    const r = R.analyzeRisk(p);
    assert.ok(r, '应拦下 / must block ' + p);
    assert.equal(r.reason, 'adjacent', p);
  });
  ['(\\w+)\\s+(\\w+)', '(\\d+)\\.(\\d+)', '^(.*?),(.*?)$', '(\\w+)@(\\w+)'].forEach((p) =>
    assert.equal(R.analyzeRisk(p), null, '误报 / false positive ' + p)
  );
});

// ---------- 输入长度保护 ----------

test('输入长度保护：emoji、泰文、扩展 B 区汉字每个字至少算 1 个 Token / input guard: emoji, Thai and CJK Ext-B count at least 1 token each', () => {
  assert.ok(estimateTokensSafe('😀'.repeat(300)) >= 300, 'emoji');
  assert.ok(estimateTokensSafe('ส'.repeat(300)) >= 300, 'Thai / 泰文');
  assert.ok(estimateTokensSafe('𠀀'.repeat(300)) >= 300, 'CJK Ext-B / 扩展 B 区汉字');
  // 原有规则不变 / unchanged cases
  assert.equal(estimateTokensSafe('你好'), 2);
  assert.equal(estimateTokensSafe('abcdef'), 2);
  ['hello world', '中文English😀', 'ส😀a'].forEach((s) => assert.ok(estimateTokensSafe(s) >= estimateTokens(s), s));
  // 20 轮（设置允许的最多轮数）、每条 4000 字的泰文：修复前估算 2.8 万、全部放行，现在要从最早的对话裁掉
  const msgs = [];
  for (let i = 0; i < 20; i += 1)
    msgs.push({ role: 'user', content: 'ส'.repeat(4000) }, { role: 'assistant', content: 'ok' });
  msgs.push({ role: 'user', content: 'ส'.repeat(4000) });
  const fit = core.fitMessages(msgs);
  assert.ok(fit.dropped > 0, '超过 32k 估算上限时应裁剪 / must trim above the 32k estimate');
  assert.ok(fit.tokens <= core.INPUT_TOKEN_LIMIT);
});

// ---------- 大小写 ----------

test('大小写：标题格式保留非 ASCII 字母开头的大写 / case: title case capitalizes non-ASCII initials', () => {
  assert.equal(C.convert('École élève ÉTÉ über ÖL ñandú', 'title').text, 'École Élève Été Über Öl Ñandú');
  assert.equal(C.convert("hELLO wORLD, it's ok", 'title').text, "Hello World, It's Ok");
  assert.equal(C.convert('x-ray 3d (hello) 中文', 'title').text, 'X-Ray 3d (Hello) 中文');
});
