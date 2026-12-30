// C1 对话主流程：用假 wx 驱动 logic 与真实页面对象（Node 模拟，不是真机）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { memory } = require('./helpers');
const { createUsage } = require('../services/usage');
const { createAi } = require('../services/ai');
const L = require('../pages/chat/logic');

// ---------- 一、logic.generateReply + createAi（注入假 wx） ----------

const textStream = (chunks, opts = {}) => ({
  textStream: {
    [Symbol.asyncIterator]() {
      let i = 0;
      return {
        next: async () => {
          if (opts.failAt === i) throw new Error('network error');
          if (opts.hangAt === i) return new Promise(() => {});
          return i < chunks.length ? { value: chunks[i++], done: false } : { done: true };
        },
        return: async () => ({ done: true })
      };
    }
  }
});

function makeAi(handlers = {}) {
  const calls = { stream: [], generate: [] };
  const model = {
    generateText: async (req) => {
      calls.generate.push(req);
      return { choices: [{ message: { content: '整段回复' } }] };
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
  const { storage } = memory();
  return { ai: createAi({ wx, usage: createUsage(storage), isDemo: () => false }), calls };
}

const base = {
  model: 'hy4-flash',
  systemPrompt: '你是助手',
  history: [],
  userText: '你好',
  rounds: 6,
  temperature: 0.7
};

test('生成：流式成功，请求带系统提示词与历史，补丁含正文', async () => {
  const { ai, calls } = makeAi({ stream: () => textStream(['你', '好']) });
  const seen = [];
  const history = [
    { role: 'user', content: '旧问' },
    { role: 'assistant', content: '旧答' }
  ];
  const g = L.generateReply(Object.assign({}, base, { ai, history, onText: (d, full) => seen.push(full) }));
  const patch = await g.result;
  assert.strictEqual(patch.content, '你好');
  assert.strictEqual(patch.stopped, false);
  assert.strictEqual(patch.degraded, false);
  assert.ok(!patch.error);
  assert.strictEqual(seen[seen.length - 1], '你好');
  const sent = calls.stream[0].data;
  assert.deepStrictEqual(
    sent.messages.map((m) => m.role),
    ['system', 'user', 'assistant', 'user']
  );
  assert.strictEqual(sent.temperature, 0.7);
});

test('生成：轮数裁剪只带最近 N 轮', async () => {
  const { ai, calls } = makeAi({ stream: () => textStream(['好']) });
  const history = [];
  for (let i = 0; i < 5; i++)
    history.push({ role: 'user', content: '问' + i }, { role: 'assistant', content: '答' + i });
  await L.generateReply(Object.assign({}, base, { ai, history, rounds: 2 })).result;
  const sent = calls.stream[0].data.messages.map((m) => m.content);
  assert.deepStrictEqual(sent, ['你是助手', '问3', '答3', '问4', '答4', '你好']);
});

test('生成：停止后保留已生成部分，stopped 为 true', async () => {
  const { ai } = makeAi({ stream: () => textStream(['甲', '乙', '丙'], { hangAt: 2 }) });
  let g;
  g = L.generateReply(
    Object.assign({}, base, {
      ai,
      onText: (d, full) => {
        if (full.length >= 2) g.stop();
      }
    })
  );
  const patch = await g.result;
  assert.strictEqual(patch.stopped, true);
  assert.strictEqual(patch.content, '甲乙');
});

test('生成：没有 streamText 时降级整段并回调', async () => {
  const { ai } = makeAi({ stream: null });
  let degraded = '';
  const patch = await L.generateReply(
    Object.assign({}, base, {
      ai,
      onDegrade: (r) => {
        degraded = r;
      }
    })
  ).result;
  assert.strictEqual(patch.degraded, true);
  assert.strictEqual(patch.content, '整段回复');
  assert.strictEqual(degraded, 'no-stream');
});

test('生成：失败变成带错误码的补丁，不抛出也不降级', async () => {
  const { ai, calls } = makeAi({
    stream: () => {
      throw new Error('quota exceeded');
    }
  });
  const patch = await L.generateReply(Object.assign({}, base, { ai })).result;
  assert.strictEqual(patch.content, '');
  assert.strictEqual(patch.error.code, 'E_QUOTA');
  assert.strictEqual(typeof patch.error.message, 'string');
  assert.strictEqual(calls.generate.length, 0);
  assert.match(L.errorText(patch.error), /（E_QUOTA）/);
});

test('生成：中途失败保留已有文本并记录错误', async () => {
  const { ai } = makeAi({ stream: () => textStream(['甲', '乙'], { failAt: 2 }) });
  const patch = await L.generateReply(Object.assign({}, base, { ai })).result;
  assert.strictEqual(patch.content, '甲乙');
  assert.ok(patch.error);
});

test('生成：下线模型换成 hy4-flash 并回调', async () => {
  const { ai, calls } = makeAi({ stream: () => textStream(['好']) });
  let replaced = null;
  await L.generateReply(
    Object.assign({}, base, {
      ai,
      model: 'hy3',
      onModelReplaced: (a, b) => {
        replaced = [a, b];
      }
    })
  ).result;
  assert.deepStrictEqual(replaced, ['hy3', 'hy4-flash']);
  assert.strictEqual(calls.stream[0].data.model, 'hy4-flash');
});

// ---------- 二、真实页面对象 + 假 wx ----------

const PAGE_FILE = require.resolve('../pages/chat/index');

function setupPage() {
  const store = new Map();
  const log = { toasts: [], menuKey: null, modal: [], clip: null, hide: [], confirm: true, editText: null };
  const app = {
    globalData: { theme: 'light', pendingPrompt: null },
    themeListeners: [],
    refreshTheme() {
      return 'light';
    }
  };
  global.getApp = () => app;
  global.wx = {
    getStorageSync: (k) => (store.has(k) ? JSON.parse(store.get(k)) : ''),
    setStorageSync: (k, v) => store.set(k, JSON.stringify(v)),
    removeStorageSync: (k) => store.delete(k),
    getStorageInfoSync: () => ({ keys: [...store.keys()] }),
    setNavigationBarColor() {},
    setBackgroundColor() {},
    setBackgroundTextStyle() {},
    onAppHide: (fn) => log.hide.push(fn),
    offAppHide() {},
    showModal: (o) => {
      log.modal.push(o);
      if (o.editable) o.success({ confirm: log.editText !== null, content: log.editText });
      else o.success({ confirm: log.confirm });
    },
    setClipboardData: (o) => {
      log.clip = o.data;
      o.success();
    },
    switchTab() {},
    navigateTo() {}
  };
  let def;
  global.Page = (d) => {
    def = d;
  };
  [PAGE_FILE, require.resolve('../utils/page')].forEach((f) => delete require.cache[f]);
  require('../pages/chat/index');
  const inst = Object.assign({}, def, {
    data: JSON.parse(JSON.stringify(def.data)),
    setData(p) {
      Object.keys(p).forEach((k) => {
        if (k.startsWith('locks.')) {
          this.data.locks[k.slice(6)] = p[k];
          return;
        }
        const m = /^(\w+)\[(\d+)\]\.(\w+)$/.exec(k);
        if (m) this.data[m[1]][Number(m[2])][m[3]] = p[k];
        else this.data[k] = p[k];
      });
    },
    getTabBar: () => ({ setData() {} }),
    selectComponent(sel) {
      if (sel === '#dl-toast') return { show: (o) => log.toasts.push(o.text) };
      if (sel === '#dl-menu') return { open: async () => log.menuKey };
      return null;
    }
  });
  return { inst, app, log, store };
}

const ai = require('../services/ai');
ai.setDemo(false); // 本文件测真实调用路径，不走演示模式
const cleanup = () => {
  ai.setMock(null);
  delete global.Page;
  delete global.getApp;
  delete global.wx;
};
const reqLog = [];
const mockStream = (chunks, opts) => (data) => {
  reqLog.push(data);
  return typeof chunks === 'function' ? chunks(data) : textStream(chunks, opts);
};
const boot = () => {
  reqLog.length = 0;
  const env = setupPage();
  env.inst.onLoad({});
  env.inst.onShow();
  return env;
};
const send = async (inst, text) => {
  inst.setData({ input: text, canSend: true });
  const p = inst.onSend();
  await new Promise((r) => setImmediate(r));
  await p;
};

test('页面：首次进入为空状态，有 ≥6 个快捷提问', () => {
  const { inst } = boot();
  assert.strictEqual(inst.data.state, 'empty');
  assert.ok(inst.data.chips.length >= 6);
  assert.strictEqual(inst.data.generating, false);
  cleanup();
});

test('页面：发送后流式落库、会话标题取首句、输入清空', async () => {
  ai.setMock({ stream: mockStream(['你', '好呀']) });
  const { inst } = boot();
  await send(inst, '  帮我写周报  ');
  assert.strictEqual(inst.data.state, 'ready');
  assert.deepStrictEqual(
    inst.data.messages.map((m) => [m.role, m.content]),
    [
      ['user', '帮我写周报'],
      ['assistant', '你好呀']
    ]
  );
  assert.strictEqual(inst.data.generating, false);
  assert.strictEqual(inst.data.input, '');
  assert.strictEqual(inst.data.title, '帮我写周报');
  const { storage } = require('../utils/storage');
  const sessions = storage.listSessions();
  assert.strictEqual(sessions.length, 1);
  assert.strictEqual(sessions[0].title, '帮我写周报');
  assert.deepStrictEqual(
    storage.getMessages(sessions[0].id).map((m) => m.content),
    ['帮我写周报', '你好呀']
  );
  assert.ok(!storage.getDraft('chat')); // 草稿已清空
  cleanup();
});

test('页面：空输入忽略；生成中重复点发送只请求一次', async () => {
  ai.setMock({ stream: mockStream(['好']) });
  const { inst } = boot();
  await send(inst, '   ');
  assert.strictEqual(reqLog.length, 0);
  inst.setData({ input: '你好', canSend: true });
  const p1 = inst.onSend();
  const p2 = inst.onSend();
  inst.onSend();
  await Promise.all([p1, p2]);
  assert.strictEqual(reqLog.length, 1);
  cleanup();
});

test('页面：点停止保留已生成内容并标记已停止', async () => {
  ai.setMock({ stream: mockStream(['甲', '乙', '丙'], { hangAt: 2 }) });
  const { inst } = boot();
  inst.setData({ input: '写点什么', canSend: true });
  const p = inst.onSend();
  for (let i = 0; i < 50 && inst.data.messages.length < 2; i++) await new Promise((r) => setTimeout(r, 10));
  await new Promise((r) => setTimeout(r, 120)); // 等打字机节流把前两块吐出来
  assert.strictEqual(inst.data.generating, true);
  inst.onStop();
  await p;
  const last = inst.data.messages[1];
  assert.strictEqual(last.stopped, true);
  assert.strictEqual(last.content, '甲乙');
  assert.strictEqual(inst.data.generating, false);
  cleanup();
});

test('页面：失败显示错误并可重试，重试后替换错误回复', async () => {
  let n = 0;
  ai.setMock({
    stream: (data) => {
      reqLog.push(data);
      n += 1;
      if (n === 1) throw new Error('quota exceeded');
      return textStream(['好了']);
    }
  });
  const { inst } = boot();
  await send(inst, '你好');
  let last = inst.data.messages[1];
  assert.strictEqual(last.error.code, 'E_QUOTA');
  assert.match(last.errText, /E_QUOTA/);
  await inst.onRegen({ currentTarget: { dataset: { id: last.id } } });
  assert.strictEqual(inst.data.messages.length, 2);
  last = inst.data.messages[1];
  assert.strictEqual(last.content, '好了');
  assert.ok(!last.error);
  assert.strictEqual(reqLog.length, 2);
  cleanup();
});

test('页面：重新生成只对最后一条助手回复有效', async () => {
  ai.setMock({ stream: mockStream(['答']) });
  const { inst } = boot();
  await send(inst, '问一');
  await send(inst, '问二');
  assert.strictEqual(inst.data.messages.length, 4);
  const first = inst.data.messages[1];
  await inst.onRegen({ currentTarget: { dataset: { id: first.id } } });
  assert.strictEqual(reqLog.length, 2);
  await inst.onRegen({ currentTarget: { dataset: { id: inst.data.messages[3].id } } });
  assert.strictEqual(reqLog.length, 3);
  assert.strictEqual(inst.data.messages.length, 4);
  cleanup();
});

test('页面：流式接口缺失时降级，气泡带降级标记', async () => {
  ai.setMock({ stream: () => ({}), chat: () => ({ choices: [{ message: { content: '整段' } }] }) });
  const { inst } = boot();
  await send(inst, '你好');
  const last = inst.data.messages[1];
  assert.strictEqual(last.degraded, true);
  assert.strictEqual(last.content, '整段');
  cleanup();
});

test('页面：会话里是已下线模型时换成 hy4-flash 并提示', async () => {
  ai.setMock({ stream: mockStream(['好']) });
  const { inst, log } = boot();
  const { storage } = require('../utils/storage');
  const s = storage.createSession({ model: 'hy3' });
  inst.loadSession(s.data.id);
  await send(inst, '你好');
  assert.strictEqual(reqLog[0].model, 'hy4-flash');
  assert.ok(log.toasts.some((t) => /已下线/.test(t)));
  assert.strictEqual(inst.data.model, 'hy4-flash');
  assert.strictEqual(storage.listSessions()[0].model, 'hy4-flash');
  cleanup();
});

test('页面：离开时停止生成并保存已出内容', async () => {
  ai.setMock({ stream: mockStream(['甲', '乙', '丙'], { hangAt: 2 }) });
  const { inst } = boot();
  inst.setData({ input: '长文', canSend: true });
  const p = inst.onSend();
  await new Promise((r) => setTimeout(r, 150));
  inst.onUnload();
  await p;
  const { storage } = require('../utils/storage');
  const s = storage.listSessions()[0];
  const msgs = storage.getMessages(s.id);
  assert.strictEqual(msgs.length, 2);
  assert.strictEqual(msgs[1].stopped, true);
  assert.strictEqual(msgs[1].content, '甲乙');
  cleanup();
});

test('页面：读取首页带来的 pendingPrompt 后清空', () => {
  const { inst, app } = boot();
  app.globalData.pendingPrompt = { target: 'image', text: '给生图的' };
  inst.onShow();
  assert.strictEqual(inst.data.input, '');
  assert.ok(app.globalData.pendingPrompt);
  app.globalData.pendingPrompt = { target: 'chat', text: '收藏的提示词' };
  inst.onShow();
  assert.strictEqual(inst.data.input, '收藏的提示词');
  assert.strictEqual(app.globalData.pendingPrompt, null);
  assert.strictEqual(inst.data.canSend, true);
  cleanup();
});

test('页面：chips 填入输入框，已有内容时换行追加', () => {
  const { inst } = boot();
  inst.onChip({ currentTarget: { dataset: { id: 'weekly' } } });
  assert.match(inst.data.input, /周报/);
  inst.onChip({ currentTarget: { dataset: { id: 'translate' } } });
  assert.match(inst.data.input, /周报[\s\S]*\n[\s\S]*翻译/);
  cleanup();
});

test('页面：输入草稿落盘，重新进入页面恢复', async () => {
  const env = boot();
  env.inst.onInput({ detail: { value: '没写完的问题' } });
  env.inst.onLeave();
  const store = env.store;
  const inst2 = setupPage().inst; // 新环境，沿用同一份存储
  cleanup();
  void inst2;
  const env2 = setupPage();
  store.forEach((v, k) => env2.store.set(k, v));
  env2.inst.onLoad({});
  assert.strictEqual(env2.inst.data.input, '没写完的问题');
  cleanup();
});

test('页面：多会话 新建、切换、重命名、删除后切换', async () => {
  ai.setMock({ stream: mockStream(['答']) });
  const { inst, log } = boot();
  const { storage } = require('../utils/storage');
  await send(inst, '第一个会话');
  const first = inst.data.currentId;
  await inst.onDrawerCreate();
  assert.notStrictEqual(inst.data.currentId, first);
  assert.strictEqual(inst.data.state, 'empty');
  await inst.onDrawerCreate(); // 当前已是空会话，不再重复新建
  assert.strictEqual(storage.listSessions().length, 2);
  const second = inst.data.currentId;
  await send(inst, '第二个会话');
  await inst.onDrawerSelect({ detail: { id: first } });
  assert.strictEqual(inst.data.messages[0].content, '第一个会话');
  log.editText = '周报会话';
  await inst.onDrawerRename({ detail: { id: first } });
  assert.strictEqual(inst.data.title, '周报会话');
  assert.strictEqual(
    log.modal.some((m) => m.editable),
    true
  );
  log.confirm = false;
  await inst.onDrawerRemove({ detail: { id: first } });
  assert.strictEqual(storage.listSessions().length, 2);
  log.confirm = true;
  await inst.onDrawerRemove({ detail: { id: first } });
  assert.strictEqual(storage.listSessions().length, 1);
  assert.strictEqual(inst.data.currentId, second);
  assert.strictEqual(inst.data.messages[0].content, '第二个会话');
  await inst.onDrawerRemove({ detail: { id: second } });
  assert.strictEqual(inst.data.currentId, '');
  assert.strictEqual(inst.data.state, 'empty');
  cleanup();
});

test('页面：会话满 50 个时新建被拦并提示', async () => {
  const { inst, log } = boot();
  const { storage } = require('../utils/storage');
  for (let i = 0; i < 50; i++) storage.createSession({});
  await inst.onDrawerCreate();
  assert.ok(log.toasts.some((t) => /50/.test(t)));
  assert.strictEqual(storage.listSessions().length, 50);
  cleanup();
});

test('页面：消息操作 复制、收藏、取消收藏、用户消息收藏为 prompt、长按删除', async () => {
  ai.setMock({ stream: mockStream(['回复内容']) });
  const { inst, log } = boot();
  const { storage } = require('../utils/storage');
  await send(inst, '我的提问');
  const [u, a] = inst.data.messages;
  inst.onCopy({ currentTarget: { dataset: { id: a.id } } });
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(log.clip, '回复内容');
  await inst.onFav({ currentTarget: { dataset: { id: a.id } } });
  assert.strictEqual(storage.listFavs('reply').length, 1);
  assert.strictEqual(inst.data.messages[1].fav, true);
  await inst.onFav({ currentTarget: { dataset: { id: a.id } } });
  assert.strictEqual(storage.listFavs('reply').length, 0);
  log.menuKey = 'fav';
  await inst.onLongPress({ currentTarget: { dataset: { id: u.id } } });
  assert.strictEqual(storage.listFavs('prompt').length, 1);
  assert.strictEqual(storage.listFavs('prompt')[0].content, '我的提问');
  log.menuKey = 'delete';
  await inst.onLongPress({ currentTarget: { dataset: { id: a.id } } });
  assert.strictEqual(inst.data.messages.length, 1);
  assert.strictEqual(storage.getMessages(inst.data.currentId).length, 1);
  cleanup();
});

test('页面：模型切换写入设置，已下线模型不可选；提示词与参数写入设置', async () => {
  const { inst, log } = boot();
  const { storage } = require('../utils/storage');
  inst.onOpenModel();
  assert.strictEqual(inst.data.models.length, require('../config/models').listModels().length);
  inst.onPickModel({ currentTarget: { dataset: { id: 'hy4', disabled: false } } });
  assert.strictEqual(inst.data.model, 'hy4');
  assert.strictEqual(storage.getSettings().model, 'hy4');
  assert.strictEqual(inst.data.sheet, '');
  inst.onPickModel({
    currentTarget: { dataset: { id: 'deepseek-v4.1-flash', disabled: true, note: '已不在赠送额度内' } }
  });
  assert.strictEqual(storage.getSettings().model, 'hy4');
  assert.ok(log.toasts.some((t) => /已不在赠送额度内，暂不能选择/.test(t)));
  inst.onPickModel({ currentTarget: { dataset: { id: 'x', disabled: true } } });
  assert.ok(
    log.toasts.some((t) => /下线/.test(t)),
    '没有原因时用通用提示'
  );

  inst.onPickPrompt({ currentTarget: { dataset: { id: 'coder' } } });
  assert.strictEqual(storage.getSettings().promptId, 'coder');
  inst.onPromptName({ detail: { value: '客服' } });
  inst.onPromptText({ detail: { value: '你是客服' } });
  await inst.onSavePrompt();
  assert.strictEqual(storage.getSettings().customPrompts[0].name, '客服');
  assert.strictEqual(inst.data.promptId, storage.getSettings().customPrompts[0].id);
  inst.onRoundsChange({ detail: { value: 12 } });
  inst.onTempChange({ detail: { value: 3 } });
  const s = storage.getSettings();
  assert.deepStrictEqual([s.rounds, s.temperature], [12, 0.3]);
  await inst.onDeletePrompt({ currentTarget: { dataset: { id: s.customPrompts[0].id } } });
  assert.strictEqual(storage.getSettings().customPrompts.length, 0);
  assert.strictEqual(inst.data.promptId, 'general');
  cleanup();
});

test('页面：请求带上设置里的系统提示词、轮数与温度', async () => {
  ai.setMock({ stream: mockStream(['好']) });
  const { inst } = boot();
  inst.onPickPrompt({ currentTarget: { dataset: { id: 'translator' } } });
  inst.onTempChange({ detail: { value: 2 } });
  await send(inst, 'hello');
  assert.match(reqLog[0].messages[0].content, /翻译/);
  assert.strictEqual(reqLog[0].temperature, 0.2);
  cleanup();
});

// ---------- 三、WXML 事件绑定自检 ----------

test('WXML：每个 bind/catch 在对应 js 里都有方法，没有 wx:for 缺 key', () => {
  const dir = path.join(__dirname, '..', 'pages', 'chat');
  [
    ['index.wxml', 'index.js'],
    ['session-drawer/index.wxml', 'session-drawer/index.js']
  ].forEach(([w, j]) => {
    const wxml = fs.readFileSync(path.join(dir, w), 'utf8');
    const js = fs.readFileSync(path.join(dir, j), 'utf8');
    const names = new Set([...wxml.matchAll(/\s(?:bind|catch)[a-z:]*="(\w+)"/g)].map((m) => m[1]));
    assert.ok(names.size > 0);
    names.forEach((n) => assert.match(js, new RegExp(`\\b${n}\\s*\\(`), `${w} 缺少方法 ${n}`));
    const loops = [...wxml.matchAll(/<[^>]*wx:for=[^>]*>/g)].map((m) => m[0]);
    loops.forEach((tag) => assert.match(tag, /wx:key/, `${w} 的 wx:for 缺 wx:key`));
  });
});

test('WXML：页面骨架完整，组件都已注册，不含外链图片', () => {
  const dir = path.join(__dirname, '..', 'pages', 'chat');
  const wxml = fs.readFileSync(path.join(dir, 'index.wxml'), 'utf8');
  const json = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  assert.match(wxml, /class="page \{\{themeClass\}\}"/);
  ['dl-toast', 'dl-menu', 'dl-loading'].forEach((t) => assert.match(wxml, new RegExp(`<${t} id="${t}"`)));
  [...new Set([...wxml.matchAll(/<(dl-[a-z]+|session-drawer)\b/g)].map((m) => m[1]))].forEach((t) =>
    assert.ok(json.usingComponents[t], `未注册组件 ${t}`)
  );
  assert.ok(!/https?:\/\//.test(wxml));
  assert.ok(!/https?:\/\//.test(fs.readFileSync(path.join(dir, 'index.wxss'), 'utf8')));
});
