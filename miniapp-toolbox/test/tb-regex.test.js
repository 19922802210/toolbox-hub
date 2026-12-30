// 综合工具箱 · 正则测试（纯函数：编译、匹配、分组、上限、灾难回溯防护）
const test = require('node:test');
const assert = require('node:assert');
const L = require('../pages/tools/regex/logic');

test('编译：空、超长、写法错误都给出提示；标志位规整', () => {
  assert.strictEqual(L.compile('', 'g').ok, false);
  assert.strictEqual(L.compile('a'.repeat(501), 'g').ok, false);
  const bad = L.compile('(abc', 'g');
  assert.strictEqual(bad.ok, false);
  assert.match(bad.message, /写法有误/);
  assert.strictEqual(L.normalizeFlags('ugzig'), 'giu');
  assert.strictEqual(L.normalizeFlags('xyz'), '');
  assert.strictEqual(L.compile('a', 'gimsu').re.flags, 'gimsu');
});

test('全部匹配与分组：编号分组、命名分组、未参与匹配的分组', () => {
  const r = L.run({ pattern: '(?<y>\\d{4})-(\\d{2})(-(\\d{2}))?', flags: 'g', text: '2026-12 与 2027-01-05' });
  assert.ok(r.ok);
  assert.strictEqual(r.global, true);
  assert.deepStrictEqual(
    r.matches.map((m) => [m.text, m.index, m.end]),
    [
      ['2026-12', 0, 7],
      ['2027-01-05', 10, 20]
    ]
  );
  const first = r.matches[0].groups;
  assert.deepStrictEqual(
    first.map((g) => g.name),
    ['$1', '$2', '$3', '$4', '<y>']
  );
  assert.strictEqual(first[2].value, null);
  const rows = L.matchRows(r.matches);
  assert.strictEqual(rows[0].groups[2].value, '（未参与匹配）');
  assert.strictEqual(rows[0].range, '位置 0 – 7');
  assert.strictEqual(L.toText(r.matches), '2026-12\n2027-01-05');
});

test('没开 g 只找第一处；i 忽略大小写；没有匹配时为空列表', () => {
  const one = L.run({ pattern: 'a', flags: '', text: 'aaa' });
  assert.strictEqual(one.matches.length, 1);
  assert.strictEqual(one.global, false);
  assert.strictEqual(L.run({ pattern: 'abc', flags: 'gi', text: 'ABC abc' }).matches.length, 2);
  assert.deepStrictEqual(L.run({ pattern: 'z', flags: 'g', text: 'abc' }).matches, []);
});

test('空匹配不会死循环；u 模式下跳过整个代理对', () => {
  const r = L.run({ pattern: 'a*', flags: 'g', text: 'baaab' });
  assert.deepStrictEqual(
    r.matches.map((m) => [m.index, m.text]),
    [
      [0, ''],
      [1, 'aaa'],
      [4, ''],
      [5, '']
    ]
  );
  assert.strictEqual(L.matchRows(r.matches)[0].text, '（空字符串）');
  const emoji = L.run({ pattern: '(?:)', flags: 'gu', text: '😀a' });
  assert.deepStrictEqual(
    emoji.matches.map((m) => m.index),
    [0, 2, 3]
  );
  assert.deepStrictEqual(
    L.run({ pattern: '.', flags: 'gu', text: '😀a' }).matches.map((m) => m.text),
    ['😀', 'a']
  );
});

test('上限：文本 10000 字、最多 200 处匹配、整体耗时预算', () => {
  assert.strictEqual(L.run({ pattern: 'a', flags: 'g', text: 'a'.repeat(10001) }).ok, false);
  const many = L.run({ pattern: 'a', flags: 'g', text: 'a'.repeat(500) });
  assert.strictEqual(many.matches.length, 200);
  assert.strictEqual(many.truncated, true);
  // 注入时钟：每次读时间都过去 200 毫秒，第二处匹配后超出 300 毫秒预算
  let clock = 0;
  const slow = L.run({ pattern: 'a', flags: 'g', text: 'aaaaa' }, { now: () => (clock += 200) });
  assert.strictEqual(slow.timedOut, true);
  assert.ok(slow.matches.length < 5);
});

test('灾难回溯防护：常见的高风险写法在执行前被拦下，并说明原因', () => {
  const risky = {
    nested: [
      '(a+)+$',
      '(a*)*b',
      '(\\w+\\s?)*$',
      '(.*a){20}',
      '(x+x+)+y',
      '([a-zA-Z]+)*',
      '(?:a+){2,}',
      '(a{1,20})+',
      '((ab)*)+',
      '^(([a-z])+.)+[A-Z]([a-z])+$',
      '(?=(a+)+)b'
    ],
    overlap: ['(a|a)*', '(\\w|\\d)+', '(.|\\s)*', '(a|aa)+', '(a|b|ab)*c', '(\\d|\\d\\d)+'],
    adjacent: ['\\d+\\d+', '.*.*=', '\\d+\\s?\\d+', '\\w*\\d+x']
  };
  Object.entries(risky).forEach(([reason, list]) => {
    list.forEach((p) => {
      const r = L.analyzeRisk(p);
      assert.ok(r, '应拦下 ' + p);
      assert.strictEqual(r.reason, reason, p);
      assert.ok(r.message.length > 10);
    });
  });
  // 真跑一下经典的指数回溯样例：被拦下，所以立即返回
  const t0 = Date.now();
  const res = L.run({ pattern: '(a+)+$', flags: 'g', text: 'a'.repeat(40) + 'b' });
  assert.strictEqual(res.ok, false);
  assert.strictEqual(res.risky, true);
  assert.ok(Date.now() - t0 < 200);
});

test('灾难回溯防护：常用的安全写法不误报', () => {
  [
    '\\d{4}-\\d{2}-\\d{2}',
    '-?\\d+(?:\\.\\d+)?',
    '(ab|ac)+',
    '(a|ab)+',
    '(cat|dog)+',
    '(\\d+\\.){3}\\d+',
    '[\\u4e00-\\u9fa5]+',
    '^(.*?),(.*?)$',
    '\\s*\\w+\\s*=\\s*\\w+',
    '(?<year>\\d{4})-(?<m>\\d{2})',
    'a+b+',
    '(\\d{3})+',
    '([^,]*),',
    '\\bfoo\\b',
    '^\\s+|\\s+$',
    '[a-z0-9_-]{3,16}',
    '(https?):\\/\\/([^/\\s]+)',
    '\\b[A-Z][a-z]+\\b',
    '[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+',
    '(\\s*,\\s*\\w+)*',
    '(?:\\d{1,3},)*\\d{1,3}'
  ].forEach((p) => assert.strictEqual(L.analyzeRisk(p), null, '误报 ' + p));
});

test('高亮预览：命中与普通片段交替，空匹配不高亮，只预览前 3000 字', () => {
  const text = 'abc 2026 def 2027';
  const r = L.run({ pattern: '\\d+', flags: 'g', text });
  const seg = L.segments(text, r.matches);
  assert.deepStrictEqual(
    seg.segments.map((s) => [s.text, s.hit]),
    [
      ['abc ', false],
      ['2026', true],
      [' def ', false],
      ['2027', true]
    ]
  );
  assert.strictEqual(seg.cut, false);
  const long = 'x'.repeat(3500) + '1';
  const seg2 = L.segments(long, L.run({ pattern: '\\d', flags: 'g', text: long }).matches);
  assert.strictEqual(seg2.cut, true);
  assert.strictEqual(seg2.segments.map((s) => s.text).join('').length, 3000);
  assert.strictEqual(L.segments('aaa', L.run({ pattern: 'b*', flags: 'g', text: 'aaa' }).matches).segments.length, 1);
});
