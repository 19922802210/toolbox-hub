// 正则测试（纯函数）：编译、列出全部匹配与分组、高亮预览，以及「灾难回溯」防护
// JS 的正则没有超时，一旦遇到 (a+)+ 这类写法，几十个字符就能让页面卡死，而且没办法中途打断。
// 所以执行前先做静态检查，拦下三类常见的高风险写法：
//   1. 嵌套量词：会重复多次的分组里，开头或结尾有可变次数的量词并能吃掉相邻一轮的字符，例如 (a+)+、(\w+\s?)*、(.*a){20}
//   2. 重复分组里的分支能匹配同样的字符，例如 (a|a)*、(\w|\d)+、(.|\s)*、(a|aa)+
//   3. 相邻的两个无上限量词能匹配同样的字符，例如 \d+\d+、.*.*、\d+\s?\d+
// 静态检查是启发式的，不能保证覆盖所有情况；另外还限制文本 10000 字、最多列 200 处匹配、整体耗时 300 毫秒。
const { t } = require('../../../utils/i18n');

const MAX_PATTERN = 500;
const MAX_TEXT = 10000;
const MAX_MATCHES = 200;
const TIME_BUDGET = 300;
const PREVIEW_CHARS = 3000;
const MAX_SEGMENTS = 600;
const FLAGS = ['g', 'i', 'm', 's', 'u'];

// ---------- 字符集合（只为判断「会不会匹配同样的字符」，0-127 精确，128 以上合并成一个标记） ----------

function charSet() {
  return { w: [0, 0, 0, 0], other: false };
}
function addRange(set, lo, hi) {
  for (let c = Math.max(0, lo); c <= Math.min(127, hi); c += 1) set.w[c >> 5] |= 1 << (c & 31);
  if (hi > 127) set.other = true;
  return set;
}
function union(a, b) {
  const out = charSet();
  for (let i = 0; i < 4; i += 1) out.w[i] = a.w[i] | b.w[i];
  out.other = a.other || b.other;
  return out;
}
function intersects(a, b) {
  for (let i = 0; i < 4; i += 1) if (a.w[i] & b.w[i]) return true;
  return a.other && b.other;
}
// 取反：128 以上的字符当作一定包含（宁可多报，不漏报）
function complement(a) {
  const out = charSet();
  for (let i = 0; i < 4; i += 1) out.w[i] = ~a.w[i];
  out.other = true;
  return out;
}
const ANY = () => addRange(charSet(), 0, 0x10ffff);
const DIGIT = () => addRange(charSet(), 48, 57);
const WORD = () => addRange(addRange(addRange(addRange(charSet(), 48, 57), 65, 90), 97, 122), 95, 95);
const SPACE = () => {
  const s = addRange(addRange(charSet(), 9, 13), 32, 32);
  s.other = true; // 全角空格等
  return s;
};
const single = (code, ignoreCase) => {
  const s = addRange(charSet(), code, code);
  if (ignoreCase && code < 128) {
    const ch = String.fromCharCode(code);
    addRange(s, ch.toLowerCase().charCodeAt(0), ch.toLowerCase().charCodeAt(0));
    addRange(s, ch.toUpperCase().charCodeAt(0), ch.toUpperCase().charCodeAt(0));
  }
  return s;
};

// ---------- 简易解析：把表达式拆成「原子 / 分组 / 断言」，只保留判断风险需要的信息 ----------

const CLASS_ESC = { d: DIGIT, w: WORD, s: SPACE };
const CTRL = { n: 10, r: 13, t: 9, v: 11, f: 12, 0: 0 };

function parsePattern(src, ignoreCase) {
  let i = 0;
  const peek = () => src[i];

  // 读一个转义，返回 {set, code?} 或 {assert} 或 {backref}；code 只在转义表示单个字符时才有
  function escape(inClass) {
    const c = src[i + 1];
    i += 2;
    if (c === undefined) return { set: single(92, false), code: 92 };
    const lower = c.toLowerCase();
    if (CLASS_ESC[lower]) return { set: c === lower ? CLASS_ESC[lower]() : complement(CLASS_ESC[lower]()) };
    if (!inClass && (c === 'b' || c === 'B')) return { assert: true };
    if (!inClass && /[1-9]/.test(c)) {
      while (/\d/.test(peek() || '')) i += 1;
      return { backref: true };
    }
    if (!inClass && c === 'k' && peek() === '<') {
      const end = src.indexOf('>', i);
      i = end < 0 ? src.length : end + 1;
      return { backref: true };
    }
    let code;
    if (c === 'u' && peek() === '{') {
      const end = src.indexOf('}', i);
      code = parseInt(src.slice(i + 1, end < 0 ? i + 1 : end), 16);
      i = end < 0 ? i : end + 1;
    } else if (c === 'u' && /^[0-9a-f]{4}/i.test(src.slice(i, i + 4))) {
      code = parseInt(src.slice(i, i + 4), 16);
      i += 4;
    } else if (c === 'x' && /^[0-9a-f]{2}/i.test(src.slice(i, i + 2))) {
      code = parseInt(src.slice(i, i + 2), 16);
      i += 2;
    } else if (c === 'p' || c === 'P') {
      if (peek() === '{') {
        const end = src.indexOf('}', i);
        i = end < 0 ? i : end + 1;
      }
      return { set: ANY() };
    } else if (c === 'c' && /[a-z]/i.test(peek() || '')) {
      code = peek().toUpperCase().charCodeAt(0) % 32;
      i += 1;
    } else if (CTRL[c] !== undefined) code = CTRL[c];
    else code = c.charCodeAt(0);
    if (!Number.isFinite(code)) code = 0;
    return { set: single(code, ignoreCase), code };
  }

  // 读字符类里的一个成员：单个字符返回 {set, code}，\d 之类返回 {set}
  function classAtom() {
    if (src[i] === '\\') return escape(true);
    const code = src.codePointAt(i);
    i += code > 0xffff ? 2 : 1;
    return { set: single(code, ignoreCase), code };
  }

  // 字符类 [...]
  function charClass() {
    i += 1; // [
    let negate = false;
    if (peek() === '^') {
      negate = true;
      i += 1;
    }
    let set = charSet();
    while (i < src.length && src[i] !== ']') {
      const lo = classAtom();
      if (lo.code !== undefined && src[i] === '-' && src[i + 1] !== undefined && src[i + 1] !== ']') {
        i += 1; // -
        const hi = classAtom();
        if (hi.code === undefined) {
          // 形如 [a-\d]：- 按普通字符处理
          set = union(union(union(set, lo.set), single(45, false)), hi.set);
          continue;
        }
        const a = Math.min(lo.code, hi.code);
        const b = Math.max(lo.code, hi.code);
        addRange(set, a, b);
        if (ignoreCase) for (let c = a; c <= Math.min(b, 127); c += 1) set = union(set, single(c, true));
        continue;
      }
      set = union(set, lo.set);
    }
    i += 1; // ]
    return negate ? complement(set) : set;
  }

  // 量词：返回 {min, max} 或 null（不是量词）
  function quantifier() {
    const c = peek();
    let q = null;
    if (c === '*') q = { min: 0, max: Infinity, len: 1 };
    else if (c === '+') q = { min: 1, max: Infinity, len: 1 };
    else if (c === '?') q = { min: 0, max: 1, len: 1 };
    else if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(i));
      if (m) {
        const min = Number(m[1]);
        const max = m[2] === undefined ? min : m[3] === '' ? Infinity : Number(m[3]);
        q = { min, max, len: m[0].length };
      }
    }
    if (!q) return null;
    i += q.len;
    if (peek() === '?') i += 1; // 懒惰量词不影响风险判断
    return q;
  }

  // 解析到 ) 或结尾，返回分支列表 [[item]]
  function alternatives() {
    const alts = [[]];
    while (i < src.length && src[i] !== ')') {
      const c = src[i];
      let item;
      if (c === '|') {
        alts.push([]);
        i += 1;
        continue;
      }
      if (c === '(') {
        i += 1;
        let zeroWidth = false;
        if (src[i] === '?') {
          if (src[i + 1] === ':') i += 2;
          else if (src[i + 1] === '=' || src[i + 1] === '!') {
            zeroWidth = true;
            i += 2;
          } else if (src[i + 1] === '<' && (src[i + 2] === '=' || src[i + 2] === '!')) {
            zeroWidth = true;
            i += 3;
          } else if (src[i + 1] === '<') {
            const end = src.indexOf('>', i);
            i = end < 0 ? src.length : end + 1;
          } else i += 1;
        }
        const inner = alternatives();
        i += 1; // )
        item = { kind: zeroWidth ? 'assert' : 'group', alts: inner, min: 1, max: 1 };
      } else if (c === '[') item = { kind: 'atom', set: charClass(), min: 1, max: 1 };
      else if (c === '\\') {
        const e = escape(false);
        if (e.assert) item = { kind: 'assert', min: 1, max: 1 };
        else if (e.backref) item = { kind: 'atom', set: ANY(), min: 1, max: 1, backref: true };
        else item = { kind: 'atom', set: e.set, min: 1, max: 1 };
      } else if (c === '.') {
        i += 1;
        item = { kind: 'atom', set: ANY(), min: 1, max: 1 };
      } else if (c === '^' || c === '$') {
        i += 1;
        item = { kind: 'assert', min: 1, max: 1 };
      } else {
        const code = src.codePointAt(i);
        i += code > 0xffff ? 2 : 1;
        item = { kind: 'atom', set: single(code, ignoreCase), min: 1, max: 1 };
      }
      const q = quantifier();
      if (q) {
        item.min = q.min;
        item.max = q.max;
      }
      alts[alts.length - 1].push(item);
    }
    return alts;
  }

  const alts = alternatives();
  return { kind: 'group', alts, min: 1, max: 1 };
}

// ---------- 风险判断 ----------

const variable = (x) => x.max > x.min && x.max > 1; // 次数可变且可以多于 1 次
const repeatsMany = (x) => x.max === Infinity || x.max >= 10; // 外层会重复很多次
// 能匹配空串的元素：次数可以为 0、断言、某个分支整体可为空的分组
const nullableItem = (x) => x.min === 0 || x.kind === 'assert' || (x.kind === 'group' && x.alts.some(nullableSeq));
function nullableSeq(seq) {
  return seq.every(nullableItem);
}

// 一个元素在任何位置能匹配到的字符（断言不消耗字符）
function consumable(x) {
  if (x.kind === 'atom') return x.set;
  let set = charSet();
  if (x.kind === 'group') x.alts.forEach((seq) => seq.forEach((y) => (set = union(set, consumable(y)))));
  return set;
}

// 序列开头（fromEnd 为 true 时是结尾）可能出现的字符
function edgeSet(seq, fromEnd) {
  let set = charSet();
  for (const x of fromEnd ? seq.slice().reverse() : seq) {
    if (x.kind === 'atom') set = union(set, x.set);
    else if (x.kind === 'group') x.alts.forEach((a) => (set = union(set, edgeSet(a, fromEnd))));
    if (!nullableItem(x)) break;
  }
  return set;
}

// 从一端往里数，直到第一个不能为空的元素（含）：这些元素都可能挨着上一轮或下一轮重复
function edgeItems(seq, fromEnd) {
  const out = [];
  for (const x of fromEnd ? seq.slice().reverse() : seq) {
    out.push(x);
    if (!nullableItem(x)) break;
  }
  return out;
}

// 里面（任意深度）有没有次数可变的量词
function hasVariable(alts) {
  return alts.some((seq) => seq.some((x) => (x.kind !== 'assert' && variable(x)) || (!!x.alts && hasVariable(x.alts))));
}

// 分支是否只由原子组成且这些原子能匹配同一个字符：这样的分支能匹配一串同样的字符
function sameCharSet(seq) {
  if (!seq.length || !seq.every((x) => x.kind === 'atom')) return null;
  let common = seq[0].set;
  for (const x of seq.slice(1)) {
    const next = charSet();
    for (let i = 0; i < 4; i += 1) next.w[i] = common.w[i] & x.set.w[i];
    next.other = common.other && x.set.other;
    if (!next.w.some((v) => v) && !next.other) return null;
    common = next;
  }
  return common;
}

function overlapping(alts) {
  const sets = alts.map(sameCharSet);
  for (let a = 0; a < sets.length; a += 1)
    for (let b = a + 1; b < sets.length; b += 1) if (sets[a] && sets[b] && intersects(sets[a], sets[b])) return true;
  // 某个分支能拆成其他「单原子分支」的多次重复，例如 (a|b|ab)* 里的 ab = a + b
  const singles = alts.filter((seq) => seq.length === 1 && seq[0].kind === 'atom');
  if (!singles.length) return false;
  const any = singles.reduce((acc, seq) => union(acc, seq[0].set), charSet());
  return alts.some((seq) => seq.length > 1 && seq.every((x) => x.kind === 'atom' && intersects(x.set, any)));
}

// 只包着一个原子、本身不带量词的分组（例如捕获组 (\w+)）按里面的原子算，否则 (\w+)\s*(\w+)$ 会漏掉
const unwrap = (x) =>
  x.kind === 'group' &&
  x.min === 1 &&
  x.max === 1 &&
  x.alts.length === 1 &&
  x.alts[0].length === 1 &&
  x.alts[0][0].kind === 'atom'
    ? x.alts[0][0]
    : x;

// 一个序列里相邻（中间只隔着可选原子）的两个无上限原子能匹配同样的字符
function adjacentOverlap(items) {
  const seq = items.map(unwrap);
  for (let a = 0; a < seq.length; a += 1) {
    const x = seq[a];
    if (x.kind !== 'atom' || x.max !== Infinity) continue;
    for (let b = a + 1; b < seq.length; b += 1) {
      const y = seq[b];
      if (y.kind !== 'atom') break;
      if (y.max === Infinity && intersects(x.set, y.set)) return true;
      if (y.min > 0) break;
    }
  }
  return false;
}

// 嵌套量词：重复多次的分组里，开头或结尾处有次数可变的元素，且它能吃掉相邻一轮重复的字符，
// 同一段文本就有很多种切分方式，例如 (a+)+、(\w+\s?)*、(.*a){20}；而 (\.[\w-]+)+ 每轮都以「.」开头，不会混淆
function nestedRisk(group) {
  const isVariable = (x) => x.kind !== 'assert' && (variable(x) || (x.kind === 'group' && hasVariable(x.alts)));
  const first = group.alts.reduce((acc, seq) => union(acc, edgeSet(seq, false)), charSet());
  const last = group.alts.reduce((acc, seq) => union(acc, edgeSet(seq, true)), charSet());
  return group.alts.some(
    (seq) =>
      edgeItems(seq, true).some((x) => isVariable(x) && intersects(consumable(x), first)) ||
      edgeItems(seq, false).some((x) => isVariable(x) && intersects(consumable(x), last))
  );
}

function walk(node, found) {
  node.alts.forEach((seq) => {
    if (!found.length && adjacentOverlap(seq)) found.push('adjacent');
    seq.forEach((x) => {
      if (found.length || !x.alts) return;
      // 嵌套量词：外层只要能重复 2 次就有风险，(a+){2}$ 和 a+a+$ 一样，3000 个字符就要几秒；
      // 分支重叠的回溯随次数指数增长，次数少时不明显，仍按「重复很多次」判断
      if (x.kind === 'group' && x.max >= 2 && nestedRisk(x)) found.push('nested');
      else if (x.kind === 'group' && repeatsMany(x) && x.alts.length > 1 && overlapping(x.alts)) found.push('overlap');
      if (!found.length) walk(x, found);
    });
  });
}

/**
 * 静态检查高风险写法。
 * @param {string} pattern 表达式（不含两边的 /）
 * @param {string} [flags]
 * @returns {null | {reason: 'nested'|'overlap'|'adjacent', message: string}}
 */
function analyzeRisk(pattern, flags = '') {
  const tree = parsePattern(String(pattern || ''), String(flags).includes('i'));
  const found = [];
  walk(tree, found);
  if (!found.length) return null;
  const reason = found[0];
  return { reason, message: t('tool_regex.risk_' + reason) };
}

// ---------- 执行 ----------

/** 标志位：只保留支持的、去重并按固定顺序排列 */
function normalizeFlags(flags) {
  const s = String(flags || '');
  return FLAGS.filter((f) => s.includes(f)).join('');
}

/**
 * 编译表达式。
 * @returns {{ok: true, re: RegExp} | {ok: false, message: string}}
 */
function compile(pattern, flags) {
  const p = String(pattern === undefined || pattern === null ? '' : pattern);
  if (!p) return { ok: false, message: t('tool_regex.patternEmpty') };
  if (p.length > MAX_PATTERN) return { ok: false, message: t('tool_regex.patternLong', { n: MAX_PATTERN }) };
  try {
    return { ok: true, re: new RegExp(p, normalizeFlags(flags)) };
  } catch (e) {
    return { ok: false, message: t('tool_regex.badPattern', { msg: (e && e.message) || '' }) };
  }
}

// 匹配到空字符串时手动前进一格，避免死循环；u 模式下跳过整个代理对
function advance(text, index, unicode) {
  if (unicode && index < text.length) {
    const c = text.charCodeAt(index);
    if (c >= 0xd800 && c <= 0xdbff && index + 1 < text.length) return index + 2;
  }
  return index + 1;
}

function toMatch(m, no) {
  const groups = [];
  for (let k = 1; k < m.length; k += 1) groups.push({ name: '$' + k, value: m[k] === undefined ? null : m[k] });
  if (m.groups)
    Object.keys(m.groups).forEach((name) =>
      groups.push({ name: '<' + name + '>', value: m.groups[name] === undefined ? null : m.groups[name] })
    );
  return { no, index: m.index, end: m.index + m[0].length, text: m[0], groups };
}

/**
 * 运行正则。
 * @param {{pattern: string, flags: string, text: string}} input
 * @param {{now?: Function, budget?: number}} [opts] now 可注入，便于测试超时
 * @returns {{ok: true, matches: object[], truncated: boolean, timedOut: boolean, global: boolean}
 *   | {ok: false, message: string, risky?: boolean}}
 */
function run(input = {}, opts = {}) {
  const flags = normalizeFlags(input.flags);
  const text = String(input.text === undefined || input.text === null ? '' : input.text);
  const c = compile(input.pattern, flags);
  if (!c.ok) return c;
  if (text.length > MAX_TEXT)
    return { ok: false, message: t('tool_regex.textLong', { n: MAX_TEXT, len: text.length }) };
  const risk = analyzeRisk(input.pattern, flags);
  if (risk) return { ok: false, risky: true, reason: risk.reason, message: risk.message };
  const now = opts.now || Date.now;
  const budget = opts.budget || TIME_BUDGET;
  const re = c.re;
  const matches = [];
  let truncated = false;
  let timedOut = false;
  const global = flags.includes('g');
  if (!global) {
    const m = re.exec(text);
    if (m) matches.push(toMatch(m, 1));
  } else {
    const start = now();
    re.lastIndex = 0;
    for (;;) {
      const m = re.exec(text);
      if (!m) break;
      if (matches.length >= MAX_MATCHES) {
        truncated = true;
        break;
      }
      matches.push(toMatch(m, matches.length + 1));
      if (m[0] === '') re.lastIndex = advance(text, re.lastIndex, flags.includes('u'));
      if (re.lastIndex > text.length) break;
      if (now() - start > budget) {
        timedOut = true;
        break;
      }
    }
  }
  return { ok: true, matches, truncated, timedOut, global };
}

/**
 * 高亮预览：把文本前 3000 字切成「普通 / 命中」片段，空匹配不高亮。
 * @returns {{segments: Array<{key: string, text: string, hit: boolean}>, cut: boolean}}
 */
function segments(text, matches) {
  const s = String(text || '');
  const limit = Math.min(s.length, PREVIEW_CHARS);
  const out = [];
  let pos = 0;
  for (const m of matches) {
    if (out.length >= MAX_SEGMENTS) break;
    if (m.end <= m.index || m.index >= limit) continue;
    if (m.index < pos) continue;
    if (m.index > pos) out.push({ key: 's' + out.length, text: s.slice(pos, m.index), hit: false });
    const end = Math.min(m.end, limit);
    out.push({ key: 's' + out.length, text: s.slice(m.index, end), hit: true });
    pos = end;
  }
  if (pos < limit) out.push({ key: 's' + out.length, text: s.slice(pos, limit), hit: false });
  return { segments: out, cut: s.length > limit };
}

/** 页面展示行：空匹配、未参与匹配的分组给出说明文字 */
function matchRows(matches) {
  return matches.map((m) => ({
    no: m.no,
    range: t('tool_regex.range', { start: m.index, end: m.end }),
    text: m.text === '' ? t('tool_regex.emptyMatch') : m.text,
    groups: m.groups.map((g) => ({
      name: g.name,
      value: g.value === null ? t('tool_regex.unmatched') : g.value === '' ? t('tool_regex.emptyMatch') : g.value
    }))
  }));
}

/** 复制：每处匹配一行 */
function toText(matches) {
  return matches.map((m) => m.text).join('\n');
}

module.exports = {
  MAX_PATTERN,
  MAX_TEXT,
  MAX_MATCHES,
  TIME_BUDGET,
  FLAGS,
  parsePattern,
  analyzeRisk,
  normalizeFlags,
  compile,
  run,
  segments,
  matchRows,
  toText
};
