'use strict';
// 脱敏扫描脚本的单测。样例里的敏感串都在运行时拼出来，本文件自身不会被扫描命中。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const scanner = require('../sanitize-scan');

const j = (...parts) => parts.join('');

// 在临时目录写一组文件并扫描
function scanFiles(files, opts = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sanitize-'));
  for (const [name, content] of Object.entries(files)) {
    const abs = path.join(root, name);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  if (opts.allowJson) fs.writeFileSync(path.join(root, '.sanitize-allow.json'), JSON.stringify(opts.allowJson));
  const list = scanner.listFiles(root, [], false);
  const res = scanner.scan({
    root,
    files: list,
    denyList: opts.denyList || [],
    allowConfig: opts.allowJson
      ? {
          skipPatterns: (opts.allowJson.skipPatternRules || []).map(scanner.globToRegExp),
          allow: (opts.allowJson.allow || []).map((a) => ({ ...a, fileRe: scanner.globToRegExp(a.file) }))
        }
      : undefined
  });
  fs.rmSync(root, { recursive: true, force: true });
  return res;
}

const rulesOf = (res) => res.findings.map((f) => f.rule).sort();

test('识别小程序原始 ID 与 AppID', () => {
  const res = scanFiles({
    'a.js': j("const id = '", 'gh', '_', '1a2b3c4d5e6f', "';\nconst appid = '", 'wx', '1234abcd5678ef90', "';\n")
  });
  assert.deepStrictEqual(rulesOf(res), ['wechat-appid', 'wechat-original-id']);
});

test('识别配置里的真实形态环境 ID，放过占位符与动态环境', () => {
  const real = j('shop', '-', 'demo', '-', 'k3j9x2m7q1p5w');
  const res = scanFiles({
    'cfg.js': `module.exports = { envId: '${real}' };\n`,
    'ok.js': [
      "module.exports = { envId: 'your-env-id-here' };",
      'cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });',
      "const x = { env: '<你的环境ID>' };"
    ].join('\n')
  });
  const rules = res.findings.filter((f) => f.file === 'cfg.js').map((f) => f.rule);
  assert.ok(rules.includes('cloudbase-env-assign'));
  assert.ok(rules.includes('cloudbase-env-shape'));
  assert.strictEqual(res.findings.filter((f) => f.file === 'ok.js').length, 0);
});

test('环境 ID 形态规则不误伤模型名、UUID 与哈希', () => {
  const lines = [
    "model: 'deepseek-v4.1-flash-1017'",
    "model: 'hy-image-v3.5-preview'",
    "id: '123e4567-e89b-12d3-a456-426614174000'",
    "dir: 'cloudbase-miniapp-ai-starter'",
    "commit: 'build-3f9a2c1d0b7e'"
  ].join('\n');
  const res = scanFiles({ 'm.js': lines });
  assert.deepStrictEqual(res.findings, []);
  assert.strictEqual(scanner.looksLikeEnvId(j('prod', '-', '9gx2k1m3n4b5')), true);
  assert.strictEqual(scanner.looksLikeEnvId('build-3f9a2c1d0b7e'), false);
});

test('识别各类密钥与私钥块', () => {
  const content = [
    j('const k = "', 'sk', '-', 'abcdefghijklmnop1234567890', '";'),
    j('secretId = "', 'AK', 'ID', 'abcdefghij1234567890', '";'),
    j('aws = "', 'AK', 'IA', 'ABCDEFGHIJKLMNOP', '";'),
    j('token = "', 'gh', 'p_', 'a'.repeat(36), '";'),
    j('-----BEGIN ', 'RSA PRIVATE KEY', '-----'),
    j('Authorization: Bearer ', 'abcDEF123456ghiJKL789012'),
    j("password: '", 'Pa55word', 'XYZ', "'")
  ].join('\n');
  const rules = rulesOf(scanFiles({ 'k.js': content }));
  for (const r of [
    'openai-style-key',
    'tencent-secret-id',
    'aws-access-key',
    'github-token',
    'private-key',
    'bearer-token',
    'secret-assign'
  ]) {
    assert.ok(rules.includes(r), '缺少规则命中：' + r);
  }
});

test('密码类字段写中文说明或占位符不算命中', () => {
  const res = scanFiles({
    'p.js': [
      "passwordLabel: '随机密码生成'",
      "apiKey: 'your-api-key-here'",
      "token: '<在设置页填写>'",
      "secret: '********'"
    ].join('\n')
  });
  assert.deepStrictEqual(res.findings, []);
});

test('手机号：真实形态命中，明显假号与时间戳放过', () => {
  const real = j('139', '1234', '5678');
  const res = scanFiles({
    'phone.txt': [`联系：${real}`, '测试：13800000000', '时间戳 17000000000', '掩码 138****0001', '1700000000000'].join(
      '\n'
    )
  });
  assert.deepStrictEqual(rulesOf(res), ['cn-mobile']);
  assert.ok(!res.findings[0].snippet.includes(real), '输出必须掩码');
});

test('身份证号只在校验码正确时命中', () => {
  // 按校验算法现算一个合法号码，避免在文件里写死
  const base = '11010519491231002';
  const w = [7, 9, 10, 5, 8, 4, 2, 1, 6, 3, 7, 9, 10, 5, 8, 4, 2];
  const sum = [...base].reduce((s, d, i) => s + Number(d) * w[i], 0);
  const valid = base + '10X98765432'[sum % 11];
  const invalid = base + ('10X98765432'[sum % 11] === '1' ? '2' : '1');
  assert.strictEqual(scanner.validIdCard(valid), true);
  const res = scanFiles({ 'id.txt': `${valid}\n${invalid}\n` });
  assert.strictEqual(res.findings.length, 1);
  assert.strictEqual(res.findings[0].rule, 'cn-id-card');
});

test('邮箱：保留域名放过，其他命中', () => {
  const res = scanFiles({
    'e.md': ['demo@example.com', 'a@b.example.org', 'x@foo.test', j('someone', '@', 'mail', '.', 'cn')].join('\n')
  });
  assert.deepStrictEqual(rulesOf(res), ['email']);
});

test('Windows 用户目录路径命中', () => {
  const res = scanFiles({ 'w.md': j('C:', '\\', 'Users', '\\', 'someone', '\\Desktop') });
  assert.deepStrictEqual(rulesOf(res), ['windows-user-path']);
});

test('私有词表：精确命中（不区分大小写），二进制文件也查，输出掩码', () => {
  const word = j('Secret', 'Shop', 'Name');
  const res = scanFiles(
    {
      'n.md': `hello ${word.toLowerCase()} world`,
      'img.png': Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0]), Buffer.from(word)])
    },
    { denyList: [word] }
  );
  assert.strictEqual(res.findings.length, 2);
  assert.ok(res.findings.every((f) => f.rule === 'deny-list' && !f.snippet.includes(word)));
});

test('行内 sanitize-allow 与 .sanitize-allow.json 登记可以放过误报', () => {
  const key = j('sk', '-', 'abcdefghijklmnop1234567890');
  const res = scanFiles(
    {
      'a.js': `const k = '${key}'; // sanitize-allow: 单测负面样例`,
      'b.js': `const k = '${key}';`,
      'vendor/lib.min.js': `var k='${key}';`
    },
    {
      allowJson: {
        skipPatternRules: ['vendor/**'],
        allow: [{ file: 'b.js', rule: 'openai-style-key', reason: '演示' }]
      }
    }
  );
  assert.strictEqual(res.findings.length, 0);
  assert.strictEqual(res.allowed, 2);
  assert.strictEqual(res.skipped.length, 1);
});

test('行内放过必须写原因，空原因不生效', () => {
  const key = j('sk', '-', 'abcdefghijklmnop1234567890');
  const res = scanFiles({ 'a.js': `const k = '${key}'; // sanitize-allow:` });
  assert.strictEqual(res.findings.length, 1);
});

test('glob 转正则', () => {
  const re = scanner.globToRegExp('**/lib/*.min.js');
  assert.ok(re.test('a/b/lib/x.min.js'));
  assert.ok(re.test('lib/x.min.js'));
  assert.ok(!re.test('a/lib/sub/x.min.js'));
});

test('命令行：发现问题时退出码为 1，干净时为 0', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sanitize-cli-'));
  const cli = path.join(__dirname, '..', 'sanitize-scan.js');
  fs.writeFileSync(path.join(root, 'ok.txt'), 'nothing here\n');
  execFileSync(process.execPath, [cli, '--no-git'], { cwd: root });
  fs.writeFileSync(path.join(root, 'bad.txt'), j('gh', '_', 'abcdef123456') + '\n');
  let code = 0;
  try {
    execFileSync(process.execPath, [cli, '--no-git'], { cwd: root, stdio: 'pipe' });
  } catch (e) {
    code = e.status;
  }
  assert.strictEqual(code, 1);
  fs.rmSync(root, { recursive: true, force: true });
});
