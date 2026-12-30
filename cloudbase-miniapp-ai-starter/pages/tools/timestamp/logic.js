// 时间戳转换（纯函数）
// 判断规则：绝对值小于 1e11 视为秒（到公元 5138 年），否则视为毫秒。
const { t } = require('../../../utils/i18n');

const MAX_MS = 8.64e15; // Date 能表示的最大毫秒数

const pad = (n, w = 2) => String(n).padStart(w, '0');

// 解析时间戳文本，返回 { ok, ms, unit } 或 { ok:false, message }
function parseTimestamp(text) {
  const s = String(text == null ? '' : text).trim();
  if (!s) return { ok: false, message: t('tool_timestamp.empty') };
  if (!/^-?\d+(\.\d+)?$/.test(s)) return { ok: false, message: t('tool_timestamp.notNumber') };
  const n = Number(s);
  const unit = Math.abs(n) < 1e11 ? 's' : 'ms';
  const ms = Math.round(unit === 's' ? n * 1000 : n);
  if (Math.abs(ms) > MAX_MS) return { ok: false, message: t('tool_timestamp.tooBig') };
  return { ok: true, ms, unit };
}

// 本地时间格式化：YYYY-MM-DD HH:mm:ss
function formatLocal(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// UTC 时间（ISO 8601）
function formatUtc(ms) {
  return new Date(ms).toISOString();
}

// 时间戳 -> 各种展示
function describe(ms) {
  return {
    local: formatLocal(ms),
    utc: formatUtc(ms),
    seconds: String(Math.floor(ms / 1000)),
    milliseconds: String(ms),
    // 毫秒部分单独给出，秒级显示会丢掉它
    millisPart: pad(((ms % 1000) + 1000) % 1000, 3)
  };
}

// 日期时间文本 -> 毫秒。支持 2025-01-02、2025/1/2 3:04、2025-01-02T03:04:05；按本地时区解释
function parseDateTime(text) {
  const s = String(text == null ? '' : text).trim();
  if (!s) return { ok: false, message: t('tool_timestamp.emptyDate') };
  const m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/);
  if (!m) return { ok: false, message: t('tool_timestamp.badFormat') };
  const [y, mo, d, h, mi, se] = [m[1], m[2], m[3], m[4] || 0, m[5] || 0, m[6] || 0].map(Number);
  const date = new Date(y, mo - 1, d, h, mi, se);
  date.setFullYear(y); // 0-99 年会被 Date 当成 19xx，这里纠正
  const same =
    date.getFullYear() === y &&
    date.getMonth() === mo - 1 &&
    date.getDate() === d &&
    date.getHours() === h &&
    date.getMinutes() === mi &&
    date.getSeconds() === se;
  if (!same) return { ok: false, message: t('tool_timestamp.notExist') };
  return { ok: true, ms: date.getTime() };
}

module.exports = { parseTimestamp, formatLocal, formatUtc, describe, parseDateTime, MAX_MS };
