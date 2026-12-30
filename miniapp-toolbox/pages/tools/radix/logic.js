// 进制转换（纯函数）：2 / 8 / 10 / 16 / 36 进制互转，支持任意长度的整数和负数
// 有 BigInt 时用 BigInt；没有（个别旧基础库）时用逐位除法，两条路径结果一致（有单测）。
// 不写 BigInt 字面量（如 10n），避免开发者工具的 ES6 转 ES5 编译不认识。
const { t } = require('../../../utils/i18n');

const BASES = [2, 8, 10, 16, 36];
const MAX_LEN = 1100; // 输入最多 1100 个字符（去掉分隔符之后），先挡住超长粘贴
const MAX_BITS = 1024; // 数值最多 1024 位二进制（约 308 位十进制），任何一栏的结果都能再粘回来转换
const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';
const PREFIX = { 2: /^0b/i, 8: /^0o/i, 16: /^0x/i };
const PREFIX_BASE = [
  [/^0x/i, 16],
  [/^0b/i, 2],
  [/^0o/i, 8]
];

const hasBigInt = () => typeof BigInt === 'function';

/**
 * 解析输入。允许正负号、空格 / 下划线 / 逗号分隔、与原进制对应的 0x / 0b / 0o 前缀，字母不分大小写。
 * @returns {{ok: true, negative: boolean, digits: number[]} | {ok: false, message: string}}
 *   digits 为去掉前导 0 后的各位数值（最高位在前），0 为 [0]
 */
function parse(text, base) {
  if (!BASES.includes(base)) return { ok: false, message: t('tool_radix.badBase') };
  let s = String(text === undefined || text === null ? '' : text).replace(/[\s_,']/g, '');
  if (!s) return { ok: false, message: t('tool_radix.empty') };
  let negative = false;
  if (/^[-+]/.test(s)) {
    negative = s[0] === '-';
    s = s.slice(1);
  }
  if (PREFIX[base] && PREFIX[base].test(s)) s = s.slice(2);
  else {
    // 带了别的进制的前缀（且前缀字母在当前进制里不是合法数字，例如十进制里的 0x）：提示切换，而不是报「非法字符 x」。
    // 十六进制的 0b1101 本身就是合法数字，不提示
    const other = PREFIX_BASE.find(([re]) => re.test(s));
    if (other && ALPHABET.indexOf(s[1].toLowerCase()) >= base)
      return { ok: false, message: t('tool_radix.prefixHint', { base: other[1] }) };
  }
  if (!s) return { ok: false, message: t('tool_radix.empty') };
  if (s.length > MAX_LEN) return { ok: false, message: t('tool_radix.tooLong', { n: MAX_LEN }) };
  const lower = s.toLowerCase();
  const digits = [];
  for (let i = 0; i < lower.length; i += 1) {
    const v = ALPHABET.indexOf(lower[i]);
    if (v < 0 || v >= base) return { ok: false, message: t('tool_radix.badDigit', { c: s[i], pos: i + 1, base }) };
    digits.push(v);
  }
  while (digits.length > 1 && digits[0] === 0) digits.shift();
  return { ok: true, negative: negative && !(digits.length === 1 && digits[0] === 0), digits };
}

/**
 * 不用 BigInt 的进制转换：反复做「大数 ÷ 目标进制」，余数倒序即为结果。
 * @param {number[]} digits 最高位在前，每位 < from
 * @returns {number[]} 最高位在前，每位 < to
 */
function convertDigits(digits, from, to) {
  let num = digits.slice();
  const out = [];
  while (num.length && !(num.length === 1 && num[0] === 0)) {
    const next = [];
    let rem = 0;
    for (let i = 0; i < num.length; i += 1) {
      const cur = rem * from + num[i];
      const q = Math.floor(cur / to);
      rem = cur % to;
      if (next.length || q) next.push(q);
    }
    out.push(rem);
    num = next;
  }
  return out.length ? out.reverse() : [0];
}

// 各位数值 → 文本
const toText = (digits, upper) => {
  const s = digits.map((d) => ALPHABET[d]).join('');
  return upper ? s.toUpperCase() : s;
};

/**
 * 转成其他进制。
 * @param {string} text 输入
 * @param {number} from 原进制
 * @param {{upper?: boolean, useBigInt?: boolean}} [opts] upper：字母大写（默认 true）；useBigInt：测试用，强制选择路径
 * @returns {{ok: true, values: Object<number, string>, bits: number, negative: boolean} | {ok: false, message: string}}
 */
function convert(text, from, opts = {}) {
  const p = parse(text, from);
  if (!p.ok) return p;
  const upper = opts.upper !== false;
  const useBig = opts.useBigInt === undefined ? hasBigInt() : opts.useBigInt && hasBigInt();
  const sign = p.negative ? '-' : '';
  const values = {};
  if (useBig) {
    const B = BigInt(from);
    let v = BigInt(0);
    p.digits.forEach((d) => {
      v = v * B + BigInt(d);
    });
    BASES.forEach((b) => {
      const s = v.toString(b);
      values[b] = sign + (upper ? s.toUpperCase() : s);
    });
  } else {
    BASES.forEach((b) => {
      values[b] = sign + toText(b === from ? p.digits : convertDigits(p.digits, from, b), upper);
    });
  }
  const bin = values[2].replace('-', '');
  const bits = bin === '0' ? 0 : bin.length;
  if (bits > MAX_BITS) return { ok: false, message: t('tool_radix.tooBig', { n: MAX_BITS }) };
  return { ok: true, values, bits, negative: p.negative };
}

/** 页面的结果行：进制名称、值 */
function resultRows(res) {
  return BASES.map((b) => ({ base: b, label: t('tool_radix.b' + b), value: res.values[b] }));
}

/** 复制全部 */
function copyAll(res) {
  return resultRows(res)
    .map((r) => r.label + t('tool_radix.colon') + r.value)
    .join('\n');
}

module.exports = { BASES, MAX_LEN, MAX_BITS, hasBigInt, parse, convertDigits, convert, resultRows, copyAll };
