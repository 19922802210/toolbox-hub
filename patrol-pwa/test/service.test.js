'use strict';
process.env.TZ = 'Asia/Shanghai';

const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/core/util.js');
const S = require('../js/core/schedule.js');
const Store = require('../js/core/store.js');
const B = require('../js/core/backup.js');
const Svc = require('../js/core/service.js');

const at = (d, t) => U.atTime(d, t);
const DAY = U.DAY_MS;
const jpeg = (n) => new Blob([new Uint8Array(n || 10).fill(7)], { type: 'image/jpeg' });

/** 搭一套基础数据：1 个区域、3 个检查项、1 个点位类型、3 个点位、1 条路线、2 个人 */
async function setup(startAt) {
  const clock = { t: startAt || at('2026-12-30', '08:00') };
  const store = new Store.MemoryStore();
  const svc = Svc.createService(store, { now: () => clock.t });
  const area = await svc.saveArea({ name: '地下车库' });
  const i1 = await svc.saveItem({ name: '消防通道畅通' });
  const i2 = await svc.saveItem({ name: '无积水' });
  const i3 = await svc.saveItem({ name: '排水泵运行正常' });
  const tpl = await svc.saveTemplate({ name: '车库', itemIds: [i1.id, i2.id] });
  const p1 = await svc.savePoint({ name: '入口', code: 'b1-01', areaId: area.id, templateId: tpl.id });
  const p2 = await svc.savePoint({
    name: '泵坑',
    code: 'B2-01',
    areaId: area.id,
    templateId: tpl.id,
    itemIds: [i3.id]
  });
  const p3 = await svc.savePoint({
    name: '充电区',
    code: 'B2-02',
    areaId: area.id,
    itemIds: [i1.id],
    location: 'B2 南区'
  });
  const route = await svc.saveRoute({
    name: '车库巡检',
    pointIds: [p1.id, p2.id, p3.id],
    plan: { type: 'daily', times: ['09:00', '21:00'], graceMinutes: 30 }
  });
  const zs = await svc.savePerson({ name: '张三' });
  const ls = await svc.savePerson({ name: '李四' });
  return { clock, store, svc, area, items: [i1, i2, i3], tpl, points: [p1, p2, p3], route, people: [zs, ls] };
}

const codeOf = async (p) => {
  try {
    await p;
  } catch (e) {
    return e.code === 'validation' ? e.code + ':' + e.params.errors.map((x) => x.code).join(',') : e.code;
  }
  return 'ok';
};

test('基础数据校验：重名、编码格式与唯一、必填区域、点位至少一个检查项', async () => {
  const { svc, area, items, points } = await setup();
  assert.equal(points[0].code, 'B1-01', '编码统一转大写');
  assert.equal(await codeOf(svc.saveArea({ name: ' 地下车库 ' })), 'validation:name_dup');
  assert.equal(await codeOf(svc.saveArea({ name: '' })), 'validation:required');
  assert.equal(await codeOf(svc.saveArea({ name: 'x'.repeat(41) })), 'validation:too_long');
  assert.equal(
    await codeOf(svc.savePoint({ name: 'x', code: 'b2-01', areaId: area.id, itemIds: [items[0].id] })),
    'validation:code_dup'
  );
  assert.equal(
    await codeOf(svc.savePoint({ name: 'x', code: '编码', areaId: area.id, itemIds: [items[0].id] })),
    'validation:code_format'
  );
  assert.equal(
    await codeOf(svc.savePoint({ name: 'x', code: 'X-1', areaId: 'nope', itemIds: [items[0].id] })),
    'validation:required'
  );
  assert.equal(
    await codeOf(svc.savePoint({ name: 'x', code: 'X-1', areaId: area.id, itemIds: [] })),
    'validation:point_no_items'
  );
  assert.equal(await codeOf(svc.saveTemplate({ name: '空', itemIds: [] })), 'validation:template_no_items');
  assert.equal(
    await codeOf(svc.saveRoute({ name: 'r', pointIds: [], plan: { type: 'daily', times: ['09:00'] } })),
    'validation:route_no_points'
  );
  assert.equal(
    await codeOf(
      svc.saveRoute({ name: 'r', pointIds: [points[0].id], plan: { type: 'weekly', weekdays: [], times: ['09:00'] } })
    ),
    'validation:plan_no_weekday'
  );
  // 修改自己不算重名；编辑保留 createdAt
  const again = await svc.savePoint(Object.assign({}, points[0], { name: '入口（东）' }));
  assert.equal(again.createdAt, points[0].createdAt);
  assert.equal(again.name, '入口（东）');
  assert.equal((await svc.findPointByCode(' b1-01 ')).id, points[0].id);
  assert.equal(await svc.findPointByCode('nope'), null);
});

test('点位实际检查项 = 类型的检查项 + 自己加的，去重保序', async () => {
  const { svc, points, items } = await setup();
  const m = await svc.baseMaps();
  const names = (p) => Svc.effectiveItems(p, m.templatesById, m.itemsById).map((i) => i.name);
  assert.deepEqual(names(points[1]), ['消防通道畅通', '无积水', '排水泵运行正常']);
  assert.deepEqual(names(points[2]), ['消防通道畅通']);
  assert.deepEqual(names({ templateId: m.templates[0].id, itemIds: [items[0].id] }), ['消防通道畅通', '无积水']);
});

test('完整巡检流程：开始 → 顺序提示 → 检查项 → 照片 → 转工单 → 结束小结 → 任务状态', async () => {
  const { clock, svc, route, points, people, items } = await setup(at('2026-12-30', '08:50'));
  const { tasks } = await svc.getTodayTasks();
  const t9 = tasks.find((t) => t.slot.time === '09:00');
  assert.equal(t9.startable, true);
  assert.equal(await codeOf(svc.startRun({ routeId: route.id, slotKey: t9.slot.key })), 'person_required');
  assert.equal(
    await codeOf(svc.startRun({ routeId: route.id, slotKey: 'r@2026-12-30T21:00', personId: people[0].id })),
    'slot_not_startable'
  );
  const run = await svc.startRun({ routeId: route.id, slotKey: t9.slot.key, personId: people[0].id });
  assert.equal(run.status, 'active');
  assert.equal(run.personName, '张三');
  assert.equal(await codeOf(svc.startRun({ routeId: route.id, personId: people[1].id })), 'run_active_exists');

  // 先到第 2 个点：顺序错误提示，但允许继续
  clock.t += 5 * 60000;
  const c2 = await svc.checkIn({ runId: run.id, pointId: points[1].id, method: 'code' });
  assert.equal(c2.outOfOrder, true);
  assert.equal(c2.expectedPointId, points[0].id);
  assert.equal(c2.checkin.results.length, 3);
  assert.equal(c2.checkin.pointCode, 'B2-01');
  assert.equal(c2.checkin.areaName, '地下车库');
  const c1 = await svc.checkIn({ runId: run.id, pointId: points[0].id, method: 'scan' });
  assert.equal(c1.outOfOrder, false);
  const dup = await svc.checkIn({ runId: run.id, pointId: points[0].id, method: 'manual' });
  assert.equal(dup.existed, true);
  assert.equal(dup.checkin.id, c1.checkin.id);

  // 并发写同一条记录的不同检查项：串行锁保证都不丢
  await Promise.all([
    svc.setResult({ checkinId: c2.checkin.id, itemId: items[0].id, status: 'ok' }),
    svc.setResult({ checkinId: c2.checkin.id, itemId: items[1].id, status: 'abnormal' }),
    svc.setResult({ checkinId: c2.checkin.id, itemId: items[2].id, status: 'na' })
  ]);
  let { checkins } = await svc.getRun(run.id);
  assert.deepEqual(
    checkins.find((c) => c.id === c2.checkin.id).results.map((r) => r.status),
    ['ok', 'abnormal', 'na']
  );
  assert.equal(
    await codeOf(svc.setResult({ checkinId: c2.checkin.id, itemId: items[0].id, status: 'maybe' })),
    'bad_status'
  );

  // 照片：加两张、删一张、超过上限报错
  const ph = await svc.addResultPhoto({
    checkinId: c2.checkin.id,
    itemId: items[1].id,
    photo: { blob: jpeg(100), width: 1280, height: 960 }
  });
  const ph2 = await svc.addResultPhoto({
    checkinId: c2.checkin.id,
    itemId: items[1].id,
    photo: { blob: jpeg(50), width: 10, height: 10 }
  });
  await svc.removeResultPhoto({ checkinId: c2.checkin.id, itemId: items[1].id, photoId: ph2.photoId });
  assert.equal(await svc.getPhoto(ph2.photoId), null);
  const stored = await svc.getPhoto(ph.photoId);
  assert.equal(stored.size, 100);
  assert.equal(stored.ownerId, c2.checkin.id);

  // 有异常没写说明、还有未选项：不能结束
  assert.equal(await codeOf(svc.finishRun({ runId: run.id })), 'run_incomplete');
  assert.equal(
    await codeOf(svc.createTicketFromResult({ checkinId: c2.checkin.id, itemId: items[1].id, by: '张三' })),
    'abnormal_note_required'
  );
  await svc.setResult({ checkinId: c2.checkin.id, itemId: items[1].id, note: '集水坑水位偏高' });
  const { changed } = await svc.setAllOk({ checkinId: c1.checkin.id });
  assert.equal(changed, 2);
  await svc.setRemark({ checkinId: c1.checkin.id, remark: '入口卷帘门有点响' });

  // 一键转工单：带照片、来源、默认优先级与期限；结果锁定；重复转返回同一张
  const { ticket, existed } = await svc.createTicketFromResult({
    checkinId: c2.checkin.id,
    itemId: items[1].id,
    by: '张三'
  });
  assert.equal(existed, false);
  assert.equal(ticket.title, '泵坑 · 无积水');
  assert.equal(ticket.description, '集水坑水位偏高');
  assert.equal(ticket.priority, 'medium');
  assert.equal(ticket.dueAt, clock.t + 72 * 3600 * 1000);
  assert.deepEqual(ticket.photoIds, [ph.photoId]);
  assert.equal(ticket.source.checkinId, c2.checkin.id);
  assert.match(ticket.no, /^WO-20261230-001$/);
  assert.equal(
    (await svc.createTicketFromResult({ checkinId: c2.checkin.id, itemId: items[1].id, by: '张三' })).existed,
    true
  );
  assert.equal(
    await codeOf(svc.setResult({ checkinId: c2.checkin.id, itemId: items[1].id, status: 'ok' })),
    'result_locked'
  );
  assert.equal(
    await codeOf(svc.createTicketFromResult({ checkinId: c1.checkin.id, itemId: items[0].id, by: '张三' })),
    'result_not_abnormal'
  );

  // 结束：第 3 个点没巡，允许结束，完成率 2/3
  clock.t += 20 * 60000;
  const done = await svc.finishRun({ runId: run.id });
  assert.equal(done.status, 'finished');
  assert.equal(done.summary.checkedPoints, 2);
  assert.equal(done.summary.totalPoints, 3);
  assert.ok(Math.abs(done.summary.completionRate - 2 / 3) < 1e-9);
  assert.equal(done.summary.abnormalCount, 1);
  assert.equal(done.summary.naCount, 1);
  assert.equal(done.summary.okCount, 3);
  assert.equal(done.summary.outOfOrderCount, 1);
  assert.equal(done.summary.ticketCount, 1);
  assert.deepEqual(done.summary.uncheckedPointIds, [points[2].id]);
  assert.equal(done.summary.durationMs, 25 * 60000);
  assert.equal(
    await codeOf(svc.setResult({ checkinId: c1.checkin.id, itemId: items[0].id, status: 'na' })),
    'run_not_active'
  );
  assert.equal(await codeOf(svc.finishRun({ runId: run.id })), 'run_not_active');

  const after = await svc.getTodayTasks();
  assert.equal(after.tasks.find((t) => t.slot.time === '09:00').status, 'done');
  assert.equal(after.activeRun, null);
  ({ checkins } = await svc.getRun(run.id));
  assert.equal(checkins.length, 2);
  assert.equal((await svc.listRuns()).length, 1);
});

test('临时巡检、取消巡检、打卡校验', async () => {
  const { svc, route, points, people } = await setup(at('2026-12-30', '12:00'));
  const run = await svc.startRun({ routeId: route.id, slotKey: null, personId: people[1].id });
  assert.equal(run.slotKey, null);
  assert.equal(await codeOf(svc.checkIn({ runId: run.id, pointId: 'nope' })), 'point_not_in_route');
  await svc.cancelRun({ runId: run.id });
  assert.equal(await svc.getActiveRun(), null);
  const run2 = await svc.startRun({ routeId: route.id, personId: people[1].id });
  await svc.checkIn({ runId: run2.id, pointId: points[0].id, method: 'manual' });
  assert.equal(await codeOf(svc.cancelRun({ runId: run2.id })), 'run_has_checkins');
  assert.equal(await codeOf(svc.deleteRoute(route.id)), 'route_has_active_run');
});

test('工单流转：开始 → 提交（附处理后照片）→ 退回 → 再提交 → 关闭；编辑；删除', async () => {
  const { clock, svc, area } = await setup();
  const t = await svc.createTicket({
    fields: { title: '2F 闭门器松动', priority: 'high', areaId: area.id, assignee: '赵六', dueAt: clock.t + 3600e3 },
    photos: [{ blob: jpeg(20), width: 1, height: 1 }],
    by: '孙八'
  });
  assert.equal(t.photoIds.length, 1);
  assert.equal(
    await codeOf(svc.transitionTicket({ ticketId: t.id, action: 'close', by: '孙八' })),
    'ticket_bad_transition'
  );
  await svc.transitionTicket({ ticketId: t.id, action: 'start', by: '赵六' });
  const sub = await svc.transitionTicket({
    ticketId: t.id,
    action: 'submit',
    by: '赵六',
    note: '已调整',
    photos: [{ blob: jpeg(30), width: 1, height: 1 }]
  });
  assert.equal(sub.events[2].photoIds.length, 1);
  assert.equal(
    await codeOf(svc.transitionTicket({ ticketId: t.id, action: 'reject', by: '孙八' })),
    'ticket_note_required'
  );
  await svc.transitionTicket({ ticketId: t.id, action: 'reject', by: '孙八', note: '还是关不严' });
  const edited = await svc.editTicket({ ticketId: t.id, patch: { priority: 'urgent' }, by: '孙八' });
  assert.deepEqual(edited.events[edited.events.length - 1].changes, ['priority']);
  await svc.transitionTicket({ ticketId: t.id, action: 'submit', by: '赵六' });
  const closed = await svc.transitionTicket({ ticketId: t.id, action: 'close', by: '孙八', note: '复查合格' });
  assert.equal(closed.status, 'closed');
  assert.deepEqual(
    closed.events.map((e) => e.action),
    ['create', 'start', 'submit', 'reject', 'edit', 'submit', 'close']
  );
  assert.equal(await codeOf(svc.editTicket({ ticketId: t.id, patch: { title: 'x' }, by: '孙八' })), 'ticket_closed');
  const second = await svc.createTicket({ fields: { title: '第二张', priority: 'low' }, by: '孙八' });
  assert.equal(second.no, 'WO-20261230-002');
  await svc.deleteTicket({ ticketId: t.id });
  assert.equal((await svc.listTickets()).length, 1);
  assert.equal((await svc.storageSummary()).photos, 0, '工单自己的照片一起删除');
});

test('照片清理：只清 N 天前关闭的工单照片（含共用的现场照片），记录保留', async () => {
  const { clock, svc, route, points, people, items } = await setup(at('2026-12-30', '08:55'));
  const run = await svc.startRun({ routeId: route.id, personId: people[0].id });
  const { checkin } = await svc.checkIn({ runId: run.id, pointId: points[0].id, method: 'manual' });
  await svc.setResult({ checkinId: checkin.id, itemId: items[0].id, status: 'abnormal', note: '堆放纸箱' });
  await svc.addResultPhoto({
    checkinId: checkin.id,
    itemId: items[0].id,
    photo: { blob: jpeg(1000), width: 1, height: 1 }
  });
  const { ticket } = await svc.createTicketFromResult({ checkinId: checkin.id, itemId: items[0].id, by: '张三' });
  await svc.transitionTicket({ ticketId: ticket.id, action: 'start', by: '钱七' });
  await svc.transitionTicket({
    ticketId: ticket.id,
    action: 'submit',
    by: '钱七',
    photos: [{ blob: jpeg(500), width: 1, height: 1 }]
  });
  await svc.transitionTicket({ ticketId: ticket.id, action: 'close', by: '孙八' });
  // 另一张未关闭的工单照片不动
  await svc.createTicket({
    fields: { title: '未关闭', priority: 'low' },
    photos: [{ blob: jpeg(70), width: 1, height: 1 }],
    by: '孙八'
  });

  assert.deepEqual(await svc.purgePreview({ days: 90 }), { tickets: 0, photos: 0, bytes: 0 }, '刚关闭的不清理');
  clock.t += 91 * DAY;
  assert.deepEqual(await svc.purgePreview({ days: 90 }), { tickets: 1, photos: 2, bytes: 1500 });
  assert.equal(await codeOf(svc.purgePreview({ days: 0 })), 'validation:purge_bad_days');
  const res = await svc.purgeClosedTicketPhotos({ days: 90 });
  assert.equal(res.photos, 2);
  const t2 = await svc.getTicket(ticket.id);
  assert.equal(t2.photosPurged, 2);
  assert.deepEqual(t2.photoIds, []);
  assert.ok(t2.events.every((e) => e.photoIds.length === 0));
  const { checkins } = await svc.getRun(run.id);
  assert.deepEqual(checkins[0].results[0].photoIds, []);
  assert.equal(checkins[0].results[0].photosPurged, 1);
  assert.equal((await svc.storageSummary()).photos, 1);
  assert.deepEqual(await svc.purgeClosedTicketPhotos({ days: 90 }), { tickets: 0, photos: 0, bytes: 0 });
});

test('删除规则：区域被用不能删；检查项 / 点位类型 / 点位被用需确认，确认后保持清单不变', async () => {
  const { svc, area, items, tpl, points, route, people } = await setup(at('2026-12-30', '12:00'));
  assert.equal(await codeOf(svc.deleteArea(area.id)), 'area_in_use');
  const usage = await svc.itemUsage(items[0].id);
  assert.deepEqual(usage, { templates: 1, points: 1 });
  assert.equal(await codeOf(svc.deleteItem(items[0].id)), 'item_in_use');
  await svc.deleteItem(items[0].id, { force: true });
  assert.deepEqual((await svc.listTemplates())[0].itemIds, [items[1].id]);
  assert.equal(await codeOf(svc.deleteTemplate(tpl.id)), 'template_in_use');
  await svc.deleteTemplate(tpl.id, { force: true });
  const p2 = (await svc.listPoints()).find((p) => p.id === points[1].id);
  assert.equal(p2.templateId, null);
  assert.deepEqual(p2.itemIds.sort(), [items[1].id, items[2].id].sort(), '原类型的检查项复制到点位上');
  assert.equal(await codeOf(svc.deletePoint(points[2].id)), 'point_in_use');
  await svc.deletePoint(points[2].id, { force: true });
  assert.deepEqual((await svc.listRoutes())[0].pointIds, [points[0].id, points[1].id]);
  // 路线：没有记录直接删；有记录归档
  const r2 = await svc.saveRoute({
    name: '临时路线',
    pointIds: [points[0].id],
    plan: { type: 'daily', times: ['10:00'], graceMinutes: 0 }
  });
  assert.deepEqual(await svc.deleteRoute(r2.id), { archived: false });
  const run = await svc.startRun({ routeId: route.id, personId: people[0].id });
  await svc.cancelRun({ runId: run.id });
  const run2 = await svc.startRun({ routeId: route.id, personId: people[0].id });
  await svc.checkIn({ runId: run2.id, pointId: points[0].id, method: 'manual' });
  await svc.setAllOk({ checkinId: (await svc.getRun(run2.id)).checkins[0].id });
  await svc.finishRun({ runId: run2.id });
  assert.deepEqual(await svc.deleteRoute(route.id), { archived: true });
  assert.equal((await svc.listRoutes()).length, 0);
  const archived = (await svc.listRoutes({ includeArchived: true }))[0];
  assert.equal(archived.archived, true);
  assert.equal(S.planAt(archived, Date.now() * 2).enabled, false);
  assert.equal(await codeOf(svc.startRun({ routeId: route.id, personId: people[0].id })), 'route_archived');
  // 删除当前巡检员会清空设置
  await svc.saveSettings({ currentPersonId: people[1].id });
  await svc.deletePerson(people[1].id);
  assert.equal((await svc.getSettings()).currentPersonId, null);
});

test('修改路线计划追加版本；名称重复被拒', async () => {
  const { clock, svc, route, points } = await setup();
  clock.t += 3600e3;
  const r = await svc.saveRoute(
    Object.assign({}, route, { plan: { type: 'daily', times: ['10:00'], graceMinutes: 10 } })
  );
  assert.equal(r.plans.length, 2);
  const same = await svc.saveRoute(
    Object.assign({}, r, { plan: { type: 'daily', times: ['10:00'], graceMinutes: 10 } })
  );
  assert.equal(same.plans.length, 2, '计划没变不追加');
  assert.equal(
    await codeOf(
      svc.saveRoute({ name: '车库巡检', pointIds: [points[0].id], plan: { type: 'daily', times: ['09:00'] } })
    ),
    'validation:name_dup'
  );
});

test('设置：默认值、合并保存、非法值退回默认', async () => {
  const { svc } = await setup();
  const s = await svc.getSettings();
  assert.equal(s.defaultPriority, 'medium');
  assert.deepEqual(s.slaHours, { low: 168, medium: 72, high: 24, urgent: 4 });
  const next = await svc.saveSettings({ orgName: ' 示例广场 ', slaHours: { urgent: 2 }, purgeDays: -5 });
  assert.equal(next.orgName, '示例广场');
  assert.equal(next.slaHours.urgent, 2);
  assert.equal(next.slaHours.high, 24);
  assert.equal(next.purgeDays, 90);
  assert.equal(Svc.normalizeSettings({ defaultPriority: 'p0' }).defaultPriority, 'medium');
});

test('备份：导出（含照片）→ 覆盖导入到新库，数据与照片字节一致', async () => {
  const { svc, route, points, people, items } = await setup(at('2026-12-30', '08:55'));
  const run = await svc.startRun({ routeId: route.id, personId: people[0].id });
  const { checkin } = await svc.checkIn({ runId: run.id, pointId: points[0].id, method: 'manual' });
  await svc.setResult({ checkinId: checkin.id, itemId: items[0].id, status: 'abnormal', note: '纸箱' });
  await svc.addResultPhoto({
    checkinId: checkin.id,
    itemId: items[0].id,
    photo: { blob: jpeg(300), width: 4, height: 3 }
  });
  await svc.createTicketFromResult({ checkinId: checkin.id, itemId: items[0].id, by: '张三' });
  await svc.saveSettings({ orgName: '示例广场' });

  const backup = await svc.exportBackup({ includePhotos: true });
  const json = JSON.parse(JSON.stringify(backup));
  assert.equal(B.validate(json).ok, true);
  assert.equal(json.photos.length, 1);
  assert.equal(json.photos[0].data.length, 400);

  const store2 = new Store.MemoryStore();
  const svc2 = Svc.createService(store2, { now: () => at('2027-01-05', '10:00') });
  await svc2.saveArea({ name: '会被覆盖' });
  const res = await svc2.importBackup(json, { mode: 'replace' });
  assert.equal(res.stats.points.added, 3);
  assert.equal(res.stats.photos.added, 1);
  assert.equal((await svc2.listAreas()).length, 1);
  assert.equal((await svc2.listAreas())[0].name, '地下车库');
  assert.equal((await svc2.getSettings()).orgName, '示例广场');
  const ph = (await store2.getAll('photos'))[0];
  assert.deepEqual(Array.from(new Uint8Array(await ph.blob.arrayBuffer())), new Array(300).fill(7));
  assert.equal((await svc2.getActiveRun()).id, run.id, '进行中的巡检也能恢复');

  // 只导出基础数据：不含记录和照片
  const base = await svc.exportBackup({ scope: 'base', includePhotos: true });
  assert.equal(base.data.runs.length, 0);
  assert.equal(base.data.points.length, 3);
  assert.equal(base.photos.length, 0);
  assert.equal(base.includesPhotos, false);
});

test('备份：合并导入（工单号冲突自动改号）；校验不过不动现有数据', async () => {
  const a = await setup(at('2026-12-30', '09:00'));
  await a.svc.createTicket({ fields: { title: 'A 机的工单', priority: 'low' }, by: '张三' });
  const exported = JSON.parse(JSON.stringify(await a.svc.exportBackup({ includePhotos: false })));

  const b = await setup(at('2026-12-30', '09:00'));
  await b.svc.createTicket({ fields: { title: 'B 机的工单', priority: 'low' }, by: '李四' });
  // 编码相同但 ID 不同的点位：合并时报冲突
  const conflict = await b.svc.importBackup(exported, { mode: 'merge' }).catch((e) => e);
  assert.equal(conflict.code, 'backup_invalid');
  assert.equal(conflict.params.errors[0].code, 'backup_code_conflict');

  // 同一套基础数据分发到两台手机（ID 相同）再合并：正常
  const c = Svc.createService(new Store.MemoryStore(), { now: () => at('2026-12-30', '09:00') });
  await c.importBackup(JSON.parse(JSON.stringify(await a.svc.exportBackup({ scope: 'base' }))), { mode: 'replace' });
  await c.createTicket({ fields: { title: 'C 机的工单', priority: 'high' }, by: '王五' });
  const res = await c.importBackup(exported, { mode: 'merge' });
  assert.equal(res.renumbered, 1);
  const nos = (await c.listTickets()).map((t) => t.no).sort();
  assert.deepEqual(nos, ['WO-20261230-001', 'WO-20261230-002']);
  assert.equal(res.stats.points.skipped, 3, '相同的基础数据跳过');

  // 校验失败：现有数据原样保留
  const before = await c.storageSummary();
  const bad = Object.assign({}, exported, { schemaVersion: 99 });
  const err = await c.importBackup(bad, { mode: 'replace' }).catch((e) => e);
  assert.equal(err.code, 'backup_invalid');
  assert.equal(err.params.errors[0].code, 'backup_too_new');
  assert.deepEqual(await c.storageSummary(), before);
});

test('写入失败（例如存储写满）时报错且不留半截数据', async () => {
  const { store, svc, route, points, people, items } = await setup(at('2026-12-30', '08:55'));
  const run = await svc.startRun({ routeId: route.id, personId: people[0].id });
  const { checkin } = await svc.checkIn({ runId: run.id, pointId: points[0].id, method: 'manual' });
  store.failNextWrite = 'QuotaExceededError';
  await assert.rejects(
    svc.addResultPhoto({ checkinId: checkin.id, itemId: items[0].id, photo: { blob: jpeg(10), width: 1, height: 1 } }),
    { name: 'QuotaExceededError' }
  );
  assert.equal((await svc.storageSummary()).photos, 0);
  assert.deepEqual((await svc.getRun(run.id)).checkins[0].results[0].photoIds, []);
  // 锁不会因为失败而卡住
  await svc.setResult({ checkinId: checkin.id, itemId: items[0].id, status: 'ok' });
});

test('互斥锁：任务按顺序执行，失败不影响后续', async () => {
  const lock = Svc.createMutex();
  const order = [];
  const slow = (n, ms, fail) =>
    lock(
      () =>
        new Promise((res, rej) =>
          setTimeout(() => {
            order.push(n);
            if (fail) rej(new Error('x'));
            else res(n);
          }, ms)
        )
    );
  const results = await Promise.allSettled([slow(1, 30), slow(2, 1, true), slow(3, 1)]);
  assert.deepEqual(order, [1, 2, 3]);
  assert.deepEqual(
    results.map((r) => r.status),
    ['fulfilled', 'rejected', 'fulfilled']
  );
});

test('checkinProblems / expectedNextPoint 纯函数', () => {
  assert.deepEqual(
    Svc.checkinProblems({ results: [{ status: null }, { status: 'abnormal', note: ' ' }, { status: 'ok' }] }),
    { unset: 1, missingNote: 1, ok: false }
  );
  assert.equal(Svc.expectedNextPoint({ pointIds: ['a', 'b'] }, [{ pointId: 'a' }]), 'b');
  assert.equal(Svc.expectedNextPoint({ pointIds: ['a'] }, [{ pointId: 'a' }]), null);
});
