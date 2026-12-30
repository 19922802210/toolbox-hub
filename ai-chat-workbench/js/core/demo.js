/**
 * 演示模式：三个本地「演示模型」，用预置内容模拟流式输出（有首字延迟、分块输出、可停止）。
 * 不发任何网络请求。回复内容是通用示例，不针对任何具体行业或个人。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./util.js'), require('./tokens.js'));
  else {
    const ns = (root.AIWBCore = root.AIWBCore || {});
    ns.demo = factory(ns.util, ns.tokens);
  }
})(typeof self !== 'undefined' ? self : this, function (util, tokens) {
  'use strict';

  const DEMO_PROVIDER_ID = 'demo';

  /** firstDelay：首字延迟；chunkDelay：每块间隔；chunk：每块字符数范围 */
  const DEMO_MODELS = [
    { id: 'demo-fast', nameKey: 'demo.model.fast', firstDelay: 220, chunkDelay: 16, chunk: [3, 6] },
    { id: 'demo-detailed', nameKey: 'demo.model.detailed', firstDelay: 650, chunkDelay: 22, chunk: [5, 9] },
    { id: 'demo-code', nameKey: 'demo.model.code', firstDelay: 420, chunkDelay: 18, chunk: [5, 10] }
  ];

  const REPLIES = {
    'zh-CN': {
      'demo-fast': [
        '好的，简单说：先把问题拆成**目标、限制、下一步**三件事，再逐个确认。\n\n如果愿意，可以补充更多背景（时间、预算、受众），我会给出更具体的建议。',
        '可以先从最小的一步开始：用 10 分钟写下已知信息和最想得到的结果，然后挑一件今天就能完成的事做掉。\n\n做完再回来看，下一步通常会清楚很多。',
        '一句话回答：**先定标准，再做比较。**\n\n列出 3 条最重要的评判标准，按 1~5 分给每个选项打分，总分最高的通常就是更合适的选择。'
      ],
      'demo-detailed': [
        '## 思路概览\n\n可以按下面四步来处理：\n\n1. **澄清目标**：用一句话写下想要的结果，以及怎样算「做完了」。\n2. **收集信息**：列出已知条件、限制（时间、预算、人手）和还缺的信息。\n3. **列出方案**：至少准备两个备选，写清各自的代价和风险。\n4. **小步验证**：先用最小成本试一次，再决定是否全面推开。\n\n### 方案对比示例\n\n| 维度 | 方案 A：一次到位 | 方案 B：分阶段 |\n|:---|:---:|:---:|\n| 前期投入 | 高 | 低 |\n| 见效速度 | 慢 | 快 |\n| 风险 | 集中 | 分散 |\n\n> 小提示：把决定和理由记下来，之后复盘时会很有用。\n\n- [x] 明确目标\n- [ ] 确认资源\n- [ ] 安排第一次验证',
        '## 一个可执行的计划\n\n### 第一阶段：摸清现状（第 1 周）\n\n- 记录目前的做法和花费的时间；\n- 找出最费力、最容易出错的两三个环节。\n\n### 第二阶段：改进试点（第 2~3 周）\n\n1. 只挑**一个**环节改进，避免同时改太多；\n2. 约定衡量指标，例如「耗时减少 20%」；\n3. 每周回顾一次，记录问题。\n\n### 第三阶段：推广与固化（第 4 周起）\n\n| 动作 | 负责人 | 完成标志 |\n|---|---|---|\n| 整理操作说明 | 张三 | 新人照着能做 |\n| 培训与答疑 | 李四 | 全员试用一次 |\n| 定期复盘 | 王五 | 每月一次记录 |\n\n> 计划的关键不是写得多完整，而是每一步都有人负责、有办法检查。'
      ],
      'demo-code': [
        "下面是一个通用的小函数（JavaScript），把数组按指定字段分组：\n\n```js\n/**\n * 按字段分组\n * @param {Array<object>} list\n * @param {string} key\n */\nfunction groupBy(list, key) {\n  return list.reduce((acc, item) => {\n    const k = item[key] ?? '未分类';\n    (acc[k] = acc[k] || []).push(item);\n    return acc;\n  }, {});\n}\n\nconsole.log(groupBy([{ name: '张三', team: 'A' }, { name: '李四', team: 'B' }], 'team'));\n```\n\n要点：\n\n- `reduce` 一次遍历完成分组，时间复杂度 O(n)；\n- `??` 处理字段缺失的情况；\n- 需要保持插入顺序、支持任意类型的键时，可以改用 `Map`。",
        '可以用 Python 标准库快速统计词频：\n\n```python\nfrom collections import Counter\nimport re\n\ndef top_words(text: str, n: int = 5):\n    """返回出现次数最多的 n 个单词"""\n    words = re.findall(r"[a-zA-Z]+", text.lower())\n    return Counter(words).most_common(n)\n\nprint(top_words("To be or not to be, that is the question."))\n```\n\n输出类似：\n\n```text\n[(\'to\', 2), (\'be\', 2), (\'or\', 1), (\'not\', 1), (\'that\', 1)]\n```\n\n说明：`Counter.most_common` 已经按次数从高到低排好序，不需要再手动排序。'
      ]
    },
    en: {
      'demo-fast': [
        'Short answer: split the problem into **goal, constraints and next step**, then confirm each one.\n\nShare a bit more context (time, budget, audience) and I can be more specific.',
        'Start with the smallest possible step: spend 10 minutes writing down what you know and what result you want, then finish one thing you can do today.\n\nThe next step is usually much clearer afterwards.',
        'In one sentence: **define the criteria first, then compare.**\n\nPick the three criteria that matter most, score each option from 1 to 5, and the highest total is usually the better choice.'
      ],
      'demo-detailed': [
        '## Overview\n\nA practical way to approach this in four steps:\n\n1. **Clarify the goal**: write the desired outcome in one sentence, plus what "done" looks like.\n2. **Gather facts**: list what you know, your constraints (time, budget, people) and what is missing.\n3. **List options**: prepare at least two alternatives with their costs and risks.\n4. **Test small**: try the cheapest version first, then decide whether to roll it out.\n\n### Example comparison\n\n| Aspect | Option A: all at once | Option B: in stages |\n|:---|:---:|:---:|\n| Upfront cost | High | Low |\n| Time to results | Slow | Fast |\n| Risk | Concentrated | Spread out |\n\n> Tip: write down the decision and the reasons. It helps a lot when you review later.\n\n- [x] Goal is clear\n- [ ] Resources confirmed\n- [ ] First test scheduled',
        '## An actionable plan\n\n### Phase 1: understand the current state (week 1)\n\n- Record how things are done today and how long they take;\n- Find the two or three steps that are slowest or most error-prone.\n\n### Phase 2: pilot an improvement (weeks 2–3)\n\n1. Improve **one** step only, so you can see the effect;\n2. Agree on a metric, for example "20% less time";\n3. Review once a week and note issues.\n\n### Phase 3: roll out and standardize (week 4 onward)\n\n| Action | Owner | Done when |\n|---|---|---|\n| Write a how-to | Zhang San | A newcomer can follow it |\n| Training and Q&A | Li Si | Everyone tried it once |\n| Regular review | Wang Wu | Monthly notes exist |\n\n> A good plan is not the longest one. Every step has an owner and a way to check it.'
      ],
      'demo-code': [
        "Here is a small, general-purpose JavaScript helper that groups an array by a field:\n\n```js\n/**\n * Group items by a field\n * @param {Array<object>} list\n * @param {string} key\n */\nfunction groupBy(list, key) {\n  return list.reduce((acc, item) => {\n    const k = item[key] ?? '(none)';\n    (acc[k] = acc[k] || []).push(item);\n    return acc;\n  }, {});\n}\n\nconsole.log(groupBy([{ name: 'Zhang San', team: 'A' }, { name: 'Li Si', team: 'B' }], 'team'));\n```\n\nNotes:\n\n- `reduce` groups everything in a single pass, O(n);\n- `??` handles missing fields;\n- use a `Map` if you need insertion order and keys of any type.",
        "Python's standard library makes word counting easy:\n\n```python\nfrom collections import Counter\nimport re\n\ndef top_words(text: str, n: int = 5):\n    \"\"\"Return the n most common words\"\"\"\n    words = re.findall(r\"[a-zA-Z]+\", text.lower())\n    return Counter(words).most_common(n)\n\nprint(top_words(\"To be or not to be, that is the question.\"))\n```\n\nOutput:\n\n```text\n[('to', 2), ('be', 2), ('or', 1), ('not', 1), ('that', 1)]\n```\n\n`Counter.most_common` already sorts by count, so no extra sorting is needed."
      ]
    }
  };

  const NOTE = {
    'zh-CN':
      '\n\n---\n\n*演示模式：以上是本地预置内容，没有调用任何模型。到「接口设置」填写自己的接口后即可真实对话。*',
    en: '\n\n---\n\n*Demo mode: this is built-in sample content; no model was called. Add your own API in Settings to chat for real.*'
  };

  function getDemoModel(id) {
    return DEMO_MODELS.find((m) => m.id === id) || null;
  }

  function isDemoModelKey(key) {
    return typeof key === 'string' && key.indexOf(DEMO_PROVIDER_ID + '::') === 0;
  }

  /**
   * 生成演示回复：按问题内容的哈希从预置段落里选一段（同一个问题 + 同一个模型总是得到同一段，方便对比和测试）。
   * @param {string} modelId
   * @param {string} question 用户最后一条消息
   * @param {string} lang 'zh-CN' | 'en'
   * @param {number} [variant] 指定第几段（重新生成时换一段）
   * @returns {string}
   */
  function buildDemoReply(modelId, question, lang, variant) {
    const l = lang === 'en' ? 'en' : 'zh-CN';
    const pool = REPLIES[l][modelId] || REPLIES[l]['demo-fast'];
    const idx =
      typeof variant === 'number' ? Math.abs(variant) % pool.length : util.hashString(question + modelId) % pool.length;
    return pool[idx] + NOTE[l];
  }

  /** 可复现的伪随机数（mulberry32），让分块大小在测试里稳定 */
  function prng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** 默认的可中断等待：被中断时立即结束（不抛异常），调用方自己检查 signal.aborted */
  function defaultSleep(ms, signal) {
    return new Promise((resolve) => {
      if (signal && signal.aborted) return resolve();
      const timer = setTimeout(resolve, ms);
      if (signal)
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
    });
  }

  /**
   * 模拟一次流式回复。
   * @param {object} args
   * @param {string} args.modelId 演示模型 ID
   * @param {Array<{role: string, content: string}>} args.messages 上下文（取最后一条用户消息作为问题）
   * @param {string} [args.system] 系统提示词（只用于估算输入 token）
   * @param {string} [args.lang]
   * @param {number} [args.variant] 重新生成时传入，换一段回复
   * @param {AbortSignal} [args.signal]
   * @param {(delta: {type: string, text: string}) => void} [args.onDelta]
   * @param {(ms: number, signal?: AbortSignal) => Promise<void>} [args.sleep] 测试时注入
   * @param {() => number} [args.now] 测试时注入
   * @returns {Promise<{text: string, reasoning: string, stopped: boolean, ttftMs: number|null, totalMs: number, usage: object, usageEstimated: boolean, finishReason: string, streamed: boolean, model: string}>}
   */
  async function streamDemo(args) {
    const model = getDemoModel(args.modelId) || DEMO_MODELS[0];
    const sleep = args.sleep || defaultSleep;
    const now = args.now || (() => Date.now());
    const msgs = args.messages || [];
    const lastUser = msgs.filter((m) => m.role === 'user').pop();
    const full = Array.from(buildDemoReply(model.id, lastUser ? lastUser.content : '', args.lang, args.variant));
    const rand = prng(util.hashString((lastUser ? lastUser.content : '') + model.id + (args.variant || 0)));
    const t0 = now();
    let ttft = null;
    let text = '';
    let stopped = false;
    await sleep(model.firstDelay, args.signal);
    let i = 0;
    while (i < full.length) {
      if (args.signal && args.signal.aborted) {
        stopped = true;
        break;
      }
      const size = model.chunk[0] + Math.floor(rand() * (model.chunk[1] - model.chunk[0] + 1));
      const piece = full.slice(i, i + size).join('');
      i += size;
      text += piece;
      if (ttft === null) ttft = now() - t0;
      if (args.onDelta) args.onDelta({ type: 'text', text: piece });
      if (i < full.length) await sleep(model.chunkDelay, args.signal);
    }
    if (!stopped && args.signal && args.signal.aborted && i < full.length) stopped = true;
    const input = tokens.estimateMessages(msgs, args.system);
    const output = tokens.estimateTokens(text);
    return {
      text,
      reasoning: '',
      stopped,
      ttftMs: ttft,
      totalMs: now() - t0,
      usage: { input, output, total: input + output },
      usageEstimated: true,
      finishReason: stopped ? 'stopped' : 'stop',
      streamed: true,
      model: model.id
    };
  }

  return { DEMO_PROVIDER_ID, DEMO_MODELS, getDemoModel, isDemoModelKey, buildDemoReply, streamDemo, defaultSleep };
});
