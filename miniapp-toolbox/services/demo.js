// 演示模式：预置回复选择、占位图、示例数据（纯逻辑，不访问 wx，Node 里可直接测试）
const demo = require('../config/demo');
// 综合工具箱：可选模板包里的模板也有示例成稿
const PACK_RESULTS = require('../config/demo-packs');

const CJK = /[\u3400-\u9fff]/;
const DEMO_FLAG = 'demoSeeded'; // 写在设置里的标记：已预置过就不再预置，清除后也不会重新出现

const lastUserText = (messages) => {
  const m = (messages || [])
    .slice()
    .reverse()
    .find((x) => x && x.role === 'user');
  if (!m) return '';
  return typeof m.content === 'string' ? m.content : JSON.stringify(m.content || '');
};

// 用户文字里没有中日韩字符就回英文
const replyLang = (text) => (CJK.test(text) ? 'zh' : 'en');

/**
 * 创建演示回复选择器。通用回复按调用次数轮转，重新生成会得到不同的示例。
 */
function createReplier() {
  let turn = 0;
  return {
    /** 按最后一条用户消息选回复，返回 {text, kind} */
    pick(messages) {
      const text = lastUserText(messages);
      const firstLine = text.split('\n')[0];
      // 文案模板的提示词随界面语言：中文提示词回中文成稿，英文提示词回英文成稿
      const copy = demo.COPY_RESULTS.find((r) => r.match.test(firstLine));
      if (copy) return { text: copy.text, kind: 'copy:' + copy.id };
      const copyEn = demo.COPY_RESULTS.find((r) => r.matchEn && r.matchEn.test(firstLine));
      if (copyEn) return { text: copyEn.en, kind: 'copy:' + copyEn.id };
      const pack = PACK_RESULTS.find((r) => r.match.test(firstLine) || r.matchEn.test(firstLine));
      if (pack) return { text: replyLang(firstLine) === 'zh' ? pack.text : pack.en, kind: 'copy:' + pack.id };
      if (/请帮我写|请写|请起草|请翻译|请润色|请把下面/.test(firstLine))
        return { text: demo.COPY_FALLBACK, kind: 'copy:other' };
      if (/^Please (write|draft|translate|polish|turn)\b/i.test(firstLine))
        return { text: demo.COPY_FALLBACK_EN, kind: 'copy:other' };
      const lang = replyLang(text);
      if (demo.CHAT_REPLIES.code.keywords.test(text)) return { text: demo.CHAT_REPLIES.code[lang], kind: 'code' };
      const list = demo.CHAT_REPLIES.general;
      const item = list[turn % list.length];
      turn += 1;
      return { text: item[lang], kind: 'general' };
    }
  };
}

// 文字按字符（不拆开代理对）切成每块 size 个字符
function chunks(text, size = 3) {
  const chars = Array.from(text);
  const out = [];
  for (let i = 0; i < chars.length; i += size) out.push(chars.slice(i, i + size).join(''));
  return out;
}

/** 生成打字机效果的文本流（实现 asyncIterator）：每块之间等待 delay 毫秒，later 可注入 */
function textStream(text, { delay = 30, size = 3, later = (fn, ms) => setTimeout(fn, ms) } = {}) {
  const list = chunks(text, size);
  let i = 0;
  const next = () =>
    new Promise((resolve) =>
      later(() => {
        if (i >= list.length) return resolve({ done: true });
        resolve({ value: list[i++], done: false });
      }, delay)
    );
  return {
    [Symbol.asyncIterator]: () => ({
      next,
      return: () => {
        i = list.length;
        return Promise.resolve({ done: true });
      }
    })
  };
}

/** 按提示词选一张占位图，返回 {url, width, height, demo:true}。相同提示词得到同一张 */
function pickImage(prompt) {
  let h = 0;
  Array.from(String(prompt || '')).forEach((c) => {
    h = (h * 31 + c.codePointAt(0)) % 100003;
  });
  const item = demo.DEMO_IMAGES[h % demo.DEMO_IMAGES.length];
  return { url: item.file, width: demo.IMAGE_SIZE.width, height: demo.IMAGE_SIZE.height, demo: true };
}

// ---------- 示例数据 ----------

/**
 * 首次启动预置示例会话和画廊图片。
 * 只有「设置里没有 demoSeeded 标记，且没有任何会话和画廊」才会预置，因此不会覆盖用户已有数据。
 * @returns {{seeded:boolean, reason?:string}}
 */
function seed(storage, lang = 'zh', now = Date.now()) {
  const settings = storage.getSettings();
  if (settings[DEMO_FLAG]) return { seeded: false, reason: 'done' };
  if (storage.listSessions().length || storage.listGallery().length) {
    storage.patchSettings({ [DEMO_FLAG]: true }); // 已有数据：以后也不再预置
    return { seeded: false, reason: 'has-data' };
  }
  const L = demo.LANGS.includes(lang) ? lang : 'zh';
  // 会话 updatedAt 依次错开，保证列表顺序固定
  demo.DEMO_SESSIONS[L].forEach((s, i) => {
    const r = storage.createSession({ title: s.title });
    if (!r.ok) return;
    storage.saveMessages(
      r.data.id,
      s.messages.map((m, j) => Object.assign({}, m, { id: `demo_${i}_${j}`, ts: now - i * 60000 + j }))
    );
    storage.touchSession(r.data.id, { demo: true, updatedAt: now - i * 60000 });
  });
  // 画廊按倒序插入，addGallery 以 ts 排序
  demo.DEMO_IMAGES.slice()
    .reverse()
    .forEach((img, i) => {
      storage.addGallery({
        prompt: img[L],
        size: '1024x1024',
        path: img.file,
        persisted: true,
        width: demo.IMAGE_SIZE.width,
        height: demo.IMAGE_SIZE.height,
        ts: now - (demo.DEMO_IMAGES.length - i) * 1000,
        demo: true
      });
    });
  storage.patchSettings({ [DEMO_FLAG]: true });
  return { seeded: true };
}

/** 演示数据条数：{sessions, images} */
function countDemo(storage) {
  return {
    sessions: storage.listSessions().filter((s) => s.demo).length,
    images: storage.listGallery().filter((g) => g.demo).length
  };
}

/** 一键清除演示数据（只删带 demo 标记的会话和画廊项，不动用户自己的数据） */
function clearDemo(storage) {
  const sessions = storage.listSessions().filter((s) => s.demo);
  sessions.forEach((s) => storage.deleteSession(s.id));
  const images = storage.listGallery().filter((g) => g.demo);
  images.forEach((g) => storage.removeGallery(g.id));
  storage.patchSettings({ [DEMO_FLAG]: true }); // 清除后不再预置
  return { sessions: sessions.length, images: images.length };
}

module.exports = {
  DEMO_FLAG,
  createReplier,
  chunks,
  textStream,
  pickImage,
  replyLang,
  lastUserText,
  seed,
  countDemo,
  clearDemo
};
