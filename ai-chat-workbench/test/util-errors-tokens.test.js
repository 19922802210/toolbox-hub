'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const U = require('../js/core/util.js');
const E = require('../js/core/errors.js');
const T = require('../js/core/tokens.js');
const { fakeKey } = require('./helpers.js');

test('escapeHtml 转义全部特殊字符', () => {
  assert.equal(U.escapeHtml('<a href="x">\'&`</a>'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#96;&lt;/a&gt;');
  assert.equal(U.escapeHtml(null), '');
  assert.equal(U.escapeHtml(12), '12');
});

test('Key 掩码：短 Key 整体遮住，长 Key 只露头尾', () => {
  assert.equal(U.maskKey(''), '');
  assert.equal(U.maskKey('abc'), '••••');
  assert.equal(U.maskKey('12345678'), '••••');
  assert.equal(U.maskKey('abcdefghijkl'), 'ab••••kl');
  const k = fakeKey('mask');
  const m = U.maskKey(k);
  assert.ok(m.startsWith(k.slice(0, 4)) && m.endsWith(k.slice(-4)));
  assert.ok(!m.includes(k.slice(4, -4)));
});

test('maskSecrets：已知 Key、Bearer 令牌、sk- 形态都被掩码', () => {
  const k = fakeKey('ms');
  const text = 'key ' + k + ' header Bearer ' + 'abcdef123456ghijkl' + ' other ' + ['sk', 'zzzzzzzzzzzz1234'].join('-');
  const out = U.maskSecrets(text, [k, 'short']);
  assert.ok(!out.includes(k));
  assert.ok(!out.includes('abcdef123456ghijkl'));
  assert.ok(!out.includes('zzzzzzzzzzzz1234'));
  assert.match(out, /Bearer ••••/);
});

test('时间、耗时、数字、字节格式化', () => {
  const ts = new Date(2026, 0, 2, 3, 4, 5).getTime();
  assert.equal(U.formatDateTime(ts), '2026-01-02 03:04');
  assert.equal(U.formatDateTime(ts, true), '2026-01-02 03:04:05');
  assert.equal(U.formatDateTime(NaN), '');
  assert.equal(U.formatDuration(350), '350 ms');
  assert.equal(U.formatDuration(1234), '1.2 s');
  assert.equal(U.formatDuration(125000), '2m 05s');
  assert.equal(U.formatDuration(null), '—');
  assert.equal(U.formatNumber(1234567), '1,234,567');
  assert.equal(U.formatBytes(2048), '2.0 KB');
  assert.equal(U.formatBytes(5 * 1024 * 1024), '5.0 MB');
});

test('本机地址与 CSP 放行规则', () => {
  assert.ok(U.isLocalUrl('http://localhost:11434'));
  assert.ok(U.isLocalUrl('http://127.0.0.1:1234/v1'));
  assert.ok(!U.isLocalUrl('https://api.example.com'));
  assert.ok(U.isAllowedByCsp('https://api.example.com/v1'));
  assert.ok(U.isAllowedByCsp('http://localhost:11434'));
  assert.ok(U.isAllowedByCsp('http://127.0.0.1:8080'));
  assert.ok(!U.isAllowedByCsp('http://192.168.1.10:11434'), '局域网 http 被 CSP 拦截');
  assert.ok(!U.isAllowedByCsp('http://[::1]:11434'), 'CSP 不支持 IPv6 字面量');
  assert.ok(!U.isAllowedByCsp('ftp://example.com'));
});

test('标题提取与字数统计', () => {
  assert.equal(U.titleFromText('## 你好\n**世界**'), '你好 世界');
  assert.equal(U.titleFromText('一二三四五六七八九十一二三四五六七八九十一二三四五六', 10), '一二三四五六七八九十…');
  // 按显示宽度截取：英文字母算半个中文字宽，英文标题能保留更多字
  assert.equal(U.titleFromText('How do I make a weekly study plan I can stick to?', 10), 'How do I make a week…');
  assert.equal(U.titleFromText('How do I make a weekly study plan?'), 'How do I make a weekly study plan?');
  assert.equal(U.titleFromText('学习 plan 计划', 4), '学习 pla…', '中英混排按宽度累计');
  assert.equal(U.countChars('a b\n中文😀'), 5);
  assert.ok(U.uid('m').startsWith('m_'));
  assert.notEqual(U.uid(), U.uid());
});

test('错误分类：HTTP 状态码 → 人话类别', () => {
  const k = (s, d) => E.classifyHttp(s, d || '').kind;
  assert.equal(k(401), 'auth');
  assert.equal(k(402), 'payment');
  assert.equal(k(403), 'forbidden');
  assert.equal(k(404), 'not_found');
  assert.equal(k(405), 'not_found');
  assert.equal(k(408), 'timeout');
  assert.equal(k(413), 'too_large');
  assert.equal(k(429), 'rate_limit');
  assert.equal(k(429, 'You exceeded your current quota'), 'quota');
  assert.equal(k(429, '余额不足'), 'quota');
  assert.equal(k(400, "This model's maximum context length is 8192 tokens"), 'too_large');
  assert.equal(k(400, 'Insufficient Balance'), 'payment');
  assert.equal(k(400, 'invalid model'), 'bad_request');
  assert.equal(k(422), 'bad_request');
  assert.equal(k(500), 'server');
  assert.equal(k(503, 'Overloaded'), 'overloaded');
  assert.equal(k(529), 'overloaded');
  assert.equal(k(504), 'timeout');
  assert.equal(k(418), 'unknown');
  E.KINDS.forEach((kind) => assert.equal(typeof kind, 'string'));
});

test('网络异常分类：超时 / 停止 / 离线 / CSP / CORS 或网络不通', () => {
  const c = (ctx, err) => E.classifyFetchError(err || new TypeError('Failed to fetch'), ctx).kind;
  assert.equal(c({ timedOut: true }), 'timeout');
  assert.equal(c({ aborted: true }), 'aborted');
  assert.equal(c({}, new DOMException('x', 'AbortError')), 'aborted');
  assert.equal(c({ online: false }), 'offline');
  assert.equal(c({ cspBlocked: true }), 'csp');
  assert.equal(c({}), 'network');
});

test('服务器错误说明提取：多种格式，掩码，截断，HTML 去标签', () => {
  const k = fakeKey('err');
  assert.equal(E.extractServerMessage({ error: { message: 'bad', code: 'x1' } }), 'bad (x1)');
  assert.equal(E.extractServerMessage('{"error":"model not found"}'), 'model not found');
  assert.equal(E.extractServerMessage({ message: 'm' }), 'm');
  assert.equal(E.extractServerMessage({ detail: 'd' }), 'd');
  assert.equal(E.extractServerMessage({ errors: [{ message: 'first' }] }), 'first');
  assert.equal(
    E.extractServerMessage({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }),
    'Overloaded'
  );
  assert.equal(E.extractServerMessage('<html><body><h1>502 Bad Gateway</h1></body></html>'), '502 Bad Gateway');
  assert.ok(!E.extractServerMessage('Incorrect API key: ' + k, [k]).includes(k));
  assert.ok(E.extractServerMessage('x'.repeat(1000)).length <= 301);
  assert.ok(E.rejectsStreamOptions('Unknown parameter: stream_options'));
  assert.ok(!E.rejectsStream('Unknown parameter: stream_options'));
  assert.ok(E.rejectsStream('streaming is not supported'));
  const err = new E.ChatError({ kind: 'auth', status: 401, detail: 'x' });
  assert.equal(err.kind, 'auth');
  assert.ok(err instanceof Error);
});

test('Token 粗估：中文按字、英文按约 4 字符、空白不计', () => {
  assert.equal(T.estimateTokens(''), 0);
  assert.equal(T.estimateTokens('你好世界'), 4);
  assert.equal(T.estimateTokens('hello'), 1);
  assert.equal(T.estimateTokens('hi there'), 2);
  assert.equal(T.estimateTokens('internationalization'), 5);
  assert.equal(T.estimateTokens('a, b.'), 4);
  assert.equal(T.estimateTokens('😀'), 2);
  const n = T.estimateTokens('The quick brown fox jumps over the lazy dog. 敏捷的棕色狐狸跳过了懒狗。');
  assert.ok(n > 20 && n < 40, String(n));
  assert.equal(T.estimateMessages([{ content: '你好' }], '系统'), 2 + 4 + 2 + 4);
});

test('上下文选择：条数限制、Token 上限、跳过出错和空的助手消息、不以助手开头', () => {
  const h = [
    { role: 'user', content: '一' },
    { role: 'assistant', content: '二', status: 'done' },
    { role: 'user', content: '三' },
    { role: 'assistant', content: '', status: 'error' },
    { role: 'assistant', content: '部分', status: 'stopped' },
    { role: 'user', content: '四' }
  ];
  const all = T.selectContext(h, {});
  assert.deepEqual(
    all.messages.map((m) => m.content),
    ['一', '二', '三', '部分', '四']
  );
  const two = T.selectContext(h, { limit: 2 });
  assert.deepEqual(
    two.messages.map((m) => m.content),
    ['四'],
    '最近 2 条是「部分」「四」，以助手开头时去掉助手'
  );
  assert.equal(two.dropped, 4);
  const tl = T.selectContext(
    [
      { role: 'user', content: 'x'.repeat(400) },
      { role: 'assistant', content: 'y' },
      { role: 'user', content: '最后' }
    ],
    {
      tokenLimit: 30
    }
  );
  assert.deepEqual(
    tl.messages.map((m) => m.content),
    ['最后']
  );
  const one = T.selectContext([{ role: 'user', content: 'z'.repeat(4000) }], { tokenLimit: 10 });
  assert.equal(one.messages.length, 1, '当前问题永远保留');
  assert.ok(one.tokens > 10);
});
