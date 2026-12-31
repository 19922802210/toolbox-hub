#!/usr/bin/env node
/**
 * 一键验收 / One-command acceptance（Linux、macOS；Node ≥ 22.13）
 *
 *   bash scripts/accept.sh                 # 全部项目（推荐：新环境第一次就跑这个）
 *   bash scripts/accept.sh --only patrol-pwa,miniapp-toolbox
 *   bash scripts/accept.sh --quick         # 只跑单测，不开浏览器
 *   bash scripts/accept.sh --dry-run       # 只列出会跑什么，不执行（借鉴 uipro 的 --dry-run）
 *   bash scripts/accept.sh --no-install    # 缺依赖时只提示怎么装，不自己下载
 *
 * 每个项目按「新人第一次使用」的标准过关：
 *   网页工具：单元测试 → 浏览器端到端（能打开、能操作、导入导出顺畅、每个按钮都有点击处理）→ 浅色 / 深色 / 跟随系统三档主题，
 *             手机 390×844 和电脑 1280×800 各一遍。
 *   小程序：  单元测试 → 模块规范检查 → 用 tools/wx-preview 点一遍每个可点击元素（无假按钮巡检，缺方法或报错算失败）。
 * 结果写进 acceptance-report.md（已被 .gitignore 忽略），退出码 0 才算通过。
 *
 * Each project must pass the "first run by a new user" bar:
 *   Web tools:     unit tests → browser end-to-end (opens, operates, imports / exports, every button has a handler)
 *                  → light / dark / system theme at 390×844 and 1280×800.
 *   Mini programs: unit tests → module rules → every tappable element is clicked in tools/wx-preview (a missing handler or error fails).
 * The result goes to acceptance-report.md (git-ignored). Exit code 0 means everything passed.
 */
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

// 本机回环地址永远不走代理：机器上开了 NODE_USE_ENV_PROXY / --use-env-proxy 并设了 HTTP(S)_PROXY 时，各模块单测里
// 连 127.0.0.1 假服务器的请求和浏览器测试打开的本机页面都会被送去代理。子进程都继承这里的设置。
// Loopback never goes through a proxy: with NODE_USE_ENV_PROXY / --use-env-proxy and HTTP(S)_PROXY set, requests to the
// local fake servers in unit tests and the local pages opened by browser tests would be sent to the proxy. Children inherit this.
for (const k of ['NO_PROXY', 'no_proxy']) {
  const have = (process.env[k] || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  process.env[k] = [...new Set(have.concat(['127.0.0.1', 'localhost', '::1']))].join(',');
}
const WXP = path.join(ROOT, 'tools', 'wx-preview');

const WEB = [
  { dir: 'property-office-desk', name: '物业办公工具台 / Property Office Desk' },
  { dir: 'ai-chat-workbench', name: 'AI 聊天工作台 / AI Chat Workbench' },
  { dir: 'shift-scheduler', name: '智能排班求解器 / Shift Scheduler' },
  { dir: 'patrol-pwa', name: '物业安全巡检 / Patrol PWA' },
  { dir: 'knowledge-base', name: '个人知识库 / Knowledge Base' },
  { dir: 'brand-studio', name: '品牌设计生成器 / Brand Studio' },
  { dir: 'mall-tycoon', name: '商场物业经营模拟 / Mall Tycoon' }
];
const MINI = [
  { dir: 'miniapp-toolbox', name: '综合工具箱 / All-in-One Toolbox' },
  { dir: 'cloudbase-miniapp-ai-starter', name: 'CloudBase AI Starter' },
  { dir: 'design-system/miniprogram', name: '设计系统示例小程序 / Design-system demo app', unit: 'design-system' }
];

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const dryRun = args.includes('--dry-run');
const noInstall = args.includes('--no-install');
const onlyIdx = args.indexOf('--only');
const only =
  onlyIdx >= 0
    ? String(args[onlyIdx + 1] || '')
        .split(',')
        .filter(Boolean)
    : null;
const want = (dir) => !only || only.some((o) => dir === o || dir.startsWith(o + '/'));

const results = []; // { project, step, ok, note, secs }
const t0 = Date.now();

function run(cmd, argv, opts) {
  const o = Object.assign({ cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 20 * 60 * 1000 }, opts);
  return spawnSync(cmd, argv, o);
}

function record(project, step, ok, note, secs) {
  results.push({ project, step, ok, note: note || '', secs });
  console.log(`${ok ? '✓' : '✗'} ${project} · ${step}${note ? ' — ' + note : ''} (${secs.toFixed(0)}s)`);
}

function tail(text, n) {
  return String(text || '')
    .trim()
    .split('\n')
    .filter(Boolean)
    .slice(-n)
    .join(' | ')
    .slice(0, 300);
}

function step(project, name, cmd, argv, opts, summarize) {
  const s = Date.now();
  const r = run(cmd, argv, opts);
  const out = (r.stdout || '') + (r.stderr || '');
  const ok = r.status === 0;
  const note = ok ? (summarize ? summarize(out) : '') : r.error ? String(r.error.message) : tail(out, 3);
  record(project, name, ok, note, (Date.now() - s) / 1000);
  return ok;
}

// ---------- 环境 / Environment ----------
function preflight() {
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 22) {
    console.error(`需要 Node 22.13 或更高，当前是 ${process.version} / Node 22.13+ required, found ${process.version}`);
    process.exit(2);
  }
  const needBrowser = !quick;
  const pwPath = path.join(WXP, 'node_modules', 'playwright-core');
  if (!fs.existsSync(pwPath) && noInstall) {
    console.error(
      '缺少 playwright-core：cd tools/wx-preview && npm install / missing playwright-core: run npm install in tools/wx-preview'
    );
    process.exit(2);
  }
  if (!fs.existsSync(pwPath)) {
    console.log('安装 playwright-core（只用于测试）/ installing playwright-core (test-only)…');
    const r = run('npm', ['install', '--no-audit', '--no-fund'], { cwd: WXP, stdio: 'inherit' });
    if (r.status !== 0) {
      console.error('安装失败：需要能访问 npm 源 / install failed: needs access to the npm registry');
      process.exit(2);
    }
  }
  const env = {
    PLAYWRIGHT_CORE_PATH: pwPath
  };
  if (needBrowser) {
    const found = findChromium(pwPath);
    if (found.executable) env.WXP_CHROMIUM = found.executable;
    // 各模块的端到端脚本直接 chromium.launch()，不认 WXP_CHROMIUM：预加载 shim 补上 executablePath，
    // 否则机器上只有现成的 Chromium（或版本与 playwright-core 不一致）时全部报「Executable doesn't exist」
    if (env.WXP_CHROMIUM) {
      const shim = path.join(__dirname, 'lib', 'browser-shim.js');
      env.NODE_OPTIONS = ['--require', JSON.stringify(shim), process.env.NODE_OPTIONS || ''].join(' ').trim();
    } else if (!found.ok && noInstall) {
      console.error(
        '缺少 Chromium：node tools/wx-preview/node_modules/playwright-core/cli.js install chromium，或设置 WXP_CHROMIUM / missing Chromium: install it or set WXP_CHROMIUM'
      );
      process.exit(2);
    } else if (!found.ok) {
      console.log('下载 Chromium（约 150MB，只需一次）/ downloading Chromium (~150 MB, once)…');
      const r = run('node', [path.join(pwPath, 'cli.js'), 'install', 'chromium'], { stdio: 'inherit' });
      if (r.status !== 0) {
        console.error(
          '没有可用的 Chromium：请设置 WXP_CHROMIUM=/path/to/chrome，或让机器能访问下载源 / no usable Chromium: set WXP_CHROMIUM or allow the download'
        );
        process.exit(2);
      }
    }
  }
  // 中文字体：没有的话截图和 PDF 里的中文是空白，不影响功能检查，但会提示 / without CJK fonts screenshots show blanks; checks still run
  const fontDir = path.join(WXP, '.cache', 'fonts');
  const hasSystemCjk = (run('sh', ['-c', 'fc-list :lang=zh 2>/dev/null | head -1']).stdout || '').trim() !== '';
  if (needBrowser && !fs.existsSync(fontDir) && !hasSystemCjk) {
    console.log('提示：没有中文字体，下载 Noto Sans SC（只需一次）/ no CJK font, fetching Noto Sans SC (once)…');
    run('node', [path.join(WXP, 'setup-fonts.js')], { stdio: 'inherit' });
  }
  if (fs.existsSync(fontDir)) {
    const conf = path.join(os.tmpdir(), 'hub-accept-fonts.conf');
    fs.writeFileSync(
      conf,
      `<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<fontconfig>\n  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>\n  <dir>${fontDir}</dir>\n  <cachedir>${path.join(os.tmpdir(), 'hub-accept-fontcache')}</cachedir>\n  <alias><family>PingFang SC</family><prefer><family>Noto Sans SC</family></prefer></alias>\n</fontconfig>\n`
    );
    env.FONTCONFIG_FILE = conf;
  }
  return env;
}

/** 找一个能启动的 Chromium：环境变量 → playwright 自带 → 系统 / find a launchable Chromium */
function findChromium(pwPath) {
  if (process.env.WXP_CHROMIUM && fs.existsSync(process.env.WXP_CHROMIUM))
    return { ok: true, executable: process.env.WXP_CHROMIUM };
  const probe = run('node', [
    '-e',
    `const pw=require(${JSON.stringify(pwPath)});const fs=require('fs');const p=pw.chromium.executablePath();process.stdout.write(fs.existsSync(p)?p:'')`
  ]);
  const p = (probe.stdout || '').trim();
  return p ? { ok: true, executable: null } : { ok: false, executable: null };
}

// ---------- 各项检查 / Checks ----------
function unitTests(project, dir) {
  return step(project, '单元测试 unit tests', 'npm', ['test', '--silent'], { cwd: path.join(ROOT, dir) }, (o) => {
    const m = /ℹ tests (\d+)/.exec(o);
    return m ? `${m[1]} 项` : '';
  });
}

function plan() {
  const rows = [];
  if (!only) rows.push(['仓库 repo', '模块规范、脱敏扫描 module rules, sanitize scan']);
  for (const m of WEB.filter((m) => want(m.dir))) rows.push([m.dir, quick ? '单元测试' : '单元测试 → 浏览器端到端']);
  if (!quick && WEB.some((m) => want(m.dir)))
    rows.push(['网页工具 web tools', '主题三档、响应式与触摸目标 × 手机 390×844 / 电脑 1280×800']);
  for (const m of MINI.filter((m) => want(m.dir) || (m.unit && want(m.unit))))
    rows.push([m.dir, quick ? '单元测试' : '单元测试 → 无假按钮巡检']);
  rows.forEach((r) => console.log(`  ${r[0].padEnd(34)} ${r[1]}`));
}

// 端到端测试会重拍各模块 docs/screenshots 里的截图；验收只检查、不改仓库，所以开始前干净的截图在结束后还原
// e2e runs re-shoot committed screenshots; acceptance must not change the repository, so restore the ones that were clean
function cleanScreenshots() {
  const r = spawnSync('git', ['status', '--porcelain', '--', '*/docs/screenshots/*.png'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  return r.status === 0 && !r.stdout.trim();
}
// 标记文件：验收开始时截图是干净的就写下它，正常结束时删掉。上次被强制结束（例如 kill -9、云电脑断线）时它还在，
// 这次开始前先把上次留下的截图改动还原。/ Marker so the next run restores screenshots left by a killed run.
const MARKER = path.join(ROOT, '.cache', 'accept', 'screenshots-in-use');
function restoreScreenshots() {
  const r = spawnSync('git', ['diff', '--name-only', '--', '*/docs/screenshots/*.png'], {
    cwd: ROOT,
    encoding: 'utf8'
  });
  const files = r.status === 0 ? r.stdout.split('\n').filter(Boolean) : [];
  if (files.length) spawnSync('git', ['checkout', '--', ...files], { cwd: ROOT });
  return files.length;
}

function main() {
  if (dryRun) {
    console.log('将要执行 / would run:');
    plan();
    return;
  }
  console.log(
    `一键验收 / acceptance — Node ${process.version}, ${os.platform()} ${os.arch()}${quick ? ', quick' : ''}\n`
  );
  const env = preflight();
  if (fs.existsSync(MARKER)) {
    const n = restoreScreenshots();
    if (n)
      console.log(
        `上次验收中途被结束，已还原它留下的 ${n} 张截图 / restored ${n} screenshots left by an interrupted run`
      );
    fs.rmSync(MARKER, { force: true });
  }
  const wasClean = cleanScreenshots();
  if (wasClean) {
    fs.mkdirSync(path.dirname(MARKER), { recursive: true });
    fs.writeFileSync(MARKER, new Date().toISOString() + '\n');
  }
  if (wasClean) {
    // 中途按 Ctrl+C 或被结束时也还原截图，仓库不留改动 / restore screenshots on interrupt too
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.once(sig, () => {
        fs.rmSync(MARKER, { force: true });
        const n = restoreScreenshots();
        if (n) console.log(`\n已还原 ${n} 张截图 / restored ${n} screenshots`);
        process.exit(130);
      });
    }
  }
  const envFull = Object.assign({}, process.env, env);

  // 仓库级：规范、脱敏 / repo-level rules and sanitize scan
  if (!only) {
    step('仓库 repo', '模块规范 module rules', 'node', ['scripts/check-modules.js'], { env: envFull });
    step('仓库 repo', '小程序导入前检查 pre-import check', 'node', ['scripts/check-miniprogram.js'], { env: envFull });
    step(
      '仓库 repo',
      '脱敏扫描 sanitize scan',
      'node',
      ['scripts/sanitize-scan.js'],
      { env: envFull },
      (o) => (/命中 (\d+) 处/.exec(o) || [])[0] || ''
    );
  }

  for (const m of WEB.filter((m) => want(m.dir))) {
    const p = m.dir;
    if (!fs.existsSync(path.join(ROOT, m.dir))) continue;
    unitTests(p, m.dir);
    if (!quick) {
      step(
        p,
        '浏览器端到端 browser e2e',
        'npm',
        ['run', 'test:e2e', '--silent'],
        { cwd: path.join(ROOT, m.dir), env: envFull },
        (o) => tail(o, 1).slice(0, 90)
      );
    }
  }

  if (WEB.some((m) => want(m.dir)) && !quick) {
    const sel = WEB.filter((m) => want(m.dir))
      .map((m) => m.dir)
      .join(',');
    const s = Date.now();
    const r = run('node', ['design-system/scripts/theme-e2e.js', '--only', sel], { env: envFull });
    const lines = (r.stdout || '').split('\n').filter((l) => /^[✓✗] /.test(l));
    const bad = lines.filter((l) => l.startsWith('✗'));
    record(
      '网页工具 web tools',
      '主题三档 + 手机/电脑 theme × viewport',
      r.status === 0,
      r.status === 0 ? `${lines.length}/${lines.length}` : bad.join('; ').slice(0, 300),
      (Date.now() - s) / 1000
    );
    const s2 = Date.now();
    const r2 = run('node', ['design-system/scripts/responsive-e2e.js', '--only', sel], { env: envFull });
    const lines2 = (r2.stdout || '').split('\n').filter((l) => /^[✓✗] /.test(l));
    const detail2 = (r2.stdout || '')
      .split('\n')
      .filter((l) => /^✗|^\s+\S/.test(l))
      .join('; ');
    record(
      '网页工具 web tools',
      '手机/电脑响应式 + 触摸目标 responsive & touch',
      r2.status === 0,
      r2.status === 0 ? `${lines2.length}/${lines2.length}` : detail2.slice(0, 300),
      (Date.now() - s2) / 1000
    );
  }

  if (WEB.some((m) => want(m.dir)) && !quick) {
    // 新人第一次打开：首屏每个可点元素都有效果、平板和手机无横向溢出（只读，不改仓库）/ first-screen clicks and overflow
    const sel = WEB.filter((m) => want(m.dir))
      .map((m) => m.dir)
      .join(',');
    step(
      '网页工具 web tools',
      '首屏点击与适配 first-screen clicks & layout',
      'node',
      ['tools/accept/ux-audit.js', '--only=' + sel],
      { env: envFull },
      (o) => String(o.split('\n').filter((l) => /^· .*✓/.test(l)).length) + ' 个工具通过 / tools passed'
    );
  }

  for (const m of MINI.filter((m) => want(m.dir) || (m.unit && want(m.unit)))) {
    const p = m.dir;
    unitTests(p, m.unit || m.dir);
    if (!quick) {
      const out = path.join(os.tmpdir(), `audit-${path.basename(m.dir)}.md`);
      const argv = ['tools/wx-preview/audit.js', m.dir, '--out', out];
      if (m.dir === 'design-system/miniprogram') argv.push('--query', 'pages/detail/index=key=patrol');
      const ok = step(p, '无假按钮巡检 dead-button audit', 'node', argv, { env: envFull }, () => {
        const md = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
        return (/共 \d+ 个可点击元素[^\n]*/.exec(md) || [''])[0].slice(0, 120);
      });
      if (ok && fs.existsSync(out)) {
        const md = fs.readFileSync(out, 'utf8');
        const m2 = /缺方法 (\d+)，报错 (\d+)/.exec(md);
        if (m2 && (Number(m2[1]) > 0 || Number(m2[2]) > 0)) {
          results[results.length - 1].ok = false;
          results[results.length - 1].note = `缺方法 ${m2[1]}，报错 ${m2[2]}`;
        }
      }
    }
  }

  if (wasClean) {
    fs.rmSync(MARKER, { force: true });
    const n = restoreScreenshots();
    if (n) console.log(`已还原端到端测试重拍的 ${n} 张截图 / restored ${n} screenshots re-shot by the e2e tests`);
  }
  report();
}

function report() {
  const failed = results.filter((r) => !r.ok);
  const lines = [
    '# 验收报告 / Acceptance report',
    '',
    `${new Date().toISOString()} · Node ${process.version} · ${os.platform()} ${os.arch()}${quick ? ' · quick' : ''}`,
    '',
    '| 项目 Project | 检查 Check | 结果 Result | 说明 Note | 用时 Time |',
    '|---|---|---|---|---|',
    ...results.map(
      (r) =>
        `| ${r.project} | ${r.step} | ${r.ok ? '✓' : '✗'} | ${r.note.replace(/\|/g, '/')} | ${r.secs.toFixed(0)}s |`
    ),
    '',
    failed.length ? `**${failed.length} 项未通过 / failed**` : '**全部通过 / all passed**'
  ];
  fs.writeFileSync(path.join(ROOT, 'acceptance-report.md'), lines.join('\n') + '\n');
  console.log(
    `\n${failed.length ? `✗ ${failed.length} / ${results.length} 项未通过` : `✓ ${results.length} 项全部通过`} · ${((Date.now() - t0) / 60000).toFixed(1)} 分钟 · 报告 report: acceptance-report.md`
  );
  process.exit(failed.length ? 1 : 0);
}

main();
