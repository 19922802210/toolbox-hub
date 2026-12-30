// AI 生图：纯函数与生成流程（不访问 wx，Node 里可直接测试）
const { STYLES, SIZES } = require('../../config/image-options');
const { t } = require('../../utils/i18n');

const MAX_PROMPT_CHARS = 500; // 提示词上限（字）
const REMOTE_TTL = 12 * 3600 * 1000; // 远程图片地址有效期 12 小时（design §8.5）

const chars = (s) => Array.from(String(s || ''));

// ---------- 提示词与风格 ----------

// 校验用户输入：去首尾空白，空内容和超长都给出人话提示
function validatePrompt(text) {
  const s = String(text || '').trim();
  if (!s) return { ok: false, message: t('image.emptyPrompt') };
  if (chars(s).length > MAX_PROMPT_CHARS)
    return { ok: false, message: t('image.promptTooLong', { n: MAX_PROMPT_CHARS }) };
  return { ok: true, text: s };
}

// 点同一个风格再点一次即取消
function toggleStyle(current, key) {
  return current === key ? '' : key;
}

function styleWords(key) {
  const s = STYLES.find((x) => x.key === key);
  return s ? s.words : '';
}

// 把风格词拼在用户文字后面；没选风格时原样返回
function composePrompt(text, styleKey) {
  const base = String(text || '').trim();
  const words = styleWords(styleKey);
  return words ? `${base}${t('image.joiner')}${words}` : base;
}

// 带入的文本超过上限时截断，避免输入框里出现超长内容
function clampPrompt(text) {
  const list = chars(text);
  return list.length > MAX_PROMPT_CHARS ? list.slice(0, MAX_PROMPT_CHARS).join('') : String(text || '');
}

function styleRows(selected) {
  return STYLES.map((s) => ({ key: s.key, name: s.name, selected: s.key === selected }));
}

// ---------- 尺寸 ----------

function sizeFor(ratio) {
  const s = SIZES.find((x) => x.ratio === ratio);
  return s ? s.size : SIZES[0].size;
}

function sizeRows(selected) {
  return SIZES.map((s) => ({ ratio: s.ratio, size: s.size, selected: s.ratio === selected }));
}

// 画廊格子的宽高比样式，如 960x1280 → 960 / 1280
function aspectOf(size) {
  const m = /^(\d+)x(\d+)$/.exec(String(size || ''));
  return m ? `${m[1]} / ${m[2]}` : '1 / 1';
}

// ---------- 画廊项 ----------

// 生成成功后构造入库的画廊项。saved 是 ai.saveImage 的结果
function buildGalleryItem({ prompt, size, image, saved, now = Date.now() }) {
  const persisted = !!(saved && saved.persisted);
  const item = {
    prompt,
    size,
    path: persisted ? saved.path : image.url,
    persisted,
    width: image.width || 0,
    height: image.height || 0,
    ts: now
  };
  if (image.demo) item.demo = true; // 演示占位图，可被一键清除
  if (!persisted) {
    item.remoteUrl = image.url;
    item.expiresAt = now + REMOTE_TTL;
  }
  return item;
}

// 画廊项状态：ok 可用；missing 导入备份后文件不在本机；expired 远程地址已过期
function itemStatus(item, now = Date.now()) {
  if (item.missingFile || !item.path) return 'missing';
  if (!item.persisted && item.expiresAt && item.expiresAt <= now) return 'expired';
  return 'ok';
}

const STATUS_KEYS = { missing: 'image.missing', expired: 'image.expired' };

// 给界面用的画廊：补状态、占位文案、宽高比
function decorateGallery(list, now = Date.now()) {
  return list.map((g) => {
    const status = itemStatus(g, now);
    return {
      id: g.id,
      prompt: g.prompt,
      size: g.size,
      src: status === 'ok' ? g.path : '',
      status,
      usable: status === 'ok',
      notice: STATUS_KEYS[status] ? t(STATUS_KEYS[status]) : '',
      remote: status === 'ok' && !g.persisted,
      demo: !!g.demo,
      aspect: aspectOf(g.size)
    };
  });
}

// 长按菜单：图片不可用时只留复用提示词和删除（spec-review #9）
function menuItems(item, faved) {
  const reuse = { key: 'reuse', text: t('image.menuReuse'), icon: 'refresh' };
  const del = { key: 'delete', text: t('image.menuDelete'), icon: 'trash', danger: true };
  if (!item.usable) return [reuse, del];
  return [
    reuse,
    { key: 'copy', text: t('image.menuCopy'), icon: 'copy' },
    {
      key: faved ? 'unfav' : 'fav',
      text: faved ? t('image.menuUnfav') : t('image.menuFav'),
      icon: faved ? 'star-fill' : 'star'
    },
    { key: 'save', text: t('image.menuSave'), icon: 'download' },
    del
  ];
}

function favPayload(item) {
  return { type: 'image-prompt', title: chars(item.prompt).slice(0, 20).join(''), content: item.prompt };
}

// ---------- 保存到相册 ----------

// 本地文件直接存；远程图要先下载再存；data 地址（示例数据）无法保存
function albumPlan(g) {
  if (!g.usable) return 'unavailable';
  if (/^data:/.test(g.src)) return 'unavailable';
  if (/^\/assets\//.test(g.src)) return 'package'; // 小程序包内的演示图，要先取成临时文件
  return g.remote ? 'download' : 'local';
}

// 用户拒绝了相册授权（errMsg 形如 saveImageToPhotosAlbum:fail auth deny）
function isAuthDenied(errMsg) {
  return /auth deny|authorize no response|auth denied|permission/i.test(String(errMsg || ''));
}

function isUserCancel(errMsg) {
  return /cancel/i.test(String(errMsg || ''));
}

function hostOf(url) {
  const m = /^https?:\/\/([^/?#]+)/.exec(String(url || ''));
  return m ? m[1] : '';
}

// 下载失败时给的提示；域名不合法要告诉用户该添加哪个域名
function downloadFailText(errMsg, url) {
  const host = hostOf(url);
  if (/domain/i.test(String(errMsg || ''))) {
    return t('image.domainFail', { host: host || t('image.hostFallback') });
  }
  return t('image.downloadFail');
}

function savedFilePath(item) {
  return item.persisted && /^wxfile:\/\//.test(item.path || '') ? item.path : '';
}

// ---------- 生成流程 ----------

// 生图 → 保存文件 → 入库。ai、storage、removeFile 由调用方注入，页面和测试共用
async function generate({ ai, storage, removeFile, prompt, size, onSlow, now = Date.now }) {
  const image = await ai.image({ prompt, size, onSlow });
  const saved = await ai.saveImage(image.url);
  const item = buildGalleryItem({ prompt, size, image, saved, now: now() });
  const res = storage.addGallery(item);
  if (!res.ok) {
    const e = new Error(res.message || t('image.recordFailed'));
    e.code = res.code || 'E_STORAGE';
    e.saved = saved;
    throw e;
  }
  // 超出 100 张被挤掉的旧图，把文件一并删除
  const dropped = (res.dropped || []).map(savedFilePath).filter(Boolean);
  if (removeFile) dropped.forEach((p) => removeFile(p));
  return { item: res.data, saved };
}

module.exports = {
  MAX_PROMPT_CHARS,
  REMOTE_TTL,
  validatePrompt,
  toggleStyle,
  styleWords,
  composePrompt,
  clampPrompt,
  styleRows,
  sizeFor,
  sizeRows,
  aspectOf,
  buildGalleryItem,
  itemStatus,
  decorateGallery,
  menuItems,
  favPayload,
  albumPlan,
  isAuthDenied,
  isUserCancel,
  hostOf,
  downloadFailText,
  savedFilePath,
  generate
};
