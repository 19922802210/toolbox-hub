// 日期、数字格式化（纯函数），文案随界面语言
const { t } = require('./i18n');
const pad = (n) => String(n).padStart(2, '0');

function greeting(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 11) return t('fmt.morning');
  if (h >= 11 && h < 13) return t('fmt.noon');
  if (h >= 13 && h < 18) return t('fmt.afternoon');
  return t('fmt.evening');
}

function formatDate(ts = Date.now()) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateTime(ts = Date.now()) {
  const d = new Date(ts);
  return `${formatDate(ts)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const weekday = (date = new Date()) => t('fmt.weekday', { d: t('fmt.weekdays')[date.getDay()] });

function formatNumber(n) {
  const v = Number(n) || 0;
  // 各档的除数、单位和小数位都在语言文件里（中文 万/亿，英文 K/M/B）
  for (let i = 1; i <= 3; i += 1) {
    const div = Number(t(`fmt.div${i}`));
    if (div > 0 && v >= div) return t(`fmt.unit${i}`, { n: (v / div).toFixed(Number(t(`fmt.digits${i}`))) });
  }
  return String(v);
}

function formatSize(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

module.exports = { greeting, formatDate, formatDateTime, weekday, formatNumber, formatSize };
