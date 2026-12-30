/**
 * 导出：会话 / 对比记录 → Markdown、单文件 HTML；文件名清洗。
 * 导出内容不含任何 Key（会话数据里本来就没有 Key）。
 *
 * 文案通过 ctx.t(key, params) 取，方便中英文导出；HTML 导出里消息正文用安全 Markdown 渲染器（ctx.render）生成，
 * 页面加了严格的 CSP（不允许任何脚本），离线可看。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports)
    module.exports = factory(require('./util.js'), require('./compare.js'));
  else {
    const ns = (root.AIWBCore = root.AIWBCore || {});
    ns.exporter = factory(ns.util, ns.compare);
  }
})(typeof self !== 'undefined' ? self : this, function (util, compareCore) {
  'use strict';

  const esc = util.escapeHtml;

  /** Markdown 表格单元格转义：竖线与换行 */
  function cell(s) {
    return String(s == null ? '' : s)
      .replace(/\|/g, '\\|')
      .replace(/\r?\n/g, ' ');
  }

  function stars(n) {
    const r = Math.max(0, Math.min(5, n || 0));
    return r ? '★'.repeat(r) + '☆'.repeat(5 - r) : '—';
  }

  function paramsText(p, t) {
    const d = t('export.default');
    const v = (x) => (x === null || x === undefined ? d : String(x));
    const params = p || {};
    return (
      'temperature ' + v(params.temperature) + ' · top_p ' + v(params.topP) + ' · max tokens ' + v(params.maxTokens)
    );
  }

  function usageText(stats) {
    if (!stats || !stats.usage) return '—';
    const u = stats.usage;
    const s = (u.input != null ? u.input : '?') + ' → ' + (u.output != null ? u.output : '?');
    return (stats.usageEstimated ? '≈ ' : '') + s;
  }

  /** 一条助手回复的统计行 */
  function statsLine(m, t) {
    const s = m.stats || {};
    const parts = [];
    if (s.ttftMs != null) parts.push(t('export.stats.ttft') + ' ' + util.formatDuration(s.ttftMs));
    if (s.totalMs != null) parts.push(t('export.stats.total') + ' ' + util.formatDuration(s.totalMs));
    parts.push(
      t('export.stats.chars', { n: util.formatNumber(s.chars != null ? s.chars : util.countChars(m.content)) })
    );
    if (s.usage) parts.push(t('export.stats.usage') + ' ' + usageText(s));
    if (s.usageEstimated && s.usage) parts.push(t('export.stats.estimated'));
    return parts.join(' · ');
  }

  function statusNote(m, t) {
    if (m.status === 'error') {
      if (!m.error) return t('export.status.error');
      const reason = t('err.' + m.error.kind, { status: m.error.status || '—' });
      return m.error.detail
        ? t('export.status.errorDetail', { reason, detail: m.error.detail })
        : t('export.status.errorReason', { reason });
    }
    if (m.status === 'stopped') return m.interrupted ? t('export.status.interrupted') : t('export.status.stopped');
    return '';
  }

  function messageModelLabel(m, ctx) {
    if (!m.model) return '';
    return ctx.modelLabelOf
      ? ctx.modelLabelOf(m.model)
      : (m.model.providerName ? m.model.providerName + ' · ' : '') + m.model.model;
  }

  function messagesToMarkdown(messages, ctx, headingLevel) {
    const t = ctx.t;
    const h = '#'.repeat(headingLevel || 3);
    const out = [];
    messages.forEach((m) => {
      const time = util.formatDateTime(m.createdAt);
      if (m.role === 'user') {
        out.push(h + ' ' + t('export.role.user') + ' · ' + time + (m.edited ? ' · ' + t('export.edited') : ''));
        out.push('');
        out.push(m.content);
        out.push('');
        return;
      }
      const label = messageModelLabel(m, ctx);
      out.push(h + ' ' + t('export.role.assistant') + (label ? ' · ' + label : '') + ' · ' + time);
      out.push('');
      if (m.reasoning) {
        out.push('<details><summary>' + esc(t('export.reasoning')) + '</summary>');
        out.push('');
        out.push(m.reasoning);
        out.push('');
        out.push('</details>');
        out.push('');
      }
      if (m.content) {
        out.push(m.content);
        out.push('');
      }
      const note = statusNote(m, t);
      if (note) {
        out.push('> ' + note);
        out.push('');
      }
      out.push('*' + statsLine(m, t) + (m.params ? ' · ' + paramsText(m.params, t) : '') + '*');
      out.push('');
    });
    return out;
  }

  /**
   * 会话导出为 Markdown。
   * @param {object} conv
   * @param {object} ctx {t, modelLabel, modelLabelOf, systemPrompt, presetName, now}
   * @returns {string}
   */
  function conversationToMarkdown(conv, ctx) {
    const t = ctx.t;
    const out = [];
    out.push('# ' + (conv.title || t('chat.untitled')));
    out.push('');
    out.push('> ' + t('export.generated', { time: util.formatDateTime(ctx.now || Date.now()) }));
    out.push('');
    out.push('| ' + t('export.field') + ' | ' + t('export.value') + ' |');
    out.push('|---|---|');
    out.push('| ' + t('export.model') + ' | ' + cell(ctx.modelLabel || conv.modelKey || '—') + ' |');
    out.push('| ' + t('export.params') + ' | ' + cell(paramsText(conv.params, t)) + ' |');
    out.push(
      '| ' +
        t('export.context') +
        ' | ' +
        cell(conv.contextLimit ? t('export.contextN', { n: conv.contextLimit }) : t('export.contextAll')) +
        ' |'
    );
    out.push('| ' + t('export.createdAt') + ' | ' + util.formatDateTime(conv.createdAt) + ' |');
    out.push('| ' + t('export.updatedAt') + ' | ' + util.formatDateTime(conv.updatedAt) + ' |');
    out.push('| ' + t('export.messageCount') + ' | ' + conv.messages.length + ' |');
    out.push('');
    out.push('**' + systemPromptTitle(ctx, t) + '**');
    out.push('');
    out.push(ctx.systemPrompt ? quoteBlock(ctx.systemPrompt) : '> ' + t('export.none'));
    out.push('');
    out.push('---');
    out.push('');
    return (
      out
        .concat(messagesToMarkdown(conv.messages, ctx, 3))
        .join('\n')
        .trimEnd() + '\n'
    );
  }

  function systemPromptTitle(ctx, t) {
    return ctx.presetName ? t('export.systemPromptWith', { name: ctx.presetName }) : t('export.systemPrompt');
  }

  function quoteBlock(text) {
    return String(text)
      .split(/\r?\n/)
      .map((l) => '> ' + l)
      .join('\n');
  }

  /**
   * 对比记录导出为 Markdown：先是汇总表，再按栏分节。
   * @param {object} cmp
   * @param {object} ctx {t, modelLabelOfKey(modelKey), modelLabelOf, systemPrompt, presetName, now}
   * @returns {string}
   */
  function compareToMarkdown(cmp, ctx) {
    const t = ctx.t;
    const out = [];
    const question = compareCore.firstQuestion(cmp);
    out.push(
      '# ' +
        t('export.compare.heading', { title: cmp.title || util.titleFromText(question, 30) || t('compare.untitled') })
    );
    out.push('');
    out.push('> ' + t('export.generated', { time: util.formatDateTime(ctx.now || Date.now()) }));
    out.push('');
    out.push('**' + t('export.compare.question') + '**');
    out.push('');
    out.push(question ? quoteBlock(question) : '> —');
    out.push('');
    out.push('**' + systemPromptTitle(ctx, t) + '**');
    out.push('');
    out.push(ctx.systemPrompt ? quoteBlock(ctx.systemPrompt) : '> ' + t('export.none'));
    out.push('');
    out.push('## ' + t('export.compare.summary'));
    out.push('');
    out.push(
      '| # | ' +
        [
          t('export.model'),
          t('export.compare.rating'),
          t('export.compare.best'),
          t('export.stats.ttft'),
          t('export.stats.total'),
          t('export.compare.chars'),
          t('export.stats.usage')
        ].join(' | ') +
        ' |'
    );
    out.push('|---|---|---|:---:|---:|---:|---:|---:|');
    cmp.columns.forEach((col, i) => {
      const s = compareCore.columnStats(col);
      out.push(
        '| ' +
          [
            i + 1,
            cell(ctx.modelLabelOfKey(col.modelKey)),
            stars(col.rating),
            col.best ? '✓' : '',
            s && s.ttftMs != null ? util.formatDuration(s.ttftMs) : '—',
            s && s.totalMs != null ? util.formatDuration(s.totalMs) : '—',
            s ? util.formatNumber(s.chars) : '—',
            s ? cell(usageText({ usage: s.usage, usageEstimated: s.usageEstimated })) : '—'
          ].join(' | ') +
          ' |'
      );
    });
    out.push('');
    out.push('*' + t('export.compare.note') + '*');
    out.push('');
    cmp.columns.forEach((col, i) => {
      out.push(
        '## ' + (i + 1) + '. ' + ctx.modelLabelOfKey(col.modelKey) + (col.best ? ' · ' + t('export.compare.best') : '')
      );
      out.push('');
      out.push(
        '*' + t('export.compare.colMeta', { params: paramsText(col.params, t), rating: stars(col.rating) }) + '*'
      );
      out.push('');
      messagesToMarkdown(col.messages, ctx, 3).forEach((l) => out.push(l));
    });
    return out.join('\n').trimEnd() + '\n';
  }

  const HTML_CSS = [
    ':root{color-scheme:light dark;--bg:#f6f7f9;--card:#fff;--text:#1b1f24;--muted:#5b6470;--border:#e3e6eb;--accent:#4f46e5;--user:#eef2ff}',
    '@media (prefers-color-scheme:dark){:root{--bg:#0e1116;--card:#161a21;--text:#e7eaf0;--muted:#a4adba;--border:#2a303b;--accent:#8b8cf8;--user:#23264a}}',
    '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:15px/1.7 -apple-system,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",sans-serif}',
    '.doc{max-width:960px;margin:0 auto;padding:32px 20px 64px}.doc.wide{max-width:1400px}h1{font-size:24px;margin:0 0 8px}',
    '.meta{color:var(--muted);font-size:13px;margin-bottom:20px}.meta table{border-collapse:collapse;margin-top:8px}.meta td{padding:2px 12px 2px 0;vertical-align:top}',
    '.sys{background:var(--card);border:1px solid var(--border);border-radius:10px;padding:10px 14px;margin:12px 0 24px;white-space:pre-wrap;font-size:14px}',
    '.msg{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px 18px;margin:14px 0}.msg.user{background:var(--user)}',
    '.who{font-size:12px;color:var(--muted);margin-bottom:6px;font-weight:600}.foot{font-size:12px;color:var(--muted);margin-top:8px}',
    '.note{font-size:13px;color:#b45309;margin-top:6px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}',
    '.col h2{font-size:17px;margin:8px 0}table.sum{border-collapse:collapse;width:100%;margin:8px 0 24px;font-size:14px}table.sum th,table.sum td{border:1px solid var(--border);padding:6px 10px;text-align:left}',
    '.md p{margin:.5em 0}.md pre{background:#0f172a;color:#e2e8f0;border-radius:8px;padding:12px;overflow:auto;font-size:13px}.md code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
    '.md :not(pre)>code{background:rgba(127,127,127,.15);padding:1px 5px;border-radius:4px}.md-code-head{font-size:12px;color:var(--muted);margin-top:8px}',
    '.md blockquote{border-left:3px solid var(--border);margin:.5em 0;padding:0 12px;color:var(--muted)}.md table{border-collapse:collapse}.md th,.md td{border:1px solid var(--border);padding:4px 10px}',
    '.md .al-c{text-align:center}.md .al-r{text-align:right}.md a{color:var(--accent)}details{margin:6px 0;color:var(--muted)}footer{margin-top:40px;font-size:12px;color:var(--muted)}'
  ].join('\n');

  function htmlDoc(title, body, lang, wide) {
    return (
      '<!doctype html>\n<html lang="' +
      esc(lang || 'zh-CN') +
      '">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'\">\n" +
      '<meta name="referrer" content="no-referrer">\n<title>' +
      esc(title) +
      '</title>\n<style>\n' +
      HTML_CSS +
      '\n</style>\n</head>\n<body>\n<main class="doc' +
      (wide ? ' wide' : '') +
      '">\n' +
      body +
      '\n</main>\n</body>\n</html>\n'
    );
  }

  function messagesToHtml(messages, ctx) {
    const t = ctx.t;
    return messages
      .map((m) => {
        const time = util.formatDateTime(m.createdAt);
        if (m.role === 'user') {
          return (
            '<section class="msg user"><div class="who">' +
            esc(t('export.role.user') + ' · ' + time) +
            '</div><div class="md">' +
            ctx.render(m.content) +
            '</div></section>'
          );
        }
        const label = messageModelLabel(m, ctx);
        const note = statusNote(m, t);
        return (
          '<section class="msg"><div class="who">' +
          esc(t('export.role.assistant') + (label ? ' · ' + label : '') + ' · ' + time) +
          '</div>' +
          (m.reasoning
            ? '<details><summary>' +
              esc(t('export.reasoning')) +
              '</summary><div class="md">' +
              ctx.render(m.reasoning) +
              '</div></details>'
            : '') +
          '<div class="md">' +
          ctx.render(m.content) +
          '</div>' +
          (note ? '<div class="note">' + esc(note) + '</div>' : '') +
          '<div class="foot">' +
          esc(statsLine(m, t)) +
          '</div></section>'
        );
      })
      .join('\n');
  }

  /**
   * 会话导出为单文件 HTML（不含脚本，离线可看）。
   * @param {object} conv
   * @param {object} ctx 同 conversationToMarkdown，另需 render(markdown) → 安全 HTML、lang
   * @returns {string}
   */
  function conversationToHtml(conv, ctx) {
    const t = ctx.t;
    const title = conv.title || t('chat.untitled');
    const rows = [
      [t('export.model'), ctx.modelLabel || conv.modelKey || '—'],
      [t('export.params'), paramsText(conv.params, t)],
      [t('export.createdAt'), util.formatDateTime(conv.createdAt)],
      [t('export.messageCount'), String(conv.messages.length)]
    ];
    const body =
      '<header><h1>' +
      esc(title) +
      '</h1><div class="meta">' +
      esc(t('export.generated', { time: util.formatDateTime(ctx.now || Date.now()) })) +
      '<table>' +
      rows.map((r) => '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>').join('') +
      '</table></div></header>' +
      '<div class="sys"><strong>' +
      esc(t('export.systemPrompt')) +
      '</strong>\n' +
      esc(ctx.systemPrompt || t('export.none')) +
      '</div>' +
      messagesToHtml(conv.messages, ctx) +
      '<footer>' +
      esc(t('export.footer')) +
      '</footer>';
    return htmlDoc(title, body, ctx.lang);
  }

  /**
   * 对比记录导出为单文件 HTML：汇总表 + 并排分栏。
   */
  function compareToHtml(cmp, ctx) {
    const t = ctx.t;
    const question = compareCore.firstQuestion(cmp);
    const title = t('export.compare.heading', {
      title: cmp.title || util.titleFromText(question, 30) || t('compare.untitled')
    });
    const head =
      '<tr><th>#</th><th>' +
      [
        t('export.model'),
        t('export.compare.rating'),
        t('export.compare.best'),
        t('export.stats.ttft'),
        t('export.stats.total'),
        t('export.compare.chars'),
        t('export.stats.usage')
      ]
        .map(esc)
        .join('</th><th>') +
      '</th></tr>';
    const rows = cmp.columns
      .map((col, i) => {
        const s = compareCore.columnStats(col);
        return (
          '<tr><td>' +
          [
            String(i + 1),
            ctx.modelLabelOfKey(col.modelKey),
            stars(col.rating),
            col.best ? '✓' : '',
            s && s.ttftMs != null ? util.formatDuration(s.ttftMs) : '—',
            s && s.totalMs != null ? util.formatDuration(s.totalMs) : '—',
            s ? util.formatNumber(s.chars) : '—',
            s ? usageText({ usage: s.usage, usageEstimated: s.usageEstimated }) : '—'
          ]
            .map(esc)
            .join('</td><td>') +
          '</td></tr>'
        );
      })
      .join('');
    const cols = cmp.columns
      .map(
        (col, i) =>
          '<div class="col"><h2>' +
          esc(i + 1 + '. ' + ctx.modelLabelOfKey(col.modelKey) + (col.best ? ' · ' + t('export.compare.best') : '')) +
          '</h2>' +
          messagesToHtml(col.messages, ctx) +
          '</div>'
      )
      .join('');
    const body =
      '<header><h1>' +
      esc(title) +
      '</h1><div class="meta">' +
      esc(t('export.generated', { time: util.formatDateTime(ctx.now || Date.now()) })) +
      '</div></header>' +
      '<div class="sys"><strong>' +
      esc(t('export.compare.question')) +
      '</strong>\n' +
      esc(question || '—') +
      '\n\n<strong>' +
      esc(t('export.systemPrompt')) +
      '</strong>\n' +
      esc(ctx.systemPrompt || t('export.none')) +
      '</div>' +
      '<table class="sum">' +
      head +
      rows +
      '</table><div class="grid">' +
      cols +
      '</div><footer>' +
      esc(t('export.footer')) +
      '</footer>';
    return htmlDoc(title, body, ctx.lang, true);
  }

  /**
   * 生成安全的文件名：去掉路径和保留字符，限制长度，加上日期。
   * @param {string} title
   * @param {string} ext 扩展名（不带点）
   * @param {number} [now]
   * @returns {string}
   */
  function safeFileName(title, ext, now) {
    const d = new Date(now || Date.now());
    const stamp = d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
    // eslint-disable-next-line no-control-regex -- 文件名里不能有控制字符，必须显式匹配
    let base = String(title || '').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]+/g, ' ');
    base = base.replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
    const chars = Array.from(base);
    if (chars.length > 50) base = chars.slice(0, 50).join('').trim();
    if (!base || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(base)) base = 'chat';
    return base + '-' + stamp + '.' + String(ext || 'txt').replace(/[^a-z0-9]/gi, '');
  }

  return { conversationToMarkdown, compareToMarkdown, conversationToHtml, compareToHtml, safeFileName, paramsText };
});
