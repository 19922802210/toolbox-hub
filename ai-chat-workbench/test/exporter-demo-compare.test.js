'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../js/core/exporter.js');
const D = require('../js/core/demo.js');
const C = require('../js/core/compare.js');
const MD = require('../js/core/markdown.js');
const zh = require('../js/i18n/zh-CN.js');
const en = require('../js/i18n/en.js');

function makeT(pack) {
  return (key, params) => {
    let s = pack[key];
    if (s === undefined) throw new Error('缺少文案 ' + key);
    if (params) s = s.replace(/\{(\w+)\}/g, (m, k) => (params[k] !== undefined ? String(params[k]) : m));
    return s;
  };
}

const t = makeT(zh);

function sampleConv() {
  const t0 = new Date(2026, 11, 30, 10, 0, 0).getTime();
  return {
    id: 'c1',
    title: '示例 | 会话',
    createdAt: t0,
    updatedAt: t0 + 60000,
    modelKey: 'p1::model-a',
    params: { temperature: 0.7, topP: null, maxTokens: 512 },
    presetId: 'preset-general',
    systemPrompt: '',
    contextLimit: 20,
    messages: [
      { id: 'u1', role: 'user', content: '写一个 **示例**', createdAt: t0 },
      {
        id: 'a1',
        role: 'assistant',
        content: '```js\nconsole.log("<hi>")\n```',
        reasoning: '先想一想',
        createdAt: t0 + 1000,
        status: 'done',
        model: { providerId: 'p1', providerName: '示例接口', model: 'model-a', type: 'openai' },
        params: { temperature: 0.7, topP: null, maxTokens: 512 },
        stats: {
          ttftMs: 420,
          totalMs: 2100,
          chars: 24,
          usage: { input: 30, output: 12, total: 42 },
          usageEstimated: false
        }
      },
      { id: 'u2', role: 'user', content: '再来', createdAt: t0 + 2000 },
      {
        id: 'a2',
        role: 'assistant',
        content: '',
        createdAt: t0 + 3000,
        status: 'error',
        error: { kind: 'auth', status: 401, detail: 'invalid key' },
        model: { providerId: 'p1', providerName: '示例接口', model: 'model-a' },
        stats: null
      }
    ]
  };
}

function ctx(extra) {
  return Object.assign(
    {
      t,
      now: new Date(2026, 11, 30, 12, 0, 0).getTime(),
      modelLabel: '示例接口 · model-a',
      modelLabelOf: (m) => m.providerName + ' · ' + m.model,
      modelLabelOfKey: (k) => ({ 'demo::demo-fast': '演示 · 快速', 'demo::demo-code': '演示 · 代码' })[k] || k,
      systemPrompt: '你是助手',
      presetName: '通用助手',
      render: (md) => MD.render(md, { copyButton: false }),
      lang: 'zh-CN'
    },
    extra || {}
  );
}

test('会话导出 Markdown：标题、模型、参数、时间、耗时、用量、系统提示词、错误', () => {
  const md = X.conversationToMarkdown(sampleConv(), ctx());
  assert.match(md, /^# 示例 \| 会话\n/);
  assert.match(md, /> 由 AI 聊天工作台导出 · 2026-12-30 12:00/);
  assert.match(md, /\| 模型 \| 示例接口 · model-a \|/);
  assert.match(md, /\| 参数 \| temperature 0\.7 · top_p 默认 · max tokens 512 \|/);
  assert.match(md, /\| 创建时间 \| 2026-12-30 10:00 \|/);
  assert.match(md, /\*\*系统提示词（通用助手）\*\*\n\n> 你是助手/);
  assert.match(md, /### 用户 · 2026-12-30 10:00\n\n写一个 \*\*示例\*\*/);
  assert.match(md, /### 助手 · 示例接口 · model-a · 2026-12-30 10:00/);
  assert.match(md, /<details><summary>思考过程<\/summary>\n\n先想一想\n\n<\/details>/);
  assert.match(md, /```js\nconsole\.log\("<hi>"\)\n```/);
  assert.match(md, /\*首字 420 ms · 总耗时 2\.1 s · 24 字 · 用量（输入 → 输出 tokens） 30 → 12 · temperature 0\.7/);
  assert.match(md, /> 出错：Key 无效.*（invalid key）/);
  assert.ok(md.endsWith('\n'));
});

test('英文导出使用英文文案和标点', () => {
  const md = X.conversationToMarkdown(sampleConv(), ctx({ t: makeT(en), presetName: 'General assistant' }));
  assert.match(md, /\*\*System prompt \(General assistant\)\*\*/);
  assert.match(md, /### User · /);
  assert.match(md, /> Error: The key is invalid.* \(invalid key\)/);
  assert.ok(!/[：（）]/.test(md.replace(/[\u4e00-\u9fff]/g, '')), '英文导出里不应该有中文标点');
});

test('会话导出 HTML：单文件、严格 CSP、无脚本、内容已转义', () => {
  const html = X.conversationToHtml(sampleConv(), ctx());
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'/);
  assert.ok(!/<script/i.test(html));
  assert.ok(!/<button/i.test(html), '导出的 HTML 里不能有假按钮');
  assert.match(html, /<title>示例 \| 会话<\/title>/);
  assert.match(html, /console\.log\(&quot;&lt;hi&gt;&quot;\)/);
  assert.match(html, /<strong>示例<\/strong>/);
  const evil = sampleConv();
  evil.title = '</title><script>alert(1)</script>';
  evil.messages[0].content = '<img src=x onerror=alert(1)>';
  const h2 = X.conversationToHtml(evil, ctx());
  assert.ok(!/<script>alert/.test(h2));
  assert.ok(!/<img/.test(h2));
});

function sampleCompare() {
  const cmp = C.createCompare({
    modelKeys: ['demo::demo-fast', 'demo::demo-code'],
    now: new Date(2026, 11, 30, 9, 0).getTime()
  });
  cmp.title = '';
  cmp.columns.forEach((col, i) => {
    col.messages.push({ id: 'u' + i, role: 'user', content: '比较一下两种做法', createdAt: cmp.createdAt });
    col.messages.push({
      id: 'a' + i,
      role: 'assistant',
      content: i ? '代码回答' : '快速回答',
      createdAt: cmp.createdAt + 1000,
      status: 'done',
      model: { providerId: 'demo', model: col.modelKey.split('::')[1] },
      stats: {
        ttftMs: 200 + i * 300,
        totalMs: 900 + i * 1000,
        chars: 4,
        usage: { input: 10, output: 5 },
        usageEstimated: true
      }
    });
  });
  C.setRating(cmp, cmp.columns[0].id, 5);
  C.toggleBest(cmp, cmp.columns[0].id);
  return cmp;
}

test('对比导出 Markdown：汇总表（模型、评分、最佳、首字、总耗时、字数、用量）+ 分节', () => {
  const md = X.compareToMarkdown(sampleCompare(), ctx({ systemPrompt: '', presetName: '' }));
  assert.match(md, /^# 并排对比：比较一下两种做法/);
  assert.match(md, /\*\*问题\*\*\n\n> 比较一下两种做法/);
  assert.match(md, /\| # \| 模型 \| 评分 \| 最佳 \| 首字 \| 总耗时 \| 输出字数 \| 用量（输入 → 输出 tokens） \|/);
  assert.match(md, /\| 1 \| 演示 · 快速 \| ★★★★★ \| ✓ \| 200 ms \| 900 ms \| 4 \| ≈ 10 → 5 \|/);
  assert.match(md, /\| 2 \| 演示 · 代码 \| — \| {2}\| 500 ms \| 1\.9 s \| 4 \| ≈ 10 → 5 \|/);
  assert.match(md, /## 1\. 演示 · 快速 · 最佳/);
  assert.match(md, /\*参数：temperature 默认 · top_p 默认 · max tokens 默认 · 评分：★★★★★\*/);
  assert.match(md, /## 2\. 演示 · 代码\n/);
  assert.match(md, /代码回答/);
  assert.match(md, /> （无）/);
});

test('对比导出 HTML：汇总表 + 分栏，无脚本', () => {
  const html = X.compareToHtml(sampleCompare(), ctx());
  assert.match(html, /<table class="sum">/);
  assert.match(html, /<div class="grid">/);
  assert.ok(!/<script/i.test(html));
  assert.match(html, /演示 · 快速 · 最佳/);
});

test('文件名：去掉非法字符、限制长度、带日期', () => {
  const now = new Date(2026, 11, 30).getTime();
  assert.equal(X.safeFileName('a/b:c*?"<>|d', 'md', now), 'a b c d-20261230.md');
  assert.equal(X.safeFileName('', 'md', now), 'chat-20261230.md');
  assert.equal(X.safeFileName('CON', 'md', now), 'chat-20261230.md');
  assert.equal(X.safeFileName('..hidden', 'html', now), 'hidden-20261230.html');
  assert.ok(X.safeFileName('长'.repeat(100), 'md', now).length < 70);
});

test('演示回复：三个模型、中英文、同一问题结果稳定、重新生成换一段、不同问题可能不同', () => {
  assert.deepEqual(
    D.DEMO_MODELS.map((m) => m.id),
    ['demo-fast', 'demo-detailed', 'demo-code']
  );
  const a = D.buildDemoReply('demo-detailed', '怎么做计划？', 'zh-CN');
  assert.match(a, /^## /);
  assert.match(a, /演示模式/);
  assert.equal(a, D.buildDemoReply('demo-detailed', '怎么做计划？', 'zh-CN'));
  assert.notEqual(D.buildDemoReply('demo-code', 'x', 'zh-CN', 0), D.buildDemoReply('demo-code', 'x', 'zh-CN', 1));
  assert.match(D.buildDemoReply('demo-fast', 'hi', 'en'), /Demo mode/);
  assert.match(D.buildDemoReply('demo-code', 'x', 'zh-CN', 0), /```js/);
  const variants = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((q) => D.buildDemoReply('demo-fast', q, 'zh-CN')));
  assert.ok(variants.size > 1, '不同问题应该能得到不同的预置段落');
  assert.ok(D.isDemoModelKey('demo::demo-fast'));
  assert.ok(!D.isDemoModelKey('p1::demo-fast'));
});

test('演示流式：有首字延迟、分块输出、估算用量', async () => {
  let clock = 0;
  const sleeps = [];
  const sleep = async (ms) => {
    sleeps.push(ms);
    clock += ms;
  };
  const pieces = [];
  const r = await D.streamDemo({
    modelId: 'demo-fast',
    messages: [{ role: 'user', content: '你好' }],
    lang: 'zh-CN',
    sleep,
    now: () => clock,
    onDelta: (d) => pieces.push(d.text)
  });
  assert.equal(sleeps[0], 220, '首字延迟');
  assert.equal(r.ttftMs, 220);
  assert.ok(pieces.length > 5);
  assert.equal(pieces.join(''), r.text);
  assert.equal(r.text, D.buildDemoReply('demo-fast', '你好', 'zh-CN'));
  assert.equal(r.stopped, false);
  assert.equal(r.usageEstimated, true);
  assert.ok(r.usage.input > 0 && r.usage.output > 0);
  assert.ok(r.totalMs > r.ttftMs);
});

test('演示流式：可以停止，返回已输出的部分', async () => {
  const ctrl = new AbortController();
  let n = 0;
  const r = await D.streamDemo({
    modelId: 'demo-detailed',
    messages: [{ role: 'user', content: '停一下' }],
    sleep: async () => {},
    signal: ctrl.signal,
    onDelta: () => {
      if (++n === 3) ctrl.abort();
    }
  });
  assert.equal(r.stopped, true);
  assert.equal(r.finishReason, 'stopped');
  assert.ok(r.text.length > 0 && r.text.length < D.buildDemoReply('demo-detailed', '停一下', 'zh-CN').length);
});

test('对比：新建 2~4 栏、增删栏、评分（再点取消）、最佳互斥、发送目标', () => {
  assert.throws(() => C.createCompare({ modelKeys: ['a::1'] }));
  assert.throws(() => C.createCompare({ modelKeys: ['a::1', 'a::2', 'a::3', 'a::4', 'a::5'] }));
  const cmp = C.createCompare({ modelKeys: ['a::1', 'a::2'] });
  assert.equal(cmp.columns.length, 2);
  assert.ok(C.addColumn(cmp, 'a::3'));
  assert.ok(C.addColumn(cmp, 'a::4'));
  assert.equal(C.addColumn(cmp, 'a::5'), null, '最多 4 栏');
  const [c1, c2] = cmp.columns;
  assert.equal(C.setRating(cmp, c1.id, 4), 4);
  assert.equal(C.setRating(cmp, c1.id, 4), 0, '再点一次同样的分数取消');
  assert.equal(C.setRating(cmp, c1.id, 9), 5);
  assert.equal(C.toggleBest(cmp, c1.id), true);
  assert.equal(C.toggleBest(cmp, c2.id), true);
  assert.deepEqual(
    cmp.columns.map((c) => c.best),
    [false, true, false, false]
  );
  assert.equal(C.toggleBest(cmp, c2.id), false);
  assert.deepEqual(
    C.targetColumns(cmp, 'all'),
    cmp.columns.map((c) => c.id)
  );
  assert.deepEqual(C.targetColumns(cmp, c2.id), [c2.id]);
  assert.deepEqual(C.targetColumns(cmp, 'nope'), []);
  assert.ok(C.removeColumn(cmp, cmp.columns[3].id));
  assert.ok(C.removeColumn(cmp, cmp.columns[2].id));
  assert.equal(C.removeColumn(cmp, cmp.columns[1].id), false, '至少保留 2 栏');
});

test('对比统计：每栏最近一次回复、生成速度、首字 / 总耗时领先者', () => {
  const cmp = sampleCompare();
  const s = C.columnStats(cmp.columns[0]);
  assert.equal(s.ttftMs, 200);
  assert.equal(s.totalMs, 900);
  assert.ok(Math.abs(s.charsPerSec - (4 / 700) * 1000) < 0.01);
  const lead = C.leaders(cmp);
  assert.equal(lead.ttft, cmp.columns[0].id);
  assert.equal(lead.total, cmp.columns[0].id);
  cmp.columns[1].messages[1].status = 'error';
  assert.deepEqual(C.leaders(cmp), { ttft: null, total: null }, '只有一栏完成时不评领先');
  assert.equal(C.firstQuestion(cmp), '比较一下两种做法');
  assert.equal(C.columnStats({ messages: [] }), null);
});

test('栏宽拖动：两栏之和不变、不小于最小宽度、越界下标不变', () => {
  const w = C.resizePair([1, 1, 1], 0, 100, 900, 240);
  assert.ok(Math.abs(w[0] + w[1] - 2) < 0.001);
  assert.ok(w[0] > 1 && w[1] < 1);
  assert.equal(w[2], 1);
  const clamped = C.resizePair([1, 1], 0, 10000, 800, 240);
  assert.ok(clamped[1] >= (240 * 2) / 800 - 0.001, '右栏不小于最小宽度');
  assert.deepEqual(C.resizePair([1, 1], 5, 10, 800, 240), [1, 1]);
  assert.deepEqual(C.equalWidths(3), [1, 1, 1]);
});
