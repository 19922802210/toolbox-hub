// 二期 hub-sync 云函数逻辑：用内存数据库验证隔离、增量游标、批量上限、超大数据、墓碑、冲突（LWW）、
// 每日配额、突发限制、删除全部、错误码与日志脱敏。全部是 Node 里的模拟验证，不是真实云环境。
const test = require('node:test');
const assert = require('node:assert');
const { createHandler, SIZE } = require('../cloudfunctions/hub-sync/sync');
const { USER_A, USER_B, server, clock } = require('./phase2-helpers');

const fav = (key, content, extra = {}) =>
  Object.assign(
    { kind: 'fav', key, baseVersion: 0, updatedAt: Date.parse('2026-12-30T09:00:00+08:00'), data: { content } },
    extra
  );

async function okData(p) {
  const res = await p;
  assert.strictEqual(res.ok, true, JSON.stringify(res));
  return res.data;
}

async function failCode(p, code) {
  const res = await p;
  assert.strictEqual(res.ok, false, '应当失败：' + JSON.stringify(res));
  assert.strictEqual(res.code, code, JSON.stringify(res));
  return res;
}

test('ping：返回函数名与上限，不访问数据库', async () => {
  const s = server(createHandler);
  const data = await okData(s.call(USER_A, { action: 'ping' }));
  assert.strictEqual(data.fn, 'hub-sync');
  assert.strictEqual(data.limits.syncCalls, 200);
  assert.strictEqual(s.fake.stats.ops, 0);
});

test('身份与来源：没有 OPENID、HTTP API 来源、跨账号、云函数链路都拒绝；开发者工具允许', async () => {
  const s = server(createHandler);
  await failCode(s.call('', { action: 'ping' }), 'E_NO_USER');
  await failCode(s.call(USER_A, { action: 'ping' }, 'wx_http'), 'E_SOURCE_DENIED');
  await failCode(s.call(USER_A, { action: 'ping' }, 'wx_client,scf'), 'E_SOURCE_DENIED');
  await failCode(s.call(USER_A, { action: 'ping' }, 'wx_trigger'), 'E_SOURCE_DENIED');
  await failCode(s.call(USER_A, { action: 'ping' }, ''), 'E_SOURCE_DENIED');
  await failCode(s.call(USER_A, { action: 'ping' }, 'wx_client', { FROM_APPID: 'touristappid' }), 'E_CROSS_ACCOUNT');
  await okData(s.call(USER_A, { action: 'ping' }, 'wx_devtools'));
  // 取不到调用上下文时同样拒绝（没有来源，先按来源不合法处理）
  const res = await s.handler({ action: 'ping' }, {});
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.code, 'E_SOURCE_DENIED');
  await failCode(s.call(USER_A, { action: 'nope' }), 'E_BAD_ACTION');
  await failCode(s.call(USER_A, null), 'E_BAD_ACTION');
});

test('用户隔离：B 读不到也改不了 A 的数据，即使在 event 里伪造 openid / _openid / userInfo', async () => {
  const s = server(createHandler);
  await okData(s.call(USER_A, { action: 'push', device: 'devA', items: [fav('f_1', '张三的收藏')] }));
  const forged = { openid: USER_A, _openid: USER_A, userId: USER_A, userInfo: { openId: USER_A, appId: 'x' } };

  // B 拉取：看不到 A 的任何条目
  const pulled = await okData(s.call(USER_B, Object.assign({ action: 'pull' }, forged)));
  assert.deepStrictEqual(pulled.items, []);

  // B 推送同一个键：在 B 自己名下新建，A 的文档不变
  const pushed = await okData(
    s.call(USER_B, Object.assign({ action: 'push', device: 'devB', items: [fav('f_1', '李四改的')] }, forged))
  );
  assert.strictEqual(pushed.results[0].status, 'ok');
  assert.strictEqual(pushed.results[0].version, 1);
  const docs = s.fake.dump('hub_items');
  assert.strictEqual(docs.length, 2);
  const a = docs.find((d) => d._openid === USER_A);
  const b = docs.find((d) => d._openid === USER_B);
  assert.notStrictEqual(a._id, b._id, '同一个键在不同用户下的文档 ID 不同');
  assert.match(a.body, /张三的收藏/);
  assert.strictEqual(a.version, 1);
  assert.ok(!a._id.includes(USER_A), '文档 ID 不包含 OPENID 原文');

  // A 看到的仍是自己的内容
  const mine = await okData(s.call(USER_A, { action: 'pull' }));
  assert.strictEqual(mine.items.length, 1);
  assert.strictEqual(mine.items[0].data.content, '张三的收藏');

  // B 导出、删除全部：只涉及 B 自己
  const exported = await okData(s.call(USER_B, Object.assign({ action: 'export' }, forged)));
  assert.deepStrictEqual(
    exported.items.map((i) => i.data.content),
    ['李四改的']
  );
  const del = await okData(s.call(USER_B, Object.assign({ action: 'deleteAll', confirm: 'DELETE_ALL' }, forged)));
  assert.strictEqual(del.removed.hub_items, 1);
  assert.strictEqual(s.fake.dump('hub_items').length, 1);
  assert.strictEqual(s.fake.dump('hub_items')[0]._openid, USER_A);
  assert.ok(s.fake.dump('hub_usage').every((d) => d._openid === USER_A));
  assert.ok(s.fake.dump('hub_meta').every((d) => d._openid === USER_A));
});

test('增量拉取：since 游标只返回之后的变化；同一毫秒的多条按 _id 分页不重不漏', async () => {
  const s = server(createHandler);
  const items = ['f_a', 'f_b', 'f_c', 'f_d', 'f_e'].map((k) => fav(k, k));
  await okData(s.call(USER_A, { action: 'push', items }));
  // limit=2 分三页，全部在同一个 serverAt
  let since = null;
  const seen = [];
  for (let i = 0; i < 5; i++) {
    const page = await okData(s.call(USER_A, { action: 'pull', since, limit: 2 }));
    page.items.forEach((it) => seen.push(it.key));
    since = page.next;
    if (!page.hasMore) break;
  }
  assert.deepStrictEqual(seen.sort(), ['f_a', 'f_b', 'f_c', 'f_d', 'f_e']);
  assert.strictEqual(new Set(seen).size, 5);

  // 之后的修改：只拉到新变化
  s.now.add(1000);
  await okData(s.call(USER_A, { action: 'push', items: [fav('f_f', 'new')] }));
  const next = await okData(s.call(USER_A, { action: 'pull', since }));
  assert.deepStrictEqual(
    next.items.map((i) => i.key),
    ['f_f']
  );
  assert.strictEqual(next.hasMore, false);
  // 游标回退（客户端用来兜底时钟偏差）：只会多返回，不会漏
  const rewind = await okData(s.call(USER_A, { action: 'pull', since: { t: next.next.t - 5000, id: '' } }));
  assert.ok(rewind.items.some((i) => i.key === 'f_f'));
  // 非法游标
  await failCode(s.call(USER_A, { action: 'pull', since: { t: -1 } }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'pull', since: { t: 1, id: 'abc' } }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'pull', since: 'x' }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'pull', limit: 1000 }), 'E_INVALID');
});

test('批量上限与超大数据：条数、单条字节、单批字节、重复键、格式错误都被拒绝', async () => {
  const s = server(createHandler);
  const many = Array.from({ length: SIZE.batchItems + 1 }, (_, i) => fav('f_' + i, 'x'));
  await failCode(s.call(USER_A, { action: 'push', items: many }), 'E_TOO_LARGE');
  const big = fav('f_big', 'x'.repeat(SIZE.itemBytes + 1));
  const r = await failCode(s.call(USER_A, { action: 'push', items: [big] }), 'E_TOO_LARGE');
  assert.strictEqual(r.detail.max, SIZE.itemBytes);
  // 中文按 UTF-8 计：每字 3 字节
  const cjk = fav('f_cjk', '字'.repeat(Math.ceil(SIZE.itemBytes / 3)));
  await failCode(s.call(USER_A, { action: 'push', items: [cjk] }), 'E_TOO_LARGE');
  const batch = Array.from({ length: 3 }, (_, i) => fav('f_m' + i, 'y'.repeat(100 * 1024)));
  await failCode(s.call(USER_A, { action: 'push', items: batch }), 'E_TOO_LARGE');
  await failCode(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a'), fav('f_1', 'b')] }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'push', items: [] }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'push', items: [fav('x_1', 'a')] }), 'E_INVALID');
  await failCode(
    s.call(USER_A, { action: 'push', items: [{ kind: 'unknownkind', key: 'k', updatedAt: 1, data: 1 }] }),
    'E_INVALID'
  );
  await failCode(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a', { deleted: true })] }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a', { data: { n: NaN } })] }), 'E_INVALID');
  await failCode(
    s.call(USER_A, { action: 'push', items: [fav('f_1', 'a', { data: { d: new Date() } })] }),
    'E_INVALID'
  );
  await failCode(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a', { updatedAt: 'now' })] }), 'E_INVALID');
  await failCode(s.call(USER_A, { action: 'push', device: 'bad device!', items: [fav('f_1', 'a')] }), 'E_INVALID');
  await failCode(
    s.call(USER_A, { action: 'push', items: [{ kind: 'settings', key: 'other', updatedAt: 1, data: {} }] }),
    'E_INVALID'
  );
  // 这些拒绝都发生在写库之前
  assert.strictEqual(s.fake.dump('hub_items').length, 0);
});

test('墓碑：删除同步为 deleted 条目，拉取能拿到，导出不含；占用统计随之变化', async () => {
  const s = server(createHandler);
  await okData(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a'), fav('f_2', 'b')] }));
  let st = await okData(s.call(USER_A, { action: 'stats' }));
  assert.strictEqual(st.live, 2);
  assert.strictEqual(st.kinds.fav, 2);
  s.now.add(1000);
  const del = await okData(
    s.call(USER_A, {
      action: 'push',
      items: [{ kind: 'fav', key: 'f_1', baseVersion: 1, updatedAt: s.now(), deleted: true }]
    })
  );
  assert.strictEqual(del.results[0].version, 2);
  const pulled = await okData(s.call(USER_A, { action: 'pull' }));
  const tomb = pulled.items.find((i) => i.key === 'f_1');
  assert.strictEqual(tomb.deleted, true);
  assert.strictEqual(tomb.data, null);
  const exported = await okData(s.call(USER_A, { action: 'export' }));
  assert.deepStrictEqual(
    exported.items.map((i) => i.key),
    ['f_2']
  );
  st = await okData(s.call(USER_A, { action: 'stats' }));
  assert.strictEqual(st.live, 1);
  assert.strictEqual(st.items, 2, '墓碑仍占一条记录');
  assert.strictEqual(st.kinds.fav, 1);
  // 同样的删除再推一次：幂等，不写库
  const again = await okData(
    s.call(USER_A, {
      action: 'push',
      items: [{ kind: 'fav', key: 'f_1', baseVersion: 1, updatedAt: s.now(), deleted: true }]
    })
  );
  assert.strictEqual(again.results[0].status, 'ok');
  assert.strictEqual(again.results[0].version, 2);
});

test('冲突（最后写入者胜）：较旧的修改输、较新的修改赢、内容相同直接确认，结论与设备顺序无关', async () => {
  const s = server(createHandler);
  const t0 = Date.parse('2026-12-30T09:00:00+08:00');
  await okData(s.call(USER_A, { action: 'push', device: 'dev1', items: [fav('f_1', 'v1', { updatedAt: t0 })] }));
  // 设备 1 改成 v2（基于版本 1）
  await okData(
    s.call(USER_A, {
      action: 'push',
      device: 'dev1',
      items: [fav('f_1', 'v2', { baseVersion: 1, updatedAt: t0 + 2000 })]
    })
  );
  // 设备 2 也基于版本 1，但修改时间更早 → 输，拿回云端版本
  const lose = await okData(
    s.call(USER_A, {
      action: 'push',
      device: 'dev2',
      items: [fav('f_1', 'v2-old', { baseVersion: 1, updatedAt: t0 + 1000 })]
    })
  );
  assert.strictEqual(lose.results[0].status, 'conflict-lose');
  assert.strictEqual(lose.results[0].server.data.content, 'v2');
  assert.strictEqual(lose.results[0].version, 2);
  // 设备 2 修改时间更晚 → 赢，版本 +1
  const win = await okData(
    s.call(USER_A, {
      action: 'push',
      device: 'dev2',
      items: [fav('f_1', 'v3', { baseVersion: 1, updatedAt: t0 + 3000 })]
    })
  );
  assert.strictEqual(win.results[0].status, 'conflict-win');
  assert.strictEqual(win.results[0].version, 3);
  // 内容与云端一致：确认，不写库
  const ops = s.fake.stats.byOp.update || 0;
  const same = await okData(
    s.call(USER_A, {
      action: 'push',
      device: 'dev1',
      items: [fav('f_1', 'v3', { baseVersion: 2, updatedAt: t0 + 4000 })]
    })
  );
  assert.strictEqual(same.results[0].status, 'ok');
  assert.strictEqual(same.results[0].version, 3);
  // 只有预算计数的 1 次 update，没有写条目
  assert.strictEqual(s.fake.stats.byOp.update - ops, 1);
  // 时间相同：按设备 ID 比较，结论固定
  const tie = await okData(
    s.call(USER_A, {
      action: 'push',
      device: 'dev0',
      items: [fav('f_1', 'tie', { baseVersion: 1, updatedAt: t0 + 3000 })]
    })
  );
  assert.strictEqual(tie.results[0].status, 'conflict-lose', 'dev0 < dev2');
  // 设备时钟超前很多：截断到服务器时间 + 5 分钟，不能永远赢
  const future = await okData(
    s.call(USER_A, {
      action: 'push',
      device: 'devX',
      items: [fav('f_2', 'x', { updatedAt: s.now() + 365 * 24 * 3600 * 1000 })]
    })
  );
  assert.strictEqual(future.results[0].status, 'ok');
  const doc = s.fake.dump('hub_items').find((d) => d.key === 'f_2');
  assert.strictEqual(doc.updatedAt, s.now() + 5 * 60 * 1000);
});

test('比较并交换：读到之后被并发修改，会重读并按冲突规则处理，不会互相覆盖', async () => {
  const s = server(createHandler);
  const t0 = Date.parse('2026-12-30T09:00:00+08:00');
  await okData(s.call(USER_A, { action: 'push', device: 'dev1', items: [fav('f_1', 'v1', { updatedAt: t0 })] }));
  // 包一层数据库：第一次批量读取之后、写入之前，偷偷把云端改成版本 2（模拟另一台设备同时写入）
  const realCollection = s.fake.db.collection;
  let armed = true;
  s.fake.db.collection = (name) => {
    const col = realCollection(name);
    if (name !== 'hub_items') return col;
    return Object.assign({}, col, {
      where(cond) {
        const q = col.where(cond);
        return Object.assign({}, q, {
          limit(n) {
            const lq = q.limit(n);
            return Object.assign({}, lq, {
              async get() {
                const res = await lq.get();
                if (armed && cond._id && cond._id.v) {
                  armed = false;
                  const doc = s.fake.raw('hub_items').get(res.data[0]._id);
                  doc.version = 2;
                  doc.body = JSON.stringify({ content: 'other-device' });
                  doc.updatedAt = t0 + 5000;
                }
                return res;
              }
            });
          }
        });
      }
    });
  };
  const res = await okData(
    s.call(USER_A, {
      action: 'push',
      device: 'dev2',
      items: [fav('f_1', 'mine', { baseVersion: 1, updatedAt: t0 + 1000 })]
    })
  );
  s.fake.db.collection = realCollection;
  assert.strictEqual(res.results[0].status, 'conflict-lose');
  assert.strictEqual(res.results[0].server.data.content, 'other-device');
  assert.match(s.fake.dump('hub_items')[0].body, /other-device/);
});

test('每日配额：调用次数、写入条数按用户按天计，超限返回 E_DAILY_LIMIT，第二天恢复，不影响别的用户', async () => {
  const now = clock(Date.parse('2026-12-30T23:59:00+08:00'));
  const s = server(createHandler, { now, env: { HUB_LIMIT_SYNC_CALLS: '3', HUB_LIMIT_SYNC_WRITES: '4' } });
  await okData(s.call(USER_A, { action: 'pull' }));
  await okData(s.call(USER_A, { action: 'stats' }));
  await okData(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a'), fav('f_2', 'b')] }));
  const r = await failCode(s.call(USER_A, { action: 'pull' }), 'E_DAILY_LIMIT');
  assert.strictEqual(r.detail.limit, 'syncCalls');
  assert.strictEqual(r.retryable, false);
  await okData(s.call(USER_B, { action: 'pull' }));
  // 跨过北京时间零点：新的一天重新计数
  now.add(2 * 60 * 1000);
  await okData(s.call(USER_A, { action: 'pull' }));
  const w = await failCode(
    s.call(USER_A, {
      action: 'push',
      items: [fav('f_3', 'c'), fav('f_4', 'd'), fav('f_5', 'e'), fav('f_6', 'f'), fav('f_7', 'g')]
    }),
    'E_DAILY_LIMIT'
  );
  assert.strictEqual(w.detail.limit, 'syncWrites');
  const days = s.fake
    .dump('hub_usage')
    .filter((d) => d._openid === USER_A)
    .map((d) => d.day);
  assert.deepStrictEqual(days.sort(), ['20261230', '20261231']);
  // 删除自己的数据不受配额限制
  await okData(s.call(USER_A, { action: 'deleteAll', confirm: 'DELETE_ALL' }));
});

test('云端空间上限：超出时拒绝新增，删除仍可进行', async () => {
  const s = server(createHandler, { env: { HUB_LIMIT_USER_ITEMS: '100' } });
  const batch = (from) => Array.from({ length: 50 }, (_, i) => fav('f_' + (from + i), 'x'));
  await okData(s.call(USER_A, { action: 'push', items: batch(0) }));
  await okData(s.call(USER_A, { action: 'push', items: batch(50) }));
  const r = await failCode(s.call(USER_A, { action: 'push', items: [fav('f_new', 'x')] }), 'E_STORAGE_FULL');
  assert.strictEqual(r.detail.limit, 'userItems');
  // 更新已有条目、删除条目不受影响
  s.now.add(1000);
  const upd = await okData(
    s.call(USER_A, {
      action: 'push',
      items: [
        fav('f_1', 'changed', { baseVersion: 1, updatedAt: s.now() }),
        { kind: 'fav', key: 'f_2', baseVersion: 1, updatedAt: s.now(), deleted: true }
      ]
    })
  );
  assert.deepStrictEqual(
    upd.results.map((x) => x.status),
    ['ok', 'ok']
  );
  // 字节上限
  const s2 = server(createHandler, { env: { HUB_LIMIT_USER_BYTES: String(1024 * 1024) } });
  const chunk = (k) => fav(k, 'z'.repeat(120 * 1024));
  for (let i = 0; i < 4; i++)
    await okData(s2.call(USER_A, { action: 'push', items: [chunk('f_' + i * 2), chunk('f_' + (i * 2 + 1))] }));
  const b = await failCode(
    s2.call(USER_A, { action: 'push', items: [chunk('f_x1'), chunk('f_x2')] }),
    'E_STORAGE_FULL'
  );
  assert.strictEqual(b.detail.limit, 'userBytes');
});

test('突发限制：同一用户一分钟内超过上限返回 E_RATE_LIMITED（可重试），一分钟后恢复', async () => {
  const s = server(createHandler, { env: { HUB_LIMIT_BURST_PER_MINUTE: '3' } });
  for (let i = 0; i < 3; i++) await okData(s.call(USER_A, { action: 'ping' }));
  const r = await failCode(s.call(USER_A, { action: 'ping' }), 'E_RATE_LIMITED');
  assert.strictEqual(r.retryable, true);
  await okData(s.call(USER_B, { action: 'ping' }));
  s.now.add(61 * 1000);
  await okData(s.call(USER_A, { action: 'ping' }));
});

test('删除全部：必须带确认字段；删除条目、用量、占用统计三类数据', async () => {
  const s = server(createHandler);
  await okData(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a')] }));
  await failCode(s.call(USER_A, { action: 'deleteAll' }), 'E_CONFIRM_REQUIRED');
  await failCode(s.call(USER_A, { action: 'deleteAll', confirm: 'yes' }), 'E_CONFIRM_REQUIRED');
  const res = await okData(s.call(USER_A, { action: 'deleteAll', confirm: 'DELETE_ALL' }));
  assert.deepStrictEqual(res.removed, { hub_items: 1, hub_usage: 1, hub_meta: 1 });
  for (const name of ['hub_items', 'hub_usage', 'hub_meta']) assert.strictEqual(s.fake.dump(name).length, 0, name);
  const st = await okData(s.call(USER_A, { action: 'stats' }));
  assert.strictEqual(st.items, 0);
});

test('导出：分页返回全部未删除的数据', async () => {
  const s = server(createHandler);
  for (let i = 0; i < 3; i++) {
    await okData(
      s.call(USER_A, { action: 'push', items: Array.from({ length: 50 }, (_, j) => fav(`f_${i}_${j}`, 'x')) })
    );
    s.now.add(10);
  }
  const keys = [];
  let cursor = null;
  for (let round = 0; round < 10; round++) {
    const page = await okData(s.call(USER_A, { action: 'export', cursor }));
    page.items.forEach((x) => keys.push(x.key));
    cursor = page.next;
    if (!page.hasMore) break;
  }
  assert.strictEqual(keys.length, 150);
  assert.strictEqual(new Set(keys).size, 150);
});

test('错误不泄露内部信息：数据库异常只返回 E_DB；集合不存在提示建集合；日志里没有 OPENID 和内容', async () => {
  const s = server(createHandler);
  const boom = new Error('connect to 10.0.0.1 failed: internal stack');
  boom.errCode = -1;
  s.fake.failNext(boom, { op: 'update' });
  const r = await failCode(s.call(USER_A, { action: 'pull' }), 'E_DB');
  assert.strictEqual(JSON.stringify(r).includes('10.0.0.1'), false);
  assert.strictEqual(r.retryable, true);
  const missing = new Error('DATABASE_COLLECTION_NOT_EXIST: collection hub_items not exists');
  missing.errCode = -502005;
  s.fake.failNext(missing, { op: 'get' });
  const m = await failCode(s.call(USER_A, { action: 'pull' }), 'E_DB');
  assert.strictEqual(m.detail.reason, 'collection');
  // 普通异常（代码缺陷等）算 E_INTERNAL
  s.fake.failNext(new TypeError('x is not a function'), { op: 'get' });
  await failCode(s.call(USER_A, { action: 'pull' }), 'E_INTERNAL');

  await okData(s.call(USER_A, { action: 'push', items: [fav('f_9', '张三的私密内容')] }));
  const logs = s.logs.join('\n');
  assert.ok(logs.length > 0);
  assert.strictEqual(logs.includes(USER_A), false, '日志不含 OPENID');
  assert.strictEqual(logs.includes('张三'), false, '日志不含用户内容');
  s.logs.forEach((line) => {
    const entry = JSON.parse(line);
    assert.strictEqual(entry.fn, 'hub-sync');
    assert.ok(
      Object.keys(entry).every((k) => ['fn', 'action', 'code', 'ms', 'n', 'user'].includes(k)),
      line
    );
  });
});

test('数据库调用次数（资源点估算的依据）：拉取 2 次；推送 n 条新数据 n+4 次；无变化的推送不写条目', async () => {
  const s = server(createHandler);
  await okData(s.call(USER_A, { action: 'pull' })); // 当天第一次：预算文档新建（update 0 条 + add）
  s.fake.resetStats();
  await okData(s.call(USER_A, { action: 'pull' }));
  assert.strictEqual(s.fake.stats.ops, 2);
  s.fake.resetStats();
  await okData(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a'), fav('f_2', 'b'), fav('f_3', 'c')] }));
  // 预算 1 + 读现状 1 + 读占用 1 + 新建 3 + 写占用 1（首次 add）
  assert.strictEqual(s.fake.stats.ops, 3 + 4);
  s.fake.resetStats();
  await okData(s.call(USER_A, { action: 'push', items: [fav('f_1', 'a', { baseVersion: 1 })] }));
  // 预算 1 + 读现状 1 + 读占用 1；内容相同不写条目，占用没变化也不写
  assert.strictEqual(s.fake.stats.ops, 3);
  s.fake.resetStats();
  await okData(s.call(USER_A, { action: 'stats' }));
  assert.strictEqual(s.fake.stats.ops, 2);
});
