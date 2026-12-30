// 二期客户端同步纯逻辑：规范化与指纹、快照、变化检测、分批、写回本机、合并、退避、用量增量、调用通道。
// Node 里用内存存储模拟，不是真机。
const test = require('node:test');
const assert = require('node:assert');
const core = require('../services/cloud-sync-core');
const T = require('../services/cloud-transport');
const { memory } = require('./helpers');

const T0 = Date.parse('2026-12-30T09:00:00+08:00');

function seed(storage) {
  const s = storage.createSession({ title: '周报' }).data;
  storage.saveMessages(s.id, [
    { id: 'm_1', role: 'user', content: '帮张三写周报', ts: T0, fav: true, streaming: false },
    { id: 'm_2', role: 'assistant', content: '好的，以下是周报……', ts: T0 + 1000, model: 'hy4-flash' }
  ]);
  storage.addFav({ type: 'prompt', title: '周报', content: '帮张三写周报' });
  storage.addGallery({
    prompt: '示例广场海报',
    size: '1024x1024',
    path: 'wxfile://tmp/a.png',
    persisted: true,
    width: 1024,
    height: 1024
  });
  storage.setDraft('copy:weekly', { topic: '示例公司周报' });
  storage.setDraft('chat', '还没发出去的话');
  storage.patchSettings({ model: 'hy4', theme: 'dark' });
  return s;
}

test('指纹：键顺序不影响结果，内容变化会改变指纹', () => {
  assert.strictEqual(core.stable({ b: 1, a: [2, { d: 1, c: 2 }] }), core.stable({ a: [2, { c: 2, d: 1 }], b: 1 }));
  assert.strictEqual(core.hashData({ a: 1, b: 2 }), core.hashData({ b: 2, a: 1 }));
  assert.notStrictEqual(core.hashData({ a: 1 }), core.hashData({ a: 2 }));
  assert.match(core.hash('x'), /^[0-9a-f]{16}$/);
});

test('快照：只取可同步的字段；画廊不含文件路径；设置不含主题；对话输入框草稿不同步', () => {
  const { storage } = memory();
  const s = seed(storage);
  const { items } = core.snapshot(storage);
  const kinds = [...items.values()].map((e) => e.kind).sort();
  assert.deepStrictEqual(kinds, ['draft', 'fav', 'gallery', 'session', 'settings']);
  const session = items.get('session:' + s.id).data;
  assert.strictEqual(session.messages.length, 2);
  assert.deepStrictEqual(Object.keys(session.messages[0]).sort(), ['content', 'id', 'role', 'ts']);
  assert.strictEqual(session.windowStart, 0);
  const g = [...items.values()].find((e) => e.kind === 'gallery').data;
  assert.strictEqual(g.path, undefined);
  assert.strictEqual(g.persisted, undefined);
  assert.strictEqual(g.prompt, '示例广场海报');
  const st = items.get('settings:settings').data;
  assert.strictEqual(st.theme, undefined);
  assert.strictEqual(st.model, 'hy4');
  assert.ok(items.has('draft:copy:weekly'));
  assert.ok(![...items.keys()].some((k) => k === 'draft:chat'));
});

test('快照：演示数据默认不同步，演示模式的本地模拟里才包含', () => {
  const { storage } = memory();
  const s = storage.createSession({ title: '示例' }).data;
  storage.touchSession(s.id, { demo: true });
  storage.addGallery({
    prompt: '示例',
    size: '1024x1024',
    path: '/assets/demo/demo-1.png',
    persisted: true,
    demo: true
  });
  assert.strictEqual(core.snapshot(storage).items.size, 1, '只剩设置');
  assert.strictEqual(core.snapshot(storage, { includeDemo: true }).items.size, 3);
});

test('会话窗口：超过 100KB 时只上传最近的消息，并记下窗口起点', () => {
  const msgs = Array.from({ length: 150 }, (_, i) => ({
    id: 'm_' + i,
    role: i % 2 ? 'assistant' : 'user',
    content: '字'.repeat(1000),
    ts: T0 + i
  }));
  const d = core.sessionData({ id: 's_x', title: 't', updatedAt: T0 }, msgs);
  const { byteSize } = require('../utils/storage');
  assert.ok(byteSize(d.messages) <= core.SESSION_WINDOW_BYTES);
  assert.ok(d.messages.length < 150 && d.messages.length > 20);
  assert.strictEqual(d.windowStart, d.messages[0].ts);
  assert.strictEqual(d.meta.count, 150);
  assert.strictEqual(d.messages[d.messages.length - 1].id, 'm_149');
  // 单条消息就超过窗口：至少保留最后一条
  const huge = core.sessionData({ id: 's_y' }, [{ role: 'user', content: 'a'.repeat(30000), ts: 1 }]);
  assert.strictEqual(huge.messages.length, 1);
  assert.strictEqual(huge.messages[0].content.length, 20000, '单条内容截到 2 万字');
  // 错误对象只留错误码
  assert.strictEqual(
    core.cleanMessage({ role: 'assistant', content: '', error: { code: 'E_RATE', message: 'x' } }).error,
    'E_RATE'
  );
  assert.strictEqual(core.cleanMessage({ role: 'tool', content: 'x' }), null);
});

test('变化检测：新增、修改、删除，未变化的不上传；基线版本号来自上次同步', () => {
  const { storage } = memory();
  seed(storage);
  let snap = core.snapshot(storage).items;
  const ops = core.collectChanges(snap, {}, {}, T0);
  assert.strictEqual(ops.length, 5);
  assert.ok(ops.every((o) => o.baseVersion === 0 && !o.deleted));
  // 模拟全部同步成功
  const known = {};
  ops.forEach((o) => {
    known[o.id] = { h: o.hash, v: 1, u: o.updatedAt };
  });
  assert.deepStrictEqual(core.collectChanges(snap, known, {}, T0), []);
  // 改名（会话的 updatedAt 不变）→ 用发现变化的时间
  const sid = storage.listSessions()[0].id;
  storage.renameSession(sid, '新标题');
  const fav = storage.listFavs()[0];
  storage.removeFav(fav.id);
  snap = core.snapshot(storage).items;
  const dirtyAt = { ['session:' + sid]: T0 + 5000 };
  const next = core.collectChanges(snap, known, dirtyAt, T0 + 9000);
  assert.strictEqual(next.length, 2);
  const upd = next.find((o) => o.kind === 'session');
  assert.strictEqual(upd.baseVersion, 1);
  assert.strictEqual(upd.updatedAt, T0 + 5000);
  const del = next.find((o) => o.deleted);
  assert.deepStrictEqual([del.kind, del.key, del.baseVersion, del.data], ['fav', fav.id, 1, null]);
  assert.deepStrictEqual(core.toWire(del), {
    kind: 'fav',
    key: fav.id,
    baseVersion: 1,
    updatedAt: T0 + 9000,
    deleted: true
  });
  // 已经是墓碑的不会重复删除
  known['fav:' + fav.id] = { h: '', v: 2, u: T0, d: true };
  assert.strictEqual(core.collectChanges(snap, known, dirtyAt, T0).filter((o) => o.deleted).length, 0);
});

test('默认设置首次同步时修改时间记为 1，不会覆盖别的设备上的自定义设置', () => {
  const { storage } = memory();
  const ops = core.collectChanges(core.snapshot(storage).items, {}, {}, T0);
  assert.strictEqual(ops.length, 1);
  assert.strictEqual(ops[0].updatedAt, 1);
  assert.ok(core.isDefaultSettings(ops[0].data));
  storage.patchSettings({ rounds: 9 });
  const custom = core.collectChanges(core.snapshot(storage).items, {}, {}, T0);
  assert.strictEqual(custom[0].updatedAt, T0);
});

test('分批：按条数与字节切分', () => {
  const ops = Array.from({ length: 120 }, (_, i) => ({ id: 'fav:f_' + i, size: 10 }));
  assert.deepStrictEqual(
    core.planBatches(ops).map((b) => b.length),
    [50, 50, 20]
  );
  const big = Array.from({ length: 5 }, (_, i) => ({ id: 'session:s_' + i, size: 100 * 1024 }));
  assert.deepStrictEqual(
    core.planBatches(big).map((b) => b.length),
    [2, 2, 1]
  );
  assert.deepStrictEqual(core.planBatches([]), []);
});

test('写回本机：会话合并保留本机更早的消息；画廊保留本机文件；重复收藏跳过；本机已满不写', () => {
  const { storage } = memory();
  const s = storage.createSession({ title: '长会话' }).data;
  const local = Array.from({ length: 10 }, (_, i) => ({ id: 'm_' + i, role: 'user', content: 'old' + i, ts: T0 + i }));
  storage.saveMessages(s.id, local);
  const remote = {
    kind: 'session',
    key: s.id,
    deleted: false,
    updatedAt: T0 + 100,
    data: {
      meta: { id: s.id, title: '改过的标题', model: 'hy4', promptId: 'general', updatedAt: T0 + 100, count: 12 },
      messages: [
        { id: 'm_8', role: 'user', content: 'old8', ts: T0 + 8 },
        { id: 'm_9', role: 'user', content: 'edited', ts: T0 + 9 },
        { id: 'm_10', role: 'assistant', content: 'new', ts: T0 + 10 }
      ],
      windowStart: T0 + 8
    }
  };
  assert.deepStrictEqual(core.applyRemote(storage, remote), { ok: true });
  const msgs = storage.getMessages(s.id);
  assert.deepStrictEqual(
    msgs.map((m) => m.content),
    ['old0', 'old1', 'old2', 'old3', 'old4', 'old5', 'old6', 'old7', 'old8', 'edited', 'new']
  );
  const meta = storage.listSessions()[0];
  assert.strictEqual(meta.title, '改过的标题');
  assert.strictEqual(meta.count, 11);
  assert.strictEqual(meta.preview, 'new');

  // 画廊：本机已有这张图时只更新元数据，文件路径保留
  const g = storage.addGallery({ prompt: '猫', size: '1024x1024', path: 'wxfile://usr/cat.png', persisted: true }).data;
  core.applyRemote(storage, {
    kind: 'gallery',
    key: g.id,
    deleted: false,
    data: { id: g.id, prompt: '橘猫', size: '1024x1024', ts: g.ts }
  });
  const g2 = storage.listGallery()[0];
  assert.deepStrictEqual([g2.prompt, g2.path, g2.persisted], ['橘猫', 'wxfile://usr/cat.png', true]);
  // 别的设备生成的图：标记为本机缺文件
  core.applyRemote(storage, {
    kind: 'gallery',
    key: 'g_remote_1',
    deleted: false,
    data: { prompt: '狗', size: '1024x1024', ts: T0 }
  });
  assert.strictEqual(storage.listGallery().find((x) => x.id === 'g_remote_1').missingFile, true);
  // 删除画廊项时删掉本机文件
  const removed = [];
  core.applyRemote(storage, { kind: 'gallery', key: g.id, deleted: true }, { removeFile: (p) => removed.push(p) });
  assert.deepStrictEqual(removed, ['wxfile://usr/cat.png']);

  // 收藏：内容相同、ID 不同时保留本机那条
  storage.addFav({ type: 'prompt', content: '同一句话' });
  const dup = core.applyRemote(storage, {
    kind: 'fav',
    key: 'f_other',
    deleted: false,
    data: { type: 'prompt', content: '同一句话', ts: T0 }
  });
  assert.deepStrictEqual(dup, { ok: false, reason: 'dup' });
  // 会话已满
  for (let i = storage.listSessions().length; i < 50; i++) storage.createSession({ title: 'x' + i });
  const full = core.applyRemote(
    storage,
    Object.assign({}, remote, { key: 's_new_one', data: Object.assign({}, remote.data, { windowStart: 0 }) })
  );
  assert.deepStrictEqual(full, { ok: false, reason: 'full' });
  // 不合法的数据
  assert.strictEqual(core.applyRemote(storage, { kind: 'session', key: 's_bad', data: { meta: 1 } }).reason, 'invalid');
  assert.strictEqual(core.applyRemote(storage, { kind: 'hack', key: 'x' }).reason, 'invalid');
  assert.strictEqual(core.applyRemote(storage, { kind: 'draft', key: 'chat', data: { value: 'x' } }).reason, 'invalid');
});

test('写回本机：草稿与设置；设置只合并允许的字段并通知变化', () => {
  const { storage } = memory();
  core.applyRemote(storage, {
    kind: 'draft',
    key: 'copy:notice',
    deleted: false,
    data: { value: { title: '放假通知' } }
  });
  assert.deepStrictEqual(storage.getDraft('copy:notice'), { title: '放假通知' });
  core.applyRemote(storage, { kind: 'draft', key: 'copy:notice', deleted: true });
  assert.strictEqual(storage.getDraft('copy:notice'), null);
  const changed = [];
  core.applyRemote(
    storage,
    {
      kind: 'settings',
      key: 'settings',
      deleted: false,
      data: { model: 'hy4', lang: 'en', theme: 'dark', demoSeeded: true }
    },
    { onSettings: (c) => changed.push(...c) }
  );
  const s = storage.getSettings();
  assert.deepStrictEqual([s.model, s.lang, s.theme], ['hy4', 'en', 'system']);
  assert.deepStrictEqual(changed.sort(), ['lang', 'model']);
});

test('冲突判断、退避、游标回退、北京时间日期', () => {
  assert.strictEqual(core.remoteWins({ updatedAt: 2 }, 1, 'd1'), true);
  assert.strictEqual(core.remoteWins({ updatedAt: 1 }, 2, 'd1'), false);
  assert.strictEqual(core.remoteWins({ updatedAt: 1, device: 'd2' }, 1, 'd1'), true);
  assert.strictEqual(core.remoteWins({ updatedAt: 1, device: 'd0' }, 1, 'd1'), false);
  const fixed = () => 0.5;
  assert.strictEqual(core.nextDelay(1, fixed), 30000);
  assert.strictEqual(core.nextDelay(2, fixed), 60000);
  assert.strictEqual(core.nextDelay(20, fixed), 30 * 60 * 1000);
  assert.ok(core.nextDelay(1, () => 0) >= 24000 && core.nextDelay(1, () => 0.999) <= 36000);
  assert.deepStrictEqual(core.rewind({ t: 50000, id: 'i_x' }), { t: 40000, id: '' });
  assert.deepStrictEqual(core.rewind({ t: 5 }), { t: 0, id: '' });
  const server = require('../scripts/cloud-shared/day');
  [Date.parse('2026-12-31T15:59:59Z'), Date.parse('2026-12-31T16:00:00Z'), T0].forEach((ts) =>
    assert.strictEqual(core.dayKey(ts), server.dayKey(ts))
  );
});

test('用量增量：相对基线按模型计算；本地重置后从 0 算；生图只计张数；未知模型跳过', () => {
  const models = ['hy4-flash', 'hy4', 'hy-image-v3.5-preview'];
  const local = (calls, tokens, images, since = 1) => ({
    since,
    byModel: {
      'hy4-flash': { calls, promptTokens: tokens, completionTokens: tokens, images: 0, estimatedCalls: 1 },
      'hy-image-v3.5-preview': { calls: images, images, promptTokens: 0, completionTokens: 0, estimatedCalls: 0 },
      'other-model': { calls: 9, promptTokens: 9, completionTokens: 9 }
    }
  });
  const snap = core.usageSnapshot(local(2, 10, 1));
  const rows = core.usageRows(local(5, 40, 3), snap, models, 'hy-image-v3.5-preview');
  assert.deepStrictEqual(rows, [
    { model: 'hy4-flash', calls: 3, promptTokens: 30, completionTokens: 30, images: 0, estimatedCalls: 0 },
    { model: 'hy-image-v3.5-preview', calls: 2, promptTokens: 0, completionTokens: 0, images: 2, estimatedCalls: 0 }
  ]);
  assert.deepStrictEqual(core.usageRows(local(2, 10, 1), snap, models, 'x'), []);
  // 本地重置（since 变了）：从 0 开始算
  const reset = core.usageRows(local(1, 5, 0, 99), snap, models, 'hy-image-v3.5-preview');
  assert.deepStrictEqual(
    reset.map((r) => [r.model, r.calls]),
    [['hy4-flash', 1]]
  );
  assert.deepStrictEqual(core.usageRows(null, snap, models, 'x'), []);
});

test('真实调用通道：成功取 data；云函数返回错误码时抛出同样的码；未部署、超时、断网各有错误码', async () => {
  const calls = [];
  const fakeWx = (behavior) => ({
    cloud: {
      callFunction(o) {
        calls.push(o);
        behavior(o);
      }
    }
  });
  const ok = T.createWxTransport({ getWx: () => fakeWx((o) => o.success({ result: { ok: true, data: { n: 1 } } })) });
  assert.deepStrictEqual(await ok.call('hub-sync', { action: 'ping' }), { n: 1 });
  assert.deepStrictEqual(calls[0].data, { action: 'ping' });
  const coded = T.createWxTransport({
    getWx: () =>
      fakeWx((o) =>
        o.success({ result: { ok: false, code: 'E_DAILY_LIMIT', retryable: false, detail: { limit: 'syncCalls' } } })
      )
  });
  await assert.rejects(
    coded.call('hub-sync', { action: 'pull' }),
    (e) => e.code === 'E_DAILY_LIMIT' && e.detail.limit === 'syncCalls'
  );
  const odd = T.createWxTransport({ getWx: () => fakeWx((o) => o.success({ result: 'hello' })) });
  await assert.rejects(odd.call('hub-sync', {}), (e) => e.code === 'E_BAD_RESPONSE' && e.retryable);
  const missing = T.createWxTransport({
    getWx: () =>
      fakeWx((o) =>
        o.fail({ errCode: -501000, errMsg: 'cloud.callFunction:fail FunctionName parameter could not be found' })
      )
  });
  await assert.rejects(missing.call('hub-sync', {}), (e) => e.code === 'E_NOT_DEPLOYED' && !e.retryable);
  const offline = T.createWxTransport({
    getWx: () => fakeWx((o) => o.fail({ errMsg: 'cloud.callFunction:fail request:fail' }))
  });
  await assert.rejects(offline.call('hub-sync', {}), (e) => e.code === 'E_NETWORK' && e.retryable);
  const timers = [];
  const hang = T.createWxTransport({
    getWx: () => fakeWx(() => {}),
    setTimeout: (fn, ms) => timers.push({ fn, ms }) && timers.length,
    clearTimeout: () => {}
  });
  const p = hang.call('hub-ai', { action: 'image' });
  assert.strictEqual(timers[0].ms, T.TIMEOUTS['hub-ai:image']);
  timers[0].fn();
  await assert.rejects(p, (e) => e.code === 'E_TIMEOUT');
  const none = T.createWxTransport({ getWx: () => ({}) });
  await assert.rejects(none.call('hub-sync', {}), (e) => e.code === 'E_CLOUD_UNAVAILABLE');
});

test('演示调用通道：不碰 wx，接口与返回格式与云函数一致', async () => {
  const { storage } = memory();
  const demo = T.createDemoTransport({ storage, now: () => T0, delay: 0, dayKey: core.dayKey });
  const pushed = await demo.call('hub-sync', {
    action: 'push',
    device: 'd1',
    items: [{ kind: 'fav', key: 'f_1', baseVersion: 0, updatedAt: T0, data: { content: 'a' } }]
  });
  assert.deepStrictEqual(pushed.results[0], { kind: 'fav', key: 'f_1', status: 'ok', version: 1, serverAt: T0 });
  const lose = await demo.call('hub-sync', {
    action: 'push',
    device: 'd2',
    items: [{ kind: 'fav', key: 'f_1', baseVersion: 0, updatedAt: T0 - 1, data: { content: 'b' } }]
  });
  assert.strictEqual(lose.results[0].status, 'conflict-lose');
  const pulled = await demo.call('hub-sync', { action: 'pull', since: null });
  assert.strictEqual(pulled.items.length, 1);
  const usage = await demo.call('hub-usage', { action: 'mine' });
  assert.strictEqual(usage.demo, true);
  assert.strictEqual(usage.days.length, 6, '示例数据：前 6 天');
  await assert.rejects(demo.call('hub-sync', { action: 'deleteAll' }), (e) => e.code === 'E_CONFIRM_REQUIRED');
  const del = await demo.call('hub-sync', { action: 'deleteAll', confirm: 'DELETE_ALL' });
  assert.strictEqual(del.removed.hub_items, 1);
  await assert.rejects(demo.call('hub-sync', { action: 'nope' }), (e) => e.code === 'E_BAD_ACTION');
  const key = demo.simulateRemoteChange({ title: '示例', content: '帮李四写周报' });
  const after = await demo.call('hub-sync', { action: 'pull', since: null });
  assert.strictEqual(after.items[0].key, key);
  assert.strictEqual(after.items[0].device, 'demo-phone');
});
