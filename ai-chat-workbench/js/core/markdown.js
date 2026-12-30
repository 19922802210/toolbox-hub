/**
 * 安全的 Markdown 渲染器（自己实现，不依赖第三方库）。
 *
 * 安全策略：模型输出一律当作不可信内容。
 * - 所有文本先转义再拼进 HTML，原始 HTML 标签按文字显示，不会被浏览器解析；
 * - 只生成白名单里的标签（p、h1~h6、ul/ol/li、blockquote、pre/code、table、a、strong/em/del、hr、br、span、div、button）；
 * - 链接只允许 http / https / mailto，其他协议（javascript:、data:、vbscript:、file: 等）只显示文字；
 *   链接一律 target="_blank" rel="noopener noreferrer nofollow"；
 * - 图片不加载（防止外链图片泄露 IP、跟踪），渲染成指向原图的链接；
 * - 不生成任何 style / on* 属性，配合页面 CSP 双重保险。
 *
 * 支持：ATX 标题、段落（单个换行显示为换行）、强调 / 加粗 / 删除线、行内代码、围栏代码块（语言标签 + 复制按钮，
 * 流式输出时未闭合的代码块也能正常显示）、引用（可嵌套）、有序 / 无序 / 任务列表（可嵌套）、GFM 表格（对齐）、
 * 分隔线、链接、自动链接与裸链接、反斜杠转义。
 * 不支持：Setext 标题、缩进代码块、引用式链接、脚注、数学公式（原样显示）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./util.js'));
  else {
    const ns = (root.AIWBCore = root.AIWBCore || {});
    ns.markdown = factory(ns.util);
  }
})(typeof self !== 'undefined' ? self : this, function (util) {
  'use strict';

  const esc = util.escapeHtml;

  const FENCE_RE = /^( {0,3})(`{3,}|~{3,})[ \t]*([^`]*)$/;
  const CLOSE_FENCE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;
  const HEADING_RE = /^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/;
  const HR_RE = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
  const BQ_RE = /^ {0,3}> ?(.*)$/;
  const LIST_RE = /^( *)([-*+]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/;
  const DELIM_RE = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
  const TASK_RE = /^\[([ xX])\][ \t]+/;
  const PUNCT_RE = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/;
  // 裸链接：遇到空白、尖括号、引号或中日韩全角标点就结束
  // 占位符字符也必须排除，否则地址会把后面的占位符吞进 href
  const BARE_URL_RE = /\bhttps?:\/\/[^\s<>"'`\u3000-\u303f\uff00-\uffef\uE000\uE001]+/g;
  const PH_OPEN = '\uE000';
  const PH_CLOSE = '\uE001';
  // 防止恶意或异常的输出拖垮页面：链接文字、强调最多跨这么多个字符。
  // 不设上限时，几万个不配对的「[」或「*」会让解析退化成平方级（流式输出时每帧都要重新渲染）。
  const MAX_LINK_TEXT = 1000;
  const MAX_EMPHASIS = 1000;

  const DEFAULT_LABELS = { copy: 'Copy', copyCode: 'Copy code', image: 'Image', text: 'text' };

  function isBlank(line) {
    return !line || /^[ \t]*$/.test(line);
  }

  function indentOf(line) {
    const m = /^ */.exec(line);
    return m ? m[0].length : 0;
  }

  function stripIndent(line, n) {
    let i = 0;
    while (i < n && line[i] === ' ') i++;
    return line.slice(i);
  }

  /**
   * 链接地址白名单检查。去掉控制字符和空白后，只放行 http(s):// 与 mailto:。
   * @param {string} raw
   * @returns {string|null} 安全的地址；不安全时返回 null
   */
  function sanitizeUrl(raw) {
    // eslint-disable-next-line no-control-regex -- 故意匹配控制字符：浏览器解析地址时会忽略它们，常被用来绕过协议检查
    const url = String(raw == null ? '' : raw).replace(/[\u0000-\u001f\u007f\s]+/g, '');
    if (!/^(?:https?:\/\/[^/]|mailto:[^\s])/i.test(url)) return null;
    return url;
  }

  function linkHtml(url, innerHtml, title, extraClass) {
    return (
      '<a href="' +
      esc(url) +
      '"' +
      (title ? ' title="' + esc(title) + '"' : '') +
      (extraClass ? ' class="' + extraClass + '"' : '') +
      ' target="_blank" rel="noopener noreferrer nofollow">' +
      innerHtml +
      '</a>'
    );
  }

  /** 解析 [文字](地址 "标题") 里括号部分，返回 {url, title, end}；格式不对返回 null */
  function parseLinkTarget(s, start) {
    let i = start;
    if (s[i] !== '(') return null;
    i++;
    while (s[i] === ' ') i++;
    let url;
    if (s[i] === '<') {
      const close = s.indexOf('>', i + 1);
      if (close === -1) return null;
      url = s.slice(i + 1, close);
      i = close + 1;
    } else {
      let depth = 0;
      const begin = i;
      while (i < s.length) {
        const ch = s[i];
        if (ch === '\\' && i + 1 < s.length) {
          i += 2;
          continue;
        }
        if (/\s/.test(ch)) break;
        if (ch === '(') depth++;
        else if (ch === ')') {
          if (depth === 0) break;
          depth--;
        }
        i++;
      }
      url = s.slice(begin, i);
    }
    while (s[i] === ' ') i++;
    let title = '';
    if (s[i] === '"' || s[i] === "'" || s[i] === '(') {
      const closeCh = s[i] === '(' ? ')' : s[i];
      const close = s.indexOf(closeCh, i + 1);
      if (close === -1) return null;
      title = s.slice(i + 1, close);
      i = close + 1;
      while (s[i] === ' ') i++;
    }
    if (s[i] !== ')') return null;
    return { url: url.replace(/\\(.)/g, '$1'), title, end: i + 1 };
  }

  /** 找到与 s[start] 处 '[' 配对的 ']'，跳过转义字符和行内代码；超过 MAX_LINK_TEXT 个字符还没配对就不算链接 */
  function findCloseBracket(s, start) {
    let depth = 0;
    const end = Math.min(s.length, start + MAX_LINK_TEXT + 1);
    for (let i = start; i < end; i++) {
      const ch = s[i];
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === '`') {
        const run = /^`+/.exec(s.slice(i))[0];
        const close = s.indexOf(run, i + run.length);
        if (close !== -1) i = close + run.length - 1;
        continue;
      }
      if (ch === '[') depth++;
      else if (ch === ']') {
        depth--;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  // 强调的内容长度有上限（MAX_EMPHASIS），见上面的说明
  const EM = '{0,' + MAX_EMPHASIS + '}?';
  const EMPHASIS_RULES = [
    [new RegExp('\\*\\*\\*(?=\\S)([\\s\\S]' + EM + '\\S)\\*\\*\\*', 'g'), '<strong><em>$1</em></strong>'],
    [new RegExp('\\*\\*(?=\\S)([\\s\\S]' + EM + '\\S)\\*\\*', 'g'), '<strong>$1</strong>'],
    [new RegExp('(^|[^\\w])__(?=\\S)([\\s\\S]' + EM + '\\S)__(?!\\w)', 'g'), '$1<strong>$2</strong>'],
    [new RegExp('(^|[^*\\w])\\*(?=[^\\s*])([\\s\\S]' + EM + '[^\\s*])\\*(?![*\\w])', 'g'), '$1<em>$2</em>'],
    [new RegExp('(^|[^\\w])_(?=[^\\s_])([\\s\\S]' + EM + '[^\\s_])_(?!\\w)', 'g'), '$1<em>$2</em>'],
    [new RegExp('~~(?=\\S)([\\s\\S]' + EM + '\\S)~~', 'g'), '<del>$1</del>']
  ];

  /** 强调：在已转义的文本上替换（* _ ~ 不受转义影响，替换只插入我们自己的标签） */
  function applyEmphasis(s) {
    return EMPHASIS_RULES.reduce((out, [re, rep]) => out.replace(re, rep), s);
  }

  /**
   * 行内渲染。先把代码段、链接等「不能再被改动」的片段换成占位符，
   * 再转义剩余文字、处理强调，最后还原占位符。占位符用私用区字符，输入里的同类字符会先被删掉。
   * @param {string} text
   * @param {object} ctx
   * @param {boolean} [noLinks] 链接文字内部不再识别链接
   * @returns {string} HTML
   */
  function renderInline(text, ctx, noLinks) {
    const store = [];
    const hold = (html) => PH_OPEN + (store.push(html) - 1) + PH_CLOSE;
    const s = String(text == null ? '' : text).replace(/[\uE000\uE001]/g, '');
    let out = '';
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\\' && i + 1 < s.length && PUNCT_RE.test(s[i + 1])) {
        out += hold(esc(s[i + 1]));
        i += 2;
        continue;
      }
      if (ch === '`') {
        const run = /^`+/.exec(s.slice(i))[0];
        const close = s.indexOf(run, i + run.length);
        // 必须是长度完全相同的一串反引号才算闭合
        if (close !== -1 && s[close + run.length] !== '`') {
          let code = s.slice(i + run.length, close).replace(/\n/g, ' ');
          if (/^ .*[^ ].* $/.test(code)) code = code.slice(1, -1);
          out += hold('<code>' + esc(code) + '</code>');
          i = close + run.length;
          continue;
        }
        out += hold(esc(run));
        i += run.length;
        continue;
      }
      if (!noLinks && ch === '<') {
        const m = /^<((?:https?:\/\/|mailto:)[^\s<>]+)>/i.exec(s.slice(i));
        if (m) {
          const url = sanitizeUrl(m[1]);
          out += url ? hold(linkHtml(url, esc(m[1]))) : hold(esc(m[0]));
          i += m[0].length;
          continue;
        }
      }
      if (!noLinks && (ch === '[' || (ch === '!' && s[i + 1] === '['))) {
        const isImage = ch === '!';
        const open = isImage ? i + 1 : i;
        const close = findCloseBracket(s, open);
        if (close !== -1 && s[close + 1] === '(') {
          const target = parseLinkTarget(s, close + 1);
          if (target) {
            const label = s.slice(open + 1, close);
            const url = sanitizeUrl(target.url);
            if (isImage) {
              const alt = label.trim() || ctx.labels.image;
              const inner = '<span class="md-img-icon" aria-hidden="true">▣</span>' + esc(alt);
              out += url ? hold(linkHtml(url, inner, target.title, 'md-img-link')) : hold(esc(alt));
            } else {
              const inner = renderInline(label, ctx, true);
              out += url ? hold(linkHtml(url, inner, target.title)) : hold(inner);
            }
            i = target.end;
            continue;
          }
        }
      }
      out += ch;
      i++;
    }
    if (!noLinks) {
      out = out.replace(BARE_URL_RE, (m) => {
        // 结尾的标点通常不是地址的一部分；右括号只有在不配对时才去掉
        let url = m;
        let tail = '';
        while (/[.,;:!?'"\]}>]$/.test(url) || (url.endsWith(')') && count(url, '(') < count(url, ')'))) {
          tail = url.slice(-1) + tail;
          url = url.slice(0, -1);
        }
        const safe = sanitizeUrl(url);
        return (safe ? hold(linkHtml(safe, esc(url))) : url) + tail;
      });
    }
    out = applyEmphasis(esc(out));
    out = out.replace(/[ \t]*\n/g, '<br>');
    // 占位符可能嵌套（链接文字里的代码段），循环还原
    let prev;
    do {
      prev = out;
      out = out.replace(/\uE000(\d+)\uE001/g, (m, n) => store[Number(n)]);
    } while (out !== prev && out.indexOf(PH_OPEN) !== -1);
    return out;
  }

  function count(s, ch) {
    return s.split(ch).length - 1;
  }

  function renderCode(code, info, ctx) {
    const lang = String(info || '')
      .trim()
      .split(/\s+/)[0]
      .toLowerCase()
      .replace(/[^a-z0-9_+#.-]/g, '')
      .slice(0, 24);
    const head =
      '<div class="md-code-head"><span class="md-code-lang">' +
      esc(lang || ctx.labels.text) +
      '</span>' +
      (ctx.copyButton
        ? '<button type="button" class="md-code-copy" data-action="copy-code" aria-label="' +
          esc(ctx.labels.copyCode) +
          '">' +
          (ctx.copyIcon || '') +
          '<span>' +
          esc(ctx.labels.copy) +
          '</span></button>'
        : '') +
      '</div>';
    return (
      '<div class="md-code">' +
      head +
      '<pre><code' +
      (lang ? ' class="language-' + esc(lang) + '"' : '') +
      '>' +
      esc(code) +
      '</code></pre></div>'
    );
  }

  /** 按未转义、不在行内代码里的 | 拆分表格行 */
  function splitRow(line) {
    let s = line.trim();
    if (s.startsWith('|')) s = s.slice(1);
    if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
    const cells = [];
    let cur = '';
    let codeRun = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\\' && s[i + 1] === '|') {
        // 行内代码里的 \| 直接变成 |；代码外保留转义，交给行内渲染处理
        cur += codeRun ? '|' : '\\|';
        i++;
        continue;
      }
      if (ch === '`') {
        const run = /^`+/.exec(s.slice(i))[0].length;
        if (!codeRun) codeRun = run;
        else if (codeRun === run) codeRun = 0;
        cur += s.slice(i, i + run);
        i += run - 1;
        continue;
      }
      if (ch === '|' && !codeRun) {
        cells.push(cur.trim());
        cur = '';
        continue;
      }
      cur += ch;
    }
    cells.push(cur.trim());
    return cells;
  }

  function isTableStart(lines, i) {
    const head = lines[i];
    const delim = lines[i + 1];
    if (!head || delim === undefined || head.indexOf('|') === -1 || !DELIM_RE.test(delim)) return false;
    if (delim.indexOf('|') === -1 && splitRow(head).length > 1) return false;
    return splitRow(head).length === splitRow(delim).length;
  }

  function renderTable(lines, start, ctx) {
    const header = splitRow(lines[start]);
    const aligns = splitRow(lines[start + 1]).map((c) => {
      const left = c.startsWith(':');
      const right = c.endsWith(':');
      if (left && right) return 'al-c';
      if (right) return 'al-r';
      if (left) return 'al-l';
      return '';
    });
    const cell = (tag, text, idx) =>
      '<' +
      tag +
      (aligns[idx] ? ' class="' + aligns[idx] + '"' : '') +
      '>' +
      renderInline(text, ctx) +
      '</' +
      tag +
      '>';
    let html = '<div class="md-table-wrap"><table><thead><tr>';
    header.forEach((h, idx) => (html += cell('th', h, idx)));
    html += '</tr></thead>';
    let i = start + 2;
    const rows = [];
    while (i < lines.length && !isBlank(lines[i]) && lines[i].indexOf('|') !== -1) {
      rows.push(splitRow(lines[i]));
      i++;
    }
    if (rows.length) {
      html += '<tbody>';
      rows.forEach((r) => {
        html += '<tr>';
        for (let c = 0; c < header.length; c++) html += cell('td', r[c] || '', c);
        html += '</tr>';
      });
      html += '</tbody>';
    }
    html += '</table></div>';
    return { html, next: i };
  }

  function listMarker(line) {
    if (HR_RE.test(line)) return null;
    const m = LIST_RE.exec(line);
    if (!m) return null;
    // 「-」后面必须有空格或直接换行，否则可能是「-1」这类文字
    if (m[3] === undefined && m[4] === undefined && line.trim() !== m[2]) return null;
    const ordered = /\d/.test(m[2][0]);
    return {
      indent: m[1].length,
      marker: m[2],
      ordered,
      delim: ordered ? m[2].slice(-1) : '-',
      num: ordered ? parseInt(m[2], 10) : 1,
      spaces: m[3] ? m[3].length : 1,
      content: m[4] || ''
    };
  }

  /** 这一行会不会开始一个新的块（用于结束段落、判断懒续行） */
  function startsBlock(lines, i) {
    const line = lines[i];
    if (FENCE_RE.test(line) || HR_RE.test(line) || BQ_RE.test(line)) return true;
    const h = HEADING_RE.exec(line);
    if (h) return true;
    const li = listMarker(line);
    if (li && li.content.trim() && (!li.ordered || li.num === 1)) return true;
    return isTableStart(lines, i);
  }

  function parseList(lines, start, ctx) {
    const first = listMarker(lines[start]);
    const base = first.indent;
    const items = [];
    let cur = null;
    let i = start;
    let lastBlank = false;
    let loose = false;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        if (cur) cur.lines.push('');
        lastBlank = true;
        i++;
        continue;
      }
      const ind = indentOf(line);
      const m = listMarker(line);
      if (m && ind <= base + 1 && m.ordered === first.ordered && m.delim === first.delim) {
        if (cur && lastBlank) loose = true;
        cur = {
          lines: [m.content],
          contentIndent: ind + m.marker.length + (m.spaces > 4 ? 1 : m.spaces)
        };
        items.push(cur);
        lastBlank = false;
        i++;
        continue;
      }
      if (cur && ind > base) {
        if (lastBlank && cur.lines.some((l) => l.trim())) cur.blankInside = true;
        cur.lines.push(stripIndent(line, Math.min(ind, cur.contentIndent)));
        lastBlank = false;
        i++;
        continue;
      }
      if (cur && !lastBlank && !startsBlock(lines, i)) {
        cur.lines.push(line.trim());
        i++;
        continue;
      }
      break;
    }
    items.forEach((it) => {
      while (it.lines.length && isBlank(it.lines[it.lines.length - 1])) it.lines.pop();
      if (it.blankInside) loose = true;
    });
    const tag = first.ordered ? 'ol' : 'ul';
    let html = '<' + tag + (first.ordered && first.num !== 1 ? ' start="' + first.num + '"' : '') + '>';
    items.forEach((it) => {
      const task = TASK_RE.exec(it.lines[0] || '');
      let prefix = '';
      let cls = '';
      if (task) {
        it.lines[0] = it.lines[0].slice(task[0].length);
        const done = task[1] !== ' ';
        prefix =
          '<span class="md-task' + (done ? ' is-done' : '') + '" aria-hidden="true">' + (done ? '☑' : '☐') + '</span> ';
        cls = ' class="md-task-item"';
      }
      html += '<li' + cls + '>' + prefix + parseBlocks(it.lines, ctx, !loose) + '</li>';
    });
    html += '</' + tag + '>';
    return { html, next: i };
  }

  /**
   * 块级解析。
   * @param {string[]} lines
   * @param {object} ctx
   * @param {boolean} tight 紧凑列表项里的段落不包 <p>
   * @returns {string}
   */
  function parseBlocks(lines, ctx, tight) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        i++;
        continue;
      }
      let m = FENCE_RE.exec(line);
      if (m) {
        const indent = m[1].length;
        const fence = m[2];
        const body = [];
        i++;
        while (i < lines.length) {
          const c = CLOSE_FENCE_RE.exec(lines[i]);
          if (c && c[1][0] === fence[0] && c[1].length >= fence.length) {
            i++;
            break;
          }
          body.push(stripIndent(lines[i], indent));
          i++;
        }
        out.push(renderCode(body.join('\n'), m[3], ctx));
        continue;
      }
      m = HEADING_RE.exec(line);
      if (m) {
        const level = m[1].length;
        const text = String(m[2] || '')
          .replace(/[ \t]+#+[ \t]*$/, '')
          .replace(/^#+[ \t]*$/, '')
          .trim();
        out.push('<h' + level + '>' + renderInline(text, ctx) + '</h' + level + '>');
        i++;
        continue;
      }
      if (HR_RE.test(line)) {
        out.push('<hr>');
        i++;
        continue;
      }
      if (BQ_RE.test(line)) {
        const inner = [];
        while (i < lines.length) {
          const q = BQ_RE.exec(lines[i]);
          if (q) inner.push(q[1]);
          else if (!isBlank(lines[i]) && inner.length && !isBlank(inner[inner.length - 1]) && !startsBlock(lines, i))
            inner.push(lines[i]);
          else break;
          i++;
        }
        out.push('<blockquote>' + parseBlocks(inner, ctx, false) + '</blockquote>');
        continue;
      }
      if (isTableStart(lines, i)) {
        const t = renderTable(lines, i, ctx);
        out.push(t.html);
        i = t.next;
        continue;
      }
      if (listMarker(line)) {
        const l = parseList(lines, i, ctx);
        out.push(l.html);
        i = l.next;
        continue;
      }
      const para = [line.trim()];
      i++;
      while (i < lines.length && !isBlank(lines[i]) && !startsBlock(lines, i)) {
        para.push(lines[i].trim());
        i++;
      }
      const html = renderInline(para.join('\n'), ctx);
      out.push(tight ? html : '<p>' + html + '</p>');
    }
    return out.join(tight ? '' : '\n');
  }

  /**
   * 渲染 Markdown 为安全的 HTML 字符串。
   * @param {string} src Markdown 原文（可以是流式输出到一半的内容）
   * @param {object} [options]
   * @param {object} [options.labels] 界面文字 {copy, copyCode, image, text}
   * @param {boolean} [options.copyButton=true] 代码块是否带复制按钮（导出的 HTML 不带）
   * @param {string} [options.copyIcon] 复制按钮里的图标 SVG（受信任的内置图标）
   * @returns {string}
   */
  function render(src, options) {
    const o = options || {};
    const ctx = {
      labels: Object.assign({}, DEFAULT_LABELS, o.labels || {}),
      copyButton: o.copyButton !== false,
      copyIcon: o.copyIcon || ''
    };
    const text = String(src == null ? '' : src)
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, '    ')
      .replace(/[\uE000\uE001]/g, '');
    return parseBlocks(text.split('\n'), ctx, false);
  }

  return {
    render,
    renderInline: (t, o) => renderInline(t, { labels: Object.assign({}, DEFAULT_LABELS, o) }),
    sanitizeUrl
  };
});
