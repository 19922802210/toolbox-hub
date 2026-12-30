'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../js/core/kb-migrate.js');
const U = require('../js/core/kb-util.js');

/** 模拟 IDBDatabase：记录建了哪些仓库和索引。 */
function fakeDb(existing) {
  const stores = new Map((existing || []).map((n) => [n, { indexes: [] }]));
  return {
    stores,
    objectStoreNames: { contains: (n) => stores.has(n) },
    createObjectStore(name, opts) {
      if (stores.has(name)) throw new Error('仓库已存在：' + name);
      const s = { opts, indexes: [] };
      stores.set(name, s);
      return { createIndex: (idx, keyPath) => s.indexes.push([idx, keyPath]) };
    }
  };
}

test('数据库升级：从 0 升到当前版本，建出全部仓库和索引', () => {
  const db = fakeDb();
  assert.deepEqual(M.runUpgrade(db, 0, M.DB_VERSION), [1]);
  assert.deepEqual([...db.stores.keys()].sort(), [...M.STORES].sort());
  assert.deepEqual(db.stores.get('notes').opts, { keyPath: 'id' });
  assert.deepEqual(db.stores.get('history').indexes, [['noteId', 'noteId']]);
  assert.deepEqual(db.stores.get('folders').opts, { keyPath: 'path' });
});

test('数据库升级：已有部分仓库时不重复创建；不能降级；缺少步骤报错', () => {
  const db = fakeDb(['notes', 'meta']);
  M.runUpgrade(db, 0, 1);
  assert.equal(db.stores.size, M.STORES.length);
  assert.deepEqual(db.stores.get('notes').indexes, []);
  assert.deepEqual(M.runUpgrade(fakeDb(), 1, 1), []);
  assert.throws(() => M.runUpgrade(fakeDb(), 2, 1), /降级/);
  assert.throws(() => M.runUpgrade(fakeDb(), 0, 99), /缺少数据库迁移步骤/);
});

test('normalizeNote：补齐字段、修正类型、保留未知字段', () => {
  const n = M.normalizeNote(
    { title: '  标题 ', body: 'a\r\nb', created: '2026-01-02', pinned: 'true', folder: '/a//b/', extra: 1 },
    1000
  );
  assert.ok(n.id.startsWith('n_'));
  assert.equal(n.title, '标题');
  assert.equal(n.body, 'a\nb');
  assert.equal(n.created, new Date(2026, 0, 2).getTime());
  assert.equal(n.updated, n.created);
  assert.equal(n.pinned, true);
  assert.equal(n.starred, false);
  assert.equal(n.deleted, 0);
  assert.equal(n.folder, 'a/b');
  assert.equal(n.extra, 1);
  assert.equal(M.normalizeNote(null), null);
  assert.equal(M.normalizeNote([1]), null);
  assert.equal(M.normalizeNote({ title: '', body: 5 }).title, 'Untitled');
  assert.equal(M.normalizeNote({ body: 5 }).body, '5');
});

test('界面偏好：损坏的 JSON 标记为 corrupt（不覆盖），非法字段回落默认值', () => {
  assert.equal(M.loadPrefs('{坏的').corrupt, true);
  assert.deepEqual(M.loadPrefs('{坏的').prefs, M.migratePrefs(null));
  assert.equal(M.loadPrefs(null).corrupt, false);
  const p = M.loadPrefs(
    JSON.stringify({
      lang: 'en',
      theme: 'purple',
      fontSize: 99,
      viewMode: 'edit',
      graph: { repulsion: 500, gravity: 9 },
      unknown: 1
    })
  ).prefs;
  assert.equal(p.lang, 'en');
  assert.equal(p.theme, 'system');
  assert.equal(p.fontSize, 15);
  assert.equal(p.viewMode, 'edit');
  assert.equal(p.graph.repulsion, 500);
  assert.equal(p.graph.gravity, M.DEFAULT_PREFS.graph.gravity);
  assert.equal(p.unknown, undefined);
  assert.equal(p.v, M.PREFS_VERSION);
  assert.equal(M.migratePrefs([]).lang, 'zh-CN');
});

test('知识库设置：类型校验与长度限制', () => {
  const s = M.normalizeSettings({
    kbName: 'x'.repeat(100),
    dailyFolder: '/每日//',
    dailyFormat: '',
    exportFrontMatter: 'yes'
  });
  assert.equal(s.kbName.length, 60);
  assert.equal(s.dailyFolder, '每日');
  assert.equal(s.dailyFormat, 'YYYY-MM-DD');
  assert.equal(s.exportFrontMatter, true);
  assert.deepEqual(M.normalizeSettings(null), M.DEFAULT_SETTINGS);
});

function backup(extra) {
  return Object.assign(
    M.buildBackup({
      notes: [{ id: 'n1', title: '甲', body: '内容', created: 1, updated: 2 }],
      folders: [{ path: '规程', created: 1 }],
      attachments: [
        {
          id: 'a1',
          name: 'x.png',
          type: 'image/png',
          size: 3,
          created: 1,
          data: U.bytesToBase64(new Uint8Array([1, 2, 3]))
        }
      ],
      history: [{ id: 'h1', noteId: 'n1', time: 1, title: '甲', body: '旧', reason: 'edit' }],
      settings: { kbName: '示例' },
      now: 0
    }),
    extra || {}
  );
}

test('备份校验：合法备份通过并规范化', () => {
  const r = M.validateBackup(JSON.parse(JSON.stringify(backup())));
  assert.equal(r.ok, true);
  assert.equal(r.data.notes[0].pinned, false);
  assert.equal(r.data.attachments[0].data, 'AQID');
  assert.equal(r.data.history[0].size, 1);
  assert.equal(r.data.settings.kbName, '示例');
});

test('备份校验：结构错误、版本过新、重复 ID、坏附件都拒绝', () => {
  assert.deepEqual(M.validateBackup(null).errors, ['notObject']);
  assert.deepEqual(M.validateBackup({ app: 'other' }).errors, ['notBackup']);
  assert.deepEqual(M.validateBackup(backup({ version: 2 })).errors, ['tooNew']);
  assert.deepEqual(M.validateBackup(backup({ version: '1' })).errors, ['badVersion']);
  assert.deepEqual(M.validateBackup(backup({ notes: 'x' })).errors, ['notesNotArray']);
  const dup = backup();
  dup.notes.push({ id: 'n1', title: '乙', body: '' });
  assert.deepEqual(M.validateBackup(dup).errors, ['dupId:1']);
  const bad = backup();
  bad.notes.push({ id: 'n2', title: 5, body: '' });
  bad.attachments.push({ id: 'a2', data: '非法 base64!' });
  bad.history.push({ id: 'h2' });
  assert.deepEqual(M.validateBackup(bad).errors, ['badNote:1', 'badAttachment:1', 'badHistory:1']);
  assert.throws(() => M.migrateBackup({ version: 7 }), /不支持/);
});
