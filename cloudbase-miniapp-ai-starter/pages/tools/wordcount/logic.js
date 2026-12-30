// 字数统计（纯函数）
// 字符数按 Unicode 码点计，一个 emoji 算 1 个（带肤色或组合的 emoji 会算成多个）。
const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]|[\ud840-\ud87f][\udc00-\udfff]/g;
const WORD = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g;

function count(text) {
  const s = String(text == null ? '' : text);
  if (!s) return { chars: 0, charsNoSpace: 0, cjk: 0, words: 0, lines: 0, paragraphs: 0 };
  const chars = Array.from(s).length;
  const charsNoSpace = Array.from(s.replace(/\s/g, '')).length;
  const cjk = (s.match(CJK) || []).length;
  const words = (s.match(WORD) || []).length;
  // 行数：末尾的换行不算新的一行；全是空白时按 0 行
  const lines = s.trim() ? s.replace(/(\r\n|\r|\n)$/, '').split(/\r\n|\r|\n/).length : 0;
  // 段落：以空行分隔的非空块
  const paragraphs = s.split(/(?:\r\n|\r|\n)\s*(?:\r\n|\r|\n)/).filter((p) => p.trim()).length;
  return { chars, charsNoSpace, cjk, words, lines, paragraphs };
}

const { t } = require('../../../utils/i18n');

// 页面展示用的行
function rows(c) {
  return [
    { label: t('tool_wordcount.chars'), value: c.chars },
    { label: t('tool_wordcount.charsNoSpace'), value: c.charsNoSpace },
    { label: t('tool_wordcount.cjk'), value: c.cjk },
    { label: t('tool_wordcount.words'), value: c.words },
    { label: t('tool_wordcount.lines'), value: c.lines },
    { label: t('tool_wordcount.paragraphs'), value: c.paragraphs }
  ];
}

// 复制用的文字摘要
function toText(c) {
  return rows(c)
    .map((r) => t('common.kv', { k: r.label, v: r.value }))
    .join('\n');
}

module.exports = { count, rows, toText };
