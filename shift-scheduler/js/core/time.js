/* 日期与时间计算（纯逻辑，UMD）
 * 日期一律用「YYYY-MM-DD」字符串，内部按 UTC 计算，避免夏令时和时区把日期算错一天。
 * 时间一律换算成「当天 0 点起的分钟数」；结束时间不晚于开始时间就视为跨零点。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ShiftTime = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY_MS = 86400000;
  const DAY_MIN = 1440;
  // 夜间时段：22:00 ~ 次日 06:00；与之重叠满 3 小时算夜班（参照常见劳动规范对「夜间工作」的定义）
  const NIGHT_START = 22 * 60;
  const NIGHT_END = 6 * 60;
  const NIGHT_MIN_OVERLAP = 180;

  const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  const TIME_RE = /^([01]?\d|2[0-4]):([0-5]\d)$/;

  /**
   * 校验并解析日期字符串。
   * @param {string} s YYYY-MM-DD
   * @returns {number|null} UTC 毫秒数；格式或日期不合法时返回 null
   */
  function parseDate(s) {
    const m = DATE_RE.exec(String(s || ''));
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const t = Date.UTC(y, mo - 1, d);
    const back = new Date(t);
    if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null;
    return t;
  }

  function isValidDate(s) {
    return parseDate(s) !== null;
  }

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** UTC 毫秒数 → YYYY-MM-DD */
  function formatDate(ms) {
    const d = new Date(ms);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  /**
   * 日期加减天数。
   * @param {string} date YYYY-MM-DD
   * @param {number} n 天数，可为负
   * @returns {string}
   */
  function addDays(date, n) {
    const t = parseDate(date);
    if (t === null) throw new Error('日期格式不正确：' + date);
    return formatDate(t + n * DAY_MS);
  }

  /** 两个日期相差的天数（b - a） */
  function diffDays(a, b) {
    const ta = parseDate(a);
    const tb = parseDate(b);
    if (ta === null || tb === null) return NaN;
    return Math.round((tb - ta) / DAY_MS);
  }

  /** 星期几：0 = 周日 … 6 = 周六 */
  function weekday(date) {
    const t = parseDate(date);
    return t === null ? -1 : new Date(t).getUTCDay();
  }

  /**
   * 生成排班周期内的全部日期。
   * @param {string} start 开始日期
   * @param {number} days 天数
   * @returns {string[]}
   */
  function periodDates(start, days) {
    const t = parseDate(start);
    if (t === null) return [];
    const out = [];
    for (let i = 0; i < days; i++) out.push(formatDate(t + i * DAY_MS));
    return out;
  }

  /** 今天（本机时区）的 YYYY-MM-DD，仅界面默认值使用 */
  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  /** 拆出月、日，供界面按语言格式化 */
  function dateParts(date) {
    const m = DATE_RE.exec(String(date || ''));
    if (!m) return null;
    return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]), w: weekday(date) };
  }

  /**
   * 解析「HH:MM」。允许 24:00 表示当天结束。
   * @param {string} s
   * @returns {number|null} 分钟数（0~1440）
   */
  function parseTime(s) {
    const m = TIME_RE.exec(String(s || '').trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h === 24 && min !== 0) return null;
    return h * 60 + min;
  }

  /** 分钟数 → HH:MM（超过 24 小时取当天时刻） */
  function formatTime(min) {
    const v = ((Math.round(min) % DAY_MIN) + DAY_MIN) % DAY_MIN;
    return pad2(Math.floor(v / 60)) + ':' + pad2(v % 60);
  }

  function overlap(a1, a2, b1, b2) {
    return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
  }

  /**
   * 计算班次的时长、是否跨零点、与夜间时段的重叠。
   * 规则：结束时间 ≤ 开始时间视为跨到次日；开始与结束相同视为 24 小时班；
   * 「24:00」作为结束时间表示当天午夜，不算跨零点。
   * @param {string} start HH:MM
   * @param {string} end HH:MM
   * @returns {{ok: boolean, startMin: number, durMin: number, endMin: number, crossesMidnight: boolean, nightOverlapMin: number, autoNight: boolean}}
   */
  function shiftSpan(start, end) {
    const s = parseTime(start);
    let e = parseTime(end);
    if (s === null || e === null || s >= DAY_MIN) {
      return {
        ok: false,
        startMin: 0,
        durMin: 0,
        endMin: 0,
        crossesMidnight: false,
        nightOverlapMin: 0,
        autoNight: false
      };
    }
    if (e === DAY_MIN && s > 0) e = DAY_MIN; // 「至 24:00」
    let dur = e - s;
    if (dur <= 0) dur += DAY_MIN; // 跨零点；相同时刻为 24 小时
    const endMin = s + dur;
    // 夜间窗口：前一天 22:00~当天 06:00、当天 22:00~次日 06:00、次日 22:00~第三天 06:00（覆盖 24 小时班）
    let night = 0;
    for (let k = -1; k <= 1; k++) {
      const w1 = k * DAY_MIN + NIGHT_START;
      const w2 = (k + 1) * DAY_MIN + NIGHT_END;
      night += overlap(s, endMin, w1, w2);
    }
    return {
      ok: true,
      startMin: s,
      durMin: dur,
      endMin,
      crossesMidnight: endMin > DAY_MIN,
      nightOverlapMin: night,
      autoNight: night >= NIGHT_MIN_OVERLAP
    };
  }

  /**
   * 班次是否算夜班：night 字段为 yes / no 时以手动设置为准，否则自动判断。
   * @param {{start: string, end: string, night?: string}} shift
   */
  function isNightShift(shift) {
    if (shift.night === 'yes') return true;
    if (shift.night === 'no') return false;
    return shiftSpan(shift.start, shift.end).autoNight;
  }

  /** 时长（分钟）→ 小时数，保留一位小数 */
  function hours(min) {
    return Math.round((min / 60) * 10) / 10;
  }

  return {
    DAY_MIN,
    NIGHT_START,
    NIGHT_END,
    NIGHT_MIN_OVERLAP,
    parseDate,
    isValidDate,
    formatDate,
    addDays,
    diffDays,
    weekday,
    periodDates,
    today,
    dateParts,
    parseTime,
    formatTime,
    shiftSpan,
    isNightShift,
    hours
  };
});
