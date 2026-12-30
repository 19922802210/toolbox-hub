/**
 * YAML front matter：识别、解析（够用的子集）与最小改写。
 *
 * front matter 原样保留在笔记正文里（导出时零改动，不锁定格式），
 * 这里只负责读出 title / tags / created 等字段，以及在重命名时改写 title 行。
 * 支持的 YAML 子集：顶层 `key: value`、引号字符串、行内数组 [a, b]、块列表（- a）、
 * `|` / `>` 多行文本；更深的嵌套结构按原文保留为字符串。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kb-util.js'));
  else root.KBFrontMatter = factory(root.KBUtil);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  const OPEN_RE = /^---[ \t]*(?:\r?\n|$)/;
  const CLOSE_RE = /^(?:---|\.\.\.)[ \t]*$/;

  /**
   * 拆出 front matter。
   * @param {string} md
   * @returns {{has: boolean, raw: string, end: number, body: string, lineCount: number, closeLine?: string}}
   *   raw 为两条分隔线之间的 YAML 文本；end 为正文开始处的字符偏移；lineCount 为 front matter 占用的行数。
   */
  function split(md) {
    const text = String(md || '');
    if (!OPEN_RE.test(text)) return { has: false, raw: '', end: 0, body: text, lineCount: 0 };
    const lines = text.split('\n');
    for (let i = 1; i < lines.length; i++) {
      if (CLOSE_RE.test(lines[i].replace(/\r$/, ''))) {
        const raw = lines.slice(1, i).join('\n').replace(/\r/g, '');
        let end = 0;
        for (let k = 0; k <= i; k++) end += lines[k].length + 1;
        end = Math.min(end, text.length);
        const closeLine = lines[i].replace(/\r$/, '');
        return { has: true, raw, end, body: text.slice(end), lineCount: i + 1, closeLine };
      }
    }
    return { has: false, raw: '', end: 0, body: text, lineCount: 0 };
  }

  function unquote(s) {
    const t = s.trim();
    if (t.length >= 2 && t[0] === '"' && t[t.length - 1] === '"') {
      return t
        .slice(1, -1)
        .replace(/\\(["\\/nrt])/g, (m, c) => ({ n: '\n', r: '\r', t: '\t' })[c] || c)
        .replace(/\\u([0-9a-fA-F]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
    }
    if (t.length >= 2 && t[0] === "'" && t[t.length - 1] === "'") return t.slice(1, -1).replace(/''/g, "'");
    return null;
  }

  // 去掉行尾注释（引号外的 " #"）
  function stripComment(s) {
    let q = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        if (c === q) q = '';
      } else if (c === '"' || c === "'") q = c;
      else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i).trimEnd();
    }
    return s;
  }

  function scalar(raw, keepHash) {
    const s = (keepHash ? raw : stripComment(raw)).trim();
    const q = unquote(s);
    if (q !== null) return q;
    if (s === '' || s === '~' || s === 'null' || s === 'Null' || s === 'NULL') return null;
    if (/^(true|True|TRUE)$/.test(s)) return true;
    if (/^(false|False|FALSE)$/.test(s)) return false;
    if (/^[-+]?\d+(\.\d+)?$/.test(s) && s.length < 16) return Number(s);
    return s;
  }

  // 行内数组 [a, "b, c", 'd']
  function inlineList(raw) {
    const s = raw.trim().slice(1, -1);
    const out = [];
    let cur = '';
    let q = '';
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        cur += c;
        if (c === q) q = '';
      } else if (c === '"' || c === "'") {
        q = c;
        cur += c;
      } else if (c === ',') {
        out.push(cur);
        cur = '';
      } else cur += c;
    }
    if (cur.trim() !== '' || out.length) out.push(cur);
    // 行内数组里的 #标签 不当注释（Obsidian 用户常这样写）
    return out.map((v) => scalar(v, true)).filter((v) => v !== null && v !== '');
  }

  /**
   * 解析 YAML 子集。
   * @param {string} raw
   * @returns {{data: Object<string, *>, errors: string[]}}
   */
  function parseYaml(raw) {
    const data = {};
    const errors = [];
    const lines = String(raw || '')
      .replace(/\r/g, '')
      .split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim() || /^\s*#/.test(line)) {
        i++;
        continue;
      }
      if (/^\s/.test(line)) {
        errors.push('第 ' + (i + 1) + ' 行缩进不正确');
        i++;
        continue;
      }
      const m = /^("[^"]*"|'[^']*'|[^:#][^:]*?)\s*:(?:\s+(.*)|\s*)$/.exec(line);
      if (!m) {
        errors.push('第 ' + (i + 1) + ' 行无法识别');
        i++;
        continue;
      }
      const key = unquote(m[1]) !== null ? unquote(m[1]) : m[1].trim();
      const rest = m[2] == null ? '' : m[2];
      i++;
      // 收集缩进的子行
      const children = [];
      while (i < lines.length && (lines[i].trim() === '' || /^\s+/.test(lines[i]) || /^-\s/.test(lines[i]))) {
        if (/^-\s/.test(lines[i]) && rest.trim() !== '') break;
        children.push(lines[i]);
        i++;
      }
      while (children.length && children[children.length - 1].trim() === '') children.pop();
      const r = stripComment(rest).trim();
      if (/^[|>][+-]?$/.test(r)) {
        const indent = Math.min(...children.filter((c) => c.trim()).map((c) => c.match(/^\s*/)[0].length), 99);
        const body = children.map((c) => c.slice(Math.min(indent, c.length)));
        data[key] = r[0] === '|' ? body.join('\n') : body.join(' ').replace(/\s+/g, ' ').trim();
      } else if (rest.trim().startsWith('[') && rest.trim().endsWith(']')) {
        data[key] = inlineList(rest.trim());
      } else if (r.startsWith('[') && r.endsWith(']')) {
        data[key] = inlineList(r);
      } else if (r === '' && children.length) {
        const items = children.filter((c) => c.trim());
        if (items.every((c) => /^\s*-(\s|$)/.test(c))) {
          data[key] = items.map((c) => scalar(c.replace(/^\s*-\s?/, ''))).filter((v) => v !== null && v !== '');
        } else {
          data[key] = children.join('\n'); // 嵌套映射：按原文保留
        }
      } else {
        data[key] = scalar(rest);
      }
    }
    return { data, errors };
  }

  /** 取 tags（兼容 tags / tag，数组或逗号、空格分隔的字符串），去掉开头的 #。 */
  function getTags(data) {
    if (!data) return [];
    const v = data.tags != null ? data.tags : data.tag;
    let list = [];
    if (Array.isArray(v)) list = v;
    else if (typeof v === 'string') list = v.split(/[,，\s]+/);
    else if (v != null) list = [String(v)];
    const out = [];
    const seen = new Set();
    for (const t of list) {
      const s = String(t == null ? '' : t)
        .trim()
        .replace(/^#+/, '');
      if (!s) continue;
      const k = s.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(s);
      }
    }
    return out;
  }

  /**
   * 读出整篇笔记的 front matter 信息。
   * @param {string} md
   * @returns {{has: boolean, data: object, title: string|null, tags: string[], created: number|null, errors: string[], end: number, lineCount: number}}
   */
  function read(md) {
    const s = split(md);
    if (!s.has) return { has: false, data: {}, title: null, tags: [], created: null, errors: [], end: 0, lineCount: 0 };
    const { data, errors } = parseYaml(s.raw);
    const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null;
    const created = U.parseDate(data.created != null ? data.created : data.date);
    return { has: true, data, title, tags: getTags(data), created, errors, end: s.end, lineCount: s.lineCount };
  }

  /** 需要加引号的 YAML 标量。 */
  function quoteIfNeeded(v) {
    const s = String(v);
    // 日期 / 日期时间按 YAML 习惯不加引号（Obsidian 等工具会识别为日期属性）
    if (/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?$/.test(s)) return s;
    if (
      s === '' ||
      /^[\s]|[\s]$/.test(s) ||
      /[:#[\]{},&*!|>'"%@`]/.test(s) ||
      /^[-?]/.test(s) ||
      /^(true|false|null|yes|no|on|off|~)$/i.test(s) ||
      /^[-+]?\d/.test(s)
    ) {
      return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n') + '"';
    }
    return s;
  }

  /**
   * 生成 front matter 文本（含两条分隔线和结尾换行）。
   * @param {Object<string, *>} data 值可以是字符串、数字、布尔或字符串数组
   * @returns {string}
   */
  function build(data) {
    const lines = ['---'];
    for (const [k, v] of Object.entries(data || {})) {
      if (v == null) continue;
      if (Array.isArray(v)) {
        if (!v.length) continue;
        lines.push(k + ':');
        for (const item of v) lines.push('  - ' + quoteIfNeeded(item));
      } else if (typeof v === 'number' || typeof v === 'boolean') lines.push(k + ': ' + v);
      else lines.push(k + ': ' + quoteIfNeeded(v));
    }
    lines.push('---');
    return lines.join('\n') + '\n';
  }

  /**
   * 改写已有 front matter 里某个顶层单行字段；字段不存在时追加在末尾。没有 front matter 时原样返回。
   * @param {string} md
   * @param {string} key
   * @param {string} value
   * @returns {string}
   */
  function setField(md, key, value) {
    const text = String(md || '');
    const s = split(text);
    if (!s.has) return text;
    const lines = s.raw.split('\n');
    const re = new RegExp('^' + U.escapeRegExp(key) + '\\s*:');
    const idx = lines.findIndex((l) => re.test(l));
    const newLine = key + ': ' + quoteIfNeeded(value);
    if (idx >= 0) {
      // 去掉原字段可能带的多行子项
      let j = idx + 1;
      while (j < lines.length && /^\s+\S/.test(lines[j])) j++;
      lines.splice(idx, j - idx, newLine);
    } else lines.push(newLine);
    const nl = text[s.end - 1] === '\n' ? '\n' : '';
    return '---\n' + lines.join('\n') + '\n' + s.closeLine + nl + s.body;
  }

  return { split, parseYaml, getTags, read, build, setField, quoteIfNeeded };
});
