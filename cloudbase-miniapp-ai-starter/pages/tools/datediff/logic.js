// 日期间隔计算（纯函数）。全部按 UTC 日历日计算，避免夏令时和时区带来的 23/25 小时问题。
const DAY = 86400000;

// 解析 YYYY-MM-DD（日期选择器格式，也接受 / 分隔），返回 { y, m, d, t } 或 null
function parseDate(text) {
  const m = String(text == null ? '' : text)
    .trim()
    .match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1000) return null;
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return { y, m: mo, d, t };
}

const { t } = require('../../../utils/i18n');

const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m 为 1-12

// 给日期加 n 个月，日期超出当月末时取月末（1 月 31 日 + 1 个月 = 2 月末）
function addMonths(p, n) {
  const idx = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(idx / 12);
  const m = (((idx % 12) + 12) % 12) + 1;
  const d = Math.min(p.d, daysInMonth(y, m));
  return { y, m, d, t: Date.UTC(y, m - 1, d) };
}

// 从 a（含）到 b（不含）之间周一到周五的天数，a <= b
function countWorkdays(aT, bT) {
  const total = Math.round((bT - aT) / DAY);
  let n = Math.floor(total / 7) * 5;
  const rest = total % 7;
  const startDow = new Date(aT).getUTCDay(); // 0 周日
  for (let i = 0; i < rest; i += 1) {
    const dow = (startDow + i) % 7;
    if (dow !== 0 && dow !== 6) n += 1;
  }
  return n;
}

// includeEnd：把结束日也算进去（天数 +1，工作日含结束日）
function diff(startText, endText, opts = {}) {
  if (!String(startText || '').trim() || !String(endText || '').trim())
    return { ok: false, message: t('tool_datediff.pickBoth') };
  const s = parseDate(startText);
  const e = parseDate(endText);
  if (!s || !e) return { ok: false, message: t('tool_datediff.badDate') };
  const reversed = s.t > e.t;
  const [a, b] = reversed ? [e, s] : [s, e];
  const end = opts.includeEnd ? b.t + DAY : b.t; // 区间 [a, end)
  const days = Math.round((end - a.t) / DAY);
  // 月、年差：先取整月，再算剩余天数（按日历月，不含 includeEnd 的 +1）
  let months = (b.y - a.y) * 12 + (b.m - a.m);
  if (addMonths(a, months).t > b.t) months -= 1;
  const rem = Math.round((b.t - addMonths(a, months).t) / DAY) + (opts.includeEnd ? 1 : 0);
  return {
    ok: true,
    reversed,
    days,
    weeks: Math.floor(days / 7),
    weekDays: days % 7,
    years: Math.floor(months / 12),
    months: months % 12,
    totalMonths: months,
    remainDays: rem,
    workdays: countWorkdays(a.t, end)
  };
}

// 展示用文字
function toText(r, startText, endText) {
  const lines = [
    t('tool_datediff.textRange', { start: startText, end: endText, rev: r.reversed ? t('tool_datediff.textRev') : '' }),
    t('tool_datediff.textDays', { n: r.days }),
    t('tool_datediff.textWeeks', { w: r.weeks, d: r.weekDays }),
    t('tool_datediff.textYmd', { y: r.years, m: r.months, d: r.remainDays }),
    t('tool_datediff.textWork', { n: r.workdays })
  ];
  return lines.join('\n');
}

module.exports = { parseDate, addMonths, countWorkdays, diff, toText };
