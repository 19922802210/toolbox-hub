'use strict';
// 脱敏扫描第三轮审查的回归测试（git 历史）：改名后的路径、含换行的路径、提交者信息、附注标签、
// 引用名、提交说明里的特殊字节、本机 git 配置、git replace、部分克隆、仓库损坏、性能。
// 样例里的敏感串都在运行时拼出来，本文件自身不会被扫描命中。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const scanner = require('../sanitize-scan');

const j = (...parts) => parts.join('');
const PHONE = j('139', '1234', '5678');
const NAME = j('张', '三丰');
const SECRET = j('a1b2c3d4', 'e5f6a7b8', 'c9d0e1f2');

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

function writeFiles(root, files) {
  for (const [name, content] of Object.entries(files)) {
    const abs = path.join(root, name);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
}

function withRepo(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sanitize-g-'));
  try {
    gitIn(root, ['init', '-q', '-b', 'main']);
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function commitAll(root, message, env) {
  gitIn(root, ['add', '-A'], env);
  gitIn(root, ['commit', '-q', '--allow-empty', '-m', message], env);
}

function runMain(argv, cwd, env = {}) {
  const out = [];
  const err = [];
  const code = scanner.main(argv, { cwd, env, out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

const jsonOf = (res) => JSON.parse(res.out);

test('改名后再删掉的 .env：按它出现过的每个路径扫描，配置文件规则照样生效', () => {
  withRepo((root) => {
    writeFiles(root, { '.env': `API_TOKEN=${SECRET}\n` });
    commitAll(root, 'env');
    gitIn(root, ['mv', '.env', '.env_backup']);
    commitAll(root, 'mv');
    gitIn(root, ['rm', '-q', '.env_backup']);
    commitAll(root, 'rm');
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 1);
    assert.deepStrictEqual(
      jsonOf(res).findings.map((f) => [f.file, f.rule]),
      [['.env', 'secret-assign-unquoted']]
    );
  });
});

test('路径里带换行的文件：历史里的内容和路径都能扫到', () => {
  withRepo((root) => {
    const odd = 'x\n.env';
    writeFiles(root, { [odd]: `API_TOKEN=${SECRET}\n` });
    commitAll(root, 'odd');
    gitIn(root, ['rm', '-q', '--', odd]);
    commitAll(root, 'rm');
    const json = jsonOf(runMain(['--history', '--json'], root));
    assert.deepStrictEqual(
      json.findings.map((f) => f.rule),
      ['secret-assign-unquoted']
    );
  });
});

test('文件路径里的号码：命中指向最早出现这个路径的提交', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': 'one\n' });
    commitAll(root, 'base');
    const base = gitIn(root, ['rev-parse', '--short=7', 'HEAD']).trim();
    writeFiles(root, { [`list-${PHONE}.txt`]: 'x\n' });
    commitAll(root, 'add');
    const added = gitIn(root, ['rev-parse', '--short=7', 'HEAD']).trim();
    fs.rmSync(path.join(root, `list-${PHONE}.txt`));
    commitAll(root, 'rm');
    const json = jsonOf(runMain(['--history', '--json'], root));
    assert.strictEqual(json.findings.length, 1);
    assert.strictEqual(json.findings[0].rule, 'cn-mobile');
    assert.ok(json.findings[0].commit.startsWith(added) && !json.findings[0].commit.startsWith(base));
    assert.ok(!JSON.stringify(json).includes(PHONE));
  });
});

test('提交者信息：私有词表命中算命中，名字里的号码只警告，输出全部掩码', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': 'ok\n' });
    const env = {
      ...GIT_ENV,
      GIT_AUTHOR_NAME: NAME,
      GIT_COMMITTER_NAME: PHONE,
      GIT_AUTHOR_EMAIL: j('boss', '@', 'corp', '.cn')
    };
    commitAll(root, 'init', env);
    const deny = path.join(os.tmpdir(), `deny-${process.pid}-${Date.now()}.txt`);
    fs.writeFileSync(deny, `${NAME}\ncorp\n`);
    try {
      const res = runMain(['--history', '--json', '--deny-file', deny], root);
      assert.strictEqual(res.code, 1);
      const json = jsonOf(res);
      assert.deepStrictEqual(json.findings.map((f) => [f.rule, f.snippet]).sort(), [
        ['deny-list', '***'],
        ['deny-list', '***']
      ]);
      assert.ok(json.findings.every((f) => /^提交者信息 /.test(f.file)));
      const types = json.warnings.map((w) => w.type).sort();
      assert.deepStrictEqual(types, ['commit-email', 'commit-identity']);
      for (const secret of [NAME, PHONE, 'corp'])
        assert.ok(!res.out.includes(secret), '输出不能露出 ' + secret.length + ' 字的敏感值');
    } finally {
      fs.rmSync(deny, { force: true });
    }
  });
});

test('--all-refs：附注标签的说明、打标签的人、分支名都扫描', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': 'ok\n' });
    commitAll(root, 'init');
    gitIn(root, ['tag', '-a', 'v1', '-m', `release, call ${PHONE}`]);
    gitIn(root, ['branch', `fix-${PHONE}`]);
    assert.strictEqual(runMain(['--history'], root).code, 0, '默认不看标签和其他分支名');
    const res = runMain(['--history', '--all-refs', '--json'], root);
    assert.strictEqual(res.code, 1);
    const files = jsonOf(res)
      .findings.map((f) => f.file.replace(/[0-9a-f]{12}/, '<id>'))
      .sort();
    assert.deepStrictEqual(files, ['引用名 / ref name refs/heads/fix-1*********8', '标签说明 / tag message <id>']);
  });
});

test('提交说明里有 0x1E 等控制字符时照常解析，不会崩溃', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': 'ok\n' });
    commitAll(root, 'docs: a\u001eb');
    commitAll(root, `second ${PHONE}`);
    const res = runMain(['--history', '--json'], root);
    assert.strictEqual(res.code, 1, res.err);
    assert.strictEqual(jsonOf(res).history.commits, 2);
  });
});

test('本机 git 配置（i18n.logOutputEncoding=gbk）不影响结果', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': 'ok\n' });
    commitAll(root, `负责人 ${NAME}`);
    gitIn(root, ['config', 'i18n.logOutputEncoding', 'gbk']);
    const deny = path.join(os.tmpdir(), `deny-gbk-${process.pid}-${Date.now()}.txt`);
    fs.writeFileSync(deny, `${NAME}\n`);
    try {
      assert.strictEqual(runMain(['--history', '--deny-file', deny], root).code, 1);
    } finally {
      fs.rmSync(deny, { force: true });
    }
  });
});

test('git replace 换掉的提交仍按原始内容扫描（push 时发出去的是原始提交）', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': `tel ${PHONE}\n` });
    commitAll(root, 'leak');
    const leak = gitIn(root, ['rev-parse', 'HEAD']).trim();
    fs.rmSync(path.join(root, 'a.txt'));
    writeFiles(root, { 'b.txt': 'clean\n' });
    gitIn(root, ['add', '-A']);
    const tree = gitIn(root, ['write-tree']).trim();
    const clean = gitIn(root, ['commit-tree', tree, '-m', 'clean']).trim();
    gitIn(root, ['replace', leak, clean]);
    commitAll(root, 'next');
    assert.strictEqual(runMain(['--history'], root).code, 1);
  });
});

test('HEAD 还没有提交但其他分支有：--all-refs 照常扫描', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': `tel ${PHONE}\n` });
    commitAll(root, 'leak');
    gitIn(root, ['checkout', '-q', '--orphan', 'empty']);
    gitIn(root, ['rm', '-rq', '--cached', '.']);
    fs.rmSync(path.join(root, 'a.txt'));
    assert.strictEqual(jsonOf(runMain(['--history', '--json'], root)).history.commits, 0);
    assert.strictEqual(runMain(['--history', '--all-refs'], root).code, 1);
  });
});

test('部分克隆缺少文件版本时报错（退出码 2），--allow-shallow 时列在跳过里', () => {
  withRepo((origin) => {
    writeFiles(origin, { 'a.txt': `tel ${PHONE}\n` });
    commitAll(origin, 'one');
    fs.rmSync(path.join(origin, 'a.txt'));
    commitAll(origin, 'two');
    gitIn(origin, ['config', 'uploadpack.allowFilter', 'true']);
    const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'sanitize-partial-'));
    try {
      gitIn(os.tmpdir(), [
        'clone',
        '-q',
        '--no-local',
        '--filter=blob:none',
        '--no-checkout',
        'file://' + origin,
        clone
      ]);
      // 扫描器不会联网补拉缺失的对象（GIT_NO_LAZY_FETCH），缺了就报错
      const strict = runMain(['--history'], clone);
      assert.strictEqual(strict.code, 2, strict.out + strict.err);
      assert.match(strict.err, /本地缺失/);
      const loose = runMain(['--history', '--allow-shallow', '--json'], clone);
      assert.strictEqual(loose.code, 0, loose.err);
      assert.match(JSON.parse(loose.out).skipped.join('\n'), /本地缺少这个文件版本，没有检查/);
    } finally {
      fs.rmSync(clone, { recursive: true, force: true });
    }
  });
});

test('仓库损坏（对象读不出来）时退出码 2，只打印一行原因，不会当成 0 个提交通过', () => {
  withRepo((root) => {
    writeFiles(root, { 'a.txt': 'ok\n' });
    commitAll(root, 'one');
    const head = gitIn(root, ['rev-parse', 'HEAD']).trim();
    fs.rmSync(path.join(root, '.git', 'objects', head.slice(0, 2), head.slice(2)));
    const res = runMain(['--history'], root);
    assert.strictEqual(res.code, 2);
    assert.match(
      res.err,
      /^脱敏扫描 \/ sanitize scan: 扫描没有完成，结果不可信 \/ the scan did not finish, so the result cannot be trusted: git (\S+) 失败 \/ git \1 failed/
    );
    assert.strictEqual(res.err.split('\n').length, 1, '不带调用栈和 git 的标准输出');
  });
});

test('性能：一个 blob 里有很多命中时，只查一次它最早出现的提交', () => {
  withRepo((root) => {
    // 23456789 起步，避开 6 个以上相同数字这种「明显假号码」
    const lines = Array.from({ length: 300 }, (_, i) => `tel ${j('139', String(23456789 + i * 7919))}`);
    writeFiles(root, { 'many.txt': lines.join('\n') + '\n' });
    commitAll(root, 'many');
    fs.rmSync(path.join(root, 'many.txt'));
    commitAll(root, 'rm');
    const started = Date.now();
    const res = runMain(['--history', '--json'], root);
    const elapsed = Date.now() - started;
    assert.strictEqual(res.code, 1);
    assert.strictEqual(jsonOf(res).findings.length, 300);
    // 每个命中各跑一次 git log 时这里要几十秒；缓存后不到 1 秒。阈值放宽，避免 CI 机器慢时误报
    assert.ok(elapsed < 10000, `用了 ${elapsed}ms`);
  });
});
