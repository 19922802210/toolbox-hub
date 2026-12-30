'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/core/storage.js');
const { fakeKey } = require('./helpers.js');

function settingsWithKey(key) {
  const s = S.defaultSettings();
  s.providers.push(
    S.normalizeProvider({
      id: 'p1',
      name: '示例接口',
      type: 'openai',
      baseUrl: 'https://api.example.com/v1',
      models: ['m1'],
      key,
      headers: [
        { name: 'X-Title', value: 'demo' },
        { name: 'api-key', value: key + '-header' }
      ]
    })
  );
  return s;
}

function conv(id, updatedAt, extra) {
  return Object.assign(
    {
      id,
      title: '会话 ' + id,
      createdAt: 1,
      updatedAt,
      modelKey: 'demo::demo-fast',
      messages: [
        { id: 'u1', role: 'user', content: '你好', createdAt: 1 },
        { id: 'a1', role: 'assistant', content: '你好！', createdAt: 2, status: 'done' }
      ]
    },
    extra || {}
  );
}

test('默认设置：带版本号、5 个内置预设、没有接口', () => {
  const s = S.defaultSettings();
  assert.equal(s.v, S.SCHEMA_VERSION);
  assert.equal(s.providers.length, 0);
  assert.deepEqual(
    s.presets.map((p) => p.builtin),
    ['general', 'translator', 'coder', 'writer', 'summarizer']
  );
  assert.equal(s.defaults.presetId, 'preset-general');
});

test('迁移：v0（没有版本号的手写数据）规范成当前版本', () => {
  const key = fakeKey('v0');
  const r = S.migrateSettings({
    providers: [{ name: '旧接口', baseURL: 'https://api.example.com/v1', apiKey: key, models: 'a, b，c\nd' }],
    defaultModel: 'p::a',
    title: '我的工作台'
  });
  assert.equal(r.from, 0);
  assert.equal(r.migrated, true);
  assert.equal(r.value.v, S.SCHEMA_VERSION);
  const p = r.value.providers[0];
  assert.equal(p.baseUrl, 'https://api.example.com/v1');
  assert.deepEqual(p.models, ['a', 'b', 'c', 'd']);
  assert.equal(p.key, key, 'v0 的 apiKey 字段被识别');
  assert.equal(p.type, 'openai');
  assert.equal(r.value.defaults.modelKey, 'p::a');
  assert.equal(r.value.ui.title, '我的工作台');
  assert.equal(r.value.presets.length, 5, '缺少预设时补上内置预设');
});

test('迁移：当前版本原样通过；未来版本拒绝；不是对象拒绝', () => {
  const r = S.migrateSettings(S.defaultSettings());
  assert.equal(r.migrated, false);
  assert.throws(
    () => S.migrateSettings({ v: S.SCHEMA_VERSION + 1 }),
    (e) => e.code === 'future'
  );
  assert.throws(
    () => S.migrateSettings('x'),
    (e) => e.code === 'invalid'
  );
  assert.throws(
    () => S.migrateSettings(null),
    (e) => e.code === 'invalid'
  );
});

test('迁移：数值参数被限制在合法范围，非法值变成「默认」', () => {
  const p = S.normalizeProvider({ params: { temperature: 9, top_p: '0.5', max_tokens: 'abc' }, timeoutSec: 99999 });
  assert.deepEqual(p.params, { temperature: 2, topP: 0.5, maxTokens: null });
  assert.equal(p.timeoutSec, 600);
});

test('偏好：坏数据或未来版本回到默认值', () => {
  assert.deepEqual(S.migratePrefs(null), S.defaultPrefs());
  assert.deepEqual(S.migratePrefs({ v: 99, theme: 'dark' }), S.defaultPrefs());
  assert.equal(S.migratePrefs({ theme: 'dark', lang: 'en' }).theme, 'dark');
  assert.equal(S.migratePrefs({ theme: 'neon' }).theme, 'system');
});

test('密钥拆分：设置里不留 Key 和敏感请求头的值，合并后还原', () => {
  const key = fakeKey('split');
  const split = S.splitSecrets(settingsWithKey(key));
  const json = JSON.stringify(split.settings);
  assert.ok(!json.includes(key), '设置里不能有 Key');
  assert.equal(split.settings.providers[0].headers[0].value, 'demo', '普通请求头保留');
  assert.equal(split.settings.providers[0].headers[1].value, '', '敏感请求头的值清空');
  assert.deepEqual(split.secrets.p1, { key, headers: { 'api-key': key + '-header' } });
  const merged = S.mergeSecrets(split.settings, split.secrets);
  assert.equal(merged.providers[0].key, key);
  assert.equal(merged.providers[0].headers[1].value, key + '-header');
});

test('密钥按接口的保存方式分到 localStorage / sessionStorage', () => {
  const parts = S.partitionSecrets({ a: { key: 'k1' }, b: { key: 'k2' } }, [
    { id: 'a', keyPersist: 'local' },
    { id: 'b', keyPersist: 'session' }
  ]);
  assert.deepEqual(parts, { local: { a: { key: 'k1' } }, session: { b: { key: 'k2' } } });
});

test('备份：默认不含 Key（包括敏感请求头）', () => {
  const key = fakeKey('bk');
  const backup = S.buildBackup({
    settings: settingsWithKey(key),
    conversations: [conv('c1', 5)],
    compares: [],
    appVersion: '0.1.0',
    now: 0
  });
  const json = JSON.stringify(backup);
  assert.equal(backup.kind, S.BACKUP_KIND);
  assert.equal(backup.schemaVersion, S.SCHEMA_VERSION);
  assert.equal(backup.includesKeys, false);
  assert.equal(backup.data.secrets, undefined);
  assert.ok(!json.includes(key), '默认备份里不能出现 Key 原文');
  assert.equal(backup.exportedAt, '1970-01-01T00:00:00.000Z');
});

test('备份：选择包含 Key 时放在 data.secrets，导入后能还原', () => {
  const key = fakeKey('inc');
  const backup = S.buildBackup({ settings: settingsWithKey(key), conversations: [], compares: [], includeKeys: true });
  assert.equal(backup.includesKeys, true);
  assert.equal(backup.data.secrets.p1.key, key);
  const v = S.validateBackup(JSON.parse(JSON.stringify(backup)));
  assert.ok(v.ok);
  assert.equal(v.summary.includesKeys, true);
  assert.equal(v.data.secrets.p1.key, key);
  assert.ok(!JSON.stringify(v.data.settings).includes(key));
});

test('备份校验：结构、类型、版本不对时拒绝，且不返回数据', () => {
  const bad = [
    [null, 'notObject'],
    [[], 'notObject'],
    [{ kind: 'other' }, 'notBackup'],
    [{ kind: S.CONFIG_KIND }, 'isConfigFile'],
    [{ kind: S.BACKUP_KIND, schemaVersion: 'x', data: {} }, 'badVersion'],
    [{ kind: S.BACKUP_KIND, schemaVersion: 99, data: {} }, 'futureVersion'],
    [{ kind: S.BACKUP_KIND, schemaVersion: 1 }, 'noData'],
    [{ kind: S.BACKUP_KIND, schemaVersion: 1, data: { settings: 'x' } }, 'badSettings'],
    [{ kind: S.BACKUP_KIND, schemaVersion: 1, data: { conversations: {} } }, 'badConversations'],
    [{ kind: S.BACKUP_KIND, schemaVersion: 1, data: { compares: 'x' } }, 'badCompares']
  ];
  bad.forEach(([obj, code]) => {
    const r = S.validateBackup(obj);
    assert.equal(r.ok, false, code);
    assert.equal(r.errors[0], code);
    assert.equal(r.data, undefined);
  });
});

test('备份校验：跳过格式不对的记录并给出提示；不含 Key 的备份里夹带的 Key 被忽略', () => {
  const key = fakeKey('sneak');
  const obj = {
    kind: S.BACKUP_KIND,
    schemaVersion: 1,
    includesKeys: false,
    data: {
      settings: { v: 1, providers: [{ id: 'p1', name: 'x', baseUrl: 'https://api.example.com', key }] },
      secrets: { p1: { key } },
      conversations: [conv('c1', 1), { id: 3 }, 'bad', { id: 'c2', messages: 'x' }],
      compares: [{ id: 'k1', columns: [] }]
    }
  };
  const r = S.validateBackup(obj);
  assert.ok(r.ok);
  assert.equal(r.summary.conversations, 1);
  assert.equal(r.summary.compares, 0);
  assert.deepEqual(r.warnings.sort(), ['ignoredSecrets', 'skippedCompares:1', 'skippedConversations:3']);
  assert.ok(!JSON.stringify(r.data).includes(key));
});

test('会话规范化：生成中被关闭的消息标记为已中断；未知角色丢弃', () => {
  const r = S.normalizeConversation({
    id: 'c1',
    messages: [
      { role: 'user', content: 'q' },
      { role: 'assistant', content: '一半', status: 'streaming' },
      { role: 'system', content: '不应保留' }
    ]
  });
  assert.ok(r.ok);
  assert.equal(r.value.messages.length, 2);
  assert.equal(r.value.messages[1].status, 'stopped');
  assert.equal(r.value.messages[1].interrupted, true);
  assert.equal(S.normalizeConversation({ messages: [] }).ok, false);
});

test('对比规范化：最多 4 栏，只能有一个最佳，评分限制在 0~5', () => {
  const cols = Array.from({ length: 6 }, (_, i) => ({
    id: 'c' + i,
    modelKey: 'demo::demo-fast',
    best: true,
    rating: 9,
    messages: []
  }));
  const r = S.normalizeCompare({ id: 'k', columns: cols });
  assert.ok(r.ok);
  assert.equal(r.value.columns.length, 4);
  assert.equal(r.value.columns.filter((c) => c.best).length, 1);
  assert.equal(r.value.columns[0].rating, 5);
});

test('合并导入：按 ID 合并、保留更新时间较晚的版本、备份不含 Key 时保留本机 Key', () => {
  const key = fakeKey('keep');
  const cur = settingsWithKey(key);
  const split = S.splitSecrets(cur);
  const current = {
    settings: split.settings,
    secrets: split.secrets,
    conversations: [conv('a', 10), conv('b', 10)],
    compares: [],
    prefs: S.defaultPrefs()
  };
  const incoming = {
    settings: S.splitSecrets(settingsWithKey('')).settings,
    secrets: {},
    conversations: [conv('a', 5, { title: '旧的' }), conv('b', 20, { title: '新的' }), conv('c', 1)],
    compares: [],
    prefs: Object.assign(S.defaultPrefs(), { theme: 'dark' })
  };
  incoming.settings.providers[0].name = '改过的名字';
  const m = S.mergeImport(current, incoming, 'merge');
  const byId = Object.fromEntries(m.conversations.map((c) => [c.id, c]));
  assert.equal(byId.a.title, '会话 a', '本机更新的版本保留');
  assert.equal(byId.b.title, '新的', '备份更新的版本覆盖');
  assert.ok(byId.c);
  assert.deepEqual(m.stats, { conversationsAdded: 1, conversationsUpdated: 1, comparesAdded: 0, comparesUpdated: 0 });
  assert.equal(m.settings.providers[0].name, '改过的名字');
  assert.equal(m.secrets.p1.key, key, '备份不含 Key 时保留本机的 Key');
  assert.equal(m.prefs.theme, 'system', '合并时不改本机偏好');
  const r = S.mergeImport(current, incoming, 'replace');
  assert.equal(r.conversations.length, 3);
  assert.equal(r.prefs.theme, 'dark');
  assert.equal(r.secrets.p1.key, key);
});

test('合并导入：只把新增和被更新的记录交给存储写入，比本机旧的备份记录不写（回归：刷新后不会变回旧版本）', () => {
  const current = {
    settings: S.defaultSettings(),
    secrets: {},
    conversations: [conv('a', 10), conv('b', 10)],
    compares: [{ id: 'x', updatedAt: 50, columns: [] }],
    prefs: S.defaultPrefs()
  };
  const incoming = {
    settings: S.defaultSettings(),
    secrets: {},
    conversations: [conv('a', 5, { title: '旧的' }), conv('b', 20, { title: '新的' }), conv('c', 1)],
    compares: [
      { id: 'x', updatedAt: 40, columns: [] },
      { id: 'y', updatedAt: 1, columns: [] }
    ],
    prefs: S.defaultPrefs()
  };
  const m = S.mergeImport(current, incoming, 'merge');
  assert.deepEqual(
    m.changed.conversations.map((c) => c.id + ':' + c.title),
    ['b:新的', 'c:会话 c'],
    '会话 a 在本机更新，不能出现在待写入列表里'
  );
  assert.deepEqual(
    m.changed.compares.map((c) => c.id),
    ['y'],
    '对比 x 在本机更新，不写入'
  );
  const r = S.mergeImport(current, incoming, 'replace');
  assert.equal(r.changed.conversations.length, 3, '覆盖时全部写入');
  assert.equal(r.changed.compares.length, 2);
});

test('读到来自更新版本（v 大于当前）的会话 / 对比记录：跳过，不当作当前版本改写', () => {
  const future = S.SCHEMA_VERSION + 1;
  const c = S.normalizeConversation({ v: future, id: 'f1', messages: [] });
  assert.equal(c.ok, false);
  assert.equal(c.error, 'future');
  const k = S.normalizeCompare({ v: future, id: 'f2', columns: [{ modelKey: 'demo::demo-fast', messages: [] }] });
  assert.equal(k.ok, false);
  assert.equal(k.error, 'future');
  assert.equal(S.normalizeConversation({ v: S.SCHEMA_VERSION, id: 'ok', messages: [] }).ok, true);
  assert.equal(S.normalizeConversation({ id: 'v0', messages: [] }).ok, true, '没有版本号（v0）的记录照常迁移');
  // 备份里夹带的未来版本记录同样被跳过并计数
  const v = S.validateBackup({
    kind: S.BACKUP_KIND,
    schemaVersion: S.SCHEMA_VERSION,
    data: {
      conversations: [
        { v: future, id: 'f1', messages: [] },
        { id: 'ok', messages: [] }
      ]
    }
  });
  assert.equal(v.ok, true);
  assert.equal(v.summary.conversations, 1);
  assert.ok(v.warnings.includes('skippedConversations:1'));
});

test('配置文件：占位 Key 当作没填，接口生成新 ID，敏感请求头的占位值被去掉', () => {
  const realLooking = fakeKey('cfg');
  const r = S.parseConfigFile({
    kind: S.CONFIG_KIND,
    version: 1,
    providers: [
      { id: 'fixed', name: 'A', baseUrl: 'https://api.example.com/v1', key: 'your-api-key-here', models: ['m'] },
      {
        name: 'B',
        baseUrl: 'https://api.example.com/v1',
        key: realLooking,
        headers: { 'api-key': '<your key>', 'X-Title': 'demo' }
      },
      { name: 'C', key: 'sk-...' }
    ],
    presets: [{ name: '我的预设', content: '内容', builtin: 'general' }, { name: '' }],
    ui: { title: '团队工作台' },
    defaults: { contextLimit: 8 }
  });
  assert.ok(r.ok);
  assert.equal(r.providers.length, 3);
  assert.equal(r.providers[0].key, undefined);
  assert.notEqual(r.providers[0].id, 'fixed');
  assert.equal(r.providers[1].key, realLooking);
  assert.deepEqual(r.providers[1].headers, [{ name: 'X-Title', value: 'demo' }]);
  assert.equal(r.providers[2].key, undefined);
  assert.equal(r.presets.length, 1);
  assert.equal(r.presets[0].builtin, '');
  assert.equal(r.ui.title, '团队工作台');
  assert.equal(r.defaults.contextLimit, 8);
  ['your-key', '<key>', 'xxxx', 'placeholder', 'changeme', '', 'sk-xxxx', '填写你的 Key'].forEach((k) =>
    assert.ok(S.isPlaceholderKey(k), k)
  );
  assert.ok(!S.isPlaceholderKey(realLooking));
});

test('配置文件：拒绝备份文件、别的文件、未来版本、空文件', () => {
  assert.equal(S.parseConfigFile({ kind: S.BACKUP_KIND }).errors[0], 'isBackup');
  assert.equal(S.parseConfigFile({ kind: 'x' }).errors[0], 'notConfig');
  assert.equal(S.parseConfigFile({ version: 9, providers: [] }).errors[0], 'futureVersion');
  assert.equal(S.parseConfigFile({}).errors[0], 'nothingToImport');
  assert.equal(S.parseConfigFile(3).errors[0], 'notObject');
});

test('导出配置文件：不含 Key、敏感请求头、ID；能被重新导入', () => {
  const key = fakeKey('cfgx');
  const cfg = S.buildConfigExport(settingsWithKey(key));
  const json = JSON.stringify(cfg);
  assert.ok(!json.includes(key));
  assert.ok(!json.includes('"id"'));
  assert.deepEqual(cfg.providers[0].headers, [{ name: 'X-Title', value: 'demo' }]);
  assert.equal(cfg.presets.length, 0, '内置预设不导出');
  const again = S.parseConfigFile(JSON.parse(json));
  assert.ok(again.ok);
  assert.equal(again.providers[0].baseUrl, 'https://api.example.com/v1');
});

test('仓库里的 config.example.json 能被导入且不含真实 Key', () => {
  const example = require('../config.example.json');
  const r = S.parseConfigFile(example);
  assert.ok(r.ok);
  assert.ok(r.providers.length >= 1);
  r.providers.forEach((p) => assert.equal(p.key, undefined, p.name + ' 的 Key 应该是占位符'));
});
