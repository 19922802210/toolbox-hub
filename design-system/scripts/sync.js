#!/usr/bin/env node
'use strict';
/**
 * 把设计系统的产物复制进模块（模块之间不互相引用文件，见 docs/CONVENTIONS.md §1）。
 *
 *   网页模块：node design-system/scripts/sync.js web <模块目录> [--adapter]
 *     → <模块>/vendor/dl-ui/：dl-tokens.css、dl-ui.css、dl-icons.css、dl-ui.js、LICENSE-phosphor.txt、VERSION
 *       --adapter 另外复制 dl-adapter.css（把 .btn .card .topbar 等常见旧类名映射到设计系统，旧页面不改代码换外观）
 *   小程序：  node design-system/scripts/sync.js mp <小程序根目录> [--components dl-icon,dl-empty …]
 *     → styles/dl-tokens.wxss、styles/dl-base.wxss、utils/dl-tokens.js、utils/dl-ui.js、utils/dl-chart.js、
 *       behaviors/dl-theme.js、components/dl-*（默认全部）、licenses/phosphor-icons.txt、dl-ui.VERSION
 *     theme.json 只在加了 --theme-json 时覆盖（项目自己可能有别的变量）。
 *   检查：    加 --check 只比对不写入，有过期文件时退出码 1（模块的 npm test 可以调用）。
 *
 * 只复制设计系统自己的文件，不删除模块里的其他文件；参数写错时退出码 2。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DS = path.resolve(__dirname, '..');
const MP = path.join(DS, 'miniprogram');
const VERSION = JSON.parse(fs.readFileSync(path.join(DS, 'package.json'), 'utf8')).version;

class UsageError extends Error {}

function listComponents() {
  return fs
    .readdirSync(path.join(MP, 'components'))
    .filter((n) => n.startsWith('dl-') && fs.statSync(path.join(MP, 'components', n)).isDirectory())
    .sort();
}

// 组件名先校验再拼路径（审查 U-12）：只认 dl- 开头的小写字母、数字和短横线，../xxx 这类直接报参数错误
const COMPONENT_NAME = /^dl-[a-z0-9-]+$/;

// 组件之间的依赖（json 里 usingComponents 引用的 ../dl-xxx/index），选部分组件时自动带上依赖
function withDeps(names) {
  const all = new Set();
  const visit = (n) => {
    if (all.has(n)) return;
    if (!COMPONENT_NAME.test(n))
      throw new UsageError(
        '组件名只能是 dl- 开头的小写字母、数字和短横线 / component names must be dl- plus lowercase letters, digits or hyphens: ' +
          n
      );
    const json = path.join(MP, 'components', n, 'index.json');
    if (!fs.existsSync(json)) throw new UsageError('没有这个组件 / no such component: ' + n);
    all.add(n);
    const using = JSON.parse(fs.readFileSync(json, 'utf8')).usingComponents || {};
    for (const ref of Object.values(using)) {
      const m = /dl-[\w-]+/.exec(ref);
      if (m) visit(m[0]);
    }
  };
  names.forEach(visit);
  return Array.from(all).sort();
}

/** 计划要复制的文件：[源绝对路径, 目标相对路径] */
function plan(kind, opts) {
  const files = [];
  if (kind === 'web') {
    const web = ['dl-tokens.css', 'dl-ui.css', 'dl-icons.css', 'dl-ui.js'].concat(
      opts.adapter ? ['dl-adapter.css'] : []
    );
    for (const f of web) files.push([path.join(DS, 'web', f), 'vendor/dl-ui/' + f]);
    files.push([path.join(DS, 'licenses', 'phosphor-icons.txt'), 'vendor/dl-ui/LICENSE-phosphor.txt']);
    return files;
  }
  files.push([path.join(MP, 'styles', 'dl-tokens.wxss'), 'styles/dl-tokens.wxss']);
  files.push([path.join(MP, 'styles', 'dl-base.wxss'), 'styles/dl-base.wxss']);
  files.push([path.join(MP, 'utils', 'dl-tokens.js'), 'utils/dl-tokens.js']);
  files.push([path.join(MP, 'utils', 'dl-ui.js'), 'utils/dl-ui.js']);
  files.push([path.join(MP, 'utils', 'dl-chart.js'), 'utils/dl-chart.js']);
  files.push([path.join(MP, 'behaviors', 'dl-theme.js'), 'behaviors/dl-theme.js']);
  files.push([path.join(DS, 'licenses', 'phosphor-icons.txt'), 'licenses/phosphor-icons.txt']);
  if (opts.themeJson) files.push([path.join(MP, 'theme.json'), 'theme.json']);
  const comps = opts.components ? withDeps(opts.components) : listComponents();
  for (const c of comps) {
    for (const f of fs.readdirSync(path.join(MP, 'components', c)))
      files.push([path.join(MP, 'components', c, f), `components/${c}/${f}`]);
  }
  return files;
}

function versionText(files) {
  const h = crypto.createHash('sha256');
  for (const [src, dest] of files) h.update(dest + '\0' + fs.readFileSync(src));
  return `工具箱中枢设计系统 ${VERSION}\n来源：design-system/（用 design-system/scripts/sync.js 同步，不要直接改这些文件）\n内容哈希：${h.digest('hex').slice(0, 16)}\n`;
}

function sync(kind, target, opts) {
  if (!['web', 'mp'].includes(kind))
    throw new UsageError('第一个参数只能是 web 或 mp / the first argument must be web or mp');
  if (!target) throw new UsageError('缺少目标目录 / missing target directory');
  const root = path.resolve(target);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory())
    throw new UsageError('目标目录不存在 / target directory not found: ' + target);
  if (kind === 'mp' && !fs.existsSync(path.join(root, 'app.json')))
    throw new UsageError('不是小程序根目录（缺少 app.json） / not a mini program root (no app.json): ' + target);
  if (path.resolve(root) === path.resolve(MP))
    throw new UsageError('目标不能是设计系统自己的示例小程序 / the target cannot be the design system demo app itself');
  const files = plan(kind, opts);
  const versionFile = kind === 'web' ? 'vendor/dl-ui/VERSION' : 'dl-ui.VERSION';
  const entries = files.map(([src, dest]) => [dest, fs.readFileSync(src)]);
  entries.push([versionFile, Buffer.from(versionText(files))]);
  const stale = [];
  for (const [dest, content] of entries) {
    const abs = path.join(root, dest);
    const cur = fs.existsSync(abs) ? fs.readFileSync(abs) : null;
    if (cur && cur.equals(content)) continue;
    stale.push(dest);
    if (!opts.check) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
  }
  // 设计系统里已经删掉的组件，目标目录里还留着旧版本：不自动删除（可能被页面引用着），列出来让人处理
  // Components removed from the design system but still present in the target: listed, not deleted.
  const extra = [];
  if (kind === 'mp' && fs.existsSync(path.join(root, 'components'))) {
    const known = new Set(listComponents());
    for (const name of fs.readdirSync(path.join(root, 'components'))) {
      if (
        name.startsWith('dl-') &&
        !known.has(name) &&
        fs.statSync(path.join(root, 'components', name)).isDirectory()
      ) {
        extra.push('components/' + name + '/');
      }
    }
  }
  return { files: entries.map(([d]) => d), stale, extra };
}

function parseArgs(argv) {
  const opts = { check: false, themeJson: false, adapter: false, components: null };
  const pos = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--check') opts.check = true;
    else if (a === '--theme-json') opts.themeJson = true;
    else if (a === '--adapter') opts.adapter = true;
    else if (a === '--components') {
      const v = argv[(i += 1)];
      if (!v)
        throw new UsageError(
          '--components 后面要跟组件名，用逗号分隔 / --components needs comma-separated component names'
        );
      opts.components = v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (!opts.components.length) {
        throw new UsageError(
          '--components 后面要跟组件名，用逗号分隔 / --components needs comma-separated component names'
        );
      }
    } else if (a === '-h' || a === '--help') opts.help = true;
    else if (a.startsWith('--')) throw new UsageError('不认识的参数 / unknown option: ' + a);
    else pos.push(a);
  }
  return { kind: pos[0], target: pos[1], opts };
}

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
    if (args.opts.help) {
      console.log(
        '用法 / Usage: node design-system/scripts/sync.js <web|mp> <目标目录 target-dir> [--check] [--adapter] [--components a,b] [--theme-json]'
      );
      return 0;
    }
    const res = sync(args.kind, args.target, args.opts);
    const extraNote = res.extra.length
      ? `设计系统里已经没有这些组件，目标目录里还留着旧版本（确认没有页面再用后手动删除） / ` +
        `these components no longer exist in the design system (delete them once no page uses them):\n  ${res.extra.join('\n  ')}`
      : '';
    if (args.opts.check) {
      if (res.stale.length || res.extra.length) {
        if (res.stale.length) {
          console.error(
            `✗ ${res.stale.length} 个文件与设计系统不一致 / file(s) differ from the design system:\n  ${res.stale.join('\n  ')}\n运行 / run: node design-system/scripts/sync.js ${args.kind} ${args.target}`
          );
        }
        if (extraNote) console.error('✗ ' + extraNote);
        return 1;
      }
      console.log(`✓ ${res.files.length} 个文件与设计系统一致 / files match the design system`);
      return 0;
    }
    console.log(
      res.stale.length
        ? `✓ 更新了 ${res.stale.length} 个文件（共 ${res.files.length} 个） / updated ${res.stale.length} of ${res.files.length} files`
        : `✓ 已是最新（${res.files.length} 个文件） / already up to date (${res.files.length} files)`
    );
    if (extraNote) console.warn('⚠ ' + extraNote);
    return 0;
  } catch (e) {
    if (e instanceof UsageError) {
      console.error('参数错误 / Bad arguments: ' + e.message);
      return 2;
    }
    throw e;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { sync, plan, withDeps, listComponents, parseArgs, main, UsageError };
