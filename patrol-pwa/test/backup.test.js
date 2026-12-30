'use strict';
process.env.TZ = 'Asia/Shanghai';

const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/core/backup.js');

function minimal(over) {
  return Object.assign(
    {
      format: 'patrol-pwa-backup',
      schemaVersion: 1,
      exportedAt: 1,
      scope: 'all',
      includesPhotos: true,
      data: {
        areas: [{ id: 'a1', name: '车库', updatedAt: 1 }],
        items: [{ id: 'i1', name: '无积水' }],
        templates: [{ id: 't1', name: '车库', itemIds: ['i1'] }],
        points: [{ id: 'p1', name: '泵坑', code: 'B2-01', areaId: 'a1', templateId: 't1', itemIds: [] }],
        routes: [{ id: 'r1', name: '夜巡', pointIds: ['p1'], plans: [{ effectiveAt: 0, times: ['21:00'] }] }],
        people: [{ id: 'u1', name: '张三' }],
        runs: [{ id: 'run1', routeId: 'r1', startedAt: 5, finishedAt: 9, status: 'finished', pointIds: ['p1'] }],
        checkins: [
          {
            id: 'c1',
            runId: 'run1',
            pointId: 'p1',
            checkedAt: 6,
            results: [{ itemName: '无积水', status: 'abnormal', photoIds: ['ph1'] }]
          }
        ],
        tickets: [
          {
            id: 'w1',
            no: 'WO-1',
            title: '积水',
            status: 'open',
            priority: 'high',
            createdAt: 7,
            dueAt: null,
            events: [{ at: 7, action: 'create' }]
          }
        ],
        settings: { orgName: '示例广场' }
      },
      photos: [{ id: 'ph1', mime: 'image/jpeg', ownerId: 'c1', data: B.bytesToBase64(new Uint8Array([255, 216, 255])) }]
    },
    over
  );
}

const codes = (r) => r.errors.map((e) => e.code);

test('Base64：标准向量、往返、非法输入', () => {
  const enc = (s) => B.bytesToBase64(new TextEncoder().encode(s));
  assert.equal(enc(''), '');
  assert.equal(enc('M'), 'TQ==');
  assert.equal(enc('Ma'), 'TWE=');
  assert.equal(enc('Man'), 'TWFu');
  assert.equal(enc('巡检'), '5beh5qOA');
  for (const n of [0, 1, 2, 3, 4, 5, 100, 20001]) {
    const bytes = new Uint8Array(n).map((_, i) => (i * 37 + 11) & 255);
    const b64 = B.bytesToBase64(bytes);
    assert.equal(b64, Buffer.from(bytes).toString('base64'), '与 Node Buffer 一致：' + n);
    assert.deepEqual(Array.from(B.base64ToBytes(b64)), Array.from(bytes));
  }
  assert.deepEqual(Array.from(B.base64ToBytes('TW\nFu')), [77, 97, 110], '忽略空白');
  assert.throws(() => B.base64ToBytes('abc'), { code: 'backup_bad_base64' });
  assert.throws(() => B.base64ToBytes('ab$='), { code: 'backup_bad_base64' });
});

test('校验通过：计数、无错误', () => {
  const r = B.validate(minimal());
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.counts.points, 1);
  assert.equal(r.counts.photos, 1);
  assert.equal(r.fromVersion, 1);
  assert.deepEqual(r.warnings, []);
});

test('校验失败：格式、版本、结构', () => {
  assert.deepEqual(codes(B.validate(null)), ['backup_not_object']);
  assert.deepEqual(codes(B.validate([])), ['backup_not_object']);
  assert.deepEqual(codes(B.validate(minimal({ format: 'other' }))), ['backup_bad_format']);
  assert.deepEqual(codes(B.validate(minimal({ schemaVersion: 0 }))), ['backup_bad_version']);
  assert.deepEqual(codes(B.validate(minimal({ schemaVersion: '1' }))), ['backup_bad_version']);
  const tooNew = B.validate(minimal({ schemaVersion: 2 }));
  assert.deepEqual(codes(tooNew), ['backup_too_new']);
  assert.deepEqual(tooNew.errors[0].params, { version: 2, current: 1 });
  assert.deepEqual(codes(B.validate(minimal({ data: null }))), ['backup_no_data']);
});

test('校验失败：字段类型、重复 ID、重复编码、重复工单号、照片数据', () => {
  const bad = minimal();
  bad.data.points[0].code = '中文编码';
  bad.data.runs[0].status = 'weird';
  bad.data.areas.push({ id: 'a1', name: '重复' });
  bad.data.points.push({ id: 'p2', name: 'x', code: 'b2-01', areaId: 'a1', templateId: null, itemIds: [] });
  bad.data.points.push({ id: 'p3', name: 'y', code: 'B2-01', areaId: 'a1', templateId: null, itemIds: [] });
  bad.data.tickets.push(Object.assign({}, bad.data.tickets[0], { id: 'w2' }));
  bad.photos[0].data = '###';
  bad.data.items = 'nope';
  const r = B.validate(bad);
  assert.equal(r.ok, false);
  assert.equal(r.backup, null);
  const c = codes(r);
  for (const want of ['backup_bad_field', 'backup_dup_id', 'backup_dup_code', 'backup_dup_no', 'backup_not_array']) {
    assert.ok(c.includes(want), want + ' 应在 ' + c.join(','));
  }
  const fields = r.errors.filter((e) => e.code === 'backup_bad_field').map((e) => e.params.name + '.' + e.params.field);
  assert.ok(fields.includes('points.code'));
  assert.ok(fields.includes('runs.status'));
  assert.ok(fields.includes('photos.data'));
});

test('错误最多列 20 条', () => {
  const bad = minimal();
  bad.data.areas = Array.from({ length: 50 }, (_, i) => ({ id: 'a' + i, name: '' }));
  assert.equal(B.validate(bad).errors.length, 20);
});

test('缺少的集合按空数组处理；引用缺失只给警告', () => {
  const b = minimal();
  delete b.data.tickets;
  b.data.points[0].areaId = 'missing';
  b.includesPhotos = false;
  b.photos = [];
  const r = B.validate(b);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.counts.tickets, 0);
  const w = r.warnings.map((x) => x.code);
  assert.ok(w.includes('backup_dangling'));
  assert.ok(w.includes('backup_no_photos'));
});

test('迁移：逐级执行、写回版本号、不修改入参；缺迁移函数时报错', () => {
  const migrations = {
    1: (b) => {
      // 假设 v2 把人员 name 拆成 displayName
      b.data.people = b.data.people.map((p) => Object.assign({}, p, { displayName: p.name }));
      return b;
    },
    2: (b) => {
      b.data.areas = b.data.areas.map((a) => Object.assign({ sort: 0 }, a));
      return b;
    }
  };
  const src = minimal();
  const out = B.migrate(src, migrations, 3);
  assert.equal(out.schemaVersion, 3);
  assert.equal(out.data.people[0].displayName, '张三');
  assert.equal(out.data.areas[0].sort, 0);
  assert.equal(src.schemaVersion, 1);
  assert.equal(src.data.people[0].displayName, undefined);
  assert.throws(() => B.migrate(src, { 1: migrations[1] }, 3), { code: 'backup_no_migration' });
  // validate 会先迁移再校验
  const r = B.validate(src, { migrations, target: 3 });
  assert.equal(r.ok, true);
  assert.equal(r.backup.schemaVersion, 3);
  assert.equal(r.fromVersion, 1);
  const broken = B.validate(src, { migrations: {}, target: 2 });
  assert.deepEqual(codes(broken), ['backup_no_migration']);
});

test('parse：去 BOM；不是 JSON 时报错', () => {
  assert.deepEqual(B.parse('\ufeff{"a":1}'), { a: 1 });
  assert.throws(() => B.parse('{oops'), { code: 'backup_not_json' });
});

test('合并规则：新增 / 更新（更新时间更晚）/ 跳过（一样新或更旧）', () => {
  const local = [
    { id: '1', v: 'L', updatedAt: 10 },
    { id: '2', v: 'L', updatedAt: 10 },
    { id: '3', v: 'L', updatedAt: 10 }
  ];
  const incoming = [
    { id: '2', v: 'I', updatedAt: 11 },
    { id: '3', v: 'I', updatedAt: 10 },
    { id: '4', v: 'I', updatedAt: 1 }
  ];
  const m = B.mergeCollection(local, incoming);
  assert.deepEqual([m.added, m.updated, m.skipped], [1, 1, 1]);
  assert.deepEqual(
    m.put.map((r) => r.id),
    ['2', '4']
  );
});

test('合并冲突：编码冲突报错；工单号冲突时重新编号', () => {
  const day = new Date(2026, 11, 30, 10).getTime();
  const r = B.resolveMergeConflicts(
    [{ id: 'p1', code: 'B1-01' }],
    [{ id: 'w1', no: 'WO-20261230-001', createdAt: day }],
    [
      { id: 'p1', code: 'b1-01' },
      { id: 'p9', code: 'B1-01' }
    ],
    [
      { id: 'w1', no: 'WO-20261230-001', createdAt: day },
      { id: 'w2', no: 'WO-20261230-001', createdAt: day },
      { id: 'w3', no: 'WO-20261230-002', createdAt: day }
    ]
  );
  assert.deepEqual(
    r.errors.map((e) => e.params.code),
    ['B1-01']
  );
  assert.equal(r.renumbered, 1);
  assert.equal(r.tickets[0].no, 'WO-20261230-001', '同一张工单不改号');
  assert.equal(r.tickets[1].no, 'WO-20261230-003');
  assert.equal(r.tickets[1].renumberedFrom, 'WO-20261230-001');
  assert.equal(r.tickets[2].no, 'WO-20261230-002');
});
