'use strict';
// 脱敏扫描的加固回归测试：每一组对应审查时实际复现过的一个漏报 / 误报 / 静默失败。
// 样例里的敏感串都在运行时拼出来，本文件自身不会被扫描命中。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const scanner = require('../sanitize-scan');

const CLI = path.join(__dirname, '..', 'sanitize-scan.js');
const j = (...parts) => parts.join('');
// 假号码：每次测试现拼，不写成连续的 11 位
const PHONE = j('139', '1234', '5678');

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeFiles(root, files) {
  for (const [name, content] of Object.entries(files)) {
    const abs = path.join(root, name);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

/** 在临时目录写文件并扫描，返回命中的规则 id（已排序） */
function rulesFor(files, opts = {}) {
  const root = tmpDir('sanitize-h-');
  try {
    writeFiles(root, files);
    const res = scanner.scan({ root, files: scanner.listFiles(root, [], false), ...opts });
    return res.findings.map((f) => f.rule).sort();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** 调用命令行入口（进程内），收集输出 */
function runMain(argv, cwd, env = {}) {
  const out = [];
  const err = [];
  const code = scanner.main(argv, { cwd, env, out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

const GIT_ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: os.devNull
};

function gitIn(cwd, args, env = GIT_ENV) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function initRepo() {
  const root = tmpDir('sanitize-git-');
  gitIn(root, ['init', '-q', '-b', 'main']);
  return root;
}

function commitAll(root, message, env) {
  gitIn(root, ['add', '-A'], env);
  gitIn(root, ['commit', '-q', '--allow-empty', '-m', message], env);
}

// ---------------------------------------------------------------------------
// glob
// ---------------------------------------------------------------------------

test('glob：**/ 只吞完整目录段，不会让 lib/ 匹配到 mylib/', () => {
  const lib = scanner.globToRegExp('**/lib/*.min.js');
  assert.ok(lib.test('lib/x.min.js'));
  assert.ok(lib.test('a/b/lib/x.min.js'));
  assert.ok(!lib.test('mylib/x.min.js'));
  assert.ok(!lib.test('a/mylib/x.min.js'));

  const vendor = scanner.globToRegExp('**/vendor/**');
  assert.ok(vendor.test('vendor/a.js'));
  assert.ok(vendor.test('pkg/vendor/deep/a.js'));
  assert.ok(!vendor.test('src/notvendor/a.js'));

  const qr = scanner.globToRegExp('**/utils/qrcode.js');
  assert.ok(qr.test('miniapp/utils/qrcode.js'));
  assert.ok(!qr.test('miniapp/myutils/qrcode.js'));

  assert.ok(scanner.globToRegExp('package-lock.json').test('package-lock.json'));
  assert.ok(!scanner.globToRegExp('package-lock.json').test('sub/package-lock.json'));
  assert.ok(scanner.globToRegExp('**').test('any/depth/file.txt'));
});

test('skipPatternRules 不会误放过名字相近的目录', () => {
  const key = j('sk', '-', 'abcdefghijklmnop1234567890');
  const allowConfig = scanner.compileAllowConfig({ skipPatternRules: ['**/lib/*.min.js'] });
  assert.deepStrictEqual(rulesFor({ 'mylib/a.min.js': `var k='${key}';` }, { allowConfig }), ['openai-style-key']);
  assert.deepStrictEqual(rulesFor({ 'pkg/lib/a.min.js': `var k='${key}';` }, { allowConfig }), []);
});

// ---------------------------------------------------------------------------
// 规则漏报 / 误报
// ---------------------------------------------------------------------------

test('手机号：带 +86 / 0086 前缀、用空格或短横线分隔也能识别', () => {
  const spaced = `${PHONE.slice(0, 3)} ${PHONE.slice(3, 7)} ${PHONE.slice(7)}`;
  const dashed = `${PHONE.slice(0, 3)}-${PHONE.slice(3, 7)}-${PHONE.slice(7)}`;
  for (const text of [`+86${PHONE}`, `+86 ${PHONE}`, `0086-${PHONE}`, `电话：${spaced}`, `tel ${dashed}`]) {
    assert.deepStrictEqual(rulesFor({ 'p.txt': text }), ['cn-mobile'], text.replace(/\d/g, '#'));
  }
});

test('手机号：毫秒时间戳、明显假号、掩码号码和更长的数字串不算', () => {
  const lines = ['1700000000000', '13800000000', '138****0001', `订单 2026${PHONE}01`, `v1.${PHONE}`];
  assert.deepStrictEqual(rulesFor({ 'p.txt': lines.join('\n') }), []);
});

test('手机号命中的掩码只露首尾各 1 位', () => {
  const root = tmpDir('sanitize-mask-');
  try {
    writeFiles(root, { 'p.txt': `联系 ${PHONE}` });
    const res = scanner.scan({ root, files: ['p.txt'] });
    assert.strictEqual(res.findings.length, 1);
    const snippet = res.findings[0].snippet;
    assert.strictEqual(snippet[0], PHONE[0]);
    assert.strictEqual(snippet[snippet.length - 1], PHONE[PHONE.length - 1]);
    assert.ok(!snippet.includes(PHONE.slice(1, 4)), '中间的数字不能露出来');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('配置文件里不带引号的密钥能识别，注释掉的也算', () => {
  const secret = j('a1b2c3d4', 'e5f6a7b8', 'c9d0e1f2', 'a3b4c5d6');
  assert.deepStrictEqual(rulesFor({ '.env.example': `APP_SECRET=${secret}\n` }), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesFor({ 'deploy/app.yml': `appSecret: ${secret}\n` }), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesFor({ '.env': `# API_TOKEN=${secret}\n` }), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesFor({ 'conf/app.ini': `db_password = ${secret}\n` }), ['secret-assign-unquoted']);
});

test('配置文件里的占位符、空值、变量引用不算；代码文件不查不带引号的写法', () => {
  // ${VAR} 是 shell / GitHub Actions 的变量引用，用拼接写出来，避免被当成写错的 JS 模板字符串
  const env = [
    'APP_SECRET=',
    'APP_SECRET=your-secret-here',
    j('API_TOKEN=$', '{API_TOKEN}'),
    'API_TOKEN=$API_TOKEN',
    'PASSWORD=<在这里填写>',
    'TOKEN_TTL_SECONDS=7200'
  ].join('\n');
  assert.deepStrictEqual(rulesFor({ '.env.example': env }), []);
  assert.deepStrictEqual(rulesFor({ '.github/workflows/x.yml': j('token: $', '{{ secrets.NPM_TOKEN }}\n') }), []);
  assert.deepStrictEqual(rulesFor({ 'a.js': 'const token = getToken(user1);\n' }), []);
});

test('密码里带 @ ! # 等符号也能识别', () => {
  assert.deepStrictEqual(rulesFor({ 'c.js': j("password: '", 'P@ssw0rd', '!2026', "'") }), ['secret-assign']);
});

test('URL 里的账号密码单独识别，不再误报成邮箱', () => {
  const url = j('mongodb://admin:', 'S3cretPass99', '@db.internal:27017/app');
  assert.deepStrictEqual(rulesFor({ 'c.js': `const u = '${url}';` }), ['url-credentials']);
  assert.deepStrictEqual(rulesFor({ 'c.js': j("r = 'redis://:", 'p4ssW0rd9', "@cache:6379'") }), ['url-credentials']);
  const ok = [
    'https://user:password@example.com/x',
    j('postgres://app:$', '{DB_PASS}@localhost/app'),
    'https://user:****@example.com',
    'mongodb://用户:密码@主机/库'
  ];
  assert.deepStrictEqual(rulesFor({ 'ok.md': ok.join('\n') }), []);
});

test('群机器人 webhook 带真实 key 时命中，全 0 占位不算', () => {
  const key = j('693a91f6', '-7e1b-4bc4-97a0-', '0ec2a1fa5aaa');
  const hook = j('https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=', key);
  assert.deepStrictEqual(rulesFor({ 'n.js': `const hook = '${hook}';` }), ['chat-webhook']);
  const ding = j('https://oapi.dingtalk.com/robot/send?access_token=', 'a'.repeat(8), 'b1c2d3e4f5a6b7c8d9e0');
  assert.deepStrictEqual(rulesFor({ 'n.md': ding }), ['chat-webhook']);
  const placeholder = j(
    'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=',
    '00000000-0000-0000-0000-000000000000'
  );
  assert.deepStrictEqual(rulesFor({ 'n.md': placeholder }), []);
});

test('npm 令牌命中', () => {
  assert.deepStrictEqual(rulesFor({ '.npmrc': j('//registry.npmjs.org/:_authToken=', 'npm_', 'A1b2'.repeat(9)) }), [
    'npm-token'
  ]);
});

test('git@github.com:owner/repo 这种 SSH 地址不是邮箱', () => {
  assert.deepStrictEqual(rulesFor({ 'README.md': 'git clone git@github.com:owner/repo.git\n' }), []);
  // 普通邮箱后面跟冒号和空格仍然算
  assert.deepStrictEqual(rulesFor({ 'README.md': j('联系 someone', '@', 'mail', '.cn: 工作日回复') }), ['email']);
});

test('GitHub noreply 邮箱不算个人邮箱，但 github.com 域名下的其他地址仍然算', () => {
  assert.strictEqual(scanner.isSafeEmail('12345+bot@users.noreply.github.com'), true);
  assert.strictEqual(scanner.isSafeEmail(j('noreply', '@', 'github.com')), true);
  assert.strictEqual(scanner.isSafeEmail(j('someone', '@', 'github.com')), false);
});

test('UTF-16 编码的文本（Excel 另存的 CSV 等）也会扫描', () => {
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`姓名,电话\n张三,${PHONE}\n`, 'utf16le')]);
  const be = Buffer.from(le);
  be.swap16();
  assert.deepStrictEqual(rulesFor({ 'list.csv': le }), ['cn-mobile']);
  assert.deepStrictEqual(rulesFor({ 'list-be.csv': be }), ['cn-mobile']);
});

test('私有词表命中只报序号，不露出词的任何字符', () => {
  const word = j('prod', '-', '9gx2k1m3n4b5');
  const root = tmpDir('sanitize-deny-');
  try {
    writeFiles(root, { 'a.md': `env ${word} here` });
    const res = scanner.scan({ root, files: ['a.md'], denyList: [word] });
    const deny = res.findings.filter((f) => f.rule === 'deny-list');
    assert.strictEqual(deny.length, 1);
    assert.strictEqual(deny[0].snippet, '***');
    assert.match(deny[0].desc, /第 1 项/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 放过清单校验
// ---------------------------------------------------------------------------

test('放过清单格式错误时报错，而不是静默失效或放过整个仓库', () => {
  const bad = [
    [{ allow: [{ rule: 'email', reason: '缺 file' }] }, /file 必填/],
    [{ allow: [{ file: '**', reason: '只写了文件' }] }, /至少要写 rule 或 text/],
    [{ allow: [{ file: 'a.js', rule: 'email' }] }, /reason 必填/],
    [{ allow: [{ file: 'a.js', rule: 'no-such-rule', reason: '拼错了' }] }, /不是已知规则/],
    [{ allow: [{ file: 'a.js', rule: 'deny-list', reason: '想放过词表' }] }, /不能放过私有词表/],
    [{ allow: [{ file: 'a.js', rule: 'email', reason: 'x', note: '多余字段' }] }, /不认识的字段/],
    [{ skipPatternRules: 'vendor/**' }, /skipPatternRules/],
    [{ alow: [] }, /不认识的字段/],
    [[], /顶层必须是对象/]
  ];
  for (const [raw, message] of bad) {
    assert.throws(
      () => scanner.compileAllowConfig(raw),
      (e) => e instanceof scanner.UsageError && message.test(e.message)
    );
  }
});

test('命令行：放过清单不是合法 JSON 时退出码为 2', () => {
  const root = tmpDir('sanitize-json-');
  try {
    writeFiles(root, { '.sanitize-allow.json': '{ allow: [] }', 'a.txt': 'ok\n' });
    const res = runMain(['--no-git'], root);
    assert.strictEqual(res.code, 2);
    assert.match(res.err, /不是合法的 JSON/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('没再用到的放过登记项会提示清理', () => {
  const root = tmpDir('sanitize-unused-');
  try {
    writeFiles(root, {
      '.sanitize-allow.json': JSON.stringify({ allow: [{ file: 'old.js', rule: 'email', reason: '文件早删了' }] }),
      'a.txt': 'clean\n'
    });
    const res = runMain(['--no-git'], root);
    assert.strictEqual(res.code, 0);
    assert.match(
      res.out,
      /^提示 \/ note: \.sanitize-allow\.json 的登记项没有再用到，可以删除 \/ this \.sanitize-allow\.json entry is no longer used and can be removed: file=old\.js rule=email$/m
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 命令行参数
// ---------------------------------------------------------------------------

test('命令行：参数写错时退出码为 2，不会「什么都没扫就通过」', () => {
  const root = tmpDir('sanitize-args-');
  try {
    writeFiles(root, { 'a.txt': 'ok\n' });
    const cases = [
      [['--histroy'], /不认识的参数/],
      [['--deny-file'], /后面要跟词表文件路径/],
      [['--deny-file', '--json'], /后面要跟词表文件路径/],
      [['--deny-file', 'missing.txt'], /私有词表不存在/],
      [['--no-git', 'no/such/dir'], /路径不存在/],
      [['--all-refs'], /需要和 --history 一起用/],
      [['--history', '--no-git'], /不能与 --no-git 同时使用/]
    ];
    for (const [argv, message] of cases) {
      const res = runMain(argv, root);
      assert.strictEqual(res.code, 2, argv.join(' '));
      assert.match(res.err, message, argv.join(' '));
    }
    assert.strictEqual(runMain(['--help'], root).code, 0);
    assert.match(runMain(['--list-rules'], root).out, /url-credentials/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('命令行：--deny-file=路径 写法与环境变量都能用', () => {
  const root = tmpDir('sanitize-denyarg-');
  try {
    const word = j('Secret', 'Shop');
    writeFiles(root, { 'deny.txt': `# 注释\n${word}\n`, 'a.md': `hello ${word}\n` });
    assert.strictEqual(runMain(['--no-git', '--deny-file=deny.txt', 'a.md'], root).code, 1);
    assert.strictEqual(
      runMain(['--no-git', 'a.md'], root, { SANITIZE_DENY_FILE: path.join(root, 'deny.txt') }).code,
      1
    );
    assert.strictEqual(runMain(['--no-git', 'a.md'], root).code, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('在子目录里运行也扫描整个仓库，并读取仓库根目录的放过清单', () => {
  const root = initRepo();
  try {
    const key = j('sk', '-', 'abcdefghijklmnop1234567890');
    writeFiles(root, {
      'top.js': `const k = '${key}';\n`,
      'sub/inner.txt': 'clean\n',
      '.sanitize-allow.json': JSON.stringify({ allow: [{ file: 'sub/x.js', rule: 'email', reason: '演示' }] })
    });
    const res = runMain(['--json'], path.join(root, 'sub'));
    assert.strictEqual(res.code, 1);
    const json = JSON.parse(res.out);
    assert.deepStrictEqual(
      json.findings.map((f) => f.file),
      ['top.js']
    );
    assert.strictEqual(json.unusedAllow.length, 1, '放过清单是从仓库根目录读的');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// git 历史
// ---------------------------------------------------------------------------

test('历史扫描：提交过又删掉的敏感内容，只有 --history 能发现，并指出是哪个提交', () => {
  const root = initRepo();
  try {
    writeFiles(root, { 'README.md': '# demo\n', 'leak.js': j("const id = '", 'gh_', '1a2b3c4d5e6f', "';\n") });
    commitAll(root, 'feat: init');
    const leakCommit = gitIn(root, ['rev-parse', '--short=7', 'HEAD']).trim();
    fs.rmSync(path.join(root, 'leak.js'));
    commitAll(root, 'fix: remove leak');

    assert.strictEqual(runMain([], root).code, 0, '工作区已经干净');
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 1);
    const json = JSON.parse(res.out);
    assert.strictEqual(json.history.commits, 2);
    assert.strictEqual(json.findings.length, 1);
    assert.strictEqual(json.findings[0].rule, 'wechat-original-id');
    assert.strictEqual(json.findings[0].file, 'leak.js');
    assert.ok(json.findings[0].commit.startsWith(leakCommit), '要指出最早引入它的提交');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('历史扫描：工作区里仍存在的问题只报一次，不按历史版本重复报', () => {
  const root = initRepo();
  try {
    writeFiles(root, { 'a.txt': `联系 ${PHONE}\n` });
    commitAll(root, 'one');
    commitAll(root, 'two');
    const json = JSON.parse(runMain(['--history', '--json'], root).out);
    assert.strictEqual(json.findings.length, 1);
    assert.strictEqual(json.findings[0].blob, undefined, '这一条来自工作区扫描');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('历史扫描：提交说明里的敏感内容命中；非 noreply 的作者邮箱只警告并掩码', () => {
  const root = initRepo();
  try {
    writeFiles(root, { 'a.txt': 'ok\n' });
    const personal = j('someone', '@', 'mail', '.cn');
    commitAll(root, `chore: 电话 ${PHONE}`, { ...GIT_ENV, GIT_AUTHOR_EMAIL: personal, GIT_COMMITTER_EMAIL: personal });
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 1);
    const json = JSON.parse(res.out);
    assert.deepStrictEqual(
      json.findings.map((f) => f.rule),
      ['cn-mobile']
    );
    assert.match(json.findings[0].file, /^提交说明 /);
    const emails = json.warnings.filter((w) => w.type === 'commit-email');
    assert.strictEqual(emails.length, 2, '作者和提交者各一条');
    assert.ok(
      emails.every((w) => !w.email.includes('someone')),
      '邮箱要掩码'
    );
    assert.ok(!res.out.includes(personal));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('历史扫描：默认只看当前分支，--all-refs 才看其他分支', () => {
  const root = initRepo();
  try {
    writeFiles(root, { 'a.txt': 'ok\n' });
    commitAll(root, 'base');
    gitIn(root, ['checkout', '-q', '-b', 'side']);
    writeFiles(root, { 'b.txt': j('AK', 'IA', 'ABCDEFGHIJKLMNOP') + '\n' });
    commitAll(root, 'side');
    gitIn(root, ['checkout', '-q', 'main']);
    assert.strictEqual(runMain(['--history'], root).code, 0);
    assert.strictEqual(runMain(['--history', '--all-refs'], root).code, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('历史扫描：浅克隆默认报错，--allow-shallow 时给出警告', () => {
  const origin = initRepo();
  const clone = tmpDir('sanitize-shallow-');
  try {
    writeFiles(origin, { 'a.txt': 'one\n' });
    commitAll(origin, 'one');
    writeFiles(origin, { 'a.txt': 'two\n' });
    commitAll(origin, 'two');
    gitIn(os.tmpdir(), ['clone', '-q', '--depth', '1', 'file://' + origin, clone]);
    const strict = runMain(['--history'], clone);
    assert.strictEqual(strict.code, 2);
    assert.match(strict.err, /浅克隆/);
    const loose = runMain(['--history', '--allow-shallow', '--json'], clone);
    assert.strictEqual(loose.code, 0);
    assert.ok(JSON.parse(loose.out).warnings.some((w) => w.type === 'shallow'));
  } finally {
    fs.rmSync(origin, { recursive: true, force: true });
    fs.rmSync(clone, { recursive: true, force: true });
  }
});

test('历史扫描：空仓库（还没有提交）不报错', () => {
  const root = initRepo();
  try {
    writeFiles(root, { 'a.txt': 'ok\n' });
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 0);
    assert.strictEqual(JSON.parse(res.out).history.commits, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('blob ID 与 git 计算结果一致', () => {
  const root = initRepo();
  try {
    const content = Buffer.from('hello\n中文\n');
    writeFiles(root, { 'a.txt': content });
    const expected = gitIn(root, ['hash-object', 'a.txt']).trim();
    assert.strictEqual(scanner.gitBlobId(content), expected);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('真实进程：参数错误退出码 2，命中退出码 1', () => {
  const root = tmpDir('sanitize-proc-');
  try {
    writeFiles(root, { 'bad.txt': j('gh', '_', 'abcdef123456') + '\n' });
    const status = (args) => {
      try {
        execFileSync(process.execPath, [CLI, ...args], { cwd: root, stdio: 'pipe' });
        return 0;
      } catch (e) {
        return e.status;
      }
    };
    assert.strictEqual(status(['--no-git', '--bogus']), 2);
    assert.strictEqual(status(['--no-git']), 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('二进制判定：图片扩展名或含 NUL 字节算二进制，带 BOM 的 UTF-8 / UTF-16 文本不算', () => {
  assert.strictEqual(scanner.isBinary('a.png', Buffer.from('plain text')), true);
  assert.strictEqual(scanner.isBinary('a.dat', Buffer.from([0x41, 0x00, 0x42])), true);
  assert.strictEqual(scanner.isBinary('a.txt', Buffer.from('\uFEFF中文', 'utf8')), false);
  assert.strictEqual(scanner.decodeText('a.txt', Buffer.from('\uFEFF中文', 'utf8')).text, '中文');
  assert.strictEqual(
    scanner.isBinary('a.txt', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('ab', 'utf16le')])),
    false
  );
});

test('列表里的文件读不到时记为跳过，不中断扫描', () => {
  const root = tmpDir('sanitize-missing-');
  try {
    writeFiles(root, { 'ok.txt': 'fine\n' });
    const res = scanner.scan({ root, files: ['ok.txt', 'gone.txt'] });
    assert.strictEqual(res.findings.length, 0);
    assert.deepStrictEqual(res.skipped, ['gone.txt（读取失败 / could not be read）']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('文本输出：历史命中带提交号，邮箱警告带掩码和示例提交', () => {
  const root = initRepo();
  try {
    const personal = j('someone', '@', 'mail', '.cn');
    writeFiles(root, { 'leak.txt': j('AK', 'IA', 'ABCDEFGHIJKLMNOP') + '\n' });
    commitAll(root, 'leak', { ...GIT_ENV, GIT_AUTHOR_EMAIL: personal });
    fs.rmSync(path.join(root, 'leak.txt'));
    commitAll(root, 'remove');
    const res = runMain(['--history'], root);
    assert.strictEqual(res.code, 1);
    assert.match(res.out, /^leak\.txt:1 @[0-9a-f]{7,} {2}\[aws-access-key\]/m);
    assert.match(res.out, /历史：2 个提交/);
    assert.match(res.out, /; history: 2 commits, /);
    assert.match(
      res.out,
      /^警告 \/ warning: 1 个提交的作者邮箱不是 noreply 地址 \/ the author email is not a noreply address in 1 commit: s\*\*\*e@mail\.cn（例如 \/ e\.g\. [0-9a-f]{12}）$/m
    );
    assert.ok(!res.out.includes(personal));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 性能：规则正则不能随行长平方变慢
// ---------------------------------------------------------------------------

test('规则正则里没有无上限的量词（+、*、{n,}），防止长行回溯', () => {
  // 去掉转义字符和字符类内部，再找量词；固定写法的前缀（如 \b、(?:...)?）不受影响
  const unbounded = [];
  for (const rule of scanner.RULES) {
    const src = rule.re.source.replace(/\\./g, 'x').replace(/\[[^\]]*\]/g, 'C');
    if (/[+*]|\{\d+,\}/.test(src.replace(/\(\?[:=!<]+/g, '('))) unbounded.push(rule.id);
  }
  assert.deepStrictEqual(unbounded, []);
});

test('一行 20 万字符的「压缩文件」也能很快扫完', () => {
  const units = ['a.', 'a-', 'a1-', 'token', 'x://a:', 'a@'];
  const started = Date.now();
  for (const unit of units) {
    const line = unit.repeat(Math.ceil(200000 / unit.length));
    const ctx = scanner.createContext();
    scanner.scanContent(ctx, 'bundle.min.js', Buffer.from(line));
  }
  const elapsed = Date.now() - started;
  // 线性实现在这台机器上约 0.3 秒；平方级回溯要几十秒。阈值放宽到 5 秒，避免 CI 机器慢时误报
  assert.ok(elapsed < 5000, `用了 ${elapsed}ms`);
});

test('收紧上限后，对齐写法、带数字和短横线的字段名仍能识别', () => {
  const secret = j('Zx9', 'Qw8', 'Er7', 'Ty6');
  assert.deepStrictEqual(rulesFor({ 'a.js': j('const cfg = { token2:', ' '.repeat(12), "'", secret, "' };") }), [
    'secret-assign'
  ]);
  assert.deepStrictEqual(rulesFor({ 'a.json': j('{ "db-password": "', secret, '" }') }), ['secret-assign']);
  assert.deepStrictEqual(rulesFor({ 'b.js': j("const label = '", secret, "';") }), []);
});

// ---------------------------------------------------------------------------
// GitHub 合并提交标题里的账号名（CI 在 04fb32b 上失败的原因）
// ---------------------------------------------------------------------------

/**
 * 造一个和 GitHub 网页合并一样的历史：main 上用 --no-ff 合并一个分支，标题写成
 * 「Merge pull request #1 from <login>/<branch>」，正文是 PR 标题。
 */
function repoWithGithubMerge({ login, branch = 'feature', body = '功能：示例', fileText = 'ok\n', mergeArgs = [] }) {
  const root = initRepo();
  writeFiles(root, { 'a.txt': 'base\n' });
  commitAll(root, 'base');
  gitIn(root, ['checkout', '-q', '-b', branch]);
  writeFiles(root, { 'b.txt': fileText });
  commitAll(root, 'feat: 示例');
  gitIn(root, ['checkout', '-q', 'main']);
  gitIn(root, [
    'merge',
    '-q',
    '--no-ff',
    ...mergeArgs,
    '-m',
    `Merge pull request #1 from ${login}/${branch}`,
    '-m',
    body,
    branch
  ]);
  return root;
}

test('GitHub 合并提交标题里形似手机号的账号名只警告（掩码），不算命中', () => {
  const root = repoWithGithubMerge({ login: PHONE });
  try {
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 0, res.out);
    const json = JSON.parse(res.out);
    assert.deepStrictEqual(json.findings, []);
    const w = json.warnings.filter((x) => x.type === 'merge-login');
    assert.strictEqual(w.length, 1);
    assert.match(w[0].desc, /1 个 GitHub 合并提交的标题里，账号名会命中「中国大陆手机号」规则/);
    assert.match(
      w[0].desc,
      /the account name hits the rule "Chinese mainland phone number" in 1 GitHub merge commit title$/
    );
    assert.ok(!res.out.includes(PHONE), '输出里不能有完整的账号名');
    const text = runMain(['--history'], root);
    assert.strictEqual(text.code, 0);
    assert.match(text.out, /警告 \/ warning: 1 个 GitHub 合并提交的标题里.*PR 里改不了.*no PR can change it/);
    assert.match(text.out, /docs\/repo-settings\.md \(docs\/repo-settings\.en\.md\)/);
    assert.ok(!text.out.includes(PHONE));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('合并提交的其他部分照常扫描：分支名、PR 标题、正文里的号码仍然算命中', () => {
  for (const opts of [
    { login: 'octocat', branch: `fix-${PHONE}` },
    { login: 'octocat', body: `联系 ${PHONE}` },
    { login: PHONE, body: `联系 ${PHONE}` }
  ]) {
    const root = repoWithGithubMerge(opts);
    try {
      const res = runMain(['--history', '--json'], root);
      assert.strictEqual(res.code, 1, JSON.stringify(opts).replace(/\d/g, '#'));
      const json = JSON.parse(res.out);
      assert.deepStrictEqual(
        json.findings.map((f) => f.rule),
        ['cn-mobile']
      );
      assert.match(json.findings[0].file, /^提交说明 /);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('只认真正的合并提交：普通提交写成同样的标题仍然算命中', () => {
  const root = initRepo();
  try {
    writeFiles(root, { 'a.txt': 'ok\n' });
    commitAll(root, `Merge pull request #1 from ${PHONE}/feature`);
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 1);
    assert.deepStrictEqual(
      JSON.parse(res.out).findings.map((f) => f.rule),
      ['cn-mobile']
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('同一个号码出现在文件内容里仍然算命中（包括合并进来的分支里的文件）', () => {
  const root = repoWithGithubMerge({ login: PHONE, fileText: `电话 ${PHONE}\n` });
  try {
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 1);
    const json = JSON.parse(res.out);
    assert.deepStrictEqual(
      json.findings.map((f) => [f.file, f.rule]),
      [['b.txt', 'cn-mobile']]
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('私有词表照常查合并提交的原文：账号名在词表里时算命中，不能被放过', () => {
  const root = repoWithGithubMerge({ login: PHONE });
  try {
    writeFiles(root, { '.deny.txt': `${PHONE}\n` });
    fs.appendFileSync(path.join(root, '.git', 'info', 'exclude'), '.deny.txt\n');
    const res = runMain(['--history', '--json', '--deny-file', path.join(root, '.deny.txt')], root);
    assert.strictEqual(res.code, 1);
    const json = JSON.parse(res.out);
    assert.deepStrictEqual(
      json.findings.map((f) => [f.rule, f.snippet]),
      [['deny-list', '***']]
    );
    assert.match(json.findings[0].file, /^提交说明 /);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('普通账号名的合并提交不产生警告；账号名识别有边界', () => {
  const root = repoWithGithubMerge({ login: 'octo-cat' });
  try {
    const json = JSON.parse(runMain(['--history', '--json'], root).out);
    assert.deepStrictEqual(json.findings, []);
    assert.strictEqual(json.warnings.filter((w) => w.type === 'merge-login').length, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  const merge = (message, parents = ['a', 'b']) => scanner.githubMergeLogin({ parents, message });
  assert.strictEqual(merge('Merge pull request #7 from octo-cat/feat/x\n\n标题').login, 'octo-cat');
  assert.match(
    merge('Merge pull request #7 from octo-cat/feat/x\n\n标题').message,
    /^Merge pull request #7 from <github-login>\/feat\/x\n\n标题$/
  );
  assert.strictEqual(merge('Merge pull request #7 from octo-cat/feat/x', ['a']), null, '单个父提交');
  assert.strictEqual(merge('Merge branch main into feature'), null);
  assert.strictEqual(merge('Merge pull request #7 from -bad/x'), null, '账号名不能以短横线开头');
  assert.strictEqual(merge(`Merge pull request #7 from ${'a'.repeat(40)}/x`), null, '账号名最长 39 位');
  assert.strictEqual(merge('Merge pull request #7 from octo-cat/x y'), null, '标题后面不能有别的内容');
});

test('提交 SHA、文件哈希里恰好出现的 11 位数字不算手机号', () => {
  // 40 位 SHA-1、64 位 SHA-256、32 位 MD5，中间夹着一段形似手机号的数字
  const sha1 = j('ab', PHONE, 'cdef0123456789abcdef0123456');
  const sha256 = j('0f'.repeat(10), PHONE, 'e'.repeat(33));
  const md5 = j('fe', PHONE, 'abcdef0123456789abc');
  assert.strictEqual(sha1.length, 40);
  assert.strictEqual(md5.length, 32);
  const lines = [
    `Merge ${sha1} into ${sha1}`,
    `- uses: actions/checkout@${sha1} # v7`,
    `sha256: ${sha256}`,
    `md5 ${md5}`
  ];
  assert.deepStrictEqual(rulesFor({ 'h.txt': lines.join('\n') }), []);
});

test('号码只粘着很短的十六进制串，或前后是中文、空格、其他字母时照常命中', () => {
  const lines = [
    `ab${PHONE}cd`,
    `电话${PHONE}`,
    `tel:${PHONE}`,
    `x${PHONE}y`,
    `id=${PHONE}`,
    `${'f'.repeat(20)}${PHONE}`
  ];
  for (const line of lines) {
    assert.deepStrictEqual(rulesFor({ 'p.txt': line }), ['cn-mobile'], line.replace(/\d/g, '#'));
  }
  assert.strictEqual(scanner.insideHexToken(`${'f'.repeat(21)}${PHONE}`, 21, 32), true, '凑满 32 位才算哈希');
  assert.strictEqual(scanner.insideHexToken(`+86 ${PHONE}`, 0, 15), false, '命中里有非数字字符时不算哈希');
});
