// 单位换算（纯函数）：长度、重量、温度
// 长度、重量用「比例」换算到基准单位（米、千克）；温度单独处理。

const { t } = require('../../../utils/i18n');

// 名称按界面语言取词（locales 的 tool_unit 分区）；换算系数 f 不随语言变化
const unit = (id, f) => ({
  id,
  f,
  get name() {
    return t('tool_unit.' + id);
  }
});
const category = (id, base, units) => ({
  id,
  base,
  units,
  get name() {
    return t('tool_unit.' + id);
  }
});

const CATEGORIES = [
  category('length', 'm', [
    unit('mm', 0.001),
    unit('cm', 0.01),
    unit('m', 1),
    unit('km', 1000),
    unit('in', 0.0254),
    unit('ft', 0.3048),
    unit('yd', 0.9144),
    unit('mi', 1609.344),
    unit('chi', 1 / 3),
    unit('li', 500)
  ]),
  category('weight', 'kg', [
    unit('mg', 1e-6),
    unit('g', 0.001),
    unit('kg', 1),
    unit('t', 1000),
    unit('jin', 0.5),
    unit('liang', 0.05),
    unit('lb', 0.45359237),
    unit('oz', 0.028349523125)
  ]),
  category('temperature', 'C', [unit('C'), unit('F'), unit('K')])
];

const getCategory = (id) => CATEGORIES.find((c) => c.id === id);

// 解析输入的数字：允许负号、小数点、科学计数法；其他一律报错
function parseNumber(text) {
  const s = String(text == null ? '' : text).trim();
  if (!s) return { ok: false, empty: true, message: t('tool_unit.enterNumber') };
  if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return { ok: false, message: t('tool_unit.onlyNumber') };
  const n = Number(s);
  if (!Number.isFinite(n)) return { ok: false, message: t('tool_unit.tooBig') };
  return { ok: true, value: n };
}

// 去掉浮点误差并避免多余的 0：保留 12 位有效数字
function formatNumber(n) {
  if (n === 0 || Object.is(n, -0)) return '0';
  return String(Number(n.toPrecision(12)));
}

const toCelsius = { C: (v) => v, F: (v) => ((v - 32) * 5) / 9, K: (v) => v - 273.15 };
const fromCelsius = { C: (v) => v, F: (v) => (v * 9) / 5 + 32, K: (v) => v + 273.15 };

// 换算数值：返回 { ok, value } 或 { ok:false, message }
function convert(categoryId, from, to, value) {
  const cat = getCategory(categoryId);
  if (!cat) return { ok: false, message: t('tool_unit.pickCategory') };
  const a = cat.units.find((u) => u.id === from);
  const b = cat.units.find((u) => u.id === to);
  if (!a || !b) return { ok: false, message: t('tool_unit.pickUnit') };
  if (cat.id === 'temperature') {
    const c = toCelsius[from](value);
    if (c < -273.15 - 1e-9) return { ok: false, message: t('tool_unit.belowZero') };
    return { ok: true, value: fromCelsius[to](c) };
  }
  return { ok: true, value: (value * a.f) / b.f };
}

// 文本入口：输入文本 -> 输出文本
function convertText(categoryId, from, to, text) {
  const p = parseNumber(text);
  if (!p.ok) return p;
  const r = convert(categoryId, from, to, p.value);
  return r.ok ? { ok: true, text: formatNumber(r.value) } : r;
}

module.exports = { CATEGORIES, getCategory, parseNumber, formatNumber, convert, convertText };
