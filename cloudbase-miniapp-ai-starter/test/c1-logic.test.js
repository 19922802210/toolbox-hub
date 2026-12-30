const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const L = require('../pages/chat/logic');
const { PROMPT_PRESETS, CHIPS } = require('../config/chat-presets');
const { MODELS } = require('../config/models');

test('预设：5 个提示词、至少 6 个 chips，id 不重复且文本非空', () => {
  assert.deepStrictEqual(
    PROMPT_PRESETS.map((p) => p.name),
    ['通用助手', '办公文案', '文字审校', '翻译官', '代码助手']
  );
  assert.ok(CHIPS.length >= 6);
  assert.strictEqual(new Set(PROMPT_PRESETS.map((p) => p.id)).size, 5);
  assert.strictEqual(new Set(CHIPS.map((c) => c.id)).size, CHIPS.length);
  PROMPT_PRESETS.forEach((p) => assert.ok(p.text.length > 20 && p.text.length <= 2000));
  CHIPS.forEach((c) => assert.ok(c.label && c.text));
});

test('标题：取首句前 16 字，空内容为新对话，多空白折叠', () => {
  assert.strictEqual(L.deriveTitle('  帮我写\n\n周报  '), '帮我写 周报');
  assert.strictEqual(L.deriveTitle(''), '新对话');
  assert.strictEqual(L.deriveTitle('一二三四五六七八九十一二三四五六七八'), '一二三四五六七八九十一二三四五六…');
  assert.strictEqual(L.deriveTitle('一二三四五六七八九十一二三四五六'), '一二三四五六七八九十一二三四五六');
});

test('消息：追加、替换、删除不改原数组', () => {
  const a = L.createMessage('user', '你好');
  const base = [a];
  const b = L.appendMessage(base, L.createMessage('assistant', ''));
  assert.strictEqual(base.length, 1);
  assert.strictEqual(b.length, 2);
  const c = L.replaceMessage(b, b[1].id, { content: '在的' });
  assert.strictEqual(c[1].content, '在的');
  assert.strictEqual(b[1].content, '');
  assert.strictEqual(L.removeMessage(c, a.id).length, 1);
  assert.notStrictEqual(a.id, b[1].id);
});

test('消息：超过 200 条丢最旧，toStored 去掉界面字段', () => {
  const list = Array.from({ length: 203 }, (_, i) => ({ id: 'm' + i, role: 'user', content: 'x', ts: i }));
  const r = L.trimMessages(list);
  assert.strictEqual(r.list.length, 200);
  assert.strictEqual(r.trimmed, 3);
  assert.strictEqual(r.list[0].id, 'm3');
  assert.strictEqual(L.trimMessages(list.slice(0, 5)).trimmed, 0);
  const s = L.toStored({
    id: 'a',
    role: 'assistant',
    content: 'c',
    ts: 1,
    fav: true,
    streaming: true,
    stopped: true,
    degraded: false
  });
  assert.deepStrictEqual(s, { id: 'a', role: 'assistant', content: 'c', ts: 1, stopped: true });
});

test('重新生成：裁掉该助手回复及其后内容，取回对应提问', () => {
  const m = [
    { id: 'u1', role: 'user', content: '问1' },
    { id: 'a1', role: 'assistant', content: '答1' },
    { id: 'u2', role: 'user', content: '问2' },
    { id: 'a2', role: 'assistant', content: '', error: { code: 'E_NET' } }
  ];
  const r = L.trimForRegenerate(m, 'a2');
  assert.deepStrictEqual(
    r.kept.map((x) => x.id),
    ['u1', 'a1', 'u2']
  );
  assert.deepStrictEqual(
    r.history.map((x) => x.id),
    ['u1', 'a1']
  );
  assert.strictEqual(r.userText, '问2');
  assert.strictEqual(L.trimForRegenerate(m, 'u1'), null);
  assert.strictEqual(L.trimForRegenerate(m, 'nope'), null);
  assert.strictEqual(L.trimForRegenerate([{ id: 'a', role: 'assistant', content: 'x' }], 'a'), null);
});

test('发送条件：空白或正在生成都不能发', () => {
  assert.strictEqual(L.canSend('  \n', false), false);
  assert.strictEqual(L.canSend('你好', true), false);
  assert.strictEqual(L.canSend('你好', false), true);
});

test('会话：50 个上限与存储一致，删除后切换', () => {
  const { storage } = memory();
  for (let i = 0; i < 50; i++) assert.ok(storage.createSession({}).ok);
  const sessions = storage.listSessions();
  assert.strictEqual(L.canCreateSession(sessions), false);
  assert.strictEqual(L.canCreateSession(sessions.slice(1)), true);
  assert.strictEqual(storage.createSession({}).code, 'E_LIMIT');
  const list = [
    { id: 'a', updatedAt: 3 },
    { id: 'b', updatedAt: 9 },
    { id: 'c', updatedAt: 5 }
  ];
  assert.strictEqual(L.pickAfterDelete(list, 'b', 'b'), 'c');
  assert.strictEqual(L.pickAfterDelete(list, 'a', 'b'), 'b');
  assert.strictEqual(L.pickAfterDelete([{ id: 'a', updatedAt: 1 }], 'a', 'a'), '');
  const rows = L.sessionRows([{ id: 'a', title: '', preview: '', count: 0 }], 'a');
  assert.deepStrictEqual(rows[0], { id: 'a', title: '新对话', preview: '还没有消息', count: 0, current: true });
});

test('模型选择器：按期次置灰并说明原因，30 天内提示截止', () => {
  const at = (iso) => Date.parse(iso + 'T00:00:00+08:00');
  const ids = ['hy4-flash', 'hy4', 'deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'deepseek-v4.1-flash-1017'];
  let o = L.modelOptions('hy4-flash', at('2026-12-01'));
  assert.deepStrictEqual(
    o.map((x) => x.id),
    ids
  );
  assert.strictEqual(o.length, MODELS.length);
  assert.deepStrictEqual(
    o.map((x) => x.disabled),
    [false, false, true, false, false]
  );
  assert.strictEqual(o[2].note, '2027年1月1日 起可用');
  assert.strictEqual(o[0].selected, true);
  assert.strictEqual(o[0].tag, '快');
  assert.strictEqual(o[1].tag, '强');
  o = L.modelOptions('deepseek-v4.1-flash', at('2026-12-29'));
  assert.strictEqual(o[3].note, '2027年1月1日 起不再使用赠送额度');
  assert.strictEqual(o[3].disabled, false);
  assert.strictEqual(o[3].selected, true);
  o = L.modelOptions('deepseek-v4.1-flash', at('2027-01-10'));
  assert.deepStrictEqual(
    o.map((x) => x.disabled),
    [false, false, false, true, true]
  );
  assert.strictEqual(o[3].note, '已不在赠送额度内');
  assert.strictEqual(o[3].selected, false, '不可用的模型不显示为已选');
  o = L.modelOptions('hy4-flash', at('2027-01-22'));
  assert.strictEqual(o[3].note, '已下线');
  assert.strictEqual(L.isRetired('deepseek-v4.1-flash', at('2027-01-22')), true);
  assert.strictEqual(L.isRetired('deepseek-v4.1-flash', at('2027-01-02')), true, '不再抵扣也算不可用');
  assert.strictEqual(L.isRetired('hy4', at('2027-01-22')), false);
  assert.strictEqual(L.isRetired('hy3', at('2026-12-01')), true);
});

test('提示词：预设、自定义、回落与上限', () => {
  const custom = [{ id: 'c_1', name: '客服', text: '你是客服' }];
  assert.match(L.systemPromptText('office', custom), /办公文案/);
  assert.strictEqual(L.systemPromptText('c_1', custom), '你是客服');
  assert.strictEqual(L.resolvePromptId('c_gone', custom), 'general');
  const list = L.promptList(custom, 'c_1');
  assert.strictEqual(list.length, 6);
  assert.deepStrictEqual(
    list.filter((x) => x.selected).map((x) => x.id),
    ['c_1']
  );

  let items = [];
  for (let i = 0; i < 5; i++) {
    const r = L.addCustomPrompt(items, { name: '', text: '内容' + i });
    assert.ok(r.ok);
    items = r.list;
  }
  assert.strictEqual(items[0].name, '自定义1');
  assert.strictEqual(L.addCustomPrompt(items, { name: 'x', text: 'y' }).code, 'E_LIMIT');
  assert.strictEqual(L.addCustomPrompt([], { name: 'x', text: '  ' }).code, 'E_EMPTY');
  assert.strictEqual(L.addCustomPrompt([], { name: 'x', text: '长'.repeat(2001) }).code, 'E_TOO_LONG');
  assert.ok(L.addCustomPrompt([], { name: 'x', text: '长'.repeat(2000) }).ok);
  assert.strictEqual(
    L.addCustomPrompt([], { name: '一二三四五六七八九十十一', text: 'a' }).item.name,
    '一二三四五六七八九十'
  );
  assert.strictEqual(L.removeCustomPrompt(items, items[0].id).length, 4);
});

test('设置持久化：模型、轮数、温度、提示词写入后能读回', () => {
  const { storage } = memory();
  storage.patchSettings({
    model: 'hy4',
    rounds: L.clampRounds(30),
    temperature: L.clampTemperature(0.26),
    promptId: 'coder'
  });
  const s = storage.getSettings();
  assert.deepStrictEqual([s.model, s.rounds, s.temperature, s.promptId], ['hy4', 20, 0.3, 'coder']);
  const r = L.addCustomPrompt(s.customPrompts, { name: '客服', text: '你是客服' });
  storage.patchSettings({ customPrompts: r.list, promptId: r.item.id });
  assert.strictEqual(storage.getSettings().customPrompts[0].name, '客服');
  assert.strictEqual(storage.getSettings().promptId, r.item.id);
});

test('参数：轮数 1 到 20，温度 0 到 1，非法值取默认', () => {
  assert.deepStrictEqual([0, 1, 7.4, 99, 'x'].map(L.clampRounds), [1, 1, 7, 20, 6]);
  assert.deepStrictEqual([-1, 0, 0.74, 2, undefined].map(L.clampTemperature), [0, 0, 0.7, 1, 0.7]);
});

test('输入框高度：1 到 5 行', () => {
  assert.deepStrictEqual([0, 1, 3, 5, 9, undefined].map(L.inputHeight), [48, 48, 144, 240, 240, 48]);
});

test('收藏类型：用户消息为 prompt，助手回复为 reply', () => {
  assert.strictEqual(L.favType({ role: 'user' }), 'prompt');
  assert.strictEqual(L.favType({ role: 'assistant' }), 'reply');
  const p = L.favPayload({ role: 'user', content: '一二三四五六七八九十一二三四五六七八九十廿' });
  assert.strictEqual(p.title.length, 20);
  const { storage } = memory();
  assert.ok(storage.addFav(p).ok);
  assert.strictEqual(storage.addFav(p).code, 'E_DUP');
});

test('长按菜单：复制/收藏/删除，用户消息收藏文案不同', () => {
  const keys = (m, f) => L.menuItems(m, f).map((i) => i.key);
  assert.deepStrictEqual(keys({ role: 'assistant' }, false), ['copy', 'fav', 'delete']);
  assert.deepStrictEqual(keys({ role: 'assistant' }, true), ['copy', 'unfav', 'delete']);
  assert.strictEqual(L.menuItems({ role: 'user' }, false)[1].text, '收藏为提示词');
  assert.strictEqual(L.menuItems({ role: 'user' }, false)[2].danger, true);
});

test('错误文本带错误码', () => {
  assert.strictEqual(L.errorText({ code: 'E_NET', message: '网络不通' }), '网络不通（E_NET）');
  assert.strictEqual(L.errorText(null), '');
});
