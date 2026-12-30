// 随机工具（纯函数）：抽签、随机数、掷骰子
// 随机源由页面传入字节数组：优先 wx.getRandomValues（系统安全随机数），不可用时用 fallbackBytes（Math.random）并在页面提示。
// 取 [0, n) 的整数时每次读 4 个字节组成 32 位无符号数，用拒绝采样去掉取模偏差。
const { t } = require('../../../utils/i18n');

const MAX_NAMES = 1000;
const MAX_NAME_CHARS = 50;
const MAX_NUMBERS = 100;
const MAX_ABS = 1e9;
const SMALL_RANGE = 10000; // 不重复取数时，范围不超过这个值就直接洗牌
const DICE_SIDES = [4, 6, 8, 10, 12, 20];
const MAX_DICE = 10;
const TWO32 = 4294967296;

/** 降级用：Math.random 造字节（不是密码学安全的） */
function fallbackBytes(n, rnd = Math.random) {
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) out[i] = Math.floor(rnd() * 256);
  return out;
}

/**
 * 从字节流里无偏地取整数。
 * @param {number[]|Uint8Array} bytes
 * @returns {(n: number) => number} pick(n) 返回 [0, n) 的整数，n 最大 2^32；字节用完时抛出 code 为 E_BYTES 的错误
 */
function createPicker(bytes) {
  let idx = 0;
  return function pick(n) {
    if (!(n >= 1 && n <= TWO32)) throw new Error('bad range');
    const limit = TWO32 - (TWO32 % n);
    while (idx + 4 <= bytes.length) {
      const v = ((bytes[idx] << 24) >>> 0) + (bytes[idx + 1] << 16) + (bytes[idx + 2] << 8) + bytes[idx + 3];
      idx += 4;
      if (v < limit) return v % n;
    }
    const e = new Error('random bytes exhausted');
    e.code = 'E_BYTES';
    throw e;
  };
}

// 需要多少字节：每次抽取 4 字节，按两倍留余量（拒绝概率最多一半）
const bytesFor = (draws) => Math.max(1, Math.ceil(draws)) * 8 + 64;

const intText = (s) => String(s === undefined || s === null ? '' : s).trim();
const isInt = (s) => /^[-+]?\d+$/.test(s);

/**
 * 名单：每行一个，去掉首尾空格和空行；dedupe 时去掉重复的名字（保留第一次出现）。
 * @returns {{names: string[], duplicates: number, tooLong: boolean}}
 */
function parseNames(text, { dedupe = true } = {}) {
  const lines = String(text || '')
    .split(/\r\n|\r|\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const names = [];
  const seen = new Set();
  let duplicates = 0;
  lines.forEach((name) => {
    if (dedupe && seen.has(name)) {
      duplicates += 1;
      return;
    }
    seen.add(name);
    names.push(name);
  });
  return { names, duplicates, tooLong: names.some((n) => Array.from(n).length > MAX_NAME_CHARS) };
}

/** 抽签参数检查，返回人话提示；没问题返回空串 */
function checkDraw(names, countText) {
  if (!names.length) return t('tool_random.namesEmpty');
  if (names.length > MAX_NAMES) return t('tool_random.namesMax', { n: MAX_NAMES });
  const s = intText(countText);
  if (!isInt(s) || Number(s) < 1) return t('tool_random.countBad');
  if (Number(s) > names.length) return t('tool_random.countOver', { n: names.length });
  return '';
}

/**
 * 不重复地抽 count 个（部分 Fisher-Yates 洗牌）。
 * @returns {{ok: true, picked: string[]} | {ok: false, message: string}}
 */
function draw(names, countText, bytes) {
  const problem = checkDraw(names, countText);
  if (problem) return { ok: false, message: problem };
  const count = Number(intText(countText));
  const pick = createPicker(bytes);
  const pool = names.slice();
  try {
    for (let i = 0; i < count; i += 1) {
      const j = i + pick(pool.length - i);
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
  } catch (e) {
    if (e && e.code === 'E_BYTES') return { ok: false, message: t('tool_random.randomShort') };
    throw e;
  }
  return { ok: true, picked: pool.slice(0, count) };
}

/** 随机数参数检查：返回 {ok, min, max, count, range} 或 {ok:false, message} */
function checkNumbers({ min, max, count, unique }) {
  const [a, b, c] = [intText(min), intText(max), intText(count)];
  if (!isInt(a) || !isInt(b)) return { ok: false, message: t('tool_random.minMaxBad') };
  const lo = Number(a);
  const hi = Number(b);
  if (Math.abs(lo) > MAX_ABS || Math.abs(hi) > MAX_ABS) return { ok: false, message: t('tool_random.rangeMax') };
  if (lo > hi) return { ok: false, message: t('tool_random.minGtMax') };
  if (!isInt(c) || Number(c) < 1 || Number(c) > MAX_NUMBERS)
    return { ok: false, message: t('tool_random.numCountBad', { n: MAX_NUMBERS }) };
  const range = hi - lo + 1;
  const n = Number(c);
  if (unique && n > range) return { ok: false, message: t('tool_random.uniqueOver', { n: range }) };
  return { ok: true, min: lo, max: hi, count: n, range };
}

/**
 * 随机整数：范围 [min, max]，count 个；unique 为 true 时不重复；sort 为 true 时从小到大排。
 * @returns {{ok: true, values: number[]} | {ok: false, message: string}}
 */
function numbers(params, bytes) {
  const p = checkNumbers(params);
  if (!p.ok) return p;
  const pick = createPicker(bytes);
  const values = [];
  try {
    if (!params.unique) {
      for (let i = 0; i < p.count; i += 1) values.push(p.min + pick(p.range));
    } else if (p.range <= SMALL_RANGE) {
      const pool = [];
      for (let v = p.min; v <= p.max; v += 1) pool.push(v);
      for (let i = 0; i < p.count; i += 1) {
        const j = i + pick(pool.length - i);
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
        values.push(pool[i]);
      }
    } else {
      const seen = new Set();
      while (values.length < p.count) {
        const v = p.min + pick(p.range);
        if (seen.has(v)) continue;
        seen.add(v);
        values.push(v);
      }
    }
  } catch (e) {
    if (e && e.code === 'E_BYTES') return { ok: false, message: t('tool_random.randomShort') };
    throw e;
  }
  if (params.sort) values.sort((x, y) => x - y);
  return { ok: true, values };
}

/**
 * 掷骰子。
 * @returns {{ok: true, faces: number[], total: number} | {ok: false, message: string}}
 */
function roll({ dice, sides }, bytes) {
  const n = Number(dice);
  const s = Number(sides);
  if (!Number.isInteger(n) || n < 1 || n > MAX_DICE)
    return { ok: false, message: t('tool_random.diceBad', { n: MAX_DICE }) };
  if (!DICE_SIDES.includes(s)) return { ok: false, message: t('tool_random.sidesBad') };
  const pick = createPicker(bytes);
  try {
    const faces = [];
    for (let i = 0; i < n; i += 1) faces.push(1 + pick(s));
    return { ok: true, faces, total: faces.reduce((a, b) => a + b, 0) };
  } catch (e) {
    if (e && e.code === 'E_BYTES') return { ok: false, message: t('tool_random.randomShort') };
    throw e;
  }
}

/** 各模式需要的字节数 */
function bytesNeeded(mode, params = {}) {
  if (mode === 'draw') return bytesFor(Number(intText(params.count)) || 1);
  if (mode === 'number') {
    const c = Number(intText(params.count)) || 1;
    // 不重复且范围大时用拒绝法，碰撞很少，再多留一倍
    return bytesFor(params.unique ? c * 2 : c);
  }
  return bytesFor(Number(params.dice) || 1);
}

module.exports = {
  MAX_NAMES,
  MAX_NUMBERS,
  MAX_ABS,
  MAX_DICE,
  DICE_SIDES,
  fallbackBytes,
  createPicker,
  parseNames,
  checkDraw,
  draw,
  checkNumbers,
  numbers,
  roll,
  bytesNeeded
};
