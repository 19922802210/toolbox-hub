/**
 * WXML 解析与代码生成（预览器用，不进小程序包）。
 *
 * parse(src)      → AST：{ type:'el', tag, attrs:[{name,value}], children } | { type:'text', text }
 * compile(src, file, readFile) → JS 源码字符串：一个工厂函数 (__h) => ({ render, templates, imports, wxs })
 *
 * 表达式直接作为 JS 放进 with(scope) 里求值；scope 是 Proxy，未定义的变量返回 undefined，
 * 每个表达式用 try/catch 包住（小程序里 a.b 在 a 为 undefined 时不报错，这里也不报错）。
 * 生成的代码不能是严格模式（用了 with）。
 */

const VOID_TAGS = new Set(['import', 'include', 'input', 'image', 'icon']);

/* ---------------- 词法 / 语法 ---------------- */

function parse(src, file = '') {
  const root = { type: 'root', children: [] };
  const stack = [root];
  let i = 0;
  const n = src.length;
  const top = () => stack[stack.length - 1];
  // 增量计算行号（原来每个元素都 slice+split 一次整段前缀，O(n²)）
  let linePos = 0;
  let lineNo = 1;
  const lineAt = (pos) => {
    for (; linePos < pos; linePos += 1) if (src.charCodeAt(linePos) === 10) lineNo += 1;
    return lineNo;
  };

  // 跳过 {{ ... }}，返回结束位置（指向 }} 之后）
  function skipMustache(pos) {
    const end = src.indexOf('}}', pos + 2);
    return end === -1 ? n : end + 2;
  }

  while (i < n) {
    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (src.startsWith('</', i)) {
      const end = src.indexOf('>', i);
      const name = src.slice(i + 2, end === -1 ? n : end).trim();
      i = end === -1 ? n : end + 1;
      // 宽松匹配：向上找到同名标签再出栈；找不到就忽略这个闭合标签
      for (let k = stack.length - 1; k > 0; k -= 1) {
        if (stack[k].tag === name) {
          stack.length = k;
          break;
        }
      }
      continue;
    }
    if (src[i] === '<' && /[A-Za-z]/.test(src[i + 1] || '')) {
      const start = i;
      i += 1;
      let tag = '';
      while (i < n && /[A-Za-z0-9_\-.:]/.test(src[i])) tag += src[i++];
      const attrs = [];
      let selfClose = false;
      for (;;) {
        while (i < n && /\s/.test(src[i])) i += 1;
        if (i >= n) break;
        if (src.startsWith('/>', i)) {
          selfClose = true;
          i += 2;
          break;
        }
        if (src[i] === '>') {
          i += 1;
          break;
        }
        let name = '';
        while (i < n && !/[\s=>]/.test(src[i]) && !src.startsWith('/>', i)) {
          if (src.startsWith('{{', i)) {
            const e = skipMustache(i);
            name += src.slice(i, e);
            i = e;
          } else name += src[i++];
        }
        while (i < n && /\s/.test(src[i])) i += 1;
        let value = null;
        if (src[i] === '=') {
          i += 1;
          while (i < n && /\s/.test(src[i])) i += 1;
          const q = src[i];
          if (q === '"' || q === "'") {
            let j = i + 1;
            while (j < n && src[j] !== q) {
              if (src.startsWith('{{', j)) {
                // 表达式里可以出现另一种引号，但不会出现同种引号
                const e = src.indexOf('}}', j + 2);
                const closeQuote = src.indexOf(q, j);
                if (e !== -1 && (closeQuote === -1 || closeQuote > e)) {
                  j = e + 2;
                  continue;
                }
              }
              j += 1;
            }
            value = src.slice(i + 1, j);
            i = j + 1;
          } else {
            let j = i;
            while (j < n && !/[\s>]/.test(src[j]) && !src.startsWith('/>', j)) j += 1;
            value = src.slice(i, j);
            i = j;
          }
        }
        if (name) attrs.push({ name, value });
      }
      const node = { type: 'el', tag, attrs, children: [], line: lineAt(start), file };
      top().children.push(node);
      if (tag === 'wxs' && !selfClose) {
        const end = src.indexOf('</wxs>', i);
        node.content = src.slice(i, end === -1 ? n : end);
        i = end === -1 ? n : end + 6;
        continue;
      }
      if (!selfClose && !VOID_TAGS.has(tag)) stack.push(node);
      continue;
    }
    // 文本：读到下一个标签开始（{{ }} 里的 < 不算）
    let j = i;
    while (j < n) {
      if (src.startsWith('{{', j)) {
        j = skipMustache(j);
        continue;
      }
      // 只在主循环能处理的位置停下（</、<!--、<字母），否则 `<!DOCTYPE` / `<!- x -->` 会让 i 原地不动、死循环
      if (src[j] === '<' && (src[j + 1] === '/' || src.startsWith('<!--', j) || /[A-Za-z]/.test(src[j + 1] || ''))) break;
      j += 1;
    }
    if (j === i) j = i + 1; // 兜底：保证前进
    const text = src.slice(i, j);
    if (text.trim()) top().children.push({ type: 'text', text });
    i = j;
  }
  return root;
}

/* ---------------- 代码生成 ---------------- */

const J = JSON.stringify;

// 把含 {{ }} 的字符串拆成片段
function splitMustache(str) {
  const parts = [];
  let i = 0;
  while (i < str.length) {
    const s = str.indexOf('{{', i);
    if (s === -1) {
      parts.push({ text: str.slice(i) });
      break;
    }
    if (s > i) parts.push({ text: str.slice(i, s) });
    const e = str.indexOf('}}', s + 2);
    if (e === -1) {
      parts.push({ text: str.slice(s) });
      break;
    }
    parts.push({ expr: str.slice(s + 2, e) });
    i = e + 2;
  }
  return parts;
}

// 小程序表达式的成员访问 / 调用自动可选链化：a.b → a?.b，a[b] → a?.[b]，f(x) → f?.(x)
// （https://developers.weixin.qq.com/miniprogram/dev/reference/wxml/expression.html「自动可选链化」）
const NOT_CALLEE = new Set(['typeof', 'void', 'in', 'instanceof', 'new', 'delete', 'return']);
function optionalChain(expr) {
  let out = '';
  let prev = ''; // 上一个有效记号的类别：'id' | 'num' | ')' | ']' | 'op' | ''
  let prevWord = '';
  for (let i = 0; i < expr.length; ) {
    const c = expr[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < expr.length && expr[j] !== c) j += expr[j] === '\\' ? 2 : 1;
      out += expr.slice(i, j + 1);
      i = j + 1;
      prev = 'str';
      continue;
    }
    if (/\s/.test(c)) {
      out += c;
      i += 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < expr.length && /[\w$]/.test(expr[j])) j += 1;
      prevWord = expr.slice(i, j);
      out += prevWord;
      i = j;
      prev = 'id';
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(expr[i + 1] || '') && prev !== 'id' && prev !== ')' && prev !== ']')) {
      let j = i;
      while (j < expr.length && /[\w.]/.test(expr[j])) j += 1;
      out += expr.slice(i, j);
      i = j;
      prev = 'num';
      continue;
    }
    const operand = prev === 'id' || prev === ')' || prev === ']' || prev === 'str';
    if (c === '.' && expr.startsWith('...', i)) {
      out += '...';
      i += 3;
      prev = 'op';
      continue;
    }
    if (c === '.' && operand) out += '?.';
    else if (c === '[' && operand) out += '?.[';
    else if (c === '(' && (prev === ')' || prev === ']' || (prev === 'id' && !NOT_CALLEE.has(prevWord)))) out += '?.(';
    else out += c;
    prev = c === ')' ? ')' : c === ']' ? ']' : 'op';
    i += 1;
  }
  return out;
}

function exprCode(expr, asObject) {
  const body = asObject ? `({${optionalChain(expr)}})` : `(${optionalChain(expr)})`;
  const code = `__h.x(function(){return ${body};})`;
  // 只编译不执行：表达式有语法错误时换成一条警告，而不是让整个 bundle 解析失败
  try {
    // eslint-disable-next-line no-new-func
    new Function('__h', 'return ' + code);
  } catch (e) {
    return `(__h.warn(${J('WXML 表达式语法错误 / WXML expression syntax error: {{' + expr + '}} ' + e.message)}), undefined)`;
  }
  return code;
}

// 属性值 → JS 表达式代码。单个 {{}} 保留原始类型，混合文本拼成字符串。
function valueCode(value, asObject) {
  if (value === null || value === undefined) return 'true'; // 无值属性，如 disabled
  const parts = splitMustache(value);
  if (parts.length === 1 && parts[0].expr !== undefined) return exprCode(parts[0].expr, asObject);
  if (parts.every((p) => p.text !== undefined)) return J(value);
  return `__h.cat([${parts.map((p) => (p.text !== undefined ? J(p.text) : exprCode(p.expr))).join(',')}])`;
}

const EVENT_RE = /^(capture-bind|capture-catch|mut-bind|bind|catch)(?::)?([A-Za-z][\w-]*)$/;
const EVENT_FLAG = { bind: 0, catch: 1, 'capture-bind': 2, 'capture-catch': 3, 'mut-bind': 4 };

function createCompiler(file, readFile) {
  let uid = 0;
  const templates = [];
  const imports = [];
  const wxs = [];
  const includeStack = [file];

  function attr(node, name) {
    const a = node.attrs.find((x) => x.name === name);
    return a ? a : null;
  }

  function genChildren(nodes, scopeVar) {
    const out = [];
    for (let k = 0; k < nodes.length; k += 1) {
      const node = nodes[k];
      if (node.type === 'el' && attr(node, 'wx:if') && !(attr(node, 'wx:for') || attr(node, 'wx:for-items'))) {
        // 收集 if / elif / else 链
        const chain = [node];
        while (k + 1 < nodes.length) {
          const nx = nodes[k + 1];
          if (nx.type === 'el' && (attr(nx, 'wx:elif') || attr(nx, 'wx:else'))) {
            chain.push(nx);
            k += 1;
            if (attr(nx, 'wx:else')) break;
          } else break;
        }
        let code = '[]';
        const chainId = 'if' + ++uid;
        for (let c = chain.length - 1; c >= 0; c -= 1) {
          const it = chain[c];
          const cond = attr(it, 'wx:if') || attr(it, 'wx:elif');
          // 每个分支带隐式 key：分支出现 / 消失时，后面的兄弟节点（尤其是自定义组件）不会错位重建
          const body = `__h.k(${J(chainId + ':' + c)}, ${genNode(it, scopeVar)})`;
          code = cond ? `(${valueCode(cond.value)} ? ${body} : ${code})` : body;
        }
        out.push(code);
      } else if (node.type === 'el' && (attr(node, 'wx:elif') || attr(node, 'wx:else'))) {
        // 孤立的 elif/else：小程序编译会报错，这里忽略
        continue;
      } else {
        out.push(genNode(node, scopeVar));
      }
    }
    return `[${out.join(',')}]`;
  }

  function genNode(node, scopeVar) {
    if (node.type === 'text') return `__h.t(${valueCode(node.text)})`;
    const forAttr = attr(node, 'wx:for') || attr(node, 'wx:for-items');
    if (forAttr) {
      const itemName = (attr(node, 'wx:for-item') || { value: 'item' }).value;
      const indexName = (attr(node, 'wx:for-index') || { value: 'index' }).value;
      const keyAttr = attr(node, 'wx:key');
      const inner = `__s${++uid}`;
      // wx:for 与 wx:if 写在同一个节点上时，条件按每一项求值
      const cond = attr(node, 'wx:if');
      const body = cond ? `(${valueCode(cond.value)} ? ${genElement(node, inner)} : [])` : genElement(node, inner);
      return `__h.f(${valueCode(forAttr.value)}, function(__it, __ix){ var ${inner} = __h.sub(${scopeVar}, ${J(itemName)}, __it, ${J(indexName)}, __ix); with(${inner}){ return ${body}; } }, ${keyAttr ? J(keyAttr.value) : 'null'})`;
    }
    return genElement(node, scopeVar);
  }

  function genElement(node, scopeVar) {
    const tag = node.tag;
    if (tag === 'block') return genChildren(node.children, scopeVar);
    if (tag === 'import') {
      const src = attr(node, 'src');
      if (src) imports.push(src.value);
      return '[]';
    }
    if (tag === 'include') {
      const src = attr(node, 'src');
      if (!src || !readFile) return '[]';
      const target = readFile.resolve(includeStack[includeStack.length - 1], src.value);
      if (includeStack.includes(target)) return '[]';
      const text = readFile(target);
      if (text == null) return `__h.warn(${J('include 找不到文件：' + src.value)})`;
      const ast = parse(text, target);
      // include 不带入 template 和 wxs 定义
      const kids = ast.children.filter((c) => !(c.type === 'el' && (c.tag === 'template' && attr(c, 'name'))));
      includeStack.push(target);
      const code = genChildren(kids.filter((c) => !(c.type === 'el' && c.tag === 'wxs')), scopeVar);
      includeStack.pop();
      return code;
    }
    if (tag === 'wxs') {
      const mod = attr(node, 'module');
      const src = attr(node, 'src');
      if (mod) wxs.push({ module: mod.value, src: src ? src.value : null, inline: src ? null : node.content || '' });
      return '[]';
    }
    if (tag === 'template') {
      const name = attr(node, 'name');
      if (name) {
        const s = `__s${++uid}`;
        templates.push(`__T[${J(name.value)}] = function(${s}){ with(${s}){ return ${genChildren(node.children, s)}; } };`);
        return '[]';
      }
      const is = attr(node, 'is');
      const data = attr(node, 'data');
      const dataCode = data ? valueCode(data.value, true) : '{}';
      return `__h.tpl(__F, ${is ? valueCode(is.value) : '""'}, ${dataCode})`;
    }
    if (tag === 'slot') {
      const name = attr(node, 'name');
      return `__h.slot(${name ? valueCode(name.value) : '""'})`;
    }

    const props = [];
    const events = [];
    let keyCode = 'undefined';
    for (const a of node.attrs) {
      if (a.name.startsWith('wx:')) {
        if (a.name === 'wx:key') keyCode = J(a.value);
        continue;
      }
      const ev = EVENT_RE.exec(a.name);
      if (ev) {
        events.push(`[${J(ev[2])},${valueCode(a.value)},${EVENT_FLAG[ev[1]]}]`);
        continue;
      }
      props.push(`${J(a.name)}:${valueCode(a.value)}`);
    }
    const kids = genChildren(node.children, scopeVar);
    return `__h.e(${J(tag)},{${props.join(',')}},[${events.join(',')}],${kids},${J(node.line)})`;
  }

  return {
    run(src) {
      const ast = parse(src, file);
      const render = genChildren(ast.children, '__s0');
      return (
        `(function(__h){ var __T = {}; var __F = ${J(file)};\n` +
        templates.join('\n') +
        `\nreturn { file: __F, templates: __T, imports: ${J(imports)}, wxs: ${J(wxs)}, render: function(__s0){ with(__s0){ return ${render}; } } };\n})`
      );
    }
  };
}

/**
 * 编译一个 wxml 文件。
 * readFile(path) 返回文本或 null；readFile.resolve(from, rel) 返回规范化路径。
 */
function compile(src, file, readFile) {
  return createCompiler(file, readFile).run(src);
}

module.exports = { parse, compile, splitMustache };
