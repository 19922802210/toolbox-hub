'use strict';
/** 存档：序列化往返、版本迁移、导入校验（缺字段、类型错、取值越界、前后矛盾、版本过新、校验和）、改坏的文件不会崩 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { BALANCE: B, E, play, resolveFirst } = require('./helpers/play.js');
const SaveLib = require('../js/core/save.js');
const Rng = require('../js/core/rng.js');

const Save = SaveLib.create(B, E);

function midGame(seed, months) {
  const s = E.newGame({ seed: seed || 'save' });
  play(E, s, 'balanced', months === undefined ? 7 : months);
  return s;
}

/** 改动 state 后重新计算校验和，模拟「结构被改坏但校验和是对的」的文件 */
function withState(file, mutate) {
  const f = JSON.parse(JSON.stringify(file));
  mutate(f.state);
  f.checksum = SaveLib.checksumOf(f.state);
  return JSON.stringify(f);
}

test('序列化 → JSON → 解析：状态完全一致（开局、中途、结束后）', () => {
  for (const months of [0, 7, 40]) {
    const s = midGame('round-' + months, months);
    const file = Save.serialize(s, new Date('2026-12-30T08:00:00Z'));
    assert.equal(file.app, 'mall-tycoon');
    assert.equal(file.version, SaveLib.VERSION);
    assert.equal(file.savedAt, '2026-12-30T08:00:00.000Z');
    assert.match(file.checksum, /^[0-9a-f]{16}$/);
    const r = Save.parse(JSON.stringify(file));
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.state, s);
    assert.equal(r.migrated, false);
    assert.equal(r.summary.month, s.month);
    assert.equal(r.summary.cash, Math.round(s.cash));
  }
});

test('读回来的存档可以继续玩，结果与没存档时一样', () => {
  const a = midGame('continue', 5);
  const b = Save.parse(JSON.stringify(Save.serialize(a))).state;
  play(E, a, 'balanced', 6);
  play(E, b, 'balanced', 6);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('迁移：第 0 版（草稿格式）存档升级到当前版本', () => {
  const s = midGame('migrate', 40);
  const v0 = JSON.parse(JSON.stringify(s));
  delete v0.ended.cumNet;
  delete v0.ended.loss;
  const file = {
    app: 'mall-tycoon',
    kind: 'save',
    version: 0,
    savedAt: '',
    state: v0,
    checksum: SaveLib.checksumOf(v0)
  };
  const r = Save.parse(JSON.stringify(file));
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.migrated, true);
  assert.equal(r.version, 0);
  assert.equal(r.state.ended.cumNet, s.ended.cumNet);
  assert.equal(r.state.ended.loss, s.ended.cumNet < 0);
  // 待决事件的月份记的是结算月 → 迁移后改成当前月
  const p = midGame('migrate-pending', 3);
  p.pending.push({ uid: 'e990', id: 'subsidy', month: p.month - 1, ctx: {} });
  const v0b = JSON.parse(JSON.stringify(p));
  const r2 = Save.parse(
    JSON.stringify({ app: 'mall-tycoon', kind: 'save', version: 0, state: v0b, checksum: SaveLib.checksumOf(v0b) })
  );
  assert.ok(r2.ok);
  assert.equal(r2.state.pending.find((e) => e.uid === 'e990').month, p.month);
  assert.equal(typeof SaveLib.MIGRATIONS[0], 'function');
});

test('导入校验：各种错误都被拒绝并给出原因', () => {
  const s = midGame('reject', 4);
  const file = Save.serialize(s);
  const text = JSON.stringify(file);
  const cases = [
    ['not json', 'notJson'],
    ['[1,2]', 'notObject'],
    [JSON.stringify(Object.assign({}, file, { app: 'other-game' })), 'notSave'],
    [JSON.stringify(Object.assign({}, file, { version: undefined })), 'missing', 'version'],
    [JSON.stringify(Object.assign({}, file, { version: '1' })), 'type', 'version'],
    [JSON.stringify(Object.assign({}, file, { version: 99 })), 'tooNew', 'version'],
    [JSON.stringify(Object.assign({}, file, { version: -1 })), 'tooOld', 'version'],
    [JSON.stringify(Object.assign({}, file, { state: undefined })), 'missing', 'state'],
    [JSON.stringify(Object.assign({}, file, { checksum: undefined })), 'missing', 'checksum'],
    [withState(file, (st) => delete st.cash), 'missing', 'cash'],
    [withState(file, (st) => delete st.units[3].lease), 'missing', 'units[3].lease'],
    [withState(file, (st) => (st.month = '4')), 'type', 'month'],
    [withState(file, (st) => (st.staff.security.n = 1.5)), 'type', 'staff.security.n'],
    [withState(file, (st) => (st.idx.rep = 150)), 'range', 'idx.rep'],
    [withState(file, (st) => (st.settings.difficulty = 'nightmare')), 'range', 'settings.difficulty'],
    [withState(file, (st) => (st.units[0].id = 'X-99')), 'range', 'units[0].id'],
    [withState(file, (st) => st.units.pop()), 'inconsistent', 'units'],
    [withState(file, (st) => st.history.pop()), 'inconsistent', 'history'],
    [
      withState(file, (st) => (st.pending = [{ uid: 'e1', id: 'alienInvasion', month: 1, ctx: {} }])),
      'range',
      'pending[0].id'
    ],
    [withState(file, (st) => (st.cash = Infinity)), 'type', 'cash'],
    [
      JSON.stringify(Object.assign({}, file, { state: Object.assign({}, file.state, { cash: file.state.cash + 1 }) })),
      'checksum'
    ]
  ];
  for (const [input, code, path] of cases) {
    const r = Save.parse(input);
    assert.equal(r.ok, false, code + ' 应被拒绝');
    assert.equal(r.error, code, `期望 ${code}，实际 ${r.error} @ ${r.path}`);
    if (path) assert.equal(r.path, path);
  }
  const tooNew = Save.parse(JSON.stringify(Object.assign({}, file, { version: 99 })));
  assert.deepEqual(tooNew.extra, { version: 99, supported: SaveLib.VERSION });
  assert.equal(Save.parse('x'.repeat(5 * 1024 * 1024 + 1)).error, 'tooLarge');
  assert.ok(Save.parse(text).ok, '原文件仍然有效');
});

test('改坏的文件不会把游戏搞崩：随机改动 400 次，parse 从不抛异常；通过校验的状态都能继续结算', () => {
  const s = midGame('fuzz', 6);
  const file = Save.serialize(s);
  const text = JSON.stringify(file);
  const rng = Rng.create('fuzz-test');
  const values = [null, -1, 1e15, 'x', true, [], {}, 0, 0.5, 'standard', 101];
  const paths = [];
  (function walk(o, p) {
    if (o && typeof o === 'object') for (const k of Object.keys(o)) walk(o[k], p.concat(k));
    paths.push(p);
  })(file.state, []);
  let okCount = 0;
  for (let i = 0; i < 400; i++) {
    let input;
    const kind = i % 4;
    if (kind === 3) input = text.slice(0, rng.int(0, text.length - 1));
    else {
      const f = JSON.parse(text);
      const p = rng.pick(paths.filter((x) => x.length));
      let o = f.state;
      for (const k of p.slice(0, -1)) o = o[k];
      const last = p[p.length - 1];
      if (kind === 0) delete o[last];
      else o[last] = rng.pick(values);
      if (rng.chance(0.7)) f.checksum = SaveLib.checksumOf(f.state);
      input = JSON.stringify(f);
    }
    let r;
    assert.doesNotThrow(() => (r = Save.parse(input)));
    assert.equal(typeof r.ok, 'boolean');
    if (r.ok) {
      okCount++;
      const st = r.state;
      assert.doesNotThrow(() => {
        if (st.phase === 'decision') {
          E.derive(st);
          resolveFirst(E, st);
          E.endMonth(st);
        }
      }, '通过校验的状态应能继续结算');
    } else assert.ok(r.error && typeof r.error === 'string');
  }
  assert.ok(okCount < 400, '大部分改动应被拒绝');
});

test('导出文件名只含安全字符', () => {
  const s = E.newGame({ seed: '示例 广场/../x' });
  assert.match(Save.fileName(s), /^mall-tycoon-m01-[A-Za-z0-9_-]+\.json$/);
});
