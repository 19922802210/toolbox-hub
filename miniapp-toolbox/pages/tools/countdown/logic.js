// 倒数日 / 纪念日（纯函数）：数据结构、增删改、置顶、距今天数
// 存储：storage 的 key 'countdowns'，值为 { v: 1, items: [...] }，随数据备份导出。
// 天数按本地日历日计算（与日期间隔工具一样用 UTC 日期运算，避开夏令时）。
// 每年重复的 2 月 29 日：平年按 2 月 28 日算。
const { t } = require('../../../utils/i18n');

const STORE_KEY = 'countdowns';
const SCHEMA = 1;
const MAX_ITEMS = 50;
const MAX_PINNED = 3; // 首页最多显示 3 张倒数日卡片
const MAX_TITLE = 20;
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const DAY = 86400000;
const REPEATS = ['none', 'yearly'];

const pad = (n) => String(n).padStart(2, '0');
const chars = (s) => Array.from(String(s || ''));

// 'YYYY-MM-DD' → {y, m, d, t}；不合法或超出年份范围返回 null
function parseDate(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(text || '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < MIN_YEAR || y > MAX_YEAR) return null;
  const time = Date.UTC(y, mo - 1, d);
  const dt = new Date(time);
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d, t: time };
}

const fmt = (p) => `${p.y}-${pad(p.m)}-${pad(p.d)}`;

/** 本地日期的今天 'YYYY-MM-DD' */
function todayText(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

// 某年里与 origin 同月同日的日期；平年的 2 月 29 日改为 2 月 28 日
function sameDayIn(origin, y) {
  const d = origin.m === 2 && origin.d === 29 && !isLeap(y) ? 28 : origin.d;
  return { y, m: origin.m, d, t: Date.UTC(y, origin.m - 1, d) };
}

/**
 * 计算一条倒数日相对今天的状态。
 * @param {{date: string, repeat: string}} item
 * @param {string} today 'YYYY-MM-DD'
 * @returns {{kind: 'future'|'today'|'past', days: number, next: string, nth: number, since: number} | null}
 *   days：future 为还有几天、past 为已过几天；next：下一次（或唯一一次）的日期；
 *   nth：每年重复时下一次是第几周年（原始日期在今天之后为 0）；since：原始日期到今天已过的天数（未到为 0）
 */
function status(item, today) {
  const origin = parseDate(item && item.date);
  const now = parseDate(today);
  if (!origin || !now) return null;
  const since = Math.max(0, Math.round((now.t - origin.t) / DAY));
  let target = origin;
  let nth = 0;
  if (item.repeat === 'yearly' && origin.t < now.t) {
    target = sameDayIn(origin, now.y);
    if (target.t < now.t) target = sameDayIn(origin, now.y + 1);
    nth = target.y - origin.y;
  }
  const diff = Math.round((target.t - now.t) / DAY);
  const kind = diff > 0 ? 'future' : diff === 0 ? 'today' : 'past';
  return { kind, days: Math.abs(diff), next: fmt(target), nth, since };
}

// ---------- 存储结构 ----------

const emptyStore = () => ({ v: SCHEMA, items: [] });
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// 单条记录的结构是否合法（不改动数据）
function validItem(x) {
  return (
    isObj(x) &&
    typeof x.id === 'string' &&
    /^cd_[a-z0-9_]+$/.test(x.id) &&
    typeof x.title === 'string' &&
    x.title.trim() !== '' &&
    chars(x.title).length <= MAX_TITLE &&
    !!parseDate(x.date) &&
    REPEATS.includes(x.repeat || 'none')
  );
}

/**
 * 读出来的值规整成当前结构：没有数据或格式不对时给空列表；
 * 丢掉不合法的条目和重复 id；最多 50 条；置顶最多 3 条（多出的取消置顶）。
 * 早期草稿版直接存数组，这里一并迁移成 {v, items}。
 */
function normalize(raw) {
  const list = Array.isArray(raw) ? raw : isObj(raw) && Array.isArray(raw.items) ? raw.items : [];
  const seen = new Set();
  let pinned = 0;
  const items = [];
  list.forEach((x) => {
    if (!validItem(x) || seen.has(x.id) || items.length >= MAX_ITEMS) return;
    seen.add(x.id);
    const pin = !!x.pinned && pinned < MAX_PINNED;
    if (pin) pinned += 1;
    items.push({
      id: x.id,
      title: x.title.trim(),
      date: x.date,
      repeat: x.repeat === 'yearly' ? 'yearly' : 'none',
      pinned: pin,
      createdAt: Number(x.createdAt) || 0,
      updatedAt: Number(x.updatedAt) || 0
    });
  });
  return { v: SCHEMA, items };
}

/**
 * 导入备份前的结构校验：不合法返回错误文案，合法返回空串。没有这一项（旧备份）视为合法。
 */
function validateStore(raw) {
  if (raw === undefined || raw === null) return '';
  if (!isObj(raw) || raw.v !== SCHEMA || !Array.isArray(raw.items) || raw.items.length > MAX_ITEMS)
    return t('tool_countdown.backupBad');
  if (!raw.items.every(validItem)) return t('tool_countdown.backupBad');
  if (new Set(raw.items.map((x) => x.id)).size !== raw.items.length) return t('tool_countdown.backupBad');
  return '';
}

// 表单校验：返回 {ok, value} 或 {ok:false, field, message}
function checkInput(input = {}) {
  const title = String(input.title || '').trim();
  if (!title) return { ok: false, field: 'title', message: t('tool_countdown.titleEmpty') };
  if (chars(title).length > MAX_TITLE)
    return { ok: false, field: 'title', message: t('tool_countdown.titleLong', { n: MAX_TITLE }) };
  if (!String(input.date || '').trim()) return { ok: false, field: 'date', message: t('tool_countdown.dateEmpty') };
  if (!parseDate(input.date))
    return { ok: false, field: 'date', message: t('tool_countdown.dateBad', { min: MIN_YEAR, max: MAX_YEAR }) };
  const repeat = input.repeat === 'yearly' ? 'yearly' : 'none';
  return { ok: true, value: { title, date: input.date, repeat, pinned: !!input.pinned } };
}

const pinnedCount = (items, exceptId) => items.filter((x) => x.pinned && x.id !== exceptId).length;

/**
 * 新增一条。id 由调用方生成（页面用 Date.now，测试可固定）。
 * @returns {{ok: true, store: object, item: object} | {ok: false, field?: string, message: string}}
 */
function addItem(store, input, { id, now = Date.now() } = {}) {
  const s = normalize(store);
  const c = checkInput(input);
  if (!c.ok) return c;
  if (s.items.length >= MAX_ITEMS) return { ok: false, message: t('tool_countdown.full', { n: MAX_ITEMS }) };
  if (c.value.pinned && pinnedCount(s.items) >= MAX_PINNED)
    return { ok: false, field: 'pinned', message: t('tool_countdown.pinFull', { n: MAX_PINNED }) };
  const item = Object.assign({ id }, c.value, { createdAt: now, updatedAt: now });
  if (!validItem(item)) return { ok: false, message: t('tool_countdown.saveBad') };
  return { ok: true, store: { v: SCHEMA, items: s.items.concat(item) }, item };
}

/** 修改一条（找不到返回错误） */
function updateItem(store, id, input, { now = Date.now() } = {}) {
  const s = normalize(store);
  const idx = s.items.findIndex((x) => x.id === id);
  if (idx < 0) return { ok: false, message: t('tool_countdown.missing') };
  const c = checkInput(input);
  if (!c.ok) return c;
  if (c.value.pinned && pinnedCount(s.items, id) >= MAX_PINNED)
    return { ok: false, field: 'pinned', message: t('tool_countdown.pinFull', { n: MAX_PINNED }) };
  const items = s.items.slice();
  items[idx] = Object.assign({}, items[idx], c.value, { updatedAt: now });
  return { ok: true, store: { v: SCHEMA, items }, item: items[idx] };
}

/** 删除一条 */
function removeItem(store, id) {
  const s = normalize(store);
  if (!s.items.some((x) => x.id === id)) return { ok: false, message: t('tool_countdown.missing') };
  return { ok: true, store: { v: SCHEMA, items: s.items.filter((x) => x.id !== id) } };
}

/** 切换置顶到首页；超过 3 条时拒绝 */
function togglePin(store, id) {
  const s = normalize(store);
  const item = s.items.find((x) => x.id === id);
  if (!item) return { ok: false, message: t('tool_countdown.missing') };
  if (!item.pinned && pinnedCount(s.items) >= MAX_PINNED)
    return { ok: false, message: t('tool_countdown.pinFull', { n: MAX_PINNED }) };
  const items = s.items.map((x) => (x.id === id ? Object.assign({}, x, { pinned: !x.pinned }) : x));
  return { ok: true, store: { v: SCHEMA, items }, pinned: !item.pinned };
}

// ---------- 展示 ----------

function labelOf(st) {
  if (st.kind === 'today') return t('tool_countdown.isToday');
  return st.kind === 'future' ? t('tool_countdown.left') : t('tool_countdown.passed');
}

// 副标题：日期 · 每年（第 N 周年）· 已过 N 天
function subText(item, st) {
  const parts = [st.next];
  if (item.repeat === 'yearly')
    parts.push(st.nth > 0 ? t('tool_countdown.nth', { n: st.nth }) : t('tool_countdown.yearly'));
  if (item.repeat === 'yearly' && st.since > 0) parts.push(t('tool_countdown.sinceV', { n: st.since }));
  return parts.join(t('tool_countdown.dot'));
}

/** 一条记录的复制文字，例如「示例公司周年庆：还有 12 天（2027-01-11）」 */
function copyText(item, st) {
  const body =
    st.kind === 'today'
      ? t('tool_countdown.isToday')
      : t(st.kind === 'future' ? 'tool_countdown.leftText' : 'tool_countdown.passedText', { n: st.days });
  return t('tool_countdown.copyLine', { title: item.title, body, date: subText(item, st) });
}

// 排序：今天 → 未来（近的在前）→ 已过（近的在前）
const RANK = { today: 0, future: 1, past: 2 };

/**
 * 列表展示行。
 * @param {object} store normalize 前后都可以
 * @param {string} today 'YYYY-MM-DD'
 */
function rows(store, today) {
  return normalize(store)
    .items.map((item) => ({ item, st: status(item, today) }))
    .filter((x) => x.st)
    .sort((a, b) => RANK[a.st.kind] - RANK[b.st.kind] || a.st.days - b.st.days || a.item.createdAt - b.item.createdAt)
    .map(({ item, st }) => ({
      id: item.id,
      title: item.title,
      date: item.date,
      repeat: item.repeat,
      pinned: item.pinned,
      kind: st.kind,
      days: st.days,
      label: labelOf(st),
      sub: subText(item, st),
      copy: copyText(item, st)
    }));
}

/** 首页卡片：置顶的条目，最多 3 条，顺序同列表 */
function homeCards(store, today) {
  return rows(store, today)
    .filter((x) => x.pinned)
    .slice(0, MAX_PINNED);
}

/** 生成新 id：cd_ + 时间 + 序号 */
let seq = 0;
function newId(now = Date.now()) {
  seq += 1;
  return `cd_${now.toString(36)}_${seq.toString(36)}`;
}

module.exports = {
  STORE_KEY,
  SCHEMA,
  MAX_ITEMS,
  MAX_PINNED,
  MAX_TITLE,
  REPEATS,
  parseDate,
  todayText,
  status,
  emptyStore,
  normalize,
  validateStore,
  checkInput,
  addItem,
  updateItem,
  removeItem,
  togglePin,
  rows,
  homeCards,
  copyText,
  newId
};
