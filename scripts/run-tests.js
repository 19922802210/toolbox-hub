#!/usr/bin/env node
'use strict';
/**
 * 依次运行各子项目的单元测试并汇总。
 *
 * 子项目 = 仓库根目录或 tools/ 下、带 package.json 且有 scripts.test 的文件夹。
 * 约定：子项目的 `npm test` 只依赖 Node 内置模块（node --test），不需要先 npm install。
 *
 * 用法：
 *   node scripts/run-tests.js            运行全部
 *   node scripts/run-tests.js --list     只列出发现的子项目
 *   node scripts/run-tests.js --only a,b 只运行指定文件夹（逗号分隔，可以写多次），名字写错会报错
 *   --timeout <秒>                        单个子项目的超时时间，默认 300 秒；超时算失败
 *
 * 每个子项目在单独的进程组里运行：超时时连同它启动的子进程一起结束；测试结束后留下的进程
 * （例如没关掉的本地服务器）也一并结束。否则留下的进程占着输出管道，外层（CI、node --test）会一直等下去。
 *
 * 退出码：0 全部通过；1 有子项目失败（含超时）；2 参数错误。
 */

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_TIMEOUT_SECONDS = 300;
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', 'docs', 'scripts']);

// 命令行输出中英双语（约定 §0）：中文在前，英文在后，用「 / 」隔开；英文的单复数用 count
const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;

/** 找出所有子项目，返回相对 ROOT 的路径数组（已排序） */
function discover(root = ROOT) {
  const found = [];
  const check = (rel) => {
    const pkgFile = path.join(root, rel, 'package.json');
    if (!fs.existsSync(pkgFile)) return;
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
      if (pkg.scripts && pkg.scripts.test) found.push(rel);
    } catch (e) {
      found.push(rel); // package.json 写坏了也要列出来，运行时会报错
    }
  };
  const dirs = (rel) =>
    fs
      .readdirSync(path.join(root, rel), { withFileTypes: true })
      .filter((d) => d.isDirectory() && !SKIP_DIRS.has(d.name) && !d.name.startsWith('.'))
      .map((d) => (rel ? rel + '/' + d.name : d.name));
  for (const dir of dirs('')) {
    if (dir === 'tools') dirs('tools').forEach(check);
    else check(dir);
  }
  return found.sort();
}

/**
 * 解析命令行参数。写错参数、--only 指定了不存在的子项目时抛错：
 * 否则拼错一个文件夹名，就会「一个测试都没跑」却显示通过。
 * @returns {{list: boolean, projects: string[], timeoutSeconds: number}}
 */
function parseArgs(argv, discovered) {
  let list = false;
  let only = null;
  let timeoutSeconds = DEFAULT_TIMEOUT_SECONDS;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') list = true;
    else if (a === '--only' || a.startsWith('--only=')) {
      const value = a === '--only' ? argv[++i] : a.slice('--only='.length);
      const names = (value || '')
        .split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);
      if (!names.length) {
        throw new Error(
          '--only 后面要跟子项目文件夹名，多个用逗号分隔 / --only needs subproject folder names, separated by commas'
        );
      }
      only = (only || []).concat(names);
    } else if (a === '--timeout' || a.startsWith('--timeout=')) {
      const value = a === '--timeout' ? argv[++i] : a.slice('--timeout='.length);
      timeoutSeconds = Number(value);
      if (!Number.isInteger(timeoutSeconds) || timeoutSeconds <= 0) {
        throw new Error('--timeout 后面要跟正整数（秒） / --timeout needs a positive whole number of seconds');
      }
    } else throw new Error(`不认识的参数 / unknown argument: ${a}`);
  }
  if (!only) return { list, projects: discovered, timeoutSeconds };
  const unknown = only.filter((p) => !discovered.includes(p));
  if (unknown.length) {
    throw new Error(
      `--only 里的子项目不存在或没有 scripts.test / subprojects in --only not found or without scripts.test: ` +
        `${unknown.join(', ')}（现有 / available: ${discovered.length ? discovered.join(', ') : '无 / none'}）`
    );
  }
  return { list, projects: discovered.filter((p) => only.includes(p)), timeoutSeconds };
}

const IS_WINDOWS = process.platform === 'win32';
// 超时后先发 SIGTERM，给这么久收尾，还没退出就 SIGKILL
const KILL_GRACE_MS = 5000;

/** 结束一个子进程和它启动的全部进程 */
function killTree(child, signal) {
  if (!child || !child.pid) return;
  if (IS_WINDOWS) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  try {
    process.kill(-child.pid, signal); // 负数 PID：整个进程组
  } catch (e) {
    // 进程组里已经没有进程了
  }
}

/**
 * 运行一个子项目的 npm test。
 * @returns {Promise<{status: number|null, signal: string|null, timedOut: boolean, error?: Error}>}
 */
function runProject(npm, cwd, timeoutMs, onChild) {
  return new Promise((resolve) => {
    // --loglevel=error：保留 npm 自己的报错（package.json 写坏、缺少 test 脚本等），去掉其余提示
    const child = spawn(npm, ['test', '--loglevel=error'], {
      cwd,
      stdio: 'inherit',
      shell: IS_WINDOWS,
      detached: !IS_WINDOWS // 自己做进程组组长，才能连同子进程一起结束
    });
    onChild(child);
    let timedOut = false;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // 测试进程已经退出：它留下的进程一并结束
      killTree(child, 'SIGKILL');
      onChild(null);
      resolve({ timedOut, ...result });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killTree(child, 'SIGTERM');
      setTimeout(() => killTree(child, 'SIGKILL'), KILL_GRACE_MS).unref();
    }, timeoutMs);
    child.on('error', (error) => finish({ status: null, signal: null, error }));
    child.on('exit', (status, signal) => finish({ status, signal }));
  });
}

/**
 * 命令行入口，返回退出码（Promise）。root 与输出可注入，便于测试。
 * @param {string[]} [argv]
 * @param {{root?: string, out?: (s: string) => void, err?: (s: string) => void}} [io]
 * @returns {Promise<number>}
 */
async function main(argv = process.argv.slice(2), io = {}) {
  const root = io.root || ROOT;
  const out = io.out || ((s) => console.log(s));
  const err = io.err || ((s) => console.error(s));
  let args;
  try {
    args = parseArgs(argv, discover(root));
  } catch (e) {
    err(e.message);
    return 2;
  }
  const { projects } = args;
  if (args.list) {
    projects.forEach((p) => out(p));
    return 0;
  }
  if (!projects.length) {
    out('没有发现带测试的子项目。 / no subprojects with tests found.');
    return 0;
  }

  const npm = IS_WINDOWS ? 'npm.cmd' : 'npm';
  const results = [];
  // 子进程不在终端的前台进程组里，收不到 Ctrl+C：这里转发，并在退出前结束它
  let current = null;
  const forward = (signal) => {
    killTree(current, signal);
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };
  const onSigint = () => forward('SIGINT');
  const onSigterm = () => forward('SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);
  try {
    for (const p of projects) {
      out(`\n=== ${p} ===`);
      const started = Date.now();
      const r = await runProject(npm, path.join(root, p), args.timeoutSeconds * 1000, (c) => {
        current = c;
      });
      // 超时、npm 没装、被信号杀掉时 status 为 null，要把原因打出来，而不是只显示「失败」
      if (r.timedOut) {
        err(
          `${p} 的测试超过 ${args.timeoutSeconds} 秒没有结束，已连同它启动的进程一起终止（--timeout 可调整） / ` +
            `the tests of ${p} did not finish within ${count(args.timeoutSeconds, 'second')} and were stopped ` +
            'together with the processes they started (adjust with --timeout)'
        );
      } else if (r.error) err(`无法运行 ${p} 的测试 / cannot run the tests of ${p}: ${r.error.message}`);
      else if (r.signal)
        err(`${p} 的测试被信号 ${r.signal} 终止 / the tests of ${p} were stopped by signal ${r.signal}`);
      results.push({
        project: p,
        ok: r.status === 0 && !r.timedOut,
        seconds: ((Date.now() - started) / 1000).toFixed(1)
      });
    }
  } finally {
    process.removeListener('SIGINT', onSigint);
    process.removeListener('SIGTERM', onSigterm);
  }

  out('\n=== 汇总 / summary ===');
  for (const r of results) out(`${r.ok ? '通过 / passed' : '失败 / failed'}  ${r.project}  (${r.seconds}s)`);
  const failed = results.filter((r) => !r.ok);
  out(
    failed.length
      ? `\n${failed.length} 个子项目测试失败。 / ${count(failed.length, 'subproject')} failed.`
      : `\n全部 ${results.length} 个子项目测试通过。 / all ${count(results.length, 'subproject')} passed.`
  );
  return failed.length ? 1 : 0;
}

if (require.main === module) {
  main().then((code) => {
    process.exitCode = code;
  });
}

module.exports = { discover, parseArgs, main, killTree };
