#!/usr/bin/env node
'use strict';
/**
 * 模块规范检查：把 docs/CONVENTIONS.md 里能机器判定的规则变成检查项，CI 里每次都跑。
 *
 * 模块 = 仓库根目录下的普通文件夹（docs、scripts、tools、node_modules 与 . 开头的除外；指向文件夹的符号链接也算）。
 *
 * 错误（退出码 1）：
 *   readme-zh / readme-en   缺 README.md / README.en.md                         （约定 §1）
 *   package-json            缺 package.json 或不是合法 JSON                       （§1）
 *   package-fields          name、version、private: true、license: MIT 不齐       （§1）
 *   test-script             scripts.test 缺失、不是直接用 node 运行，或者写的测试文件 / glob 一个都对不上
 *                           （§8：不需要 npm install；node --test 的 glob 没匹配到文件时也显示通过）
 *   runtime-deps            声明了运行时 dependencies                             （§2：双击可用 / 小程序无 npm 依赖）
 *   tests-exist             test/ 下没有 *.test.js                                （§8）
 *   remote-resource         HTML / CSS 从网络加载脚本、样式、字体、图片等，或 <base> 指向网络 （§2：不加载 CDN，断网可用）
 *   module-script           HTML 用了 <script type="module">                      （§2：file:// 下会被拦截）
 *   csp                     页面没有 CSP；或者 CSP 的 default-src 不只是 'self'；或者除 connect-src 以外的
 *                           指令放开了网络来源（*、https:、具体域名等）            （§3）
 *   check-error             文件读不了、太大等原因没能检查                         （检查不完整不能算通过）
 * 警告（只提示；--strict 时也算错误）：
 *   csp-unsafe-eval         CSP 放开了 'unsafe-eval'                              （§3：不用 eval）
 *   readme-sections         README.md 缺少约定的章节                              （§9）
 *   lib-license             lib/ 里找不到第三方库的许可证文件                     （§10 / CONTRIBUTING）
 *   screenshot-size         docs/screenshots/ 里的图片超过 300KB                  （§8）
 *
 * HTML 按 HTML 规范的分词方式读：注释（含 <!--> 与 --!> 结尾）、script / style / textarea / title 里的原始文本
 * 不当成标签；style 里的内容按 CSS 检查。
 *
 * 用法：
 *   node scripts/check-modules.js              检查全部模块
 *   node scripts/check-modules.js a b          只检查指定模块
 *   --strict   警告也算错误
 *   --json     输出 JSON
 *   -h, --help 显示帮助
 * 退出码：0 没有错误；1 有错误；2 用法错误（参数写错、指定的模块不存在）。
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SKIP_TOP = new Set(['node_modules', 'docs', 'scripts', 'tools', 'coverage']);
// 遍历模块文件时跳过的目录
const SKIP_WALK = new Set(['node_modules', '.git', 'coverage', 'test-results', 'playwright-report']);
// 这些目录里的页面不是给用户打开的，不要求 CSP
const NON_PAGE_DIRS = new Set(['docs', 'test', 'tests', 'lib', 'vendor']);
const SCREENSHOT_LIMIT = 300 * 1024;
// 超过这个大小的 HTML / CSS 不检查（报 check-error），避免异常文件拖垮 CI
const MAX_CHECK_BYTES = 16 * 1024 * 1024;
// 约定 §9 里每个模块都适用的章节（截图、配置说明、数据与备份、第三方库只对部分模块适用，不查）
const README_SECTIONS = ['快速开始', '常见问题', '路线图', '已知问题', '自测结果', '许可证'];
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const NPM_NAME_RE = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

class UsageError extends Error {}

// 命令行输出中英双语（约定 §0）：中文在前，英文在后，用「 / 」隔开。说明以文件位置（rel、rel:行号）开头时，
// 位置只写一次，英文接着位置往下说；路径、列表等结尾只写一次，放在英文后面。英文的单复数用 count
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

// ---------------------------------------------------------------------------
// 文件系统
// ---------------------------------------------------------------------------

function statOrNull(abs) {
  try {
    return fs.statSync(abs);
  } catch (e) {
    return null;
  }
}

/** 列出全部模块（已排序）。指向文件夹的符号链接也算模块 */
function discoverModules(root = ROOT) {
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => !SKIP_TOP.has(d.name) && !d.name.startsWith('.'))
    .filter(
      (d) => d.isDirectory() || (d.isSymbolicLink() && (statOrNull(path.join(root, d.name)) || {}).isDirectory?.())
    )
    .map((d) => d.name)
    .sort();
}

/**
 * 模块内的全部文件（相对模块目录，/ 分隔）。跟随符号链接（页面可能是链接过来的），
 * 按真实路径去重，链接成环也不会死循环；坏链接记进 broken。
 */
function walkFiles(dir) {
  const files = [];
  const broken = [];
  const seenDirs = new Set();
  const walk = (rel) => {
    const abs = path.join(dir, rel);
    let real;
    try {
      real = fs.realpathSync(abs);
    } catch (e) {
      broken.push(rel);
      return;
    }
    if (seenDirs.has(real)) return;
    seenDirs.add(real);
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${entry.name}` : entry.name;
      let isDir = entry.isDirectory();
      let isFile = entry.isFile();
      if (entry.isSymbolicLink()) {
        const st = statOrNull(path.join(dir, childRel));
        if (!st) {
          broken.push(childRel);
          continue;
        }
        isDir = st.isDirectory();
        isFile = st.isFile();
      }
      if (isDir) {
        if (SKIP_WALK.has(entry.name) || entry.name.startsWith('.')) continue;
        walk(childRel);
      } else if (isFile) files.push(childRel);
    }
  };
  walk('');
  return { files: files.sort(), broken };
}

/** 读文本：认 UTF-8 / UTF-16 的 BOM（BOM 本身去掉），其余按 UTF-8 */
function readText(abs) {
  const buf = fs.readFileSync(abs);
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2, buf.length - (buf.length % 2)).toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) {
    return Buffer.from(buf.subarray(2, buf.length - (buf.length % 2)))
      .swap16()
      .toString('utf16le');
  }
  return buf.toString('utf8');
}

// ---------------------------------------------------------------------------
// 文本工具
// ---------------------------------------------------------------------------

/** 行号查找：先记下每行的起点，再二分查找，长文件上也是线性时间 */
function lineIndex(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return (offset) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
}

const ENTITIES = {
  quot: '"',
  apos: "'",
  amp: '&',
  lt: '<',
  gt: '>',
  nbsp: '\u00a0',
  sol: '/',
  colon: ':',
  lpar: '(',
  rpar: ')'
};

/** 解码属性值里的字符引用（&quot; &#39; &#x2F; 等）：DevTools 复制出来的 HTML 常带这些 */
function decodeEntities(value) {
  return String(value).replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|([a-z]{2,8}));?/gi, (all, dec, hex, name) => {
    if (dec || hex) {
      const code = dec ? Number(dec) : parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    }
    const v = ENTITIES[name.toLowerCase()];
    return v === undefined ? all : v;
  });
}

/** 去掉开头的空白和控制字符（浏览器解析 URL 前也会去掉） */
function trimLeadingControls(value) {
  const s = String(value);
  let i = 0;
  while (i < s.length && s.charCodeAt(i) <= 0x20) i++;
  return s.slice(i);
}

// 网络地址：http(s)://、协议相对的 //，以及 ws(s)://
const isRemoteUrl = (url) => /^(?:(?:https?|wss?):)?\/\//i.test(trimLeadingControls(url));

// ---------------------------------------------------------------------------
// CSS
// ---------------------------------------------------------------------------

/** 去掉 CSS 注释，保留换行，行号才对得上 */
function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

/**
 * CSS 里从网络加载的地址：url(...)、@import（引号后面可以不带空格）、image-set() 里的字符串。
 * @namespace 里的 url(...) 只是命名空间标识，浏览器不会去下载，不算。
 */
function findRemoteInCss(css, offsetLine = 0) {
  const hits = [];
  const text = stripCssComments(css).replace(/@namespace\b[^;]*;?/gi, (m) => m.replace(/[^\n]/g, ' '));
  const lineAt = lineIndex(text);
  const add = (index, url) => {
    if (isRemoteUrl(url)) hits.push({ line: offsetLine + lineAt(index), url: url.trim() });
  };
  const urlRe = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;
  const importRe = /@import\s*(['"])([^'"]*)\1/gi;
  const imageSetRe = /(?:-webkit-)?image-set\(([^)]*)\)/gi;
  let m;
  while ((m = urlRe.exec(text))) add(m.index, m[2]);
  while ((m = importRe.exec(text))) add(m.index, m[2]);
  while ((m = imageSetRe.exec(text))) {
    const strRe = /(['"])([^'"]*)\1/g;
    let s;
    while ((s = strRe.exec(m[1]))) add(m.index, s[2]);
  }
  return hits.sort((a, b) => a.line - b.line);
}

// ---------------------------------------------------------------------------
// HTML 分词
// ---------------------------------------------------------------------------

// 内容是原始文本、里面不会再出现标签的元素。noscript 不算：浏览器禁用脚本时会解析里面的标签，
// 统计代码常用 <noscript><img src="https://..."></noscript> 埋点
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'xmp', 'noembed', 'noframes', 'iframe']);

/** 注释的结束位置（指向 > 后面）：<!--> 与 <!---> 立即结束，其余找 --> 或 --!>，没有就到文件末尾 */
function commentEnd(text, start) {
  const body = start + 4;
  if (text.startsWith('>', body)) return body + 1;
  if (text.startsWith('->', body)) return body + 2;
  const a = text.indexOf('-->', body);
  const b = text.indexOf('--!>', body);
  if (a < 0 && b < 0) return text.length;
  if (a < 0) return b + 4;
  if (b < 0) return a + 3;
  return Math.min(a + 3, b + 4);
}

/**
 * 从 lt（指向 <）开始读一个起始标签。按规范的属性读法：属性名读到空白、/、>、= 为止；
 * 值可以带单引号、双引号或不带引号（不带引号时读到空白或 > 为止，中间的引号算值的一部分）。
 * @returns {{name: string, attrs: object, end: number} | null}
 */
function readStartTag(text, lt) {
  const nameMatch = /^[a-zA-Z][^\s/>]*/.exec(text.slice(lt + 1, lt + 1 + 256));
  if (!nameMatch) return null;
  const name = nameMatch[0].toLowerCase();
  const attrs = {};
  let i = lt + 1 + nameMatch[0].length;
  const n = text.length;
  const isSpace = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f';
  while (i < n) {
    while (i < n && (isSpace(text[i]) || text[i] === '/')) i++;
    if (i >= n) break;
    if (text[i] === '>') return { name, attrs, end: i + 1 };
    let j = i;
    while (j < n && !isSpace(text[j]) && text[j] !== '/' && text[j] !== '>' && (text[j] !== '=' || j === i)) j++;
    const attrName = text.slice(i, j).toLowerCase();
    i = j;
    while (i < n && isSpace(text[i])) i++;
    let value = '';
    if (text[i] === '=') {
      i++;
      while (i < n && isSpace(text[i])) i++;
      const q = text[i];
      if (q === '"' || q === "'") {
        const close = text.indexOf(q, i + 1);
        const stop = close < 0 ? n : close;
        value = text.slice(i + 1, stop);
        i = stop + 1;
      } else {
        let k = i;
        while (k < n && !isSpace(text[k]) && text[k] !== '>') k++;
        value = text.slice(i, k);
        i = k;
      }
    }
    if (attrName && !(attrName in attrs)) attrs[attrName] = decodeEntities(value);
  }
  return { name, attrs, end: n };
}

/** 原始文本元素的结束标签 </name（后面跟空白、/ 或 >）的位置；没有时到文件末尾 */
function rawTextEnd(text, from, name) {
  const re = new RegExp(`</${name}(?=[\\s/>])`, 'ig');
  re.lastIndex = from;
  const m = re.exec(text);
  if (!m) return { contentEnd: text.length, next: text.length };
  const gt = text.indexOf('>', m.index);
  return { contentEnd: m.index, next: gt < 0 ? text.length : gt + 1 };
}

/**
 * 把 HTML 拆成起始标签与 <style> 内容。
 * @returns {{tags: {name, attrs, index, inHead}[], styles: {css, index}[]}}
 */
function tokenizeHtml(text) {
  const tags = [];
  const styles = [];
  let pos = 0;
  let inHead = true;
  while (pos < text.length) {
    const lt = text.indexOf('<', pos);
    if (lt < 0) break;
    if (text.startsWith('<!--', lt)) {
      pos = commentEnd(text, lt);
      continue;
    }
    if (text[lt + 1] === '!' || text[lt + 1] === '?') {
      const gt = text.indexOf('>', lt);
      pos = gt < 0 ? text.length : gt + 1;
      continue;
    }
    if (text[lt + 1] === '/') {
      const end = /^<\/([a-zA-Z][^\s/>]*)/.exec(text.slice(lt, lt + 260));
      if (end && end[1].toLowerCase() === 'head') inHead = false;
      const gt = text.indexOf('>', lt);
      pos = gt < 0 ? text.length : gt + 1;
      continue;
    }
    const tag = readStartTag(text, lt);
    if (!tag) {
      pos = lt + 1;
      continue;
    }
    if (tag.name === 'body') inHead = false;
    tags.push({ name: tag.name, attrs: tag.attrs, index: lt, inHead });
    pos = tag.end;
    if (RAW_TEXT.has(tag.name)) {
      const { contentEnd, next } = rawTextEnd(text, pos, tag.name);
      // CSS 把 <!-- 和 --> 当成可以忽略的记号，里面的规则照样生效，所以 <style> 的内容不去掉 HTML 注释
      if (tag.name === 'style') styles.push({ css: text.slice(pos, contentEnd), index: pos });
      pos = next;
    }
  }
  return { tags, styles };
}

// ---------------------------------------------------------------------------
// CSP
// ---------------------------------------------------------------------------

// 会去加载资源的指令（connect-src 以外）：用来判断有没有放开网络来源
const FETCH_DIRECTIVES = [
  'script-src',
  'script-src-elem',
  'script-src-attr',
  'style-src',
  'style-src-elem',
  'style-src-attr',
  'img-src',
  'font-src',
  'media-src',
  'object-src',
  'frame-src',
  'child-src',
  'worker-src',
  'manifest-src'
];
// 指令没写时按什么回退（CSP Level 3）
const FALLBACK = {
  'script-src-elem': ['script-src'],
  'script-src-attr': ['script-src'],
  'style-src-elem': ['style-src'],
  'style-src-attr': ['style-src'],
  'frame-src': ['child-src'],
  'worker-src': ['child-src', 'script-src']
};

/** 解析一条策略：{ 指令: [来源...] }；同名指令只认第一个（浏览器也是） */
function parsePolicy(content) {
  const policy = {};
  for (const part of String(content).split(';')) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const name = tokens[0].toLowerCase();
    if (!(name in policy)) policy[name] = tokens.slice(1).map((t) => t.toLowerCase());
  }
  return policy;
}

function sourcesFor(policy, directive) {
  for (const d of [directive, ...(FALLBACK[directive] || []), 'default-src']) if (d in policy) return policy[d];
  return null; // 这条策略对它没有限制
}

/** 一个来源能不能访问网络：*、http(s)/ws(s) 协议来源、具体域名都算；'self'、'none'、关键字、data:、blob: 不算 */
function isNetworkSource(src) {
  if (/^'/.test(src)) return false;
  if (/^(?:data|blob|mediastream|filesystem):$/.test(src)) return false;
  return true;
}

/**
 * 检查页面的全部 CSP（多个 <meta> 同时生效，一个请求要每条策略都允许才放行）。
 * @returns {[string, string][]} [规则, 说明]
 */
function checkCsp(rel, metas, lineAt) {
  if (!metas.length) {
    return [
      [
        'csp',
        `${rel} 缺少 Content-Security-Policy（<meta http-equiv="Content-Security-Policy" content="default-src 'self'">）` +
          " / has no Content-Security-Policy <meta> tag (at least default-src 'self')"
      ]
    ];
  }
  const policies = metas.map((m) => ({ ...m, policy: parsePolicy(m.content) }));
  const problems = [];
  const restricting = policies.filter((p) => 'default-src' in p.policy);
  if (!restricting.length) {
    problems.push([
      'csp',
      `${rel}:${lineAt(metas[0].index)} CSP 里没有 default-src，约定要求至少写 default-src 'self' / ` +
        "the CSP has no default-src; the conventions require at least default-src 'self'"
    ]);
  } else if (!restricting.some((p) => p.policy['default-src'].every((s) => !isNetworkSource(s)))) {
    const first = restricting[0];
    const extra = first.policy['default-src'].filter(isNetworkSource);
    problems.push([
      'csp',
      `${rel}:${lineAt(first.index)} default-src 放开了网络来源（${extra.join(' ')}）；约定要求 default-src 'self'，` +
        `确实要调外部接口的写在 connect-src / default-src allows network sources (${extra.join(' ')}); ` +
        "the conventions require default-src 'self', and external APIs belong in connect-src"
    ]);
  }
  for (const directive of FETCH_DIRECTIVES) {
    // 每条策略都放开时才真的放开
    const open = policies.map((p) => ({ p, s: sourcesFor(p.policy, directive) }));
    if (open.every(({ s }) => s === null || s.some(isNetworkSource))) {
      const explicit = open.find(({ s, p }) => s && directive in p.policy && s.some(isNetworkSource));
      if (!explicit) continue; // 没有任何一条明确放开（例如完全没写 default-src），上面已经报过
      const sources = explicit.s.filter(isNetworkSource).join(' ');
      problems.push([
        'csp',
        `${rel}:${lineAt(explicit.p.index)} ${directive} 放开了网络来源（${sources}），网页模块不能从网络加载资源（约定 §2、§3） / ` +
          `${directive} allows network sources (${sources}); web modules must not load resources from the network ` +
          '(conventions §2, §3)'
      ]);
    }
  }
  const evalMeta = policies.find((p) => Object.values(p.policy).some((s) => s.includes("'unsafe-eval'")));
  if (evalMeta) {
    problems.push([
      'csp-unsafe-eval',
      `${rel}:${lineAt(evalMeta.index)} CSP 放开了 'unsafe-eval' / the CSP allows 'unsafe-eval'`
    ]);
  }
  return problems;
}

// ---------------------------------------------------------------------------
// HTML 检查
// ---------------------------------------------------------------------------

// <link> 里这些 rel 不会去下载资源（只是元信息或导航提示），可以写外部链接
const PASSIVE_LINK_RELS = new Set([
  'canonical',
  'alternate',
  'author',
  'license',
  'help',
  'bookmark',
  'me',
  'next',
  'prev',
  'search',
  'privacy-policy',
  'terms-of-service',
  'external',
  'nofollow',
  'noopener',
  'noreferrer',
  'opener',
  'tag',
  'pingback',
  'webmention'
]);
// 这些元素的 src / href 会被浏览器加载
const SRC_TAGS = new Set(['img', 'iframe', 'source', 'video', 'audio', 'embed', 'track', 'input', 'frame', 'script']);
const HREF_TAGS = new Set(['image', 'use', 'feimage', 'script']);

const srcsetRemote = (value) =>
  value !== undefined &&
  String(value)
    .split(',')
    .some((part) => isRemoteUrl(part.trim()));

/** 检查一个 HTML 文件，返回问题列表 [规则, 说明] */
function checkHtml(rel, html, { requireCsp }) {
  const problems = [];
  const lineAt = lineIndex(html);
  const { tags, styles } = tokenizeHtml(html);
  const metas = [];
  for (const { name, attrs, index, inHead } of tags) {
    const line = lineAt(index);
    const remote = (attr) => attrs[attr] !== undefined && isRemoteUrl(attrs[attr]);
    const report = (what) => problems.push(['remote-resource', `${rel}:${line} <${name}> ${what}`]);

    if (name === 'script' && (attrs.type || '').trim().toLowerCase() === 'module') {
      problems.push([
        'module-script',
        `${rel}:${line} <script type="module"> 在双击打开（file://）时会被浏览器拦截 / ` +
          'is blocked by the browser when the page is opened by double-clicking (file://)'
      ]);
    }
    if (name === 'link') {
      const rels = (attrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
      const passive = rels.length > 0 && rels.every((r) => PASSIVE_LINK_RELS.has(r));
      if (!passive && (remote('href') || srcsetRemote(attrs.imagesrcset))) {
        report(`rel="${attrs.rel || ''}" 从网络加载 / loads from the network: ${attrs.href || attrs.imagesrcset}`);
      }
    } else if (name === 'base' && remote('href')) {
      report(
        '指向网络地址，页面里所有相对路径都会从网络加载 / ' +
          `points to a network address, so every relative path on the page loads from the network: ${attrs.href}`
      );
    } else {
      if (SRC_TAGS.has(name) && remote('src')) report(`从网络加载 / loads from the network: ${attrs.src}`);
      if (HREF_TAGS.has(name) && (remote('href') || remote('xlink:href'))) {
        report(`从网络加载 / loads from the network: ${attrs.href || attrs['xlink:href']}`);
      }
      if (srcsetRemote(attrs.srcset)) report('srcset 从网络加载 / srcset loads from the network');
      if (remote('poster')) report(`poster 从网络加载 / poster loads from the network: ${attrs.poster}`);
      if (name === 'object' && remote('data')) report(`从网络加载 / loads from the network: ${attrs.data}`);
      if (remote('background'))
        report(`background 从网络加载 / background loads from the network: ${attrs.background}`);
    }
    if (name === 'meta' && (attrs['http-equiv'] || '').toLowerCase() === 'content-security-policy' && inHead) {
      metas.push({ content: attrs.content || '', index });
    }
    if (attrs.style !== undefined) {
      for (const hit of findRemoteInCss(attrs.style)) {
        problems.push([
          'remote-resource',
          `${rel}:${line} style 属性从网络加载 / style attribute loads from the network: ${hit.url}`
        ]);
      }
    }
  }
  for (const style of styles) {
    const startLine = lineAt(style.index);
    for (const hit of findRemoteInCss(style.css)) {
      problems.push([
        'remote-resource',
        `${rel}:${startLine + hit.line - 1} <style> 从网络加载 / loads from the network: ${hit.url}`
      ]);
    }
  }
  if (requireCsp) problems.push(...checkCsp(rel, metas, lineAt));
  return problems;
}

/** 检查 README.md 是否有约定的章节（看标题行） */
function missingReadmeSections(markdown) {
  const headings = markdown
    .replace(/```[\s\S]*?```/g, '')
    .split(/\r?\n/)
    .filter((l) => /^#{1,6}\s/.test(l))
    .join('\n');
  return README_SECTIONS.filter((s) => !headings.includes(s));
}

// ---------------------------------------------------------------------------
// scripts.test
// ---------------------------------------------------------------------------

/** 把命令行拆成参数（支持单双引号） */
function splitCommand(cmd) {
  const args = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(cmd))) args.push(m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3]);
  return args;
}

/** node --test 用的 glob（* 不跨目录，** 跨目录，? 单个字符） */
function testGlobToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === '*' && glob[i + 1] === '*') {
      re += glob[i + 2] === '/' ? '(?:[^/]*/)*' : '.*';
      i += glob[i + 2] === '/' ? 2 : 1;
    } else if (ch === '*') re += '[^/]*';
    else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp('^' + re.replace(/^\\\.\//, '') + '$');
}

/**
 * scripts.test 里写的测试文件 / glob 有没有对上文件。node --test 的 glob 一个都没匹配到时退出码是 0，
 * 会显示通过：例如把 test/ 写成 tests/。
 * @returns {string[]} 对不上的参数
 */
function unmatchedTestArgs(testCmd, files) {
  const args = splitCommand(testCmd);
  if (args[0] !== 'node') return [];
  const unmatched = [];
  const isTest = args.includes('--test');
  for (const a of args.slice(1)) {
    if (a.startsWith('-') || a.includes('=')) continue;
    const rel = a.replace(/^\.\//, '');
    // 只看像路径的参数：--test-reporter spec 这类参数的值不是文件
    if (!/[*?/]/.test(rel) && !/\.(?:c|m)?js$/.test(rel)) continue;
    if (/[*?]/.test(rel)) {
      const re = testGlobToRegExp(rel);
      if (!files.some((f) => re.test(f))) unmatched.push(a);
    } else if (/\.(?:c|m)?js$/.test(rel) || isTest) {
      const exact = files.includes(rel);
      const dir = files.some((f) => f.startsWith(rel.replace(/\/+$/, '') + '/'));
      if (!exact && !dir) unmatched.push(a);
    }
    if (!isTest) break; // node script.js 之后的都是传给脚本的参数
  }
  return unmatched;
}

// ---------------------------------------------------------------------------
// 模块检查
// ---------------------------------------------------------------------------

const RULE_LEVEL = {
  'readme-zh': 'error',
  'readme-en': 'error',
  'package-json': 'error',
  'package-fields': 'error',
  'test-script': 'error',
  'runtime-deps': 'error',
  'tests-exist': 'error',
  'remote-resource': 'error',
  'module-script': 'error',
  csp: 'error',
  'check-error': 'error',
  'csp-unsafe-eval': 'warning',
  'readme-sections': 'warning',
  'lib-license': 'warning',
  'screenshot-size': 'warning'
};

/**
 * 检查一个模块。
 * @returns {{module: string, problems: {rule: string, level: string, message: string}[]}}
 */
function checkModule(root, name) {
  const dir = path.join(root, name);
  const problems = [];
  const add = (rule, message) => problems.push({ rule, level: RULE_LEVEL[rule], message });
  const isFile = (rel) => {
    const st = statOrNull(path.join(dir, rel));
    return Boolean(st && st.isFile());
  };
  const safely = (rel, fn) => {
    try {
      fn();
    } catch (e) {
      add('check-error', `${rel} 没能检查 / could not be checked: ${String(e.message || e).split('\n')[0]}`);
    }
  };

  if (!isFile('README.md')) add('readme-zh', '缺少中文说明 README.md / the Chinese README.md is missing');
  else {
    safely('README.md', () => {
      const missing = missingReadmeSections(readText(path.join(dir, 'README.md')));
      if (missing.length) {
        add('readme-sections', `README.md 缺少章节 / README.md is missing sections: ${missing.join('、')}`);
      }
    });
  }
  if (!isFile('README.en.md')) add('readme-en', '缺少英文说明 README.en.md / the English README.en.md is missing');

  const { files, broken } = walkFiles(dir);
  for (const rel of broken) {
    add('check-error', `${rel} 是坏掉的符号链接，没能检查 / is a broken symbolic link and could not be checked`);
  }

  let pkg = null;
  if (!isFile('package.json')) add('package-json', '缺少 package.json / package.json is missing');
  else {
    try {
      pkg = JSON.parse(readText(path.join(dir, 'package.json')));
      if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
        throw new Error('顶层必须是对象 / the top level must be an object');
      }
    } catch (e) {
      add('package-json', `package.json 不是合法的 JSON / package.json is not valid JSON: ${e.message}`);
      pkg = null;
    }
  }
  if (pkg) {
    // [中文, 英文]：两种语言的写法不一样（括号、顿号），各列一遍
    const fields = [];
    if (typeof pkg.name !== 'string' || !NPM_NAME_RE.test(pkg.name)) {
      fields.push(['name（小写、短横线）', 'name (lowercase, hyphens)']);
    }
    if (typeof pkg.version !== 'string' || !SEMVER_RE.test(pkg.version))
      fields.push(['version（x.y.z）', 'version (x.y.z)']);
    if (pkg.private !== true) fields.push(['private: true', 'private: true']);
    if (pkg.license !== 'MIT') fields.push(['license: "MIT"', 'license: "MIT"']);
    if (fields.length) {
      add(
        'package-fields',
        `package.json 需要：${fields.map((f) => f[0]).join('、')} / package.json needs: ${fields.map((f) => f[1]).join(', ')}`
      );
    }
    const testCmd = pkg.scripts && typeof pkg.scripts.test === 'string' ? pkg.scripts.test.trim() : '';
    if (!testCmd) {
      add(
        'test-script',
        'package.json 缺少 scripts.test（必须是字符串） / package.json has no scripts.test (it must be a string)'
      );
    } else if (!/^node\s/.test(testCmd)) {
      add(
        'test-script',
        'scripts.test 要直接用 node 运行（例如 node --test "test/*.test.js"），现在是 / ' +
          `scripts.test must run node directly (for example node --test "test/*.test.js"); it is now: ${testCmd}`
      );
    } else {
      const unmatched = unmatchedTestArgs(testCmd, files);
      if (unmatched.length) {
        add(
          'test-script',
          `scripts.test 里的 ${unmatched.map((a) => `"${a}"`).join('、')} 没有对上任何文件（node --test 找不到测试时也会显示通过） / ` +
            `scripts.test: no files match ${unmatched.map((a) => `"${a}"`).join(', ')} ` +
            '(node --test also passes when it finds no tests)'
        );
      }
    }
    const deps = pkg.dependencies && typeof pkg.dependencies === 'object' ? Object.keys(pkg.dependencies) : [];
    if (deps.length) {
      add('runtime-deps', `不应声明运行时 dependencies / runtime dependencies are not allowed: ${deps.join(', ')}`);
    }
  }

  if (!files.some((f) => /^test\/(?:.+\/)?[^/]+\.test\.js$/.test(f))) {
    add('tests-exist', 'test/ 下没有 *.test.js 单测 / no *.test.js unit tests under test/');
  }

  for (const rel of files) {
    const lower = rel.toLowerCase();
    const abs = path.join(dir, rel);
    const big = () =>
      fs.statSync(abs).size > MAX_CHECK_BYTES
        ? `${rel} 超过 ${MAX_CHECK_BYTES / 1024 / 1024}MB，没有检查 / ` +
          `is larger than ${MAX_CHECK_BYTES / 1024 / 1024}MB and was not checked`
        : '';
    if (/\.html?$/.test(lower)) {
      safely(rel, () => {
        const tooBig = big();
        if (tooBig) return add('check-error', tooBig);
        const requireCsp = !NON_PAGE_DIRS.has(rel.split('/')[0]);
        for (const [rule, message] of checkHtml(rel, readText(abs), { requireCsp })) add(rule, message);
      });
    } else if (lower.endsWith('.css')) {
      // 只查网页的 .css；小程序的 .wxss 不能引用本地背景图，只能用网络图片或 base64，不按这条查
      safely(rel, () => {
        const tooBig = big();
        if (tooBig) return add('check-error', tooBig);
        for (const hit of findRemoteInCss(readText(abs))) {
          add('remote-resource', `${rel}:${hit.line} 样式从网络加载 / CSS loads from the network: ${hit.url}`);
        }
      });
    } else if (/^docs\/screenshots\/.+\.(?:png|jpe?g|webp|gif)$/.test(lower)) {
      const size = fs.statSync(abs).size;
      if (size > SCREENSHOT_LIMIT) {
        const kb = Math.round(size / 1024);
        add('screenshot-size', `${rel} 有 ${kb}KB，建议小于 300KB / is ${kb}KB; keep it under 300KB`);
      }
    }
  }

  const libFiles = files.filter((f) => f.startsWith('lib/'));
  if (
    libFiles.length &&
    !libFiles.some((f) => /(?:^|\/|\.)(?:license|licence|copying|notice)(?:[.-][^/]*)?$/i.test(f))
  ) {
    add(
      'lib-license',
      'lib/ 里有第三方文件，但找不到许可证文件（LICENSE、xxx.LICENSE.txt 等） / ' +
        'lib/ has third-party files but no license file (LICENSE, xxx.LICENSE.txt, etc.)'
    );
  }
  return { module: name, problems };
}

// ---------------------------------------------------------------------------
// 命令行
// ---------------------------------------------------------------------------

const HELP = `用法：node scripts/check-modules.js [选项] [模块文件夹...]

  --strict   警告也算错误
  --json     输出 JSON
  -h, --help 显示帮助

退出码：0 没有错误，1 有错误，2 用法错误。

Usage: node scripts/check-modules.js [options] [module folders...]

  --strict   treat warnings as errors
  --json     print JSON
  -h, --help show this help

Exit codes: 0 no errors, 1 errors found, 2 usage error.`;

function parseArgs(argv) {
  const args = { modules: [], strict: false, json: false, help: false };
  for (const a of argv) {
    if (a === '--strict') args.strict = true;
    else if (a === '--json') args.json = true;
    else if (a === '-h' || a === '--help') args.help = true;
    else if (a.startsWith('-')) {
      throw new UsageError(`不认识的参数：${a}（--help 查看用法） / unknown argument: ${a} (see --help)`);
    } else args.modules.push(a.replace(/\/+$/, ''));
  }
  return args;
}

/**
 * 命令行入口，返回退出码。
 * @param {string[]} [argv]
 * @param {{root?: string, out?: (s: string) => void, err?: (s: string) => void}} [io]
 */
function main(argv = process.argv.slice(2), io = {}) {
  const root = io.root || ROOT;
  const out = io.out || ((s) => console.log(s));
  const err = io.err || ((s) => console.error(s));
  let args;
  try {
    args = parseArgs(argv);
    if (args.help) {
      out(HELP);
      return 0;
    }
    const all = discoverModules(root);
    const unknown = args.modules.filter((m) => !all.includes(m));
    if (unknown.length) {
      throw new UsageError(
        `不是模块文件夹 / not a module folder: ${unknown.join(', ')}` +
          `（现有 / available: ${all.length ? all.join(', ') : '无 / none'}）`
      );
    }
    args.targets = args.modules.length ? args.modules : all;
  } catch (e) {
    if (e instanceof UsageError) {
      err('模块规范检查 / module check: ' + e.message);
      return 2;
    }
    throw e;
  }

  const results = args.targets.map((m) => checkModule(root, m));
  const counts = { error: 0, warning: 0 };
  for (const r of results) for (const p of r.problems) counts[p.level]++;
  const failing = counts.error + (args.strict ? counts.warning : 0);

  if (args.json) out(JSON.stringify({ results, errors: counts.error, warnings: counts.warning }, null, 2));
  else {
    for (const r of results) {
      if (!r.problems.length) continue;
      out(r.module);
      for (const p of r.problems)
        out(`  ${p.level === 'error' ? '错误 / error' : '警告 / warning'} [${p.rule}] ${p.message}`);
    }
    const zh = results.length
      ? `${results.length} 个模块，错误 ${counts.error} 处，警告 ${counts.warning} 处${args.strict ? '（--strict：警告也算错误）' : ''}。`
      : '还没有模块。';
    const en = results.length
      ? `${count(results.length, 'module')}, ${count(counts.error, 'error')}, ${count(counts.warning, 'warning')}` +
        `${args.strict ? ' (--strict: warnings count as errors)' : ''}.`
      : 'no modules yet.';
    out(`模块规范检查 / module check: ${zh} / ${en}`);
  }
  return failing ? 1 : 0;
}

if (require.main === module) process.exitCode = main();

/** 兼容旧接口：解析一个起始标签的属性（属性名转小写） */
function parseAttrs(tag) {
  const parsed = readStartTag(String(tag), 0);
  return parsed ? parsed.attrs : {};
}

module.exports = {
  discoverModules,
  checkModule,
  checkHtml,
  checkCsp,
  parsePolicy,
  findRemoteInCss,
  tokenizeHtml,
  unmatchedTestArgs,
  missingReadmeSections,
  parseAttrs,
  parseArgs,
  main,
  RULE_LEVEL,
  UsageError
};
