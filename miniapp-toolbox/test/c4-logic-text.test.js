// C4 文本类工具的纯函数测试：时间戳、JSON、字数、去重排序、大小写
const test = require('node:test');
const assert = require('node:assert');
const T = require('../pages/tools/timestamp/logic');
const J = require('../pages/tools/json/logic');
const W = require('../pages/tools/wordcount/logic');
const X = require('../pages/tools/textlines/logic');
const C = require('../pages/tools/case/logic');
const G = require('../pages/tools/logic');

// ---------- 工具箱首页 ----------
test('过滤工具：名称、关键词、大小写不敏感；空关键词返回全部；无匹配为空', () => {
  assert.strictEqual(G.filterTools('').length, 19); // 底座 11 个 + 综合工具箱新增 8 个
  assert.strictEqual(G.filterTools('  ').length, 19);
  assert.deepStrictEqual(
    G.filterTools('JSON').map((t) => t.id),
    ['json']
  );
  assert.deepStrictEqual(
    G.filterTools('二维码').map((t) => t.id),
    ['qrcode']
  );
  assert.ok(
    G.filterTools('编码')
      .map((t) => t.id)
      .includes('url')
  );
  assert.deepStrictEqual(G.filterTools('不存在的东西'), []);
});

test('最近使用条目：key、type、path 与工具配置一致', () => {
  const e = G.recentEntry('json');
  assert.deepStrictEqual(e, { key: 'tool:json', type: 'tool', title: 'JSON 格式化', path: '/pages/tools/json/index' });
  assert.strictEqual(G.recentEntry('nope'), null);
});

// ---------- 时间戳 ----------
test('时间戳：秒与毫秒自动识别，边界 0、负数、13 位', () => {
  assert.deepStrictEqual(T.parseTimestamp('0'), { ok: true, ms: 0, unit: 's' });
  assert.deepStrictEqual(T.parseTimestamp('1700000000'), { ok: true, ms: 1700000000000, unit: 's' });
  assert.deepStrictEqual(T.parseTimestamp('1700000000123'), { ok: true, ms: 1700000000123, unit: 'ms' });
  assert.deepStrictEqual(T.parseTimestamp(' -86400 '), { ok: true, ms: -86400000, unit: 's' });
  assert.strictEqual(T.parseTimestamp('1700000000.5').ms, 1700000000500);
});

test('时间戳：空、非数字、超范围给人话提示', () => {
  assert.match(T.parseTimestamp('').message, /请先输入/);
  assert.match(T.parseTimestamp(null).message, /请先输入/);
  assert.match(T.parseTimestamp('abc').message, /只能是数字/);
  assert.match(T.parseTimestamp('12-3').message, /只能是数字/);
  assert.match(T.parseTimestamp('99999999999999999').message, /太大/);
});

test('时间戳：展示结果与本地时区一致，UTC 为 ISO 格式', () => {
  const d = T.describe(0);
  const lo = new Date(0);
  const p = (n) => String(n).padStart(2, '0');
  assert.strictEqual(
    d.local,
    `${lo.getFullYear()}-${p(lo.getMonth() + 1)}-${p(lo.getDate())} ${p(lo.getHours())}:${p(lo.getMinutes())}:${p(lo.getSeconds())}`
  );
  assert.strictEqual(d.utc, '1970-01-01T00:00:00.000Z');
  assert.strictEqual(d.seconds, '0');
  assert.strictEqual(T.describe(1700000000123).millisPart, '123');
  assert.strictEqual(T.describe(-1).millisPart, '999');
  assert.strictEqual(T.describe(-1).seconds, '-1');
});

test('日期转时间戳：多种写法、往返、非法日期', () => {
  assert.strictEqual(T.parseDateTime('2025-01-02 03:04:05').ms, new Date(2025, 0, 2, 3, 4, 5).getTime());
  assert.strictEqual(T.parseDateTime('2025/1/2').ms, new Date(2025, 0, 2).getTime());
  assert.strictEqual(T.parseDateTime('2025-01-02T03:04').ms, new Date(2025, 0, 2, 3, 4).getTime());
  const ms = 1700000000000;
  assert.strictEqual(T.parseDateTime(T.formatLocal(ms)).ms, ms);
  assert.strictEqual(T.parseDateTime('2024-02-29').ok, true);
  assert.strictEqual(T.parseDateTime('2023-02-29').ok, false);
  assert.strictEqual(T.parseDateTime('2025-13-01').ok, false);
  assert.strictEqual(T.parseDateTime('2025-01-02 25:00:00').ok, false);
  assert.match(T.parseDateTime('明天').message, /格式不对/);
  assert.match(T.parseDateTime('').message, /请先输入/);
});

// ---------- JSON ----------
test('JSON：格式化 2/4 空格、压缩、校验', () => {
  const src = '{"a":1,"b":[1,2,{"c":null}],"d":"中文"}';
  assert.strictEqual(J.run(src, 'format', 2).text, JSON.stringify(JSON.parse(src), null, 2));
  assert.strictEqual(J.run(src, 'format', 4).text, JSON.stringify(JSON.parse(src), null, 4));
  assert.strictEqual(J.run('{\n  "a": 1,\n  "b": [ 1, 2 ]\n}', 'minify').text, '{"a":1,"b":[1,2]}');
  const c = J.run(src, 'check');
  assert.ok(c.ok);
  assert.match(c.message, /对象，3 个属性/);
  assert.match(J.run('[1,2,3]', 'check').message, /数组，3 项/);
  assert.match(J.run('42', 'check').message, /单个值/);
});

test('JSON：空输入与非法输入给出行列', () => {
  assert.match(J.run('').message, /请先输入/);
  assert.match(J.run('   \n ').message, /请先输入/);
  const r = J.run('{\n  "a": 1,\n  "b": }\n');
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.line, 3);
  assert.strictEqual(r.column, 8);
  assert.match(r.message, /第 3 行第 8 列/);
  const single = J.run("{'a':1}");
  assert.strictEqual(single.line, 1);
  assert.strictEqual(single.column, 2);
  assert.match(single.message, /双引号/);
  assert.match(J.run('{"a":1,}').message, /双引号|意外/);
  assert.match(J.run('[1,2').message, /文本意外结束/);
  assert.match(J.run('{"a":1} x').message, /已经结束/);
  assert.match(J.run('{"a":"b').message, /引号/);
  assert.match(J.run('01').message, /已经结束|数字/);
  assert.match(J.run('{"a":"\\x"}').message, /转义/);
  assert.match(J.run('"tab\there"').message, /换行|控制/);
  assert.strictEqual(J.run('undefined').ok, false);
});

test('JSON：自带校验器与 JSON.parse 对常见样例结论一致', () => {
  const good = ['{}', '[]', '0', '-1.5e+3', 'true', 'null', '"x\\u4e2d"', '[{"a":[]}]', ' \n{"k" : [1 , 2]}\n'];
  const bad = ['', '{', '[1,]', '{"a"}', '{a:1}', '1.', '.5', '+1', '"a', '[1 2]', 'nul', '{"a":1}}', '[,1]'];
  good.forEach((s) => {
    assert.strictEqual(J.validate(s).ok, true, s);
    JSON.parse(s);
  });
  bad.forEach((s) => {
    assert.strictEqual(J.validate(s).ok, false, JSON.stringify(s));
    assert.throws(() => JSON.parse(s));
  });
});

test('JSON：大对象（1 万项）能处理，深层嵌套不崩溃', () => {
  const arr = Array.from({ length: 10000 }, (_, i) => ({ id: i, name: '张三' + i }));
  const r = J.run(JSON.stringify(arr), 'format');
  assert.ok(r.ok);
  assert.match(r.message, /数组，10000 项/);
  const deep = '['.repeat(600) + ']'.repeat(600);
  const d = J.run(deep, 'check');
  assert.strictEqual(d.ok, false);
  assert.match(d.message, /嵌套/);
});

test('lineCol：换行符 \\r\\n 按一行计', () => {
  assert.deepStrictEqual(J.lineCol('ab\r\ncd', 4), { line: 2, column: 1 });
  assert.deepStrictEqual(J.lineCol('abc', 0), { line: 1, column: 1 });
});

// ---------- 字数统计 ----------
test('字数：空串全 0', () => {
  assert.deepStrictEqual(W.count(''), { chars: 0, charsNoSpace: 0, cjk: 0, words: 0, lines: 0, paragraphs: 0 });
  assert.strictEqual(W.count('  \n ').lines, 0);
});

test('字数：中英混合', () => {
  const c = W.count("你好，world! Hello 世界 123\n第二行 don't stop");
  assert.strictEqual(c.cjk, 7); // 你好 世界 第二行
  assert.strictEqual(c.words, 5); // world Hello 123 don't stop
  assert.strictEqual(c.lines, 2);
  assert.strictEqual(c.paragraphs, 1);
  assert.strictEqual(c.chars, Array.from("你好，world! Hello 世界 123\n第二行 don't stop").length);
});

test('字数：emoji 按码点算 1 个，不含空格统计去掉所有空白', () => {
  const c = W.count('a😀 b\tc\n');
  assert.strictEqual(c.chars, 7);
  assert.strictEqual(c.charsNoSpace, 4);
  assert.strictEqual(c.lines, 1); // 末尾换行不算一行
  assert.strictEqual(W.count('😀😀').chars, 2);
  assert.strictEqual(W.count('𠮷').cjk, 1); // 扩展区汉字
});

test('字数：行数与段落数（含 \\r\\n、多个空行）', () => {
  assert.strictEqual(W.count('a\r\nb\r\nc').lines, 3);
  assert.strictEqual(W.count('a\n\nb').lines, 3);
  assert.strictEqual(W.count('a\n\nb').paragraphs, 2);
  assert.strictEqual(W.count('a\n\n\n\nb\n  \nc').paragraphs, 3);
  assert.strictEqual(W.count('\n\n甲').paragraphs, 1);
});

test('字数：展示行与复制文字', () => {
  const c = W.count('你好 world');
  assert.deepStrictEqual(
    W.rows(c).map((r) => r.label),
    ['字符数', '不含空格', '中文字', '英文词', '行数', '段落数']
  );
  assert.match(W.toText(c), /中文字：2\n英文词：1/);
});

// ---------- 去重排序 ----------
test('去重：保留首次出现的顺序', () => {
  const r = X.process('b\na\nb\nc\na', { dedupe: true });
  assert.strictEqual(r.text, 'b\na\nc');
  assert.strictEqual(r.before, 5);
  assert.strictEqual(r.after, 3);
  assert.strictEqual(r.removed, 2);
});

test('去重：忽略大小写、trim、去空行的组合', () => {
  assert.strictEqual(X.process('A\na\nB', { dedupe: true, ignoreCase: true }).text, 'A\nB');
  assert.strictEqual(X.process('A\na', { dedupe: true }).text, 'A\na');
  assert.strictEqual(X.process(' x \nx\n\n  \ny', { trim: true, removeEmpty: true, dedupe: true }).text, 'x\ny');
  assert.strictEqual(X.process(' x \nx', { dedupe: true }).after, 2);
  assert.strictEqual(X.process('a\n\nb', { removeEmpty: true }).text, 'a\nb');
  assert.strictEqual(X.process('a\r\nb', {}).text, 'a\nb');
});

test('排序：正序、倒序，中文按拼音', () => {
  assert.strictEqual(X.process('c\na\nb', { sort: 'asc' }).text, 'a\nb\nc');
  assert.strictEqual(X.process('c\na\nb', { sort: 'desc' }).text, 'c\nb\na');
  assert.strictEqual(X.process('张三\n李四\n王五', { sort: 'asc' }).text, '李四\n王五\n张三');
  assert.strictEqual(X.process('张三\n李四\n王五', { sort: 'desc' }).text, '张三\n王五\n李四');
  assert.strictEqual(X.process('b\na', { sort: 'none' }).text, 'b\na');
});

test('去重排序：空输入提示', () => {
  assert.match(X.process('').message, /请先输入/);
  assert.match(X.process(' \n ').message, /请先输入/);
});

// ---------- 大小写 ----------
test('大小写：大写、小写、首字母大写', () => {
  assert.strictEqual(C.convert('Hello World', 'upper').text, 'HELLO WORLD');
  assert.strictEqual(C.convert('Hello World', 'lower').text, 'hello world');
  assert.strictEqual(C.convert("hELLO wORLD, it's ok", 'title').text, "Hello World, It's Ok");
  assert.strictEqual(C.convert('你好 abc', 'upper').text, '你好 ABC');
});

test('大小写：驼峰、下划线、短横线互转', () => {
  assert.strictEqual(C.convert('hello world foo', 'camel').text, 'helloWorldFoo');
  assert.strictEqual(C.convert('hello_world-foo', 'camel').text, 'helloWorldFoo');
  assert.strictEqual(C.convert('helloWorldFoo', 'snake').text, 'hello_world_foo');
  assert.strictEqual(C.convert('helloWorldFoo', 'kebab').text, 'hello-world-foo');
  assert.strictEqual(C.convert('hello_world_foo', 'kebab').text, 'hello-world-foo');
  assert.strictEqual(C.convert('hello-world-foo', 'snake').text, 'hello_world_foo');
  assert.strictEqual(C.convert('HTTPServer', 'snake').text, 'http_server');
  assert.strictEqual(C.convert('userID2Name', 'snake').text, 'user_id2_name');
  assert.strictEqual(C.convert('Hello World', 'camel').text, 'helloWorld');
  // 往返
  const camel = C.convert('get user name', 'camel').text;
  assert.strictEqual(C.convert(C.convert(camel, 'snake').text, 'camel').text, camel);
});

test('大小写：多行逐行转换并保留换行；空输入与未知模式提示', () => {
  assert.strictEqual(C.convert('a b\nc d\r\ne f', 'snake').text, 'a_b\nc_d\r\ne_f');
  assert.match(C.convert('', 'upper').message, /请先输入/);
  assert.match(C.convert('abc', 'xxx').message, /请选择/);
  assert.strictEqual(C.MODES.length, 6);
});
