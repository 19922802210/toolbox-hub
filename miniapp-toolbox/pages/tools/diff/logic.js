// 文本对比（纯函数）：按行比较两段文本，Myers 差分算法（O((N+M)·D)，D 为改动行数）
// 防卡死：每段最多 3000 行、60000 字；先去掉相同的开头和结尾，只对中间部分做差分；
// 改动行数超过 1000 时不再求最短编辑，改为把中间部分按「整段删除 + 整段新增」显示（仍然正确，只是不够细）。
// 页面一次最多渲染 1500 行，其余可以复制完整结果查看。
const { t } = require('../../../utils/i18n');

const MAX_LINES = 3000;
const MAX_CHARS = 60000;
const MAX_EDIT = 1000;
const MAX_RENDER = 1500;
const CONTEXT = 2; // 「只看差异」时每处改动前后各保留的相同行数

/** 按换行拆成行；空文本是 0 行，末尾的一个换行不算新的一行 */
function splitLines(text) {
  const s = String(text === undefined || text === null ? '' : text);
  if (s === '') return [];
  const lines = s.split(/\r\n|\r|\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

/**
 * Myers 差分：返回编辑脚本 [{op: 'eq'|'del'|'add', ai, bi}]（ai/bi 为下标）。
 * D 超过 maxD 时返回 null，由调用方降级。
 * @param {Array<number|string>} a
 * @param {Array<number|string>} b
 * @param {number} maxD
 */
function myers(a, b, maxD) {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = []; // trace[d]：第 d 步结束后 k ∈ [-d, d] 的 V 值
  let found = -1;
  for (let d = 0; d <= max; d += 1) {
    if (d > maxD) return null;
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])) x = v[offset + k + 1];
      else x = v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        found = d;
        break;
      }
    }
    trace.push(v.slice(offset - d, offset + d + 1));
    if (found >= 0) break;
  }
  // 从终点倒推
  const ops = [];
  let x = n;
  let y = m;
  for (let d = found; d > 0; d -= 1) {
    const prev = trace[d - 1]; // 下标 k + (d - 1)
    const at = (k) => prev[k + d - 1];
    const k = x - y;
    const prevK = k === -d || (k !== d && at(k - 1) < at(k + 1)) ? k + 1 : k - 1;
    const prevX = at(prevK);
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x -= 1;
      y -= 1;
      ops.push({ op: 'eq', ai: x, bi: y });
    }
    if (x === prevX) {
      y -= 1;
      ops.push({ op: 'add', ai: x, bi: y });
    } else {
      x -= 1;
      ops.push({ op: 'del', ai: x, bi: y });
    }
  }
  while (x > 0 && y > 0) {
    x -= 1;
    y -= 1;
    ops.push({ op: 'eq', ai: x, bi: y });
  }
  return ops.reverse();
}

/**
 * 对比两段文本。
 * @param {string} aText 原文
 * @param {string} bText 新文本
 * @param {{ignoreSpace?: boolean, ignoreCase?: boolean, maxEdit?: number}} [opts]
 * @returns {{ok: true, rows: Array<{type: 'eq'|'del'|'add', a: number|string, b: number|string, text: string}>,
 *   stats: {added: number, removed: number, same: number}, approx: boolean, identical: boolean}
 *   | {ok: false, message: string}}
 */
function diffLines(aText, bText, opts = {}) {
  const A = splitLines(aText);
  const B = splitLines(bText);
  if (!A.length && !B.length) return { ok: false, message: t('tool_diff.empty') };
  const aLen = String(aText || '').length;
  const bLen = String(bText || '').length;
  if (A.length > MAX_LINES || B.length > MAX_LINES)
    return { ok: false, message: t('tool_diff.tooManyLines', { n: MAX_LINES }) };
  if (aLen > MAX_CHARS || bLen > MAX_CHARS) return { ok: false, message: t('tool_diff.tooLong', { n: MAX_CHARS }) };

  // 比较用的 key：按选项规整后映射成整数，比较更快
  const norm = (s) => {
    let x = opts.ignoreSpace ? s.trim() : s;
    if (opts.ignoreCase) x = x.toLowerCase();
    return x;
  };
  const ids = new Map();
  const key = (s) => {
    const k = norm(s);
    if (!ids.has(k)) ids.set(k, ids.size);
    return ids.get(k);
  };
  const ka = A.map(key);
  const kb = B.map(key);

  // 相同的开头和结尾
  let pre = 0;
  while (pre < ka.length && pre < kb.length && ka[pre] === kb[pre]) pre += 1;
  let suf = 0;
  while (suf < ka.length - pre && suf < kb.length - pre && ka[ka.length - 1 - suf] === kb[kb.length - 1 - suf])
    suf += 1;
  const midA = ka.slice(pre, ka.length - suf);
  const midB = kb.slice(pre, kb.length - suf);

  let ops = myers(midA, midB, opts.maxEdit || MAX_EDIT);
  const approx = ops === null;
  if (approx) {
    ops = midA.map((_, i) => ({ op: 'del', ai: i, bi: 0 })).concat(midB.map((_, i) => ({ op: 'add', ai: 0, bi: i })));
  }

  const rows = [];
  const stats = { added: 0, removed: 0, same: 0 };
  const eq = (i, j) => {
    rows.push({ type: 'eq', a: i + 1, b: j + 1, text: A[i] });
    stats.same += 1;
  };
  for (let i = 0; i < pre; i += 1) eq(i, i);
  ops.forEach((o) => {
    if (o.op === 'eq') eq(pre + o.ai, pre + o.bi);
    else if (o.op === 'del') {
      rows.push({ type: 'del', a: pre + o.ai + 1, b: '', text: A[pre + o.ai] });
      stats.removed += 1;
    } else {
      rows.push({ type: 'add', a: '', b: pre + o.bi + 1, text: B[pre + o.bi] });
      stats.added += 1;
    }
  });
  for (let i = 0; i < suf; i += 1) eq(A.length - suf + i, B.length - suf + i);
  return { ok: true, rows, stats, approx, identical: stats.added === 0 && stats.removed === 0 };
}

/**
 * 「只看差异」：每处改动前后保留 context 行相同内容，其余相同的行折叠成一行提示 {type:'fold', n}。
 */
function foldRows(rows, context = CONTEXT) {
  const keep = new Array(rows.length).fill(false);
  rows.forEach((r, i) => {
    if (r.type === 'eq') return;
    for (let j = Math.max(0, i - context); j <= Math.min(rows.length - 1, i + context); j += 1) keep[j] = true;
  });
  const out = [];
  let hidden = 0;
  rows.forEach((r, i) => {
    if (keep[i]) {
      if (hidden) out.push({ type: 'fold', n: hidden });
      hidden = 0;
      out.push(r);
    } else hidden += 1;
  });
  if (hidden) out.push({ type: 'fold', n: hidden });
  return out;
}

/**
 * 页面渲染行：加上显示用的标记和 key，最多 MAX_RENDER 行。
 * @returns {{list: Array, more: number}} more 为没显示的行数
 */
function viewRows(rows, { onlyChanges = false } = {}) {
  const src = onlyChanges ? foldRows(rows) : rows;
  const list = src.slice(0, MAX_RENDER).map((r, i) => {
    if (r.type === 'fold')
      return { key: 'f' + i, type: 'fold', mark: '', a: '', b: '', text: t('tool_diff.folded', { n: r.n }) };
    return {
      key: 'r' + i,
      type: r.type,
      mark: r.type === 'add' ? '+' : r.type === 'del' ? '-' : '',
      a: r.a,
      b: r.b,
      text: r.text
    };
  });
  return { list, more: Math.max(0, src.length - MAX_RENDER) };
}

/** 统计文字 */
function statsText(stats) {
  return t('tool_diff.stats', {
    add: stats.added,
    del: stats.removed,
    same: stats.same,
    changed: stats.added + stats.removed
  });
}

/** 复制用的完整结果：类似 unified diff，每行前缀 + / - / 两个空格 */
function toText(res) {
  const head = [t('tool_diff.textHead'), statsText(res.stats)];
  const body = res.rows.map((r) => (r.type === 'add' ? '+ ' : r.type === 'del' ? '- ' : '  ') + r.text);
  return head.concat(body).join('\n');
}

module.exports = {
  MAX_LINES,
  MAX_CHARS,
  MAX_EDIT,
  MAX_RENDER,
  splitLines,
  myers,
  diffLines,
  foldRows,
  viewRows,
  statsText,
  toText
};
