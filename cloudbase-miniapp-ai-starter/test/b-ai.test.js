const test = require('node:test');
const assert = require('node:assert');
// 模拟 SDK 抛出的普通对象（不是 Error 实例）
const plain = (o) => o;
const { memory } = require('./helpers');
const { createUsage } = require('../services/usage');
const { createAi } = require('../services/ai');
const core = require('../services/ai-core');
const { modelStatus, resolveModel } = require('../config/models');

// 构造一个带假 wx 的 ai；handlers 决定 SDK 行为
function make(handlers = {}, extra = {}) {
  const { storage } = memory();
  const usage = createUsage(storage);
  const calls = { generate: [], stream: [] };
  const model = {
    generateText: async (req) => {
      calls.generate.push(req);
      return handlers.generate
        ? handlers.generate(req)
        : {
            choices: [{ message: { content: '你好' } }],
            usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 }
          };
    }
  };
  if (handlers.stream !== null) {
    model.streamText = async (req) => {
      calls.stream.push(req);
      return handlers.stream(req);
    };
  }
  const wx = {
    cloud: { extend: { AI: { createModel: () => model } } },
    getAppBaseInfo: () => ({ SDKVersion: '3.17.4' })
  };
  const ai = createAi(Object.assign({ wx, usage, isDemo: () => false }, extra));
  return { ai, usage, calls };
}

// 生成一个按块吐文本的异步迭代器
const textStream = (chunks, opts = {}) => ({
  textStream: {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        next: async () => {
          if (opts.hang && i === opts.hangAt) return new Promise(() => {});
          if (opts.failAt === i) throw new Error('boom');
          return i < chunks.length ? { value: chunks[i++], done: false } : { done: true };
        },
        return: async () => {
          if (opts.onReturn) opts.onReturn();
          return { done: true };
        }
      };
    }
  }
});
const msgs = [{ role: 'user', content: '你好' }];

test('chat：成功、用量、温度参数去掉重试', async () => {
  let n = 0;
  const { ai, usage, calls } = make({
    generate: async () => {
      if (++n === 1) throw plain({ statusCode: 400, message: 'invalid temperature' });
      return { choices: [{ message: { content: 'ok' } }] };
    }
  });
  const r = await ai.chat({ model: 'hy4-flash', messages: msgs, temperature: 0.7 });
  assert.strictEqual(r.text, 'ok');
  assert.strictEqual(calls.generate[0].temperature, 0.7);
  assert.strictEqual(calls.generate[1].temperature, undefined);
  assert.strictEqual(usage.summary().total.calls, 1);
  await ai.chat({ model: 'hy4-flash', messages: msgs, temperature: 0.7 });
  assert.strictEqual(calls.generate[2].temperature, undefined, '本次启动不再带温度');
});

test('chat：真实用量优先于估算', async () => {
  const { ai } = make();
  const r = await ai.chat({ model: 'hy4', messages: msgs });
  assert.deepStrictEqual([r.usage.totalTokens, r.usage.estimated], [5, false]);
});

test('stream：成功并按块回调、用量为估算', async () => {
  const { ai, usage } = make({ stream: () => textStream(['你', '好', '啊']) });
  const seen = [];
  const t = ai.stream({ model: 'hy4-flash', messages: msgs, onText: (d, full) => seen.push(full) });
  const r = await t.done;
  assert.strictEqual(r.text, '你好啊');
  assert.deepStrictEqual([r.stopped, r.degraded, r.usage.estimated], [false, false, true]);
  assert.strictEqual(seen[seen.length - 1], '你好啊');
  assert.strictEqual(usage.summary().total.calls, 1);
});

test('stream：停止后保留已生成文本并调用 iterator.return', async () => {
  let returned = false;
  const { ai } = make({
    stream: () =>
      textStream(['甲', '乙'], {
        hang: true,
        hangAt: 2,
        onReturn: () => {
          returned = true;
        }
      })
  });
  let t;
  t = ai.stream({
    model: 'hy4-flash',
    messages: msgs,
    onText: (d, full) => {
      if (full === '甲乙') t.stop();
    }
  });
  const r = await t.done;
  assert.deepStrictEqual([r.text, r.stopped], ['甲乙', true]);
  assert.ok(returned);
});

test('stream：没有 streamText 时降级为 chat 并标记 degraded', async () => {
  const { ai, calls } = make({ stream: null });
  let reason = '';
  const r = await ai.stream({
    model: 'hy4-flash',
    messages: msgs,
    onDegrade: (x) => {
      reason = x;
    }
  }).done;
  assert.deepStrictEqual([r.degraded, r.text, reason], [true, '你好', 'no-stream']);
  assert.strictEqual(calls.generate.length, 1);
});

test('stream：textStream 缺失时降级', async () => {
  const { ai } = make({ stream: () => ({}) });
  const r = await ai.stream({ model: 'hy4-flash', messages: msgs }).done;
  assert.strictEqual(r.degraded, true);
});

test('stream：首包超时只报 E_TIMEOUT，不降级、不重发', async () => {
  const { ai, calls } = make({ stream: () => new Promise(() => {}) });
  await assert.rejects(
    ai.stream({ model: 'hy4-flash', messages: msgs, timeoutMs: 30 }).done,
    (e) => e.code === 'E_TIMEOUT'
  );
  assert.strictEqual(calls.generate.length, 0);
  assert.strictEqual(calls.stream.length, 1);
});

test('stream：额度错误原样抛出，不降级', async () => {
  const { ai, calls } = make({
    stream: () => {
      throw new Error('quota exceeded');
    }
  });
  await assert.rejects(ai.stream({ model: 'hy4-flash', messages: msgs }).done, (e) => e.code === 'E_QUOTA');
  assert.strictEqual(calls.generate.length, 0);
});

test('stream：流结束没有文本报 E_EMPTY', async () => {
  const { ai } = make({ stream: () => textStream([]) });
  await assert.rejects(ai.stream({ model: 'hy4-flash', messages: msgs }).done, (e) => e.code === 'E_EMPTY');
});

test('stream：中途失败保留已有文本，不重发', async () => {
  const { ai, calls } = make({ stream: () => textStream(['甲', '乙'], { failAt: 2 }) });
  const r = await ai.stream({ model: 'hy4-flash', messages: msgs }).done;
  assert.strictEqual(r.text, '甲乙');
  assert.ok(r.error);
  assert.strictEqual(calls.stream.length, 1);
  assert.strictEqual(calls.generate.length, 0);
});

test('stream：温度被拒绝时去参重试一次', async () => {
  let n = 0;
  const { ai, calls } = make({
    stream: () => {
      if (++n === 1) throw plain({ statusCode: 400, message: 'temperature not support' });
      return textStream(['好']);
    }
  });
  const r = await ai.stream({ model: 'hy4-flash', messages: msgs, temperature: 0.5 }).done;
  assert.strictEqual(r.text, '好');
  assert.strictEqual(calls.stream[0].data.temperature, 0.5);
  assert.strictEqual(calls.stream[1].data.temperature, undefined);
});

test('image：成功、记用量；超时 E_TIMEOUT；onSlow 触发', async () => {
  const img = { choices: [{ delta: { image: { url: 'https://x.test/a.png', width: 8, height: 8 } } }] };
  const a = make({ generate: async () => img });
  const r = await a.ai.image({ prompt: '一只猫' });
  assert.strictEqual(r.url, 'https://x.test/a.png');
  assert.strictEqual(a.usage.summary().total.images, 1);
  assert.strictEqual(a.calls.generate[0].size, '1024x1024');

  const b = make({ generate: () => new Promise(() => {}) });
  await assert.rejects(b.ai.image({ prompt: 'x', timeoutMs: 30 }), (e) => e.code === 'E_TIMEOUT');

  // 注入定时器验证 onSlow 在 90 秒触发
  const timers = [];
  const c = make(
    { generate: () => new Promise(() => {}) },
    {
      setTimeout: (fn, ms) => {
        timers.push({ fn, ms });
        return timers.length;
      },
      clearTimeout: () => {}
    }
  );
  let slow = false;
  c.ai
    .image({
      prompt: 'x',
      onSlow: () => {
        slow = true;
      }
    })
    .catch(() => {});
  await new Promise((r) => setImmediate(r));
  const t = timers.find((x) => x.ms === 90000);
  assert.ok(t);
  t.fn();
  assert.ok(slow);
});

test('image：基础库低于 3.17.4 报 E_SDK_MISSING', async () => {
  const { ai } = make();
  const old = createAi({
    wx: { cloud: { extend: { AI: { createModel: () => ({}) } } }, getAppBaseInfo: () => ({ SDKVersion: '3.10.0' }) },
    usage: { record() {} },
    isDemo: () => false
  });
  assert.strictEqual(old.support().image, false);
  await assert.rejects(old.image({ prompt: 'x' }), (e) => e.code === 'E_SDK_MISSING');
  assert.strictEqual(ai.support().image, true);
});

test('support：没有 wx.cloud.extend 时 text 为 false', () => {
  const ai = createAi({ wx: {}, usage: { record() {} }, isDemo: () => false });
  assert.strictEqual(ai.support().text, false);
});

test('模型期次：不可抵扣或已下线时 ai 内换成替代模型并回调提示，不发旧模型', async () => {
  const at = (iso) => Date.parse(iso);
  const after = at('2027-01-22T00:00:00+08:00') + 1000;
  assert.strictEqual(modelStatus('deepseek-v4.1-flash', after), 'retired');
  assert.strictEqual(modelStatus('deepseek-v4.1-flash', at('2027-01-12T00:00:00+08:00')), 'noquota');
  assert.strictEqual(modelStatus('deepseek-v4.1-flash', at('2026-12-30T12:00:00+08:00')), 'soon');
  assert.strictEqual(modelStatus('deepseek-v4.1-flash-1017', 0), 'ok');
  assert.strictEqual(modelStatus('deepseek-v4.1-flash-1214', at('2026-12-31T23:59:59+08:00')), 'upcoming');
  assert.strictEqual(modelStatus('deepseek-v4.1-flash-1214', at('2027-01-01T00:00:00+08:00')), 'ok');
  assert.deepStrictEqual(resolveModel('deepseek-v4.1-flash-1017', after), {
    model: 'deepseek-v4.1-flash-1214',
    replaced: true,
    reason: 'retired'
  });
  assert.deepStrictEqual(resolveModel('deepseek-v4.1-flash-1214', at('2026-12-30T00:00:00+08:00')), {
    model: 'hy4-flash',
    replaced: true,
    reason: 'upcoming'
  });
  assert.deepStrictEqual(resolveModel('not-exist', 0), { model: 'hy4-flash', replaced: true, reason: 'retired' });

  const { ai, calls } = make({ stream: () => textStream(['好']) }, { now: () => after });
  const notes = [];
  const r = await ai.chat({
    model: 'deepseek-v4.1-flash',
    messages: msgs,
    onModelReplaced: (a, b) => notes.push([a, b])
  });
  assert.strictEqual(r.model, 'deepseek-v4.1-flash-1214');
  assert.strictEqual(calls.generate[0].model, 'deepseek-v4.1-flash-1214');
  assert.deepStrictEqual(notes, [['deepseek-v4.1-flash', 'deepseek-v4.1-flash-1214']]);
  const s = await ai.stream({
    model: 'deepseek-v4.1-flash-1017',
    messages: msgs,
    onModelReplaced: (a, b) => notes.push([a, b])
  }).done;
  assert.strictEqual(s.model, 'deepseek-v4.1-flash-1214');
  assert.strictEqual(calls.stream[0].data.model, 'deepseek-v4.1-flash-1214');
  assert.strictEqual(notes.length, 2);
});

test('mock：默认假数据与注入失败', async () => {
  const { ai } = make();
  ai.setMock(true);
  assert.ok((await ai.chat({ model: 'hy4-flash', messages: msgs })).text.includes('张三'));
  const s = await ai.stream({ model: 'hy4-flash', messages: msgs }).done;
  assert.ok(s.text.includes('示例回复'));
  ai.setMock({
    chat: () => {
      throw new Error('quota exceeded');
    }
  });
  await assert.rejects(ai.chat({ model: 'hy4-flash', messages: msgs }), (e) => e.code === 'E_QUOTA');
  ai.setMock(null);
});

test('normalizeError：状态码优先', () => {
  const code = (e) => core.normalizeError(e).code;
  assert.strictEqual(code({ statusCode: 401 }), 'E_AUTH');
  assert.strictEqual(code({ status: 403 }), 'E_AUTH');
  assert.strictEqual(code({ code: 422 }), 'E_MODERATION');
  assert.strictEqual(code({ code: 429, message: 'quota exceeded' }), 'E_RATE');
  assert.strictEqual(code({ statusCode: 400 }), 'E_PARAM');
  assert.strictEqual(code({ statusCode: 503 }), 'E_SERVER');
});

test('normalizeError：不误判（generateText 含 rate、offline 网络、env/resource/exceed）', () => {
  const code = (m) => core.normalizeError(new Error(m)).code;
  assert.strictEqual(code('TypeError: generateText is not iterable'), 'E_UNKNOWN');
  assert.strictEqual(code('operate failed'), 'E_UNKNOWN');
  assert.strictEqual(code('network offline'), 'E_NET');
  assert.strictEqual(code('you are offline'), 'E_UNKNOWN');
  assert.strictEqual(code('request:fail timeout'), 'E_TIMEOUT');
  assert.strictEqual(code('request:fail url not in domain list'), 'E_NET');
  assert.strictEqual(code('resource loaded'), 'E_UNKNOWN');
  assert.strictEqual(code('env var missing'), 'E_UNKNOWN');
  assert.strictEqual(code('exceed the line'), 'E_UNKNOWN');
});

test('normalizeError：各类文字特征与顺序', () => {
  const code = (m) => core.normalizeError(new Error(m)).code;
  assert.strictEqual(code('rate limit reached'), 'E_RATE');
  assert.strictEqual(code('Too many requests'), 'E_RATE');
  assert.strictEqual(code('quota exceeded'), 'E_QUOTA');
  assert.strictEqual(code('额度已用完'), 'E_QUOTA');
  assert.strictEqual(code('model xx not found'), 'E_MODEL_OFFLINE');
  assert.strictEqual(code('model has been retired'), 'E_MODEL_OFFLINE');
  assert.strictEqual(code('内容审核未通过'), 'E_MODERATION');
  assert.strictEqual(code('createModel is not a function'), 'E_SDK_MISSING');
  assert.strictEqual(code("Cannot read property 'AI' of undefined"), 'E_SDK_MISSING');
  assert.strictEqual(code('Internal Server Error'), 'E_SERVER');
  assert.strictEqual(code('timeout and network'), 'E_TIMEOUT');
  assert.strictEqual(code('invalid temperature'), 'E_PARAM');
  assert.strictEqual(core.normalizeError(core.coded('E_EMPTY', 'x')).code, 'E_EMPTY');
  const e = core.normalizeError(new Error('quota exceeded'));
  assert.deepStrictEqual([e.name, e.retryable], ['AiError', false]);
  assert.strictEqual(core.normalizeError(e), e);
});

test('buildMessages：按轮裁剪、过滤错误消息、末尾未回答的 user 保留', () => {
  const history = [
    { role: 'user', content: 'q1' },
    { role: 'assistant', content: 'a1' },
    { role: 'user', content: 'q2' },
    { role: 'assistant', content: 'bad', error: true },
    { role: 'user', content: 'q3' },
    { role: 'assistant', content: 'a3' },
    { role: 'user', content: 'q4' }
  ];
  const out = core.buildMessages({ systemPrompt: 'sys', history, userText: 'now', rounds: 2 });
  assert.deepStrictEqual(
    out.map((m) => m.content),
    ['sys', 'q3', 'a3', 'q4', 'now']
  );
});

test('保证只有 services/ai.js 访问 wx.cloud.extend', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = path.join(__dirname, '..');
  const hits = [];
  (function walk(dir) {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', '.kiro', 'test'].includes(f.name)) continue;
      const p = path.join(dir, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.(js|wxml)$/.test(f.name) && /cloud\.extend/.test(fs.readFileSync(p, 'utf8')))
        hits.push(path.relative(root, p).replace(/\\/g, '/'));
    }
  })(root);
  assert.deepStrictEqual(hits, ['services/ai.js']);
});
