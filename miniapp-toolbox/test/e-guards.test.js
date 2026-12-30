// 成熟版新增的保护逻辑：单次输入长度上限、模型期次提示、错误码
const test = require('node:test');
const assert = require('node:assert');
const { memory } = require('./helpers');
const { createUsage } = require('../services/usage');
const { createAi } = require('../services/ai');
const core = require('../services/ai-core');
const { estimateTokensSafe, estimateTokens } = require('../utils/token');

function make(extra = {}) {
  const { storage } = memory();
  const calls = { generate: [], stream: [] };
  const model = {
    generateText: async (req) => {
      calls.generate.push(req);
      return { choices: [{ message: { content: '好的' } }] };
    },
    streamText: async (req) => {
      calls.stream.push(req);
      let sent = false;
      return {
        textStream: {
          [Symbol.asyncIterator]: () => ({
            next: async () => (sent ? { done: true } : ((sent = true), { value: '好的', done: false }))
          })
        }
      };
    }
  };
  const wx = {
    cloud: { extend: { AI: { createModel: () => model } } },
    getAppBaseInfo: () => ({ SDKVersion: '3.17.4' })
  };
  const ai = createAi(Object.assign({ wx, usage: createUsage(storage), isDemo: () => false }, extra));
  return { ai, calls };
}

const turn = (i, size) => [
  { role: 'user', content: `问题${i}：` + '字'.repeat(size) },
  { role: 'assistant', content: `回答${i}：` + '答'.repeat(size) }
];

test('保守估算不低于普通估算，中文按字、其他按 3 个字符计', () => {
  assert.strictEqual(estimateTokensSafe('你好'), 2);
  assert.strictEqual(estimateTokensSafe('abcdef'), 2);
  assert.ok(estimateTokensSafe('hello world, this is a test') >= estimateTokens('hello world, this is a test'));
  assert.strictEqual(estimateTokensSafe([{ type: 'text', text: 'ab' }]) > 0, true);
});

test('fitMessages：未超限原样返回', () => {
  const msgs = [{ role: 'system', content: '系统' }, ...turn(1, 10), { role: 'user', content: '最后一问' }];
  const r = core.fitMessages(msgs, 1000);
  assert.strictEqual(r.dropped, 0);
  assert.strictEqual(r.tooLong, false);
  assert.deepStrictEqual(r.messages, msgs);
});

test('fitMessages：超限时保留系统提示词与最后一问，从最早的对话丢起，且对话从用户开始', () => {
  const msgs = [{ role: 'system', content: '系统' }];
  for (let i = 0; i < 6; i++) msgs.push(...turn(i, 100));
  msgs.push({ role: 'user', content: '最后一问' });
  const r = core.fitMessages(msgs, 450);
  assert.ok(r.dropped > 0);
  assert.strictEqual(r.tooLong, false);
  assert.ok(r.tokens <= 450);
  assert.strictEqual(r.messages[0].role, 'system');
  assert.strictEqual(r.messages[1].role, 'user', '裁剪后第一条非系统消息必须是用户');
  assert.strictEqual(r.messages[r.messages.length - 1].content, '最后一问');
  assert.ok(
    r.messages.some((m) => m.content.startsWith('问题5')),
    '保留最近的对话'
  );
  assert.ok(!r.messages.some((m) => m.content.startsWith('问题0')), '丢掉最早的对话');
});

test('fitMessages：只剩系统提示词和最后一问仍超限时 tooLong', () => {
  const r = core.fitMessages(
    [
      { role: 'system', content: '系统' },
      { role: 'user', content: '长'.repeat(500) }
    ],
    100
  );
  assert.strictEqual(r.tooLong, true);
});

test('默认上限远低于官方 50k 风控线', () => {
  assert.ok(core.INPUT_TOKEN_LIMIT <= 40000);
  assert.ok(core.INPUT_TOKEN_LIMIT >= 8000);
});

test('ai.chat / ai.stream：超长历史被裁剪并回调 onTrim，结果带 trimmed', async () => {
  const { ai, calls } = make({ inputTokenLimit: 300 });
  const msgs = [];
  for (let i = 0; i < 5; i++) msgs.push(...turn(i, 60));
  msgs.push({ role: 'user', content: '最后一问' });
  const trims = [];
  const r = await ai.chat({ model: 'hy4-flash', messages: msgs, onTrim: (n) => trims.push(n) });
  assert.ok(r.trimmed > 0);
  assert.strictEqual(trims[0], r.trimmed);
  assert.ok(calls.generate[0].messages.length < msgs.length);
  const s = await ai.stream({ model: 'hy4-flash', messages: msgs, onTrim: (n) => trims.push(n) }).done;
  assert.ok(s.trimmed > 0);
  assert.ok(calls.stream[0].data.messages.length < msgs.length);
});

test('ai.chat / ai.stream：单条输入超限直接拒绝，不发请求', async () => {
  const { ai, calls } = make({ inputTokenLimit: 100 });
  const msgs = [{ role: 'user', content: '长'.repeat(200) }];
  await assert.rejects(
    ai.chat({ model: 'hy4-flash', messages: msgs }),
    (e) => e.code === 'E_INPUT_TOO_LONG' && e.retryable === false
  );
  await assert.rejects(ai.stream({ model: 'hy4-flash', messages: msgs }).done, (e) => e.code === 'E_INPUT_TOO_LONG');
  assert.strictEqual(calls.generate.length + calls.stream.length, 0);
});

test('对话页：被裁剪的回复下方显示提示', () => {
  const L = require('../pages/chat/logic');
  const patch = L.resultToPatch({ text: '好', model: 'hy4', trimmed: 3 });
  assert.strictEqual(patch.trimmed, 3);
  const [m] = L.decorateMessages([Object.assign({ id: 'a', role: 'assistant' }, patch)]);
  assert.match(m.trimText, /省略了较早的 3 条消息/);
  const [n] = L.decorateMessages([{ id: 'b', role: 'assistant', content: 'x' }]);
  assert.strictEqual(n.trimText, '');
});

test('错误码：并发超限归为可重试的频率限制，内容审核与额度不可重试', () => {
  const rate = core.normalizeError({
    code: 'EXCEED_CONCURRENT_REQUEST_LIMIT',
    message: 'exceed concurrent request limit'
  });
  assert.strictEqual(rate.code, 'E_RATE');
  assert.strictEqual(rate.retryable, true);
  assert.strictEqual(core.normalizeError({ statusCode: 422 }).code, 'E_MODERATION');
  assert.strictEqual(core.normalizeError({ message: 'insufficient quota' }).code, 'E_QUOTA');
  assert.strictEqual(core.normalizeError({ message: 'insufficient quota' }).retryable, false);
  assert.strictEqual(core.normalizeError(core.coded('E_INPUT_TOO_LONG', 'x')).code, 'E_INPUT_TOO_LONG');
});
