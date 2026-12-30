/**
 * 全文搜索索引（倒排索引 + BM25 打分）。
 *
 * - 分词：拉丁字母和数字按「词」切分；中日韩文字同时建「单字 + 相邻两字（bigram）」索引，
 *   这样不需要词典也能搜中文：查询「巡检」时要求文档同时含 bigram「巡检」，查询单字时用单字索引。
 * - 字段权重：标题 6、标签 3、正文 1（正文用 BM25 处理词频和长度）。
 * - 语法：`tag:标签`（含子标签）、`folder:文件夹`（含子文件夹）、`"精确短语"`、`-排除词`、`#标签`。
 * - 拉丁词支持前缀匹配（边打边搜），前缀命中的权重低于完整命中。
 * - 增量：setDoc / removeDoc 只改动一篇文档；每篇的分析结果可以导出后存进 IndexedDB，下次启动直接载入。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./kb-util.js'), require('./kb-markdown.js'));
  } else root.KBSearch = factory(root.KBUtil, root.KBMarkdown);
})(typeof self !== 'undefined' ? self : this, function (U, MD) {
  'use strict';

  const INDEX_VERSION = 1;
  const W = { title: 6, tags: 3, body: 1 };
  const K1 = 1.2;
  const B = 0.75;
  const CJK = U.CJK_CHAR;

  function normalize(s) {
    return String(s || '')
      .normalize('NFKC')
      .toLowerCase();
  }

  /**
   * 把文本切成索引词（含重复，用于计词频）。
   * @param {string} text 已归一化或未归一化均可
   * @returns {string[]}
   */
  function tokenize(text) {
    const s = normalize(text);
    const out = [];
    let word = '';
    let cjkRun = '';
    const flushWord = () => {
      if (word) out.push(word);
      word = '';
    };
    const flushCjk = () => {
      if (cjkRun) {
        const chars = [...cjkRun];
        for (let i = 0; i < chars.length; i++) {
          out.push(chars[i]);
          if (i + 1 < chars.length) out.push(chars[i] + chars[i + 1]);
        }
      }
      cjkRun = '';
    };
    for (const ch of s) {
      if (CJK.test(ch)) {
        flushWord();
        cjkRun += ch;
      } else if (/[\p{L}\p{N}]/u.test(ch)) {
        flushCjk();
        word += ch;
      } else {
        flushWord();
        flushCjk();
      }
    }
    flushWord();
    flushCjk();
    return out;
  }

  function tf(tokens) {
    const m = {};
    for (const t of tokens) m[t] = (m[t] || 0) + 1;
    return m;
  }

  /**
   * 分析一篇文档，得到各字段的词频（可序列化，存进 IndexedDB）。
   * @param {{title: string, body: string, tags?: string[]}} doc body 为 Markdown 原文
   * @returns {{v: number, t: object, g: object, b: object, len: number}}
   */
  function analyze(doc) {
    const plain = MD.toPlainText(doc.body || '');
    const bodyTokens = tokenize(plain);
    return {
      v: INDEX_VERSION,
      t: tf(tokenize(doc.title || '')),
      g: tf(tokenize((doc.tags || []).join(' '))),
      b: tf(bodyTokens),
      len: bodyTokens.length
    };
  }

  /**
   * 解析查询字符串。
   * @param {string} q
   * @returns {{terms: string[], phrases: string[], excludes: string[], excludePhrases: string[], tags: string[], folders: string[], text: string}}
   */
  function parseQuery(q) {
    const out = { terms: [], phrases: [], excludes: [], excludePhrases: [], tags: [], folders: [], text: '' };
    const re = /(-?)(?:(tag|folder|path)[:：]("[^"]*"?|\S+)|"([^"]*)"?|(\S+))/gi;
    let m;
    const s = String(q || '');
    while ((m = re.exec(s))) {
      const neg = !!m[1];
      if (m[2]) {
        const v = normalize(m[3].replace(/^"|"$/g, '').replace(/^#/, '')).trim();
        if (!v) continue;
        if (m[2].toLowerCase() === 'tag') out.tags.push({ v, neg });
        else out.folders.push({ v: U.normalizeFolder(v), neg });
      } else if (m[4] !== undefined) {
        const v = normalize(m[4]).trim();
        if (v) (neg ? out.excludePhrases : out.phrases).push(v);
      } else if (m[5]) {
        let v = normalize(m[5]);
        if (v.startsWith('#') && v.length > 1 && !neg) {
          out.tags.push({ v: v.slice(1), neg: false });
          continue;
        }
        v = v.replace(/^#/, '');
        if (!tokenize(v).length) continue;
        (neg ? out.excludes : out.terms).push(v);
      }
    }
    out.text = out.terms.concat(out.phrases).join(' ');
    return out;
  }

  class SearchIndex {
    /**
     * @param {{toPlain?: (md: string) => string}} [opts]
     */
    constructor(opts) {
      this.docs = new Map(); // id → {a: analysis, meta}
      this.post = new Map(); // term → Map(id → [tfTitle, tfTags, tfBody])
      this.totalLen = 0;
      this.vocab = null; // 排好序的拉丁词表（前缀匹配用），惰性重建
      this.toPlain = (opts && opts.toPlain) || MD.toPlainText;
    }

    get size() {
      return this.docs.size;
    }

    /**
     * 新增或更新文档。
     * @param {string} id
     * @param {{title: string, body: string, tags?: string[], folder?: string, updated?: number}} doc
     * @param {object} [analysis] 之前保存的分析结果（版本一致时直接使用）
     * @returns {object} 本次使用的分析结果（可存进 IndexedDB）
     */
    setDoc(id, doc, analysis) {
      if (this.docs.has(id)) this.removeDoc(id);
      const a = analysis && analysis.v === INDEX_VERSION ? analysis : analyze(doc);
      const meta = {
        title: doc.title || '',
        titleNorm: normalize(doc.title),
        body: doc.body || '',
        plain: null,
        plainNorm: null,
        tags: (doc.tags || []).map((t) => normalize(t)),
        folder: normalize(U.normalizeFolder(doc.folder || '')),
        updated: doc.updated || 0
      };
      this.docs.set(id, { a, meta });
      this.totalLen += a.len;
      const add = (field, idx) => {
        for (const term of Object.keys(field)) {
          let m = this.post.get(term);
          if (!m) {
            this.post.set(term, (m = new Map()));
            this.vocab = null;
          }
          let e = m.get(id);
          if (!e) m.set(id, (e = [0, 0, 0]));
          e[idx] = field[term];
        }
      };
      add(a.t, 0);
      add(a.g, 1);
      add(a.b, 2);
      return a;
    }

    removeDoc(id) {
      const d = this.docs.get(id);
      if (!d) return;
      this.totalLen -= d.a.len;
      for (const field of [d.a.t, d.a.g, d.a.b]) {
        for (const term of Object.keys(field)) {
          const m = this.post.get(term);
          if (!m) continue;
          m.delete(id);
          if (!m.size) {
            this.post.delete(term);
            this.vocab = null;
          }
        }
      }
      this.docs.delete(id);
    }

    getAnalysis(id) {
      const d = this.docs.get(id);
      return d ? d.a : null;
    }

    _plain(meta) {
      if (meta.plain === null) {
        meta.plain = this.toPlain(meta.body);
        meta.plainNorm = normalize(meta.plain);
      }
      return meta.plain;
    }

    _vocab() {
      if (!this.vocab) this.vocab = [...this.post.keys()].filter((t) => !CJK.test(t)).sort();
      return this.vocab;
    }

    /** 以 prefix 开头的拉丁词（不含自己），最多 limit 个。 */
    _prefixTerms(prefix, limit) {
      const v = this._vocab();
      let lo = 0;
      let hi = v.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (v[mid] < prefix) lo = mid + 1;
        else hi = mid;
      }
      const out = [];
      for (let i = lo; i < v.length && out.length < limit; i++) {
        if (!v[i].startsWith(prefix)) break;
        if (v[i] !== prefix) out.push(v[i]);
      }
      return out;
    }

    /**
     * 一个查询词 → 若干「必须同时满足」的组，每组是若干可选的 [索引词, 权重]。
     * 例如「巡检abc」→ [[["巡检",1]], [["abc",1],["abcd",0.6],…]]
     */
    _groups(word) {
      const toks = tokenize(word);
      const groups = [];
      const cjkChars = [...normalize(word)].filter((c) => CJK.test(c));
      const seen = new Set();
      for (const t of toks) {
        if (seen.has(t)) continue;
        seen.add(t);
        if (CJK.test(t)) {
          // 中文：长度 ≥2 的查询只用 bigram，单字查询用单字
          if (cjkChars.length >= 2 && [...t].length === 1) continue;
          groups.push([[t, 1]]);
        } else {
          const alts = [[t, 1]];
          for (const p of this._prefixTerms(t, 40)) alts.push([p, 0.6]);
          groups.push(alts);
        }
      }
      return groups;
    }

    _matchGroups(groups) {
      let cand = null;
      for (const alts of groups) {
        const set = new Set();
        for (const [term] of alts) {
          const m = this.post.get(term);
          if (m) for (const id of m.keys()) set.add(id);
        }
        if (cand === null) cand = set;
        else for (const id of cand) if (!set.has(id)) cand.delete(id);
        if (!cand.size) break;
      }
      return cand || new Set();
    }

    _hasPhrase(id, phrase) {
      const d = this.docs.get(id);
      if (!d) return false;
      if (d.meta.titleNorm.includes(phrase)) return true;
      this._plain(d.meta);
      return d.meta.plainNorm.includes(phrase) || d.meta.tags.some((t) => t.includes(phrase));
    }

    _passFilters(meta, q) {
      for (const t of q.tags) {
        const hit = meta.tags.some((x) => x === t.v || x.startsWith(t.v + '/'));
        if (hit === t.neg) return false;
      }
      for (const f of q.folders) {
        const hit = meta.folder === f.v || meta.folder.startsWith(f.v + '/');
        if (hit === f.neg) return false;
      }
      return true;
    }

    /**
     * 搜索。
     * @param {string} query
     * @param {{limit?: number}} [opts]
     * @returns {{id: string, score: number, title: string, titleHtml: string, snippetHtml: string}[]}
     */
    search(query, opts) {
      const limit = (opts && opts.limit) || 100;
      const q = parseQuery(query);
      const hasText = q.terms.length || q.phrases.length;
      if (!hasText && !q.tags.length && !q.folders.length) return [];
      const N = Math.max(1, this.docs.size);
      const avgLen = this.totalLen / N || 1;

      let cand;
      const termGroups = q.terms.map((w) => this._groups(w));
      const phraseGroups = q.phrases.map((p) => this._groups(p));
      if (hasText) {
        cand = this._matchGroups([].concat(...termGroups, ...phraseGroups));
        for (const p of q.phrases) for (const id of cand) if (!this._hasPhrase(id, p)) cand.delete(id);
      } else cand = new Set(this.docs.keys());

      // 排除词：任何一个排除词命中即排除
      const excludeSets = q.excludes.map((w) => this._matchGroups(this._groups(w)));
      for (const id of [...cand]) {
        const d = this.docs.get(id);
        if (
          !this._passFilters(d.meta, q) ||
          excludeSets.some((set) => set.has(id)) ||
          q.excludePhrases.some((p) => this._hasPhrase(id, p))
        ) {
          cand.delete(id);
        }
      }

      const results = [];
      const qtext = normalize(q.text).trim();
      for (const id of cand) {
        const d = this.docs.get(id);
        let score = 0;
        for (const alts of [].concat(...termGroups, ...phraseGroups)) {
          let best = 0;
          for (const [term, wf] of alts) {
            const m = this.post.get(term);
            const e = m && m.get(id);
            if (!e) continue;
            const df = m.size;
            const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
            const sat = (x) => (x > 0 ? x / (x + 0.5) : 0);
            const bm = e[2] > 0 ? (e[2] * (K1 + 1)) / (e[2] + K1 * (1 - B + (B * d.a.len) / avgLen)) : 0;
            const s = idf * wf * (W.title * sat(e[0]) + W.tags * sat(e[1]) + W.body * bm);
            if (s > best) best = s;
          }
          score += best;
        }
        if (qtext) {
          const t = d.meta.titleNorm;
          if (t === qtext) score += 30;
          else if (t.startsWith(qtext)) score += 12;
          else if (t.includes(qtext)) score += 8;
        }
        results.push({ id, score, updated: d.meta.updated });
      }
      results.sort((a, b) => b.score - a.score || b.updated - a.updated);
      const needles = highlightNeedles(q);
      return results.slice(0, limit).map((r) => {
        const d = this.docs.get(r.id);
        return {
          id: r.id,
          score: r.score,
          title: d.meta.title,
          titleHtml: highlightText(d.meta.title, needles),
          snippetHtml: snippet(this._plain(d.meta), needles)
        };
      });
    }
  }

  /** 高亮用的匹配串：拉丁词按词首前缀、中文按整段、短语按整段。 */
  function highlightNeedles(q) {
    const out = [];
    for (const w of q.terms.concat(q.phrases)) {
      const n = normalize(w);
      // 把查询词拆成中文段与拉丁段
      const parts = n.match(new RegExp('(?:' + CJK.source + ')+|[\\p{L}\\p{N}]+', 'gu')) || [];
      if (q.phrases.includes(w) && n.trim()) out.push({ s: n.trim(), word: false });
      for (const p of parts) out.push({ s: p, word: !CJK.test(p) });
    }
    return out.filter((x) => x.s);
  }

  function findRanges(text, needles) {
    const hay = U.foldCase(String(text || '').normalize('NFC'));
    const ranges = [];
    for (const nd of needles) {
      const s = nd.s;
      let from = 0;
      for (;;) {
        const i = hay.indexOf(s, from);
        if (i < 0) break;
        from = i + Math.max(1, s.length);
        if (nd.word && i > 0 && /[\p{L}\p{N}]/u.test(hay[i - 1]) && !CJK.test(hay[i - 1])) continue;
        ranges.push([i, i + s.length]);
      }
    }
    ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
    const merged = [];
    for (const r of ranges) {
      const last = merged[merged.length - 1];
      if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
      else merged.push(r.slice());
    }
    return merged;
  }

  function markRanges(text, ranges, offset) {
    let out = '';
    let last = 0;
    const off = offset || 0;
    for (const [a0, b0] of ranges) {
      const a = Math.max(0, a0 - off);
      const b = Math.min(text.length, b0 - off);
      if (b <= 0 || a >= text.length || b <= a) continue;
      out += U.escapeHtml(text.slice(last, a)) + '<mark>' + U.escapeHtml(text.slice(a, b)) + '</mark>';
      last = b;
    }
    return out + U.escapeHtml(text.slice(last));
  }

  /** 给一段文字加 <mark> 高亮（文字本身会被转义）。 */
  function highlightText(text, needles) {
    const t = String(text || '').normalize('NFC');
    return markRanges(t, findRanges(t, needles), 0);
  }

  /**
   * 生成带高亮的摘要：取第一个命中位置前后的一段文字。
   * @param {string} plain
   * @param {{s: string, word: boolean}[]} needles
   * @param {number} [width]
   */
  function snippet(plain, needles, width) {
    const w = width || 120;
    const text = String(plain || '')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim();
    const ranges = findRanges(text, needles);
    if (!ranges.length) return U.escapeHtml(text.length > w ? text.slice(0, w) + '…' : text);
    let start = Math.max(0, ranges[0][0] - Math.floor(w / 3));
    if (start > 0) {
      const sp = text.lastIndexOf(' ', ranges[0][0]);
      if (sp > start - 10 && sp < ranges[0][0]) start = sp + 1;
    }
    const end = Math.min(text.length, start + w);
    const part = text.slice(start, end);
    return (start > 0 ? '…' : '') + markRanges(part, ranges, start) + (end < text.length ? '…' : '');
  }

  return { INDEX_VERSION, tokenize, analyze, parseQuery, SearchIndex, highlightText, snippet, normalize };
});
