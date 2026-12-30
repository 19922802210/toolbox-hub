// 二期端到端（模拟）：小程序端 services/cloud-sync.js ↔ 真实的 hub-sync / hub-usage / hub-ai 处理逻辑 ↔ 内存数据库。
// 覆盖：默认关闭零调用、两台设备同步收敛、冲突（LWW）提示、墓碑、大批量删除确认与恢复、用户隔离、用量上报与幂等、
// 失败退避、未部署暂停、演示模式不发请求、导出与删除、状态损坏的处理。不是真机、不是真实云环境。
const test = require('node:test');
const assert = require('node:assert');
const { createCloudSync, STATE_KEY, DEMO_STATE_KEY, CORRUPT_KEY } = require('../services/cloud-sync');
const { createUsage } = require('../services/usage');
const { cloudError } = require('../services/cloud-transport');
const { memory } = require('./helpers');
const { USER_A, USER_B, cloudEnv } = require('./phase2-helpers');

function seq() {
  let n = 0;
  return () => {
    n = (n * 9301 + 49297) % 233280;
    return n / 233280;
  };
}

function device(cloud, openid, extra = {}) {
  const { storage } = memory();
  const transport = cloud.transportFor(openid);
  const removed = [];
  const settingsChanged = [];
  const sync = createCloudSync(
    Object.assign(
      {
        storage,
        transport,
        isDemo: () => false,
        now: cloud.now,
        random: seq(),
        removeFile: (p) => removed.push(p),
        onSettings: (c) => settingsChanged.push(...c)
      },
      extra
    )
  );
  return { storage, transport, sync, removed, settingsChanged, usage: createUsage(storage) };
}

const tick = (cloud, ms = 60 * 1000) => cloud.now.add(ms);

test('默认关闭：同步、自动同步都不调用云端；用户主动开启后才同步', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  a.storage.addFav({ type: 'prompt', content: '帮张三写周报' });
  assert.deepStrictEqual(await a.sync.sync(), { ok: false, code: 'E_DISABLED', skipped: true });
  assert.deepStrictEqual(await a.sync.maybeAutoSync('app-show'), { skipped: true });
  await assert.rejects(a.sync.fetchUsage(), (e) => e.code === 'E_DISABLED');
  await assert.rejects(a.sync.exportAll(), (e) => e.code === 'E_DISABLED');
  await assert.rejects(a.sync.ping(), (e) => e.code === 'E_DISABLED');
  assert.strictEqual(a.sync.view().enabled, false);
  assert.strictEqual(a.transport.calls.length, 0, '关闭时零云端调用');
  assert.strictEqual(cloud.fake.stats.ops, 0);
  a.sync.enable();
  const res = await a.sync.sync({ reason: 'enable' });
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  assert.strictEqual(res.pushed, 2, '收藏 + 设置');
  assert.deepStrictEqual(
    a.transport.calls.map((c) => c.action),
    ['pull', 'push']
  );
});

test('两台设备：A 上传，B 下载，内容一致；B 修改后 A 收到；不重复上传', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  const b = device(cloud, USER_A); // 同一个用户的第二台设备
  const s = a.storage.createSession({ title: '周报' }).data;
  a.storage.saveMessages(s.id, [
    { id: 'm_1', role: 'user', content: '帮张三写周报', ts: cloud.now() },
    { id: 'm_2', role: 'assistant', content: '好的', ts: cloud.now() + 1 }
  ]);
  a.storage.addFav({ type: 'prompt', title: '周报', content: '帮张三写周报' });
  a.storage.addGallery({ prompt: '示例广场海报', size: '1024x1024', path: 'wxfile://a.png', persisted: true });
  a.storage.setDraft('copy:weekly', { topic: '示例公司' });
  a.storage.patchSettings({ model: 'hy4', rounds: 10 });
  a.sync.enable();
  b.sync.enable();
  const ra = await a.sync.sync();
  assert.strictEqual(ra.pushed, 5);
  tick(cloud);
  const rb = await b.sync.sync();
  assert.strictEqual(rb.ok, true, JSON.stringify(rb));
  assert.strictEqual(rb.pulled, 5);
  assert.strictEqual(rb.pushed, 0, 'B 的默认设置不会覆盖 A 的自定义设置');
  assert.deepStrictEqual(
    b.storage.getMessages(s.id).map((m) => m.content),
    ['帮张三写周报', '好的']
  );
  assert.strictEqual(b.storage.listFavs()[0].content, '帮张三写周报');
  const g = b.storage.listGallery()[0];
  assert.deepStrictEqual([g.prompt, g.missingFile, g.path], ['示例广场海报', true, undefined]);
  assert.deepStrictEqual(b.storage.getDraft('copy:weekly'), { topic: '示例公司' });
  assert.deepStrictEqual([b.storage.getSettings().model, b.storage.getSettings().rounds], ['hy4', 10]);
  assert.deepStrictEqual(b.settingsChanged.sort(), ['model', 'rounds']);

  // 再同步一次：没有变化，只有一次拉取
  b.transport.calls.length = 0;
  tick(cloud);
  const again = await b.sync.sync();
  assert.deepStrictEqual([again.pulled, again.pushed], [0, 0]);
  assert.deepStrictEqual(
    b.transport.calls.map((c) => c.action),
    ['pull']
  );

  // B 续聊并新增收藏；A 同步后收到
  tick(cloud);
  const msgs = b.storage.getMessages(s.id).concat([{ id: 'm_3', role: 'user', content: '再加一条', ts: cloud.now() }]);
  b.storage.saveMessages(s.id, msgs);
  b.storage.addFav({ type: 'copy', title: '通知', content: '示例物业停水通知' });
  const rb2 = await b.sync.sync();
  assert.strictEqual(rb2.pushed, 2);
  tick(cloud);
  const ra2 = await a.sync.sync();
  assert.strictEqual(ra2.pulled, 2);
  assert.strictEqual(a.storage.getMessages(s.id).length, 3);
  assert.strictEqual(a.storage.listFavs().length, 2);
  // A 本机的图片文件路径没有被覆盖
  assert.strictEqual(a.storage.listGallery()[0].path, 'wxfile://a.png');
});

test('冲突：两台设备改同一个会话标题，较晚的修改胜出，双方都收到冲突提示并最终一致', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  const b = device(cloud, USER_A);
  const s = a.storage.createSession({ title: '原标题' }).data;
  a.sync.enable();
  b.sync.enable();
  await a.sync.sync();
  tick(cloud);
  await b.sync.sync();
  // A 先改名并同步
  tick(cloud);
  a.storage.renameSession(s.id, 'A 的标题');
  await a.sync.sync();
  // B 离线时也改了名；B 的修改更晚
  tick(cloud);
  b.storage.renameSession(s.id, 'B 的标题');
  b.sync.pending(); // 页面打开时记下发现变化的时间
  tick(cloud);
  const rb = await b.sync.sync();
  assert.strictEqual(rb.conflicts, 1);
  assert.strictEqual(b.storage.listSessions()[0].title, 'B 的标题');
  assert.strictEqual(b.sync.view().conflicts[0].winner, 'local');
  tick(cloud);
  await a.sync.sync();
  assert.strictEqual(a.storage.listSessions()[0].title, 'B 的标题');
  // 反过来：本机较旧的修改输给云端
  tick(cloud);
  b.storage.renameSession(s.id, 'B 改晚了吗');
  b.sync.pending();
  tick(cloud);
  a.storage.renameSession(s.id, 'A 最新');
  await a.sync.sync();
  tick(cloud);
  // B 的修改是在 A 之前发现的，A 胜
  const rb2 = await b.sync.sync();
  assert.strictEqual(rb2.conflicts, 1);
  assert.strictEqual(b.storage.listSessions()[0].title, 'A 最新');
  assert.strictEqual(b.sync.view().conflicts[0].winner, 'remote');
  b.sync.clearConflicts();
  assert.strictEqual(b.sync.view().conflicts.length, 0);
});

test('墓碑：一台设备删除，另一台同步后也删除（画廊连本机文件一起删）', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  const b = device(cloud, USER_A);
  const fav = a.storage.addFav({ type: 'prompt', content: '要删的' }).data;
  a.sync.enable();
  b.sync.enable();
  await a.sync.sync();
  tick(cloud);
  await b.sync.sync();
  const g = b.storage.addGallery({ prompt: 'B 画的', size: '1024x1024', path: 'wxfile://b.png', persisted: true }).data;
  tick(cloud);
  await b.sync.sync();
  tick(cloud);
  await a.sync.sync();
  assert.strictEqual(a.storage.listGallery().length, 1);
  // A 删收藏和画廊
  a.storage.removeFav(fav.id);
  a.storage.removeGallery(g.id);
  tick(cloud);
  const ra = await a.sync.sync();
  assert.strictEqual(ra.pushed, 2);
  tick(cloud);
  await b.sync.sync();
  assert.strictEqual(b.storage.listFavs().length, 0);
  assert.strictEqual(b.storage.listGallery().length, 0);
  assert.deepStrictEqual(b.removed, ['wxfile://b.png']);
  const tombs = cloud.fake.dump('hub_items').filter((d) => d.deleted);
  assert.strictEqual(tombs.length, 2);
});

test('大批量删除：先暂停并提示；确认后同步删除；也可以从云端恢复', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  for (let i = 0; i < 12; i++) a.storage.addFav({ type: 'prompt', content: '收藏' + i });
  a.sync.enable();
  await a.sync.sync();
  a.storage.clear('favs');
  tick(cloud);
  const held = await a.sync.sync();
  assert.strictEqual(held.ok, true);
  assert.strictEqual(held.deletesHeld, 12);
  assert.strictEqual(a.sync.view().pendingDeletes, 12);
  assert.strictEqual(cloud.fake.dump('hub_items').filter((d) => d.deleted).length, 0, '还没删云端');
  // 选择从云端恢复
  tick(cloud);
  const restored = await a.sync.restoreDeletes();
  assert.strictEqual(restored.ok, true, JSON.stringify(restored));
  assert.strictEqual(a.storage.listFavs().length, 12);
  assert.strictEqual(a.sync.view().pendingDeletes, 0);
  // 再删一次，这次确认
  a.storage.clear('favs');
  tick(cloud);
  await a.sync.sync();
  tick(cloud);
  const done = await a.sync.confirmDeletes();
  assert.strictEqual(done.pushed, 12);
  assert.strictEqual(cloud.fake.dump('hub_items').filter((d) => d.deleted).length, 12);
});

test('用户隔离（端到端）：另一个用户同步拿不到这个用户的数据', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  const c = device(cloud, USER_B);
  a.storage.addFav({ type: 'prompt', content: 'A 的私有收藏' });
  a.sync.enable();
  c.sync.enable();
  await a.sync.sync();
  tick(cloud);
  const rc = await c.sync.sync();
  assert.strictEqual(rc.pulled, 0);
  assert.strictEqual(c.storage.listFavs().length, 0);
  const exported = await c.sync.exportAll();
  assert.ok(exported.items.every((i) => i.kind === 'settings'));
});

test('用量上报：开启前的历史不报；之后按增量报一次；响应丢失重试时服务端只记一次', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  a.usage.record({ model: 'hy4-flash', promptTokens: 100, completionTokens: 50 });
  a.sync.enable();
  await a.sync.sync();
  assert.strictEqual(cloud.fake.dump('hub_usage')[0].client.calls, 0, '开启前的用量不上报');
  a.usage.record({ model: 'hy4-flash', promptTokens: 10, completionTokens: 5 });
  a.usage.record({ model: 'hy-image-v3.5-preview', kind: 'image' });
  // 云端已记账但响应丢了
  a.transport.fault(cloudError('E_NETWORK', true), 'after', (name) => name === 'hub-usage');
  tick(cloud);
  const r1 = await a.sync.sync();
  assert.strictEqual(r1.ok, true);
  assert.strictEqual(r1.usageError, 'E_NETWORK');
  assert.strictEqual(a.sync.view().pendingReport, true);
  tick(cloud);
  const r2 = await a.sync.sync();
  assert.strictEqual(r2.reported, 2);
  const doc = cloud.fake.dump('hub_usage')[0];
  assert.deepStrictEqual([doc.client.calls, doc.client.images, doc.client.promptTokens], [2, 1, 10]);
  assert.strictEqual(a.sync.view().pendingReport, false);
  // 没有新用量：不调用 hub-usage
  a.transport.calls.length = 0;
  tick(cloud);
  await a.sync.sync();
  assert.ok(!a.transport.calls.some((c) => c.name === 'hub-usage'));
  // 查看我的云端用量
  const mine = await a.sync.fetchUsage(7);
  assert.strictEqual(mine.today.client.calls, 2);
  assert.strictEqual(a.sync.view().lastUsage.today.client.calls, 2);
});

test('失败退避：可重试的错误按退避时间自动重试，手动同步不受限制；成功后清零', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  a.storage.addFav({ type: 'prompt', content: 'x' });
  a.sync.enable();
  a.transport.fault(cloudError('E_NETWORK', true));
  const r = await a.sync.sync({ reason: 'auto' });
  assert.deepStrictEqual([r.ok, r.code, r.retryable], [false, 'E_NETWORK', true]);
  const v = a.sync.view();
  assert.strictEqual(v.failures, 1);
  assert.ok(v.nextRetryAt > cloud.now());
  // 退避期间自动同步跳过，不调用云端
  const before = a.transport.calls.length;
  tick(cloud, 16 * 60 * 1000 - 1);
  cloud.now.set(v.nextRetryAt - 1);
  assert.deepStrictEqual(await a.sync.maybeAutoSync('app-show'), { skipped: true });
  assert.strictEqual(a.transport.calls.length, before);
  // 手动同步照常进行并成功
  const ok = await a.sync.sync();
  assert.strictEqual(ok.ok, true);
  assert.deepStrictEqual([a.sync.view().failures, a.sync.view().nextRetryAt], [0, 0]);
});

test('未部署：暂停自动同步，手动同步成功后恢复；每日上限：暂停到第二天', async () => {
  const cloud = cloudEnv({ env: { HUB_LIMIT_SYNC_CALLS: '2' } });
  const a = device(cloud, USER_A);
  a.sync.enable();
  a.transport.fault(cloudError('E_NOT_DEPLOYED', false));
  const r = await a.sync.sync();
  assert.strictEqual(r.code, 'E_NOT_DEPLOYED');
  assert.strictEqual(a.sync.view().stopped, 'E_NOT_DEPLOYED');
  tick(cloud, 60 * 60 * 1000);
  assert.deepStrictEqual(await a.sync.maybeAutoSync('app-show'), { skipped: true });
  assert.strictEqual((await a.sync.sync()).ok, true);
  assert.strictEqual(a.sync.view().stopped, '');
  // 第二次同步就超过每日 2 次（pull + push 各算一次调用）
  a.storage.addFav({ type: 'prompt', content: 'y' });
  tick(cloud);
  const limited = await a.sync.sync();
  assert.strictEqual(limited.code, 'E_DAILY_LIMIT');
  const next = a.sync.view().nextRetryAt;
  assert.strictEqual(next, Date.parse('2026-12-31T00:00:00+08:00'));
});

test('拉取中途失败：已处理的页记下进度，下次从断点继续，不从头重拉', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  for (let i = 0; i < 250; i++) a.storage.addFav({ type: 'prompt', content: '收藏 ' + i });
  a.sync.enable();
  const up = await a.sync.sync();
  assert.strictEqual(up.pushed, 251);
  tick(cloud);
  const b = device(cloud, USER_A);
  b.sync.enable();
  // 第 2 页请求失败
  let pulls = 0;
  b.transport.fault(cloudError('E_NETWORK', true), 'before', (name, data) => data.action === 'pull' && ++pulls === 2);
  const r1 = await b.sync.sync();
  assert.deepStrictEqual([r1.ok, r1.code], [false, 'E_NETWORK']);
  // 第 1 页 100 条（其中可能有一份与本机相同的默认设置，只记录不计入下载数）
  assert.ok(r1.pulled >= 99 && r1.pulled <= 100, String(r1.pulled));
  assert.strictEqual(b.storage.listFavs().length, r1.pulled);
  b.transport.calls.length = 0;
  tick(cloud);
  const r2 = await b.sync.sync();
  assert.strictEqual(r2.ok, true, JSON.stringify(r2));
  assert.strictEqual(b.storage.listFavs().length, 250);
  // 只拉剩下的两页多一点（回退窗口内的条目按版本号跳过），不是从头拉三页
  assert.ok(b.transport.calls.filter((c) => c.action === 'pull').length <= 3);
  assert.strictEqual(r1.pulled + r2.pulled, 250, '每条只下载一次');
});

test('同一时间只跑一个同步：重复点击拿到同一个结果', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  a.sync.enable();
  const [x, y] = await Promise.all([a.sync.sync(), a.sync.sync()]);
  assert.strictEqual(x, y);
  assert.strictEqual(a.transport.calls.filter((c) => c.action === 'pull').length, 1);
});

test('导出与删除：导出包含条目和用量；删除后云端清空、同步关闭、本机数据不变', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  a.storage.addFav({ type: 'prompt', content: '帮王五写总结' });
  a.sync.enable();
  await a.sync.sync();
  a.usage.record({ model: 'hy4', promptTokens: 3, completionTokens: 3 });
  tick(cloud);
  await a.sync.sync();
  const data = await a.sync.exportAll();
  assert.strictEqual(data.kind, 'cloud-export');
  assert.ok(data.items.some((i) => i.kind === 'fav' && i.data.content === '帮王五写总结'));
  assert.strictEqual(data.usage[0].client.calls, 1);
  const stats = await a.sync.fetchStats();
  assert.strictEqual(stats.live, 2);
  const del = await a.sync.deleteAll();
  assert.strictEqual(del.removed.hub_items, 2);
  for (const c of ['hub_items', 'hub_usage', 'hub_meta']) assert.strictEqual(cloud.fake.dump(c).length, 0, c);
  const v = a.sync.view();
  assert.deepStrictEqual([v.enabled, v.everEnabled, v.notice], [false, true, 'deleted']);
  assert.strictEqual(a.storage.listFavs().length, 1, '本机数据不变');
  // 关闭后仍能导出（只在用户点击时调用）
  const empty = await a.sync.exportAll();
  assert.deepStrictEqual(empty.items, []);
});

test('诊断：ping 三个云函数；测试云端生成走 hub-ai 的用户身份实例', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  a.sync.enable();
  const rows = await a.sync.ping();
  assert.deepStrictEqual(
    rows.map((r) => [r.fn, r.ok]),
    [
      ['hub-sync', true],
      ['hub-usage', true],
      ['hub-ai', true]
    ]
  );
  assert.strictEqual(cloud.fake.stats.ops, 0, 'ping 不访问数据库');
  const res = await a.sync.testAi('请只回复：云端生成正常');
  assert.match(res.text, /示例回复/);
  assert.strictEqual(cloud.ai.calls.instances.length, 1);
  a.transport.fault(cloudError('E_NOT_DEPLOYED', false), 'before', (name) => name === 'hub-ai');
  const rows2 = await a.sync.ping();
  assert.deepStrictEqual(rows2[2], { fn: 'hub-ai', ok: false, code: 'E_NOT_DEPLOYED', ms: 0 });
});

test('演示模式：用本机模拟的云端，不需要 wx.cloud，也不调用真实通道；状态与真实模式分开保存', async () => {
  const { storage } = memory();
  const real = {
    kind: 'never',
    calls: 0,
    call: async () => {
      real.calls += 1;
      return {};
    }
  };
  const now = () => Date.parse('2026-12-30T10:00:00+08:00');
  const sync = createCloudSync({ storage, transport: real, isDemo: () => true, now, random: seq(), demoDelay: 0 });
  require('../services/demo').seed(storage, 'zh', now());
  sync.enable();
  const r = await sync.sync();
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.ok(r.pushed >= 7, '演示数据也会同步到本机模拟的云端：' + r.pushed);
  assert.strictEqual(real.calls, 0);
  assert.ok(storage.get(DEMO_STATE_KEY, null));
  assert.strictEqual(storage.get(STATE_KEY, null), null);
  sync.simulateRemote({ title: '来自另一台设备', content: '帮李四写周报' });
  const r2 = await sync.sync();
  assert.strictEqual(r2.pulled, 1);
  assert.ok(storage.listFavs().some((f) => f.content === '帮李四写周报'));
  const usage = await sync.fetchUsage();
  assert.strictEqual(usage.demo, true);
  const rows = await sync.ping();
  assert.ok(rows.every((x) => x.ok));
  const ai = await sync.testAi('x');
  assert.strictEqual(ai.demo, true);
});

test('本机状态损坏：原值另存，回到关闭状态并提示；存储写满时提示但不崩溃', async () => {
  const cloud = cloudEnv();
  const a = device(cloud, USER_A);
  a.storage.set(STATE_KEY, { v: 'garbage', items: 3 });
  const v = a.sync.view();
  assert.deepStrictEqual([v.enabled, v.notice], [false, 'reset']);
  assert.deepStrictEqual(a.storage.get(CORRUPT_KEY, null).raw, { v: 'garbage', items: 3 });
  a.sync.enable();
  assert.strictEqual(a.sync.view().notice, '');
  // 写不进存储
  const { createStorage } = require('../utils/storage');
  const map = new Map();
  let full = false;
  const adapter = {
    get: (k) => (map.has(k) ? JSON.parse(map.get(k)) : ''),
    set: (k, val) => {
      if (full && k.endsWith('cloud')) throw new Error('storage full');
      map.set(k, JSON.stringify(val));
    },
    remove: (k) => map.delete(k),
    keys: () => [...map.keys()]
  };
  const storage = createStorage(adapter);
  const s = createCloudSync({
    storage,
    transport: cloud.transportFor(USER_A),
    isDemo: () => false,
    now: cloud.now,
    random: seq()
  });
  s.enable();
  full = true;
  const r = await s.sync();
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.view().saveFailed, true);
});
