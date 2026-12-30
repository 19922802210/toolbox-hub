/**
 * 正向 / 反向链接索引（增量更新）。
 *
 * - 正向：笔记 ID → 它的出链列表（来自 KBLinks.extractLinks）。
 * - 反向：目标标题键（titleKey）→ { 来源笔记 ID → 次数 }。按「标题键」而不是按 ID 存，
 *   这样指向尚未创建的笔记的链接也被记录；新建或改名出这个标题时，反向链接自动生效。
 * - 每次只更新变化的那篇笔记：比较新旧出链的标题键计数，只改动差异部分，复杂度与链接数成正比。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBLinkIndex = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  function countByKey(links) {
    const m = new Map();
    for (const l of links) m.set(l.key, (m.get(l.key) || 0) + 1);
    return m;
  }

  class LinkIndex {
    constructor() {
      /** @type {Map<string, string>} id → 标题 */
      this.titles = new Map();
      /** @type {Map<string, Set<string>>} 标题键 → 笔记 ID 集合（正常情况下只有一个） */
      this.byKey = new Map();
      /** @type {Map<string, object[]>} id → 出链 */
      this.out = new Map();
      /** @type {Map<string, Map<string, number>>} 目标标题键 → 来源 ID → 次数 */
      this.inc = new Map();
    }

    get size() {
      return this.titles.size;
    }

    _setTitle(id, title) {
      const prev = this.titles.get(id);
      if (prev !== undefined) {
        const pk = U.titleKey(prev);
        const set = this.byKey.get(pk);
        if (set) {
          set.delete(id);
          if (!set.size) this.byKey.delete(pk);
        }
      }
      this.titles.set(id, title);
      const k = U.titleKey(title);
      if (!this.byKey.has(k)) this.byKey.set(k, new Set());
      this.byKey.get(k).add(id);
    }

    _setLinks(id, links) {
      const before = countByKey(this.out.get(id) || []);
      const after = countByKey(links);
      const keys = new Set([...before.keys(), ...after.keys()]);
      for (const k of keys) {
        const a = before.get(k) || 0;
        const b = after.get(k) || 0;
        if (a === b) continue;
        let m = this.inc.get(k);
        if (b > 0) {
          if (!m) this.inc.set(k, (m = new Map()));
          m.set(id, b);
        } else if (m) {
          m.delete(id);
          if (!m.size) this.inc.delete(k);
        }
      }
      this.out.set(id, links.slice());
    }

    /**
     * 新增或更新一篇笔记。
     * @param {string} id
     * @param {string} title
     * @param {{key: string}[]} links 出链（至少含 key = titleKey(目标标题)）
     */
    setNote(id, title, links) {
      if (this.titles.get(id) !== title) this._setTitle(id, title);
      this._setLinks(id, links || []);
    }

    /** 只改标题（出链不变）。 */
    rename(id, title) {
      if (this.titles.has(id)) this._setTitle(id, title);
    }

    /** 移除一篇笔记（进回收站或彻底删除）。 */
    removeNote(id) {
      if (!this.titles.has(id)) return;
      this._setLinks(id, []);
      this.out.delete(id);
      const k = U.titleKey(this.titles.get(id));
      const set = this.byKey.get(k);
      if (set) {
        set.delete(id);
        if (!set.size) this.byKey.delete(k);
      }
      this.titles.delete(id);
    }

    has(id) {
      return this.titles.has(id);
    }

    /** 标题 → 笔记 ID（大小写不敏感），不存在返回 null。 */
    resolve(title) {
      return this._resolveKey(U.titleKey(title));
    }

    _resolveKey(key) {
      const set = this.byKey.get(key);
      if (!set || !set.size) return null;
      return set.values().next().value;
    }

    outgoing(id) {
      return this.out.get(id) || [];
    }

    /**
     * 反向链接：哪些笔记链接到了 id（不含自己）。
     * @returns {{sourceId: string, count: number}[]} 按次数降序
     */
    backlinks(id) {
      const title = this.titles.get(id);
      if (title === undefined) return [];
      const m = this.inc.get(U.titleKey(title));
      if (!m) return [];
      return [...m.entries()]
        .filter(([src]) => src !== id && this.titles.has(src))
        .map(([sourceId, count]) => ({ sourceId, count }))
        .sort((a, b) => b.count - a.count);
    }

    backlinkCount(id) {
      return this.backlinks(id).length;
    }

    /** 指向某个标题（无论是否存在）的来源 ID 列表。 */
    sourcesOf(title) {
      const m = this.inc.get(U.titleKey(title));
      return m ? [...m.keys()] : [];
    }

    /**
     * 未解析的链接（目标笔记不存在）。
     * @returns {{key: string, title: string, sources: string[]}[]}
     */
    unresolved() {
      const out = [];
      for (const [k, m] of this.inc) {
        if (this.byKey.has(k)) continue;
        let title = k;
        const first = m.keys().next().value;
        const l = (this.out.get(first) || []).find((x) => x.key === k);
        if (l && l.title) title = l.title;
        out.push({ key: k, title, sources: [...m.keys()] });
      }
      return out;
    }

    /**
     * 已解析的边（去重、去自环）：source → target。
     * @returns {{source: string, target: string, count: number}[]}
     */
    edges() {
      const out = [];
      for (const [src, links] of this.out) {
        const seen = new Map();
        for (const l of links) {
          const target = this._resolveKey(l.key);
          if (!target || target === src) continue;
          seen.set(target, (seen.get(target) || 0) + 1);
        }
        for (const [target, count] of seen) out.push({ source: src, target, count });
      }
      return out;
    }

    /** 无向邻居集合。 */
    neighbors(id) {
      const set = new Set();
      for (const l of this.outgoing(id)) {
        const t = this._resolveKey(l.key);
        if (t && t !== id) set.add(t);
      }
      for (const b of this.backlinks(id)) set.add(b.sourceId);
      return set;
    }

    /** 度数（无向邻居个数）。 */
    degree(id) {
      return this.neighbors(id).size;
    }

    /** 导出可比较的快照（测试用：增量结果应与全量重建一致）。 */
    snapshot() {
      const inc = {};
      for (const [k, m] of [...this.inc.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
        inc[k] = Object.fromEntries([...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
      }
      const titles = Object.fromEntries([...this.titles.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
      return { titles, inc };
    }
  }

  return { LinkIndex };
});
