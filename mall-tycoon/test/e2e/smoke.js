#!/usr/bin/env node
'use strict';
/**
 * 商场物业经营模拟 · 浏览器冒烟测试 / browser smoke test（npm run test:e2e）
 *
 * 用 Chromium 打开 index.html（file://），按真实玩家的顺序走一遍：
 * 新游戏 → 新手引导 → 招商签约一个铺位 → 调整人员 → 结束月份 → 结算弹窗 → 处理事件 → 存档 →
 * 刷新页面 → 读档并确认状态一致 → 导出存档文件并在 Node 里解析校验 → 导入坏文件被拒绝 →
 * 帮助页 → 财务曲线 → 快捷键 → 深色主题与英文界面 → 手机布局；全程不能有控制台错误或未捕获异常。
 * 截图写到 docs/screenshots/（PNG，单张必须小于 300 KB）。
 *
 * 查找 Playwright 的顺序：环境变量 PLAYWRIGHT_CORE_PATH → require('playwright-core') → require('playwright')；
 * 都找不到时打印安装说明并以退出码 0 跳过（本测试不进默认的 npm test）。
 * 可选环境变量：E2E_HEADFUL=1 显示浏览器窗口；E2E_NO_SCREENSHOTS=1 不写截图。
 *
 * 无头 Chromium 在同一个页面里连续操作太久可能崩掉渲染进程，所以每一大段都在同一个浏览器上下文里开新页面，
 * localStorage 在上下文内共享，存档不会丢。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const URL_INDEX = 'file://' + path.join(ROOT, 'index.html').split(path.sep).join('/');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const SHOT_LIMIT = 300 * 1024;

const { BALANCE } = require(path.join(ROOT, 'js/core/balance.js'));
const Engine = require(path.join(ROOT, 'js/core/engine.js'));
const SaveLib = require(path.join(ROOT, 'js/core/save.js'));

const results = [];
const shotsTaken = [];
const t0 = Date.now();

function step(name) {
  results.push({ name, ok: null });
  process.stdout.write('· ' + name + ' … ');
}

function pass(extra) {
  results[results.length - 1].ok = true;
  console.log('通过 / passed' + (extra ? '（' + extra + '）' : ''));
}

function assert(cond, msg) {
  if (!cond) throw new Error('断言失败 / assertion failed: ' + msg);
}

function loadPlaywright() {
  const tries = [];
  if (process.env.PLAYWRIGHT_CORE_PATH) tries.push(process.env.PLAYWRIGHT_CORE_PATH);
  tries.push('playwright-core', 'playwright');
  for (const t of tries) {
    try {
      const pw = require(t);
      if (pw && pw.chromium) return pw;
    } catch (e) {
      // 继续尝试下一个
    }
  }
  return null;
}

// ———————————————————— 页面工具 ————————————————————

async function openPage(ctx, errors, label) {
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${label}] console.${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${label}] pageerror: ${e.message}`));
  page.on('crash', () => errors.push(`[${label}] 页面崩溃 / page crashed`));
  await page.goto(URL_INDEX);
  await page.waitForFunction(() => window.Mall && window.Mall.app && window.Mall.app.ready === true);
  return page;
}

async function dismissToasts(page) {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
}

async function shot(page, name, opts) {
  if (process.env.E2E_NO_SCREENSHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const file = path.join(SHOTS, name);
  await dismissToasts(page);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(350);
  await page.screenshot(Object.assign({ path: file }, opts || {}));
  const size = fs.statSync(file).size;
  assert(size <= SHOT_LIMIT, `截图 ${name} 有 ${Math.round(size / 1024)} KB，超过 300 KB / screenshot too large`);
  shotsTaken.push(name + '（' + Math.round(size / 1024) + ' KB）');
}

/** 页面上渲染出来的每个 [data-action] 都要有处理函数（补充单测里无法静态确定的操作名） */
async function assertActionsBound(page, where) {
  const missing = await page.evaluate(() => {
    const acts = window.Mall.app.actions;
    return Array.from(
      new Set(Array.from(document.querySelectorAll('[data-action]')).map((e) => e.dataset.action))
    ).filter((a) => typeof acts[a] !== 'function');
  });
  assert(!missing.length, where + ' 有没绑定处理函数的按钮 / unbound actions: ' + missing.join(', '));
}

const appState = (page) => page.evaluate(() => JSON.parse(JSON.stringify(window.Mall.app.s)));

/** 处理掉所有待决事件（每次选第一个可选的选项） */
async function resolveEvents(page) {
  for (let i = 0; i < 6; i++) {
    const n = await page.evaluate(() => window.Mall.app.s.pending.length);
    if (!n) return;
    if (!(await page.$('[data-dialog="event"]'))) await page.click('[data-action="open-event"]');
    await page.waitForSelector('[data-dialog="event"] [data-action="event-choose"]:not([disabled])');
    await page.click('[data-dialog="event"] [data-action="event-choose"]:not([disabled])');
    await page.waitForFunction((k) => window.Mall.app.s.pending.length < k, n);
  }
}

/** 点「结束本月」，等结算弹窗，再关掉它（之后若有事件会弹事件窗） */
async function endMonthViaUi(page) {
  await resolveEvents(page);
  const m = await page.evaluate(() => window.Mall.app.s.month);
  await page.click('#endMonthBtn');
  await page.waitForSelector('[data-dialog="settle"]');
  await page.waitForFunction((x) => window.Mall.app.s.history.length >= x, m);
  return m;
}

async function closeSettlement(page) {
  await page.click('[data-dialog="settle"] .dlg-foot .btn-primary');
  await page.waitForSelector('[data-dialog="settle"]', { state: 'detached' });
}

// ———————————————————— 主流程 ————————————————————

async function main() {
  const pw = loadPlaywright();
  if (!pw) {
    console.log('没有找到 Playwright，跳过浏览器冒烟测试。/ Playwright not found, browser smoke test skipped.');
    console.log('安装方法（只用于测试，不写进依赖）/ install for testing only:');
    console.log('  npm install --no-save playwright-core && npx playwright-core install chromium');
    console.log(
      '或者设置 PLAYWRIGHT_CORE_PATH 指向已安装的 playwright-core 目录 / or point PLAYWRIGHT_CORE_PATH to it.'
    );
    return 0;
  }
  const args = [];
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox');
  const browser = await pw.chromium.launch({ headless: !process.env.E2E_HEADFUL, args });
  const errors = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mall-tycoon-e2e-'));
  const E = Engine.create(BALANCE);
  const Save = SaveLib.create(BALANCE, E);
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: 'zh-CN',
      colorScheme: 'light',
      reducedMotion: 'reduce',
      acceptDownloads: true
    });

    // ========== 第 1 段：开局、引导、招商、人员、结束月份、事件、存档 ==========
    let page = await openPage(ctx, errors, 'play');

    step('首次打开：欢迎弹窗，没有进行中的游戏 / first run: welcome dialog, no game yet');
    await page.waitForSelector('[data-dialog="welcome"]');
    assert(!(await page.$('[data-dialog="welcome"] [data-action="welcome-continue"]')), '首次打开不应有「继续」按钮');
    assert(await page.isDisabled('#endMonthBtn'), '没有游戏时「结束本月」应不可用');
    await assertActionsBound(page, '欢迎弹窗');
    pass();

    step('新游戏：标准难度、固定种子，开局状态正确 / new game with a fixed seed');
    await page.click('[data-dialog="welcome"] [data-action="new-game"]');
    await page.waitForSelector('[data-dialog="newgame"]');
    await page.click('[data-dialog="newgame"] [data-action="ng-set"][data-key="difficulty"][data-value="standard"]');
    await page.fill('[data-dialog="newgame"] [data-input="ng-seed"]', 'e2e-demo');
    await page.click('[data-action="ng-start"]');
    await page.waitForSelector('[data-dialog="newgame"]', { state: 'detached' });
    const s0 = await appState(page);
    assert(s0.seed === 'e2e-demo' && s0.month === 1 && s0.settings.difficulty === 'standard', '开局设置不对');
    assert(s0.cash === BALANCE.difficulty.standard.cash, '开局资金不对：' + s0.cash);
    const ref = E.newGame({ seed: 'e2e-demo', difficulty: 'standard' });
    assert(
      JSON.stringify(ref.units) === JSON.stringify(s0.units),
      '同一种子在 Node 里得到的开局铺位应该完全相同 / same seed, same start'
    );
    pass('cash ' + s0.cash);

    step('新手引导：逐步走完 7 步，目标元素高亮 / guided tour, 7 steps');
    await page.waitForSelector('[data-dialog="tour"]');
    for (let i = 1; i < 7; i++) {
      await page.click('[data-dialog="tour"] [data-action="tour-next"]');
      await page.waitForFunction((n) => window.Mall.app.ui.tourStep === n, i);
      if (i === 2) assert(await page.$('#tab-floor.tour-target'), '第 3 步应高亮「平面图」页签');
    }
    assert(await page.$('#endMonthBtn.tour-target'), '最后一步应高亮「结束本月」');
    await page.click('[data-dialog="tour"] [data-action="tour-skip"]');
    await page.waitForSelector('[data-dialog="tour"]', { state: 'detached' });
    const tourDone = await page.evaluate(() => window.Mall.app.prefs.tutorialDone);
    assert(tourDone === true, '引导结束后应记住 / tutorial flag saved');
    await page.click('#tab-dashboard');
    await page.waitForSelector('.kpis .kpi');
    await assertActionsBound(page, '仪表盘');
    await shot(page, 'desktop-dashboard-light-zh.png');
    pass();

    step('招商：点空铺 → 选意向商户 → 报价直到签约 / lease a vacant unit');
    await page.click('#tab-floor');
    await page.waitForSelector('.floor-grid .unit');
    const target = await page.evaluate(() => {
      const { s, E } = window.Mall.app;
      for (const u of E.UNITS) {
        const us = E.unitState(s, u.id);
        if (us.lease || us.works) continue;
        if (s.prospects.some((p) => E.fits(u, us, p.format))) return u.id;
      }
      return null;
    });
    assert(target, '开局应至少有一个能招商的空铺 / a leasable vacant unit');
    await page.click(`.unit[data-unit="${target}"]`);
    await page.waitForSelector('[data-dialog="unit"] [data-action="pick-prospect"]');
    await page.click('[data-dialog="unit"] [data-action="pick-prospect"]');
    await page.waitForSelector('[data-dialog="unit"] [data-action="negotiate"]');
    const cashBefore = (await appState(page)).cash;
    let signed = false;
    for (let tries = 0; tries < 6 && !signed; tries++) {
      // 报一个偏低的租金，成交概率高
      const market = await page.evaluate(() => {
        const a = window.Mall.app;
        const n = a.ui.nego;
        const u = a.E.UNIT[n.unitId];
        return a.E.marketRent(a.s, u, a.E.unitState(a.s, u.id), a.s.prospects.find((p) => p.uid === n.uid).format);
      });
      await page.fill('[data-dialog="unit"] [data-input="nego-rent"]', String(Math.max(1, Math.round(market * 0.6))));
      await page.press('[data-dialog="unit"] [data-input="nego-rent"]', 'Tab');
      await page.waitForSelector('[data-dialog="unit"] .quote');
      const chance = await page.textContent('[data-dialog="unit"] .quote-main b');
      await page.click('[data-dialog="unit"] [data-action="negotiate"]');
      await page.waitForTimeout(150);
      signed = await page.evaluate((id) => !!window.Mall.app.E.unitState(window.Mall.app.s, id).lease, target);
      if (!signed) {
        const stillPicking = await page.$('[data-dialog="unit"] [data-action="negotiate"]');
        if (!stillPicking) {
          const again = await page.$('[data-dialog="unit"] [data-action="pick-prospect"]');
          if (!again) break;
          await again.click();
          await page.waitForSelector('[data-dialog="unit"] [data-action="negotiate"]');
        }
      }
      if (signed) console.log('  ' + target + ' 成交概率 / deal chance ' + chance);
    }
    assert(signed, target + ' 应该签约成功 / lease should be signed');
    const sLease = await appState(page);
    const lease = sLease.units.find((u) => u.id === target).lease;
    assert(sLease.cash - cashBefore === lease.deposit, '签约收押金：现金应增加押金 / deposit received');
    await page.waitForSelector(`[data-dialog="unit"] .kv`);
    await page.click('[data-dialog="unit"] [data-action="dialog-close"]');
    await page.waitForSelector('[data-dialog="unit"]', { state: 'detached' });
    await shot(page, 'desktop-floor-plan.png');
    pass(target + ' 押金 / deposit ' + lease.deposit);

    step('调整人员：工程 +2、客服 +1，应用后人数与费用正确 / adjust staff');
    await page.click('#tab-ops');
    await page.waitForSelector('[data-action="staff-inc"][data-dept="engineering"]');
    const before = await appState(page);
    await page.click('[data-action="staff-inc"][data-dept="engineering"]');
    await page.click('[data-action="staff-inc"][data-dept="engineering"]');
    await page.click('[data-action="staff-inc"][data-dept="service"]');
    const planText = await page.textContent('.ops .row-actions.between .muted');
    assert(/[0-9]/.test(planText), '应显示调整费用 / plan cost shown');
    await page.click('[data-action="staff-apply"]');
    await page.waitForFunction((n) => window.Mall.app.s.staff.engineering.n === n + 2, before.staff.engineering.n);
    const after = await appState(page);
    const salary = (d) => BALANCE.staff.depts[d].salary;
    const expected = Math.round((2 * salary('engineering') + salary('service')) * BALANCE.staff.hireFeeMonths);
    assert(before.cash - after.cash === expected, `招聘费 / hiring cost ${before.cash - after.cash} ≠ ${expected}`);
    await page.click('[data-action="maint"][data-equip="fire"][data-mode="routine"]');
    await assertActionsBound(page, '人事与运营');
    await shot(page, 'desktop-operations.png');
    pass('hiring cost ' + expected);

    step('结束月份：结算弹窗出现，现金恒等式成立 / end the month, settlement dialog');
    await page.click('#tab-dashboard');
    // 用快捷键（空格）结束月份：焦点不在按钮上时才生效
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Space');
    await page.waitForSelector('[data-dialog="settle"] .settle-hero');
    const s1 = await appState(page);
    const r1 = s1.history[0];
    assert(s1.history.length === 1 && s1.month === 2, '应进入第 2 个月');
    assert(
      r1.cashEnd - r1.cashStart === r1.totalIncome - r1.totalExpense + r1.loanFlow + r1.depositFlow,
      '现金恒等式 / cash identity'
    );
    const heroText = await page.textContent('[data-dialog="settle"] .settle-hero');
    assert(heroText.includes('¥'), '结算弹窗应显示金额');
    const autosaved = await page.evaluate(() => window.Mall.app.store.read('auto'));
    assert(autosaved.ok && autosaved.state.month === 2, '每月结算后应自动存档 / autosave after settlement');
    await shot(page, 'desktop-settlement.png');
    pass('net ' + r1.net);

    step('处理事件：事件弹窗显示选项与效果，选择后生效 / handle an event');
    await closeSettlement(page);
    let guard = 0;
    while (!(await page.evaluate(() => window.Mall.app.s.pending.length)) && guard++ < 8) {
      await endMonthViaUi(page);
      await closeSettlement(page);
    }
    const nPending = await page.evaluate(() => window.Mall.app.s.pending.length);
    assert(nPending > 0, '几个月内应出现事件 / an event within a few months');
    if (!(await page.$('[data-dialog="event"]'))) await page.click('[data-action="open-event"]');
    await page.waitForSelector('[data-dialog="event"] .option');
    const effects = await page.$$eval('[data-dialog="event"] .effects li', (els) =>
      els.map((e) => e.textContent.trim())
    );
    assert(
      effects.length >= 2 && effects.every((x) => x && !/\{\w+\}/.test(x)),
      '每个选项都要有效果说明 / option effects'
    );
    await shot(page, 'desktop-event.png');
    const evId = await page.evaluate(() => window.Mall.app.s.pending[0].id);
    await page.click('[data-dialog="event"] [data-action="event-choose"]:not([disabled])');
    await page.waitForFunction((k) => window.Mall.app.s.pending.length === k - 1, nPending);
    const logged = await page.evaluate(() => window.Mall.app.s.log.some((l) => l.key === 'log.eventHandled'));
    assert(logged, '处理结果应写进日志');
    await resolveEvents(page);
    pass(evId);

    step('再经营几个月，打开财务曲线 / a few more months, finance charts');
    for (let i = 0; i < 3; i++) {
      await endMonthViaUi(page);
      await closeSettlement(page);
      await resolveEvents(page);
    }
    await page.click('#tab-finance');
    await page.waitForSelector('.charts-grid svg.chart polyline');
    const lines = await page.$$eval('.charts-grid svg.chart polyline', (els) => els.length);
    assert(lines >= 9, '财务页应有 4 张图、至少 9 条曲线 / 4 charts');
    await assertActionsBound(page, '财务');
    await shot(page, 'desktop-finance-charts.png', { fullPage: true });
    pass(lines + ' 条曲线 / lines');

    step('存档：存到存档位 1，列表显示月份、资金、评分 / save to slot 1');
    await page.click('[data-action="open-saves"]');
    await page.waitForSelector('[data-dialog="saves"] [data-action="slot-save"][data-slot="1"]');
    await page.click('[data-dialog="saves"] [data-action="slot-save"][data-slot="1"]');
    await page.waitForSelector('[data-dialog="saves"] [data-slot-row="1"].slot-ok');
    const savedState = await appState(page);
    const meta = await page.textContent('[data-dialog="saves"] [data-slot-row="1"] .slot-meta');
    assert(meta.includes(String(savedState.month)), '存档位应显示月份');
    await assertActionsBound(page, '存档');
    // 覆盖已有存档要二次确认
    await page.click('[data-dialog="saves"] [data-action="slot-save"][data-slot="1"]');
    await page.waitForSelector('[data-dialog="confirm"]');
    await page.click('[data-dialog="confirm"] [data-action="confirm-no"]');
    await page.waitForSelector('[data-dialog="confirm"]', { state: 'detached' });
    await page.click('[data-dialog="saves"] [data-action="dialog-close"]');
    fs.writeFileSync(path.join(tmp, 'saved-state.json'), JSON.stringify(savedState));
    pass('month ' + savedState.month);

    // 存档后再推进一个月，读档时才看得出状态换回来了
    await endMonthViaUi(page);
    await closeSettlement(page);
    await resolveEvents(page);
    await page.close();

    // ========== 第 2 段：刷新后读档、导出、导入、帮助、快捷键 ==========
    page = await openPage(ctx, errors, 'reload');

    step('刷新页面：欢迎弹窗提供「继续上次的游戏」/ reload: continue offered');
    await page.waitForSelector('[data-dialog="welcome"] [data-action="welcome-continue"]');
    pass();

    step('读档：读取存档位 1，状态与存档时完全一致 / load slot 1, state matches');
    await page.click('[data-dialog="welcome"] [data-action="welcome-continue"]');
    await page.waitForSelector('[data-dialog="welcome"]', { state: 'detached' });
    if (await page.$('[data-dialog="event"]')) await page.click('[data-dialog="event"] [data-action="dialog-close"]');
    const progressed = await appState(page);
    assert(progressed.month === savedState.month + 1, '自动存档应比存档位 1 多一个月');
    await page.click('[data-action="open-saves"]');
    await page.click('[data-dialog="saves"] [data-action="slot-load"][data-slot="1"]');
    await page.waitForSelector('[data-dialog="confirm"]');
    await page.click('[data-dialog="confirm"] [data-action="confirm-yes"]');
    await page.waitForFunction((m) => window.Mall.app.s.month === m, savedState.month);
    const loaded = await appState(page);
    assert(
      JSON.stringify(loaded) === JSON.stringify(savedState),
      '读档后的状态应与存档时一致 / loaded state equals saved state'
    );
    pass('month ' + loaded.month);

    step('导出存档：下载 JSON，在 Node 里解析并通过版本与校验和检查 / export save and validate');
    if (await page.$('[data-dialog="event"]')) await page.click('[data-dialog="event"] [data-action="dialog-close"]');
    await page.click('[data-action="open-saves"]');
    await page.waitForSelector('[data-dialog="saves"] [data-action="export-save"]');
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('[data-dialog="saves"] [data-action="export-save"]')
    ]);
    const exportFile = path.join(tmp, dl.suggestedFilename());
    await dl.saveAs(exportFile);
    const text = fs.readFileSync(exportFile, 'utf8');
    const obj = JSON.parse(text);
    assert(
      obj.app === 'mall-tycoon' && obj.version === SaveLib.VERSION && /^[0-9a-f]{16}$/.test(obj.checksum),
      '信封字段 / envelope'
    );
    const parsed = Save.parse(text);
    assert(parsed.ok, '导出的文件应通过校验 / exported file validates: ' + JSON.stringify(parsed));
    assert(JSON.stringify(parsed.state) === JSON.stringify(savedState), '导出的状态应与当前一致');
    assert(/^mall-tycoon-m\d\d-/.test(dl.suggestedFilename()), '文件名 / file name ' + dl.suggestedFilename());
    pass(dl.suggestedFilename() + ' · ' + Math.round(text.length / 1024) + ' KB');

    step('导入改坏的存档：被拒绝并说明原因，当前游戏不变 / tampered import is rejected');
    const bad = JSON.parse(text);
    bad.state.cash = 'lots';
    const badFile = path.join(tmp, 'bad-save.json');
    fs.writeFileSync(badFile, JSON.stringify(bad));
    await page.setInputFiles('#importFile', badFile);
    await page.waitForSelector('.toast-bad');
    const toastText = await page.textContent('.toast-bad');
    assert(/cash/.test(toastText), '错误提示应指出出错的字段 / error names the field: ' + toastText);
    const unchanged = await appState(page);
    assert(JSON.stringify(unchanged) === JSON.stringify(savedState), '导入失败不能动现有数据');
    const newer = JSON.parse(text);
    newer.version = SaveLib.VERSION + 1;
    const newerFile = path.join(tmp, 'newer-save.json');
    fs.writeFileSync(newerFile, JSON.stringify(newer));
    await dismissToasts(page);
    await page.setInputFiles('#importFile', newerFile);
    await page.waitForSelector('.toast-bad');
    assert(/版本|version/i.test(await page.textContent('.toast-bad')), '版本过新要说明原因');
    await page.click('[data-dialog="saves"] [data-action="dialog-close"]');
    pass(toastText.trim().slice(0, 40));

    step('帮助页：玩法、公式、参数表、事件表、评分，数字来自数值配置 / help page');
    await page.click('[data-action="open-help"]');
    await page.waitForSelector('[data-dialog="help"] .help-body');
    for (const tab of ['formulas', 'params', 'events', 'score', 'rules']) {
      await page.click(`[data-dialog="help"] [data-action="help-tab"][data-tab="${tab}"]`);
      await page.waitForSelector(
        `[data-dialog="help"] [data-action="help-tab"][data-tab="${tab}"][aria-selected="true"]`
      );
    }
    await page.click('[data-dialog="help"] [data-action="help-tab"][data-tab="events"]');
    const cards = await page.$$eval('[data-dialog="help"] .event-card', (els) => els.length);
    assert(cards === Object.keys(BALANCE.events).length, '事件表应列出全部事件 / all events listed: ' + cards);
    const helpText = await page.textContent('[data-dialog="help"] .help-body');
    assert(!/\{\w+\}/.test(helpText), '帮助页不能有没替换的占位符');
    await page.click('[data-dialog="help"] [data-action="help-tab"][data-tab="rules"]');
    await assertActionsBound(page, '帮助');
    await shot(page, 'desktop-help.png');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-dialog="help"]', { state: 'detached' });
    pass(cards + ' 个事件 / events');

    step('快捷键：? 打开快捷键面板，数字键切换页面 / keyboard shortcuts');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Shift+Slash');
    await page.waitForSelector('[data-dialog="shortcuts"] kbd');
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-dialog="shortcuts"]', { state: 'detached' });
    await page.keyboard.press('6');
    await page.waitForSelector('#tab-log[aria-selected="true"]');
    await page.waitForSelector('.log-list .log-item');
    await page.keyboard.press('1');
    await page.waitForSelector('#tab-dashboard[aria-selected="true"]');
    pass();

    step('删除存档要二次确认 / deleting a save asks first');
    await page.click('[data-action="open-saves"]');
    await page.click('[data-dialog="saves"] [data-action="slot-save"][data-slot="2"]');
    await page.waitForSelector('[data-dialog="saves"] [data-slot-row="2"].slot-ok');
    await page.click('[data-dialog="saves"] [data-action="slot-delete"][data-slot="2"]');
    await page.waitForSelector('[data-dialog="confirm"]');
    await page.click('[data-dialog="confirm"] [data-action="confirm-yes"]');
    await page.waitForSelector('[data-dialog="saves"] [data-slot-row="2"].slot-empty');
    await page.click('[data-dialog="saves"] [data-action="dialog-close"]');
    pass();
    await page.close();

    // ========== 第 3 段：深色主题与英文界面 ==========
    page = await openPage(ctx, errors, 'dark-en');

    step('深色主题与 English：切换后记住，界面文字是英文 / dark theme and English, remembered');
    await page.click('[data-dialog="welcome"] [data-action="welcome-continue"]');
    await page.waitForSelector('[data-dialog="welcome"]', { state: 'detached' });
    if (await page.$('[data-dialog="event"]')) await page.click('[data-dialog="event"] [data-action="dialog-close"]');
    while (
      (await page.getAttribute('html', 'data-theme')) !== 'dark' ||
      (await page.evaluate(() => window.Mall.app.prefs.theme)) !== 'dark'
    ) {
      await page.click('#themeBtn');
    }
    await page.click('#langBtn');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    const endLabel = await page.textContent('#endMonthBtn');
    assert(/End month/.test(endLabel), '英文界面 / English label: ' + endLabel);
    const bodyText = await page.textContent('#main');
    assert(!/[\u4e00-\u9fff]/.test(bodyText), '英文界面的主区域不应有中文 / no Chinese in the English dashboard');
    await shot(page, 'desktop-dashboard-dark-en.png');
    await page.click('#tab-floor');
    await page.waitForSelector('.floor-grid .unit');
    await shot(page, 'desktop-floor-plan-dark-en.png');
    await page.close();
    page = await openPage(ctx, errors, 'dark-en-reload');
    assert((await page.getAttribute('html', 'data-theme')) === 'dark', '刷新后应保持深色');
    assert((await page.getAttribute('html', 'lang')) === 'en', '刷新后应保持英文');
    await page.close();
    pass();

    // ========== 第 4 段：手机布局 ==========
    step('手机布局（390×844）：仪表盘与平面图可用 / phone layout');
    const mctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      colorScheme: 'light',
      reducedMotion: 'reduce'
    });
    const m = await openPage(mctx, errors, 'mobile');
    await m.click('[data-dialog="welcome"] [data-action="new-game"]');
    await m.fill('[data-dialog="newgame"] [data-input="ng-seed"]', 'mobile-demo');
    await m.click('[data-action="ng-start"]');
    await m.waitForSelector('[data-dialog="tour"]');
    await m.click('[data-dialog="tour"] [data-action="tour-skip"]');
    await m.waitForSelector('[data-dialog="tour"]', { state: 'detached' });
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 1, '手机上不应横向溢出 / no horizontal overflow: ' + overflow);
    await shot(m, 'mobile-dashboard.png');
    await m.click('#tab-floor');
    await m.waitForSelector('.floor-grid .unit');
    const overflow2 = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow2 <= 1, '平面图不应横向溢出: ' + overflow2);
    await shot(m, 'mobile-floor-plan.png');
    await mctx.close();
    pass();

    step('没有控制台错误和未捕获异常 / no console errors or uncaught exceptions');
    assert(!errors.length, '\n  ' + errors.join('\n  '));
    pass();
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const sec = Math.round((Date.now() - t0) / 1000);
  if (shotsTaken.length) console.log('\n截图 / screenshots: ' + shotsTaken.join('、'));
  console.log(
    `\n浏览器冒烟测试：${results.length} 项全部通过（${sec} 秒）。/ Browser smoke test: all ${results.length} steps passed (${sec} s).`
  );
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.log('失败 / failed');
    console.error(e && e.stack ? e.stack : e);
    const done = results.filter((r) => r.ok).length;
    console.log(`\n浏览器冒烟测试：第 ${done + 1} 项失败。/ Browser smoke test failed at step ${done + 1}.`);
    process.exitCode = 1;
  }
);
