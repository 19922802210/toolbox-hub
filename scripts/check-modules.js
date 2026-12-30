#!/usr/bin/env node
'use strict';
/**
 * 模块规范检查：把 docs/CONVENTIONS.md 里能机器判定的规则变成检查项，CI 里每次都跑。
 *
 * 模块 = 仓库根目录下的普通文件夹（docs、scripts、tools、node_modules 与 . 开头的除外）。
 *
 * 错误（退出码 1）：
 *   readme-zh / readme-en   缺 README.md / README.en.md                         （约定 §1）
 *   package-json            缺 package.json 或不是合法 JSON                       （§1）
 *   package-fields          name、version、private: true、license: MIT 不齐       （§1）
 *   test-script             scripts.test 缺失，或不是直接用 node 运行             （§8：不需要 npm install）
 *   runtime-deps            声明了运行时 dependencies                             （§2：双击可用 / 小程序无 npm 依赖）
 *   tests-exist             test/ 下没有 *.test.js                                （§8）
 *   remote-resource         HTML / CSS 从网络加载脚本、样式、字体、图片等          （§2：不加载 CDN，断网可用）
 *   module-script           HTML 用了 <script type="module">                      （§2：file:// 下会被拦截）
 *   csp                     页面没有带 default-src 的 Content-Security-Policy     （§3）
 * 警告（只提示；--strict 时也算错误）：
 *   package-name            package.json 的 name 与文件夹名不一致
 *   csp-unsafe-eval         CSP 放开了 'unsafe-eval'                              （§3：不用 eval）
 *   readme-sections         README.md 缺少约定的章节                              （§9）
 *   lib-license             lib/ 里找不到第三方库的许可证文件                     （§10 / CONTRIBUTING）
 *   screenshot-size         docs/screenshots/ 里的图片超过 300KB                  （§8）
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
// 约定 §9 里每个模块都适用的章节（截图、配置说明、数据与备份、第三方库只对部分模块适用，不查）
const README_SECTIONS = ['快速开始', '常见问题', '路线图', '已知问题', '自测结果', '许可证'];
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const NPM_NAME_RE = /^(?:@[a-z0-9-~][a-z0-9-._~]*\/)?[a-z0-9-~][a-z0-9-._~]*$/;

class UsageError extends Error {}

/** 列出全部模块（已排序） */
function discoverModules(root = ROOT) {
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !SKIP_TOP.has(d.name) && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort();
}

/** 模块内的全部文件（相对模块目录，/ 分隔） */
function walkFiles(dir) {
  const files = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(dir, rel), { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (SKIP_WALK.has(entry.name) || entry.name.startsWith('.')) continue;
        walk(rel ? `${rel}/${entry.name}` : entry.name);
      } else if (entry.isFile()) files.push(rel ? `${rel}/${entry.name}` : entry.name);
    }
  };
  walk('');
  return files.sort();
}

const isRemoteUrl = (url) => /^(?:https?:)?\/\//i.test(String(url).trim());

/** 去掉 HTML 注释，保留换行，行号才对得上 */
function stripHtmlComments(html) {
  return html.replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

function stripCssComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/** 解析一个起始标签的属性，属性名转小写 */
function parseAttrs(tag) {
  const attrs = {};
  const re = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const body = tag.replace(/^<[a-zA-Z0-9-]+/, '').replace(/\/?>$/, '');
  let m;
  while ((m = re.exec(body))) {
    const value = m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '';
    attrs[m[1].toLowerCase()] = value;
  }
  return attrs;
}

// <link> 里这些 rel 不会去下载资源（只是元信息），可以写外部链接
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
  'search'
]);

/** CSS 里从网络加载的地址：url(...) 与 @import "..." */
function findRemoteInCss(css, offsetLine = 0) {
  const hits = [];
  const text = stripCssComments(css);
  const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)|@import\s+(['"])([^'"]+)\3/gi;
  let m;
  while ((m = re.exec(text))) {
    const url = m[2] || m[4];
    if (isRemoteUrl(url)) hits.push({ line: offsetLine + lineAt(text, m.index), url });
  }
  return hits;
}

/** 检查一个 HTML 文件，返回问题列表 */
function checkHtml(rel, html, { requireCsp }) {
  const problems = [];
  const text = stripHtmlComments(html);
  const tagRe = /<([a-zA-Z][a-zA-Z0-9-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>/g;
  let csp = null;
  let m;
  while ((m = tagRe.exec(text))) {
    const name = m[1].toLowerCase();
    const attrs = parseAttrs(m[0]);
    const line = lineAt(text, m.index);
    const remote = (attr) => attrs[attr] !== undefined && isRemoteUrl(attrs[attr]);
    const srcsetRemote = attrs.srcset !== undefined && attrs.srcset.split(',').some((part) => isRemoteUrl(part.trim()));

    if (name === 'script') {
      if (remote('src')) problems.push(['remote-resource', `${rel}:${line} <script> 从网络加载：${attrs.src}`]);
      if ((attrs.type || '').trim().toLowerCase() === 'module') {
        problems.push(['module-script', `${rel}:${line} <script type="module"> 在双击打开（file://）时会被浏览器拦截`]);
      }
    } else if (name === 'link') {
      const rels = (attrs.rel || '').toLowerCase().split(/\s+/).filter(Boolean);
      const passive = rels.length > 0 && rels.every((r) => PASSIVE_LINK_RELS.has(r));
      if (!passive && remote('href')) {
        problems.push(['remote-resource', `${rel}:${line} <link rel="${attrs.rel || ''}"> 从网络加载：${attrs.href}`]);
      }
    } else if (['img', 'iframe', 'source', 'video', 'audio', 'embed', 'track', 'input'].includes(name)) {
      if (remote('src') || srcsetRemote || remote('poster')) {
        problems.push(['remote-resource', `${rel}:${line} <${name}> 从网络加载资源`]);
      }
    } else if (name === 'object' && remote('data')) {
      problems.push(['remote-resource', `${rel}:${line} <object> 从网络加载：${attrs.data}`]);
    } else if (name === 'meta' && (attrs['http-equiv'] || '').toLowerCase() === 'content-security-policy') {
      csp = { content: attrs.content || '', line };
    }
    if (attrs.style !== undefined) {
      for (const hit of findRemoteInCss(attrs.style)) {
        problems.push(['remote-resource', `${rel}:${line} style 属性从网络加载：${hit.url}`]);
      }
    }
  }
  // <style> 块
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  while ((m = styleRe.exec(text))) {
    const startLine = lineAt(text, m.index + m[0].indexOf('>') + 1) - 1;
    for (const hit of findRemoteInCss(m[1], startLine)) {
      problems.push(['remote-resource', `${rel}:${hit.line} <style> 从网络加载：${hit.url}`]);
    }
  }
  if (requireCsp) {
    if (!csp || !/(?:^|;)\s*default-src\s/i.test(csp.content)) {
      problems.push([
        'csp',
        `${rel} 缺少带 default-src 的 Content-Security-Policy（<meta http-equiv="Content-Security-Policy">）`
      ]);
    } else if (/'unsafe-eval'/i.test(csp.content)) {
      problems.push(['csp-unsafe-eval', `${rel}:${csp.line} CSP 放开了 'unsafe-eval'`]);
    }
  }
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
  'package-name': 'warning',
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
  const exists = (rel) => fs.existsSync(path.join(dir, rel));

  if (!exists('README.md')) add('readme-zh', '缺少中文说明 README.md');
  else {
    const missing = missingReadmeSections(fs.readFileSync(path.join(dir, 'README.md'), 'utf8'));
    if (missing.length) add('readme-sections', `README.md 缺少章节：${missing.join('、')}`);
  }
  if (!exists('README.en.md')) add('readme-en', '缺少英文说明 README.en.md');

  let pkg = null;
  if (!exists('package.json')) add('package-json', '缺少 package.json');
  else {
    try {
      pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
      if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error('顶层必须是对象');
    } catch (e) {
      add('package-json', `package.json 不是合法的 JSON：${e.message}`);
      pkg = null;
    }
  }
  if (pkg) {
    const fields = [];
    if (typeof pkg.name !== 'string' || !NPM_NAME_RE.test(pkg.name)) fields.push('name（小写、短横线）');
    if (typeof pkg.version !== 'string' || !SEMVER_RE.test(pkg.version)) fields.push('version（x.y.z）');
    if (pkg.private !== true) fields.push('private: true');
    if (pkg.license !== 'MIT') fields.push('license: "MIT"');
    if (fields.length) add('package-fields', `package.json 需要：${fields.join('、')}`);
    if (typeof pkg.name === 'string' && NPM_NAME_RE.test(pkg.name) && pkg.name.replace(/^@[^/]+\//, '') !== name) {
      add('package-name', `package.json 的 name「${pkg.name}」与文件夹名「${name}」不一致`);
    }
    const testCmd = pkg.scripts && typeof pkg.scripts.test === 'string' ? pkg.scripts.test.trim() : '';
    if (!testCmd) add('test-script', 'package.json 缺少 scripts.test');
    else if (!/^node\s/.test(testCmd)) {
      add('test-script', `scripts.test 要直接用 node 运行（例如 node --test "test/*.test.js"），现在是：${testCmd}`);
    }
    const deps = pkg.dependencies && typeof pkg.dependencies === 'object' ? Object.keys(pkg.dependencies) : [];
    if (deps.length) add('runtime-deps', `不应声明运行时 dependencies：${deps.join(', ')}`);
  }

  const files = walkFiles(dir);
  if (!files.some((f) => /^test\/(?:.+\/)?[^/]+\.test\.js$/.test(f))) add('tests-exist', 'test/ 下没有 *.test.js 单测');

  for (const rel of files) {
    const lower = rel.toLowerCase();
    if (/\.html?$/.test(lower)) {
      const requireCsp = !NON_PAGE_DIRS.has(rel.split('/')[0]);
      for (const [rule, message] of checkHtml(rel, fs.readFileSync(path.join(dir, rel), 'utf8'), { requireCsp })) {
        add(rule, message);
      }
    } else if (lower.endsWith('.css')) {
      // 只查网页的 .css；小程序的 .wxss 不能引用本地背景图，只能用网络图片或 base64，不按这条查
      for (const hit of findRemoteInCss(fs.readFileSync(path.join(dir, rel), 'utf8'))) {
        add('remote-resource', `${rel}:${hit.line} 样式从网络加载：${hit.url}`);
      }
    } else if (/^docs\/screenshots\/.+\.(?:png|jpe?g|webp|gif)$/.test(lower)) {
      const size = fs.statSync(path.join(dir, rel)).size;
      if (size > SCREENSHOT_LIMIT) add('screenshot-size', `${rel} 有 ${Math.round(size / 1024)}KB，建议小于 300KB`);
    }
  }

  const libFiles = files.filter((f) => f.startsWith('lib/'));
  if (
    libFiles.length &&
    !libFiles.some((f) => /(?:^|\/|\.)(?:license|licence|copying|notice)(?:[.-][^/]*)?$/i.test(f))
  ) {
    add('lib-license', 'lib/ 里有第三方文件，但找不到许可证文件（LICENSE、xxx.LICENSE.txt 等）');
  }
  return { module: name, problems };
}

const HELP = `用法：node scripts/check-modules.js [选项] [模块文件夹...]

  --strict   警告也算错误
  --json     输出 JSON
  -h, --help 显示帮助

退出码：0 没有错误，1 有错误，2 用法错误。`;

function parseArgs(argv) {
  const args = { modules: [], strict: false, json: false, help: false };
  for (const a of argv) {
    if (a === '--strict') args.strict = true;
    else if (a === '--json') args.json = true;
    else if (a === '-h' || a === '--help') args.help = true;
    else if (a.startsWith('-')) throw new UsageError(`不认识的参数：${a}（--help 查看用法）`);
    else args.modules.push(a.replace(/\/+$/, ''));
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
      throw new UsageError(`不是模块文件夹：${unknown.join(', ')}（现有：${all.length ? all.join(', ') : '无'}）`);
    }
    args.targets = args.modules.length ? args.modules : all;
  } catch (e) {
    if (e instanceof UsageError) {
      err('模块规范检查：' + e.message);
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
      for (const p of r.problems) out(`  ${p.level === 'error' ? '错误' : '警告'} [${p.rule}] ${p.message}`);
    }
    out(
      results.length
        ? `模块规范检查：${results.length} 个模块，错误 ${counts.error} 处，警告 ${counts.warning} 处${args.strict ? '（--strict：警告也算错误）' : ''}。`
        : '模块规范检查：还没有模块。'
    );
  }
  return failing ? 1 : 0;
}

if (require.main === module) process.exitCode = main();

module.exports = {
  discoverModules,
  checkModule,
  checkHtml,
  findRemoteInCss,
  missingReadmeSections,
  parseAttrs,
  parseArgs,
  main,
  RULE_LEVEL,
  UsageError
};
