// 二期 hub-usage 云函数逻辑：按日按模型原子累加、幂等上报、每日上限与超限标记、北京时间切日、用户隔离。
// Node 里用内存数据库模拟，不是真实云环境。
const test = require('node:test');
const assert = require('node:assert');
const { createHandler } = require('../cloudfunctions/hub-usage/usage');
const { USER_A, USER_B, server, clock } = require('./phase2-helpers');

let seq = 0;
const rid = () => 'rep_' + String(++seq).padStart(8, '0');
const textRow = (model, calls, p, c, est = 0) => ({
  model,
  calls,
  promptTokens: p,
  completionTokens: c,
  estimatedCalls: est
});

async function okData(p) {
  const res = await p;
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  return res.data;
}
async function failCode(p, code) {
  const res = await p;
  assert.strictEqual(res.ok, false, JSON.stringify(res));
  assert.strictEqual(res.code, code, JSON.stringify(res));
  return res;
}

test('上报：按天、按模型原子累加；模型 ID 的点号换成下划线作字段名；返回今天合计', async () => {
  const s = server(createHandler);
  const r1 = await okData(
    s.call(USER_A, {
      action: 'report',
      reportId: rid(),
      rows: [textRow('hy4-flash', 3, 300, 120, 1), textRow('deepseek-v4.1-flash', 1, 50, 10)]
    })
  );
  assert.strictEqual(r1.duplicate, false);
  assert.strictEqual(r1.today.client.calls, 4);
  assert.strictEqual(r1.today.client.tokens, 480);
  await okData(
    s.call(USER_A, {
      action: 'report',
      reportId: rid(),
      rows: [textRow('hy4-flash', 2, 100, 40), { model: 'hy-image-v3.5-preview', calls: 2, images: 2 }]
    })
  );
  const doc = s.fake.dump('hub_usage')[0];
  assert.strictEqual(doc.day, '20261230');
  assert.strictEqual(doc.client.calls, 8);
  assert.strictEqual(doc.client.promptTokens, 450);
  assert.strictEqual(doc.client.completionTokens, 170);
  assert.strictEqual(doc.client.images, 2);
  assert.strictEqual(doc.client.estimatedCalls, 1);
  assert.deepStrictEqual(doc.models['hy4-flash'], { calls: 5, tokens: 560 });
  assert.deepStrictEqual(doc.models['deepseek-v4_1-flash'], { calls: 1, tokens: 60 });
  assert.deepStrictEqual(doc.models['hy-image-v3_5-preview'], { calls: 2, images: 2 });
  assert.strictEqual(doc._openid, USER_A);
});

test('幂等：同一个 reportId 重复上报（例如超时重试）只算一次', async () => {
  const s = server(createHandler, { env: { HUB_LIMIT_BURST_PER_MINUTE: '600' } });
  const id = rid();
  const ev = { action: 'report', reportId: id, rows: [textRow('hy4', 1, 10, 10)] };
  await okData(s.call(USER_A, ev));
  const again = await okData(s.call(USER_A, ev));
  assert.strictEqual(again.duplicate, true);
  assert.strictEqual(again.today.client.calls, 1);
  assert.strictEqual(s.fake.dump('hub_usage')[0].client.calls, 1);
  // 只保留最近 50 个上报 ID
  for (let i = 0; i < 60; i++)
    await okData(s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  assert.strictEqual(s.fake.dump('hub_usage')[0].reports.length, 50);
});

test('并发上报：当天文档还不存在时多个请求同时到达，计数仍然准确（新建撞主键后重试）', async () => {
  const s = server(createHandler, { env: { HUB_LIMIT_BURST_PER_MINUTE: '100' } });
  const reqs = Array.from({ length: 20 }, () =>
    s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4-flash', 1, 7, 3)] })
  );
  const res = await Promise.all(reqs);
  assert.ok(
    res.every((r) => r.ok),
    JSON.stringify(res.find((r) => !r.ok))
  );
  const doc = s.fake.dump('hub_usage')[0];
  assert.strictEqual(doc.client.calls, 20);
  assert.strictEqual(doc.client.promptTokens, 140);
  assert.strictEqual(s.fake.dump('hub_usage').length, 1);
});

test('输入校验：未知模型、负数、超大数字、生图带 Token、行数过多、重复模型、坏的 ID 与日期都拒绝', async () => {
  const s = server(createHandler);
  const bad = async (patch, code = 'E_INVALID') =>
    failCode(
      s.call(USER_A, Object.assign({ action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }, patch)),
      code
    );
  await bad({ rows: [textRow('gpt-unknown', 1, 1, 1)] });
  await bad({ rows: [textRow('hy4', -1, 1, 1)] });
  await bad({ rows: [textRow('hy4', 1, 1.5, 1)] });
  await bad({ rows: [textRow('hy4', 100000, 1, 1)] });
  await bad({ rows: [textRow('hy4', 1, 1, 1, 2)] });
  await bad({ rows: [{ model: 'hy-image-v3.5-preview', calls: 1, images: 1, promptTokens: 5 }] });
  await bad({ rows: Array.from({ length: 21 }, () => textRow('hy4', 1, 1, 1)) }, 'E_TOO_LARGE');
  await bad({ rows: [textRow('hy4', 1, 1, 1), textRow('hy4', 1, 1, 1)] });
  await bad({ rows: [] });
  await bad({ reportId: 'short' });
  await bad({ reportId: 'has space here' });
  await bad({ day: '20261201' });
  await bad({ day: '2026-12-30' });
  assert.strictEqual(s.fake.dump('hub_usage').length, 0);
  // 允许补报昨天
  await okData(s.call(USER_A, { action: 'report', reportId: rid(), day: '20261229', rows: [textRow('hy4', 1, 1, 1)] }));
  assert.deepStrictEqual(
    s.fake.dump('hub_usage').map((d) => d.day),
    ['20261229']
  );
});

test('每日上报次数上限：超过返回 E_DAILY_LIMIT', async () => {
  const s = server(createHandler, { env: { HUB_LIMIT_USAGE_REPORTS: '2' } });
  await okData(s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  await okData(s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  const r = await failCode(
    s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }),
    'E_DAILY_LIMIT'
  );
  assert.strictEqual(r.detail.limit, 'usageReports');
});

test('我的用量：最近 N 天、今天合计、每日上限与超限标记；只返回自己的数据', async () => {
  const now = clock(Date.parse('2026-12-28T12:00:00+08:00'));
  const s = server(createHandler, { now, env: { HUB_LIMIT_CLIENT_CALLS: '5', HUB_LIMIT_CLIENT_IMAGES: '1' } });
  for (let d = 0; d < 3; d++) {
    await okData(s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4-flash', 2 + d, 10, 10)] }));
    now.add(24 * 3600 * 1000);
  }
  now.add(-24 * 3600 * 1000); // 回到 12-30
  await okData(s.call(USER_B, { action: 'report', reportId: rid(), rows: [textRow('hy4', 9, 9, 9)] }));
  const mine = await okData(s.call(USER_A, { action: 'mine', days: 7 }));
  assert.deepStrictEqual(
    mine.days.map((d) => d.day),
    ['20261230', '20261229', '20261228']
  );
  assert.strictEqual(mine.today.client.calls, 4);
  assert.strictEqual(mine.over.clientCalls, false);
  assert.strictEqual(mine.limits.clientCalls, 5);
  await okData(
    s.call(USER_A, {
      action: 'report',
      reportId: rid(),
      rows: [textRow('hy4', 1, 1, 1), { model: 'hy-image-v3.5-preview', calls: 1, images: 1 }]
    })
  );
  const after = await okData(s.call(USER_A, { action: 'mine', days: 1 }));
  assert.strictEqual(after.days.length, 1);
  assert.strictEqual(after.over.clientCalls, true);
  assert.strictEqual(after.over.clientImages, true);
  // B 看不到 A 的数据
  const b = await okData(s.call(USER_B, { action: 'mine', days: 31 }));
  assert.deepStrictEqual(
    b.days.map((d) => d.client.calls),
    [9]
  );
  await failCode(s.call(USER_A, { action: 'mine', days: 0 }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'mine', days: 32 }), 'E_INVALID');
});

test('切日按北京时间：23:59 与次日 00:01 记两天；UTC 零点（北京时间 8 点）不切日', async () => {
  const now = clock(Date.parse('2026-12-30T23:59:00+08:00'));
  const s = server(createHandler);
  const report = () => okData(s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  const s2 = server(createHandler, { now });
  await okData(s2.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  now.add(2 * 60 * 1000);
  await okData(s2.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  assert.deepStrictEqual(
    s2.fake
      .dump('hub_usage')
      .map((d) => d.day)
      .sort(),
    ['20261230', '20261231']
  );
  // 北京时间 07:59 与 08:01 是同一天
  s.now.set('2026-12-30T07:59:00+08:00');
  await report();
  s.now.set('2026-12-30T08:01:00+08:00');
  await report();
  assert.strictEqual(s.fake.dump('hub_usage').length, 1);
});

test('导出：按天倒序分页，ping 不访问数据库', async () => {
  const now = clock(Date.parse('2026-12-30T12:00:00+08:00'));
  const s = server(createHandler, { now });
  // 直接往库里放 105 天的数据（模拟长期使用）
  const { usageId } = require('../cloudfunctions/hub-usage/shared/ids');
  const { emptyUsageDoc } = require('../cloudfunctions/hub-usage/shared/quota');
  const { addDays } = require('../cloudfunctions/hub-usage/shared/day');
  for (let i = 0; i < 105; i++) {
    const day = addDays('20261230', -i);
    const doc = emptyUsageDoc(USER_A, day, now());
    assert.strictEqual(doc._id, usageId(USER_A, day));
    s.fake.raw('hub_usage').set(doc._id, doc);
  }
  const p1 = await okData(s.call(USER_A, { action: 'export' }));
  assert.strictEqual(p1.days.length, 100);
  assert.strictEqual(p1.hasMore, true);
  const p2 = await okData(s.call(USER_A, { action: 'export', before: p1.next }));
  assert.strictEqual(p2.days.length, 5);
  assert.strictEqual(p2.hasMore, false);
  s.fake.resetStats();
  const ping = await okData(s.call(USER_A, { action: 'ping' }));
  assert.strictEqual(ping.fn, 'hub-usage');
  assert.strictEqual(ping.today, '20261230');
  assert.strictEqual(s.fake.stats.ops, 0);
});

test('数据库调用次数：当天首次上报 3 次（条件更新 0 条 + 新建 + 读合计），之后每次 2 次', async () => {
  const s = server(createHandler);
  s.fake.resetStats();
  await okData(s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  assert.strictEqual(s.fake.stats.ops, 3);
  s.fake.resetStats();
  await okData(s.call(USER_A, { action: 'report', reportId: rid(), rows: [textRow('hy4', 1, 1, 1)] }));
  assert.strictEqual(s.fake.stats.ops, 2);
  s.fake.resetStats();
  await okData(s.call(USER_A, { action: 'mine' }));
  assert.strictEqual(s.fake.stats.ops, 1);
});

test('身份：只信 getWXContext；event 里伪造 openid 无效', async () => {
  const s = server(createHandler);
  await okData(
    s.call(USER_B, {
      action: 'report',
      reportId: rid(),
      openid: USER_A,
      _openid: USER_A,
      rows: [textRow('hy4', 1, 1, 1)]
    })
  );
  assert.strictEqual(s.fake.dump('hub_usage')[0]._openid, USER_B);
  const a = await okData(s.call(USER_A, { action: 'mine' }));
  assert.strictEqual(a.days.length, 0);
  await failCode(s.call(USER_A, { action: 'mine' }, 'wx_http'), 'E_SOURCE_DENIED');
});
