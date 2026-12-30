// 人民币金额大写与数字千分位（纯函数）
// 全程按字符串处理，不经过浮点数，避免 0.1 + 0.2 这类误差。
// 大写规则按《正确填写票据和结算凭证的基本规定》：到「元」为止写「整」，到「角」为止不写「整」；
// 「角」位为 0 而「分」位不为 0 时元后写「零」；中间连续的 0 只写一个「零」；「拾」前必须带数字（壹拾）。
// 规定允许两种写法的地方（例如 1680.32、107000.53），这里统一取不额外加「零」的写法。
const { t } = require('../../../utils/i18n');

const DIGITS = '零壹贰叁肆伍陆柒捌玖';
const UNITS = ['', '拾', '佰', '仟'];
const SECTIONS = ['', '万', '亿'];
const MAX_INT_DIGITS = 12; // 最大 999,999,999,999.99（玖仟玖佰玖拾玖亿……玖角玖分）
const MAX_INPUT = 40;
const MAX_TEXT = '999,999,999,999.99';

// 全角数字和小数点换成半角，方便直接粘贴表格或聊天里的金额
const toHalfWidth = (s) => s.replace(/[０-９．－＋]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/**
 * 解析金额文本。允许 ¥ / ￥ / RMB 前缀、千分位逗号、空格、正负号。
 * @param {string} text 用户输入
 * @returns {{ok: true, negative: boolean, int: string, frac: string} | {ok: false, code: string, message: string}}
 *   int 是去掉前导 0 的整数部分（至少 '0'），frac 是小数部分原样的数字串
 */
function parse(text) {
  const raw = toHalfWidth(String(text === undefined || text === null ? '' : text)).trim();
  if (!raw) return { ok: false, code: 'empty', message: t('tool_rmb.empty') };
  if (raw.length > MAX_INPUT) return { ok: false, code: 'long', message: t('tool_rmb.tooLong', { n: MAX_INPUT }) };
  let s = raw.replace(/[\s,，_']/g, '').replace(/^(?:RMB|CNY)/i, '');
  let negative = false;
  if (/^[-−+]/.test(s)) {
    negative = s[0] !== '+';
    s = s.slice(1);
  }
  s = s.replace(/^[¥￥]/, '');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return { ok: false, code: 'nan', message: t('tool_rmb.notNumber') };
  return { ok: true, negative, int: m[1].replace(/^0+(?=\d)/, '') || '0', frac: m[2] || '' };
}

// 整数部分转大写（不含「元」）；0 返回空串
function intToUpper(int) {
  if (/^0*$/.test(int)) return '';
  let out = '';
  let zero = false; // 前面有没写出来的 0，遇到下一个非 0 数字时补一个「零」
  let sectionHas = false; // 当前四位一节里有没有非 0 数字，决定要不要写「万」「亿」
  const n = int.length;
  for (let i = 0; i < n; i += 1) {
    const d = int.charCodeAt(i) - 48;
    const pos = n - 1 - i;
    const unit = pos % 4;
    const section = (pos - unit) / 4;
    if (d === 0) zero = true;
    else {
      if (zero && out) out += '零';
      zero = false;
      out += DIGITS[d] + UNITS[unit];
      sectionHas = true;
    }
    if (unit === 0 && section > 0) {
      if (sectionHas) out += SECTIONS[section];
      sectionHas = false;
    }
  }
  return out;
}

// 小数部分超过两位时：多出来的全是 0 就去掉，否则返回 null
function cents(frac) {
  if (frac.length <= 2) return frac;
  return /^\d{2}0+$/.test(frac) ? frac.slice(0, 2) : null;
}

/**
 * 转成人民币大写。
 * @param {object} p parse() 成功的结果
 * @param {{prefix?: boolean}} [opts] prefix：前面加「人民币」
 * @returns {{ok: true, text: string} | {ok: false, code: string, message: string}}
 */
function toUpper(p, opts = {}) {
  const frac = cents(p.frac);
  if (frac === null) return { ok: false, code: 'decimals', message: t('tool_rmb.tooManyDecimals') };
  if (p.int.length > MAX_INT_DIGITS)
    return { ok: false, code: 'max', message: t('tool_rmb.tooBig', { max: MAX_TEXT }) };
  const jiao = frac.length > 0 ? frac.charCodeAt(0) - 48 : 0;
  const fen = frac.length > 1 ? frac.charCodeAt(1) - 48 : 0;
  const intText = intToUpper(p.int);
  let out = intText ? intText + '元' : '';
  if (!jiao && !fen) out = (out || '零元') + '整';
  else {
    if (jiao) out += DIGITS[jiao] + '角';
    else if (intText) out += '零'; // 叁佰贰拾伍元零肆分
    if (fen) out += DIGITS[fen] + '分';
  }
  if (p.negative && (intText || jiao || fen)) out = '负' + out;
  return { ok: true, text: (opts.prefix ? '人民币' : '') + out };
}

const group3 = (int) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/**
 * 千分位：整数部分每三位加逗号，小数部分保持原样（不补零、不四舍五入）。
 * @param {object} p parse() 成功的结果
 */
function grouped(p) {
  const neg = p.negative && !/^0*$/.test(p.int + p.frac) ? '-' : '';
  return neg + group3(p.int) + (p.frac ? '.' + p.frac : '');
}

/** 金额写法：¥ 加千分位，固定两位小数。小数超过两位（且不全是 0）时返回空串 */
function money(p) {
  const frac = cents(p.frac);
  if (frac === null) return '';
  const neg = p.negative && !/^0*$/.test(p.int + frac) ? '-' : '';
  return neg + '¥' + group3(p.int) + '.' + (frac + '00').slice(0, 2);
}

/**
 * 页面用的一次性分析：输入文本 → 大写、千分位、金额三种结果。
 * 小数超过两位时千分位照常给出，只有大写和金额报错。
 */
function analyze(text, opts = {}) {
  const p = parse(text);
  if (!p.ok) return { ok: false, message: p.message, code: p.code };
  const up = toUpper(p, opts);
  return {
    ok: true,
    upper: up.ok ? up.text : '',
    upperError: up.ok ? '' : up.message,
    grouped: grouped(p),
    money: up.ok ? money(p) : ''
  };
}

/** 复制全部：每种结果一行，带标签 */
function toText(r) {
  const lines = [];
  if (r.upper) lines.push(t('tool_rmb.upperLabel') + t('tool_rmb.colon') + r.upper);
  lines.push(t('tool_rmb.groupedLabel') + t('tool_rmb.colon') + r.grouped);
  if (r.money) lines.push(t('tool_rmb.moneyLabel') + t('tool_rmb.colon') + r.money);
  return lines.join('\n');
}

module.exports = { MAX_INT_DIGITS, MAX_INPUT, parse, intToUpper, toUpper, grouped, money, analyze, toText };
