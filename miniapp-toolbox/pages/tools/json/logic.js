// JSON 格式化 / 压缩 / 校验（纯函数）
// 不同 JS 引擎的 JSON.parse 报错信息不一致，所以这里自带一个严格校验器来定位错误的行和列。

const { t } = require('../../../utils/i18n');

const WS = ' \t\n\r';

// 校验文本，返回 { ok:true } 或 { ok:false, pos, reason }
function validate(text) {
  const s = String(text);
  let i = 0;
  const fail = (reason, pos = i) => {
    const e = { pos, reason };
    throw e;
  };
  const skip = () => {
    while (i < s.length && WS.includes(s[i])) i += 1;
  };
  // 出错位置的字符。emoji 等占两个 UTF-16 单元，要按码点整个取出，否则提示里只有半个字符（显示成乱码）
  const describeChar = (pos) =>
    pos >= s.length
      ? t('tool_json.unexpectedEnd')
      : t('tool_json.unexpectedChar', { c: Array.from(s.slice(pos, pos + 2))[0] });

  function parseString() {
    i += 1; // 开头的引号
    while (i < s.length) {
      const c = s[i];
      if (c === '"') {
        i += 1;
        return;
      }
      if (c === '\\') {
        const n = s[i + 1];
        if (n === 'u') {
          if (!/^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) fail(t('tool_json.errUnicode'), i);
          i += 6;
        } else if ('"\\/bfnrt'.includes(n) && n !== undefined) i += 2;
        else fail(t('tool_json.errEscape'), i);
      } else if (c < ' ') fail(t('tool_json.errControl'), i);
      else i += 1;
    }
    fail(t('tool_json.errStringEnd'), s.length);
  }

  function parseNumber() {
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(s.slice(i));
    if (!m) fail(t('tool_json.errNumber'), i);
    i += m[0].length;
  }

  function parseValue(depth) {
    if (depth > 500) fail(t('tool_json.errDepth'));
    skip();
    const c = s[i];
    if (c === '{') {
      i += 1;
      skip();
      if (s[i] === '}') {
        i += 1;
        return;
      }
      for (;;) {
        skip();
        if (s[i] !== '"') fail(t('tool_json.errKeyQuote', { d: describeChar(i) }));
        parseString();
        skip();
        if (s[i] !== ':') fail(t('tool_json.errColon', { d: describeChar(i) }));
        i += 1;
        parseValue(depth + 1);
        skip();
        if (s[i] === ',') {
          i += 1;
          continue;
        }
        if (s[i] === '}') {
          i += 1;
          return;
        }
        fail(t('tool_json.errCommaObj', { d: describeChar(i) }));
      }
    } else if (c === '[') {
      i += 1;
      skip();
      if (s[i] === ']') {
        i += 1;
        return;
      }
      for (;;) {
        parseValue(depth + 1);
        skip();
        if (s[i] === ',') {
          i += 1;
          continue;
        }
        if (s[i] === ']') {
          i += 1;
          return;
        }
        fail(t('tool_json.errCommaArr', { d: describeChar(i) }));
      }
    } else if (c === '"') parseString();
    else if (c === '-' || (c >= '0' && c <= '9')) parseNumber();
    else if (s.startsWith('true', i)) i += 4;
    else if (s.startsWith('false', i)) i += 5;
    else if (s.startsWith('null', i)) i += 4;
    else fail(describeChar(i));
  }

  try {
    parseValue(0);
    skip();
    if (i < s.length) fail(t('tool_json.errTrailing', { d: describeChar(i) }));
    return { ok: true };
  } catch (e) {
    if (e && typeof e.pos === 'number') return { ok: false, pos: e.pos, reason: e.reason };
    return { ok: false, pos: i, reason: t('tool_json.errParse') };
  }
}

// ---------- 数字原样保留 ----------
// JSON.parse 会悄悄改掉 JS 存不下的数字：12345678901234567890 → 12345678901234567000，1e400 → null。
// 格式化 / 压缩时把这类数字按原文输出：先换成占位字符串，JSON.stringify 之后再换回原文。
const TOKEN = /"(?:[^"\\]|\\.)*"|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
const MARKS = ['1', '2', '3', '4', '5', '6', '7']; // 占位用 U+0001 ~ U+0007，选原文里没有转义写出来的那个

// 数字文本 → 「有效数字 e 指数」的规范写法，1.0、1e0、1 都是 '1e0'；不是有限数字返回 null
function canonNumber(text) {
  const m = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!m) return null;
  const frac = m[3] || '';
  let digits = (m[2] + frac).replace(/^0+/, '');
  if (!digits) return '0';
  const zeros = /0*$/.exec(digits)[0].length;
  digits = digits.slice(0, digits.length - zeros);
  return `${m[1]}${digits}e${Number(m[4] || 0) - frac.length + zeros}`;
}

// 解析成 JS 数字后值会变（超出精度、溢出、下溢）
const numberChanges = (lit) => canonNumber(lit) !== canonNumber(String(Number(lit)));

/** 序列化 value；原文 src 里 JSON.parse 会改值的数字按原文输出。space 为缩进（压缩时不传） */
function stringifyKeepNumbers(src, value, space) {
  const lower = src.toLowerCase();
  const mark = MARKS.find((c) => !lower.includes('\\u000' + c));
  const raw = [];
  const text =
    mark === undefined
      ? src
      : src.replace(TOKEN, (tok) => {
          if (tok[0] === '"' || !numberChanges(tok)) return tok;
          raw.push(tok);
          return `"\\u000${mark}${raw.length - 1}\\u000${mark}"`;
        });
  if (!raw.length) return JSON.stringify(value, null, space);
  const back = new RegExp(`"\\\\u000${mark}(\\d+)\\\\u000${mark}"`, 'g');
  return JSON.stringify(JSON.parse(text), null, space).replace(back, (m, k) => raw[Number(k)]);
}

// 字符位置 -> 行列（从 1 开始）
function lineCol(text, pos) {
  const before = String(text).slice(0, pos);
  const lines = before.split(/\r\n|\r|\n/);
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

// 统一入口：mode 为 'format' | 'minify' | 'check'；indent 为 2 或 4
function run(text, mode = 'format', indent = 2) {
  const s = String(text == null ? '' : text);
  if (!s.trim()) return { ok: false, message: t('tool_json.empty') };
  const v = validate(s);
  if (!v.ok) {
    const { line, column } = lineCol(s, v.pos);
    return { ok: false, line, column, message: t('tool_json.position', { line, col: column, reason: v.reason }) };
  }
  let value;
  try {
    value = JSON.parse(s);
  } catch (e) {
    return { ok: false, message: t('tool_json.invalid') };
  }
  if (mode === 'check') return { ok: true, text: '', message: t('tool_json.valid') + summary(value) };
  const out = stringifyKeepNumbers(s, value, mode === 'minify' ? undefined : indent === 4 ? 4 : 2);
  return {
    ok: true,
    text: out,
    message: (mode === 'minify' ? t('tool_json.minified') : t('tool_json.formatted')) + summary(value)
  };
}

// 顶层类型与规模
function summary(value) {
  if (Array.isArray(value)) return t('tool_json.sumArray', { n: value.length });
  if (value && typeof value === 'object') return t('tool_json.sumObject', { n: Object.keys(value).length });
  return t('tool_json.sumValue');
}

module.exports = { validate, lineCol, run };
