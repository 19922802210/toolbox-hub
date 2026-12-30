// 统一配置与演示模式判定
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { createConfig, isPlaceholder } = require('../utils/config');

const ROOT = path.join(__dirname, '..');

test('占位符配置 -> 演示模式', () => {
  const c = createConfig(() => ({ appid: 'your-appid-here', envId: 'your-env-id-here' }));
  assert.strictEqual(c.isDemo(), true);
  assert.strictEqual(c.getEnvId(), '');
  assert.strictEqual(c.getAppId(), '');
});

test('空串、缺字段、非字符串 -> 演示模式', () => {
  assert.strictEqual(createConfig(() => ({ envId: '' })).isDemo(), true);
  assert.strictEqual(createConfig(() => ({ envId: '   ' })).isDemo(), true);
  assert.strictEqual(createConfig(() => ({})).isDemo(), true);
  assert.strictEqual(createConfig(() => ({ envId: 123 })).isDemo(), true);
  assert.strictEqual(createConfig(() => null).isDemo(), true);
});

test('加载器抛错（config.js 不存在）-> 演示模式', () => {
  const c = createConfig(() => {
    throw new Error('module not defined');
  });
  assert.strictEqual(c.isDemo(), true);
});

test('真实样式环境 ID -> 非演示模式并原样返回', () => {
  // 测试用的「真实形态」值在运行时拼出，避免仓库脱敏扫描把测试文件当成泄露
  const fakeAppId = 'wx' + '0123456789abcdef';
  const fakeEnv = 'demo-env-' + '1a2b3c';
  const c = createConfig(() => ({ appid: fakeAppId, envId: fakeEnv }));
  assert.strictEqual(c.isDemo(), false);
  assert.strictEqual(c.getEnvId(), 'demo-env-1a2b3c');
  assert.strictEqual(c.getAppId(), fakeAppId);
});

test('isPlaceholder 常见占位写法', () => {
  ['', 'your-env-id-here', 'YOUR_ENV_ID', '<env-id>', 'xxxx', 'placeholder'].forEach((s) =>
    assert.ok(isPlaceholder(s), s)
  );
  assert.ok(!isPlaceholder('prod-env-9z8y7x'));
});

test('没有 config.js 时，默认读取器进入演示模式', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'config.js')), '仓库内不应有 config.js');
  assert.strictEqual(require('../utils/config').isDemo(), true);
});

test('config.example.js 全为占位符，config.js 被 .gitignore 忽略', () => {
  const ex = require('../config.example.js');
  assert.ok(isPlaceholder(ex.appid));
  assert.ok(isPlaceholder(ex.envId));
  const lines = fs
    .readFileSync(path.join(ROOT, '.gitignore'), 'utf8')
    .split(/\r?\n/)
    .map((l) => l.trim());
  ['/config.js', 'node_modules/', '.DS_Store', 'project.private.config.json'].forEach((n) =>
    assert.ok(lines.includes(n), n)
  );
  assert.ok(!lines.includes('config.js'), '不带斜杠的 config.js 会连带忽略 utils/config.js');
});
