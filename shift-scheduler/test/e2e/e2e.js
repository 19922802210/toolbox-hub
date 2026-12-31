#!/usr/bin/env node
'use strict';
/**
 * 浏览器冒烟测试（npm run test:e2e）：用无头 Chromium 打开 index.html（file://）走一遍主要流程，
 * 断言没有控制台错误和未捕获异常，并生成截图到 docs/screenshots/。
 *
 * 流程：首次打开 → 载入示例 → 求解 → 看到结果 → 改一个格子出现违规提示 → 导出 Excel（检查下载文件）
 *      → 导出 CSV、打印版式（PDF）→ 载入无解示例 → 看到冲突说明 → 一键应用建议 → 再求解成功
 *      → 深色主题、英文界面、手机尺寸截图 → 键盘移动格子焦点 → 刷新后数据仍在 → 损坏数据提示
 *      → 通过 npm run serve 的 http 地址打开，确认求解在 Web Worker 里运行。
 *
 * 需要 playwright-core（或 playwright）和 Chromium：
 *   1. 环境变量 PLAYWRIGHT_CORE_PATH 指向 playwright-core 目录；或
 *   2. 能 require('playwright-core') / require('playwright')（例如 npm i -D playwright-core 后 npx playwright install chromium）。
 * 找不到时打印安装说明并以退出码 0 跳过。中文截图需要系统有中文字体（Linux 可用 FONTCONFIG_FILE 指定字体配置）。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const TMP = path.join(ROOT, '.tmp', 'e2e');

function loadPlaywright() {
  const tries = [];
  if (process.env.PLAYWRIGHT_CORE_PATH) tries.push(process.env.PLAYWRIGHT_CORE_PATH);
  tries.push('playwright-core', 'playwright');
  for (const t of tries) {
    try {
      return require(t);
    } catch (e) {
      // 继续尝试下一个
    }
  }
  return null;
}

const pw = loadPlaywright();
if (!pw) {
  console.log('跳过 e2e：没有找到 playwright-core / playwright。');
  console.log('安装方法：在任意目录 npm i playwright-core && npx playwright install chromium，');
  console.log('然后 PLAYWRIGHT_CORE_PATH=<该目录>/node_modules/playwright-core npm run test:e2e');
  process.exit(0);
}

const { createServer } = require(path.join(ROOT, 'scripts', 'serve.js'));
const XLSX = require(path.join(ROOT, 'lib', 'xlsx.full.min.js'));

const fileUrl = 'file://' + path.join(ROOT, 'index.html');
let failures = 0;
const steps = [];

function check(cond, msg) {
  if (cond) steps.push('✔ ' + msg);
  else {
    failures++;
    steps.push('✖ ' + msg);
  }
}

function watch(page, label, errors) {
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(label + ' console.' + m.type() + ': ' + m.text());
  });
  page.on('pageerror', (e) => errors.push(label + ' pageerror: ' + e.message));
}

// 主题按钮是三档循环（跟随系统 → 浅色 → 深色），点到想要的那一档为止 / the theme button cycles three ways; press until the wanted one
async function themeTo(p, want) {
  for (let i = 0; i < 3 && (await p.getAttribute('html', 'data-theme')) !== want; i++) await p.click('#btn-theme');
}

async function clearToasts(page) {
  await page.evaluate(() => {
    const r = document.getElementById('toast-root');
    while (r.firstChild) r.removeChild(r.firstChild);
    document.activeElement && document.activeElement.blur && document.activeElement.blur();
  });
}

async function shot(page, name) {
  await clearToasts(page);
  await page.mouse.move(1, 1);
  // 等自动保存（350 毫秒防抖）完成，顶栏显示「已自动保存」
  await page.waitForFunction(() => window.ShiftApp.state.saveState !== 'saving', null, { timeout: 5000 });
  await page.waitForTimeout(150);
  const file = path.join(SHOTS, name);
  await page.screenshot({ path: file });
  const kb = Math.round(fs.statSync(file).size / 1024);
  check(kb < 300, '截图 ' + name + '（' + kb + ' KB）');
}

/** 把某张卡片滚到顶栏下方（顶栏和手机导航是固定的，要留出它们的高度） */
async function scrollToCard(page, sel) {
  await page.evaluate((s) => {
    const el = document.querySelector(s);
    const top = el.getBoundingClientRect().top + window.scrollY;
    const nav = document.querySelector('.sidenav');
    const offset =
      document.querySelector('.topbar').offsetHeight + (window.innerWidth <= 960 ? nav.offsetHeight : 0) + 12;
    window.scrollTo(0, Math.max(0, top - offset));
  }, sel);
}

async function loadSample(page, id, confirm) {
  await page.goto(fileUrlOf(page) + '#/data');
  await page.click('[data-sample="' + id + '"]');
  if (confirm) await page.click('dialog.modal .btn-danger');
  await page.waitForSelector('#btn-solve-main');
}

function fileUrlOf(page) {
  const u = page.url();
  return u.split('#')[0];
}

async function solve(page) {
  await page.click('#btn-solve-main');
  await page.waitForFunction(() => !window.ShiftApp.state.run, null, { timeout: 60000 });
}

(async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(TMP, { recursive: true });
  const browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const errors = [];
  try {
    // ---------- 桌面，浅色，中文，file:// ----------
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      acceptDownloads: true,
      reducedMotion: 'reduce',
      colorScheme: 'light',
      locale: 'zh-CN'
    });
    const page = await ctx.newPage();
    watch(page, 'desktop', errors);
    await page.goto(fileUrl);
    await page.waitForSelector('.card-welcome');
    check(true, '首次打开显示欢迎卡片和示例');
    check((await page.textContent('#brand-title')) === '智能排班求解器', '默认中文界面');
    await shot(page, 'desktop-welcome-light.png');

    await page.click('.card-welcome .sample-card:first-child button');
    await page.waitForSelector('#btn-solve-main');
    await solve(page);
    await page.waitForSelector('.matrix .cell');
    const status = await page.textContent('.status-line');
    check(/硬约束全部满足/.test(status), '求解成功：' + status.trim().slice(0, 40));
    check(/主线程分片/.test(status), 'file:// 下退回主线程分片执行');
    const cells = await page.$$eval('.matrix tbody .cell', (els) => els.length);
    check(cells === 12 * 31, '日历矩阵 12 × 31 = ' + cells + ' 格');
    check((await page.$$('.viol-panel')).length === 0, '初始结果没有违规');
    await scrollToCard(page, '.card-result');
    await shot(page, 'desktop-results-light.png');

    // 改一个格子：把某个有班的格子改成休息 → 人数不足
    const target = await page.$('.matrix tbody tr:nth-child(2) .cell:not(.is-off):not(.is-leave)');
    await target.click();
    await page.waitForSelector('.popover .cell-option');
    await page.click('.popover .cell-option[aria-checked="false"] >> nth=0');
    await page.waitForSelector('.viol-panel');
    const viol = await page.textContent('.viol-panel');
    check(/违反硬约束/.test(viol) && /人/.test(viol), '手动改格子后出现违规提示：' + viol.trim().slice(0, 30));
    check((await page.$$('.matrix .cov.is-bad')).length > 0, '覆盖行标红');
    check((await page.$$('.matrix .cell.is-locked')).length === 1, '改过的格子自动锁定');
    await scrollToCard(page, '.card-result');
    await shot(page, 'desktop-violation-light.png');

    // 键盘：方向键在格子之间移动
    await page.focus('.matrix .cell[data-p="0"][data-d="0"]');
    await page.keyboard.press('ArrowRight');
    const d = await page.evaluate(() => document.activeElement.dataset.d);
    check(d === '1', '方向键移动格子焦点');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.popover');
    await page.keyboard.press('Escape');
    check((await page.$$('.popover')).length === 0, 'Esc 关闭格子编辑');

    // 导出 Excel
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-xlsx')]);
    const xlsxPath = path.join(TMP, 'export.xlsx');
    await dl.saveAs(xlsxPath);
    const size = fs.existsSync(xlsxPath) ? fs.statSync(xlsxPath).size : 0;
    check(size > 5000, '导出 Excel 文件存在（' + Math.round(size / 1024) + ' KB）');
    const wb = XLSX.read(fs.readFileSync(xlsxPath), { type: 'buffer' });
    check(wb.SheetNames.length >= 3 && wb.SheetNames[0] === '排班表', 'Excel 工作表：' + wb.SheetNames.join('、'));
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#btn-export-csv')]);
    const csvPath = path.join(TMP, 'export.csv');
    await dl2.saveAs(csvPath);
    check(fs.readFileSync(csvPath, 'utf8').startsWith('\uFEFF姓名,'), '导出 CSV');
    const [dl3] = await Promise.all([page.waitForEvent('download'), page.click('text=导出项目')]);
    const jsonPath = path.join(TMP, 'project.json');
    await dl3.saveAs(jsonPath);
    check(JSON.parse(fs.readFileSync(jsonPath, 'utf8')).format === 'shift-scheduler-project', '导出项目 JSON');

    // 打印版式：生成打印内容，用 print 媒体导出 A4 横向 PDF
    await page.evaluate(() => window.ShiftApp.buildPrintView());
    await page.emulateMedia({ media: 'print' });
    const pdfPath = path.join(TMP, 'print.pdf');
    await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
    await page.emulateMedia({ media: 'screen' });
    check(
      fs.statSync(pdfPath).size > 10000,
      '打印版式生成 PDF（' + Math.round(fs.statSync(pdfPath).size / 1024) + ' KB）'
    );

    // 刷新后数据还在（自动保存）
    await page.reload();
    await page.waitForSelector('.matrix .cell');
    check((await page.$$('.matrix .cell.is-locked')).length === 1, '刷新后方案和锁定格仍在');

    // 多方案：再求解一次，出现第 2 个方案，可以对比
    await solve(page);
    check((await page.$$('.plan-tab')).length === 2, '保留多个方案');
    await page.click('text=对比方案');
    await page.waitForSelector('.compare-table');
    check(true, '方案对比对话框');
    await page.click('dialog.modal .btn-primary');
    check((await page.$$('.matrix .cell.is-diff')).length > 0, '高亮两个方案的差异');

    // 无解示例 → 诊断 → 一键应用建议 → 再求解成功
    await loadSample(page, 'understaffed-8', true);
    await solve(page);
    await page.waitForSelector('.card-diag .diag-item');
    const reason = await page.textContent('.card-diag .diag-item');
    check(/1 月 8 日/.test(reason) && /王五/.test(reason), '冲突说明：' + reason.trim().slice(0, 50));
    await scrollToCard(page, '.card-diag');
    await shot(page, 'desktop-diagnosis-light.png');
    await page.click('[data-suggestion] >> nth=0');
    await page.waitForFunction(() => !window.ShiftApp.state.run && window.ShiftApp.state.lastSolve, null, {
      timeout: 60000
    });
    await page.waitForSelector('.matrix .cell');
    check(/硬约束全部满足/.test(await page.textContent('.status-line')), '应用建议后再求解成功');
    check((await page.$$('.card-diag')).length === 0, '诊断面板消失');

    // 隐蔽冲突示例：极小冲突集
    await loadSample(page, 'rest-conflict-3', true);
    await solve(page);
    await page.waitForSelector('.card-diag .diag-item');
    const mus = await page.textContent('.card-diag');
    check(/极小冲突集|去掉其中任意一条/.test(mus), '隐蔽冲突给出极小冲突集');
    await page.click('.card-diag details summary >> nth=0');
    await scrollToCard(page, '.card-diag');
    await shot(page, 'desktop-conflict-set-light.png');

    // 深色主题
    await loadSample(page, 'security-12', true);
    await solve(page);
    await themeTo(page, 'dark');
    check((await page.getAttribute('html', 'data-theme')) === 'dark', '切换深色主题');
    await scrollToCard(page, '.card-result');
    await shot(page, 'desktop-results-dark.png');
    await page.goto(fileUrlOf(page) + '#/people');
    await page.waitForSelector('.people-table');
    await shot(page, 'desktop-people-dark.png');

    // 英文界面
    await page.click('#btn-lang');
    check((await page.textContent('#brand-title')) === 'Shift Scheduler', '切换英文界面');
    await page.goto(fileUrlOf(page) + '#/rules');
    await page.waitForSelector('.rule-card');
    await shot(page, 'desktop-rules-dark-en.png');
    await themeTo(page, 'light');
    await page.goto(fileUrlOf(page) + '#/demand');
    await page.waitForSelector('.demand-grid');
    await shot(page, 'desktop-demand-light-en.png');
    await page.reload();
    await page.waitForSelector('.demand-grid');
    check((await page.textContent('#brand-title')) === 'Shift Scheduler', '刷新后记住语言');
    check((await page.getAttribute('html', 'data-theme')) === 'light', '刷新后记住主题');
    await page.click('#btn-lang');

    // 每个页面都能打开、没有渲染错误
    for (const v of ['period', 'people', 'shifts', 'demand', 'rules', 'objectives', 'results', 'data']) {
      await page.goto(fileUrlOf(page) + '#/' + v);
      await page.waitForSelector('#page-title');
      check((await page.$$('.state-error')).length === 0, '页面 ' + v + ' 正常显示');
    }

    // 损坏的本地数据：提示并保留原值
    await page.evaluate(() => localStorage.setItem('shift-scheduler/state', '{broken'));
    await page.reload();
    await page.waitForSelector('.banner-danger');
    check(/损坏/.test(await page.textContent('.banner-danger')), '损坏数据有明确提示');
    check(
      (await page.evaluate(() => localStorage.getItem('shift-scheduler/state.corrupt'))) === '{broken',
      '损坏的原始数据已备份'
    );
    await ctx.close();

    // ---------- 手机尺寸 ----------
    const mctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      reducedMotion: 'reduce',
      colorScheme: 'light'
    });
    const m = await mctx.newPage();
    watch(m, 'mobile', errors);
    await m.goto(fileUrl);
    await m.waitForSelector('.card-welcome');
    await m.click('.card-welcome .sample-card:first-child button');
    await m.waitForSelector('#btn-solve-main');
    await solve(m);
    await m.waitForSelector('.matrix .cell');
    await scrollToCard(m, '.card-result');
    await shot(m, 'mobile-results-light.png');
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    check(overflow <= 1, '手机上页面没有横向溢出（表格自己横向滚动）');
    await themeTo(m, 'dark');
    await scrollToCard(m, '.matrix-wrap');
    await shot(m, 'mobile-results-dark.png');
    await m.goto(fileUrlOf(m) + '#/people');
    await m.waitForSelector('.people-table');
    await shot(m, 'mobile-people-dark.png');
    await mctx.close();

    // ---------- http://127.0.0.1（npm run serve）：Web Worker ----------
    const server = createServer(ROOT);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
    const hctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
    const hp = await hctx.newPage();
    watch(hp, 'http', errors);
    await hp.goto(url);
    await hp.waitForSelector('.card-welcome');
    await hp.click('.card-welcome .sample-card:first-child button');
    await hp.waitForSelector('#btn-solve-main');
    await solve(hp);
    await hp.waitForSelector('.matrix .cell');
    const st2 = await hp.textContent('.status-line');
    check(/后台线程/.test(st2), 'http 打开时求解在 Web Worker（后台线程）里运行');
    // 停止按钮：精细优化中途停止
    await hp.selectOption('[data-fk="solver.effort"]', 'thorough');
    await hp.click('#btn-solve-main');
    await hp.waitForSelector('#btn-stop');
    await hp.waitForTimeout(150);
    await hp.click('#btn-stop');
    await hp.waitForFunction(() => !window.ShiftApp.state.run, null, { timeout: 30000 });
    check(true, '停止按钮可用');
    // 页面的 CSP 禁止联网（connect-src 'none'），所以目录穿越检查从 Node 发请求
    const traversal = await new Promise((resolve) => {
      require('http')
        .get(url.replace('index.html', '..%2F..%2Fpackage.json'), (res) => {
          res.resume();
          resolve(res.statusCode);
        })
        .on('error', () => resolve(0));
    });
    check(traversal === 403, '本地服务器拒绝目录穿越（' + traversal + '）');
    const blocked = await hp.evaluate(async () => {
      try {
        await fetch('data:text/plain,x');
        return false;
      } catch (e) {
        return true;
      }
    });
    check(blocked, 'CSP 禁止页面发起网络请求');
    await hctx.close();
    await new Promise((r) => server.close(r));
  } catch (e) {
    failures++;
    steps.push('✖ 异常：' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e));
  } finally {
    await browser.close();
  }
  // 唯一允许的控制台报错：上面故意发起、被 CSP 拦下的探测请求（data:text/plain,x）
  const relevant = errors.filter((x) => !x.includes('data:text/plain,x'));
  check(relevant.length === 0, '没有控制台错误和未捕获异常' + (relevant.length ? '：' + relevant.join(' || ') : ''));
  fs.rmSync(TMP, { recursive: true, force: true });
  for (const s of steps) console.log(s);
  console.log('\n' + (failures ? failures + ' 项失败' : '全部 ' + steps.length + ' 项通过'));
  process.exit(failures ? 1 : 0);
})();
