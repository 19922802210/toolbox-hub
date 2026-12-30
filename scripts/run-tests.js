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
 *   node scripts/run-tests.js --only a,b 只运行指定文件夹（逗号分隔）
 */

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', 'docs', 'scripts']);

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

function main() {
  const argv = process.argv.slice(2);
  let projects = discover();
  if (argv.includes('--list')) {
    projects.forEach((p) => console.log(p));
    return 0;
  }
  const onlyIdx = argv.indexOf('--only');
  if (onlyIdx >= 0) {
    const only = (argv[onlyIdx + 1] || '').split(',').filter(Boolean);
    projects = projects.filter((p) => only.includes(p));
  }
  if (!projects.length) {
    console.log('没有发现带测试的子项目。/ No module with tests found.');
    return 0;
  }

  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const results = [];
  for (const p of projects) {
    console.log(`\n=== ${p} ===`);
    const started = Date.now();
    const r = spawnSync(npm, ['test', '--silent'], {
      cwd: path.join(ROOT, p),
      stdio: 'inherit',
      shell: process.platform === 'win32'
    });
    results.push({ project: p, ok: r.status === 0, seconds: ((Date.now() - started) / 1000).toFixed(1) });
  }

  console.log('\n=== 汇总 / Summary ===');
  for (const r of results) console.log(`${r.ok ? '通过 / passed' : '失败 / FAILED'}  ${r.project}  (${r.seconds}s)`);
  const failed = results.filter((r) => !r.ok);
  console.log(
    failed.length
      ? `\n${failed.length} 个子项目测试失败 / ${failed.length} module(s) failed.`
      : `\n全部 ${results.length} 个子项目测试通过 / all ${results.length} module(s) passed.`
  );
  return failed.length ? 1 : 0;
}

if (require.main === module) process.exitCode = main();

module.exports = { discover };
