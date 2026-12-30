'use strict';
// 存储：首次启动、读回、损坏数据保护、写入失败降级、无存储、v1 迁移、多标签页并发、偏好
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../js/data.js');
const { createStore, KEY, PREFS_KEY, LEGACY_KEY } = require('../js/store.js');

/** 假的 localStorage；full=true 时写入抛错（模拟空间已满） */
function fakeStorage(init) {
  const m = Object.assign({}, init);
  return {
    m,
    full: false,
    getItem: (k) => (k in m ? m[k] : null),
    setItem(k, v) {
      if (this.full) throw new Error('QuotaExceededError');
      m[k] = String(v);
    },
    removeItem: (k) => delete m[k]
  };
}

test('首次启动为空白数据，修改后写入并记录修改时间与版本号', () => {
  const st = fakeStorage();
  let t = 1000;
  const s = createStore(st, { now: () => t });
  assert.equal(s.get().staff.length, 0);
  assert.equal(s.get().meta.setupDone, false);
  assert.equal(st.m[KEY], undefined); // 没改动之前不写
  const r = s.update((d) => d.staff.push({ id: 's1', name: '张三' }));
  assert.deepEqual(r, { ok: true, synced: false });
  const saved = JSON.parse(st.m[KEY]);
  assert.equal(saved.staff[0].name, '张三');
  assert.equal(saved.version, D.DATA_VERSION);
  assert.equal(saved.meta.rev, 1);
  assert.equal(s.get().meta.lastChangeAt, 1000);
  assert.equal(s.needReminder(), true);
  t = 2000;
  s.markBackedUp();
  assert.equal(s.needReminder(), false);
  assert.ok(s.usage() > 100);
});

test('重新创建可以读回', () => {
  const st = fakeStorage();
  createStore(st).update((d) => d.staff.push({ id: 's1', name: '李四' }));
  assert.equal(createStore(st).get().staff[0].name, '李四');
});

test('损坏数据：不覆盖原文、进入内存模式、提供原文下载', () => {
  const st = fakeStorage({ [KEY]: '{坏的' });
  const s = createStore(st);
  assert.equal(s.state().mode, 'memory');
  assert.equal(s.state().reason, 'corrupt');
  assert.equal(s.state().corruptRaw, '{坏的');
  s.update((d) => d.staff.push({ id: 'x', name: '李四' }));
  assert.equal(st.m[KEY], '{坏的'); // 原文还在
  // 结构不对（JSON 合法但校验不过）也一样
  const st2 = fakeStorage({ [KEY]: JSON.stringify({ version: 2, staff: 'x' }) });
  const s2 = createStore(st2);
  assert.equal(s2.state().reason, 'corrupt');
  assert.equal(s2.state().detail.key, 'err.backup.field');
  // 导入合法备份后恢复正常写盘
  s2.replaceAll(D.demoData('2026-12', 'zh-CN', 'mall-security', '2026-12-30', 1));
  assert.equal(s2.state().mode, 'local');
  assert.equal(JSON.parse(st2.m[KEY]).staff.length, 6);
});

test('写入失败（空间满）降级为内存模式，数据仍在内存里', () => {
  const st = fakeStorage();
  const s = createStore(st);
  st.full = true;
  const r = s.update((d) => d.staff.push({ id: 'x', name: '李四' }));
  assert.equal(r.ok, false);
  assert.equal(s.state().mode, 'memory');
  assert.equal(s.state().reason, 'writeFailed');
  assert.equal(s.get().staff.length, 1);
});

test('没有可用存储（隐私模式等）：内存模式', () => {
  const s = createStore(null);
  assert.equal(s.state().mode, 'memory');
  assert.equal(s.state().reason, 'unavailable');
  assert.equal(s.update((d) => d.staff.push({ id: 'x', name: '张三' })).ok, true);
  assert.equal(s.hasLegacy(), false);
});

test('读取存储抛错：内存模式', () => {
  const st = {
    getItem() {
      throw new Error('SecurityError');
    },
    setItem() {}
  };
  assert.equal(createStore(st).state().reason, 'readFailed');
});

test('上一版数据迁移：写入新键、保留旧键、主题偏好搬到新位置', () => {
  const v1 = {
    version: 1,
    staff: [{ id: 's1', name: '张三' }],
    shiftTypes: [{ id: 'sw', name: '白班', color: '#f6c343', kind: 'work' }],
    schedule: { '2026-12': { s1: { 1: 'sw' } } },
    adjustments: {},
    boxes: [{ id: 'b1', code: 'DA-1', name: '合同', status: '借出', borrower: '张三', borrowDate: '2026-12-01' }],
    inspection: { points: [], slots: [], records: {} },
    meta: { theme: 'dark', lastChangeAt: 1 }
  };
  const st = fakeStorage({ [LEGACY_KEY]: JSON.stringify(v1) });
  const s = createStore(st);
  assert.equal(s.state().mode, 'local');
  assert.equal(s.state().migratedFrom, 1);
  assert.equal(s.get().boxes[0].status, 'out');
  assert.equal(JSON.parse(st.m[KEY]).version, 2);
  assert.ok(st.m[LEGACY_KEY]); // 旧数据保留，可手动清理
  assert.equal(JSON.parse(st.m[PREFS_KEY]).theme, 'dark');
  assert.equal(s.hasLegacy(), true);
  assert.equal(s.removeLegacy(), true);
  assert.equal(s.hasLegacy(), false);
  // 再次打开读新键，不再迁移
  assert.equal(createStore(st).state().migratedFrom, null);
});

test('回归：两个标签页同时编辑不再整份覆盖对方的修改', () => {
  const st = fakeStorage();
  const a = createStore(st);
  a.update((d) => {
    d.staff.push({ id: 's1', name: '张三' });
    d.schedule['2026-12'] = { s1: {} };
  });
  const b = createStore(st); // 第二个标签页：此时读到的是同一份数据
  a.update((d) => (d.schedule['2026-12'].s1['1'] = 'sw')); // 标签页 A 改 1 日
  const r = b.update((d) => (d.schedule['2026-12'].s1['2'] = 'sn')); // 标签页 B（手里是旧数据）改 2 日
  assert.equal(r.synced, true);
  const saved = JSON.parse(st.m[KEY]).schedule['2026-12'].s1;
  assert.deepEqual(saved, { 1: 'sw', 2: 'sn' }); // 两边的修改都在
  // 同一格：以后写入的为准，其他格子不受影响
  a.update((d) => (d.schedule['2026-12'].s1['1'] = 'sr'));
  b.update((d) => (d.schedule['2026-12'].s1['1'] = 'sl'));
  assert.deepEqual(JSON.parse(st.m[KEY]).schedule['2026-12'].s1, { 1: 'sl', 2: 'sn' });
  // 点击循环这类「根据当前值算新值」的修改，用的是同步后的最新值
  a.update((d) => {
    const cur = d.schedule['2026-12'].s1['1'];
    d.schedule['2026-12'].s1['1'] = cur === 'sl' ? 'sw' : 'wrong';
  });
  assert.equal(JSON.parse(st.m[KEY]).schedule['2026-12'].s1['1'], 'sw');
});

test('浏览器 storage 事件：只处理本模块的键，同步后通知界面', () => {
  const st = fakeStorage();
  const a = createStore(st);
  const b = createStore(st);
  const events = [];
  b.subscribe((type) => events.push(type));
  a.update((d) => d.staff.push({ id: 's9', name: '王五' }));
  assert.equal(b.handleStorageEvent({ key: 'other-module:data' }), false);
  assert.equal(b.handleStorageEvent({ key: KEY }), true);
  assert.equal(b.get().staff[0].name, '王五');
  assert.deepEqual(events, ['external']);
  assert.equal(b.handleStorageEvent({ key: KEY }), false); // 没有新变化
});

test('整体替换、清空（可保留设置）、订阅通知', () => {
  const st = fakeStorage();
  const s = createStore(st);
  let n = 0;
  const off = s.subscribe(() => n++);
  s.replaceAll(D.demoData('2026-12', 'zh-CN', 'office-building', '2026-12-30', 1));
  assert.equal(s.get().staff.length, 6);
  s.get().settings.orgName = '示例物业';
  s.clearAll(true);
  assert.equal(s.get().staff.length, 0);
  assert.equal(s.get().boxes.length, 0);
  assert.equal(s.get().settings.orgName, '示例物业');
  assert.equal(s.get().shiftTypes[0].id, 'se');
  assert.equal(s.get().meta.setupDone, true);
  s.clearAll(false);
  assert.equal(s.get().settings.preset, 'mall-security');
  off();
  s.update(() => {});
  assert.equal(n, 3);
});

test('界面偏好（主题、语言）单独保存，非法值忽略', () => {
  const st = fakeStorage();
  const s = createStore(st, { lang: 'en' });
  assert.deepEqual(s.prefs(), { theme: 'auto', lang: 'en' });
  s.setPrefs({ theme: 'dark', lang: 'zh-CN' });
  s.setPrefs({ theme: 'purple', lang: 'fr' });
  assert.deepEqual(JSON.parse(st.m[PREFS_KEY]), { theme: 'dark', lang: 'zh-CN' });
  assert.deepEqual(createStore(st).prefs(), { theme: 'dark', lang: 'zh-CN' });
  const st2 = fakeStorage({ [PREFS_KEY]: '{坏' });
  assert.equal(createStore(st2).prefs().theme, 'auto'); // 偏好坏了不影响数据
});
