'use strict';
/** 本机存储：3 个手动存档位 + 自动存档、损坏的存档不覆盖、存储不可用降级、写满报错、偏好设置迁移 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { BALANCE: B, E } = require('./helpers/play.js');
const SaveLib = require('../js/core/save.js');
const Store = require('../js/core/store.js');

const Save = SaveLib.create(B, E);

function fakeStorage() {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test('四个存档位（1、2、3、自动），开始都是空的', () => {
  const st = Store.create(fakeStorage(), Save);
  assert.equal(st.degraded, false);
  assert.deepEqual(
    st.list().map((x) => [x.slot, x.status]),
    [
      ['1', 'empty'],
      ['2', 'empty'],
      ['3', 'empty'],
      ['auto', 'empty']
    ]
  );
  assert.equal(st.read('1').error, 'empty');
  assert.equal(st.read('9').error, 'badSlot');
});

test('写入、列表摘要、读回、删除', () => {
  const be = fakeStorage();
  const st = Store.create(be, Save);
  const s = E.newGame({ seed: 'store' });
  const w = st.write('2', s, new Date('2026-12-30T09:30:00Z'));
  assert.ok(w.ok && w.bytes > 1000);
  assert.ok(be.map.has('mall-tycoon:save:2'));
  const row = st.list().find((x) => x.slot === '2');
  assert.equal(row.status, 'ok');
  assert.equal(row.savedAt, '2026-12-30T09:30:00.000Z');
  assert.equal(row.summary.month, 1);
  assert.equal(row.summary.cash, s.cash);
  const r = st.read('2');
  assert.ok(r.ok);
  assert.deepEqual(r.state, s);
  assert.ok(st.remove('2').ok);
  assert.equal(st.list().find((x) => x.slot === '2').status, 'empty');
});

test('损坏的存档：列表标成已损坏并给出原因，读取和列出都不会覆盖原文', () => {
  const be = fakeStorage();
  be.setItem('mall-tycoon:save:1', '{"app":"mall-tycoon","kind":"save","version":1,"state":{"cash":1}');
  const st = Store.create(be, Save);
  const row = st.list().find((x) => x.slot === '1');
  assert.equal(row.status, 'corrupt');
  assert.equal(row.error, 'notJson');
  assert.equal(st.read('1').ok, false);
  assert.equal(be.getItem('mall-tycoon:save:1').startsWith('{"app"'), true, '原文保留');
  assert.equal(st.raw('1'), be.getItem('mall-tycoon:save:1'));
});

test('存储不可用（隐私模式等）：降级为内存模式，功能照常', () => {
  const broken = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {
      throw new Error('SecurityError');
    },
    removeItem() {}
  };
  const st = Store.create(broken, Save);
  assert.equal(st.degraded, true);
  const s = E.newGame({ seed: 'mem' });
  assert.ok(st.write('auto', s).ok);
  assert.deepEqual(st.read('auto').state, s);
  const none = Store.create(null, Save);
  assert.equal(none.degraded, true);
});

test('写满：返回 quota 错误而不是抛异常；其他写入错误返回 write', () => {
  const be = fakeStorage();
  let full = false;
  const quotaStore = Object.assign({}, be, {
    setItem(k, v) {
      if (full) {
        const e = new Error('full');
        e.name = 'QuotaExceededError';
        throw e;
      }
      be.setItem(k, v);
    }
  });
  const st = Store.create(quotaStore, Save);
  full = true;
  const r = st.write('1', E.newGame({ seed: 'q' }));
  assert.deepEqual(r, { ok: false, error: 'quota' });
  const st2 = Store.create(
    Object.assign({}, fakeStorage(), {
      setItem(k) {
        if (k !== 'mall-tycoon:probe') throw new Error('nope');
      },
      getItem: (k) => (k === 'mall-tycoon:probe' ? '1' : null)
    }),
    Save
  );
  assert.deepEqual(st2.write('1', E.newGame({ seed: 'q' })), { ok: false, error: 'write' });
});

test('偏好设置：默认值、坏值回退、往返', () => {
  assert.deepEqual(Store.normalizePrefs(null), Store.PREF_DEFAULTS);
  assert.deepEqual(
    Store.normalizePrefs({ theme: 'neon', lang: 'fr', sound: 'yes', tutorialDone: 1 }),
    Store.PREF_DEFAULTS
  );
  const be = fakeStorage();
  const st = Store.create(be, Save);
  assert.deepEqual(st.loadPrefs(), Store.PREF_DEFAULTS);
  assert.ok(st.savePrefs({ theme: 'dark', lang: 'en', sound: true, tutorialDone: true }).ok);
  assert.deepEqual(st.loadPrefs(), { v: 1, theme: 'dark', lang: 'en', sound: true, tutorialDone: true });
  be.setItem('mall-tycoon:prefs', '{broken');
  assert.deepEqual(st.loadPrefs(), Store.PREF_DEFAULTS);
});
