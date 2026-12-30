/**
 * 按行比较两段文本（Myers 差异算法）并生成分块，用于「历史版本」的差异查看。
 *
 * 先去掉共同的开头和结尾再跑 Myers，绝大多数编辑只改动几行，速度很快；
 * 改动量超过上限（D > 2000）时退化为「整段删除 + 整段新增」，避免占用过多内存。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KBDiff = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_D = 2000;

  function splitLines(s) {
    const t = String(s == null ? '' : s).replace(/\r\n?/g, '\n');
    return t === '' ? [] : t.split('\n');
  }

  function myers(a, b) {
    const n = a.length;
    const m = b.length;
    if (!n) return b.map((v) => ({ t: 'add', v }));
    if (!m) return a.map((v) => ({ t: 'del', v }));
    const max = n + m;
    const off = max + 1;
    const v = new Int32Array(2 * max + 3);
    const trace = [];
    let found = -1;
    outer: for (let d = 0; d <= max; d++) {
      if (d > MAX_D) break;
      trace.push(v.slice(off - d, off + d + 1));
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) {
          x++;
          y++;
        }
        v[off + k] = x;
        if (x >= n && y >= m) {
          found = d;
          break outer;
        }
      }
    }
    if (found < 0) return a.map((s) => ({ t: 'del', v: s })).concat(b.map((s) => ({ t: 'add', v: s })));
    const ops = [];
    let x = n;
    let y = m;
    for (let d = found; d >= 0; d--) {
      const tv = trace[d];
      const get = (k) => tv[k + d];
      const k = x - y;
      let prevK;
      if (d === 0) prevK = 0;
      else prevK = k === -d || (k !== d && get(k - 1) < get(k + 1)) ? k + 1 : k - 1;
      const prevX = d === 0 ? 0 : get(prevK);
      const prevY = prevX - prevK;
      while (x > prevX && y > prevY) {
        ops.push({ t: 'eq', v: a[x - 1] });
        x--;
        y--;
      }
      if (d > 0) {
        if (x === prevX) ops.push({ t: 'add', v: b[y - 1] });
        else ops.push({ t: 'del', v: a[x - 1] });
      }
      x = prevX;
      y = prevY;
    }
    return ops.reverse();
  }

  /**
   * 逐行差异。
   * @param {string} a 旧文本
   * @param {string} b 新文本
   * @returns {{t: 'eq'|'add'|'del', v: string}[]}
   */
  function diffLines(a, b) {
    const A = splitLines(a);
    const Bl = splitLines(b);
    let s = 0;
    while (s < A.length && s < Bl.length && A[s] === Bl[s]) s++;
    let ea = A.length;
    let eb = Bl.length;
    while (ea > s && eb > s && A[ea - 1] === Bl[eb - 1]) {
      ea--;
      eb--;
    }
    const head = A.slice(0, s).map((v) => ({ t: 'eq', v }));
    const tail = A.slice(ea).map((v) => ({ t: 'eq', v }));
    return head.concat(myers(A.slice(s, ea), Bl.slice(s, eb)), tail);
  }

  /** 由差异结果还原新文本（测试用）。 */
  function applyOps(ops) {
    return ops
      .filter((o) => o.t !== 'del')
      .map((o) => o.v)
      .join('\n');
  }

  /**
   * 统计新增 / 删除行数。
   * @returns {{added: number, removed: number}}
   */
  function stats(ops) {
    let added = 0;
    let removed = 0;
    for (const o of ops) {
      if (o.t === 'add') added++;
      else if (o.t === 'del') removed++;
    }
    return { added, removed };
  }

  /**
   * 分块：只保留改动及其前后 context 行，中间省略的部分用 {t: 'skip', count} 表示。
   * 每行附带旧 / 新行号（从 1 开始）。
   * @param {{t: string, v: string}[]} ops
   * @param {number} [context]
   * @returns {{t: string, v?: string, a?: number, b?: number, count?: number}[]}
   */
  function hunks(ops, context) {
    const c = context == null ? 3 : context;
    const rows = [];
    let a = 1;
    let b = 1;
    for (const o of ops) {
      if (o.t === 'eq') rows.push({ t: 'eq', v: o.v, a: a++, b: b++ });
      else if (o.t === 'del') rows.push({ t: 'del', v: o.v, a: a++ });
      else rows.push({ t: 'add', v: o.v, b: b++ });
    }
    const keep = new Uint8Array(rows.length);
    rows.forEach((r, i) => {
      if (r.t === 'eq') return;
      for (let k = Math.max(0, i - c); k <= Math.min(rows.length - 1, i + c); k++) keep[k] = 1;
    });
    const out = [];
    let skipped = 0;
    rows.forEach((r, i) => {
      if (keep[i]) {
        if (skipped) out.push({ t: 'skip', count: skipped });
        skipped = 0;
        out.push(r);
      } else skipped++;
    });
    if (skipped) out.push({ t: 'skip', count: skipped });
    return out;
  }

  return { diffLines, applyOps, stats, hunks, splitLines };
});
