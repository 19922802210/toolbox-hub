/**
 * 模糊匹配：快速切换器（Ctrl/Cmd+P）和 [[ 自动补全共用。
 * 规则：完整子串命中最优先（越靠前、越接近整词越好），其次是按顺序出现的子序列匹配
 * （连续字符、词首字符加分，跳过的字符扣分）。返回命中位置用于高亮。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBFuzzy = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  function isBoundary(t, i) {
    if (i === 0) return true;
    const p = t[i - 1];
    return /[\s/\\_\-.:：，,（(【[「]/.test(p) || U.isCjk(t[i]) !== U.isCjk(p);
  }

  /**
   * 计算匹配分数。
   * @param {string} query
   * @param {string} target
   * @returns {{score: number, positions: number[]}|null} 不匹配返回 null；空查询返回分数 0
   */
  function score(query, target) {
    const q = U.foldCase(String(query || ''))
      .replace(/\s+/g, ' ')
      .trim();
    const t = U.foldCase(String(target || ''));
    if (!q) return { score: 0, positions: [] };
    const idx = t.indexOf(q);
    if (idx >= 0) {
      let s = 1000 - idx * 2 - (t.length - q.length) * 0.5;
      if (idx === 0) s += 200;
      if (isBoundary(t, idx)) s += 50;
      if (t.length === q.length) s += 300;
      const positions = [];
      for (let k = 0; k < q.length; k++) positions.push(idx + k);
      return { score: s, positions };
    }
    const words = q.split(' ').filter(Boolean);
    if (words.length > 1 && words.every((w) => t.includes(w))) {
      const positions = [];
      let s = 500;
      for (const w of words) {
        const i = t.indexOf(w);
        if (isBoundary(t, i)) s += 20;
        s -= i * 0.5;
        for (let k = 0; k < w.length; k++) positions.push(i + k);
      }
      return { score: s - (t.length - q.length) * 0.3, positions: [...new Set(positions)].sort((a, b) => a - b) };
    }
    // 子序列匹配：贪心，但遇到词首优先
    const qs = q.replace(/ /g, '');
    const positions = [];
    let s = 0;
    let ti = 0;
    let prev = -2;
    for (let qi = 0; qi < qs.length; qi++) {
      const ch = qs[qi];
      let found = -1;
      // 先找下一个词首匹配，找不到再取最近的
      let first = -1;
      for (let k = ti; k < t.length; k++) {
        if (t[k] !== ch) continue;
        if (first < 0) first = k;
        if (k === prev + 1 || isBoundary(t, k)) {
          found = k;
          break;
        }
      }
      if (found < 0) found = first;
      if (found < 0) return null;
      s += 10;
      if (found === prev + 1) s += 15;
      if (isBoundary(t, found)) s += 12;
      if (prev >= 0) s -= Math.min(10, found - prev - 1);
      positions.push(found);
      prev = found;
      ti = found + 1;
    }
    return { score: s - (t.length - qs.length) * 0.2, positions };
  }

  /**
   * 对列表排序，返回匹配项（稳定排序：分数相同保持传入顺序，调用方可按最近更新预先排好）。
   * @template T
   * @param {string} query
   * @param {T[]} items
   * @param {(item: T) => string} getText
   * @param {number} [limit]
   * @returns {{item: T, score: number, positions: number[]}[]}
   */
  function rank(query, items, getText, limit) {
    const out = [];
    items.forEach((item, i) => {
      const r = score(query, getText(item));
      if (r) out.push({ item, score: r.score, positions: r.positions, i });
    });
    out.sort((a, b) => b.score - a.score || a.i - b.i);
    return out.slice(0, limit || 50).map(({ item, score: sc, positions }) => ({ item, score: sc, positions }));
  }

  /** 按命中位置加 <mark>（文字会被转义）。 */
  function highlight(text, positions) {
    const s = String(text || '');
    const set = new Set(positions || []);
    let out = '';
    let open = false;
    for (let i = 0; i < s.length; i++) {
      const hit = set.has(i);
      if (hit && !open) {
        out += '<mark>';
        open = true;
      } else if (!hit && open) {
        out += '</mark>';
        open = false;
      }
      out += U.escapeHtml(s[i]);
    }
    if (open) out += '</mark>';
    return out;
  }

  return { score, rank, highlight };
});
