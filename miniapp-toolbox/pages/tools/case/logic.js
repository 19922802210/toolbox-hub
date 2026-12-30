// 大小写与命名风格转换（纯函数）

// 把一行文字拆成单词：识别空格、下划线、短横线，以及 camelCase 的大小写边界
function splitWords(line) {
  return String(line)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_-]+/)
    .filter(Boolean);
}

const { t } = require('../../../utils/i18n');

const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

// 名称按界面语言取词（locales 的 tool_case 分区）
const mode = (id, sample) => ({
  id,
  sample,
  get name() {
    return t('tool_case.' + id);
  }
});
const MODES = [
  mode('upper', 'HELLO WORLD'),
  mode('lower', 'hello world'),
  mode('title', 'Hello World'),
  mode('camel', 'helloWorld'),
  mode('snake', 'hello_world'),
  mode('kebab', 'hello-world')
];

// 给页面用的转换方式列表（每次现取，保证是当前语言）
const modeRows = () => MODES.map((m) => ({ id: m.id, name: m.name, sample: m.sample }));

// 单行转换
function convertLine(line, mode) {
  switch (mode) {
    case 'upper':
      return line.toUpperCase();
    case 'lower':
      return line.toLowerCase();
    case 'title':
      // 分隔符后的第一个字符转大写。不能只认 a-z：先整体转小写后，École、Über 的首字母会变成小写且不再改回
      return line
        .toLowerCase()
        .replace(/(^|[\s_.,;:!?"“”()[\]/-])([^\s_.,;:!?"“”()[\]/-])/g, (m, p, c) => p + c.toUpperCase());
    case 'camel':
      return splitWords(line)
        .map((w, i) => (i === 0 ? w.toLowerCase() : cap(w)))
        .join('');
    case 'snake':
      return splitWords(line)
        .map((w) => w.toLowerCase())
        .join('_');
    case 'kebab':
      return splitWords(line)
        .map((w) => w.toLowerCase())
        .join('-');
    default:
      return line;
  }
}

// 多行文本逐行转换，保留换行
function convert(text, mode) {
  const s = String(text == null ? '' : text);
  if (!s.trim()) return { ok: false, message: t('tool_case.empty') };
  if (!MODES.some((m) => m.id === mode)) return { ok: false, message: t('tool_case.noMode') };
  return {
    ok: true,
    text: s
      .split(/(\r\n|\r|\n)/)
      .map((part, i) => (i % 2 ? part : convertLine(part, mode)))
      .join('')
  };
}

module.exports = { modeRows, MODES, splitWords, convertLine, convert };
