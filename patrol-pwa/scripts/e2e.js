#!/usr/bin/env node
'use strict';
/**
 * 端到端测试（无头 Chromium）。运行：npm run test:e2e
 *
 * 查找 Playwright 的顺序：环境变量 PLAYWRIGHT_CORE_PATH → require('playwright-core') → require('playwright')；
 * 都找不到时打印安装说明并以退出码 0 跳过（不算失败）。
 *
 * 覆盖：
 *  A. file://（双击打开）：载入演示数据、打开全部页面、Service Worker 状态为「不可用」、无控制台错误；
 *  B. http（scripts/serve.js，端口由系统分配）：
 *     Service Worker 注册并接管 → IndexedDB 存储契约测试 → 载入演示数据 → 开始巡检 →
 *     打卡 3 个点位（输入编码 / 列表选择 + 异常 + 上传测试图片 + 转工单 / 顺序异常）→ 中途刷新不丢数据 →
 *     结束巡检看小结 → 工单流转（开始 → 提交附照片 → 退回 → 再提交 → 关闭）→ 统计页图表 →
 *     导出 CSV / Excel / PNG / JSON 备份并校验文件 → 切离线后刷新仍能打开并继续操作 → 恢复在线；
 *     语言 / 主题 / 大字号切换；截图（手机浅色 / 深色、桌面统计页）。
 *  C. 模拟扫码：注入假的 BarcodeDetector 和假摄像头，验证扫码打卡流程。
 */

const fs = require('fs');
const path = require('path');
const { createServer, listen } = require('./serve.js');
const { encodePng } = require('./gen-icons.js');

const ROOT = path.resolve(__dirname, '..');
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

const results = [];
const problems = [];

async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log('  ✓ ' + name + ' (' + (Date.now() - t0) + ' ms)');
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - t0, err });
    console.log(
      '  ✗ ' +
        name +
        '\n      ' +
        String((err && err.stack) || err)
          .split('\n')
          .slice(0, 6)
          .join('\n      ')
    );
    throw err;
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error('断言失败：' + msg);
}

/** 监听控制台错误和未捕获异常 */
function watch(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(label + ' console.error: ' + m.text());
  });
  page.on('pageerror', (e) => problems.push(label + ' pageerror: ' + e.message));
}

async function ready(page) {
  await page.waitForSelector('html.app-ready');
  await page.waitForFunction(() => !document.querySelector('#view .skeleton'));
}

async function go(page, hash) {
  await page.evaluate((h) => {
    location.hash = h;
  }, hash);
  await page.waitForFunction((h) => location.hash === h, hash);
  await page.waitForTimeout(150);
  await ready(page);
}

async function submitDialog(page) {
  await page.click('dialog[open] [type="submit"]');
}

async function waitToast(page, re) {
  try {
    await page.waitForFunction(
      (src) => Array.from(document.querySelectorAll('.toast')).some((el) => new RegExp(src).test(el.textContent)),
      re.source
    );
  } catch (e) {
    // 超时时把当前所有提示的文字带出来，方便定位 / include visible toasts in the error
    const shown = await page.$$eval('.toast', (els) => els.map((el) => el.textContent.trim()));
    const dialog = await page.$$eval('dialog[open]', (els) => els.map((el) => el.textContent.trim().slice(0, 120)));
    throw new Error(
      '等待提示超时 / toast timeout: ' +
        re +
        ' 当前提示 / visible: ' +
        JSON.stringify(shown) +
        ' 对话框 / dialogs: ' +
        JSON.stringify(dialog),
      { cause: e }
    );
  }
}

/** 测试用图片：1600×1200 的渐变 PNG（压缩后应为 1280×960 的 JPEG） */
function testImage() {
  const w = 1600;
  const h = 1200;
  const px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      px[i] = (x / w) * 255;
      px[i + 1] = (y / h) * 255;
      px[i + 2] = 160;
      px[i + 3] = 255;
    }
  }
  return { name: 'site-photo.png', mimeType: 'image/png', buffer: encodePng(w, h, px) };
}

async function saveDownload(page, trigger, name) {
  const [dl] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const file = path.join(TMP, name || dl.suggestedFilename());
  await dl.saveAs(file);
  return { file, suggested: dl.suggestedFilename(), buf: fs.readFileSync(file) };
}

async function shot(page, name) {
  const file = path.join(SHOTS, name);
  await page.screenshot({ path: file });
  const kb = Math.round(fs.statSync(file).size / 1024);
  console.log('      截图 ' + name + ' ' + kb + ' KB');
}

// ---------- A. file:// ----------

async function fileMode(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1
  });
  const page = await ctx.newPage();
  watch(page, '[file]');
  const url = 'file://' + path.join(ROOT, 'index.html');
  await step('file:// 打开 index.html，显示欢迎页（默认中文）', async () => {
    await page.goto(url);
    await ready(page);
    assert(await page.$('.welcome'), '欢迎页');
    assert((await page.getAttribute('html', 'lang')) === 'zh-CN', '默认中文');
    assert(!(await page.$('link[rel="manifest"]')), 'file:// 不挂载清单');
  });
  await step('file:// 载入演示数据，打开全部页面', async () => {
    await page.click('[data-action="app:loadDemo"]');
    await page.waitForSelector('.banner-demo', { timeout: 30000 });
    await page.waitForSelector('.task-list, .empty');
    for (const h of [
      '#/records',
      '#/tickets',
      '#/stats',
      '#/setup/points',
      '#/setup/areas',
      '#/setup/items',
      '#/setup/templates',
      '#/setup/routes',
      '#/setup/people',
      '#/labels',
      '#/settings',
      '#/today'
    ]) {
      await go(page, h);
      assert(!(await page.$('#view .empty-error')), h + ' 没有错误状态');
    }
    await go(page, '#/stats');
    await page.waitForSelector('.chart-body svg');
    await go(page, '#/settings');
    const sw = await page.textContent('#set-app');
    assert(/双击打开时不可用/.test(sw), 'Service Worker 状态为 file');
  });
  await ctx.close();
}

// ---------- B. http ----------

async function httpMode(browser, base) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    acceptDownloads: true
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  watch(page, '[http]');

  await step('打开页面，Service Worker 注册成功并接管页面，外壳已缓存', async () => {
    await page.goto(base + 'index.html');
    await ready(page);
    await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, {
      timeout: 30000
    });
    const keys = await page.evaluate(() => caches.keys());
    assert(
      keys.some((k) => /^patrol-pwa-shell-0\.1\.0-[0-9a-f]{10}$/.test(k)),
      '缓存名 ' + keys.join(',')
    );
    assert(await page.$('link[rel="manifest"]'), 'http 下挂载清单');
  });

  await step('IndexedDB 实现通过存储契约测试（与 MemoryStore 同一套用例）', async () => {
    await page.addScriptTag({ url: base + 'test/contract/store-contract.js' });
    const passed = await page.evaluate(async () => {
      const s = new window.PatrolIdbStore({ name: 'patrol-pwa-contract-test' });
      await s.open();
      const r = await window.PatrolStoreContract.run(s);
      s.close();
      await new Promise((res) => {
        const q = indexedDB.deleteDatabase('patrol-pwa-contract-test');
        q.onsuccess = q.onerror = q.onblocked = () => res();
      });
      return r;
    });
    assert(passed.length === 7, '通过 ' + passed.length + ' 项');
  });

  await step('载入演示数据：今日任务、演示模式提示条', async () => {
    await page.click('[data-action="app:loadDemo"]');
    await page.waitForSelector('.banner-demo', { timeout: 30000 });
    await page.waitForSelector('.task-list');
    const n = await page.$$eval('.task-card', (els) => els.length);
    assert(n >= 1, '任务数 ' + n);
    assert(/张三/.test(await page.textContent('#person-chip')), '当前巡检员');
    await shot(page, 'mobile-today-light.png');
  });

  let runPoints = [];
  await step('开始一次巡检（有可开始的班次用班次，否则临时巡检）', async () => {
    const start = await page.$('[data-action="today:start"]');
    if (start) await start.click();
    else {
      await page.click('.today-head [data-action="today:adhoc"]');
      await submitDialog(page);
    }
    await page.waitForSelector('.run-head');
    runPoints = await page.$$eval('[data-action="run:point"].point-btn', (els) => els.map((e) => e.dataset.point));
    assert(runPoints.length >= 3, '路线点位数 ' + runPoints.length);
  });

  const codeOf = (pid) =>
    page.evaluate(async (id) => {
      const m = await window.PatrolApp.svc.baseMaps();
      return m.pointsById.get(id).code;
    }, pid);

  await step('打卡第 1 个点位：输入点位编码，其余全部正常', async () => {
    await page.click('[data-action="run:code"]');
    await page.fill('#code-input', (await codeOf(runPoints[0])).toLowerCase());
    await submitDialog(page);
    await page.waitForSelector('.checkin-head');
    await page.click('[data-action="checkin:allOk"]');
    await waitToast(page, /正常/);
    await page.click('[data-action="checkin:done"]');
    await page.waitForSelector('.run-head');
  });

  await step('打卡第 2 个点位：列表选择，标记异常、写说明、上传图片（压缩到 1280）、一键转工单', async () => {
    await page.click('.next-card [data-action="run:point"]');
    await page.waitForSelector('.checkin-head');
    const first = await page.$eval('.item-card', (el) => el.dataset.itemCard);
    await page.click('.item-card [data-status="abnormal"]');
    await page.waitForSelector('#note-' + first);
    await page.fill('#note-' + first, '端到端测试：现场有积水，约 20 cm');
    await page.setInputFiles('#gal-' + first, testImage());
    await page.waitForSelector('.item-card .thumb img[src^="blob:"]', { timeout: 20000 });
    const photo = await page.evaluate(async () => {
      const all = await window.PatrolApp.store.getAll('photos');
      const p = all.sort((a, b) => b.createdAt - a.createdAt)[0];
      // Blob 不能序列化回 Node，在页面里取出需要的字段
      return {
        width: p.width,
        height: p.height,
        mime: p.mime,
        size: p.blob ? p.blob.size : -1,
        type: p.blob ? p.blob.type : ''
      };
    });
    assert(photo.width === 1280 && photo.height === 960, '压缩尺寸 ' + photo.width + '×' + photo.height);
    assert(
      photo.mime === 'image/jpeg' && photo.type === 'image/jpeg' && photo.size > 0 && photo.size < 400000,
      'JPEG ' + photo.size
    );
    await page.click('[data-action="checkin:ticket"]');
    await waitToast(page, /已生成工单 WO-/);
    await page.waitForSelector('.item-card .ticket-link');
    await page.click('[data-action="checkin:allOk"]');
    await waitToast(page, /设为正常/);
    await shot(page, 'mobile-checkin-light.png');
    await page.click('[data-action="checkin:done"]');
    await page.waitForSelector('.run-head');
  });

  await step('中途刷新页面：进度、异常、照片都在（每一步立即落库）', async () => {
    await page.reload();
    await ready(page);
    await page.waitForSelector('.run-head');
    const done = await page.$$eval('.point-done', (els) => els.length);
    assert(done === 2, '已打卡 ' + done);
    await go(page, '#/today');
    await page.waitForSelector('.active-run');
    await page.click('.active-run .btn-primary');
    await page.waitForSelector('.run-head');
  });

  await step('打卡第 3 个点位：不按顺序（选最后一个点位），提示后继续', async () => {
    const last = runPoints[runPoints.length - 1];
    await page.click('[data-action="run:point"][data-point="' + last + '"].point-btn');
    await page.waitForSelector('dialog[open]');
    await submitDialog(page);
    await page.waitForSelector('.checkin-head');
    assert(await page.$('.checkin-head .note-warn'), '顺序异常提示');
    await page.click('[data-action="checkin:allOk"]');
    await page.click('[data-action="checkin:done"]');
    await page.waitForSelector('.run-head');
  });

  await step('结束巡检，小结显示用时、完成率和异常数', async () => {
    await page.click('[data-action="run:finish"]');
    await page.waitForSelector('dialog[open]');
    await submitDialog(page);
    await page.waitForSelector('.done-hero');
    const txt = await page.textContent('.report-head');
    assert(new RegExp('3/' + runPoints.length).test(txt), '完成 3/' + runPoints.length);
    const abnormal = await page.$$eval('.report-point .badge-danger', (els) => els.map((e) => e.textContent));
    assert(
      abnormal.some((t) => /异常 1/.test(t)),
      '异常 1 项'
    );
  });

  let ticketNo = '';
  await step('工单流转：开始 → 提交复查（附处理后照片）→ 退回 → 再提交 → 复查通过关闭', async () => {
    await go(page, '#/tickets');
    await page.fill('#ticket-q', '端到端测试');
    await page.waitForFunction(() => document.querySelectorAll('.ticket-card').length === 1);
    await page.click('.ticket-card');
    await page.waitForSelector('.ticket-detail');
    ticketNo = (await page.textContent('.ticket-detail .ticket-no')).trim();
    assert(/^WO-/.test(ticketNo), '工单编号 ' + ticketNo);
    const act = async (name, note, withPhoto) => {
      await page.click('[data-action="ticket:transition"][data-transition="' + name + '"]');
      await page.waitForSelector('dialog[open] #tr-by');
      if (note) await page.fill('#tr-note', note);
      if (withPhoto) await page.setInputFiles('#tr-photos', testImage());
      await submitDialog(page);
      await page.waitForFunction(() => !document.querySelector('dialog[open]'));
      await page.waitForSelector('[data-action="ticket:delete"]');
    };
    await act('start');
    await act('submit', '已抽水，地面清理干净', true);
    // 退回必须写原因：不写会被拦下
    await page.click('[data-action="ticket:transition"][data-transition="reject"]');
    await page.waitForSelector('dialog[open] #tr-note');
    await submitDialog(page);
    await page.waitForSelector('dialog[open] .field-error');
    await page.fill('#tr-note', '复查仍有积水');
    await submitDialog(page);
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    await act('submit', '再次抽水并疏通排水沟');
    await shot(page, 'mobile-ticket-light.png');
    await act('close', '复查合格');
    const status = await page.textContent('.ticket-detail .ticket-top');
    assert(/已关闭/.test(status), '状态已关闭：' + status);
    const events = await page.$$eval('.timeline .tl-item', (els) => els.length);
    assert(events === 6, '时间线 6 条，实际 ' + events);
    assert((await page.$$('.timeline .thumb img')).length >= 1, '时间线里有处理后照片');
  });

  await step('统计页：指标卡和 8 张 SVG 图表都有内容', async () => {
    await go(page, '#/stats');
    await page.waitForSelector('.chart-body svg');
    const n = await page.$$eval('.chart-body svg.chart-svg', (els) => els.length);
    assert(n === 8, '图表数 ' + n);
    const rects = await page.$$eval(
      '.chart-body svg rect, .chart-body svg path, .chart-body svg circle',
      (els) => els.length
    );
    assert(rects > 100, '图形元素 ' + rects);
    const empty = await page.$$eval(
      '.chart-body svg',
      (els) => els.filter((e) => e.querySelectorAll('rect,path,circle').length === 0).length
    );
    assert(empty === 0, '空图表 ' + empty);
  });

  await step('导出：CSV（BOM + 表头）、Excel（xlsx 压缩包）、PNG 图表', async () => {
    await page.click('[data-action="stats:toggleTable"][data-chart="completion"]');
    await page.waitForSelector('#chart-completion .chart-table:not([hidden]) table');
    const csv = await saveDownload(page, () => page.click('#chart-completion [data-action="stats:csv"]'));
    const text = csv.buf.toString('utf8');
    assert(text.charCodeAt(0) === 0xfeff, 'CSV 带 BOM');
    assert(/^\ufeff日期,计划任务,已定任务/.test(text), 'CSV 表头：' + text.slice(0, 40));
    assert(text.split('\r\n').length >= 31, 'CSV 行数');
    const xlsx = await saveDownload(page, () => page.click('[data-action="stats:excelAll"]'), 'stats-all.xlsx');
    assert(xlsx.buf.slice(0, 2).toString() === 'PK' && xlsx.buf.length > 5000, 'xlsx 是 zip，大小 ' + xlsx.buf.length);
    assert(/^巡检统计-\d{8}-\d{8}\.xlsx$/.test(xlsx.suggested), '文件名 ' + xlsx.suggested);
    const png = await saveDownload(
      page,
      () => page.click('[data-action="stats:png"][data-chart="heatmap"]'),
      'heatmap.png'
    );
    assert(png.buf.slice(1, 4).toString() === 'PNG' && png.buf.length > 3000, 'PNG ' + png.buf.length);
  });

  await step('备份：导出含照片的 JSON，校验结构；合并导入同一份备份不产生重复', async () => {
    await go(page, '#/settings');
    const json = await saveDownload(page, () => page.click('#set-backup [type="submit"]'), 'backup.json');
    const b = JSON.parse(json.buf.toString('utf8'));
    assert(b.format === 'patrol-pwa-backup' && b.schemaVersion === 1, '格式');
    assert(b.photos.length > 5 && b.photos.every((p) => p.data.length > 100), '照片 ' + b.photos.length);
    assert(b.data.tickets.length > 10, '工单 ' + b.data.tickets.length);
    const before = await page.evaluate(() => window.PatrolApp.svc.counts());
    await page.setInputFiles('#set-import', json.file);
    await page.waitForSelector('dialog[open] [name="mode"]');
    await submitDialog(page);
    await waitToast(page, /导入完成：新增 0 条/);
    const after = await page.evaluate(() => window.PatrolApp.svc.counts());
    assert(JSON.stringify(before) === JSON.stringify(after), '条数不变');
  });

  await step('切离线后刷新仍能打开并继续操作（新建工单），然后恢复在线', async () => {
    await ctx.setOffline(true);
    await page.reload();
    await ready(page);
    // 无头 Chromium 刷新后会把页面里的 navigator.onLine 重置为 true（网络仍然是断开的），
    // 再切换一次让页面收到 offline 事件，检查离线指示 / headless Chromium resets navigator.onLine on reload
    await ctx.setOffline(false);
    await ctx.setOffline(true);
    await page.waitForSelector('.net-offline', { timeout: 5000 });
    assert(await page.$('.net-offline'), '离线指示');
    await go(page, '#/tickets');
    await page.click('.toolbar [data-action="tickets:new"]');
    await page.waitForSelector('#tf-title');
    await page.fill('#tf-title', '离线新建：屋面天台门锁损坏');
    await submitDialog(page);
    await page.waitForSelector('.ticket-detail');
    assert(/离线新建/.test(await page.textContent('.ticket-detail h2')), '离线新建的工单');
    await go(page, '#/stats');
    await page.waitForSelector('.chart-body svg');
    await ctx.setOffline(false);
    await page.waitForSelector('.net-online');
  });

  await step('语言、主题、大字号切换并记住', async () => {
    await go(page, '#/settings');
    await page.selectOption('#set-lang', 'en');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    assert(/Settings/.test(await page.textContent('#page-title')), '英文标题');
    await page.click('[data-action="settings:theme"][data-value="dark"]');
    assert((await page.getAttribute('html', 'data-theme')) === 'dark', '深色');
    await page.check('#set-large');
    assert((await page.getAttribute('html', 'data-size')) === 'large', '大字号');
    await page.reload();
    await ready(page);
    assert((await page.getAttribute('html', 'lang')) === 'en', '刷新后仍是英文');
    assert((await page.getAttribute('html', 'data-theme')) === 'dark', '刷新后仍是深色');
    await page.uncheck('#set-large');
    await page.selectOption('#set-lang', 'zh');
    await page.waitForFunction(() => document.documentElement.lang === 'zh-CN');
  });

  await step('手机深色截图：今日、点位检查', async () => {
    await go(page, '#/today');
    await shot(page, 'mobile-today-dark.png');
    await page.click('.today-head [data-action="today:adhoc"]');
    await submitDialog(page);
    await page.waitForSelector('.run-head');
    await page.click('.next-card [data-action="run:point"]');
    await page.waitForSelector('.checkin-head');
    const first = await page.$eval('.item-card', (el) => el.dataset.itemCard);
    await page.click('.item-card [data-status="ok"]');
    await page.click('.item-card:nth-child(2) [data-status="abnormal"]');
    const second = await page.$eval('.item-card:nth-child(2)', (el) => el.dataset.itemCard);
    await page.fill('#note-' + second, '灭火器压力偏低，指针在红区');
    assert(first !== second, '两个检查项');
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, 'mobile-checkin-dark.png');
  });

  await ctx.close();

  // 桌面统计页
  const desk = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    acceptDownloads: true
  });
  const dp = await desk.newPage();
  watch(dp, '[desktop]');
  await step('桌面：统计页、二维码标签页截图（浅色 / 深色）', async () => {
    await dp.goto(base + 'index.html');
    await ready(dp);
    await dp.click('[data-action="app:loadDemo"]');
    await dp.waitForSelector('.banner-demo', { timeout: 30000 });
    await go(dp, '#/stats');
    await dp.waitForSelector('.chart-body svg');
    await dp.evaluate(() => window.scrollTo(0, 0));
    await shot(dp, 'desktop-stats-light.png');
    await go(dp, '#/labels');
    await dp.waitForSelector('.sheet .qr');
    await shot(dp, 'desktop-labels-light.png');
    const pdf = await dp.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true });
    fs.writeFileSync(path.join(TMP, 'labels.pdf'), pdf);
    await go(dp, '#/settings');
    await dp.click('[data-action="settings:theme"][data-value="dark"]');
    await go(dp, '#/stats');
    await dp.waitForSelector('.chart-body svg');
    await shot(dp, 'desktop-stats-dark.png');
    await go(dp, '#/tickets');
    await shot(dp, 'desktop-tickets-dark.png');
  });
  await desk.close();
}

// ---------- C. 模拟扫码 ----------

async function scanMode(browser, base) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    permissions: ['camera']
  });
  await ctx.addInitScript(() => {
    // 假的 BarcodeDetector：第 3 次检测时返回 window.__fakeCode
    let calls = 0;
    class FakeDetector {
      static async getSupportedFormats() {
        return ['qr_code'];
      }
      async detect() {
        calls++;
        return calls >= 3 && window.__fakeCode ? [{ rawValue: window.__fakeCode, format: 'qr_code' }] : [];
      }
    }
    window.BarcodeDetector = FakeDetector;
  });
  const page = await ctx.newPage();
  watch(page, '[scan]');
  await step('模拟扫码：注入 BarcodeDetector 与假摄像头，扫码按钮出现并完成打卡', async () => {
    await page.goto(base + 'index.html');
    await ready(page);
    await page.click('[data-action="app:loadDemo"]');
    await page.waitForSelector('.banner-demo', { timeout: 30000 });
    await page.click('.today-head [data-action="today:adhoc"]');
    await submitDialog(page);
    await page.waitForSelector('[data-action="run:scan"]');
    const pid = await page.$eval('.next-card [data-action="run:point"]', (el) => el.dataset.point);
    const code = await page.evaluate(
      async (id) => (await window.PatrolApp.svc.baseMaps()).pointsById.get(id).code,
      pid
    );
    await page.evaluate((c) => (window.__fakeCode = 'PATROL:' + c), code);
    await page.click('[data-action="run:scan"]');
    await page.waitForSelector('.checkin-head', { timeout: 20000 });
    assert(/扫码/.test(await page.textContent('.checkin-head .eyebrow')), '打卡方式为扫码');
  });
  await ctx.close();
}

async function main() {
  const pw = loadPlaywright();
  if (!pw) {
    console.log('没有找到 Playwright，跳过端到端测试。');
    console.log('安装方法（任选其一，只用于测试，不写进依赖）：');
    console.log('  npm install --no-save playwright-core && npx playwright-core install chromium');
    console.log('  或设置 PLAYWRIGHT_CORE_PATH 指向已有的 playwright-core 目录');
    return 0;
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(TMP, { recursive: true });
  const server = createServer();
  const info = await listen(server, 0, '127.0.0.1', false);
  const browser = await pw.chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  });
  console.log('Chromium ' + browser.version() + ' · 服务地址 ' + info.url);
  let failed = false;
  try {
    console.log('A. file://');
    await fileMode(browser);
    console.log('B. http（' + info.url + '）');
    await httpMode(browser, info.url);
    console.log('C. 模拟扫码');
    await scanMode(browser, info.url);
  } catch (err) {
    failed = true;
  } finally {
    await browser.close();
    server.close();
  }
  if (problems.length) {
    console.log('\n控制台错误 / 未捕获异常：');
    for (const p of problems) console.log('  - ' + p);
  }
  const ok = results.filter((r) => r.ok).length;
  console.log(
    '\n端到端：' +
      ok +
      '/' +
      results.length +
      ' 步通过' +
      (problems.length ? '，控制台错误 ' + problems.length + ' 条' : '，无控制台错误')
  );
  return failed || problems.length ? 1 : 0;
}

if (require.main === module) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(err);
      process.exitCode = 1;
    }
  );
}
