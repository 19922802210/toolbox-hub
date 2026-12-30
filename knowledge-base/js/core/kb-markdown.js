/**
 * Markdown 解析与渲染（自行实现，不依赖第三方库）。
 *
 * 设计要点：
 * - 两遍处理：先按行解析块结构（同时收集链接引用定义、脚注、标题），再渲染行内内容。
 * - 安全：所有文本都转义；不放行任意 HTML，只放行少量「无属性」的行内标签（<kbd>、<sup> 等）；
 *   链接只允许 http / https / mailto / tel、页内锚点和笔记链接，其余协议（javascript: 等）一律不生成链接；
 *   图片只加载内部附件（blob:）和 data:image，外链图片渲染为占位链接（页面 CSP 也不允许加载外链）。
 * - 中文友好：`*` 强调的左右侧判断放宽（不要求两侧标点规则），`**加粗：**后文` 这类写法也能正确加粗。
 * - 块级元素带 data-line（源码行号，从 0 开始），用于任务勾选回写、预览双击定位、滚动同步。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./kb-util.js'), require('./kb-frontmatter.js'));
  } else root.KBMarkdown = factory(root.KBUtil, root.KBFrontMatter);
})(typeof self !== 'undefined' ? self : this, function (U, FM) {
  'use strict';

  const esc = U.escapeHtml;
  const MAX_EMBED_DEPTH = 3;

  const DEFAULT_LABELS = {
    copy: '复制',
    copyCode: '复制代码',
    embedMissing: '找不到要嵌入的笔记',
    embedLoop: '嵌入层级过深或出现循环，已省略',
    externalImage: '外链图片（为保护隐私未加载，点击在新窗口打开）',
    missingImage: '图片不存在',
    createNote: '笔记不存在，点击创建',
    blockedLink: '不安全的链接，已禁用',
    relativeLink: '相对路径链接（离线模式下不可打开）',
    toggleTask: '切换任务完成状态',
    properties: '属性',
    backToRef: '返回正文'
  };

  // ---------- 行工具 ----------

  function isBlank(s) {
    return /^[ \t]*$/.test(s);
  }

  /** 行首缩进的列数（制表符按 4 列对齐）。 */
  function indentWidth(s) {
    let w = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === ' ') w++;
      else if (c === '\t') w += 4 - (w % 4);
      else break;
    }
    return w;
  }

  /** 去掉 n 列行首缩进（制表符跨界时补空格）。 */
  function stripIndent(s, n) {
    let w = 0;
    let i = 0;
    while (i < s.length && w < n) {
      const c = s[i];
      if (c === ' ') {
        w++;
        i++;
      } else if (c === '\t') {
        const tw = 4 - (w % 4);
        if (w + tw > n) return ' '.repeat(w + tw - n) + s.slice(i + 1);
        w += tw;
        i++;
      } else break;
    }
    return s.slice(i);
  }

  const RE_FENCE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
  const RE_ATX = /^ {0,3}(#{1,6})(?=[ \t]|$)(.*)$/;
  const RE_HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const RE_QUOTE = /^ {0,3}> ?(.*)$/;
  const RE_LIST = /^( {0,3})([-+*]|\d{1,9}[.)])([ \t].*|)$/;
  const RE_FOOTDEF = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]?(.*)$/;
  const RE_REFDEF =
    /^ {0,3}\[((?:[^\]\\]|\\.){1,200})\]:[ \t]*(<[^>\n]*>|\S+)(?:[ \t]+("[^"]*"|'[^']*'|\([^)]*\)))?[ \t]*$/;
  const RE_DELIM_ROW = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
  const RE_CALLOUT = /^\[!([A-Za-z][\w-]*)\]([+-]?)[ \t]*(.*)$/;

  function listMarker(t) {
    if (RE_HR.test(t)) return null;
    const m = RE_LIST.exec(t);
    if (!m) return null;
    const indent = m[1].length;
    const marker = m[2];
    const after = m[3];
    const ordered = /\d/.test(marker[0]);
    let contentIndent;
    let rest;
    const empty = isBlank(after);
    if (empty) {
      contentIndent = indent + marker.length + 1;
      rest = '';
    } else {
      const sp = indentWidth(after);
      if (sp > 4) {
        contentIndent = indent + marker.length + 1;
        rest = stripIndent(after, 1);
      } else {
        contentIndent = indent + marker.length + sp;
        rest = stripIndent(after, sp);
      }
    }
    return {
      indent,
      marker,
      ordered,
      delim: ordered ? marker.slice(-1) : marker,
      start: ordered ? parseInt(marker, 10) : 1,
      contentIndent,
      rest,
      empty
    };
  }

  function isFenceLine(t) {
    return /^ {0,3}(`{3,}|~{3,})/.test(t);
  }

  /** 这一行能否打断段落（开始一个新块）。next 为下一行（判断表格用）。 */
  function interrupts(t, next) {
    if (RE_ATX.test(t) || isFenceLine(t) || RE_HR.test(t) || RE_QUOTE.test(t)) return true;
    const lm = listMarker(t);
    if (lm && !lm.empty && (!lm.ordered || lm.start === 1)) return true;
    if (next && t.includes('|') && RE_DELIM_ROW.test(next.t) && next.t.includes('|')) return true;
    return false;
  }

  function normRef(label) {
    return String(label).trim().replace(/\s+/g, ' ').toLowerCase();
  }

  // ---------- 表格 ----------

  /** 按未转义、不在行内代码和 [[ ]] 里的 | 切分表格行。 */
  function splitRow(t) {
    let s = t.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (c === '\\' && s[i + 1] === '|') {
        cur += '\\|';
        i++;
        continue;
      }
      if (c === '`') {
        let run = 1;
        while (s[i + run] === '`') run++;
        const close = s.indexOf('`'.repeat(run), i + run);
        if (close > 0) {
          cur += s.slice(i, close + run);
          i = close + run - 1;
          continue;
        }
      }
      if (c === '[' && s[i + 1] === '[') {
        const close = s.indexOf(']]', i + 2);
        if (close > 0 && !s.slice(i + 2, close).includes('[')) {
          cur += s.slice(i, close + 2);
          i = close + 1;
          continue;
        }
      }
      if (c === '|') {
        cells.push(cur.trim());
        cur = '';
        continue;
      }
      cur += c;
    }
    cells.push(cur.trim());
    return cells;
  }

  function alignOf(cell) {
    const c = cell.trim();
    const l = c.startsWith(':');
    const r = c.endsWith(':');
    if (l && r) return 'c';
    if (r) return 'r';
    if (l) return 'l';
    return '';
  }

  // ---------- 块解析 ----------

  /**
   * 把行数组解析为块。
   * @param {{t: string, n: number}[]} lines t 为（去掉容器前缀后的）行文本，n 为原文行号
   * @param {object} ctx 解析上下文（refs、footDefs）
   * @param {boolean} top 是否为文档顶层（只有顶层识别 front matter）
   */
  function parseBlocks(lines, ctx, top) {
    const blocks = [];
    let i = 0;
    if (top && lines.length && /^---[ \t]*$/.test(lines[0].t)) {
      for (let k = 1; k < lines.length; k++) {
        if (/^(?:---|\.\.\.)[ \t]*$/.test(lines[k].t)) {
          blocks.push({
            type: 'frontmatter',
            raw: lines
              .slice(1, k)
              .map((l) => l.t)
              .join('\n'),
            line: lines[0].n,
            endLine: lines[k].n
          });
          i = k + 1;
          break;
        }
      }
    }
    while (i < lines.length) {
      const L = lines[i];
      const t = L.t;
      if (isBlank(t)) {
        i++;
        continue;
      }
      let m;
      // 缩进代码块
      if (indentWidth(t) >= 4) {
        const buf = [];
        let j = i;
        while (j < lines.length && (isBlank(lines[j].t) || indentWidth(lines[j].t) >= 4)) buf.push(lines[j++]);
        while (buf.length && isBlank(buf[buf.length - 1].t)) buf.pop();
        blocks.push({
          type: 'code',
          lang: '',
          text: buf.map((l) => stripIndent(l.t, 4)).join('\n'),
          line: L.n,
          endLine: buf[buf.length - 1].n
        });
        i += buf.length;
        continue;
      }
      // 围栏代码块
      if ((m = RE_FENCE.exec(t)) && !(m[2][0] === '`' && m[3].includes('`'))) {
        const fence = m[2];
        const fi = m[1].length;
        const info = m[3].trim();
        const buf = [];
        let j = i + 1;
        let closed = false;
        while (j < lines.length) {
          const lt = lines[j].t;
          const cm = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lt);
          if (cm && cm[1][0] === fence[0] && cm[1].length >= fence.length) {
            closed = true;
            break;
          }
          buf.push(stripIndent(lt, Math.min(fi, indentWidth(lt))));
          j++;
        }
        blocks.push({
          type: 'code',
          lang: (info.split(/\s+/)[0] || '').toLowerCase(),
          text: buf.join('\n'),
          line: L.n,
          endLine: closed ? lines[j].n : lines[j - 1].n
        });
        i = closed ? j + 1 : j;
        continue;
      }
      if ((m = RE_ATX.exec(t))) {
        const text = m[2].trim().replace(/(?:^|[ \t]+)#+[ \t]*$/, '');
        blocks.push({ type: 'heading', level: m[1].length, text, line: L.n });
        i++;
        continue;
      }
      if (RE_HR.test(t)) {
        blocks.push({ type: 'hr', line: L.n });
        i++;
        continue;
      }
      if (RE_QUOTE.test(t)) {
        const r = parseQuote(lines, i, ctx);
        blocks.push(r.block);
        i = r.next;
        continue;
      }
      if (listMarker(t)) {
        const r = parseList(lines, i, ctx);
        blocks.push(r.block);
        i = r.next;
        continue;
      }
      if ((m = RE_FOOTDEF.exec(t))) {
        const buf = [{ t: m[2], n: L.n }];
        let j = i + 1;
        while (j < lines.length) {
          const lt = lines[j].t;
          if (isBlank(lt)) {
            let k = j + 1;
            while (k < lines.length && isBlank(lines[k].t)) k++;
            if (k < lines.length && indentWidth(lines[k].t) >= 2) {
              for (; j < k; j++) buf.push({ t: '', n: lines[j].n });
              continue;
            }
            break;
          }
          if (indentWidth(lt) >= 2) {
            buf.push({ t: stripIndent(lt, Math.min(4, indentWidth(lt))), n: lines[j].n });
            j++;
            continue;
          }
          if (!interrupts(lt, lines[j + 1]) && !RE_FOOTDEF.test(lt)) {
            buf.push({ t: lt, n: lines[j].n });
            j++;
            continue;
          }
          break;
        }
        const key = normRef(m[1]);
        if (!ctx.footDefs.has(key)) ctx.footDefs.set(key, { id: m[1], lines: buf });
        i = j;
        continue;
      }
      if ((m = RE_REFDEF.exec(t)) && !m[1].startsWith('^')) {
        const key = normRef(m[1]);
        let href = m[2];
        if (href.startsWith('<')) href = href.slice(1, -1);
        if (!ctx.refs.has(key)) ctx.refs.set(key, { href, title: m[3] ? m[3].slice(1, -1) : '' });
        i++;
        continue;
      }
      // 表格
      if (
        t.includes('|') &&
        i + 1 < lines.length &&
        lines[i + 1].t.includes('|') &&
        RE_DELIM_ROW.test(lines[i + 1].t)
      ) {
        const header = splitRow(t);
        const aligns = splitRow(lines[i + 1].t).map(alignOf);
        if (header.length === aligns.length) {
          const rows = [];
          let j = i + 2;
          while (j < lines.length && !isBlank(lines[j].t) && lines[j].t.includes('|')) {
            if (RE_ATX.test(lines[j].t) || isFenceLine(lines[j].t) || RE_QUOTE.test(lines[j].t)) break;
            const cells = splitRow(lines[j].t);
            while (cells.length < header.length) cells.push('');
            cells.length = header.length;
            rows.push(cells);
            j++;
          }
          blocks.push({ type: 'table', header, aligns, rows, line: L.n });
          i = j;
          continue;
        }
      }
      // 段落（含 setext 标题）
      const buf = [L];
      let j = i + 1;
      let setext = 0;
      while (j < lines.length) {
        const lt = lines[j].t;
        if (isBlank(lt)) break;
        if (/^ {0,3}=+[ \t]*$/.test(lt)) {
          setext = 1;
          break;
        }
        if (/^ {0,3}-+[ \t]*$/.test(lt)) {
          setext = 2;
          break;
        }
        if (interrupts(lt, lines[j + 1])) break;
        buf.push(lines[j]);
        j++;
      }
      const text = buf.map((l) => l.t.replace(/^[ \t]+/, '')).join('\n');
      if (setext) {
        blocks.push({ type: 'heading', level: setext, text: text.trim(), line: L.n });
        i = j + 1;
      } else {
        blocks.push({ type: 'paragraph', text: text.replace(/[ \t]+$/, ''), line: L.n });
        i = j;
      }
    }
    return blocks;
  }

  function parseQuote(lines, i, ctx) {
    const inner = [];
    let j = i;
    let fenceOpen = false;
    while (j < lines.length) {
      const t = lines[j].t;
      const m = RE_QUOTE.exec(t);
      if (m) {
        inner.push({ t: m[1], n: lines[j].n });
        if (isFenceLine(m[1])) fenceOpen = !fenceOpen;
        j++;
        continue;
      }
      if (isBlank(t)) break;
      const last = inner[inner.length - 1];
      if (last && !isBlank(last.t) && !fenceOpen && !interrupts(t, lines[j + 1]) && !isFenceLine(last.t)) {
        inner.push({ t, n: lines[j].n });
        j++;
        continue;
      }
      break;
    }
    let callout = null;
    if (inner.length) {
      const cm = RE_CALLOUT.exec(inner[0].t);
      if (cm) {
        callout = { type: cm[1].toLowerCase(), fold: cm[2], title: cm[3] };
        inner.shift();
      }
    }
    return { block: { type: 'quote', callout, children: parseBlocks(inner, ctx, false), line: lines[i].n }, next: j };
  }

  function parseList(lines, i, ctx) {
    const first = listMarker(lines[i].t);
    const list = {
      type: 'list',
      ordered: first.ordered,
      start: first.start,
      items: [],
      loose: false,
      line: lines[i].n
    };
    let j = i;
    let prevTrailingBlank = false;
    while (j < lines.length) {
      const m = listMarker(lines[j].t);
      if (!m || m.ordered !== first.ordered || m.delim !== first.delim) break;
      if (prevTrailingBlank) list.loose = true;
      const itemLines = [{ t: m.rest, n: lines[j].n }];
      let k = j + 1;
      let sawBlank = false;
      let fenceOpen = isFenceLine(m.rest);
      const childMin = Math.min(m.contentIndent, m.indent + 2);
      while (k < lines.length) {
        const lt = lines[k].t;
        if (isBlank(lt)) {
          itemLines.push({ t: '', n: lines[k].n });
          sawBlank = true;
          k++;
          continue;
        }
        const ind = indentWidth(lt);
        if (ind >= childMin) {
          const stripped = stripIndent(lt, Math.min(ind, m.contentIndent));
          if (isFenceLine(stripped)) fenceOpen = !fenceOpen;
          itemLines.push({ t: stripped, n: lines[k].n });
          sawBlank = false;
          k++;
          continue;
        }
        if (sawBlank || fenceOpen) break;
        const prev = itemLines[itemLines.length - 1];
        if (!interrupts(lt, lines[k + 1]) && prev && !isBlank(prev.t) && !isFenceLine(prev.t) && !listMarker(lt)) {
          itemLines.push({ t: lt, n: lines[k].n });
          k++;
          continue;
        }
        break;
      }
      let trailing = false;
      while (itemLines.length > 1 && isBlank(itemLines[itemLines.length - 1].t)) {
        itemLines.pop();
        trailing = true;
      }
      let task = null;
      const tm = /^\[([ xX])\](?=[ \t]|$)[ \t]?(.*)$/.exec(itemLines[0].t);
      if (tm) {
        task = tm[1] !== ' ';
        itemLines[0] = { t: tm[2], n: itemLines[0].n };
      }
      const children = parseBlocks(itemLines, ctx, false);
      // 项内两个块之间有空行 → 松散列表
      if (children.length > 1) {
        for (let b = 1; b < children.length; b++) {
          const prevEnd = children[b - 1].endLine != null ? children[b - 1].endLine : children[b - 1].line;
          if (children[b].line - prevEnd > 1 && children[b - 1].type !== 'list' && children[b].type !== 'list') {
            list.loose = true;
          }
        }
      }
      list.items.push({ task, children, line: lines[j].n });
      prevTrailingBlank = trailing;
      j = k;
    }
    return { block: list, next: j };
  }

  // ---------- 行内 ----------

  const PUNCT = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';
  const ENTITIES = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0',
    copy: '©',
    reg: '®',
    trade: '™',
    hellip: '…',
    mdash: '—',
    ndash: '–',
    times: '×',
    divide: '÷',
    middot: '·',
    laquo: '«',
    raquo: '»',
    ldquo: '“',
    rdquo: '”',
    lsquo: '‘',
    rsquo: '’',
    rarr: '→',
    larr: '←',
    uarr: '↑',
    darr: '↓',
    harr: '↔',
    deg: '°',
    plusmn: '±',
    yen: '¥',
    euro: '€',
    sect: '§',
    para: '¶',
    bull: '•',
    check: '✓'
  };
  const HTML_WHITELIST = new Set([
    'b',
    'i',
    'em',
    'strong',
    'u',
    's',
    'del',
    'ins',
    'mark',
    'sub',
    'sup',
    'kbd',
    'small',
    'br'
  ]);
  const URL_CHAR = /[A-Za-z0-9\-._~:/?#@!$&'()*+,;=%]/;

  function decodeEntity(s, i) {
    const m = /^&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]{1,31}));/.exec(s.slice(i, i + 40));
    if (!m) return null;
    let ch;
    if (m[1] || m[2]) {
      const cp = m[1] ? parseInt(m[1], 10) : parseInt(m[2], 16);
      ch = cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff) ? '\ufffd' : String.fromCodePoint(cp);
    } else {
      ch = ENTITIES[m[3]];
      if (ch == null) return null;
    }
    return { ch, len: m[0].length };
  }

  /** 去掉反斜杠转义（用于链接地址、标题等）。 */
  function unescapeMd(s) {
    return String(s).replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, '$1');
  }

  /**
   * 分类 URL，决定能不能生成链接。
   * @param {string} raw
   * @returns {{kind: string, href?: string, id?: string, title?: string, heading?: string|null, anchor?: string, path?: string}}
   */
  function classifyUrl(raw) {
    const url = unescapeMd(String(raw || '').trim());
    // eslint-disable-next-line no-control-regex -- 判断协议前去掉控制字符和空白（浏览器也会忽略它们）
    const compact = url.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
    const sm = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(compact);
    if (sm) {
      const scheme = sm[1].toLowerCase();
      if (scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel') {
        return { kind: 'external', href: url.replace(/\s/g, '%20') };
      }
      if (scheme === 'attachment') return { kind: 'attachment', id: compact.slice(sm[0].length) };
      if (scheme === 'data') return { kind: 'data', href: compact };
      return { kind: 'blocked' };
    }
    if (compact.startsWith('//')) return { kind: 'blocked' };
    if (compact.startsWith('#')) return { kind: 'anchor', anchor: safeDecode(url.trim().slice(1)) };
    const hashAt = url.indexOf('#');
    const pathPart = hashAt >= 0 ? url.slice(0, hashAt) : url;
    const frag = hashAt >= 0 ? safeDecode(url.slice(hashAt + 1)) : null;
    if (/\.md$/i.test(pathPart.trim())) {
      const title = safeDecode(U.baseName(pathPart.trim())).replace(/\.md$/i, '');
      return { kind: 'note', title, heading: frag };
    }
    return { kind: 'relative', path: url };
  }

  function safeDecode(s) {
    try {
      return decodeURIComponent(s);
    } catch (e) {
      return s;
    }
  }

  /**
   * 解析 [[ ]] 内部文本：目标#标题|别名（表格里的 \| 也当分隔符）。
   * @param {string} inner
   * @returns {{target: string, title: string, path: string, heading: string|null, alias: string|null}}
   */
  function parseWikiInner(inner) {
    let target = String(inner);
    let alias = null;
    const p = target.search(/\\?\|/);
    if (p >= 0) {
      const sep = target[p] === '\\' ? 2 : 1;
      alias = target.slice(p + sep).trim();
      target = target.slice(0, p);
    }
    let heading = null;
    const h = target.indexOf('#');
    if (h >= 0) {
      heading = target.slice(h + 1).trim() || null;
      target = target.slice(0, h);
    }
    const path = target.trim().replace(/\.md$/i, '');
    const title = U.baseName(path).trim();
    return { target: path, title, path, heading, alias: alias || null };
  }

  /** 标题锚点 slug：保留各国文字和数字，空白变 -。 */
  function slugify(text) {
    return (
      String(text || '')
        .normalize('NFKC')
        .toLowerCase()
        .trim()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || 'section'
    );
  }

  /** 行内 Markdown → 纯文本（标题文字、大纲、搜索摘要用）。 */
  function inlineToPlain(s) {
    return String(s || '')
      .replace(/!\[\[([^\]\n]*)\]\]/g, (m, inner) => parseWikiInner(inner).alias || parseWikiInner(inner).title)
      .replace(/\[\[([^\]\n]*)\]\]/g, (m, inner) => {
        const w = parseWikiInner(inner);
        return w.alias || (w.title ? (w.heading ? w.title + ' > ' + w.heading : w.title) : w.heading || '');
      })
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[\^([^\]]+)\]/g, '')
      .replace(/`+([^`]*)`+/g, '$1')
      .replace(/(\*\*|__|~~|==)(.+?)\1/g, '$2')
      .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?![\w*])/g, '$1$2')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/\\([\\`*_{}[\]()#+\-.!|~=<>])/g, '$1')
      .trim();
  }

  // 双向链表节点：{k: 'text'|'html'|'delim'|'tag', v, ch, count, orig, canOpen, canClose, prev, next}
  function List() {
    this.head = null;
    this.tail = null;
  }
  List.prototype.push = function (node) {
    node.prev = this.tail;
    node.next = null;
    if (this.tail) this.tail.next = node;
    else this.head = node;
    this.tail = node;
    return node;
  };
  List.prototype.insertAfter = function (ref, node) {
    node.prev = ref;
    node.next = ref.next;
    if (ref.next) ref.next.prev = node;
    else this.tail = node;
    ref.next = node;
    return node;
  };
  List.prototype.insertBefore = function (ref, node) {
    node.next = ref;
    node.prev = ref.prev;
    if (ref.prev) ref.prev.next = node;
    else this.head = node;
    ref.prev = node;
    return node;
  };

  /** 找到与 s[i] 处 [ 匹配的 ]，跳过转义、行内代码和嵌套方括号。 */
  function findLabelEnd(s, i) {
    let depth = 0;
    for (let k = i; k < s.length; k++) {
      const c = s[k];
      if (c === '\\') {
        k++;
        continue;
      }
      if (c === '`') {
        let run = 1;
        while (s[k + run] === '`') run++;
        const close = s.indexOf('`'.repeat(run), k + run);
        if (close > 0) {
          k = close + run - 1;
          continue;
        }
        k += run - 1;
        continue;
      }
      if (c === '[') depth++;
      else if (c === ']') {
        depth--;
        if (depth === 0) return k;
      }
    }
    return -1;
  }

  /** 解析 (dest "title")，s[i] 必须是 '('。 */
  function parseDest(s, i) {
    let k = i + 1;
    while (k < s.length && /[ \t\n]/.test(s[k])) k++;
    let dest;
    if (s[k] === '<') {
      const close = s.indexOf('>', k + 1);
      if (close < 0 || s.slice(k + 1, close).includes('\n')) return null;
      dest = s.slice(k + 1, close);
      k = close + 1;
    } else {
      let depth = 0;
      const start = k;
      while (k < s.length) {
        const c = s[k];
        if (c === '\\' && k + 1 < s.length) {
          k += 2;
          continue;
        }
        if (/\s/.test(c)) break;
        if (c === '(') depth++;
        else if (c === ')') {
          if (depth === 0) break;
          depth--;
        }
        k++;
      }
      dest = s.slice(start, k);
    }
    while (k < s.length && /[ \t\n]/.test(s[k])) k++;
    let title = '';
    const q = s[k];
    if (q === '"' || q === "'" || q === '(') {
      const closeCh = q === '(' ? ')' : q;
      let e = k + 1;
      while (e < s.length && s[e] !== closeCh) {
        if (s[e] === '\\') e++;
        e++;
      }
      if (e >= s.length) return null;
      title = unescapeMd(s.slice(k + 1, e));
      k = e + 1;
      while (k < s.length && /[ \t\n]/.test(s[k])) k++;
    }
    if (s[k] !== ')') return null;
    return { dest, title, end: k + 1 };
  }

  /**
   * 在 s[i]（'['）处尝试解析链接，返回 {label, dest, title, end}；不是链接返回 null。
   */
  function parseLinkAt(s, i, ctx) {
    const e = findLabelEnd(s, i);
    if (e < 0) return null;
    const label = s.slice(i + 1, e);
    if (s[e + 1] === '(') {
      const d = parseDest(s, e + 1);
      if (d) return { label, dest: d.dest, title: d.title, end: d.end };
    }
    if (s[e + 1] === '[') {
      const e2 = s.indexOf(']', e + 2);
      if (e2 > 0) {
        const refLabel = s.slice(e + 2, e2) || label;
        const ref = ctx.refs.get(normRef(refLabel));
        if (ref) return { label, dest: ref.href, title: ref.title, end: e2 + 1 };
      }
    }
    const ref = ctx.refs.get(normRef(label));
    if (ref && label.trim()) return { label, dest: ref.href, title: ref.title, end: e + 1 };
    return null;
  }

  function isWs(ch) {
    return ch === undefined || /\s/.test(ch);
  }

  const RE_TAG = /^#([\p{L}\p{N}_\-/]+)/u;

  /** 标签前一个字符必须是行首、空白或常见标点（避免把 C#、网址片段、实体当标签）。 */
  function tagAllowedBefore(ch) {
    return ch === undefined || /[\s(（[【「『，。、；：,;:!！?？"'“‘]/.test(ch);
  }

  /**
   * 识别 s[i] 处的 #标签。
   * @returns {{tag: string, len: number}|null}
   */
  function matchTag(s, i) {
    if (!tagAllowedBefore(s[i - 1])) return null;
    const m = RE_TAG.exec(s.slice(i, i + 120));
    if (!m) return null;
    const tag = m[1].replace(/[/-]+$/, '');
    if (!tag || /^[\d/_-]+$/.test(tag) || tag.startsWith('/')) return null;
    return { tag, len: tag.length + 1 };
  }

  function wikiHtml(inner, ctx, embedInline) {
    const w = parseWikiInner(inner);
    const L = ctx.labels;
    if (!w.title && w.heading) {
      const display = w.alias || w.heading;
      return `<a href="#${esc(ctx.idPrefix + 'h-' + slugify(w.heading))}" class="anchor-link" data-anchor="${esc(
        slugify(w.heading)
      )}">${esc(display)}</a>`;
    }
    if (!w.title) return esc('[[' + inner + ']]');
    const res = ctx.opts.resolveLink ? ctx.opts.resolveLink(w.title, w.path) : { exists: true, title: w.title };
    const title = (res && res.title) || w.title;
    const exists = !!(res && res.exists);
    const display = w.alias || (w.heading ? title + ' > ' + w.heading : w.path.includes('/') ? w.title : w.path);
    ctx.links.push({ title: w.title, heading: w.heading, exists });
    return (
      `<a href="#" class="wikilink${exists ? '' : ' is-dangling'}${embedInline ? ' is-embed-link' : ''}" data-note="${esc(
        title
      )}"` +
      (w.heading ? ` data-heading="${esc(w.heading)}"` : '') +
      (exists ? '' : ` title="${esc(L.createNote)}"`) +
      `>${esc(display)}</a>`
    );
  }

  const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
  const SAFE_DATA_IMG = /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i;

  function safeImgUrl(url) {
    return typeof url === 'string' && (/^blob:/i.test(url) || SAFE_DATA_IMG.test(url));
  }

  /** 解析器返回的内部附件地址：除了 safeImgUrl，还允许 base64 的 SVG（<img> 里的 SVG 不能执行脚本）。 */
  function safeAttachmentUrl(url) {
    return safeImgUrl(url) || /^data:image\/svg\+xml;base64,[a-z0-9+/=\s]+$/i.test(url || '');
  }

  function imgTag(url, alt, title, extra) {
    return (
      `<img src="${esc(url)}" alt="${esc(alt)}" loading="lazy"` +
      (title ? ` title="${esc(title)}"` : '') +
      (extra || '') +
      '>'
    );
  }

  function missingImg(alt, ctx, detail) {
    return `<span class="img-missing" title="${esc(ctx.labels.missingImage + (detail ? '：' + detail : ''))}">${esc(
      alt || ctx.labels.missingImage
    )}</span>`;
  }

  function attachmentByName(name, alt, ctx) {
    const r = ctx.opts.resolveAttachmentByName ? ctx.opts.resolveAttachmentByName(name) : null;
    if (r && safeAttachmentUrl(r.url)) return imgTag(r.url, alt || name, '', ` data-attachment="${esc(r.id || '')}"`);
    return missingImg(alt || name, ctx, name);
  }

  function imageHtml(src, alt, title, ctx) {
    const u = classifyUrl(src);
    if (u.kind === 'attachment') {
      const url = ctx.opts.resolveAttachment ? ctx.opts.resolveAttachment(u.id) : null;
      // 内部附件可以是 SVG（导出 HTML 时转成 data:）
      if (safeAttachmentUrl(url)) return imgTag(url, alt, title, ` data-attachment="${esc(u.id)}"`);
      return missingImg(alt, ctx, u.id);
    }
    if (u.kind === 'data') {
      if (SAFE_DATA_IMG.test(u.href)) return imgTag(u.href, alt, title, '');
      return missingImg(alt, ctx);
    }
    if (u.kind === 'external') {
      return `<a class="ext-image" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer" title="${esc(
        ctx.labels.externalImage
      )}">${esc(alt || u.href)}</a>`;
    }
    if (u.kind === 'relative' && IMAGE_EXT.test(u.path))
      return attachmentByName(U.baseName(safeDecode(u.path)), alt, ctx);
    return missingImg(alt, ctx);
  }

  function linkHtml(dest, title, labelHtml, ctx) {
    const u = classifyUrl(dest);
    const t = title ? ` title="${esc(title)}"` : '';
    if (u.kind === 'external') {
      return `<a href="${esc(u.href)}" class="ext-link" target="_blank" rel="noopener noreferrer"${t}>${labelHtml}</a>`;
    }
    if (u.kind === 'anchor') {
      const slug = slugify(u.anchor);
      return `<a href="#${esc(ctx.idPrefix + 'h-' + slug)}" class="anchor-link" data-anchor="${esc(slug)}"${t}>${labelHtml}</a>`;
    }
    if (u.kind === 'note' && u.title) {
      const res = ctx.opts.resolveLink ? ctx.opts.resolveLink(u.title) : { exists: true, title: u.title };
      const exists = !!(res && res.exists);
      ctx.links.push({ title: u.title, heading: u.heading, exists });
      return (
        `<a href="#" class="wikilink${exists ? '' : ' is-dangling'}" data-note="${esc((res && res.title) || u.title)}"` +
        (u.heading ? ` data-heading="${esc(u.heading)}"` : '') +
        `${t}>${labelHtml}</a>`
      );
    }
    if (u.kind === 'relative') {
      return `<span class="link-relative" title="${esc(ctx.labels.relativeLink + '：' + dest)}">${labelHtml}</span>`;
    }
    return `<span class="link-blocked" title="${esc(ctx.labels.blockedLink)}">${labelHtml}</span>`;
  }

  /**
   * 渲染行内 Markdown。
   * @param {string} s
   * @param {object} ctx
   * @param {{noLinks?: boolean}} [flags] noLinks：在链接文字里，不再生成链接
   * @returns {string} HTML
   */
  function inline(s, ctx, flags) {
    const f = flags || {};
    const list = new List();
    const delims = [];
    let text = '';
    const flush = () => {
      if (text) {
        list.push({ k: 'text', v: text });
        text = '';
      }
    };
    const html = (v) => {
      flush();
      list.push({ k: 'html', v });
    };
    const n = s.length;
    let i = 0;
    while (i < n) {
      const c = s[i];
      if (c === '\\') {
        const nx = s[i + 1];
        if (nx === '\n') {
          html('<br>');
          i += 2;
          while (s[i] === ' ' || s[i] === '\t') i++;
          continue;
        }
        if (nx !== undefined && PUNCT.includes(nx)) {
          text += nx;
          i += 2;
          continue;
        }
        text += c;
        i++;
        continue;
      }
      if (c === '`') {
        let run = 1;
        while (s[i + run] === '`') run++;
        const fence = '`'.repeat(run);
        let j = s.indexOf(fence, i + run);
        while (j >= 0 && (s[j + run] === '`' || s[j - 1] === '`')) {
          let e = j;
          while (s[e] === '`') e++;
          j = s.indexOf(fence, e);
        }
        if (j >= 0) {
          let code = s.slice(i + run, j).replace(/\n/g, ' ');
          if (code.length > 2 && code[0] === ' ' && code[code.length - 1] === ' ' && code.trim())
            code = code.slice(1, -1);
          html('<code>' + esc(code) + '</code>');
          i = j + run;
        } else {
          text += fence;
          i += run;
        }
        continue;
      }
      if (c === '!' && s[i + 1] === '[') {
        if (s[i + 2] === '[') {
          const close = s.indexOf(']]', i + 3);
          const inner = close > 0 ? s.slice(i + 3, close) : '';
          if (close > 0 && inner && !/[[\]\n]/.test(inner)) {
            const w = parseWikiInner(inner);
            if (IMAGE_EXT.test(w.path)) html(attachmentByName(w.title, w.alias, ctx));
            else html(f.noLinks ? esc(w.alias || w.title) : wikiHtml(inner, ctx, true));
            i = close + 2;
            continue;
          }
        } else {
          const r = parseLinkAt(s, i + 1, ctx);
          if (r) {
            html(imageHtml(r.dest, inlineToPlain(r.label), r.title, ctx));
            i = r.end;
            continue;
          }
        }
        text += c;
        i++;
        continue;
      }
      if (c === '[') {
        if (s[i + 1] === '[') {
          const close = s.indexOf(']]', i + 2);
          const inner = close > 0 ? s.slice(i + 2, close) : '';
          if (close > 0 && inner && !/[[\]\n]/.test(inner)) {
            const w = parseWikiInner(inner);
            html(f.noLinks ? esc(w.alias || w.title || w.heading || '') : wikiHtml(inner, ctx, false));
            i = close + 2;
            continue;
          }
        }
        if (s[i + 1] === '^') {
          const m = /^\[\^([^\]\s]+)\]/.exec(s.slice(i, i + 120));
          if (m && ctx.footDefs.has(normRef(m[1]))) {
            const key = normRef(m[1]);
            let num = ctx.footOrder.indexOf(key) + 1;
            if (!num) {
              ctx.footOrder.push(key);
              num = ctx.footOrder.length;
            }
            const refId = ctx.idPrefix + 'fnref-' + num + (ctx.footRefCount[key] ? '-' + ctx.footRefCount[key] : '');
            ctx.footRefCount[key] = (ctx.footRefCount[key] || 0) + 1;
            html(
              `<sup class="fn-ref"><a href="#${esc(ctx.idPrefix + 'fn-' + num)}" id="${esc(refId)}" class="anchor-link">${num}</a></sup>`
            );
            i += m[0].length;
            continue;
          }
        }
        if (!f.noLinks) {
          const r = parseLinkAt(s, i, ctx);
          if (r) {
            html(linkHtml(r.dest, r.title, inline(r.label, ctx, { noLinks: true }), ctx));
            i = r.end;
            continue;
          }
        }
        text += c;
        i++;
        continue;
      }
      if (c === '<') {
        const rest = s.slice(i, i + 2048);
        let m = /^<((?:https?|mailto):[^\s<>]+)>/i.exec(rest);
        if (m && !f.noLinks) {
          html(linkHtml(m[1], '', esc(m[1]), ctx));
          i += m[0].length;
          continue;
        }
        m = /^<([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)>/.exec(rest);
        if (m && !f.noLinks) {
          html(linkHtml('mailto:' + m[1], '', esc(m[1]), ctx));
          i += m[0].length;
          continue;
        }
        m = /^<(\/?)([A-Za-z]+)\s*(\/?)>/.exec(rest);
        if (m && HTML_WHITELIST.has(m[2].toLowerCase())) {
          flush();
          list.push({ k: 'tag', name: m[2].toLowerCase(), close: !!m[1], v: '' });
          i += m[0].length;
          continue;
        }
        text += c;
        i++;
        continue;
      }
      if ((c === 'h' || c === 'H') && !f.noLinks && !/[A-Za-z0-9]/.test(s[i - 1] || '')) {
        const m = /^https?:\/\//i.exec(s.slice(i, i + 8));
        if (m) {
          let e = i + m[0].length;
          while (e < n && URL_CHAR.test(s[e])) e++;
          let url = s.slice(i, e);
          // 去掉结尾标点和不配对的右括号
          for (;;) {
            const last = url[url.length - 1];
            if (/[?!.,:;*_~'"]/.test(last)) url = url.slice(0, -1);
            else if (last === ')' && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length)
              url = url.slice(0, -1);
            else break;
          }
          if (url.length > m[0].length) {
            html(linkHtml(url, '', esc(url), ctx));
            i += url.length;
            continue;
          }
        }
      }
      if (c === '#' && !f.noLinks) {
        const tm = matchTag(s, i);
        if (tm) {
          ctx.tags.push(tm.tag);
          html(`<a href="#" class="tag" data-tag="${esc(tm.tag)}">#${esc(tm.tag)}</a>`);
          i += tm.len;
          continue;
        }
      }
      if (c === '*' || c === '_' || c === '~' || c === '=') {
        let run = 1;
        while (s[i + run] === c) run++;
        if ((c === '~' || c === '=') && run < 2) {
          text += c;
          i++;
          continue;
        }
        const before = s[i - 1];
        const after = s[i + run];
        let canOpen = !isWs(after);
        let canClose = !isWs(before);
        if (c === '_') {
          const alnum = (x) => x !== undefined && /[\p{L}\p{N}]/u.test(x);
          canOpen = canOpen && !alnum(before);
          canClose = canClose && !alnum(after);
        }
        flush();
        const node = list.push({ k: 'delim', ch: c, count: run, orig: run, canOpen, canClose });
        if (canOpen || canClose) delims.push(node);
        i += run;
        continue;
      }
      if (c === '&') {
        const d = decodeEntity(s, i);
        if (d) {
          text += d.ch;
          i += d.len;
          continue;
        }
        text += c;
        i++;
        continue;
      }
      if (c === '\n') {
        text = text.replace(/[ \t]+$/, '');
        html('<br>');
        i++;
        while (s[i] === ' ' || s[i] === '\t') i++;
        continue;
      }
      text += c;
      i++;
    }
    flush();
    processEmphasis(list, delims);
    return renderList(list);
  }

  /** CommonMark 的「处理强调」算法（链表 + 分隔符栈）。 */
  function processEmphasis(list, delims) {
    let ci = 0;
    while (ci < delims.length) {
      const closer = delims[ci];
      if (!closer.canClose || closer.count === 0) {
        ci++;
        continue;
      }
      let oi = ci - 1;
      let opener = null;
      for (; oi >= 0; oi--) {
        const o = delims[oi];
        if (o.ch !== closer.ch || !o.canOpen || o.count === 0) continue;
        if (o.ch === '~' || o.ch === '=') {
          if (o.count < 2 || closer.count < 2) continue;
        } else if (
          (o.canClose || closer.canOpen) &&
          (o.orig + closer.orig) % 3 === 0 &&
          !(o.orig % 3 === 0 && closer.orig % 3 === 0)
        ) {
          continue;
        }
        opener = o;
        break;
      }
      if (!opener) {
        ci++;
        continue;
      }
      const ch = closer.ch;
      let k;
      let tag;
      if (ch === '~') {
        k = 2;
        tag = 'del';
      } else if (ch === '=') {
        k = 2;
        tag = 'mark';
      } else {
        k = opener.count >= 2 && closer.count >= 2 ? 2 : 1;
        tag = k === 2 ? 'strong' : 'em';
      }
      opener.count -= k;
      closer.count -= k;
      list.insertAfter(opener, { k: 'html', v: '<' + tag + '>' });
      list.insertBefore(closer, { k: 'html', v: '</' + tag + '>' });
      // 夹在中间的分隔符失效，变成普通文字
      const removed = ci - oi - 1;
      for (let x = oi + 1; x < ci; x++) delims[x].canOpen = delims[x].canClose = false;
      delims.splice(oi + 1, removed);
      ci -= removed;
      if (opener.count === 0) {
        delims.splice(oi, 1);
        ci--;
      }
      if (closer.count === 0) ci++;
    }
  }

  function renderList(list) {
    let out = '';
    const open = [];
    for (let node = list.head; node; node = node.next) {
      if (node.k === 'text') out += esc(node.v);
      else if (node.k === 'html') out += node.v;
      else if (node.k === 'delim') out += esc(node.ch.repeat(node.count));
      else if (node.k === 'tag') {
        if (node.name === 'br') out += '<br>';
        else if (!node.close) {
          open.push(node.name);
          out += '<' + node.name + '>';
        } else {
          const idx = open.lastIndexOf(node.name);
          if (idx >= 0) {
            // 关掉中间没关的标签，保证嵌套正确
            for (let x = open.length - 1; x >= idx; x--) out += '</' + open[x] + '>';
            const reopen = open.slice(idx + 1);
            open.length = idx;
            for (const r of reopen) {
              open.push(r);
              out += '<' + r + '>';
            }
          } else out += esc('</' + node.name + '>');
        }
      }
    }
    for (let x = open.length - 1; x >= 0; x--) out += '</' + open[x] + '>';
    return out;
  }

  // ---------- 代码高亮（基础版） ----------

  const KW_C = new Set(
    (
      'abstract as async await auto break case catch char class const constexpr continue debugger default defer delete do ' +
      'double else enum export extends extern final finally float fn for func function go goto if impl implements import in ' +
      'include instanceof int interface internal let long loop match mod module mut namespace new of operator override ' +
      'package private protected pub public readonly ref return select self short signed sizeof static struct super switch ' +
      'template this throw throws trait try type typedef typeof union unsigned use using val var virtual void volatile when ' +
      'where while with yield chan range map string bool boolean byte'
    ).split(' ')
  );
  const KW_PY = new Set(
    (
      'and as assert async await break class continue def del elif else except finally for from global if import in is ' +
      'lambda nonlocal not or pass raise return try while with yield match case print self'
    ).split(' ')
  );
  const KW_SH = new Set(
    'if then else elif fi for while until do done case esac in function return exit export local readonly set unset echo source alias'.split(
      ' '
    )
  );
  const KW_SQL = new Set(
    (
      'select from where and or not insert into values update set delete create table alter drop index view join left right ' +
      'inner outer full cross on group by order having limit offset as distinct union all is in like between case when then ' +
      'else end primary key foreign references default exists with returning asc desc count sum avg min max if begin commit rollback'
    ).split(' ')
  );
  const LITERALS = new Set('true false null undefined nil none NaN Infinity True False None'.split(' '));

  const LANG = {
    js: 'c',
    javascript: 'c',
    jsx: 'c',
    mjs: 'c',
    cjs: 'c',
    ts: 'c',
    typescript: 'c',
    tsx: 'c',
    java: 'c',
    c: 'c',
    h: 'c',
    cpp: 'c',
    'c++': 'c',
    cs: 'c',
    csharp: 'c',
    go: 'c',
    golang: 'c',
    rust: 'c',
    rs: 'c',
    kotlin: 'c',
    kt: 'c',
    swift: 'c',
    php: 'c',
    dart: 'c',
    scala: 'c',
    json: 'json',
    jsonc: 'json',
    json5: 'json',
    py: 'py',
    python: 'py',
    rb: 'py',
    ruby: 'py',
    sh: 'sh',
    bash: 'sh',
    shell: 'sh',
    zsh: 'sh',
    console: 'sh',
    powershell: 'sh',
    ps1: 'sh',
    yaml: 'py',
    yml: 'py',
    toml: 'py',
    ini: 'py',
    dockerfile: 'sh',
    makefile: 'sh',
    sql: 'sql',
    mysql: 'sql',
    postgresql: 'sql',
    sqlite: 'sql',
    css: 'css',
    scss: 'css',
    less: 'css',
    html: 'xml',
    xml: 'xml',
    svg: 'xml',
    vue: 'xml',
    wxml: 'xml',
    diff: 'diff',
    patch: 'diff'
  };

  const TOKEN_RE = {
    c: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|(\b0[xX][\da-fA-F]+\b|\b\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([A-Za-z_$][\w$]*)/g,
    py: /(#[^\n]*)|("""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_][\w]*)/g,
    sh: /(#[^\n]*)|("(?:\\.|[^"\\])*"|'[^']*')|(\$\{?[\w@#?*!-]+\}?)|([A-Za-z_][\w-]*)/g,
    sql: /(--[^\n]*|\/\*[\s\S]*?\*\/)|('(?:''|[^'])*'|"[^"]*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w]*)/g,
    json: /("(?:\\.|[^"\\\n])*")(\s*:)?|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|\b(true|false|null)\b/g,
    css: /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(#[\da-fA-F]{3,8}\b|-?\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg|fr)?\b)|(@[\w-]+|[\w-]+(?=\s*:))/g,
    xml: /(<!--[\s\S]*?-->)|("[^"]*"|'[^']*')|(<\/?[\w:.-]+|\/?>)|([\w:.-]+(?==))/g
  };

  function wrap(cls, s) {
    return '<span class="tk-' + cls + '">' + esc(s) + '</span>';
  }

  /**
   * 基础语法高亮：注释、字符串、数字、关键字。返回已转义的 HTML。
   * @param {string} code
   * @param {string} lang
   * @returns {string}
   */
  function highlight(code, lang) {
    const fam = LANG[String(lang || '').toLowerCase()];
    if (!fam) return esc(code);
    if (fam === 'diff') {
      return code
        .split('\n')
        .map((l) => {
          if (/^\+/.test(l)) return wrap('ins', l);
          if (/^-/.test(l)) return wrap('del', l);
          if (/^@@/.test(l)) return wrap('meta', l);
          return esc(l);
        })
        .join('\n');
    }
    const re = new RegExp(TOKEN_RE[fam].source, TOKEN_RE[fam].flags);
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(code))) {
      if (m.index > last) out += esc(code.slice(last, m.index));
      const tok = m[0];
      if (fam === 'json') {
        if (m[1]) out += wrap(m[2] ? 'a' : 's', m[1]) + (m[2] ? esc(m[2]) : '');
        else if (m[3]) out += wrap('n', tok);
        else out += wrap('l', tok);
      } else if (m[1]) out += wrap('c', tok);
      else if (m[2]) out += wrap('s', tok);
      else if (m[3]) out += wrap(fam === 'xml' ? 't' : fam === 'sh' ? 'v' : 'n', tok);
      else if (m[4]) {
        let cls = '';
        if (fam === 'xml' || fam === 'css') cls = 'a';
        else if (LITERALS.has(tok)) cls = 'l';
        else if (fam === 'c' && KW_C.has(tok)) cls = 'k';
        else if (fam === 'py' && KW_PY.has(tok)) cls = 'k';
        else if (fam === 'sh' && KW_SH.has(tok)) cls = 'k';
        else if (fam === 'sql' && KW_SQL.has(tok.toLowerCase())) cls = 'k';
        out += cls ? wrap(cls, tok) : esc(tok);
      } else out += esc(tok);
      last = re.lastIndex;
      if (tok === '') re.lastIndex++;
    }
    return out + esc(code.slice(last));
  }

  // ---------- 块渲染 ----------

  const CALLOUT_TYPES = {
    note: 'info',
    info: 'info',
    abstract: 'info',
    summary: 'info',
    todo: 'info',
    tip: 'success',
    hint: 'success',
    success: 'success',
    check: 'success',
    done: 'success',
    important: 'warning',
    question: 'warning',
    help: 'warning',
    faq: 'warning',
    warning: 'warning',
    caution: 'warning',
    attention: 'warning',
    danger: 'danger',
    error: 'danger',
    bug: 'danger',
    failure: 'danger',
    fail: 'danger',
    missing: 'danger',
    example: 'neutral',
    quote: 'neutral',
    cite: 'neutral'
  };

  function headingId(ctx, text) {
    const base = slugify(text);
    const n = ctx.slugs.get(base) || 0;
    ctx.slugs.set(base, n + 1);
    return ctx.idPrefix + 'h-' + (n ? base + '-' + n : base);
  }

  function attrLine(line) {
    return line != null ? ` data-line="${line}"` : '';
  }

  function embedBlock(inner, ctx) {
    const w = parseWikiInner(inner);
    const L = ctx.labels;
    if (IMAGE_EXT.test(w.path)) return '<p class="embed-image">' + attachmentByName(w.title, w.alias, ctx) + '</p>';
    const r = ctx.opts.resolveEmbed ? ctx.opts.resolveEmbed(w.title, w.heading) : null;
    if (!r) {
      return `<div class="embed is-missing">${esc(L.embedMissing)}：${wikiHtml(inner, ctx, true)}</div>`;
    }
    if (ctx.depth >= MAX_EMBED_DEPTH || ctx.seen.has(r.id)) {
      return `<div class="embed is-loop">${esc(L.embedLoop)}：${wikiHtml(inner, ctx, true)}</div>`;
    }
    ctx.links.push({ title: w.title, heading: w.heading, exists: true });
    let md = FM.split(r.markdown).body;
    if (w.heading) md = extractSection(md, w.heading) || '';
    ctx.embedCount++;
    const seen = new Set(ctx.seen);
    seen.add(r.id);
    const sub = renderInternal(md, ctx.opts, {
      depth: ctx.depth + 1,
      seen,
      idPrefix: ctx.idPrefix + 'e' + ctx.embedCount + '-'
    });
    const head = `<a href="#" class="wikilink" data-note="${esc(r.title)}"${
      w.heading ? ` data-heading="${esc(w.heading)}"` : ''
    }>${esc(w.alias || (w.heading ? r.title + ' > ' + w.heading : r.title))}</a>`;
    return `<div class="embed" data-note="${esc(r.title)}"><div class="embed-head">${head}</div><div class="embed-body">${sub.html}</div></div>`;
  }

  function renderBlocks(blocks, ctx, tight) {
    let out = '';
    for (const b of blocks) out += renderBlock(b, ctx, tight);
    return out;
  }

  function renderBlock(b, ctx, tight) {
    switch (b.type) {
      case 'frontmatter': {
        if (ctx.opts.frontMatter === 'hide') return '';
        const { data } = FM.parseYaml(b.raw);
        const rows = Object.entries(data)
          .map(([k, v]) => {
            let val;
            if (Array.isArray(v)) {
              val =
                k === 'tags' || k === 'tag'
                  ? v
                      .map(
                        (t) =>
                          `<a href="#" class="tag" data-tag="${esc(String(t).replace(/^#/, ''))}">#${esc(String(t).replace(/^#/, ''))}</a>`
                      )
                      .join(' ')
                  : v.map((x) => esc(String(x))).join('、');
            } else val = esc(v == null ? '' : String(v));
            return `<tr><th>${esc(k)}</th><td>${val}</td></tr>`;
          })
          .join('');
        if (!rows) return '';
        return `<details class="frontmatter"${attrLine(b.line)} open><summary>${esc(
          ctx.labels.properties
        )}</summary><table>${rows}</table></details>`;
      }
      case 'heading': {
        const id = headingId(ctx, inlineToPlain(b.text));
        ctx.headings.push({ level: b.level, text: inlineToPlain(b.text), id, line: b.line });
        return `<h${b.level} id="${esc(id)}"${attrLine(b.line)}>${inline(b.text, ctx)}</h${b.level}>`;
      }
      case 'paragraph': {
        const em = /^!\[\[([^[\]\n]+)\]\]$/.exec(b.text.trim());
        if (em) return embedBlock(em[1], ctx);
        const body = inline(b.text, ctx);
        return tight ? body : `<p${attrLine(b.line)}>${body}</p>`;
      }
      case 'code': {
        const lang = b.lang || '';
        const code = ctx.opts.highlight === false ? esc(b.text) : highlight(b.text, lang);
        const L = ctx.labels;
        return (
          `<div class="code-block"${attrLine(b.line)}><div class="code-head"><span class="code-lang">${esc(lang || 'text')}</span>` +
          `<button type="button" class="code-copy" data-action="copy-code" aria-label="${esc(L.copyCode)}">${esc(L.copy)}</button></div>` +
          `<pre><code${lang ? ` class="language-${esc(lang.replace(/[^\w+#-]/g, ''))}"` : ''}>${code}</code></pre></div>`
        );
      }
      case 'hr':
        return `<hr${attrLine(b.line)}>`;
      case 'quote': {
        const inner = renderBlocks(b.children, ctx, false);
        if (b.callout) {
          const kind = CALLOUT_TYPES[b.callout.type] || 'info';
          const title = b.callout.title
            ? inline(b.callout.title, ctx)
            : esc(b.callout.type.charAt(0).toUpperCase() + b.callout.type.slice(1));
          if (b.callout.fold) {
            return `<details class="callout callout-${kind}"${attrLine(b.line)}${
              b.callout.fold === '+' ? ' open' : ''
            }><summary class="callout-title">${title}</summary><div class="callout-body">${inner}</div></details>`;
          }
          return `<div class="callout callout-${kind}"${attrLine(b.line)}><div class="callout-title">${title}</div><div class="callout-body">${inner}</div></div>`;
        }
        return `<blockquote${attrLine(b.line)}>${inner}</blockquote>`;
      }
      case 'list': {
        const tag = b.ordered ? 'ol' : 'ul';
        const hasTask = b.items.some((it) => it.task !== null);
        let out = `<${tag}${b.ordered && b.start !== 1 ? ` start="${b.start}"` : ''}${hasTask ? ' class="task-list"' : ''}${attrLine(b.line)}>`;
        for (const it of b.items) {
          const isTight = !b.loose;
          let content = '';
          for (let k = 0; k < it.children.length; k++) {
            const ch = it.children[k];
            content += renderBlock(ch, ctx, isTight && ch.type === 'paragraph');
          }
          if (it.task !== null) {
            ctx.tasks.total++;
            if (it.task) ctx.tasks.done++;
            const box =
              `<input type="checkbox" class="task-check" data-action="toggle-task" data-line="${it.line}"` +
              `${it.task ? ' checked' : ''}${ctx.opts.readonly ? ' disabled' : ''} aria-label="${esc(ctx.labels.toggleTask)}">`;
            out += `<li class="task-item${it.task ? ' is-done' : ''}"${attrLine(it.line)}>${box}<div class="task-body">${content}</div></li>`;
          } else out += `<li${attrLine(it.line)}>${content}</li>`;
        }
        return out + `</${tag}>`;
      }
      case 'table': {
        const al = (i) => (b.aligns[i] ? ` class="al-${b.aligns[i]}"` : '');
        let out = `<div class="table-wrap"${attrLine(b.line)}><table><thead><tr>`;
        b.header.forEach((h, i) => {
          out += `<th${al(i)}>${inline(h, ctx)}</th>`;
        });
        out += '</tr></thead>';
        if (b.rows.length) {
          out += '<tbody>';
          for (const r of b.rows) {
            out += '<tr>' + r.map((c, i) => `<td${al(i)}>${inline(c, ctx)}</td>`).join('') + '</tr>';
          }
          out += '</tbody>';
        }
        return out + '</table></div>';
      }
      default:
        return '';
    }
  }

  function makeLines(src) {
    return String(src || '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((t, n) => ({ t, n }));
  }

  function renderInternal(md, opts, inherit) {
    const ctx = {
      opts: opts || {},
      labels: Object.assign({}, DEFAULT_LABELS, (opts && opts.labels) || {}),
      refs: new Map(),
      footDefs: new Map(),
      footOrder: [],
      footRefCount: {},
      headings: [],
      slugs: new Map(),
      links: [],
      tags: [],
      tasks: { total: 0, done: 0 },
      idPrefix: inherit.idPrefix || '',
      depth: inherit.depth || 0,
      seen: inherit.seen || new Set(),
      embedCount: 0
    };
    const blocks = parseBlocks(makeLines(md), ctx, inherit.depth === 0);
    let html = renderBlocks(blocks, ctx, false);
    if (ctx.footOrder.length) {
      html += '<section class="footnotes"><hr><ol>';
      // 脚注内容里也可能引用新的脚注，循环到不再增加为止
      for (let idx = 0; idx < ctx.footOrder.length; idx++) {
        const key = ctx.footOrder[idx];
        const def = ctx.footDefs.get(key);
        const num = idx + 1;
        const body = renderBlocks(parseBlocks(def.lines, ctx, false), ctx, false);
        html +=
          `<li id="${esc(ctx.idPrefix + 'fn-' + num)}">${body}` +
          `<a href="#${esc(ctx.idPrefix + 'fnref-' + num)}" class="fn-back anchor-link" aria-label="${esc(ctx.labels.backToRef)}">↩</a></li>`;
      }
      html += '</ol></section>';
    }
    return {
      html,
      headings: ctx.headings,
      links: ctx.links,
      tags: ctx.tags,
      tasks: ctx.tasks,
      footnotes: ctx.footOrder.length
    };
  }

  /**
   * 渲染一篇 Markdown。
   * @param {string} md
   * @param {object} [opts]
   * @param {(title: string, path?: string) => {exists: boolean, title?: string}} [opts.resolveLink] 解析 [[笔记名]]
   * @param {(id: string) => string|null} [opts.resolveAttachment] attachment:ID → blob: URL
   * @param {(name: string) => {url: string, id?: string}|null} [opts.resolveAttachmentByName] ![[图片名]] → 附件
   * @param {(title: string, heading: string|null) => {id: string, title: string, markdown: string}|null} [opts.resolveEmbed]
   * @param {string} [opts.selfId] 当前笔记 ID（防止嵌入自己）
   * @param {string} [opts.idPrefix] 元素 id 前缀
   * @param {'show'|'hide'} [opts.frontMatter]
   * @param {boolean} [opts.highlight] 是否高亮代码，默认 true
   * @param {boolean} [opts.readonly] 任务复选框只读（导出 HTML 用）
   * @param {object} [opts.labels] 界面文字（多语言）
   * @returns {{html: string, headings: {level: number, text: string, id: string, line: number}[], links: object[], tags: string[], tasks: {total: number, done: number}, footnotes: number}}
   */
  function render(md, opts) {
    const o = opts || {};
    const seen = new Set();
    if (o.selfId) seen.add(o.selfId);
    return renderInternal(md, o, { depth: 0, seen, idPrefix: o.idPrefix || '' });
  }

  /**
   * 取出某个标题下的段落（直到下一个同级或更高级标题），找不到返回 null。
   * @param {string} md
   * @param {string} heading 标题文字或 slug
   * @returns {string|null}
   */
  function extractSection(md, heading) {
    const lines = String(md || '')
      .replace(/\r\n?/g, '\n')
      .split('\n');
    const want = String(heading || '')
      .trim()
      .toLowerCase();
    const wantSlug = slugify(heading);
    let start = -1;
    let level = 0;
    let fence = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(l);
      if (fm) {
        if (!fence) fence = fm[1][0];
        else if (fm[1][0] === fence) fence = null;
        continue;
      }
      if (fence) continue;
      const m = RE_ATX.exec(l);
      if (!m) continue;
      const lv = m[1].length;
      const text = inlineToPlain(m[2].trim().replace(/(?:^|[ \t]+)#+[ \t]*$/, ''));
      if (start < 0) {
        if (text.toLowerCase() === want || slugify(text) === wantSlug) {
          start = i;
          level = lv;
        }
      } else if (lv <= level) {
        return lines.slice(start, i).join('\n').trimEnd();
      }
    }
    return start < 0 ? null : lines.slice(start).join('\n').trimEnd();
  }

  /**
   * 切换第 lineNo 行（从 0 开始）的任务勾选状态，返回新文本；该行不是任务时原样返回。
   * @param {string} md
   * @param {number} lineNo
   * @returns {string}
   */
  function toggleTask(md, lineNo) {
    const lines = String(md || '').split('\n');
    const l = lines[lineNo];
    if (l == null) return md;
    const m = /^((?:[ \t]*>)*[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+\[)([ xX])(\])/.exec(l);
    if (!m) return md;
    lines[lineNo] = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3] + l.slice(m[0].length);
    return lines.join('\n');
  }

  /**
   * Markdown → 纯文本（搜索索引与摘要用）：去掉 front matter 与各种标记，保留文字。
   * @param {string} md
   * @returns {string}
   */
  function toPlainText(md) {
    const body = FM.split(md).body;
    const out = [];
    let fence = null;
    for (const raw of body.replace(/\r\n?/g, '\n').split('\n')) {
      const fm = /^ {0,3}(`{3,}|~{3,})/.exec(raw);
      if (fm) {
        if (!fence) fence = fm[1][0];
        else if (fm[1][0] === fence) fence = null;
        continue;
      }
      if (fence) {
        out.push(raw);
        continue;
      }
      let l = raw
        .replace(/^ {0,3}#{1,6}[ \t]+/, '')
        .replace(/^(?:[ \t]*>)+[ \t]?/, '')
        .replace(/^[ \t]*(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/, '')
        .replace(/^ {0,3}\[\^[^\]]+\]:[ \t]*/, '');
      if (RE_HR.test(l) || (l.includes('|') && RE_DELIM_ROW.test(l))) continue;
      const isRow = /^\s*\|/.test(l);
      l = inlineToPlain(l.replace(/\\\|/g, '|'));
      if (isRow) l = l.replace(/^\s*\||\|\s*$/g, '').replace(/\s*\|\s*/g, '  ');
      out.push(l);
    }
    return out.join('\n');
  }

  return {
    render,
    highlight,
    slugify,
    parseWikiInner,
    classifyUrl,
    extractSection,
    toggleTask,
    toPlainText,
    inlineToPlain,
    matchTag,
    splitRow,
    DEFAULT_LABELS,
    MAX_EMBED_DEPTH
  };
});
