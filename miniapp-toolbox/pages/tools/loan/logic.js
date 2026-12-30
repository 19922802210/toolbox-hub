// 房贷 / 贷款计算（纯函数）：等额本息、等额本金
// 金额全部换成「分」做整数运算：每期利息按剩余本金 × 月利率四舍五入到分，最后一期把剩余本金一次还清，
// 这样还款明细逐行相加正好等于总额。银行的取整方式可能不同，结果会有几分钱的差异，页面上有提示。
const { t } = require('../../../utils/i18n');

const MAX_YUAN = 1e9; // 贷款金额上限 10 亿元
const MAX_MONTHS = 600; // 期数上限 600 期（50 年）
const MAX_RATE = 36; // 年利率上限 36%
const UNIT_FACTOR = { wan: 10000, yuan: 1 };

// 宽松的正数解析：允许千分位逗号与空格；返回 NaN 表示不是数字
function num(text) {
  const s = String(text === undefined || text === null ? '' : text)
    .replace(/[\s,，]/g, '')
    .trim();
  if (!/^\d*\.?\d+$|^\d+\.$/.test(s)) return NaN;
  return Number(s);
}

/**
 * 校验并换算输入。
 * @param {{amount: string, unit: 'wan'|'yuan', months: string, rate: string}} input
 * @returns {{ok: true, principal: number, n: number, annualRate: number, r: number} | {ok: false, field: string, message: string}}
 *   principal 为分（整数），r 为月利率（小数）
 */
function parseInput(input = {}) {
  const fail = (field, key, params) => ({ ok: false, field, message: t('tool_loan.' + key, params) });
  const factor = UNIT_FACTOR[input.unit] || UNIT_FACTOR.wan;
  if (!String(input.amount || '').trim()) return fail('amount', 'amountEmpty');
  const amount = num(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return fail('amount', 'amountBad');
  const yuan = amount * factor;
  if (yuan > MAX_YUAN) return fail('amount', 'amountMax', { max: MAX_YUAN / 1e8 });
  const principal = Math.round(yuan * 100);
  if (principal < 100) return fail('amount', 'amountMin');
  if (!String(input.months || '').trim()) return fail('months', 'monthsEmpty');
  const n = num(input.months);
  if (!Number.isInteger(n) || n < 1 || n > MAX_MONTHS) return fail('months', 'monthsBad', { max: MAX_MONTHS });
  if (!String(input.rate || '').trim()) return fail('rate', 'rateEmpty');
  const annualRate = num(input.rate);
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > MAX_RATE)
    return fail('rate', 'rateBad', { max: MAX_RATE });
  return { ok: true, principal, n, annualRate, r: annualRate / 100 / 12 };
}

/**
 * 等额本息：每月还款额相同。
 * @param {number} principal 本金（分）
 * @param {number} n 期数
 * @param {number} r 月利率
 * @returns {{rows: Array<{k: number, payment: number, principal: number, interest: number, balance: number}>, monthly: number, totalInterest: number, totalPayment: number}}
 */
function equalPayment(principal, n, r) {
  let monthly;
  if (r === 0) monthly = Math.round(principal / n);
  else {
    const f = Math.pow(1 + r, n);
    monthly = Math.round((principal * r * f) / (f - 1));
  }
  const rows = [];
  let balance = principal;
  let totalInterest = 0;
  for (let k = 1; k <= n; k += 1) {
    const interest = Math.round(balance * r);
    const part = k === n ? balance : Math.min(balance, Math.max(0, monthly - interest));
    balance -= part;
    totalInterest += interest;
    rows.push({ k, payment: part + interest, principal: part, interest, balance });
  }
  return { rows, monthly, totalInterest, totalPayment: principal + totalInterest };
}

/**
 * 等额本金：每月还的本金相同，利息逐月减少。
 * @returns {{rows: Array, first: number, last: number, decrease: number, totalInterest: number, totalPayment: number}}
 */
function equalPrincipal(principal, n, r) {
  const part = Math.round(principal / n);
  const rows = [];
  let balance = principal;
  let totalInterest = 0;
  for (let k = 1; k <= n; k += 1) {
    const interest = Math.round(balance * r);
    const p = k === n ? balance : Math.min(balance, part);
    balance -= p;
    totalInterest += interest;
    rows.push({ k, payment: p + interest, principal: p, interest, balance });
  }
  return {
    rows,
    first: rows[0].payment,
    last: rows[rows.length - 1].payment,
    decrease: Math.round(part * r),
    totalInterest,
    totalPayment: principal + totalInterest
  };
}

/** 分 → 带千分位的元，例如 123456 → '1,234.56' */
function yuan(fen) {
  const neg = fen < 0;
  const abs = Math.abs(Math.round(fen));
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-' : '') + int + '.' + String(abs % 100).padStart(2, '0');
}

/**
 * 一次算出两种方式，页面按选中的方式展示，另一种用来对比。
 * @returns {{ok: true, input: object, ep: object, epr: object, saving: number} | {ok: false, field: string, message: string}}
 */
function calc(input) {
  const p = parseInput(input);
  if (!p.ok) return p;
  const ep = equalPayment(p.principal, p.n, p.r);
  const epr = equalPrincipal(p.principal, p.n, p.r);
  return { ok: true, input: p, ep, epr, saving: ep.totalInterest - epr.totalInterest };
}

/** 年利率显示：最多 4 位小数，去掉多余的 0 */
const rateText = (rate) => String(Number(rate.toFixed(4)));

/**
 * 结果摘要行（页面的 kv 列表）。
 * @param {object} res calc() 的成功结果
 * @param {'ep'|'epr'} method 等额本息 ep / 等额本金 epr
 */
function summaryRows(res, method) {
  const y = (fen) => t('tool_loan.yuanV', { v: yuan(fen) });
  const m = res[method];
  const lastEp = m.rows && m.rows.length ? m.rows[m.rows.length - 1].payment : 0;
  const rows =
    method === 'ep'
      ? [{ label: t('tool_loan.monthly'), value: y(m.monthly), strong: true }].concat(
          // 每期四舍五入后，最后一期会把尾差补齐，金额和每月月供略有不同
          m.rows.length > 1 && lastEp !== m.monthly ? [{ label: t('tool_loan.lastAdj'), value: y(lastEp) }] : []
        )
      : [
          { label: t('tool_loan.first'), value: y(m.first), strong: true },
          { label: t('tool_loan.decrease'), value: y(m.decrease) },
          { label: t('tool_loan.last'), value: y(m.last) }
        ];
  return rows.concat([
    { label: t('tool_loan.totalInterest'), value: y(m.totalInterest) },
    { label: t('tool_loan.totalPayment'), value: y(m.totalPayment) },
    { label: t('tool_loan.principal'), value: y(res.input.principal) },
    { label: t('tool_loan.periods'), value: t('tool_loan.periodsV', { n: res.input.n }) }
  ]);
}

/** 两种方式的利息差，用一句话说明 */
function compareText(res) {
  if (res.saving <= 0) return t('tool_loan.sameInterest');
  return t('tool_loan.saving', { v: yuan(res.saving) });
}

/**
 * 还款明细的前 count 期（count 为 0 或超过期数时取全部），已格式化成文字。
 */
function scheduleRows(res, method, count) {
  const all = res[method].rows;
  const n = count > 0 ? Math.min(count, all.length) : all.length;
  return all.slice(0, n).map((x) => ({
    k: x.k,
    payment: yuan(x.payment),
    principal: yuan(x.principal),
    interest: yuan(x.interest),
    balance: yuan(x.balance)
  }));
}

/** 复制用的完整文字 */
function toText(res) {
  const p = res.input;
  const y = (fen) => t('tool_loan.yuanV', { v: yuan(fen) });
  return [
    t('tool_loan.textHead', { amount: y(p.principal), n: p.n, rate: rateText(p.annualRate) }),
    t('tool_loan.textEp', { m: y(res.ep.monthly), i: y(res.ep.totalInterest), s: y(res.ep.totalPayment) }),
    t('tool_loan.textEpr', {
      f: y(res.epr.first),
      d: y(res.epr.decrease),
      i: y(res.epr.totalInterest),
      s: y(res.epr.totalPayment)
    }),
    compareText(res),
    t('tool_loan.textNote')
  ].join('\n');
}

module.exports = {
  MAX_YUAN,
  MAX_MONTHS,
  MAX_RATE,
  parseInput,
  equalPayment,
  equalPrincipal,
  yuan,
  calc,
  rateText,
  summaryRows,
  compareText,
  scheduleRows,
  toText
};
