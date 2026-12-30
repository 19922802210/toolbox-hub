/**
 * Markdown 源码编辑器（基于 <textarea>）：工具栏命令、快捷键、列表自动续写、Tab 缩进、
 * 输入 [[ 时的笔记名自动补全、粘贴 / 拖入图片存为附件。
 *
 * 修改文字一律走 insertText，保留浏览器自带的撤销 / 重做（Ctrl+Z / Ctrl+Shift+Z）。
 */
(function () {
  'use strict';
  const { html, setHtml, icon } = window.KBDom;
  const F = window.KBFuzzy;

  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '');
  const LIST_RE = /^(\s*)((?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|>[ \t]?)(.*)$/;

  /** 用镜像元素计算 textarea 里某个字符位置的坐标（相对 textarea 左上角，已扣除滚动）。 */
  function caretCoords(ta, pos) {
    const cs = getComputedStyle(ta);
    const mirror = document.createElement('div');
    const props = [
      'boxSizing',
      'width',
      'paddingTop',
      'paddingRight',
      'paddingBottom',
      'paddingLeft',
      'borderTopWidth',
      'borderRightWidth',
      'borderBottomWidth',
      'borderLeftWidth',
      'fontFamily',
      'fontSize',
      'fontWeight',
      'fontStyle',
      'letterSpacing',
      'lineHeight',
      'textTransform',
      'wordSpacing',
      'tabSize',
      'whiteSpace',
      'wordBreak',
      'overflowWrap'
    ];
    for (const p of props) mirror.style[p] = cs[p];
    mirror.style.position = 'absolute';
    mirror.style.visibility = 'hidden';
    mirror.style.top = '0';
    mirror.style.left = '-9999px';
    mirror.style.whiteSpace = ta.wrap === 'off' ? 'pre' : 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';
    mirror.textContent = ta.value.slice(0, pos);
    const span = document.createElement('span');
    span.textContent = ta.value.slice(pos) || '.';
    mirror.appendChild(span);
    document.body.appendChild(mirror);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.6;
    const top = span.offsetTop - ta.scrollTop;
    const left = span.offsetLeft - ta.scrollLeft;
    const absTop = span.offsetTop;
    mirror.remove();
    return { top, left, height: lh, absTop };
  }

  class Editor {
    /**
     * @param {HTMLTextAreaElement} ta
     * @param {object} o
     * @param {(value: string) => void} o.onInput
     * @param {() => void} o.onSave
     * @param {() => {title: string, folder: string}[]} o.getNotes 补全候选（已按最近更新排序）
     * @param {(title: string) => {level: number, text: string}[]} o.getHeadings
     * @param {(title: string) => Promise<void>} o.onCreateNote 在补全里选择「新建」
     * @param {(file: File) => Promise<string>} o.onImage 存附件，返回要插入的 Markdown
     * @param {(key: string, p?: object) => string} o.t
     * @param {(e: KeyboardEvent) => boolean} [o.onKey] 返回 true 表示已处理
     */
    constructor(ta, o) {
      this.ta = ta;
      this.o = o;
      this.ac = null; // 自动补全状态
      this.popup = document.createElement('div');
      this.popup.className = 'autocomplete';
      this.popup.setAttribute('role', 'listbox');
      this.popup.id = 'kb-autocomplete';
      this.popup.hidden = true;
      document.body.appendChild(this.popup);
      ta.setAttribute('aria-autocomplete', 'list');
      ta.setAttribute('aria-controls', this.popup.id);
      ta.addEventListener('input', () => {
        this.o.onInput(ta.value);
        this.updateAutocomplete();
      });
      ta.addEventListener('keydown', (e) => this.onKeyDown(e));
      ta.addEventListener('blur', () => setTimeout(() => this.closeAutocomplete(), 150));
      ta.addEventListener('click', () => this.updateAutocomplete());
      ta.addEventListener('scroll', () => this.closeAutocomplete());
      ta.addEventListener('paste', (e) => this.onPaste(e));
      ta.addEventListener('dragover', (e) => {
        if (e.dataTransfer && [...e.dataTransfer.items].some((i) => i.kind === 'file')) e.preventDefault();
      });
      ta.addEventListener('drop', (e) => this.onDrop(e));
      this.popup.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const item = e.target.closest('[data-index]');
        if (item) this.acceptAutocomplete(Number(item.getAttribute('data-index')));
      });
    }

    get value() {
      return this.ta.value;
    }

    /** 整体替换内容（切换笔记时用，会清空撤销历史）。 */
    setValue(v) {
      this.ta.value = v;
      this.closeAutocomplete();
    }

    focus() {
      this.ta.focus({ preventScroll: true });
    }

    /**
     * 用 insertText 替换一段文字（可撤销），之后选中 [selStart, selEnd]。
     */
    replace(start, end, text, selStart, selEnd) {
      const ta = this.ta;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(start, end);
      let ok;
      try {
        ok = document.execCommand('insertText', false, text);
      } catch (e) {
        ok = false;
      }
      if (!ok || ta.value.slice(start, start + text.length) !== text) {
        ta.setRangeText(text, start, end, 'end');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const s = selStart == null ? start + text.length : selStart;
      ta.setSelectionRange(s, selEnd == null ? s : selEnd);
    }

    /** 当前选区覆盖的整行范围。 */
    lineRange() {
      const v = this.ta.value;
      const s = this.ta.selectionStart;
      let e = this.ta.selectionEnd;
      if (e > s && v[e - 1] === '\n') e--;
      const ls = v.lastIndexOf('\n', s - 1) + 1;
      let le = v.indexOf('\n', e);
      if (le < 0) le = v.length;
      return { ls, le, text: v.slice(ls, le) };
    }

    /** 选区两侧包裹标记（再点一次去掉）。 */
    wrap(before, after, placeholder) {
      const ta = this.ta;
      const v = ta.value;
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const sel = v.slice(s, e);
      if (v.slice(s - before.length, s) === before && v.slice(e, e + after.length) === after) {
        this.replace(s - before.length, e + after.length, sel, s - before.length, e - before.length);
        return;
      }
      if (sel.startsWith(before) && sel.endsWith(after) && sel.length >= before.length + after.length) {
        const inner = sel.slice(before.length, sel.length - after.length);
        this.replace(s, e, inner, s, s + inner.length);
        return;
      }
      const text = sel || placeholder;
      this.replace(s, e, before + text + after, s + before.length, s + before.length + text.length);
    }

    /** 给选中的每一行加 / 去掉前缀。 */
    prefixLines(prefix, re) {
      const { ls, le, text } = this.lineRange();
      const lines = text.split('\n');
      const all = lines.every((l) => re.test(l) || !l.trim());
      let n = 0;
      const out = lines.map((l) => {
        if (!l.trim() && lines.length > 1) return l;
        if (all) return l.replace(re, '$1');
        n++;
        const m = /^(\s*)(?:(?:[-+*]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|>[ \t]?|#{1,6}[ \t]+)?(.*)$/.exec(l);
        const p = typeof prefix === 'function' ? prefix(n) : prefix;
        return m[1] + p + m[2];
      });
      const res = out.join('\n');
      this.replace(ls, le, res, ls + res.length, ls + res.length);
    }

    /** 在光标处插入一个块（前后补空行）。 */
    insertBlock(block, selectFrom, selectLen) {
      const ta = this.ta;
      const v = ta.value;
      const s = ta.selectionStart;
      const e = ta.selectionEnd;
      const before = v.slice(0, s);
      const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
      const after = v.slice(e);
      const post = !after ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
      const text = pre + block + post;
      const base = s + pre.length;
      this.replace(
        s,
        e,
        text,
        selectFrom == null ? base + block.length : base + selectFrom,
        selectFrom == null ? null : base + selectFrom + (selectLen || 0)
      );
    }

    /**
     * 执行工具栏命令。
     * @param {string} cmd
     */
    exec(cmd) {
      const t = this.o.t;
      const ta = this.ta;
      switch (cmd) {
        case 'bold':
          return this.wrap('**', '**', t('editor.ph.bold'));
        case 'italic':
          return this.wrap('*', '*', t('editor.ph.italic'));
        case 'strike':
          return this.wrap('~~', '~~', t('editor.ph.text'));
        case 'code': {
          const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
          if (sel.includes('\n')) return this.codeBlock();
          return this.wrap('`', '`', t('editor.ph.code'));
        }
        case 'codeblock':
          return this.codeBlock();
        case 'heading': {
          const { ls, le, text } = this.lineRange();
          const m = /^(#{1,6})[ \t]+/.exec(text);
          const level = m ? m[1].length : 0;
          const body = m ? text.slice(m[0].length) : text;
          const next = level >= 3 ? '' : '#'.repeat(level + 1) + ' ';
          const res = next + body;
          return this.replace(ls, le, res, ls + res.length, ls + res.length);
        }
        case 'bullet':
          return this.prefixLines('- ', /^(\s*)[-+*][ \t]+(?!\[[ xX]\])/);
        case 'ordered':
          return this.prefixLines((n) => n + '. ', /^(\s*)\d{1,9}[.)][ \t]+/);
        case 'task':
          return this.prefixLines('- [ ] ', /^(\s*)[-+*][ \t]+\[[ xX]\][ \t]+/);
        case 'quote':
          return this.prefixLines('> ', /^(\s*)>[ \t]?/);
        case 'link': {
          const s = ta.selectionStart;
          const e = ta.selectionEnd;
          const sel = ta.value.slice(s, e);
          if (/^https?:\/\/\S+$/.test(sel)) {
            const text = t('editor.ph.linkText');
            return this.replace(s, e, '[' + text + '](' + sel + ')', s + 1, s + 1 + text.length);
          }
          const text = sel || t('editor.ph.linkText');
          const url = 'https://';
          return this.replace(
            s,
            e,
            '[' + text + '](' + url + ')',
            s + text.length + 3,
            s + text.length + 3 + url.length
          );
        }
        case 'wikilink': {
          const s = ta.selectionStart;
          const e = ta.selectionEnd;
          const sel = ta.value.slice(s, e);
          this.replace(s, e, '[[' + sel + ']]', s + 2, s + 2 + sel.length);
          this.updateAutocomplete();
          return undefined;
        }
        case 'table': {
          const c1 = t('editor.ph.col', { n: 1 });
          const c2 = t('editor.ph.col', { n: 2 });
          const block = `| ${c1} | ${c2} |\n| --- | --- |\n|  |  |`;
          return this.insertBlock(block, 2, c1.length);
        }
        case 'hr':
          return this.insertBlock('---');
        case 'toggle-task':
          return this.toggleTaskAtCaret();
        default:
          return undefined;
      }
    }

    codeBlock() {
      const ta = this.ta;
      const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
      const body = sel || this.o.t('editor.ph.code');
      return this.insertBlock('```\n' + body + '\n```', 4, body.length);
    }

    toggleTaskAtCaret() {
      const { ls, le, text } = this.lineRange();
      const m = /^(\s*(?:[-+*]|\d{1,9}[.)])[ \t]+\[)([ xX])(\])/.exec(text);
      const caret = this.ta.selectionStart;
      if (m) {
        const res = m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3] + text.slice(m[0].length);
        this.replace(ls, le, res, caret, caret);
      } else this.exec('task');
    }

    /** 回车：列表 / 任务 / 引用自动续写；空项回车结束列表。 */
    continueList(e) {
      const ta = this.ta;
      if (ta.selectionStart !== ta.selectionEnd) return false;
      const v = ta.value;
      const pos = ta.selectionStart;
      const ls = v.lastIndexOf('\n', pos - 1) + 1;
      let le = v.indexOf('\n', pos);
      if (le < 0) le = v.length;
      const line = v.slice(ls, le);
      const m = LIST_RE.exec(line);
      if (!m || pos - ls < m[1].length + m[2].length) return false;
      // 在围栏代码块里不续写
      const before = v.slice(0, ls);
      if ((before.match(/^ {0,3}(```|~~~)/gm) || []).length % 2 === 1) return false;
      e.preventDefault();
      if (!m[3].trim() && pos === le) {
        this.replace(ls, le, m[1], ls + m[1].length);
        return true;
      }
      let marker = m[2];
      const num = /^(\d{1,9})([.)])/.exec(marker);
      if (num) marker = Number(num[1]) + 1 + num[2] + ' ' + (/\[[ xX]\]/.test(marker) ? '[ ] ' : '');
      else if (/\[[ xX]\]/.test(marker)) marker = marker.replace(/\[[ xX]\]/, '[ ]');
      this.replace(pos, pos, '\n' + m[1] + marker);
      return true;
    }

    /** Tab / Shift+Tab：在列表行里缩进 / 取消缩进；其他位置不拦截，保证键盘可以离开编辑器。 */
    indent(e) {
      const { ls, le, text } = this.lineRange();
      const lines = text.split('\n');
      if (!lines.every((l) => LIST_RE.test(l) && !/^\s*>/.test(l))) return false;
      e.preventDefault();
      const s = this.ta.selectionStart;
      const out = lines.map((l) => {
        const m = /^(\s*)((?:[-+*]|\d{1,9}[.)])[ \t]+)/.exec(l);
        const unit = m ? m[2].length : 2;
        if (e.shiftKey) return l.replace(new RegExp('^ {1,' + unit + '}|^\\t'), '');
        return ' '.repeat(unit) + l;
      });
      const res = out.join('\n');
      const delta = out[0].length - lines[0].length;
      this.replace(
        ls,
        le,
        res,
        Math.max(ls, s + delta),
        Math.max(ls, s + delta) + (this.ta.selectionEnd - s > 0 ? 0 : 0)
      );
      if (lines.length > 1) this.ta.setSelectionRange(ls, ls + res.length);
      return true;
    }

    onKeyDown(e) {
      if (this.ac && this.handleAutocompleteKey(e)) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (this.o.onKey && this.o.onKey(e)) return;
      if (mod && !e.altKey) {
        const k = e.key.toLowerCase();
        const map = { b: 'bold', i: 'italic', k: 'link', '`': 'code' };
        if (!e.shiftKey && map[k]) {
          e.preventDefault();
          this.exec(map[k]);
          return;
        }
        if (e.shiftKey && k === 'k') {
          e.preventDefault();
          this.exec('codeblock');
          return;
        }
        if (!e.shiftKey && k === 'enter') {
          e.preventDefault();
          this.exec('toggle-task');
          return;
        }
        if (!e.shiftKey && k === 's') {
          e.preventDefault();
          this.o.onSave();
          return;
        }
      }
      if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey && !e.isComposing) {
        this.continueList(e);
        return;
      }
      if (e.key === 'Tab' && !mod && !e.altKey) this.indent(e);
    }

    // ---------- [[ 自动补全 ----------

    /** 找到光标前未闭合的 [[，返回 {start, query}。 */
    findTrigger() {
      const ta = this.ta;
      if (ta.selectionStart !== ta.selectionEnd) return null;
      const pos = ta.selectionStart;
      const v = ta.value;
      const ls = v.lastIndexOf('\n', pos - 1) + 1;
      const before = v.slice(ls, pos);
      const open = before.lastIndexOf('[[');
      if (open < 0) return null;
      const query = before.slice(open + 2);
      if (/[\]|[]/.test(query) || query.length > 100) return null;
      if (open > 0 && before[open - 1] === '\\') return null;
      return { start: ls + open, query, embed: open > 0 && before[open - 1] === '!' };
    }

    updateAutocomplete() {
      const trig = this.findTrigger();
      if (!trig) return this.closeAutocomplete();
      const t = this.o.t;
      let items;
      const hashAt = trig.query.indexOf('#');
      if (hashAt >= 0) {
        const title = trig.query.slice(0, hashAt);
        const hq = trig.query.slice(hashAt + 1);
        const heads = this.o.getHeadings(title);
        items = F.rank(hq, heads, (h) => h.text, 8).map((r) => ({
          kind: 'heading',
          title,
          heading: r.item.text,
          label: F.highlight(r.item.text, r.positions),
          sub: 'H' + r.item.level
        }));
      } else {
        const notes = this.o.getNotes();
        items = F.rank(trig.query, notes, (n) => n.title, 8).map((r) => ({
          kind: 'note',
          title: r.item.title,
          label: F.highlight(r.item.title, r.positions),
          sub: r.item.folder
        }));
        const q = trig.query.trim();
        if (q && !notes.some((n) => n.title.toLowerCase() === q.toLowerCase())) {
          items.push({ kind: 'create', title: q, label: null, sub: '' });
        }
      }
      if (!items.length) {
        items.push({ kind: 'empty' });
      }
      const sel = this.ac && this.ac.query === trig.query ? Math.min(this.ac.sel, items.length - 1) : 0;
      this.ac = { trig, items, sel, query: trig.query };
      setHtml(
        this.popup,
        html`${items.map((it, i) =>
            it.kind === 'empty'
              ? html`<div class="ac-empty">${t('editor.ac.empty')}</div>`
              : html`<div
                  class="ac-item${i === sel ? ' is-active' : ''}"
                  role="option"
                  id="kb-ac-${i}"
                  data-index="${i}"
                  aria-selected="${i === sel ? 'true' : 'false'}"
                >
                  ${it.kind === 'create' ? icon('plus') : icon(it.kind === 'heading' ? 'hash' : 'note')}<span
                    class="ac-label"
                    >${
                      it.kind === 'create' ? t('editor.ac.create', { title: it.title }) : window.KBDom.raw(it.label)
                    }</span
                  >${it.sub ? html`<span class="ac-sub">${it.sub}</span>` : ''}
                </div>`
          )}
          <div class="ac-foot">${t('editor.ac.hint')}</div>`
      );
      this.popup.hidden = false;
      this.ta.setAttribute('aria-expanded', 'true');
      this.ta.setAttribute('aria-activedescendant', 'kb-ac-' + sel);
      const c = caretCoords(this.ta, trig.start);
      const r = this.ta.getBoundingClientRect();
      const rect = {
        left: r.left + c.left,
        right: r.left + c.left,
        top: r.top + c.top,
        bottom: r.top + c.top + c.height
      };
      window.KBDom.position(this.popup, rect, 'left');
    }

    closeAutocomplete() {
      if (!this.ac && this.popup.hidden) return;
      this.ac = null;
      this.popup.hidden = true;
      this.ta.setAttribute('aria-expanded', 'false');
      this.ta.removeAttribute('aria-activedescendant');
    }

    handleAutocompleteKey(e) {
      const ac = this.ac;
      if (!ac) return false;
      const n = ac.items.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        ac.sel = (ac.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        this.updateAutocomplete();
        return true;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) {
        if (ac.items[ac.sel] && ac.items[ac.sel].kind !== 'empty') {
          e.preventDefault();
          this.acceptAutocomplete(ac.sel);
          return true;
        }
        return false;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.closeAutocomplete();
        return true;
      }
      return false;
    }

    async acceptAutocomplete(i) {
      const ac = this.ac;
      if (!ac) return;
      const it = ac.items[i];
      if (!it || it.kind === 'empty') return;
      const v = this.ta.value;
      const pos = this.ta.selectionStart;
      let end = pos;
      if (v.slice(pos, pos + 2) === ']]') end = pos + 2;
      const target = it.kind === 'heading' ? (it.title ? it.title : '') + '#' + it.heading : it.title;
      this.closeAutocomplete();
      if (it.kind === 'create') await this.o.onCreateNote(it.title);
      const text = '[[' + target + ']]';
      this.replace(ac.trig.start, end, text);
    }

    // ---------- 图片 ----------

    async insertImages(files) {
      const imgs = [...files].filter((f) => /^image\//.test(f.type));
      if (!imgs.length) return false;
      let md = '';
      for (const f of imgs) {
        const piece = await this.o.onImage(f);
        if (piece) md += (md ? '\n' : '') + piece;
      }
      if (md) {
        const s = this.ta.selectionStart;
        const e = this.ta.selectionEnd;
        this.replace(s, e, md);
      }
      return true;
    }

    onPaste(e) {
      const files = e.clipboardData ? [...e.clipboardData.files] : [];
      if (files.some((f) => /^image\//.test(f.type))) {
        e.preventDefault();
        this.insertImages(files);
      }
    }

    onDrop(e) {
      const files = e.dataTransfer ? [...e.dataTransfer.files] : [];
      if (files.some((f) => /^image\//.test(f.type))) {
        e.preventDefault();
        this.ta.focus();
        this.insertImages(files);
      }
    }

    /** 光标移到第 line 行（从 0 开始）并滚动到可见。 */
    gotoLine(line) {
      const v = this.ta.value;
      let pos = 0;
      for (let i = 0; i < line && pos >= 0; i++) {
        pos = v.indexOf('\n', pos);
        if (pos < 0) break;
        pos++;
      }
      if (pos < 0) pos = v.length;
      this.ta.focus({ preventScroll: true });
      this.ta.setSelectionRange(pos, pos);
      const c = caretCoords(this.ta, pos);
      this.ta.scrollTop = Math.max(0, c.absTop - this.ta.clientHeight / 3);
    }

    destroy() {
      this.popup.remove();
    }
  }

  window.KBEditor = { Editor, caretCoords, isMac };
})();
