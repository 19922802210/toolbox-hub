'use strict';
process.env.TZ = 'Asia/Shanghai';

const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/core/workorder.js');

const H = 3600 * 1000;
const base = (over) =>
  T.create(Object.assign({ title: '消防通道堆物', priority: 'high', description: '纸箱', dueAt: 10 * H }, over), {
    id: 'w1',
    no: 'WO-20261230-001',
    at: 1 * H,
    by: '张三',
    eventId: 'e0'
  });

test('新建：字段清洗、初始状态、创建事件', () => {
  const t = base({ title: '  消防通道堆物\n ', assignee: ' 赵六 ' });
  assert.equal(t.title, '消防通道堆物');
  assert.equal(t.assignee, '赵六');
  assert.equal(t.status, 'open');
  assert.equal(t.closedAt, null);
  assert.deepEqual(
    t.events.map((e) => [e.action, e.from, e.to, e.by]),
    [['create', null, 'open', '张三']]
  );
});

test('新建：校验标题、优先级、期限', () => {
  const codes = (f) => {
    try {
      base(f);
      return [];
    } catch (e) {
      assert.equal(e.code, 'validation');
      return e.params.errors.map((x) => x.code);
    }
  };
  assert.deepEqual(codes({ title: '  ' }), ['ticket_title_required']);
  assert.deepEqual(codes({ priority: 'p0' }), ['ticket_bad_priority']);
  assert.deepEqual(codes({ dueAt: 'abc' }), ['ticket_bad_due']);
  assert.deepEqual(codes({ title: 'x'.repeat(81) }), ['too_long']);
  assert.deepEqual(codes({ dueAt: null }), []);
});

test('合法流转：待处理 → 处理中 → 待复查 → 已关闭，记录时间线', () => {
  let t = base();
  t = T.transition(t, 'start', { at: 2 * H, by: '赵六' });
  assert.equal(t.status, 'processing');
  t = T.transition(t, 'submit', { at: 3 * H, by: '赵六', note: '已清理', photoIds: ['ph1'] });
  assert.equal(t.status, 'review');
  t = T.transition(t, 'close', { at: 4 * H, by: '孙八' });
  assert.equal(t.status, 'closed');
  assert.equal(t.closedAt, 4 * H);
  assert.deepEqual(
    t.events.map((e) => e.action + ':' + e.from + '>' + e.to),
    ['create:null>open', 'start:open>processing', 'submit:processing>review', 'close:review>closed']
  );
  assert.deepEqual(t.events[2].photoIds, ['ph1']);
  assert.deepEqual(T.allPhotoIds(t), ['ph1']);
});

test('退回：复查不通过回到处理中、处理中退回待处理，都必须写原因', () => {
  let t = T.transition(base(), 'start', { at: 2 * H, by: '赵六' });
  assert.throws(() => T.transition(t, 'sendBack', { at: 3 * H, by: '赵六', note: ' ' }), {
    code: 'ticket_note_required'
  });
  const back = T.transition(t, 'sendBack', { at: 3 * H, by: '赵六', note: '派错人了' });
  assert.equal(back.status, 'open');
  t = T.transition(t, 'submit', { at: 3 * H, by: '赵六' });
  assert.throws(() => T.transition(t, 'reject', { at: 4 * H, by: '孙八' }), { code: 'ticket_note_required' });
  t = T.transition(t, 'reject', { at: 4 * H, by: '孙八', note: '仍有积水' });
  assert.equal(t.status, 'processing');
  assert.equal(t.closedAt, null);
});

test('非法流转全部拒绝，入参不被修改', () => {
  const t = base();
  const legal = { open: ['start'], processing: ['submit', 'sendBack'], review: ['close', 'reject'], closed: [] };
  for (const status of T.STATUSES) {
    assert.deepEqual(T.availableActions(status), legal[status]);
    for (const action of Object.keys(T.TRANSITIONS)) {
      const ticket = Object.assign({}, t, { status });
      if (legal[status].includes(action)) continue;
      assert.equal(T.canTransition(ticket, action), false);
      assert.throws(() => T.transition(ticket, action, { at: 1, by: 'x', note: 'n' }), {
        code: 'ticket_bad_transition'
      });
    }
  }
  assert.throws(() => T.transition(t, 'teleport', { at: 1, by: 'x' }), { code: 'ticket_bad_action' });
  assert.throws(() => T.transition(t, 'start', { at: 1, by: ' ' }), { code: 'ticket_by_required' });
  T.transition(t, 'start', { at: 2, by: 'x' });
  assert.equal(t.status, 'open');
  assert.equal(t.events.length, 1);
});

test('编辑：记录变化字段；没变化不加事件；已关闭不能改', () => {
  const t = base();
  assert.equal(T.edit(t, { title: '消防通道堆物' }, { at: 2, by: '孙八' }), t);
  const e = T.edit(t, { priority: 'urgent', assignee: '钱七' }, { at: 2, by: '孙八' });
  assert.deepEqual(e.events[1].changes, ['priority', 'assignee']);
  assert.equal(e.priority, 'urgent');
  assert.throws(() => T.edit(Object.assign({}, t, { status: 'closed' }), { title: 'x' }, { at: 3, by: 'x' }), {
    code: 'ticket_closed'
  });
});

test('超期：未关闭看现在，已关闭看关闭时间；没有期限不算', () => {
  const t = base();
  assert.equal(T.isOverdue(t, 9 * H), false);
  assert.equal(T.isOverdue(t, 11 * H), true);
  assert.equal(T.overdueBy(t, 12 * H), 2 * H);
  const closedLate = Object.assign({}, t, { status: 'closed', closedAt: 11 * H });
  assert.equal(T.isOverdue(closedLate, 99 * H), true);
  const closedOk = Object.assign({}, t, { status: 'closed', closedAt: 9 * H });
  assert.equal(T.isOverdue(closedOk, 99 * H), false);
  assert.equal(T.isOverdue(Object.assign({}, t, { dueAt: null }), 99 * H), false);
});

test('默认期限按优先级，可被设置覆盖', () => {
  assert.equal(T.defaultDue('urgent', 0), 4 * H);
  assert.equal(T.defaultDue('low', 0), 168 * H);
  assert.equal(T.defaultDue('high', 0, { high: 8 }), 8 * H);
});

test('工单号：按天递增，跨天重新计数', () => {
  assert.equal(T.nextNo([], '2026-12-30'), 'WO-20261230-001');
  assert.equal(T.nextNo(['WO-20261230-001', 'WO-20261230-009', 'WO-20261229-020'], '2026-12-30'), 'WO-20261230-010');
  assert.equal(T.nextNo(['WO-20261230-001'], '2026-12-31'), 'WO-20261231-001');
});

test('筛选：状态 / 未关闭 / 优先级 / 区域 / 超期 / 关键词（多词同时匹配）', () => {
  const mk = (id, over) => Object.assign({}, base(), { id, no: 'WO-' + id }, over);
  const list = [
    mk('1', { status: 'open', priority: 'high', areaId: 'a1', title: 'B2 积水', dueAt: 5 * H }),
    mk('2', { status: 'closed', priority: 'low', areaId: 'a2', title: '摄像头模糊', closedAt: 3 * H }),
    mk('3', {
      status: 'processing',
      priority: 'urgent',
      areaId: 'a1',
      title: '机房温度高',
      assignee: '赵六',
      dueAt: 4 * H
    })
  ];
  const ids = (f) =>
    T.filter(list, f, 6 * H)
      .map((t) => t.id)
      .join(',');
  assert.equal(ids({ status: 'open' }), '1');
  assert.equal(ids({ status: 'active' }), '1,3');
  assert.equal(ids({ priority: 'urgent' }), '3');
  assert.equal(ids({ areaId: 'a1' }), '1,3');
  assert.equal(ids({ overdue: true }), '1,3');
  assert.equal(ids({ q: '赵六 温度' }), '3');
  assert.equal(ids({ q: 'wo-2' }), '2');
  assert.equal(ids({ q: '不存在' }), '');
});

test('排序：期限（无期限在后）、优先级、更新时间', () => {
  const list = [
    { id: 'a', createdAt: 1, updatedAt: 9, priority: 'low', dueAt: null },
    { id: 'b', createdAt: 2, updatedAt: 8, priority: 'urgent', dueAt: 50 },
    { id: 'c', createdAt: 3, updatedAt: 7, priority: 'urgent', dueAt: 20 },
    { id: 'd', createdAt: 4, updatedAt: 6, priority: 'medium', dueAt: 10 }
  ];
  const ids = (s) =>
    T.sort(list, s)
      .map((t) => t.id)
      .join('');
  assert.equal(ids('created_desc'), 'dcba');
  assert.equal(ids('created_asc'), 'abcd');
  assert.equal(ids('due_asc'), 'dcba');
  assert.equal(ids('priority_desc'), 'cbda');
  assert.equal(ids('updated_desc'), 'abcd');
  assert.throws(() => T.sort(list, 'random'), { code: 'ticket_bad_sort' });
});
