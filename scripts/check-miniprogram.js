#!/usr/bin/env node
'use strict';
/**
 * 小程序「导入前」自动检查：不需要微信开发者工具，Linux 云电脑上直接跑。
 *   node scripts/check-miniprogram.js [目录...]   不带参数时检查仓库里所有带 project.config.json 的小程序
 *   --json                                          输出 JSON
 *
 * 检查内容（都是开发者工具导入、编译时会卡住的问题）：
 *   1. project.config.json：JSON 合法、appid 留空（导入时填自己的，见 scripts/set-appid.js）或 wx + 16 位十六进制；不写死游客号 touristappid、compileType、miniprogramRoot 目录存在
 *   2. app.json：pages 里的页面文件齐全（js + wxml）、tabBar 2~5 项且页面在 pages 里、图标和 sitemap 文件存在
 *   3. 全部 json 合法；usingComponents 指向的组件存在，且 json 里写了 component: true
 *   4. 全部 js 语法正确；相对路径的 require 能找到文件；代码里不写死游客号 touristappid
 *   5. WXML / WXSS 用 tools/wx-preview 的编译器编译，有警告就算问题
 *   6. 主包大小不超过 2MB（按 packOptions.ignore 排除后的上限估算）
 * 它不能代替开发者工具：不检查基础库 API 的真实行为、云开发和真机渲染。
 * 退出码：0 通过，1 有错误，2 用法错误。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const PACK_EXT = new Set([
  '.js',
  '.json',
  '.wxml',
  '.wxss',
  '.wxs',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.webp',
  '.mp3',
  '.mp4',
  '.ttf',
  '.woff',
  '.woff2'
]);
const MAIN_PACKAGE_LIMIT = 2 * 1024 * 1024;
const APPID_RE = /^(|wx[0-9a-f]{16})$/;

const exists = (p) => fs.existsSync(p);
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function listFiles(dir, base = dir, out = []) {
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith('.') || name === 'node_modules') continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) listFiles(full, base, out);
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

const ignored = (rel, rules) =>
  rules.some((r) => {
    const v = String(r.value || '').replace(/\/$/, '');
    if (r.type === 'folder') return rel === v || rel.startsWith(v + '/');
    if (r.type === 'suffix') return rel.endsWith(r.value);
    if (r.type === 'file') return rel === v;
    return false;
  });

/** 检查一个小程序，返回 [{level, rule, message}] */
function checkProject(projectDir, io = {}) {
  const problems = [];
  const add = (rule, message, level = 'error') => problems.push({ level, rule, message });
  const cfgFile = path.join(projectDir, 'project.config.json');
  let cfg;
  try {
    cfg = readJson(cfgFile);
  } catch (e) {
    add(
      'project-config',
      `project.config.json 读不了或不是合法 JSON / cannot be read or is not valid JSON: ${e.message}`
    );
    return problems;
  }
  if (!APPID_RE.test(String(cfg.appid || ''))) {
    add(
      'appid',
      'appid 留空（导入时在开发者工具里填自己的，或运行 node scripts/set-appid.js 你的AppID），或写 wx 开头加 16 位十六进制；不要写死游客号 / leave appid empty (fill it in at import or with scripts/set-appid.js) or use wx plus 16 hex digits; do not hard-code the tourist id'
    );
  }
  if (cfg.compileType !== 'miniprogram')
    add('compile-type', 'compileType 应为 miniprogram / compileType should be miniprogram');
  const root = path.join(projectDir, cfg.miniprogramRoot || '');
  if (cfg.miniprogramRoot && !exists(root)) {
    add('miniprogram-root', `miniprogramRoot 目录不存在 / directory not found: ${cfg.miniprogramRoot}`);
    return problems;
  }
  const rel = (p) => path.relative(projectDir, p).split(path.sep).join('/');

  // app.json
  let app;
  try {
    app = readJson(path.join(root, 'app.json'));
  } catch (e) {
    add('app-json', `app.json 读不了或不是合法 JSON / cannot be read or is not valid JSON: ${e.message}`);
    return problems;
  }
  const pages = Array.isArray(app.pages) ? app.pages : [];
  if (!pages.length) add('pages', 'app.json 的 pages 为空 / pages is empty');
  const pageSet = new Set(pages);
  for (const p of pages) {
    for (const ext of ['js', 'wxml']) {
      if (!exists(path.join(root, `${p}.${ext}`)))
        add('page-files', `页面缺少 ${p}.${ext} / page is missing ${p}.${ext}`);
    }
  }
  const tabs = (app.tabBar && app.tabBar.list) || [];
  if (app.tabBar && (tabs.length < 2 || tabs.length > 5))
    add('tabbar', `tabBar 要 2～5 项，现在 ${tabs.length} 项 / tabBar needs 2 to 5 items, found ${tabs.length}`);
  for (const t of tabs) {
    if (!pageSet.has(t.pagePath)) add('tabbar', `tabBar 的 ${t.pagePath} 不在 pages 里 / is not in pages`);
    for (const k of ['iconPath', 'selectedIconPath']) {
      if (t[k] && !exists(path.join(root, t[k]))) add('tabbar', `tabBar 图标不存在 / icon not found: ${t[k]}`);
    }
  }
  if (app.sitemapLocation && !exists(path.join(root, app.sitemapLocation))) {
    add('sitemap', `sitemapLocation 指向的文件不存在 / file not found: ${app.sitemapLocation}`);
  }

  // 全部文件
  const files = listFiles(root);
  const packRules = (cfg.packOptions && cfg.packOptions.ignore) || [];
  const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
  const hasComponent = (fromFile, ref) => {
    const base = ref.startsWith('/') ? ref.slice(1) : path.posix.join(path.posix.dirname(fromFile), ref);
    return exists(path.join(root, base + '.json')) && exists(path.join(root, base + '.js')) ? base : null;
  };
  for (const f of files) {
    const ext = path.extname(f);
    if (ext === '.json') {
      let data;
      try {
        data = JSON.parse(read(f));
      } catch (e) {
        add('json', `${f}: JSON 不合法 / invalid JSON: ${e.message}`);
        continue;
      }
      for (const [name, ref] of Object.entries((data && data.usingComponents) || {})) {
        if (/^(plugin|plugin-private):\/\//.test(ref)) continue;
        const base = hasComponent(f, ref);
        if (!base) add('component', `${f}: 组件 ${name} 找不到 / component not found: ${ref}`);
        else if (!readJson(path.join(root, base + '.json')).component)
          add('component', `${base}.json 缺少 "component": true / is missing "component": true`);
      }
    } else if (ext === '.js') {
      const code = read(f);
      // 游客号只能是 project.config.json 里的默认值，代码里不能按它判断（换成自己的 AppID 后行为会变）
      if (/\btouristappid\b/.test(code) && !ignored(f, packRules))
        add('tourist-appid', `${f}: 代码里写死了游客号 touristappid / hard-coded tourist AppID in code`);
      try {
        new vm.Script('(function (require, module, exports) {\n' + code + '\n})', { filename: f });
      } catch (e) {
        add('js-syntax', `${f}: 语法错误 / syntax error: ${e.message}`);
        continue;
      }
      // 注释里的示例不算；包在 try 里的 require 是可选依赖（例如被 .gitignore 忽略的 config.js），缺了不算错
      const live = code.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, (c) => c.replace(/[^\n]/g, ' '));
      for (const m of live.matchAll(/\brequire\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
        if (
          /try\s*\{\s*(return\s+|(const|let|var)\s+\w+\s*=\s*)?$/.test(live.slice(Math.max(0, m.index - 40), m.index))
        )
          continue;
        const target = path.posix.join(path.posix.dirname(f), m[1]);
        const found = [target, target + '.js', target + '.json', target + '/index.js'].some(
          (c) => exists(path.join(root, c)) && fs.statSync(path.join(root, c)).isFile()
        );
        if (!found) add('require', `${f}: require 找不到文件 / require target not found: ${m[1]}`);
      }
    }
  }

  // WXML / WXSS 编译（用预览器的编译器）
  const build = io.build || require('../tools/wx-preview/lib/bundle.js').build;
  const result = build(root);
  for (const w of result.warnings) add('compile', `${w}`);

  // 包大小
  let size = 0;
  for (const f of files) {
    if (
      PACK_EXT.has(path.extname(f)) &&
      !ignored(rel(path.join(root, f)), packRules) &&
      !/^project(\.private)?\.config\.json$/.test(f)
    ) {
      size += fs.statSync(path.join(root, f)).size;
    }
  }
  if (size > MAIN_PACKAGE_LIMIT) {
    add(
      'package-size',
      `主包估算 ${(size / 1048576).toFixed(2)}MB，超过 2MB（要拆分包或加 packOptions.ignore）/ main package about ${(size / 1048576).toFixed(2)}MB, over 2MB`
    );
  }
  problems.size = size;
  return problems;
}

function findProjects(root = ROOT) {
  return require('child_process')
    .execFileSync('git', ['ls-files', '*project.config.json'], { cwd: root })
    .toString()
    .split('\n')
    .filter(Boolean)
    .map((f) => path.dirname(path.join(root, f)));
}

function main(argv = process.argv.slice(2), io = {}) {
  const out = io.out || ((s) => console.log(s));
  const err = io.err || ((s) => console.error(s));
  const json = argv.includes('--json');
  const rest = argv.filter((a) => a !== '--json');
  const bad = rest.find((a) => a.startsWith('-'));
  if (bad) {
    err(
      `不认识的参数 / unknown argument: ${bad}\n用法 / usage: node scripts/check-miniprogram.js [--json] [目录 / folder...]`
    );
    return 2;
  }
  const dirs = rest.length ? rest.map((d) => path.resolve(d)) : (io.findProjects || findProjects)();
  if (!dirs.length) {
    out('没有找到小程序。 / no mini program found.');
    return 0;
  }
  const report = [];
  for (const d of dirs) {
    const problems = checkProject(d, io);
    report.push({ project: path.relative(ROOT, d) || '.', size: problems.size || 0, problems: problems.slice() });
  }
  const errors = report.reduce((n, r) => n + r.problems.length, 0);
  if (json) out(JSON.stringify(report, null, 2));
  else {
    for (const r of report) {
      out(`${r.problems.length ? '✗' : '✓'} ${r.project}  (${(r.size / 1024).toFixed(0)}KB)`);
      for (const p of r.problems) out(`    错误 / error [${p.rule}] ${p.message}`);
    }
    out(
      `小程序检查 / mini program check: ${report.length} 个，错误 ${errors} 处 / ${report.length} checked, ${errors} errors`
    );
  }
  return errors ? 1 : 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { checkProject, findProjects, main };
