/**
 * 导入导出的纯逻辑：导入计划（文件夹结构、front matter、同名处理、图片附件改写）、
 * 导出计划（文件路径、附件相对路径、front matter）、单篇 HTML 文档。
 * 读写文件、IndexedDB 由界面层完成。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(
      require('./kb-util.js'),
      require('./kb-frontmatter.js'),
      require('./kb-markdown.js'),
      require('./kb-links.js'),
      require('./kb-notes.js')
    );
  } else root.KBIO = factory(root.KBUtil, root.KBFrontMatter, root.KBMarkdown, root.KBLinks, root.KBNotes);
})(typeof self !== 'undefined' ? self : this, function (U, FM, MD, LK, NT) {
  'use strict';

  const MD_EXT = /\.(md|markdown|mdown|mkd|txt)$/i;
  const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;
  const IMG_TYPES = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    avif: 'image/avif'
  };

  function segments(p) {
    return String(p || '')
      .replace(/\\/g, '/')
      .split('/')
      .filter((s) => s && s !== '.');
  }

  /** 隐藏目录（.obsidian、.git、.trash）和 macOS 压缩包残留一律忽略。 */
  function isHiddenPath(p) {
    return segments(p).some((s) => s.startsWith('.') || s === '__MACOSX' || s === 'node_modules');
  }

  function dirOf(p) {
    const s = segments(p);
    s.pop();
    return s.join('/');
  }

  /** 解析相对路径（处理 ./ ../ 和 %20），返回从导入根开始的路径；越界返回 null。 */
  function resolveRelative(baseDir, rel) {
    let r = String(rel || '').trim();
    if (r.startsWith('<') && r.endsWith('>')) r = r.slice(1, -1);
    r = r.split('#')[0].split('?')[0];
    try {
      r = decodeURIComponent(r);
    } catch (e) {
      // 保留原文
    }
    const out = r.startsWith('/') ? [] : segments(baseDir);
    for (const s of r.replace(/\\/g, '/').split('/')) {
      if (!s || s === '.') continue;
      if (s === '..') {
        if (!out.length) return null;
        out.pop();
      } else out.push(s);
    }
    return out.join('/');
  }

  function mimeOf(name) {
    const m = /\.([a-z0-9]+)$/i.exec(name || '');
    return (m && IMG_TYPES[m[1].toLowerCase()]) || 'application/octet-stream';
  }

  const IMG_LINK_RE = /(!\[[^\]\n]*\]\()(<[^>\n]+>|[^)\s]+)((?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\))/g;

  /**
   * 在代码以外的位置，把图片地址按 mapper 改写（mapper 返回 null 表示不改）。
   * @param {string} body
   * @param {(dest: string) => string|null} mapper
   */
  function rewriteImageDests(body, mapper) {
    const masked = LK.maskCode(body);
    const reps = [];
    IMG_LINK_RE.lastIndex = 0;
    let m;
    while ((m = IMG_LINK_RE.exec(masked))) {
      const dest = body.slice(m.index + m[1].length, m.index + m[1].length + m[2].length);
      const next = mapper(dest);
      if (next != null && next !== dest) reps.push([m.index + m[1].length, m[2].length, next]);
    }
    let out = body;
    for (let i = reps.length - 1; i >= 0; i--) {
      const [at, len, val] = reps[i];
      out = out.slice(0, at) + val + out.slice(at + len);
    }
    return out;
  }

  /** 所有文件路径是否共享同一个顶层文件夹（选择文件夹导入时，浏览器会带上所选文件夹名）。 */
  function commonRoot(paths) {
    let rootName = null;
    for (const p of paths) {
      const s = segments(p);
      if (s.length < 2) return '';
      if (rootName === null) rootName = s[0];
      else if (s[0] !== rootName) return '';
    }
    return rootName || '';
  }

  /**
   * 生成导入计划。
   * @param {object} input
   * @param {{path: string, text: string, lastModified?: number}[]} input.files Markdown 文件
   * @param {{path: string, size?: number, type?: string}[]} [input.images] 一起选中的图片文件
   * @param {Map<string, {id: string, title: string}>} input.existing 现有笔记：标题键 → 笔记
   * @param {'skip'|'overwrite'|'rename'} [input.policy] 与现有笔记同名时的处理方式
   * @param {string} [input.targetFolder] 导入到哪个文件夹下
   * @param {boolean} [input.stripRoot] 去掉共同的顶层文件夹（默认 true）
   * @param {number} [input.now]
   * @param {() => string} [input.newId]
   * @returns {{notes: object[], attachments: object[], folders: string[], conflicts: object[], ignored: string[], stats: object}}
   */
  function planImport(input) {
    const policy = input.policy || 'rename';
    const now = input.now || Date.now();
    const newId = input.newId || (() => U.uid('n'));
    const target = U.normalizeFolder(input.targetFolder || '');
    const ignored = [];
    const mdFiles = [];
    const imgFiles = [];
    for (const f of input.files || []) {
      if (isHiddenPath(f.path)) ignored.push(f.path);
      else if (MD_EXT.test(f.path)) mdFiles.push(f);
      else ignored.push(f.path);
    }
    for (const f of input.images || []) {
      if (isHiddenPath(f.path) || !IMG_EXT.test(f.path)) ignored.push(f.path);
      else imgFiles.push(f);
    }
    const strip = input.stripRoot === false ? '' : commonRoot(mdFiles.concat(imgFiles).map((f) => f.path));
    const rel = (p) => {
      const s = segments(p);
      if (strip && s[0] === strip) s.shift();
      return s.join('/');
    };

    // 图片附件
    const attachments = [];
    const byPath = new Map();
    imgFiles.forEach((f, index) => {
      const r = rel(f.path);
      const a = {
        id: U.uid('att'),
        name: U.baseName(r),
        path: r,
        sourcePath: f.path,
        index,
        type: f.type || mimeOf(r),
        size: f.size || 0
      };
      attachments.push(a);
      byPath.set(r.toLowerCase(), a);
    });

    const taken = new Map(input.existing || []); // 标题键 → {id, title}
    const batch = new Set();
    const notes = [];
    const conflicts = [];
    const folders = new Set();
    const stats = { create: 0, overwrite: 0, skip: 0, renamed: 0, attachments: attachments.length, ignored: 0 };
    for (const f of mdFiles) {
      const r = rel(f.path);
      const fm = FM.read(f.text);
      const fileTitle = U.baseName(r).replace(MD_EXT, '');
      const original = NT.cleanTitle(fm.title || fileTitle, 'Untitled');
      const dir = dirOf(r)
        .split('/')
        .filter(Boolean)
        .map((s) => NT.cleanTitle(s, 'folder'))
        .join('/');
      const folder = U.normalizeFolder((target ? target + '/' : '') + dir);
      const baseDir = dirOf(r);
      let body = String(f.text || '').replace(/\r\n?/g, '\n');
      body = rewriteImageDests(body, (dest) => {
        const u = MD.classifyUrl(dest.startsWith('<') ? dest.slice(1, -1) : dest);
        if (u.kind !== 'relative') return null;
        const p = resolveRelative(baseDir, dest);
        const a = p != null && byPath.get(p.toLowerCase());
        return a ? 'attachment:' + a.id : null;
      });
      const created = fm.created || f.lastModified || now;
      const updated = Math.max(created, f.lastModified || now);
      const key = U.titleKey(original);
      let title = original;
      let action = 'create';
      let id = null;
      let renamed = false;
      if (batch.has(key)) {
        // 同一批里重名：只能改名
        title = NT.uniqueTitle(original, (k) => taken.has(k) || batch.has(k));
        renamed = true;
      } else if (taken.has(key)) {
        const ex = taken.get(key);
        conflicts.push({ title: original, sourcePath: f.path, existingId: ex.id, existingTitle: ex.title });
        if (policy === 'skip') action = 'skip';
        else if (policy === 'overwrite') {
          action = 'overwrite';
          id = ex.id;
          title = ex.title;
        } else {
          title = NT.uniqueTitle(original, (k) => taken.has(k) || batch.has(k));
          renamed = true;
        }
      }
      if (action !== 'skip') batch.add(U.titleKey(title));
      if (action === 'create') id = newId();
      if (action !== 'skip' && folder) folders.add(folder);
      stats[action]++;
      if (renamed) stats.renamed++;
      notes.push({
        action,
        id,
        title,
        originalTitle: original,
        folder,
        body,
        created,
        updated,
        sourcePath: f.path,
        renamed
      });
    }
    stats.ignored = ignored.length;
    return { notes, attachments, folders: NT.withAncestors([...folders]), conflicts, ignored, stats };
  }

  /** Markdown 链接地址里需要编码的字符。 */
  function encodePath(p) {
    return String(p)
      .split('/')
      .map((s) => s.replace(/[%\s()<>#?]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')))
      .join('/');
  }

  function uniquePath(path, used) {
    let p = path;
    const dot = path.lastIndexOf('.');
    const stem = dot > path.lastIndexOf('/') ? path.slice(0, dot) : path;
    const ext = dot > path.lastIndexOf('/') ? path.slice(dot) : '';
    for (let i = 2; used.has(p.toLowerCase()); i++) p = stem + ' (' + i + ')' + ext;
    used.add(p.toLowerCase());
    return p;
  }

  /** 文件夹路径 → 安全的导出目录。 */
  function exportDir(folder) {
    return segments(folder)
      .map((s) => U.sanitizeFileName(s, 'folder'))
      .join('/');
  }

  /**
   * 把正文里的 attachment:ID 改写成相对路径（相对于笔记所在目录）。
   * @param {string} body
   * @param {string} dir 笔记导出目录
   * @param {Map<string, string>} attPath 附件 ID → 导出路径（attachments/xxx.png）
   */
  function bodyForExport(body, dir, attPath) {
    const prefix = '../'.repeat(segments(dir).length);
    return rewriteImageDests(body, (dest) => {
      const raw = dest.startsWith('<') ? dest.slice(1, -1) : dest;
      const m = /^attachment:(.+)$/.exec(raw.trim());
      if (!m || !attPath.has(m[1])) return null;
      return encodePath(prefix + attPath.get(m[1]));
    });
  }

  /** 导出时补的 front matter（笔记本身没有 front matter 时才加）。 */
  function exportFrontMatter(note, fileTitle) {
    const data = {};
    if (fileTitle !== note.title) data.title = note.title;
    data.created = U.localIso(note.created);
    data.updated = U.localIso(note.updated);
    return FM.build(data);
  }

  /**
   * 生成「全部导出为 ZIP」的文件清单。
   * @param {{notes: object[], folders: string[], attachments: {id: string, name: string}[], frontMatter?: boolean}} p
   * @returns {{files: {path: string, text: string, date: number, noteId: string}[], dirs: string[], attachments: {id: string, path: string}[]}}
   */
  function planExport(p) {
    const used = new Set();
    const attPath = new Map();
    const atts = [];
    for (const a of p.attachments || []) {
      const name = a.name || a.id;
      const dot = name.lastIndexOf('.');
      const stem = U.sanitizeFileName(dot > 0 ? name.slice(0, dot) : name, 'attachment');
      const ext =
        dot > 0
          ? name
              .slice(dot)
              .replace(/[^.\w]/g, '')
              .toLowerCase()
          : '';
      const path = uniquePath('attachments/' + stem + ext, used);
      attPath.set(a.id, path);
      atts.push({ id: a.id, path });
    }
    const files = [];
    const dirsWithFiles = new Set();
    for (const n of p.notes || []) {
      const dir = exportDir(n.folder);
      const fileTitle = U.sanitizeFileName(n.title, 'untitled');
      const path = uniquePath((dir ? dir + '/' : '') + fileTitle + '.md', used);
      let text = bodyForExport(n.body || '', dir, attPath);
      if (p.frontMatter !== false && !FM.split(text).has) text = exportFrontMatter(n, fileTitle) + text;
      files.push({ path, text, date: n.updated, noteId: n.id });
      const segs = segments(dir);
      for (let i = 1; i <= segs.length; i++) dirsWithFiles.add(segs.slice(0, i).join('/').toLowerCase());
    }
    const dirs = [];
    for (const f of NT.withAncestors(p.folders || [])) {
      const d = exportDir(f);
      if (d && !dirsWithFiles.has(d.toLowerCase()) && !dirs.includes(d)) dirs.push(d);
    }
    return { files, dirs, attachments: atts };
  }

  /** 正文引用到的附件 ID（attachment:ID 写法）。 */
  function referencedAttachments(body) {
    const ids = new Set();
    const re = /attachment:([A-Za-z0-9_-]+)/g;
    let m;
    const masked = LK.maskCode(body || '');
    while ((m = re.exec(masked))) ids.add(m[1]);
    return [...ids];
  }

  /**
   * 单篇导出：没有附件时是一个 .md；有附件时由调用方打成 ZIP。
   * @returns {{fileName: string, text: string, attachments: {id: string, path: string}[]}}
   */
  function planNoteExport(note, attachments, frontMatter) {
    const ids = new Set(referencedAttachments(note.body));
    const plan = planExport({
      notes: [Object.assign({}, note, { folder: '' })],
      folders: [],
      attachments: (attachments || []).filter((a) => ids.has(a.id)),
      frontMatter
    });
    return { fileName: plan.files[0].path, text: plan.files[0].text, attachments: plan.attachments };
  }

  const EXPORT_CSS = [
    ':root{color-scheme:light dark;--fg:#1f2328;--muted:#59636e;--bg:#fff;--line:#d8dee4;--code:#f3f5f7;--accent:#2f6fde;--mark:#fff3b0}',
    '@media (prefers-color-scheme:dark){:root{--fg:#e6e8eb;--muted:#9aa4af;--bg:#16181c;--line:#30363d;--code:#22262c;--accent:#7aa7ff;--mark:#5c4a00}}',
    'body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.75 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif}',
    'main{max-width:760px;margin:0 auto;padding:40px 24px 80px}h1.doc-title{font-size:2em;margin:0 0 .2em}.doc-meta{color:var(--muted);font-size:.85em;margin-bottom:2em}',
    'h1,h2,h3,h4,h5,h6{line-height:1.35;margin:1.6em 0 .6em}h2{border-bottom:1px solid var(--line);padding-bottom:.25em}',
    'a{color:var(--accent)}.wikilink,.tag{color:var(--accent)}.wikilink.is-dangling{opacity:.7;text-decoration:underline dashed}',
    'code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.9em;background:var(--code);padding:.1em .35em;border-radius:4px}',
    'pre{background:var(--code);padding:14px 16px;border-radius:8px;overflow:auto}pre code{background:none;padding:0}',
    '.code-head{display:flex;justify-content:space-between;font-size:.75em;color:var(--muted);margin-bottom:-8px;padding:0 4px}',
    'blockquote{margin:1em 0;padding:.2em 1em;border-left:4px solid var(--line);color:var(--muted)}',
    '.table-wrap{overflow:auto}table{border-collapse:collapse;margin:1em 0}th,td{border:1px solid var(--line);padding:6px 12px}th{background:var(--code)}',
    '.al-c{text-align:center}.al-r{text-align:right}.al-l{text-align:left}img{max-width:100%;border-radius:6px}mark{background:var(--mark);color:inherit}',
    '.task-list{list-style:none;padding-left:1.2em}.task-item{display:flex;gap:.5em;align-items:flex-start}.task-item input{margin-top:.45em}.task-body{flex:1}',
    '.callout{border:1px solid var(--line);border-left:4px solid var(--accent);border-radius:8px;padding:.6em 1em;margin:1em 0}.callout-title{font-weight:600}',
    '.callout-success{border-left-color:#2da44e}.callout-warning{border-left-color:#d4a72c}.callout-danger{border-left-color:#cf222e}.callout-neutral{border-left-color:var(--muted)}',
    '.embed{border:1px solid var(--line);border-radius:8px;padding:.4em 1em;margin:1em 0}.embed-head{font-size:.85em;color:var(--muted)}',
    '.frontmatter{font-size:.85em;color:var(--muted)}.frontmatter th{text-align:left}.footnotes{font-size:.9em;color:var(--muted)}',
    '.img-missing,.ext-image{display:inline-block;padding:2px 8px;border:1px dashed var(--line);border-radius:6px;color:var(--muted)}',
    '.tk-k{color:#cf222e}.tk-s{color:#0a3069}.tk-c{color:#6e7781;font-style:italic}.tk-n,.tk-l{color:#0550ae}.tk-a{color:#8250df}.tk-t{color:#116329}.tk-ins{color:#116329}.tk-del{color:#82071e}',
    '@media (prefers-color-scheme:dark){.tk-k{color:#ff7b72}.tk-s{color:#a5d6ff}.tk-c{color:#8b949e}.tk-n,.tk-l{color:#79c0ff}.tk-a{color:#d2a8ff}.tk-t{color:#7ee787}}'
  ].join('\n');

  /** 把预览 HTML 变成独立文件可用的形式：笔记链接、标签变成普通文字，去掉复制按钮。 */
  function cleanHtmlForExport(html) {
    return String(html || '')
      .replace(/<button[^>]*data-action="copy-code"[^>]*>[\s\S]*?<\/button>/g, '')
      .replace(/<a href="#" class="(wikilink|tag)([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, '<span class="$1$2">$3</span>');
  }

  /**
   * 单篇 HTML 文档（自带样式、深浅色自适应、严格 CSP，不含脚本）。
   * @param {{title: string, bodyHtml: string, lang?: string, meta?: string}} p
   * @returns {string}
   */
  function buildHtmlDocument(p) {
    const title = U.escapeHtml(p.title || '');
    return [
      '<!doctype html>',
      `<html lang="${U.escapeHtml(p.lang || 'zh-CN')}">`,
      '<head>',
      '<meta charset="utf-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">',
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`,
      `<title>${title}</title>`,
      '<style>',
      EXPORT_CSS,
      '</style>',
      '</head>',
      '<body>',
      '<main>',
      `<h1 class="doc-title">${title}</h1>`,
      p.meta ? `<div class="doc-meta">${U.escapeHtml(p.meta)}</div>` : '',
      cleanHtmlForExport(p.bodyHtml),
      '</main>',
      '</body>',
      '</html>',
      ''
    ].join('\n');
  }

  return {
    MD_EXT,
    IMG_EXT,
    isHiddenPath,
    resolveRelative,
    commonRoot,
    planImport,
    rewriteImageDests,
    planExport,
    planNoteExport,
    bodyForExport,
    referencedAttachments,
    cleanHtmlForExport,
    buildHtmlDocument,
    mimeOf,
    EXPORT_CSS
  };
});
