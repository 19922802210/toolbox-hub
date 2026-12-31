#!/usr/bin/env node
/**
 * 填自己的小程序 AppID / Set your own mini program AppID
 *
 *   node scripts/set-appid.js <AppID>                      # 三个小程序都改
 *   node scripts/set-appid.js <AppID> miniapp-toolbox      # 只改一个
 *   node scripts/set-appid.js --reset                                 # 改回仓库默认的空 appid（导入时再填）
 *
 * 仓库里的 project.config.json 不写 AppID（不写死游客号）：导入时在开发者工具里填自己的，或者选「测试号」先看演示。用这条命令填一次，以后每次打开都不用再填：
 * 它只改本机的 project.config.json，并用 git 的 skip-worktree 把这个改动藏起来，`git add` / `git commit` 不会把你的 AppID 提交出去；
 * AppID 不是密钥，但属于你自己的账号信息，不要写进仓库（脱敏扫描也会拦）。
 * The repository's project.config.json has no AppID (no hard-coded guest id): enter yours at import, or pick "test account" to see the demo.
 * Run this once to put your own in. It edits only your local project.config.json and hides the change
 * from git with skip-worktree, so `git add` / `git commit` will not publish your AppID (it is not a secret, but it is your account's information).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const MODULES = ['miniapp-toolbox', 'cloudbase-miniapp-ai-starter', 'design-system/miniprogram'];
const GUEST = ''; // 仓库默认：空 appid，导入时填写 / repository default: empty, filled in at import

const args = process.argv.slice(2);
const reset = args.includes('--reset');
const rest = args.filter((a) => !a.startsWith('--'));
const appid = reset ? GUEST : rest[0];
const targets = rest.slice(reset ? 0 : 1);

function fail(msg) {
  console.error(msg);
  process.exit(2);
}

if (!reset && !appid)
  fail(
    '用法 / usage: node scripts/set-appid.js <wx开头的 AppID> [模块目录…]   或 / or   node scripts/set-appid.js --reset'
  );
if (!reset && !/^wx[0-9a-f]{16}$/.test(appid))
  fail(
    `AppID 格式不对：应该是 wx 加 16 位小写字母或数字（在微信公众平台「开发管理 → 开发设置」里看）/ invalid AppID: expected "wx" plus 16 lowercase hex characters (see the WeChat MP console → Development settings)`
  );
const dirs = targets.length ? targets : MODULES;

for (const d of dirs) {
  const file = path.join(ROOT, d, 'project.config.json');
  if (!MODULES.includes(d) || !fs.existsSync(file))
    fail(`不认识的模块 / unknown module: ${d}（可选 / choose from: ${MODULES.join(', ')}）`);
  const raw = fs.readFileSync(file, 'utf8');
  const next = raw.replace(/("appid"\s*:\s*")[^"]*(")/, `$1${appid}$2`);
  if (next === raw && !raw.includes(`"appid": "${appid}"`))
    fail(`${d}/project.config.json 里没有找到 appid / no appid found`);
  fs.writeFileSync(file, next);
  const flag = reset ? '--no-skip-worktree' : '--skip-worktree';
  const g = spawnSync('git', ['update-index', flag, path.relative(ROOT, file)], { cwd: ROOT, encoding: 'utf8' });
  const hidden =
    g.status === 0
      ? reset
        ? ''
        : '，git 不会提交这个改动 / hidden from git'
      : '（不是 git 仓库，注意别提交 / not a git checkout: do not commit it）';
  console.log(`✓ ${d}: appid = ${appid}${hidden}`);
}
console.log(
  reset
    ? '\n已改回仓库默认的空 appid / back to the empty repository default'
    : '\n在微信开发者工具里重新打开项目（或「详情 → 基本信息」确认 AppID）/ reopen the project in WeChat DevTools and confirm the AppID'
);
