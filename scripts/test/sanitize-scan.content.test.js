'use strict';
// 脱敏扫描第三轮审查的回归测试（内容与格式）：编码、压缩包、二进制、符号链接、文件路径、规则漏报、
// 私有词表的读取与掩码、行内放过的范围。每一组对应独立审查时复现过的一个问题。
// 样例里的敏感串都在运行时拼出来，本文件自身不会被扫描命中。
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const scanner = require('../sanitize-scan');

const j = (...parts) => parts.join('');
const PHONE = j('139', '1234', '5678');
const NAME = j('张', '三丰'); // 当作私有词表里的真实姓名
const WORD = j('Secret', 'Shop', 'Name');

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

function withDir(files, fn, prefix = 'sanitize-c-') {
  const root = tmpDir(prefix);
  try {
    writeFiles(root, files);
    return fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

/** 扫描单份内容，返回命中的规则 id（已排序） */
function rulesOf(name, content, denyList = []) {
  const ctx = scanner.createContext({ denyList });
  return scanner
    .scanContent(ctx, name, Buffer.from(content))
    .findings.map((f) => f.rule)
    .sort();
}

function runMain(argv, cwd, env = {}) {
  const out = [];
  const err = [];
  const code = scanner.main(argv, { cwd, env, out: (s) => out.push(s), err: (s) => err.push(s) });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

/** 用 Node 自带的 zlib 拼一个标准 zip（中央目录 + 本地文件头），用来测试压缩包展开 */
function makeZip(entries, { encrypted = [], stored = [], method = {} } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  const names = Object.keys(entries);
  for (const name of names) {
    const data = Buffer.from(entries[name]);
    const m = method[name] !== undefined ? method[name] : stored.includes(name) ? 0 : 8;
    const body = m === 8 ? zlib.deflateRawSync(data) : data;
    const nameBuf = Buffer.from(name, 'utf8');
    const flags = 0x800 | (encrypted.includes(name) ? 1 : 0);
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(m, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(m, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, body);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(names.length, 8);
  eocd.writeUInt16LE(names.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

// ---------------------------------------------------------------------------
// 编码
// ---------------------------------------------------------------------------

test('没有 BOM 的 UTF-16 文本按 UTF-16 扫描（两种字节序）', () => {
  const le = Buffer.from(`姓名,电话\nA,${PHONE}\n`, 'utf16le');
  const be = Buffer.from(le).swap16();
  assert.deepStrictEqual(rulesOf('list.csv', le), ['cn-mobile']);
  assert.deepStrictEqual(rulesOf('list.csv', be), ['cn-mobile']);
});

test('GBK 保存的文本：规则照常查，私有词表按 GB18030 再查一遍', () => {
  // NAME 的 GBK 编码由 TextDecoder 反推：逐字节构造，文件里不出现明文
  const gbk = Buffer.from([0xd5, 0xc5, 0xc8, 0xfd, 0xb7, 0xe1]);
  assert.strictEqual(new TextDecoder('gb18030').decode(gbk), NAME);
  const content = Buffer.concat([gbk, Buffer.from(`,${PHONE}\n`)]);
  assert.deepStrictEqual(rulesOf('a.csv', content, [NAME]), ['cn-mobile', 'deny-list']);
});

test('数据库、旧版 xls 这类二进制文件里的手机号、私有词都能查到', () => {
  const db = Buffer.concat([Buffer.from('SQLite format 3\0\0\x01'), Buffer.from(`tel ${PHONE}`), Buffer.alloc(8)]);
  assert.deepStrictEqual(rulesOf('sample.db', db), ['cn-mobile']);
  const xls = Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]),
    Buffer.from(NAME, 'utf16le'),
    Buffer.alloc(4)
  ]);
  assert.deepStrictEqual(rulesOf('b.xls', xls, [NAME]), ['deny-list']);
});

test('图片、字体等压缩数据里的随机字节不产生误报；图片里嵌的真实邮箱仍能查到', () => {
  // 伪随机字节（固定种子），模拟 PNG 的压缩数据
  let x = 12345;
  const noise = Buffer.alloc(256 * 1024);
  for (let i = 0; i < noise.length; i++) {
    x = (x * 1103515245 + 12345) >>> 0;
    noise[i] = x >>> 24;
  }
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), noise]);
  assert.deepStrictEqual(rulesOf('shot.png', png), []);
  const author = j('tEXtAuthor\0', 'zhang.san', '@', 'mail', '.cn', '\0');
  assert.deepStrictEqual(rulesOf('shot.png', Buffer.concat([png, Buffer.from(author)])), ['email']);
});

// ---------------------------------------------------------------------------
// 压缩包
// ---------------------------------------------------------------------------

test('zip / xlsx：展开后逐个条目扫描，输出里带条目名', () => {
  const xlsx = makeZip({
    '[Content_Types].xml': '<Types/>',
    'xl/sharedStrings.xml': `<sst><si><t>${PHONE}</t></si></sst>`,
    'docProps/core.xml': '<dc:creator>someone</dc:creator>'
  });
  const ctx = scanner.createContext();
  const res = scanner.scanContent(ctx, 'export.xlsx', xlsx);
  assert.deepStrictEqual(
    res.findings.map((f) => [f.file, f.rule]),
    [['export.xlsx!xl/sharedStrings.xml', 'cn-mobile']]
  );
  assert.deepStrictEqual(res.skipped, []);
  // 不压缩（stored）的条目同样展开
  assert.deepStrictEqual(rulesOf('a.zip', makeZip({ 'a.txt': `tel ${PHONE}` }, { stored: ['a.txt'] })), ['cn-mobile']);
  // 私有词表也查展开后的内容
  assert.deepStrictEqual(rulesOf('a.docx', makeZip({ 'word/document.xml': `<w:t>${NAME}</w:t>` }), [NAME]), [
    'deny-list'
  ]);
});

test('gzip 展开后扫描；嵌套的 zip 也展开', () => {
  assert.deepStrictEqual(rulesOf('dump.sql.gz', zlib.gzipSync(`INSERT ... '${PHONE}'`)), ['cn-mobile']);
  const inner = makeZip({ 'a.txt': `tel ${PHONE}` });
  assert.deepStrictEqual(rulesOf('outer.zip', makeZip({ 'inner.zip': inner }, { stored: ['inner.zip'] })), [
    'cn-mobile'
  ]);
});

test('无法检查的压缩内容会列在「跳过」里，不会悄悄当成干净', () => {
  const ctx = scanner.createContext();
  const enc = scanner.scanContent(ctx, 'a.zip', makeZip({ 'secret.txt': 'x' }, { encrypted: ['secret.txt'] }));
  assert.match(enc.skipped.join('\n'), /a\.zip!secret\.txt：加密条目，无法检查 \/ encrypted entry, cannot be checked/);
  const odd = scanner.scanContent(ctx, 'b.zip', makeZip({ 'x.txt': 'x' }, { method: { 'x.txt': 14 } }));
  assert.match(odd.skipped.join('\n'), /压缩方式 14 不支持，无法检查 \/ compression method 14 is not supported/);
  const sevenZip = scanner.scanContent(ctx, 'c.7z', Buffer.from([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0, 4]));
  assert.match(
    sevenZip.skipped.join('\n'),
    /c\.7z（7z 格式无法展开，只查了私有词表 \/ 7z files cannot be unpacked; only the private word list was checked）/
  );
  const broken = scanner.scanContent(ctx, 'd.zip', Buffer.from('PK\x03\x04 not really a zip'));
  assert.match(broken.skipped.join('\n'), /d\.zip（zip 无法展开（找不到 zip 目录/);
  assert.match(
    broken.skipped.join('\n'),
    / \/ zip cannot be unpacked \(zip directory not found; the file is incomplete/
  );
});

test('压缩炸弹：展开后的总大小、嵌套层数都有上限', () => {
  const ctx = scanner.createContext();
  const bomb = makeZip({ 'zeros.bin': Buffer.alloc(scanner.ARCHIVE_LIMITS.totalBytes + 1024) });
  const res = scanner.scanContent(ctx, 'bomb.zip', bomb);
  assert.match(res.skipped.join('\n'), /bomb\.zip!zeros\.bin：展开后超过大小上限，没有检查/);
  let nested = makeZip({ 'a.txt': 'ok' });
  for (let i = 0; i < scanner.ARCHIVE_LIMITS.depth + 1; i++)
    nested = makeZip({ 'n.zip': nested }, { stored: ['n.zip'] });
  const deep = scanner.scanContent(ctx, 'deep.zip', nested);
  assert.match(deep.skipped.join('\n'), /嵌套超过 3 层/);
});

// ---------------------------------------------------------------------------
// 规则漏报
// ---------------------------------------------------------------------------

test('配置文件里的常见写法：docker-compose 列表、export / ENV / ARG / set 前缀', () => {
  const pw = j('Zx9', 'Qw8', 'Er7', 'Ty6');
  assert.deepStrictEqual(rulesOf('docker-compose.yml', `    environment:\n      - MYSQL_ROOT_PASSWORD=${pw}\n`), [
    'secret-assign-unquoted'
  ]);
  assert.deepStrictEqual(rulesOf('Dockerfile', `ENV DB_PASSWORD=${pw}\n`), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesOf('Dockerfile.prod', `ARG NPM_TOKEN=${pw}\n`), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesOf('deploy.sh', `export API_TOKEN=${pw}\n`), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesOf('start.bat', `set DB_PASS=${pw}\n`), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesOf('.envrc', `export SECRET_KEY=${pw}\n`), ['secret-assign-unquoted']);
  assert.deepStrictEqual(rulesOf('.pypirc', `[pypi]\npassword = ${pw}\n`), ['secret-assign-unquoted']);
});

test('以 pass 结尾的字段名、微信支付等平台的 key 字段', () => {
  const pw = j('Zx9', 'Qw8', 'Er7', 'Ty6');
  for (const key of ['DB_PASS', 'smtp.pass', 'smtpPass', 'mch_key', 'apiV3Key', 'session_key', 'appKey', 'sign_key']) {
    assert.deepStrictEqual(rulesOf('a.js', `const c = { ${JSON.stringify(key)}: '${pw}' };`), ['secret-assign'], key);
  }
  // 不是密钥字段：bypass、compass、passport 只是碰巧含 pass
  for (const key of ['bypass', 'compass', 'passport', 'passengerCount']) {
    assert.deepStrictEqual(rulesOf('a.js', `const c = { ${key}: '${pw}' };`), [], key);
  }
});

test('带 ? ; , ( ) | 的密码、PHP 的 => 写法', () => {
  const pw = j('Pa(ss)', ';w0rd', '?2026|x');
  assert.deepStrictEqual(rulesOf('a.js', `password: '${pw}'`), ['secret-assign']);
  assert.deepStrictEqual(rulesOf('config.php', `'password' => '${j('Zx9', 'Qw8', 'Er7')}',`), ['secret-assign']);
});

test('密钥字段里的网址、相对路径、正则、说明文字不算', () => {
  const values = [
    'https://auth.example.com/oauth2/token1',
    './keys/dev1.pem',
    '../secrets/a1.txt',
    '^[A-Za-z0-9]{8,16}$',
    'Use 8+ chars 1'
  ];
  for (const v of values) assert.deepStrictEqual(rulesOf('a.js', `tokenUrl: '${v}'`), [], v);
});

test('PGP 私钥块、JSON 里转义的 Windows 路径、正斜杠写法、以 - 结尾的 Google Key、阿里云 AccessKey', () => {
  assert.deepStrictEqual(rulesOf('k.asc', j('-----BEGIN ', 'PGP PRIVATE KEY', ' BLOCK-----')), ['private-key']);
  assert.deepStrictEqual(rulesOf('s.json', j('{"dir": "C:', '\\\\', 'Users', '\\\\', 'someone', '\\\\Desktop"}')), [
    'windows-user-path'
  ]);
  assert.deepStrictEqual(rulesOf('a.js', j("dir = 'C:/", 'Users/', "someone/x'")), ['windows-user-path']);
  assert.deepStrictEqual(rulesOf('g.js', j("key = '", 'AI', 'za', 'B'.repeat(34), "-'")), ['google-api-key']);
  assert.deepStrictEqual(rulesOf('a.js', j("id = '", 'LT', 'AI', '5tAbCdEf12345678', "'")), ['aliyun-access-key']);
});

// ---------------------------------------------------------------------------
// 文件路径与掩码
// ---------------------------------------------------------------------------

test('文件名、目录名里的手机号和私有词也算命中，输出的路径里对应部分掩码', () => {
  withDir({ [`residents/${PHONE}.txt`]: 'x', [`docs/${WORD}.md`]: 'about\n' }, (root) => {
    const deny = path.join(root, '..', path.basename(root) + '.deny.txt');
    fs.writeFileSync(deny, `${WORD}\n`);
    try {
      const res = runMain(['--no-git', '--json', '--deny-file', deny], root);
      assert.strictEqual(res.code, 1);
      const json = JSON.parse(res.out);
      const rules = json.findings.map((f) => f.rule).sort();
      assert.deepStrictEqual(rules, ['cn-mobile', 'deny-list']);
      assert.ok(
        json.findings.every((f) => /（文件路径里） \/ .+ \(in a file path\)$/.test(f.desc)),
        json.findings.map((f) => f.desc).join('\n')
      );
      assert.ok(!res.out.includes(PHONE) && !res.out.includes(WORD), '路径里的敏感内容要掩码');
    } finally {
      fs.rmSync(deny, { force: true });
    }
  });
});

test('其他规则的命中和私有词重叠时，片段一个字符都不露', () => {
  const appid = j('wx', '1234abcd5678ef90');
  const ctx = scanner.createContext({ denyList: [appid] });
  const res = scanner.scanContent(ctx, 'a.js', Buffer.from(`const appid = '${appid}';`));
  assert.deepStrictEqual(
    res.findings.map((f) => [f.rule, f.snippet]),
    [
      ['deny-list', '***'],
      ['wechat-appid', '***']
    ]
  );
});

test('maskSensitive：私有词换成 ***，规则命中换成掩码', () => {
  const ctx = scanner.createContext({ denyList: [WORD] });
  assert.strictEqual(scanner.maskSensitive(ctx, `docs/${WORD.toLowerCase()}/a.md`), 'docs/***/a.md');
  assert.strictEqual(scanner.maskSensitive(ctx, `x/${PHONE}.txt`), `x/${scanner.mask(PHONE)}.txt`);
  assert.strictEqual(scanner.maskSensitive(ctx, 'plain/path.txt'), 'plain/path.txt');
});

// ---------------------------------------------------------------------------
// 行内放过
// ---------------------------------------------------------------------------

test('行内 sanitize-allow 只放过写在它前面的命中；只有 CR 换行的文件按行处理', () => {
  const key = j('sk', '-', 'abcdefghijklmnop1234567890');
  // 单行压缩文件：注释前面一个命中被放过，注释后面的照常报
  const oneLine = `var a='${key}'; /* sanitize-allow: 示例数据 */ var b='${PHONE}';`;
  assert.deepStrictEqual(rulesOf('bundle.min.js', oneLine), ['cn-mobile']);
  // 只有 CR 的旧 Mac 换行：放过注释只管自己那一行
  const cr = [`const k = '${key}'; // sanitize-allow: 单测样例`, `const tel = '${PHONE}';`].join('\r');
  assert.deepStrictEqual(rulesOf('old.js', cr), ['cn-mobile']);
});

// ---------------------------------------------------------------------------
// 私有词表的读取
// ---------------------------------------------------------------------------

test('私有词表：认 UTF-8 / UTF-16 的 BOM（PowerShell 的 > 默认写 UTF-16）', () => {
  withDir(
    {
      'utf16.txt': Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(`${WORD}\r\n`, 'utf16le')]),
      'utf8bom.txt': Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`# 注释\n${NAME}\n`)])
    },
    (dir) => {
      assert.deepStrictEqual(scanner.loadDenyList(path.join(dir, 'utf16.txt')), [WORD]);
      assert.deepStrictEqual(scanner.loadDenyList(path.join(dir, 'utf8bom.txt')), [NAME]);
    }
  );
});

test('私有词表：GBK 文件、空文件、只有注释、目录都报错（退出码 2），不会悄悄失效', () => {
  withDir(
    {
      'gbk.txt': Buffer.from([0xd5, 0xc5, 0xc8, 0xfd, 0x0a]),
      'empty.txt': '',
      'comments.txt': '# 只有注释\n\n',
      'sub/x.txt': 'x',
      'a.md': 'hello\n'
    },
    (dir) => {
      const cases = [
        ['gbk.txt', /不是 UTF-8 编码/],
        ['empty.txt', /一个词都没有/],
        ['comments.txt', /一个词都没有/],
        ['sub', /不是普通文件/]
      ];
      for (const [file, message] of cases) {
        const res = runMain(['--no-git', 'a.md', '--deny-file', path.join(dir, file)], dir);
        assert.strictEqual(res.code, 2, file);
        assert.match(res.err, message, file);
      }
    }
  );
});

// ---------------------------------------------------------------------------
// 文件列表与符号链接
// ---------------------------------------------------------------------------

test('符号链接扫描链接本身，不跟着读目标；坏链接、指向自己的链接不报错', () => {
  const outside = tmpDir('sanitize-outside-');
  try {
    fs.writeFileSync(path.join(outside, 'secret.txt'), `tel ${PHONE}\n`);
    withDir({ 'a.txt': 'ok\n' }, (root) => {
      fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(root, 'link-out.txt'));
      fs.symlinkSync(path.join(root, 'missing'), path.join(root, 'dangling.txt'));
      fs.symlinkSync('loop.txt', path.join(root, 'loop.txt'));
      fs.symlinkSync(`../${PHONE}.txt`, path.join(root, 'link-name.txt'));
      const res = runMain(['--no-git', '--json'], root);
      assert.strictEqual(res.code, 1);
      const json = JSON.parse(res.out);
      assert.deepStrictEqual(
        json.findings.map((f) => [f.file, f.rule]),
        [['link-name.txt', 'cn-mobile']],
        '只有链接文字本身含号码的那个命中'
      );
    });
  } finally {
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test('git 仓库里：明确指定的文件即使被忽略也扫描；目录里全被忽略时给出提示', () => {
  const { execFileSync } = require('child_process');
  withDir(
    { '.gitignore': 'secret.txt\nbuild/\n', 'secret.txt': `tel ${PHONE}\n`, 'build/out.txt': 'x\n', 'a.txt': 'ok\n' },
    (root) => {
      execFileSync('git', ['init', '-q'], { cwd: root });
      assert.strictEqual(runMain([], root).code, 0, '默认按 .gitignore 跳过');
      assert.strictEqual(runMain(['secret.txt'], root).code, 1, '明确指定时扫描');
      const res = runMain(['build'], root);
      assert.strictEqual(res.code, 0);
      assert.match(
        res.out,
        /build（目录里的文件都被 \.gitignore 忽略，没有扫描 \/ every file in this folder is ignored by \.gitignore, not scanned）/
      );
    }
  );
});

test('package.json 等配置带 UTF-8 BOM 时放过清单照常读取', () => {
  withDir(
    {
      '.sanitize-allow.json': Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(JSON.stringify({ allow: [{ file: 'a.md', rule: 'email', reason: '官方公开邮箱' }] }))
      ]),
      'a.md': j('联系 service', '@', 'corp', '.cn\n')
    },
    (root) => {
      const res = runMain(['--no-git'], root);
      assert.strictEqual(res.code, 0, res.err);
      assert.match(res.out, /已登记放过 1 处/);
    }
  );
});

test('文件名不是合法 UTF-8（例如 Windows 压缩包解出来的 GBK 文件名）时照常读取和扫描', () => {
  const { execFileSync } = require('child_process');
  withDir({ 'a.txt': 'ok\n' }, (root) => {
    execFileSync('git', ['init', '-q'], { cwd: root });
    // 「张三」的 GBK 字节做文件名：不是合法的 UTF-8
    const rawName = Buffer.concat([Buffer.from([0xd5, 0xc5, 0xc8, 0xfd]), Buffer.from('.txt')]);
    let created = true;
    try {
      fs.writeFileSync(Buffer.concat([Buffer.from(root + path.sep), rawName]), `tel ${PHONE}\n`);
    } catch (e) {
      created = false; // 文件系统不允许这种文件名时跳过
    }
    if (!created) return;
    const res = runMain(['--json'], root);
    assert.strictEqual(res.code, 1);
    const json = JSON.parse(res.out);
    assert.strictEqual(json.scanned, 2, '两个文件都在列表里');
    assert.deepStrictEqual(
      json.findings.map((f) => f.rule),
      ['cn-mobile']
    );
  });
});
