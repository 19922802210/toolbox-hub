/**
 * 笔记模型相关的纯逻辑：标题校验、重名处理、文件夹树、标签树、排序、每日笔记模板。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBNotes = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  /** 标题里不允许的字符：会破坏 [[链接|别名#标题]] 语法，或不能用作文件名。 */
  const FORBIDDEN = /[[\]#^|\\/:*?"<>]/g;
  const MAX_TITLE = 120;

  /**
   * 校验标题。
   * @param {string} title
   * @param {(key: string) => boolean} [isTaken] 该标题键是否已被其他笔记占用
   * @returns {{ok: boolean, error?: 'empty'|'chars'|'long'|'duplicate', chars?: string}}
   */
  function validateTitle(title, isTaken) {
    const t = String(title || '').trim();
    if (!t) return { ok: false, error: 'empty' };
    const bad = t.match(FORBIDDEN);
    if (bad) return { ok: false, error: 'chars', chars: [...new Set(bad)].join(' ') };
    if (t.length > MAX_TITLE) return { ok: false, error: 'long' };
    if (isTaken && isTaken(U.titleKey(t))) return { ok: false, error: 'duplicate' };
    return { ok: true };
  }

  /** 把任意文字清理成合法标题（导入用）：非法字符换成空格，合并空白，截断。 */
  function cleanTitle(raw, fallback) {
    let t = String(raw || '')
      .normalize('NFC')
      // eslint-disable-next-line no-control-regex -- 去掉控制字符
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(FORBIDDEN, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (t.length > MAX_TITLE) t = t.slice(0, MAX_TITLE).trim();
    return t || fallback || 'Untitled';
  }

  /**
   * 生成不重名的标题：base、base (2)、base (3)……
   * @param {string} base
   * @param {(key: string) => boolean} isTaken
   */
  function uniqueTitle(base, isTaken) {
    const b = String(base || '').trim() || 'Untitled';
    if (!isTaken(U.titleKey(b))) return b;
    for (let i = 2; i < 100000; i++) {
      const t = b + ' (' + i + ')';
      if (!isTaken(U.titleKey(t))) return t;
    }
    return b + ' ' + Date.now();
  }

  /** path 是否等于 ancestor 或在它下面。 */
  function isUnder(path, ancestor) {
    const p = U.normalizeFolder(path);
    const a = U.normalizeFolder(ancestor);
    if (!a) return true;
    return p === a || p.startsWith(a + '/');
  }

  /**
   * 文件夹改名 / 移动后，计算某个路径的新路径（不受影响时原样返回）。
   * @param {string} path
   * @param {string} from 原文件夹
   * @param {string} to 新文件夹
   */
  function movePath(path, from, to) {
    const p = U.normalizeFolder(path);
    const f = U.normalizeFolder(from);
    const t = U.normalizeFolder(to);
    if (!f) return p;
    if (p === f) return t;
    if (p.startsWith(f + '/')) return U.normalizeFolder(t + '/' + p.slice(f.length + 1));
    return p;
  }

  /** 能否把文件夹 from 移到 parent 下（不能移到自己或自己的子文件夹里）。 */
  function canMoveFolder(from, parent) {
    const f = U.normalizeFolder(from);
    const p = U.normalizeFolder(parent);
    if (!f) return false;
    if (p === f || p.startsWith(f + '/')) return false;
    return U.parentFolder(f) !== p;
  }

  /** 补全所有上级文件夹。 */
  function withAncestors(paths) {
    const set = new Set();
    for (const raw of paths) {
      const p = U.normalizeFolder(raw);
      if (!p) continue;
      const parts = p.split('/');
      for (let i = 1; i <= parts.length; i++) set.add(parts.slice(0, i).join('/'));
    }
    return [...set];
  }

  const collator =
    typeof Intl !== 'undefined' ? new Intl.Collator(['zh-CN', 'en'], { numeric: true, sensitivity: 'base' }) : null;
  function compareText(a, b) {
    return collator ? collator.compare(a, b) : a < b ? -1 : a > b ? 1 : 0;
  }

  /**
   * 文件夹树。
   * @param {string[]} paths 全部文件夹路径
   * @param {Map<string, number>} [counts] 每个文件夹「直接」包含的笔记数
   * @returns {{name: string, path: string, count: number, total: number, children: object[]}[]}
   */
  function folderTree(paths, counts) {
    const all = withAncestors(paths).sort(compareText);
    const nodes = new Map();
    const roots = [];
    for (const p of all) {
      const node = { name: U.baseName(p), path: p, count: (counts && counts.get(p)) || 0, total: 0, children: [] };
      nodes.set(p, node);
      const parent = U.parentFolder(p);
      if (parent && nodes.has(parent)) nodes.get(parent).children.push(node);
      else roots.push(node);
    }
    const sum = (node) => {
      node.children.sort((a, b) => compareText(a.name, b.name));
      node.total = node.count + node.children.reduce((s, c) => s + sum(c), 0);
      return node.total;
    };
    roots.sort((a, b) => compareText(a.name, b.name));
    roots.forEach(sum);
    return roots;
  }

  /**
   * 标签树：父标签的计数 = 带有该标签或其任意子标签的笔记数（每篇只算一次）。
   * @param {string[][]} tagLists 每篇笔记的标签数组
   * @returns {{name: string, path: string, count: number, children: object[]}[]}
   */
  function tagTree(tagLists) {
    const counts = new Map(); // 小写路径 → {path（首次写法）, count}
    for (const tags of tagLists) {
      const seen = new Set();
      for (const tag of tags) {
        const parts = String(tag).split('/').filter(Boolean);
        for (let i = 1; i <= parts.length; i++) {
          const p = parts.slice(0, i).join('/');
          const k = p.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          const e = counts.get(k);
          if (e) e.count++;
          else counts.set(k, { path: p, count: 1 });
        }
      }
    }
    const nodes = new Map();
    const roots = [];
    const keys = [...counts.keys()].sort((a, b) => a.split('/').length - b.split('/').length || compareText(a, b));
    for (const k of keys) {
      const e = counts.get(k);
      const node = { name: U.baseName(e.path), path: e.path, count: e.count, children: [] };
      nodes.set(k, node);
      const pk = k.includes('/') ? k.slice(0, k.lastIndexOf('/')) : '';
      if (pk && nodes.has(pk)) nodes.get(pk).children.push(node);
      else roots.push(node);
    }
    const sortRec = (list) => {
      list.sort((a, b) => b.count - a.count || compareText(a.name, b.name));
      list.forEach((n) => sortRec(n.children));
    };
    sortRec(roots);
    return roots;
  }

  /** 笔记是否带有某标签（含子标签，大小写不敏感）。 */
  function hasTag(tags, tag) {
    const t = String(tag).toLowerCase();
    return (tags || []).some((x) => {
      const k = String(x).toLowerCase();
      return k === t || k.startsWith(t + '/');
    });
  }

  /**
   * 排序：置顶的在前，其余按模式排。
   * @param {{title: string, created: number, updated: number, pinned?: boolean}[]} notes
   * @param {'updated'|'created'|'title'} mode
   */
  function sortNotes(notes, mode) {
    const list = notes.slice();
    const cmp = {
      updated: (a, b) => b.updated - a.updated,
      created: (a, b) => b.created - a.created,
      title: (a, b) => compareText(a.title, b.title)
    }[mode || 'updated'];
    list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || cmp(a, b) || compareText(a.title, b.title));
    return list;
  }

  /**
   * 渲染每日笔记模板。变量：{{date}}、{{date:格式}}、{{time}}、{{weekday}}、{{title}}、{{yesterday}}、{{tomorrow}}。
   * @param {string} tpl
   * @param {{now: number, title: string, format: string, weekdays?: string[]}} v
   */
  function renderTemplate(tpl, v) {
    const now = v.now || Date.now();
    const day = 24 * 3600 * 1000;
    const fmt = v.format || 'YYYY-MM-DD';
    return String(tpl || '').replace(/\{\{\s*(\w+)(?::([^}]+))?\s*\}\}/g, (m, name, arg) => {
      switch (name) {
        case 'date':
          return U.formatDate(now, arg ? arg.trim() : fmt, v.weekdays);
        case 'time':
          return U.formatDate(now, arg ? arg.trim() : 'HH:mm', v.weekdays);
        case 'weekday':
          return U.formatDate(now, 'ddd', v.weekdays);
        case 'title':
          return v.title || '';
        case 'yesterday':
          return U.formatDate(now - day, arg ? arg.trim() : fmt, v.weekdays);
        case 'tomorrow':
          return U.formatDate(now + day, arg ? arg.trim() : fmt, v.weekdays);
        default:
          return m;
      }
    });
  }

  /** 每日笔记标题（格式里不允许的字符会被清理）。 */
  function dailyTitle(now, format, weekdays) {
    return cleanTitle(U.formatDate(now, format || 'YYYY-MM-DD', weekdays), U.formatDate(now, 'YYYY-MM-DD'));
  }

  /** 列表里显示的摘要：去掉 front matter 和 Markdown 标记后取前 n 个字。 */
  function excerpt(plain, n) {
    const s = String(plain || '')
      .replace(/\s+/g, ' ')
      .trim();
    const len = n || 80;
    return s.length > len ? s.slice(0, len) + '…' : s;
  }

  return {
    FORBIDDEN,
    MAX_TITLE,
    validateTitle,
    cleanTitle,
    uniqueTitle,
    isUnder,
    movePath,
    canMoveFolder,
    withAncestors,
    folderTree,
    tagTree,
    hasTag,
    sortNotes,
    renderTemplate,
    dailyTitle,
    excerpt,
    compareText
  };
});
