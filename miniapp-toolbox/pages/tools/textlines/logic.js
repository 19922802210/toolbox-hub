// 文本去重 / 排序（按行处理，纯函数）
const { t } = require('../../../utils/i18n');

// 比较函数：中文按拼音（localeCompare 'zh'）；环境不支持时退回码点比较
function compare(a, b) {
  try {
    return a.localeCompare(b, 'zh');
  } catch (e) {
    return a < b ? -1 : a > b ? 1 : 0;
  }
}

// opts: { trim, removeEmpty, dedupe, ignoreCase, sort: 'none' | 'asc' | 'desc' }
function process(text, opts = {}) {
  const s = String(text == null ? '' : text);
  if (!s.trim()) return { ok: false, message: t('tool_textlines.empty') };
  let lines = s.split(/\r\n|\r|\n/);
  const before = lines.length;
  if (opts.trim) lines = lines.map((l) => l.trim());
  if (opts.removeEmpty) lines = lines.filter((l) => l.trim() !== '');
  if (opts.dedupe) {
    // 保留首次出现的顺序
    const seen = new Set();
    lines = lines.filter((l) => {
      const k = opts.ignoreCase ? l.toLowerCase() : l;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }
  if (opts.sort === 'asc') lines = lines.slice().sort(compare);
  else if (opts.sort === 'desc') lines = lines.slice().sort((a, b) => compare(b, a));
  return { ok: true, lines, text: lines.join('\n'), before, after: lines.length, removed: before - lines.length };
}

module.exports = { process, compare };
