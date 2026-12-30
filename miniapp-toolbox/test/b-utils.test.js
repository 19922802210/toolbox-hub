const test = require('node:test');
const assert = require('node:assert');
const guard = require('../utils/guard');
const format = require('../utils/format');
const token = require('../utils/token');
const base64 = require('../utils/base64');
const theme = require('../utils/theme');
const icons = require('../utils/icons');
const models = require('../config/models');
const { TOOLS } = require('../config/tools');
const app = require('../app.json');

test('guard：并发只执行一次，抛错后释放，不同 key 不影响', async () => {
  const lock = guard.createLocker();
  let n = 0;
  let release;
  const gate = new Promise((r) => {
    release = r;
  });
  const run = () =>
    lock('a', async () => {
      n++;
      await gate;
    });
  const first = run();
  assert.strictEqual(run(), undefined);
  assert.strictEqual(run(), undefined);
  await lock('b', async () => {
    n++;
  });
  release();
  await first;
  assert.strictEqual(n, 2);
  await assert.rejects(
    lock('a', () => {
      throw new Error('x');
    })
  );
  await lock('a', async () => {
    n++;
  });
  assert.strictEqual(n, 3);
});

test('guard：节流', () => {
  let t = 0;
  let n = 0;
  const fn = guard.throttle(
    () => n++,
    100,
    () => t
  );
  fn();
  fn();
  t = 100;
  fn();
  assert.strictEqual(n, 2);
});

test('format / token', () => {
  assert.strictEqual(format.greeting(new Date(2026, 11, 29, 8)), '早上好');
  assert.strictEqual(format.greeting(new Date(2026, 11, 29, 23)), '晚上好');
  assert.strictEqual(format.weekday(new Date(2026, 11, 29)), '星期二');
  assert.strictEqual(format.formatDate(new Date(2026, 0, 5).getTime()), '2026-01-05');
  assert.strictEqual(format.formatSize(2048), '2.0 KB');
  assert.strictEqual(token.estimateTokens('你好abcd'), 3);
  assert.strictEqual(token.estimateTokens(''), 0);
});

test('base64：往返与非法输入', () => {
  for (const s of ['', 'a', 'ab', 'abc', '张三 hello 😀']) {
    assert.strictEqual(base64.encode(s), Buffer.from(s, 'utf8').toString('base64'));
    assert.strictEqual(base64.decode(base64.encode(s)), s);
  }
  for (const bad of ['!!!!', 'a', 'ab=', '/w==']) assert.throws(() => base64.decode(bad), { code: 'E_BASE64' });
  assert.doesNotThrow(() => base64.encode('\ud800'));
});

test('theme.resolve 与图标', () => {
  assert.strictEqual(theme.resolve('system', 'dark'), 'dark');
  assert.strictEqual(theme.resolve('light', 'dark'), 'light');
  assert.strictEqual(theme.resolve('system', undefined), 'light');
  const all =
    'home chat image toolbox user sparkle copy trash star star-fill send stop refresh plus menu edit check close download share clock qr code link lock key calendar ruler type text doc inbox alert wifi-off moon sun settings chevron-right chevron-down image-plus wand palette backup info filter search folder'.split(
      ' '
    );
  for (const n of all) assert.ok(icons.ICONS[n], n);
  assert.ok(icons.iconUri('home').startsWith('data:image/svg+xml;base64,'));
});

test('模型与工具配置', () => {
  assert.deepStrictEqual(
    models.MODELS.map((m) => m.id),
    ['hy4-flash', 'hy4', 'deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'deepseek-v4.1-flash-1017']
  );
  const edge = Date.parse('2027-01-22T00:00:00+08:00');
  const day = 86400000;
  assert.strictEqual(models.modelStatus('deepseek-v4.1-flash', edge - 80 * day), 'ok');
  assert.strictEqual(models.modelInfo('deepseek-v4.1-flash', edge - 40 * day).kind, 'quota');
  assert.strictEqual(models.modelStatus('deepseek-v4.1-flash', edge - 40 * day), 'soon');
  assert.strictEqual(models.modelStatus('deepseek-v4.1-flash', edge - 1), 'noquota');
  assert.strictEqual(models.modelStatus('deepseek-v4.1-flash-1017', edge), 'retired');
  assert.deepStrictEqual(models.resolveModel('deepseek-v4.1-flash', edge), {
    model: 'deepseek-v4.1-flash-1214',
    replaced: true,
    reason: 'retired'
  });
  assert.deepStrictEqual(models.resolveModel('hy4', edge), { model: 'hy4', replaced: false, reason: 'ok' });
  // 替代模型必须也在清单里；默认模型长期可用
  models.MODELS.filter((m) => m.replacement).forEach((m) => assert.ok(models.getModel(m.replacement), m.id));
  assert.ok(models.isUsable(models.DEFAULT_MODEL, edge + 365 * day));
  // 下线 60 天后从列表里隐藏
  assert.strictEqual(models.listModels(edge + 30 * day).length, 5);
  assert.strictEqual(models.listModels(edge + 61 * day).length, 3);
  assert.deepStrictEqual(models.usableModelIds(Date.parse('2026-12-30T00:00:00+08:00')), [
    'hy4-flash',
    'hy4',
    'deepseek-v4.1-flash',
    'deepseek-v4.1-flash-1017'
  ]);
  assert.deepStrictEqual(models.usableModelIds(Date.parse('2027-01-01T00:00:00+08:00')), [
    'hy4-flash',
    'hy4',
    'deepseek-v4.1-flash-1214'
  ]);
  assert.ok(!JSON.stringify(models.MODELS).match(/hy3|hy4-preview/));
  assert.strictEqual(TOOLS.length, 19); // 底座 11 个 + 综合工具箱新增 8 个
  for (const t of TOOLS) {
    assert.ok(app.pages.includes(t.path.slice(1)), t.path);
    assert.ok(icons.ICONS[t.icon], t.icon);
  }
});

test('base64：非法输入抛 E_BASE64（含非法 UTF-8）；中文往返', () => {
  assert.strictEqual(base64.decode(base64.encode('张三 示例公司 😀')), '张三 示例公司 😀');
  for (const bad of ['!!!', 'abc', '/w==']) {
    assert.throws(
      () => base64.decode(bad),
      (e) => e.code === 'E_BASE64',
      bad
    );
  }
});

test('design §15 导出形式：Node 里 require 不访问 wx', () => {
  assert.strictEqual(typeof global.wx, 'undefined');
  const keys = (m) => Object.keys(require(m)).sort();
  assert.deepStrictEqual(keys('../services/ai'), [
    'chat',
    'createAi',
    'image',
    'isDemo',
    'saveImage',
    'setDemo',
    'setDemoDelay',
    'setMock',
    'stream',
    'support'
  ]);
  assert.deepStrictEqual(keys('../services/usage'), ['createUsage', 'record', 'reset', 'summary']);
  assert.deepStrictEqual(
    keys('../utils/storage').filter((k) => ['storage', 'createStorage'].includes(k)),
    ['createStorage', 'storage']
  );
  assert.deepStrictEqual(keys('../utils/format'), [
    'formatDate',
    'formatDateTime',
    'formatNumber',
    'formatSize',
    'greeting',
    'weekday'
  ]);
  assert.deepStrictEqual(keys('../utils/token'), ['estimateMessages', 'estimateTokens', 'estimateTokensSafe']);
  assert.deepStrictEqual(keys('../utils/theme'), ['apply', 'resolve', 'systemTheme']);
  assert.deepStrictEqual(keys('../utils/clipboard'), ['copy']);
  assert.deepStrictEqual(keys('../utils/guard'), ['createLocker', 'throttle']);
  assert.deepStrictEqual(keys('../utils/backup'), [
    'applyBackup',
    'buildBackup',
    'exportToFile',
    'readFromChosenFile',
    'validateBackup'
  ]);
});
