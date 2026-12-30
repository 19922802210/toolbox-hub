/**
 * 双向链接相关的纯文本处理：提取链接与标签、重命名时改写链接、查找「未链接的提及」。
 *
 * 核心技巧是「掩码」：生成一份与原文等长的文本，把代码块、行内代码（以及需要时的链接、网址、
 * front matter）替换成空格、保留换行。之后在掩码文本上做正则匹配，得到的位置可以直接对应回原文，
 * 这样改写链接时不会误改代码里的文字。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./kb-util.js'), require('./kb-markdown.js'), require('./kb-frontmatter.js'));
  } else root.KBLinks = factory(root.KBUtil, root.KBMarkdown, root.KBFrontMatter);
})(typeof self !== 'undefined' ? self : this, function (U, MD, FM) {
  'use strict';

  function blank(str) {
    return str.replace(/[^\n]/g, ' ');
  }

  /**
   * 掩掉代码：围栏代码块（含引用、列表里的）、顶层缩进代码块、行内代码。
   * @param {string} md
   * @returns {string} 与 md 等长
   */
  function maskCode(md) {
    const text = String(md || '');
    const lines = text.split('\n');
    const out = [];
    let fence = null; // {ch, len}
    let prevBlank = true;
    let inList = false;
    let inIndented = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // 去掉引用前缀与缩进后判断是否为围栏
      const inner = line.replace(/^(?:[ \t]*>)+/, '').replace(/^[ \t]*(?:(?:[-+*]|\d{1,9}[.)])[ \t]+)?/, '');
      const fm = /^(`{3,}|~{3,})(.*)$/.exec(inner.replace(/^[ \t]+/, ''));
      if (fence) {
        out.push(blank(line));
        if (fm && fm[1][0] === fence.ch && fm[1].length >= fence.len && !fm[2].trim()) fence = null;
        prevBlank = false;
        continue;
      }
      if (fm && !(fm[1][0] === '`' && fm[2].includes('`'))) {
        fence = { ch: fm[1][0], len: fm[1].length };
        out.push(blank(line));
        prevBlank = false;
        continue;
      }
      const isBlankLine = /^[ \t]*$/.test(line);
      if (isBlankLine) {
        out.push(line);
        prevBlank = true;
        continue;
      }
      const indent = /^( {4,}|\t)/.test(line);
      if (!indent) {
        inList = /^ {0,3}(?:[-+*]|\d{1,9}[.)])(?:[ \t]|$)/.test(line) || (inList && !prevBlank);
        inIndented = false;
      }
      if (indent && !inList && (prevBlank || inIndented)) {
        inIndented = true;
        out.push(blank(line));
        prevBlank = false;
        continue;
      }
      out.push(line);
      prevBlank = false;
    }
    // 行内代码：在同一段落（不跨空行）里配对等长的反引号串
    let joined = out.join('\n');
    const re = /(`+)/g;
    let m;
    const ranges = [];
    while ((m = re.exec(joined))) {
      if (m.index > 0 && joined[m.index - 1] === '\\') continue;
      const run = m[1];
      let j = joined.indexOf(run, m.index + run.length);
      while (j >= 0 && (joined[j + run.length] === '`' || joined[j - 1] === '`')) {
        let e = j;
        while (joined[e] === '`') e++;
        j = joined.indexOf(run, e);
      }
      if (j < 0) continue;
      if (/\n[ \t]*\n/.test(joined.slice(m.index, j))) continue;
      ranges.push([m.index, j + run.length]);
      re.lastIndex = j + run.length;
    }
    if (ranges.length) {
      let res = '';
      let last = 0;
      for (const [a, b] of ranges) {
        res += joined.slice(last, a) + blank(joined.slice(a, b));
        last = b;
      }
      joined = res + joined.slice(last);
    }
    return joined;
  }

  const WIKI_RE = /(!?)\[\[([^[\]\n]+?)\]\]/g;
  const MDLINK_RE = /(!?)\[((?:[^\]\n\\]|\\.)*)\]\((<[^>\n]+>|[^)\s]+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\)/g;

  function escapedAt(text, idx) {
    let n = 0;
    for (let k = idx - 1; k >= 0 && text[k] === '\\'; k--) n++;
    return n % 2 === 1;
  }

  /**
   * 掩掉代码与所有不属于「正文文字」的部分：front matter、wiki 链接、Markdown 链接地址、网址、HTML 标签。
   * 用于查找标签和「未链接的提及」。
   * @param {string} md
   * @param {{keepLinkText?: boolean}} [opts] keepLinkText：保留 [文字](地址) 里的文字
   */
  function maskText(md, opts) {
    const o = opts || {};
    let s = maskCode(md);
    const f = FM.split(s);
    if (f.has) s = blank(s.slice(0, f.end)) + s.slice(f.end);
    s = s.replace(WIKI_RE, (m) => blank(m));
    s = s.replace(MDLINK_RE, (m, bang, label) => {
      if (o.keepLinkText && !bang) return ' ' + label + blank(m.slice(label.length + 1));
      return blank(m);
    });
    s = s.replace(/<(?:https?:|mailto:)[^>\s]*>|https?:\/\/[^\s<>()（）\]]+/gi, (m) => blank(m));
    s = s.replace(/<\/?[A-Za-z][^>\n]*>/g, (m) => blank(m));
    return s;
  }

  /**
   * 提取一篇笔记里的所有出链（[[ ]]、![[ ]]、指向 .md 的 Markdown 链接），跳过代码和转义。
   * @param {string} md
   * @returns {{kind: 'wiki'|'embed'|'md', title: string, key: string, path: string, heading: string|null, alias: string|null, start: number, end: number, nameStart: number, nameEnd: number, line: number}[]}
   *   nameStart / nameEnd：链接里「笔记名」部分在原文中的位置（重命名时只替换这一段）
   */
  function extractLinks(md) {
    const text = String(md || '');
    const masked = maskCode(text);
    const links = [];
    const lineStarts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
    const lineOf = (pos) => {
      let lo = 0;
      let hi = lineStarts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (lineStarts[mid] <= pos) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    };
    let m;
    WIKI_RE.lastIndex = 0;
    while ((m = WIKI_RE.exec(masked))) {
      if (escapedAt(masked, m.index)) continue;
      const inner = m[2];
      const w = MD.parseWikiInner(inner);
      if (!w.title) continue;
      const innerStart = m.index + m[1].length + 2;
      const lead = inner.length - inner.trimStart().length;
      const rawName = inner
        .slice(lead)
        .split(/\\?\||#/)[0]
        .trimEnd();
      // 名字段 = 路径最后一段（不含 .md 后缀）
      const nameNoExt = rawName.replace(/\.md$/i, '');
      const slash = nameNoExt.lastIndexOf('/');
      const nameStart = innerStart + lead + (slash + 1);
      const nameEnd = innerStart + lead + nameNoExt.length;
      links.push({
        kind: m[1] ? 'embed' : 'wiki',
        title: w.title,
        key: U.titleKey(w.title),
        path: w.path,
        heading: w.heading,
        alias: w.alias,
        start: m.index,
        end: m.index + m[0].length,
        nameStart,
        nameEnd,
        line: lineOf(m.index)
      });
    }
    MDLINK_RE.lastIndex = 0;
    while ((m = MDLINK_RE.exec(masked))) {
      if (m[1] || escapedAt(masked, m.index)) continue;
      let dest = m[3];
      const angle = dest.startsWith('<');
      if (angle) dest = dest.slice(1, -1);
      const u = MD.classifyUrl(dest);
      if (u.kind !== 'note' || !u.title) continue;
      const destStart = m.index + m[0].indexOf('](') + 2 + (angle ? 1 : 0);
      const hashAt = dest.indexOf('#');
      const pathPart = hashAt >= 0 ? dest.slice(0, hashAt) : dest;
      const slash = pathPart.lastIndexOf('/');
      const nameStart = destStart + slash + 1;
      const nameEnd = destStart + pathPart.length - 3; // 去掉 .md
      links.push({
        kind: 'md',
        title: u.title,
        key: U.titleKey(u.title),
        path: u.title,
        heading: u.heading,
        alias: m[2] || null,
        start: m.index,
        end: m.index + m[0].length,
        nameStart,
        nameEnd,
        encoded: !angle,
        line: lineOf(m.index)
      });
    }
    links.sort((a, b) => a.start - b.start);
    return links;
  }

  /**
   * 提取标签：正文里的 #标签（跳过代码、链接、网址、标题行的 #）+ front matter 的 tags。
   * @param {string} md
   * @returns {string[]} 保留首次出现时的写法，按出现顺序去重（大小写不敏感）
   */
  function extractTags(md) {
    const text = String(md || '');
    const out = [];
    const seen = new Set();
    const add = (t) => {
      const k = t.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(t);
      }
    };
    FM.read(text).tags.forEach(add);
    const masked = maskText(text);
    const re = /#/g;
    let m;
    while ((m = re.exec(masked))) {
      if (escapedAt(masked, m.index)) continue;
      const t = MD.matchTag(masked, m.index);
      if (t) {
        add(t.tag);
        re.lastIndex = m.index + t.len;
      }
    }
    return out;
  }

  /** 标签的所有层级：a/b/c → [a, a/b, a/b/c] */
  function tagAncestors(tag) {
    const parts = String(tag).split('/').filter(Boolean);
    const out = [];
    for (let i = 1; i <= parts.length; i++) out.push(parts.slice(0, i).join('/'));
    return out;
  }

  /** Markdown 链接地址里只编码会破坏语法的字符（空格、括号、尖括号、%），中文等保持原样便于阅读。 */
  function encodeMdName(name) {
    return String(name).replace(/[%\s()<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  }

  /**
   * 重命名时改写所有指向 oldTitle 的链接（保留路径前缀、#标题、|别名；代码里的不改）。
   * @param {string} md
   * @param {string} oldTitle
   * @param {string} newTitle
   * @returns {{text: string, count: number}}
   */
  function rewriteLinks(md, oldTitle, newTitle) {
    const text = String(md || '');
    const key = U.titleKey(oldTitle);
    const hits = extractLinks(text).filter((l) => l.key === key);
    if (!hits.length) return { text, count: 0 };
    let out = text;
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i];
      const replacement = h.kind === 'md' && h.encoded ? encodeMdName(newTitle) : newTitle;
      out = out.slice(0, h.nameStart) + replacement + out.slice(h.nameEnd);
    }
    return { text: out, count: hits.length };
  }

  const WORDISH = /^[\p{L}\p{N}_]$/u;

  /**
   * 查找「未链接的提及」：正文里出现了标题文字、但没有做成链接的位置。
   * 拉丁字母标题按整词匹配；中文按子串匹配；大小写不敏感；标题少于 2 个字时不查（误报太多）。
   * @param {string} md
   * @param {string} title
   * @param {string} [folded] 预先算好的 foldCase(maskText(md))（同一篇笔记反复查询时可缓存）
   * @returns {{start: number, end: number, line: number, text: string}[]}
   */
  function findMentions(md, title, folded) {
    const text = String(md || '');
    const t = String(title || '').trim();
    if ([...t].length < 2) return [];
    const masked = folded != null ? folded : U.foldCase(maskText(text));
    const needle = U.foldCase(t);
    const asciiStart = /^[A-Za-z0-9_]/.test(t);
    const asciiEnd = /[A-Za-z0-9_]$/.test(t);
    const out = [];
    let from = 0;
    for (;;) {
      const idx = masked.indexOf(needle, from);
      if (idx < 0) break;
      const end = idx + needle.length;
      from = end;
      const before = masked[idx - 1];
      const after = masked[end];
      if (asciiStart && before && WORDISH.test(before) && /[A-Za-z0-9_]/.test(before)) continue;
      if (asciiEnd && after && WORDISH.test(after) && /[A-Za-z0-9_]/.test(after)) continue;
      if (before === '#' || before === '[') continue;
      const line = text.slice(0, idx).split('\n').length - 1;
      out.push({ start: idx, end, line, text: text.slice(idx, end) });
    }
    return out;
  }

  /**
   * 把一处提及改成链接；文字与标题写法不同时用别名保留原文。
   * @param {string} md
   * @param {{start: number, end: number}} mention
   * @param {string} title
   * @returns {string}
   */
  function linkMention(md, mention, title) {
    const text = String(md || '');
    const original = text.slice(mention.start, mention.end);
    const link = original === title ? '[[' + title + ']]' : '[[' + title + '|' + original + ']]';
    return text.slice(0, mention.start) + link + text.slice(mention.end);
  }

  /** 把全部提及改成链接（从后往前替换，位置不会错乱）。 */
  function linkAllMentions(md, title) {
    const mentions = findMentions(md, title);
    let out = String(md || '');
    for (let i = mentions.length - 1; i >= 0; i--) out = linkMention(out, mentions[i], title);
    return { text: out, count: mentions.length };
  }

  /**
   * 取某个位置所在行的上下文片段（用于反向链接、提及列表）。
   * @param {string} md
   * @param {number} start
   * @param {number} end
   * @param {number} [radius] 两侧保留的字符数
   * @returns {{before: string, match: string, after: string, line: number}}
   */
  function contextSnippet(md, start, end, radius) {
    const text = String(md || '');
    const r = radius || 48;
    const ls = text.lastIndexOf('\n', start - 1) + 1;
    let le = text.indexOf('\n', end);
    if (le < 0) le = text.length;
    let before = text.slice(ls, start);
    let after = text.slice(end, le);
    if (before.length > r) before = '…' + before.slice(before.length - r);
    if (after.length > r) after = after.slice(0, r) + '…';
    const line = text.slice(0, start).split('\n').length - 1;
    return {
      before: before.replace(/^\s*(?:(?:[-+*]|\d+[.)]|>|#{1,6})\s+)+(?:\[[ xX]\]\s+)?/, ''),
      match: text.slice(start, end),
      after,
      line
    };
  }

  return {
    maskCode,
    maskText,
    extractLinks,
    extractTags,
    tagAncestors,
    rewriteLinks,
    findMentions,
    linkMention,
    linkAllMentions,
    contextSnippet
  };
});
