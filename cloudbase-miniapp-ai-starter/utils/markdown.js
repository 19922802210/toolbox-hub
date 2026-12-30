// 简版 Markdown 解析（纯函数）
// shortcut: 不支持嵌套块和图片，需要时换成成熟解析器

const INLINE = /(`[^`]+`)|(\*\*[^*]+?\*\*)|(\*[^*\s][^*]*?\*)|(\[[^\]]+\]\([^)\s]+\))/g;

function parseInline(str) {
  const s = String(str || '');
  const out = [];
  let last = 0;
  s.replace(INLINE, (m, code, bold, italic, link, at) => {
    if (at > last) out.push({ t: 'text', text: s.slice(last, at) });
    if (code) out.push({ t: 'code', text: code.slice(1, -1) });
    else if (bold) out.push({ t: 'b', text: bold.slice(2, -2) });
    else if (italic) out.push({ t: 'i', text: italic.slice(1, -1) });
    else {
      const parts = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(link);
      out.push({ t: 'link', text: parts[1], url: parts[2] });
    }
    last = at + m.length;
    return m;
  });
  if (last < s.length) out.push({ t: 'text', text: s.slice(last) });
  return out;
}

const splitRow = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((x) => x.trim());
const isSep = (line) =>
  !!line && line.includes('-') && line.includes('|') && splitRow(line).every((c) => /^:?-+:?$/.test(c));
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const HR = /^\s*([-*_])\s*(\1\s*){2,}$/;
const FENCE = /^\s*```\s*([\w+#.-]*)/;

function parse(src, opts = {}) {
  if (!src) return [];
  const lines = String(src).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let i = 0;
  const startsBlock = (l, next) =>
    !l.trim() ||
    FENCE.test(l) ||
    HEADING.test(l) ||
    HR.test(l) ||
    LIST.test(l) ||
    /^\s*>/.test(l) ||
    (l.includes('|') && isSep(next));

  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) {
      i++;
      continue;
    }
    if ((m = FENCE.exec(line))) {
      const body = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) body.push(lines[i++]);
      const closed = i < lines.length;
      i++;
      blocks.push({ type: 'code', lang: m[1], text: body.join('\n'), open: !closed && !!opts.streaming });
    } else if ((m = HEADING.exec(line))) {
      blocks.push({ type: 'heading', level: Math.min(m[1].length, 4), inline: parseInline(m[2]) });
      i++;
    } else if (HR.test(line)) {
      blocks.push({ type: 'hr' });
      i++;
    } else if (line.includes('|') && isSep(lines[i + 1])) {
      const head = splitRow(line);
      const align = splitRow(lines[i + 1]).map((c) =>
        c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left'
      );
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        const cells = splitRow(lines[i++]);
        rows.push(head.map((_, k) => parseInline(cells[k] || '')));
      }
      blocks.push({ type: 'table', align, head: head.map(parseInline), rows });
    } else if ((m = LIST.exec(line))) {
      const ordered = /\d/.test(m[2]);
      const items = [];
      let num = ordered ? parseInt(m[2], 10) : 1;
      while (i < lines.length && (m = LIST.exec(lines[i]))) {
        if (m[1].length >= 2 && items.length) {
          const parent = items[items.length - 1];
          parent.children.push({ inline: parseInline(m[3]), index: parent.children.length + 1 });
        } else {
          if (/\d/.test(m[2]) !== ordered) break;
          items.push({ inline: parseInline(m[3]), index: num++, children: [] });
        }
        i++;
      }
      blocks.push({ type: 'list', ordered, items });
    } else if (/^\s*>/.test(line)) {
      const body = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) body.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push({ type: 'quote', inline: parseInline(body.join('\n')) });
    } else {
      const body = [line];
      i++;
      while (i < lines.length && !startsBlock(lines[i], lines[i + 1])) body.push(lines[i++]);
      blocks.push({ type: 'paragraph', inline: parseInline(body.join('\n')) });
    }
  }
  return blocks;
}

module.exports = { parse, parseInline };
