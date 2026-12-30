// 综合工具箱 · 个性化设置（常用、称呼、模板包）与数据备份兼容（倒数日、旧备份、开源模板的备份）
const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const prefs = require('../utils/prefs');
const backup = require('../utils/backup');
const B = require('../pages/backup/logic');
const home = require('../pages/home/logic');
const countdown = require('../pages/tools/countdown/logic');

test('读取：旧设置没有这三项时用默认值（只开通用办公包、默认常用、无称呼）', () => {
  const { storage } = memory();
  const p = prefs.read(storage.getSettings());
  assert.deepStrictEqual(p.packs, []);
  assert.deepStrictEqual(p.enabled, ['general']);
  assert.deepStrictEqual(p.pins, prefs.DEFAULT_PINS);
  assert.strictEqual(p.pins.length, 7, '默认 7 个，留一个位置给「添加」');
  assert.strictEqual(p.nickname, '');
  assert.deepStrictEqual(prefs.read(null).enabled, ['general']);
  // 默认常用里的每一项都认识
  prefs.DEFAULT_PINS.forEach((k) => assert.ok(prefs.pinItem(k), k));
});

test('常用：规整（去重、去掉不认识的、最多 8 个）、空数组表示用户全部移除', () => {
  assert.deepStrictEqual(prefs.normalizePins([]), []);
  assert.deepStrictEqual(prefs.normalizePins(['tool:rmb', 'tool:rmb', 'tool:nope', 'copy:nope', 42, 'copy:safety']), [
    'tool:rmb',
    'copy:safety'
  ]);
  const ten = ['rmb', 'loan', 'countdown', 'diff', 'radix', 'color', 'regex', 'random', 'json', 'url'].map(
    (x) => 'tool:' + x
  );
  assert.strictEqual(prefs.normalizePins(ten).length, 8);
  const item = prefs.pinItem('copy:safety');
  assert.deepStrictEqual([item.kind, item.pack, item.path], ['copy', 'property', '/pages/copy/editor/index?id=safety']);
  assert.strictEqual(prefs.pinItem('tool:rmb').path, '/pages/tools/rmb/index');
  assert.strictEqual(prefs.pinItem('bad'), null);
});

test('常用：添加（重复、满 8 个、不认识）、移除、上移下移（到头不动）', () => {
  let pins = ['tool:rmb', 'tool:loan'];
  assert.strictEqual(prefs.addPin(pins, 'tool:rmb').ok, false);
  assert.strictEqual(prefs.addPin(pins, 'tool:zzz').ok, false);
  pins = prefs.addPin(pins, 'copy:weekly').pins;
  assert.deepStrictEqual(pins, ['tool:rmb', 'tool:loan', 'copy:weekly']);
  assert.deepStrictEqual(prefs.movePin(pins, 'copy:weekly', -1).pins, ['tool:rmb', 'copy:weekly', 'tool:loan']);
  assert.strictEqual(prefs.movePin(pins, 'tool:rmb', -1).moved, false);
  assert.strictEqual(prefs.movePin(pins, 'copy:weekly', 1).moved, false);
  assert.deepStrictEqual(prefs.removePin(pins, 'tool:loan').pins, ['tool:rmb', 'copy:weekly']);
  const full = ['rmb', 'loan', 'countdown', 'diff', 'radix', 'color', 'regex', 'random'].map((x) => 'tool:' + x);
  const over = prefs.addPin(full, 'tool:json');
  assert.strictEqual(over.ok, false);
  assert.match(over.message, /8/);
});

test('称呼：去换行和首尾空格，最多 12 个字；超长时保存前提示', () => {
  assert.strictEqual(prefs.normalizeNickname('  张三\n'), '张三');
  assert.strictEqual(prefs.normalizeNickname(123), '');
  assert.strictEqual(prefs.normalizeNickname('一二三四五六七八九十一二三四'), '一二三四五六七八九十一二');
  assert.deepStrictEqual(prefs.checkNickname(' 李四 '), { ok: true, value: '李四' });
  assert.deepStrictEqual(prefs.checkNickname(''), { ok: true, value: '' });
  assert.strictEqual(prefs.checkNickname('一二三四五六七八九十一二三').ok, false);
  assert.strictEqual(prefs.checkNickname('😀'.repeat(12)).ok, true, '表情按 1 个字算');
});

test('首页问候与常用宫格：有称呼时「早上好，张三」；所在包关闭的模板暂不显示', () => {
  const at8 = new Date(2026, 11, 30, 8, 0, 0);
  assert.strictEqual(home.greetingInfo(at8).greeting, '早上好');
  assert.strictEqual(home.greetingInfo(at8, '张三').greeting, '早上好，张三');
  assert.strictEqual(home.greetingInfo(at8, '   ').greeting, '早上好');
  const pins = ['tool:rmb', 'copy:safety', 'copy:weekly'];
  assert.deepStrictEqual(
    home.pinRows(pins, ['general']).map((x) => x.key),
    ['tool:rmb', 'copy:weekly']
  );
  assert.deepStrictEqual(
    home.pinRows(pins, ['general', 'property']).map((x) => x.name),
    ['人民币大写', '安全检查报告', '工作周报']
  );
  const cards = home.countdownCards(
    {
      v: 1,
      items: [
        { id: 'cd_1', title: '示例公司周年庆', date: '2027-01-11', repeat: 'yearly', pinned: true },
        { id: 'cd_2', title: '没置顶', date: '2027-01-12', repeat: 'none', pinned: false }
      ]
    },
    new Date(2026, 11, 30, 9)
  );
  assert.deepStrictEqual(cards, [{ id: 'cd_1', title: '示例公司周年庆', kind: 'future', label: '还有', days: 12 }]);
  assert.deepStrictEqual(home.countdownCards(null), []);
});

test('设置校验：缺少字段合法；类型不对报错', () => {
  assert.deepStrictEqual(prefs.validateSettings({}), []);
  assert.deepStrictEqual(prefs.validateSettings({ packs: ['property'], pins: ['tool:rmb'], nickname: '张三' }), []);
  assert.strictEqual(prefs.validateSettings({ packs: 'property' }).length, 1);
  assert.strictEqual(prefs.validateSettings({ pins: [1, 2] }).length, 1);
  assert.strictEqual(prefs.validateSettings({ nickname: ['x'] }).length, 1);
  assert.strictEqual(prefs.validateSettings({ pins: new Array(51).fill('tool:rmb') }).length, 1);
});

function seeded() {
  const ctx = memory();
  ctx.storage.patchSettings({ packs: ['property'], pins: ['tool:rmb', 'copy:safety'], nickname: '张三' });
  ctx.storage.set(countdown.STORE_KEY, {
    v: 1,
    items: [
      {
        id: 'cd_1',
        title: '示例公司周年庆',
        date: '2027-01-11',
        repeat: 'yearly',
        pinned: true,
        createdAt: 1,
        updatedAt: 1
      }
    ]
  });
  ctx.storage.addFav({ type: 'copy', content: '示例公司通知' });
  return ctx;
}

test('备份往返：模板包、常用、称呼、倒数日都在备份里，导入后一致；摘要多一行倒数日', () => {
  const src = seeded();
  const out = B.buildExport(src.storage, { appVersion: '0.1.0', now: 1700000000000 });
  const data = JSON.parse(out.text);
  assert.strictEqual(data.app, 'miniapp-toolbox');
  assert.deepStrictEqual(data.data.settings.packs, ['property']);
  assert.deepStrictEqual(data.data.settings.pins, ['tool:rmb', 'copy:safety']);
  assert.strictEqual(data.data.settings.nickname, '张三');
  assert.strictEqual(data.data.countdowns.items.length, 1);
  const parsed = B.parseImport(out.text);
  assert.ok(parsed.ok);
  assert.strictEqual(parsed.summary.countdowns, 1);
  assert.ok(B.summaryLines(parsed.summary).includes('倒数日 1 条'));
  const dst = memory();
  assert.ok(B.runImport(dst.storage, parsed.backup).ok);
  const p = prefs.read(dst.storage.getSettings());
  assert.deepStrictEqual([p.packs, p.pins, p.nickname], [['property'], ['tool:rmb', 'copy:safety'], '张三']);
  assert.deepStrictEqual(dst.storage.get(countdown.STORE_KEY, null), data.data.countdowns);
});

test('旧备份（没有这些字段）和开源模板 cloudbase-miniapp-ai-starter 的备份都能导入，按默认处理', () => {
  const src = seeded();
  const old = JSON.parse(B.buildExport(src.storage).text);
  delete old.data.countdowns;
  delete old.data.settings.packs;
  delete old.data.settings.pins;
  delete old.data.settings.nickname;
  old.app = 'cloudbase-miniapp-ai-starter';
  const parsed = B.parseImport(JSON.stringify(old));
  assert.ok(parsed.ok, parsed.error);
  assert.strictEqual(parsed.summary.countdowns, 0);
  assert.strictEqual(B.summaryLines(parsed.summary).length, 4, '没有倒数日时不多一行');
  // 导入是覆盖：目标里原有的倒数日和个性化设置被清掉，回到默认
  const dst = seeded();
  assert.ok(B.runImport(dst.storage, parsed.backup).ok);
  const p = prefs.read(dst.storage.getSettings());
  assert.deepStrictEqual([p.packs, p.pins, p.nickname], [[], prefs.DEFAULT_PINS, '']);
  assert.strictEqual(dst.storage.get(countdown.STORE_KEY, null), null);
  // 别的应用的备份仍然拒绝
  old.app = 'other-app';
  assert.strictEqual(B.parseImport(JSON.stringify(old)).ok, false);
});

test('导入前校验：模板包、常用、称呼、倒数日格式不对时拒绝，现有数据不变', () => {
  const src = seeded();
  const good = JSON.parse(B.buildExport(src.storage).text);
  const dst = seeded();
  const snapshot = JSON.stringify(
    dst.storage
      .allKeys()
      .sort()
      .map((k) => [k, dst.storage.get(k, null)])
  );
  const variants = [
    (d) => (d.settings.packs = 'property'),
    (d) => (d.settings.pins = [{ key: 'tool:rmb' }]),
    (d) => (d.settings.nickname = { name: '张三' }),
    (d) => (d.countdowns = { v: 9, items: [] }),
    (d) => (d.countdowns = { v: 1, items: [{ id: 'x', title: '', date: '2027-01-01' }] })
  ];
  variants.forEach((mutate, i) => {
    const bad = JSON.parse(JSON.stringify(good));
    mutate(bad.data);
    const r = B.parseImport(JSON.stringify(bad));
    assert.strictEqual(r.ok, false, '第 ' + (i + 1) + ' 种');
    assert.ok(r.error);
    assert.strictEqual(backup.applyBackup(dst.storage, bad).ok, false);
  });
  assert.strictEqual(
    JSON.stringify(
      dst.storage
        .allKeys()
        .sort()
        .map((k) => [k, dst.storage.get(k, null)])
    ),
    snapshot
  );
});

test('导出文件名与应用标识', async () => {
  const written = [];
  const shared = [];
  global.wx = {
    env: { USER_DATA_PATH: 'wxfile://usr' },
    getFileSystemManager: () => ({ writeFileSync: (p) => written.push(p) }),
    shareFileMessage: (o) => {
      shared.push(o.fileName);
      o.success();
    }
  };
  try {
    const r = await backup.exportToFile({ exportedAt: 123 });
    assert.ok(r.ok);
    // 本地只写一个固定文件（每次覆盖），分享出去的文件名带时间
    assert.deepStrictEqual(written, ['wxfile://usr/toolbox-backup.json']);
    assert.deepStrictEqual(shared, ['toolbox-backup-123.json']);
  } finally {
    delete global.wx;
  }
});
