// 云函数共享模块（权威版本在 scripts/cloud-shared/，改完运行 node scripts/sync-cloud-shared.js）。
//
// 按北京时间（UTC+8）切日。云函数运行环境的时区是 UTC，不能用 Date 的本地时间方法，
// 否则每天 0 点到 8 点的用量会记到前一天。
'use strict';

const OFFSET_MS = 8 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const pad = (n) => String(n).padStart(2, '0');

/** 时间戳 → 'YYYYMMDD'（北京时间） */
function dayKey(ts) {
  const d = new Date(Number(ts) + OFFSET_MS);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
}

/** 'YYYYMMDD' → 当天北京时间 0 点的时间戳 */
function dayStart(day) {
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(String(day));
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) - OFFSET_MS;
}

/** 日期键加减天数 */
const addDays = (day, n) => dayKey(dayStart(day) + n * DAY_MS);

const DAY_RE = /^\d{8}$/;

module.exports = { dayKey, dayStart, addDays, DAY_RE, DAY_MS };
