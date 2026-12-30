'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSSEParser, parseSSEText, createNDJSONParser } = require('../js/core/sse.js');

function collect(chunks) {
  const events = [];
  const comments = [];
  const p = createSSEParser((e) => events.push(e), { onComment: (c) => comments.push(c) });
  chunks.forEach((c) => p.feed(c));
  p.end();
  return { events, comments };
}

test('单个事件与多个 data 行用换行连接', () => {
  const { events } = collect(['data: a\ndata: b\n\n']);
  assert.equal(events.length, 1);
  assert.equal(events[0].data, 'a\nb');
  assert.equal(events[0].type, 'message');
});

test('分包：一个事件被切成很多块（含逐字符切分）', () => {
  const text = 'event: content_block_delta\ndata: {"x":1}\n\ndata: second\n\n';
  const byChar = collect(text.split(''));
  assert.deepEqual(
    byChar.events.map((e) => [e.type, e.data]),
    [
      ['content_block_delta', '{"x":1}'],
      ['message', 'second']
    ]
  );
  const halves = collect([text.slice(0, 13), text.slice(13, 30), text.slice(30)]);
  assert.deepEqual(halves.events, byChar.events);
});

test('跨块的 CRLF：\\r 在块尾、\\n 在下一块开头，不会多出空行', () => {
  const { events } = collect(['data: a\r', '\ndata: b\r\n\r', '\n']);
  assert.equal(events.length, 1);
  assert.equal(events[0].data, 'a\nb');
});

test('只用 \\r 作为行结束符也能解析', () => {
  const { events } = collect(['data: x\r\rdata: y\r\r']);
  assert.deepEqual(
    events.map((e) => e.data),
    ['x', 'y']
  );
});

test('注释行（冒号开头）被忽略，并回调给 onComment', () => {
  const { events, comments } = collect([': keep-alive\n\n: ping\ndata: ok\n\n']);
  assert.deepEqual(
    events.map((e) => e.data),
    ['ok']
  );
  assert.deepEqual(comments, ['keep-alive', 'ping']);
});

test('多个空行不会派发空事件；data 为空字符串时仍派发', () => {
  const { events } = collect(['\n\n\n', 'data:\n\n', '\n\n']);
  assert.equal(events.length, 1);
  assert.equal(events[0].data, '');
});

test('冒号后只去掉一个空格；没有冒号的行视为字段名', () => {
  const { events } = collect(['data:  two spaces\n\ndata\n\n']);
  assert.equal(events[0].data, ' two spaces');
  assert.equal(events[1].data, '');
});

test('id 与 retry 字段；未知字段忽略', () => {
  const { events } = collect(['id: 42\nretry: 3000\nfoo: bar\ndata: x\n\n', 'retry: abc\ndata: y\n\n']);
  assert.equal(events[0].id, '42');
  assert.equal(events[0].retry, 3000);
  assert.equal(events[1].id, '42', 'id 会延续到后续事件');
  assert.equal(events[1].retry, 3000, '非数字的 retry 忽略');
});

test('开头的 BOM 被去掉', () => {
  const { events } = collect(['\uFEFFdata: hi\n\n']);
  assert.equal(events[0].data, 'hi');
});

test('流结束时没有空行的最后一个事件也会派发（兼容不规范的服务器）', () => {
  const { events } = collect(['data: [DONE]']);
  assert.equal(events.length, 1);
  assert.equal(events[0].data, '[DONE]');
});

test('OpenAI 风格：data 行与 [DONE]', () => {
  const events = parseSSEText(
    'data: {"choices":[{"delta":{"content":"你"}}]}\n\ndata: {"choices":[{"delta":{"content":"好"}}]}\n\ndata: [DONE]\n\n'
  );
  assert.equal(events.length, 3);
  assert.equal(events[2].data, '[DONE]');
});

test('Anthropic 风格：event + data，包括 error 事件', () => {
  const events = parseSSEText(
    'event: message_start\ndata: {"type":"message_start"}\n\nevent: ping\ndata: {"type": "ping"}\n\nevent: error\ndata: {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}\n\n'
  );
  assert.deepEqual(
    events.map((e) => e.type),
    ['message_start', 'ping', 'error']
  );
  assert.match(events[2].data, /overloaded_error/);
});

test('长行分很多块到达时也只扫描一次（性能回归保护）', () => {
  const big = 'x'.repeat(200000);
  const chunks = [];
  const line = 'data: ' + big + '\n\n';
  for (let i = 0; i < line.length; i += 997) chunks.push(line.slice(i, i + 997));
  const started = Date.now();
  const { events } = collect(chunks);
  assert.equal(events[0].data.length, big.length);
  assert.ok(Date.now() - started < 1000);
});

test('NDJSON：分包、空行、非法行', () => {
  const objs = [];
  const bad = [];
  const p = createNDJSONParser(
    (o) => objs.push(o),
    (line) => bad.push(line)
  );
  p.feed('{"a":1}\n\n{"b"');
  p.feed(':2}\nnot json\n{"c":3}');
  p.end();
  assert.deepEqual(objs, [{ a: 1 }, { b: 2 }, { c: 3 }]);
  assert.deepEqual(bad, ['not json']);
});
