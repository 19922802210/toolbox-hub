// 演示模式测试：不提供 config.js、不提供 wx，全部在 Node 里模拟（不是真机，WXML 渲染未验证）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { createAi } = require('../services/ai');
const demo = require('../services/demo');
const demoConfig = require('../config/demo');
const config = require('../utils/config');
const { TEMPLATES } = require('../config/copy-templates');
const copyLogic = require('../pages/copy/logic');
const imageLogic = require('../pages/image/logic');
const setupLogic = require('../pages/setup/logic');
const { memory } = require('./helpers');

const ROOT = path.join(__dirname, '..');
const REQUIRED_IDS = [
  'weekly',
  'notice',
  'minutes',
  'summary',
  'leave',
  'moments',
  'ptitle',
  'video',
  'translate',
  'polish',
  'email',
  'event'
];

// 记录用量的假 usage
const fakeUsage = () => {
  const calls = [];
  return { calls, record: (x) => calls.push(x), summary: () => ({}) };
};

const newAi = (extra = {}) => {
  const usage = fakeUsage();
  const ai = createAi(Object.assign({ usage, isDemo: () => true, demoDelay: 0 }, extra));
  return { ai, usage };
};

test('没有 config.js 时就是演示模式（本测试的前提）', () => {
  assert.strictEqual(fs.existsSync(path.join(ROOT, 'config.js')), false);
  assert.strictEqual(config.isDemo(), true);
  assert.strictEqual(typeof global.wx, 'undefined');
});

test('对话：演示模式不碰 wx.cloud，流式输出预置回复，不计入用量', async () => {
  const { ai, usage } = newAi();
  const parts = [];
  const task = ai.stream({
    model: 'hy4-flash',
    messages: [{ role: 'user', content: '你好' }],
    onText: (d) => parts.push(d)
  });
  const res = await task.done;
  assert.strictEqual(res.stopped, false);
  assert.strictEqual(res.degraded, false);
  assert.ok(res.text.length > 20);
  assert.strictEqual(parts.join(''), res.text);
  assert.strictEqual(usage.calls.length, 0);
});

test('对话：可停止，保留已生成内容', async () => {
  const { ai } = newAi({ demoDelay: 2 });
  let task;
  let seen = '';
  task = ai.stream({
    model: 'hy4-flash',
    messages: [{ role: 'user', content: '你好' }],
    onText: (d, full) => {
      seen = full;
      task.stop();
    }
  });
  const res = await task.done;
  assert.strictEqual(res.stopped, true);
  assert.ok(res.text.length > 0);
  assert.ok(seen.length > 0);
  const whole = demoConfig.CHAT_REPLIES.general[0].zh;
  assert.ok(res.text.length < whole.length, '停止后不应拿到整段回复');
  assert.ok(whole.startsWith(res.text));
});

test('对话：重新生成轮转到不同的示例；代码关键词返回代码块；英文提问返回英文', async () => {
  const { ai } = newAi();
  const ask = (text) => ai.stream({ model: 'hy4-flash', messages: [{ role: 'user', content: text }] }).done;
  const a = await ask('你好');
  const b = await ask('你好');
  assert.notStrictEqual(a.text, b.text, '重新生成应换一条示例');
  const code = await ask('写一段代码');
  assert.ok(code.text.includes('```js'));
  const en = await ask('hello there');
  assert.ok(!/[\u3400-\u9fff]/.test(en.text), '英文提问应得到不含中文的回复');
});

test('对话：非流式 chat 也走演示回复', async () => {
  const { ai, usage } = newAi();
  const r = await ai.chat({ model: 'hy4-flash', messages: [{ role: 'user', content: '你好' }] });
  assert.ok(r.text.length > 20);
  assert.strictEqual(usage.calls.length, 0);
});

test('对话：未显式注入时跟随 utils/config（无 config.js 即演示），不需要 wx', async () => {
  const ai = createAi({ usage: fakeUsage(), demoDelay: 0 });
  assert.strictEqual(ai.isDemo(), true);
  assert.deepStrictEqual(ai.support().image, true);
  const r = await ai.stream({ model: 'hy4-flash', messages: [{ role: 'user', content: '你好' }] }).done;
  assert.ok(r.text);
  ai.setDemo(false);
  assert.strictEqual(ai.isDemo(), false);
  ai.setDemo(null);
  assert.strictEqual(ai.isDemo(), true);
});

test('生图：返回包内占位图，文件真实存在且是 PNG，不计入用量', async () => {
  const { ai, usage } = newAi();
  const img = await ai.image({ prompt: '一只猫' });
  assert.match(img.url, /^\/assets\/demo\/demo-\d\.png$/);
  assert.strictEqual(img.demo, true);
  const buf = fs.readFileSync(path.join(ROOT, img.url));
  assert.deepStrictEqual([...buf.slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.strictEqual(usage.calls.length, 0);
  const again = await ai.image({ prompt: '一只猫' });
  assert.strictEqual(again.url, img.url, '相同提示词得到同一张');
  const saved = await ai.saveImage(img.url);
  assert.deepStrictEqual(saved, { path: img.url, persisted: true, demo: true });
});

test('生图：完整流程入库到画廊，带 demo 标记，可保存相册的计划为 package', async () => {
  const { ai } = newAi();
  const { storage } = memory();
  const { item } = await imageLogic.generate({ ai, storage, prompt: '海边咖啡店', size: '1024x1024' });
  assert.strictEqual(item.demo, true);
  assert.strictEqual(item.persisted, true);
  const [row] = imageLogic.decorateGallery(storage.listGallery());
  assert.strictEqual(row.usable, true);
  assert.strictEqual(row.demo, true);
  assert.strictEqual(imageLogic.albumPlan(row), 'package');
  assert.strictEqual(imageLogic.savedFilePath(storage.listGallery()[0]), '', '包内图片不会被当成本地文件删除');
});

test('占位图文件齐全且与配置一致', () => {
  demoConfig.DEMO_IMAGES.forEach((img) => {
    assert.ok(fs.existsSync(path.join(ROOT, img.file)), img.file);
    assert.ok(img.zh && img.en);
  });
  assert.ok(demoConfig.DEMO_IMAGES.length >= 2 && demoConfig.DEMO_IMAGES.length <= 4);
});

test('示例数据：首次预置 3 个会话和 4 张图片，带 demo 标记，内容用虚构人名', () => {
  const { storage } = memory();
  assert.deepStrictEqual(demo.seed(storage, 'zh'), { seeded: true });
  const sessions = storage.listSessions();
  assert.strictEqual(sessions.length, 3);
  assert.ok(sessions.every((s) => s.demo === true));
  sessions.forEach((s) => assert.ok(storage.getMessages(s.id).length >= 2));
  const all = sessions
    .map((s) =>
      storage
        .getMessages(s.id)
        .map((m) => m.content)
        .join('')
    )
    .join('');
  assert.ok(all.includes('张三') && all.includes('李四') && all.includes('示例公司'));
  const gallery = storage.listGallery();
  assert.strictEqual(gallery.length, 4);
  assert.ok(gallery.every((g) => g.demo === true && g.persisted && g.path.startsWith('/assets/demo/')));
  assert.deepStrictEqual(demo.countDemo(storage), { sessions: 3, images: 4 });
});

test('示例数据：只预置一次，用户删除后不会重新出现', () => {
  const { storage } = memory();
  demo.seed(storage, 'zh');
  const first = storage.listSessions()[0];
  storage.deleteSession(first.id);
  assert.deepStrictEqual(demo.seed(storage, 'zh'), { seeded: false, reason: 'done' });
  assert.strictEqual(storage.listSessions().length, 2);
});

test('示例数据：不覆盖用户已有数据', () => {
  const { storage } = memory();
  const mine = storage.createSession({ title: '我的会话' }).data;
  storage.saveMessages(mine.id, [{ role: 'user', content: '真实内容' }]);
  assert.deepStrictEqual(demo.seed(storage, 'zh'), { seeded: false, reason: 'has-data' });
  assert.strictEqual(storage.listSessions().length, 1);
  assert.strictEqual(storage.getMessages(mine.id)[0].content, '真实内容');
  assert.strictEqual(storage.listGallery().length, 0);
  // 只有图片也算已有数据
  const other = memory().storage;
  other.addGallery({ prompt: 'x', path: 'wxfile://a.png', persisted: true, size: '1024x1024' });
  assert.strictEqual(demo.seed(other, 'zh').seeded, false);
  assert.strictEqual(other.listSessions().length, 0);
});

test('示例数据：一键清除只删 demo 数据，保留用户数据，且不再重新预置', () => {
  const { storage } = memory();
  demo.seed(storage, 'en');
  const mine = storage.createSession({ title: 'mine' }).data;
  storage.addGallery({ prompt: 'mine', path: 'wxfile://m.png', persisted: true, size: '1024x1024' });
  assert.deepStrictEqual(demo.clearDemo(storage), { sessions: 3, images: 4 });
  assert.deepStrictEqual(
    storage.listSessions().map((s) => s.id),
    [mine.id]
  );
  assert.strictEqual(storage.listGallery().length, 1);
  assert.deepStrictEqual(demo.countDemo(storage), { sessions: 0, images: 0 });
  assert.strictEqual(demo.seed(storage, 'en').seeded, false);
  assert.strictEqual(demo.clearDemo(storage).sessions, 0);
});

test('示例数据：英文会话标题为英文', () => {
  const { storage } = memory();
  demo.seed(storage, 'en');
  assert.ok(storage.listSessions().every((s) => /^Demo:/.test(s.title)));
});

test('文案工坊：模板数量不少于 12 且覆盖 12 项必备 id，buildPrompt 都能产出内容', () => {
  assert.ok(TEMPLATES.length >= 12);
  const ids = TEMPLATES.map((t) => t.id);
  REQUIRED_IDS.forEach((id) => assert.ok(ids.includes(id), '缺少模板 ' + id));
  assert.strictEqual(new Set(ids).size, ids.length, 'id 不重复');
  TEMPLATES.forEach((t) => {
    const values = {};
    t.fields.forEach((f) => {
      values[f.key] = f.type === 'select' ? f.options[0] : '张三 示例公司 ' + f.label;
    });
    const prompt = t.buildPrompt(values);
    assert.ok(prompt.length > 20, t.id);
    assert.ok(prompt.includes('张三 示例公司'), t.id + ' 应带入用户填写的内容');
    assert.strictEqual(copyLogic.validate(t, values).ok, true, t.id);
  });
});

test('文案工坊：每个模板在演示模式下得到与自己匹配的示例结果（流式）', async () => {
  const { ai } = newAi();
  for (const t of TEMPLATES) {
    const values = {};
    t.fields.forEach((f) => {
      values[f.key] = f.type === 'select' ? f.options[0] : '内容';
    });
    const task = copyLogic.startGenerate({ ai, model: 'hy4-flash', template: t, values });
    const res = await task.done;
    const expected = demoConfig.COPY_RESULTS.find((r) => r.id === t.id);
    assert.ok(expected, '缺少演示结果 ' + t.id);
    assert.strictEqual(res.text, expected.text, t.id);
  }
});

test('演示结果：每条演示文案都使用虚构人名与示例公司，不含真实联系方式', () => {
  const all = demoConfig.COPY_RESULTS.map((r) => r.text).join('\n') + JSON.stringify(demoConfig.DEMO_SESSIONS);
  assert.ok(all.includes('张三') && all.includes('李四') && all.includes('示例公司'));
  assert.ok(!/1[3-9]\d{9}/.test(all));
  assert.ok(!/@[a-z0-9-]+\./i.test(all));
});

test('配置说明页：中英文案字段一致，模式文案随状态切换', () => {
  assert.deepStrictEqual(Object.keys(demoConfig.UI.zh).sort(), Object.keys(demoConfig.UI.en).sort());
  assert.strictEqual(demoConfig.UI.zh.steps.length, demoConfig.UI.en.steps.length);
  const demoVm = setupLogic.viewModel({ isDemo: true, lang: 'zh' });
  assert.strictEqual(demoVm.modeText, demoConfig.UI.zh.modeDemo);
  assert.strictEqual(demoVm.hasDemoData, false);
  const realVm = setupLogic.viewModel({ isDemo: false, lang: 'en', counts: { sessions: 1, images: 0 } });
  assert.strictEqual(realVm.modeText, demoConfig.UI.en.modeReal);
  assert.strictEqual(realVm.hasDemoData, true);
  assert.deepStrictEqual(
    realVm.steps.map((s) => s.no),
    [1, 2, 3, 4, 5]
  );
});

test('语言判定：zh 开头用中文，其他用英文，读不到默认中文', () => {
  assert.strictEqual(
    demoConfig.detectLang(() => ({ getAppBaseInfo: () => ({ language: 'zh_CN' }) })),
    'zh'
  );
  assert.strictEqual(
    demoConfig.detectLang(() => ({ getAppBaseInfo: () => ({ language: 'en' }) })),
    'en'
  );
  assert.strictEqual(
    demoConfig.detectLang(() => null),
    'zh'
  );
});

test('注册：setup 页与 demo-banner 在 app.json，六个页面引入提示条', () => {
  const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
  assert.ok(app.pages.includes('pages/setup/index'));
  assert.strictEqual(app.usingComponents['demo-banner'], '/components/demo-banner/index');
  ['home', 'chat', 'image', 'copy', 'tools', 'mine'].forEach((p) => {
    const wxml = fs.readFileSync(path.join(ROOT, `pages/${p}/index.wxml`), 'utf8');
    assert.ok(wxml.includes('<demo-banner'), p + ' 缺少演示提示条');
  });
  ['js', 'json', 'wxml', 'wxss'].forEach((ext) =>
    assert.ok(fs.existsSync(path.join(ROOT, `pages/setup/index.${ext}`)))
  );
});

test('合规：额度不足提示写明三类额度来源；源码无网关/反代/token 转发', () => {
  const { ERRORS } = require('../services/ai-core');
  ['小程序基础库', '云函数', '云开发控制台'].forEach((s) => assert.ok(ERRORS.E_QUOTA[0].includes(s), s));
  const files = ['services/ai.js', 'services/ai-core.js', 'services/demo.js', 'app.js'];
  files.forEach((f) => {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/wx\.request|https?:\/\/|proxy|Authorization/i.test(text), f);
    assert.ok(!/api[ -]?gateway/i.test(text), f);
  });
});
