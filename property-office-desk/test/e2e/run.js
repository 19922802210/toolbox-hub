#!/usr/bin/env node
'use strict';
/**
 * 端到端测试（真实 Chromium，不属于 npm test）：npm run test:e2e
 *
 * 用 file:// 打开 index.html，像用户一样点真实按钮：首次设置向导 → 演示数据 → 排班（点击循环、键盘、右键菜单、
 * 停用人员、复制上月、闰年 2 月快速填充）→ 导出并核对 → 打印预览与 A4 横向 PDF（含深色主题）→ 考勤微调（无标注被拒）
 * → 档案盒（搜索、借出归还、粘贴导入、选择 xlsx / GBK CSV 文件导入、超限提示、按筛选导出、导回）→ 夜间抽查（生成、
 * 填写、自动保存、刷新后仍在、历史、异常汇总、导出、多页打印表头重复）→ 设置 → 备份导出、清空二次确认、导入恢复
 * → 英文界面 → 手机与桌面、浅色与深色截图。全程断言没有控制台错误和未捕获异常，并检查每个按钮都绑定了点击处理。
 *
 * 下载的 xlsx 用 SheetJS（lib/ 里同一个文件）读回逐格核对，再用 Python openpyxl 交叉读取；PDF 用 pymupdf 读页数、
 * 文字位置并把第 1 页渲染成 PNG。没有 Python / openpyxl / pymupdf 时跳过对应检查并在结果里注明。
 *
 * 环境：
 *   PLAYWRIGHT_CORE_PATH   playwright-core 所在路径（可选，默认 require('playwright-core') 或 require('playwright')）
 *   PLAYWRIGHT_BROWSERS_PATH  Playwright 浏览器目录（按 Playwright 的约定）
 *   PYTHON                 Python 可执行文件（默认 python3）；PYTHONPATH 可指向装了 openpyxl / pymupdf 的目录
 * 产物：docs/screenshots/*.png（覆盖更新）、test-results/e2e/（下载的 xlsx、PDF、报告 JSON，已被 .gitignore 忽略）
 * 时间固定为 2026-12-30 10:00（Asia/Shanghai），结果与运行日期无关。
 */
/* global PMApp */
const fs = require('node:fs');
const path = require('node:path');
const L = require('./lib.js');
const XLSX = require('../../lib/xlsx.full.min.js');
const Core = require('../../js/core.js');

const ROOT = path.resolve(__dirname, '..', '..');
const INDEX = 'file://' + path.join(ROOT, 'index.html');
const OUT = path.join(ROOT, 'test-results', 'e2e');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const NOW = new Date('2026-12-30T10:00:00+08:00');
const TZ = 'Asia/Shanghai';
const DATA_KEY = 'property-office-desk:data';
const report = { startedAt: new Date().toISOString(), steps: [], screenshots: [], files: [], skipped: [], buttons: {} };
const problems = [];
let currentStep = '';

function step(name) {
  currentStep = name;
  report.steps.push(name);
  console.log('• ' + name);
}

function skip(what, why) {
  const line = what + '：' + why;
  if (report.skipped.indexOf(line) < 0) report.skipped.push(line);
  console.log('  （跳过）' + line);
}

/* ---------- 浏览器与页面 ---------- */

const browsers = [];

/** 启动 Chromium 并登记，出错时统一关闭（否则 Node 进程会一直挂着） */
async function launch(pw, lang) {
  const b = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--lang=' + lang] });
  browsers.push(b);
  return b;
}

async function closeAll() {
  while (browsers.length) {
    const b = browsers.pop();
    try {
      await b.close();
    } catch (e) {
      // 已经关闭
    }
  }
}

async function newPage(browser, opt) {
  const o = Object.assign({ width: 1280, height: 800, locale: 'zh-CN', colorScheme: 'light' }, opt || {});
  const ctx = await browser.newContext({
    viewport: { width: o.width, height: o.height },
    deviceScaleFactor: 1,
    isMobile: !!o.mobile,
    hasTouch: !!o.mobile,
    locale: o.locale,
    timezoneId: TZ,
    colorScheme: o.colorScheme,
    acceptDownloads: true
  });
  if (o.snapshot) {
    await ctx.addInitScript(
      ([k, v]) => {
        if (!localStorage.getItem(k)) localStorage.setItem(k, v);
      },
      [DATA_KEY, o.snapshot]
    );
  }
  const page = await ctx.newPage();
  await page.clock.setFixedTime(NOW);
  const label = o.label || 'page';
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      problems.push('[' + label + '] ' + m.type() + '：' + m.text() + '（步骤：' + currentStep + '）');
  });
  page.on('pageerror', (e) =>
    problems.push('[' + label + '] 未捕获异常：' + e.message + '（步骤：' + currentStep + '）')
  );
  page.on('dialog', (d) => {
    problems.push('[' + label + '] 出现了原生对话框：' + d.message());
    d.dismiss();
  });
  return { ctx, page };
}

async function go(page, route) {
  await page.evaluate((h) => {
    location.hash = h;
  }, '#/' + route);
  await page.waitForFunction(
    (h) =>
      location.hash === h &&
      !document.querySelector('#view .state-loading') &&
      document.querySelector('#view').children.length > 0,
    '#/' + route
  );
}

const data = (page) => page.evaluate(() => PMApp.store.get());

async function setMonth(page, ym) {
  await page.$eval(
    '.monthbar input[type=month]',
    (el, v) => {
      el.value = v;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    },
    ym
  );
  await page.waitForFunction((v) => document.querySelector('.monthbar input[type=month]').value === v, ym);
}

async function download(page, trigger, saveAs) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), trigger()]);
  const file = path.join(OUT, saveAs);
  await dl.saveAs(file);
  report.files.push(path.relative(ROOT, file));
  return { file, suggested: dl.suggestedFilename() };
}

async function shot(page, name, opt) {
  const file = path.join(SHOTS, name + '.png');
  await page.screenshot(Object.assign({ path: file, animations: 'disabled' }, opt || {}));
  const kb = L.fileKb(file);
  report.screenshots.push(name + '.png（' + kb + ' KB）');
  L.assert(kb < 300, name + '.png 超过 300KB（' + kb + ' KB）');
}

async function modalClosed(page) {
  await page.waitForFunction(() => !document.querySelector('#modal-root').children.length);
}

/** 每个按钮都要有点击处理（直接绑定，或通过工厂绑定）——用 DevTools 协议读取真实的事件监听 */
async function checkButtons(page, label) {
  const cdp = await page.context().newCDPSession(page);
  const { result } = await cdp.send('Runtime.evaluate', {
    expression: 'Array.from(document.querySelectorAll("button"))'
  });
  const props = await cdp.send('Runtime.getProperties', { objectId: result.objectId, ownProperties: true });
  let n = 0;
  const bad = [];
  for (const p of props.result) {
    if (!/^\d+$/.test(p.name)) continue;
    n++;
    const ls = await cdp.send('DOMDebugger.getEventListeners', { objectId: p.value.objectId, depth: 0 });
    if (!ls.listeners.some((x) => x.type === 'click')) {
      const desc = await cdp.send('Runtime.callFunctionOn', {
        objectId: p.value.objectId,
        functionDeclaration: 'function () { return this.outerHTML.slice(0, 160); }',
        returnByValue: true
      });
      bad.push(desc.result.value);
    }
  }
  const links = await page.$$eval(
    'a[href]',
    (as) => as.filter((a) => a.getAttribute('href') === '#' || a.getAttribute('href') === '').length
  );
  await cdp.detach();
  report.buttons[label] = n;
  L.eq(bad, [], label + '：没有绑定点击处理的按钮');
  L.eq(links, 0, label + '：占位链接');
  return n;
}

/** 界面上不应出现语言包 key（漏词时 t() 会原样显示 key） */
async function noRawKeys(page, label) {
  const text = await page.evaluate(() => document.body.innerText);
  const m = text.match(
    /\b(?:app|nav|common|list|lang|theme|demo|storage|sync|backup|wiz|dash|sched|staff|shift|kind|stat|week|copy|fill|att|box|imp|insp|issues|set|hol|data|print|file|xlsx|field|err|warn)\.[a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*\b/
  );
  L.assert(!m, label + '：界面上出现了未翻译的 key ' + (m && m[0]));
  return text;
}

/* ---------- 读取与核对 xlsx ---------- */

function readSheetJS(file) {
  const wb = XLSX.read(fs.readFileSync(file), { type: 'buffer' });
  return {
    names: wb.SheetNames,
    rows: wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', blankrows: true }))
  };
}

/** openpyxl 交叉读取：数值与 SheetJS 一致、没有警告、只有文本和数字（没有公式）、视图与打印设置正确 */
function crossCheck(file, sj, expect) {
  const r = L.readXlsxWithOpenpyxl(file);
  if (r.skipped) {
    skip('openpyxl 交叉读取 ' + path.basename(file), r.skipped);
    return null;
  }
  L.eq(r.warnings, [], path.basename(file) + '：openpyxl 读取时有警告');
  L.eq(
    r.sheets.map((s) => s.title),
    sj.names,
    'openpyxl 读到的工作表名'
  );
  r.sheets.forEach((s, i) => {
    const diff = L.sameGrid(sj.rows[i], s.rows);
    L.assert(
      !diff,
      path.basename(file) + ' 第 ' + (i + 1) + ' 张表 SheetJS 与 openpyxl 读出不一致：' + JSON.stringify(diff)
    );
    L.assert(
      s.types.every((tp) => tp === 's' || tp === 'n'),
      path.basename(file) + ' 出现了非文本 / 数字单元格：' + s.types.join(',')
    );
    L.eq(s.orientation, 'landscape', s.title + ' 纸张方向');
    L.eq(s.paper, 9, s.title + ' 纸张 A4');
    L.eq(s.fitToPage, true, s.title + ' 按页宽缩放');
    const e = (expect || [])[i];
    if (e) {
      if (e.freeze) L.eq(s.freeze, e.freeze, s.title + ' 冻结窗格');
      if (e.printTitles) L.eq(s.printTitles, e.printTitles, s.title + ' 打印标题行');
      (e.merged || []).forEach((m) =>
        L.assert(s.merged.indexOf(m) >= 0, s.title + ' 缺少合并单元格 ' + m + '，实际 ' + s.merged.join(' '))
      );
      Object.keys(e.minWidths || {}).forEach((col) =>
        L.assert((s.widths[col] || 0) >= e.minWidths[col], s.title + ' 列 ' + col + ' 宽度 ' + s.widths[col])
      );
      if (e.title) L.eq(s.rows[0][0], e.title, s.title + ' 标题（检查中文没有乱码）');
    }
  });
  return r;
}

/* ---------- PDF ---------- */

/**
 * 按要求的参数导出 PDF：page.pdf({ format: 'A4', landscape: true, printBackground: true })。
 * png：放进 docs/screenshots 的文件名（不含扩展名）；以 / 开头时当作绝对路径（只做检查，不进文档）。
 */
async function makePdf(page, name, png) {
  const buf = await page.pdf({ format: 'A4', landscape: true, printBackground: true });
  const file = path.join(OUT, name + '.pdf');
  fs.writeFileSync(file, buf);
  report.files.push(path.relative(ROOT, file));
  const pages = L.pdfPageCount(buf);
  const pngFile = !png ? '' : png.charAt(0) === '/' ? png : path.join(SHOTS, png + '.png');
  const info = L.inspectPdf(file, pngFile, png && png.charAt(0) === '/' ? 60 : 100);
  if (info.skipped) {
    skip('PDF 文字检查与渲染 ' + name, info.skipped);
    return { pages: pages, info: null };
  }
  L.eq(info.pages, pages, name + ' 页数（两种方法统计一致）');
  if (png && png.charAt(0) !== '/') {
    const kb = L.fileKb(pngFile);
    report.screenshots.push(png + '.png（PDF 第 1 页渲染，' + kb + ' KB）');
    L.assert(kb < 300, png + '.png 超过 300KB');
  }
  return { pages: pages, info: info };
}

/* ---------- 主流程（中文、桌面） ---------- */

async function mainFlow(pw) {
  const browser = await launch(pw, 'zh-CN');
  const { page } = await newPage(browser, { label: '中文桌面' });
  await page.goto(INDEX);

  step('首次打开：显示设置向导，4 套场景预设');
  await page.waitForSelector('.modal-wizard');
  L.eq(await page.locator('.preset-card').count(), 4, '预设数量');
  await checkButtons(page, '设置向导');
  await shot(page, 'wizard-desktop-light');
  await page.click('[data-preset="office-building"]');
  await page.click('[data-preset="mall-security"]');
  await page.click('[data-role="next"]');
  await page.fill('input[name="orgName"]', '示例广场');
  await page.fill('input[name="deptName"]', '安全部');
  L.eq(await page.textContent('.wiz-preview'), '示例广场 安全部 2026 年 12 月排班表', '向导里的打印表头预览');
  await page.click('[data-role="next"]');
  await page.click('[data-start="demo"]');
  await page.click('[data-role="finish"]');
  await modalClosed(page);
  let d = await data(page);
  L.eq(d.staff.length, 6, '演示数据 6 人');
  L.eq(
    [d.settings.orgName, d.settings.deptName, d.meta.setupDone, d.meta.demo],
    ['示例广场', '安全部', true, true],
    '向导结果'
  );
  L.eq(await page.textContent('.brand-text small'), '示例广场 · 安全部', '顶栏显示单位与部门');
  const snapshot = await page.evaluate(() => PMApp.store.exportJSON());
  fs.writeFileSync(path.join(OUT, 'demo-snapshot.json'), snapshot);
  await checkButtons(page, '首页');

  /* ----- 排班 ----- */
  step('排班：31 天月历、点击循环、键盘、右键菜单、统计实时更新');
  await go(page, 'schedule');
  L.eq(await page.locator('table.sched tbody tr').count(), 6, '排班表行数');
  L.eq(await page.locator('table.sched thead tr:first-child th.day').count(), 31, '12 月 31 天');
  const types = d.shiftTypes;
  const cellSel = (sid, day) => 'td.cell[data-sid="' + sid + '"][data-day="' + day + '"]';
  const val = async (sid, day, ym) => (((await data(page)).schedule[ym || '2026-12'] || {})[sid] || {})[day] || '';
  const before = await val('s1', 1);
  await page.click(cellSel('s1', 1));
  L.eq(await val('s1', 1), Core.nextShiftId(types, before), '点击后按顺序切换班次');
  L.eq(
    (await page.textContent(cellSel('s1', 1))).trim(),
    Core.shiftShort(Core.shiftById(types, await val('s1', 1)) || { name: '' }).replace('?', ''),
    '格子显示简称'
  );
  await page.focus(cellSel('s1', 2));
  await page.keyboard.press('4');
  L.eq(await val('s1', 2), types[3].id, '数字键 4 选第 4 个班次');
  await page.keyboard.press('ArrowRight');
  L.eq(await page.evaluate(() => document.activeElement.dataset.day), '3', '方向键移动焦点');
  await page.keyboard.press('Delete');
  L.eq(await val('s1', 3), '', 'Delete 清空');
  await page.keyboard.press('Enter');
  L.eq(await val('s1', 3), types[0].id, '回车切换');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Delete');
  L.eq(await val('s1', 4), '', '留一个空格子（下面检查深色主题打印时空格子是白底）');
  await page.click(cellSel('s2', 5), { button: 'right' });
  await page.waitForSelector('.popmenu');
  await page.click('.popmenu button:has-text("请假")');
  L.eq(await val('s2', 5), 'sl', '右键菜单选「请假」');
  L.eq(await page.locator('.popmenu').count(), 0, '选完菜单关闭');
  d = await data(page);
  const c2 = Core.countShifts(d.schedule['2026-12'], 's2', d.shiftTypes, '2026-12');
  const stats = await page.$$eval('tr[data-sid="s2"] td.stat', (tds) => tds.map((x) => Number(x.textContent)));
  L.eq(stats, d.shiftTypes.map((x) => c2.byShift[x.id]).concat([c2.attend, c2.night]), '统计列随修改更新');

  step('排班：停用人员（历史月份保留，之后的月份不显示）');
  await page.getByRole('button', { name: '人员', exact: true }).click();
  await page.waitForSelector('.staff-editor');
  await checkButtons(page, '人员管理弹窗');
  await page.locator('li[data-id="s6"] button:has-text("停用")').click();
  await page.keyboard.press('Escape');
  await modalClosed(page);
  L.eq(await page.locator('table.sched tbody tr').count(), 6, '12 月仍显示停用的孙八（有排班）');
  L.assert((await page.textContent('tr[data-sid="s6"] th')).indexOf('已停用') >= 0, '停用标签');

  step('排班：复制上月到 2027 年 1 月（按日号），目标月已有数据时要求确认');
  await page.click('button[aria-label="下个月"]');
  await page.waitForFunction(() => document.querySelector('.monthbar input').value === '2027-01');
  L.eq(await page.locator('table.sched tbody tr').count(), 5, '1 月不显示停用人员');
  await page.getByRole('button', { name: '复制上月' }).click();
  await page.waitForSelector('[data-role="copy-go"]');
  await checkButtons(page, '复制上月弹窗');
  L.assert((await page.textContent('.modal-body')).indexOf('每一天都有对应日期') >= 0, '复制说明');
  await page.click('[data-role="copy-go"]');
  await modalClosed(page);
  d = await data(page);
  for (const s of d.staff.filter((x) => !x.archived))
    for (let day = 1; day <= 31; day++)
      L.eq(
        d.schedule['2027-01'][s.id][day] || '',
        d.schedule['2026-12'][s.id][day] || '',
        '复制 ' + s.name + ' ' + day + ' 日'
      );
  L.eq(d.schedule['2027-01'].s6, undefined, '停用人员不复制');
  await page.getByRole('button', { name: '复制上月' }).click();
  await page.click('[data-role="copy-go"]');
  await page.waitForSelector('.modal-confirm');
  L.assert((await page.textContent('.modal-confirm')).indexOf('覆盖') >= 0, '覆盖确认');
  await page.locator('.modal-confirm').getByRole('button', { name: '取消' }).click();
  await page.keyboard.press('Escape');
  await modalClosed(page);

  step('排班：闰年 2028 年 2 月（29 天）按轮换周期快速填充、自动错开、跨月接续');
  await setMonth(page, '2028-02');
  L.eq(await page.locator('table.sched thead tr:first-child th.day').count(), 29, '2028-02 有 29 天');
  await page.getByRole('button', { name: '快速填充' }).click();
  await page.waitForSelector('.fill');
  await page.locator('.fill').getByRole('radio', { name: '按轮换周期' }).click();
  await page.selectOption('.fill select[aria-label="周期天数"]', '4');
  const pattern = ['sw', 'sw', 'sn', 'sr'];
  for (let i = 0; i < 4; i++) await page.selectOption('.fill select[aria-label="第 ' + (i + 1) + ' 天"]', pattern[i]);
  await page.locator('.fill').getByRole('button', { name: '自动错开' }).click();
  await page.waitForFunction(() => /将改动 145 格（5 人）/.test(document.querySelector('.fill-preview').textContent));
  await checkButtons(page, '快速填充弹窗');
  await page.click('[data-role="fill-go"]');
  await modalClosed(page);
  d = await data(page);
  const active = d.staff.filter((x) => !x.archived);
  active.forEach((s, i) => {
    L.eq(Object.keys(d.schedule['2028-02'][s.id]).length, 29, s.name + ' 2 月 29 天都排了');
    const k = Core.diffDays(d.fill.anchor, '2028-02-29') + i;
    L.eq(d.schedule['2028-02'][s.id]['29'], pattern[((k % 4) + 4) % 4], s.name + ' 2 月 29 日按周期接续');
  });

  step('排班：导出 Excel 并逐格核对（SheetJS + openpyxl）');
  await setMonth(page, '2026-12');
  const expTitle = '示例广场 安全部 2026 年 12 月排班表';
  L.eq(await page.textContent('.page-sub'), expTitle, '页面上的表头');
  const dl1 = await download(
    page,
    () => page.getByRole('button', { name: '导出 Excel' }).click(),
    'schedule-2026-12.xlsx'
  );
  L.eq(dl1.suggested, '示例广场-安全部-排班表-2026-12.xlsx', '导出文件名');
  d = await data(page);
  const sj1 = readSheetJS(dl1.file);
  const r1 = sj1.rows[0];
  L.eq(sj1.names, ['排班 2026-12'], '工作表名');
  L.eq(r1[0][0], expTitle, '标题行');
  L.eq(r1[1].slice(0, 32), ['姓名'].concat(Array.from({ length: 31 }, (_, i) => i + 1)), '日号行');
  L.eq(r1[2][1], '二', '星期行（12 月 1 日周二）');
  const staffDec = Core.staffForMonth(d, '2026-12');
  staffDec.forEach((s, i) => {
    const row = r1[3 + i];
    L.eq(row[0], s.name + (s.archived ? '（已停用）' : ''), '第 ' + (i + 1) + ' 人姓名');
    for (let day = 1; day <= 31; day++) {
      const st = Core.shiftById(d.shiftTypes, (d.schedule['2026-12'][s.id] || {})[day]);
      L.eq(row[day], st ? st.name : '', s.name + ' ' + day + ' 日班次');
    }
    const c = Core.countShifts(d.schedule['2026-12'], s.id, d.shiftTypes, '2026-12');
    L.eq(
      row.slice(32, 39),
      d.shiftTypes.map((x) => c.byShift[x.id]).concat([c.attend, c.night, c.empty]),
      s.name + ' 统计列'
    );
  });
  L.assert(/^制表人：_+ +审核人：_+ +日期：_+$/.test(r1[r1.length - 1][0]), '签字栏');
  crossCheck(dl1.file, sj1, [
    { title: expTitle, freeze: 'B4', printTitles: '$2:$3', merged: ['A1:AM1', 'A2:A3'], minWidths: { A: 8, B: 5 } }
  ]);

  step('排班：打印预览（print 媒体）与 A4 横向 PDF：一页放下 31 天、导航和按钮隐藏、表头不断开');
  await page.emulateMedia({ media: 'print', colorScheme: 'light' });
  const pm = await page.evaluate(() => {
    const cs = (s) => getComputedStyle(document.querySelector(s));
    return {
      topbar: cs('.topbar').display,
      toolbar: cs('.toolbar').display,
      notice: cs('#notice').display,
      head: cs('.print-head').display,
      sign: cs('.print-sign').display,
      thead: cs('table.sched thead').display,
      layout: cs('table.sched').tableLayout,
      btnVisible: Array.from(document.querySelectorAll('button')).filter((b) => b.offsetParent !== null).length
    };
  });
  L.eq(
    pm,
    {
      topbar: 'none',
      toolbar: 'none',
      notice: 'none',
      head: 'block',
      sign: 'block',
      thead: 'table-header-group',
      layout: 'fixed',
      btnVisible: 0
    },
    '打印样式'
  );
  await shot(page, 'print-preview-schedule', { fullPage: true });
  const pdf1 = await makePdf(page, 'schedule-2026-12', 'print-schedule-a4');
  L.eq(pdf1.pages, 1, '31 天排班表在 A4 横向一页内');
  if (pdf1.info) {
    const p1 = pdf1.info.info[0];
    const flat = p1.text.replace(/\s+/g, ''); // 单元格内换行不影响判断
    L.assert(p1.text.indexOf(expTitle) >= 0, 'PDF 里有打印表头');
    L.assert(flat.indexOf('出勤夜班次数') >= 0 && flat.indexOf('293031') >= 0, 'PDF 里最后一列也在（没有被裁掉）');
    L.assert(p1.text.indexOf('夜班次数') >= 0, '统计列表头没有被挤得换行');
    L.assert(p1.text.indexOf('制表人') >= 0, 'PDF 里有签字栏');
    L.assert(p1.text.indexOf('导出 Excel') < 0 && p1.text.indexOf('快速填充') < 0, 'PDF 里没有按钮');
    report.printLight = { mean: Math.round(pdf1.info.mean), darkFraction: pdf1.info.darkFraction };
  }

  step('打印：深色主题下打印仍是白底黑字');
  await page.evaluate(() => PMApp.setTheme('dark'));
  await page.emulateMedia({ media: 'screen', colorScheme: 'dark' });
  const screenBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  L.assert(screenBg !== 'rgb(255, 255, 255)', '屏幕上确实是深色（' + screenBg + '）');
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  const dk = await page.evaluate(() => {
    // 看到的底色：元素自己透明时，往上找第一个不透明的祖先（透明格子印出来就是纸的颜色）
    const seen = (el) => {
      for (let x = el; x; x = x.parentElement) {
        const c = getComputedStyle(x).backgroundColor;
        if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
      }
      return 'rgb(255, 255, 255)';
    };
    const cells = Array.from(document.querySelectorAll('td.cell'));
    const empty = cells.find((x) => !x.classList.contains('filled') && !x.classList.contains('wk'));
    return {
      body: seen(document.body),
      name: seen(document.querySelector('table.sched tbody th.col-name')),
      emptyCell: empty ? seen(empty) : 'none',
      text: getComputedStyle(document.querySelector('table.sched tbody th.col-name')).color
    };
  });
  L.eq(
    dk,
    { body: 'rgb(255, 255, 255)', name: 'rgb(255, 255, 255)', emptyCell: 'rgb(255, 255, 255)', text: 'rgb(0, 0, 0)' },
    '深色主题打印的颜色'
  );
  const pdf2 = await makePdf(page, 'schedule-2026-12-dark-theme', path.join(OUT, 'print-dark-theme.png'));
  L.eq(pdf2.pages, 1, '深色主题打印也是一页');
  if (pdf2.info) {
    const info = pdf2.info;
    L.assert(
      info.mean > 200 && info.darkFraction < 0.12,
      '深色主题打印的 PDF 主体是浅色（平均亮度 ' +
        Math.round(info.mean) +
        '，深色像素 ' +
        info.darkFraction.toFixed(3) +
        '）'
    );
    report.printDark = { mean: Math.round(info.mean), darkFraction: info.darkFraction };
  }
  await page.emulateMedia({ media: 'screen', colorScheme: 'light' });
  await page.evaluate(() => PMApp.setTheme('auto'));

  /* ----- 考勤 ----- */
  step('考勤：微调没写标注被拒绝，写了才保存；导出核对');
  await go(page, 'attendance');
  L.eq(await page.locator('table.att tbody tr').count(), 6, '考勤行数（含停用但本月有排班的人）');
  await page.click('tr[data-sid="s2"] [data-role="adjust"]');
  await page.waitForSelector('.adj-grid');
  await checkButtons(page, '考勤微调弹窗');
  await page.fill('input[data-key="work"]', '1');
  await page.click('[data-role="adjust-save"]');
  await page.waitForSelector('.modal .errlist li');
  L.assert((await page.textContent('.modal .errlist')).indexOf('有微调时必须填写标注') >= 0, '提示必须写标注');
  L.eq(await page.locator('.adj-grid').count(), 1, '弹窗没有关闭');
  L.eq(((await data(page)).adjustments['2026-12'] || {}).s2, undefined, '没有保存');
  // 李四本月 31 天都排了：只加 1 天白班会让合计变成 32 天，同样被拒绝
  await page.fill('.modal textarea', '20 日休息日顶班，补记白班');
  await page.click('[data-role="adjust-save"]');
  await page.waitForFunction(() =>
    /调整后合计 32 天，超过当月 31 天/.test(document.querySelector('.modal .errlist').textContent)
  );
  L.eq(((await data(page)).adjustments['2026-12'] || {}).s2, undefined, '合计超过当月天数时没有保存');
  await page.fill('input[data-key="rest"]', '-1');
  await page.click('[data-role="adjust-save"]');
  await modalClosed(page);
  d = await data(page);
  L.eq(
    d.adjustments['2026-12'].s2,
    { note: '20 日休息日顶班，补记白班', work: 1, night: 0, rest: -1, leave: 0 },
    '保存的微调'
  );
  L.assert(await page.locator('tr[data-sid="s2"].adjusted').count(), '微调行高亮');
  const dl2 = await download(
    page,
    () => page.getByRole('button', { name: '导出 Excel' }).click(),
    'attendance-2026-12.xlsx'
  );
  const sj2 = readSheetJS(dl2.file);
  const ra = sj2.rows[0];
  const li = Core.attendance(d, '2026-12').find((x) => x.staffId === 's2');
  const rowLi = ra.find((r) => r[0] === '李四');
  L.eq(
    rowLi.slice(1, 7),
    [li.auto.work, li.auto.night, li.auto.attend, li.auto.rest, li.auto.leave, li.auto.empty],
    '李四自动值'
  );
  L.eq(rowLi.slice(7, 11), [1, 0, -1, 0], '李四微调');
  L.eq(
    rowLi.slice(11, 16),
    [li.final.work, li.final.night, li.final.attend, li.final.rest, li.final.leave],
    '李四最终值'
  );
  L.eq(rowLi[16], '20 日休息日顶班，补记白班', '李四标注');
  L.eq(rowLi[13], rowLi[3] + 1, '出勤最终 = 自动 + 1');
  crossCheck(dl2.file, sj2, [
    {
      title: '示例广场 安全部 2026 年 12 月考勤统计表',
      freeze: 'B4',
      printTitles: '$2:$3',
      merged: ['B2:G2', 'H2:K2', 'L2:P2', 'A2:A3', 'Q2:Q3']
    }
  ]);
  await page.emulateMedia({ media: 'print' });
  L.eq((await makePdf(page, 'attendance-2026-12', '')).pages, 1, '考勤表一页');
  await page.emulateMedia({ media: 'screen' });

  /* ----- 档案盒 ----- */
  step('档案盒：搜索、借出与归还（借还记录、默认应还日期）');
  await go(page, 'boxes');
  L.eq(await page.locator('table.boxes tbody tr').count(), 8, '演示 8 盒');
  await page.fill('input[type=search]', '张三');
  await page.waitForFunction(() => document.querySelectorAll('table.boxes tbody tr').length === 1);
  await page.fill('input[type=search]', '');
  await page.waitForFunction(() => document.querySelectorAll('table.boxes tbody tr').length === 8);
  await checkButtons(page, '档案盒');
  await page.click('tr[data-code="DA-006"] [data-role="borrow"]');
  await page.fill('.modal input[name="borrower"]', '王五');
  L.eq(await page.inputValue('.modal input[name="dueDate"]'), '2027-01-13', '默认应还日期 = 今天 + 14 天');
  await page.click('[data-role="borrow-save"]');
  await modalClosed(page);
  let b6 = (await data(page)).boxes.find((x) => x.code === 'DA-006');
  L.eq(
    [b6.status, b6.borrower, b6.borrowDate, b6.dueDate, b6.history.length],
    ['out', '王五', '2026-12-30', '2027-01-13', 1],
    '借出后'
  );
  await page.click('tr[data-code="DA-006"] [data-role="return"]');
  await page.click('[data-role="return-save"]');
  await modalClosed(page);
  b6 = (await data(page)).boxes.find((x) => x.code === 'DA-006');
  L.eq([b6.status, b6.borrower, b6.history[0].returnDate], ['in', '', '2026-12-30'], '归还后');

  step('档案盒：粘贴导入（预览、错误行、重复编号跳过）');
  await page.getByRole('button', { name: '批量导入' }).click();
  await page.waitForSelector('.import');
  await checkButtons(page, '批量导入弹窗');
  const paste = [
    '编号\t名称\t存放位置\t状态\t借出人\t借出日期',
    'DA-101\t示例公司 2026 年合同\tD 区 1 排\t在库\t\t',
    'DA-001\t重复的编号\tA 区\t在库\t\t',
    'DA-102\t\tD 区\t在库\t\t',
    'DA-103\t示例公司 维保合同\tD 区 2 排\t借出\t赵六\t2026/12/28'
  ].join('\n');
  await page.fill('.import textarea', paste);
  await page.click('[data-role="import-preview"]');
  await page.waitForSelector('.imp-summary');
  L.assert(
    (await page.textContent('.imp-summary')).indexOf('共 4 行：可导入 3 行，有问题 1 行') >= 0,
    '粘贴预览：' + (await page.textContent('.imp-summary'))
  );
  L.assert((await page.textContent('.import .errlist')).indexOf('第 4 行：名称不能为空') >= 0, '错误行说明');
  await page.click('[data-role="import-confirm"]');
  await modalClosed(page);
  d = await data(page);
  L.eq(d.boxes.length, 10, '新增 2 盒');
  L.eq(d.boxes.find((x) => x.code === 'DA-001').name, '示例公司 2025 年合同', '重复编号默认跳过');
  const b103 = d.boxes.find((x) => x.code === 'DA-103');
  L.eq([b103.status, b103.borrowDate, b103.history.length], ['out', '2026-12-28', 1], '导入借出状态会开借出记录');

  step('档案盒：选择 xlsx 文件导入（标题行在上、序号列、带星号和括号的表头、001 格式编号、日期单元格、英文状态）');
  const xfile = path.join(OUT, 'import-sample.xlsx');
  const made = makeImportXlsx(xfile);
  await page.getByRole('button', { name: '批量导入' }).click();
  await page.locator('.import').getByRole('radio', { name: '选择文件' }).click();
  await page.setInputFiles('.import input[type=file]', xfile);
  await page.click('[data-role="import-preview"]');
  await page.waitForSelector('.imp-summary');
  L.assert(
    (await page.textContent('.imp-summary')).indexOf('共 3 行：可导入 2 行，有问题 1 行') >= 0,
    'xlsx 预览：' + (await page.textContent('.imp-summary'))
  );
  L.assert((await page.textContent('.import')).indexOf('状态必须是') >= 0, 'xlsx 错误行说明');
  await page.click('[data-role="import-confirm"]');
  await modalClosed(page);
  d = await data(page);
  const b007 = d.boxes.find((x) => x.code === '007');
  L.assert(b007, '「000」格式的数字编号导入为 007（生成方式：' + made + '）');
  const b202 = d.boxes.find((x) => x.code === 'DA-202');
  L.eq(
    [b202.status, b202.borrower, b202.borrowDate, b202.dueDate],
    ['out', '钱七', '2026-12-20', '2026-12-27'],
    '日期单元格（含时间）正确'
  );

  step('档案盒：GBK 编码的 CSV、超大文件与超多行的提示');
  const gbk = path.join(OUT, 'import-gbk.csv');
  fs.writeFileSync(
    gbk,
    Buffer.from('b1e0bac52cc3fbb3c62cd7b4ccac0a47422d312ccabec0fdb9abcbbebacfcdac2cd4dabfe20a', 'hex')
  );
  await page.getByRole('button', { name: '批量导入' }).click();
  await page.locator('.import').getByRole('radio', { name: '选择文件' }).click();
  await page.setInputFiles('.import input[type=file]', gbk);
  await page.click('[data-role="import-preview"]');
  await page.waitForSelector('.imp-summary');
  L.assert((await page.textContent('.imp-summary')).indexOf('GB18030') >= 0, '识别出 GBK 编码');
  await page.click('[data-role="import-confirm"]');
  await modalClosed(page);
  L.eq((await data(page)).boxes.find((x) => x.code === 'GB-1').name, '示例公司合同', 'GBK 中文没有乱码');
  const big = path.join(OUT, 'too-big.csv');
  fs.writeFileSync(
    big,
    '编号,名称\n' +
      'A,'
        .padEnd(64, 'x')
        .concat('\n')
        .repeat(Math.ceil((5.2 * 1048576) / 65))
  );
  const many = path.join(OUT, 'too-many-rows.csv');
  fs.writeFileSync(many, '编号,名称\n' + Array.from({ length: 5012 }, (_, i) => 'R' + i + ',n').join('\n'));
  await page.getByRole('button', { name: '批量导入' }).click();
  await page.locator('.import').getByRole('radio', { name: '选择文件' }).click();
  await page.setInputFiles('.import input[type=file]', big);
  await page.click('[data-role="import-preview"]');
  await page.waitForSelector('.imp-result .state-error');
  L.assert((await page.textContent('.imp-result')).indexOf('文件超过 5 MB') >= 0, '超大文件提示');
  await page.setInputFiles('.import input[type=file]', many);
  await page.click('[data-role="import-preview"]');
  await page.waitForFunction(() => /一次最多导入 5000 行/.test(document.querySelector('.imp-result').textContent));
  L.eq(await page.isDisabled('[data-role="import-confirm"]'), true, '超限时不能确认导入');
  await page.keyboard.press('Escape');
  await modalClosed(page);

  step('档案盒：按状态筛选后导出、核对、再导回（覆盖模式）');
  await page.selectOption('select[aria-label="按状态筛选"]', 'out');
  await page.waitForFunction(() => document.querySelectorAll('table.boxes tbody tr').length === 4);
  const dl3 = await download(page, () => page.getByRole('button', { name: '导出 Excel' }).click(), 'boxes-out.xlsx');
  L.eq(dl3.suggested, '示例广场-安全部-档案盒台账-2026-12-30.xlsx', '档案盒导出文件名');
  const sj3 = readSheetJS(dl3.file);
  const rb = sj3.rows[0];
  L.eq(rb[0][0], '示例广场 安全部 档案盒台账（2026-12-30）', '台账标题');
  L.eq(rb[1][0], '筛选条件：状态：借出；共 4 条', '筛选说明');
  L.eq(rb[2], ['编号', '名称', '存放位置', '状态', '借出人', '借出日期', '应还日期', '逾期天数', '备注'], '台账表头');
  L.eq(
    rb.slice(3).map((r) => r[0]),
    ['DA-002', 'DA-005', 'DA-103', 'DA-202'],
    '只导出筛选后的 4 盒'
  );
  L.eq(
    rb.slice(3).map((r) => r[7]),
    ['', 6, '', 3],
    '逾期天数'
  );
  L.eq(
    rb.slice(3).map((r) => r[3]),
    ['借出', '借出', '借出', '借出'],
    '状态文字'
  );
  L.eq(sj3.names, ['档案盒台账', '借还记录'], '两张表');
  L.eq(sj3.rows[1].length, 2 + 4, '借还记录行数');
  crossCheck(dl3.file, sj3, [
    { freeze: 'B4', printTitles: '$3:$3', title: '示例广场 安全部 档案盒台账（2026-12-30）' },
    { freeze: 'B3' }
  ]);
  await page.getByRole('button', { name: '批量导入' }).click();
  await page.locator('.import').getByRole('radio', { name: '选择文件' }).click();
  await page.setInputFiles('.import input[type=file]', dl3.file);
  await page.selectOption('.import select[aria-label="编号已存在时"]', 'overwrite');
  await page.click('[data-role="import-preview"]');
  await page.waitForSelector('.imp-summary');
  L.assert(
    (await page.textContent('.imp-summary')).indexOf('共 4 行：可导入 4 行，有问题 0 行') >= 0,
    '导出的台账能原样导回'
  );
  await page.click('[data-role="import-confirm"]');
  await modalClosed(page);
  d = await data(page);
  L.eq(d.boxes.length, 13, '覆盖导入不增加盒数');
  L.eq(d.boxes.find((x) => x.code === 'DA-005').history.length, 1, '覆盖后借还记录保留');
  await page.selectOption('select[aria-label="按状态筛选"]', '');

  /* ----- 夜间抽查 ----- */
  step('夜间抽查：生成、填写、自动保存、刷新后仍在');
  await go(page, 'inspection');
  L.eq(await page.inputValue('.toolbar input[type=date]'), '2026-12-30', '上午 10 点打开默认当天');
  await page.click('[data-role="generate"]');
  await page.waitForSelector('table.insp');
  L.eq(await page.locator('table.insp tbody tr').count(), 20, '4 个时间段 × 5 个点位');
  await checkButtons(page, '抽查表');
  const rowsL = page.locator('table.insp tbody tr');
  await rowsL.nth(0).getByRole('radio', { name: '正常' }).click();
  await rowsL.nth(0).locator('input[aria-label="抽查人"]').fill('张三');
  await rowsL.nth(6).getByRole('radio', { name: '异常' }).click();
  await rowsL.nth(6).locator('textarea[aria-label="情况"]').fill('消防门未关');
  await rowsL.nth(6).locator('textarea[aria-label="处理"]').fill('已关闭并上报');
  await page.waitForFunction(() => /已保存/.test(document.querySelector('.save-status').textContent));
  await page.reload();
  await page.waitForSelector('table.insp');
  let rec = (await data(page)).inspection.records['2026-12-30'];
  L.eq(
    [rec.rows[0].result, rec.rows[0].inspector, rec.rows[6].result, rec.rows[6].situation, rec.rows[6].action],
    ['ok', '张三', 'issue', '消防门未关', '已关闭并上报'],
    '自动保存的内容'
  );
  L.eq(
    await page.inputValue('table.insp tbody tr:nth-child(7) textarea[aria-label="情况"]'),
    '消防门未关',
    '刷新后界面上仍在'
  );
  await page.click('[data-role="all-ok"]');
  await page.waitForFunction(() =>
    /已填 20 \/ 20 行，异常 1 条/.test(document.querySelector('.insp-progress').textContent)
  );

  step('夜间抽查：导出核对、历史记录、异常汇总');
  const dl4 = await download(
    page,
    () => page.getByRole('button', { name: '导出 Excel' }).click(),
    'inspection-2026-12-30.xlsx'
  );
  L.eq(dl4.suggested, '示例广场-安全部-夜间抽查-2026-12-30.xlsx', '抽查导出文件名');
  rec = (await data(page)).inspection.records['2026-12-30'];
  const sj4 = readSheetJS(dl4.file);
  const ri = sj4.rows[0];
  L.eq(ri[1], ['时间段', '点位', '结果', '情况', '处理', '抽查人'], '抽查表头');
  rec.rows.forEach((r, i) =>
    L.eq(
      ri[2 + i],
      [
        r.slot,
        r.point,
        r.result === 'issue' ? '异常' : r.result === 'ok' ? '正常' : '',
        r.situation,
        r.action,
        r.inspector
      ],
      '抽查第 ' + (i + 1) + ' 行'
    )
  );
  crossCheck(dl4.file, sj4, [
    { title: '示例广场 安全部 夜间抽查表（2026-12-30）', freeze: 'A3', printTitles: '$2:$2' }
  ]);
  await page.click('a[href="#/inspection/history"]');
  await page.waitForSelector('tr[data-date="2026-12-27"]');
  L.eq(await page.locator('.tabs + p + .table-wrap tbody tr').count(), 4, '历史 4 天');
  await checkButtons(page, '抽查历史');
  await page.click('tr[data-date="2026-12-28"] th a');
  await page.waitForFunction(
    () =>
      document.querySelector('.toolbar input[type=date]') &&
      document.querySelector('.toolbar input[type=date]').value === '2026-12-28'
  );
  await page.click('a[href="#/inspection/issues"]');
  await page.waitForSelector('table.issues');
  L.eq(await page.locator('table.issues tbody tr').count(), 3, '本月 3 条异常');
  await checkButtons(page, '异常汇总');
  const dl5 = await download(
    page,
    () => page.getByRole('button', { name: '导出 Excel' }).click(),
    'issues-2026-12.xlsx'
  );
  const sj5 = readSheetJS(dl5.file);
  L.eq(
    sj5.rows[0].slice(2, 5).map((r) => [r[0], r[2], r[6]]),
    [
      ['2026-12-28', '负一层配电房', '已处理'],
      ['2026-12-29', '地下车库入口', '待处理'],
      ['2026-12-30', '地下车库入口', '已处理']
    ],
    '异常汇总内容'
  );
  crossCheck(dl5.file, sj5, [{ title: '示例广场 安全部 2026 年 12 月夜间抽查异常汇总' }]);

  step('夜间抽查：80 行的抽查表打印成多页，每页重复表头、页脚有页码');
  await go(page, 'inspection');
  await page.fill('.toolbar input[type=date]', '2026-12-30');
  await page.$eval('.toolbar input[type=date]', (el) => el.dispatchEvent(new Event('change', { bubbles: true })));
  await page.waitForSelector('table.insp');
  await page.getByRole('button', { name: '点位与时间段' }).click();
  await page.waitForSelector('.list-editor');
  await checkButtons(page, '点位与时间段弹窗');
  for (let i = 6; i <= 10; i++) {
    await page.fill('input[placeholder="新点位名称"]', '示例点位 ' + i);
    await page.press('input[placeholder="新点位名称"]', 'Enter');
  }
  for (const s of ['01:00-02:00', '03:00-04:00', '05:00-06:00', '23:00-24:00']) {
    await page.fill('input[placeholder="新时间段，例如 23:00-24:00"]', s);
    await page.press('input[placeholder="新时间段，例如 23:00-24:00"]', 'Enter');
  }
  await page.keyboard.press('Escape');
  await modalClosed(page);
  await page.click('[data-role="generate"]');
  await page.waitForFunction(() => document.querySelectorAll('table.insp tbody tr').length === 80);
  // 行按「时间段 × 点位」重排，原来第 7 行（00:00-01:00 × 地下车库入口）的位置变了，按内容找
  const kept = (await data(page)).inspection.records['2026-12-30'].rows.find(
    (r) => r.slot === '00:00-01:00' && r.point === '地下车库入口'
  );
  L.eq([kept.result, kept.situation, kept.action], ['issue', '消防门未关', '已关闭并上报'], '补齐后原有内容保留');
  await page.emulateMedia({ media: 'print' });
  const pdf3 = await makePdf(page, 'inspection-2026-12-30', 'print-inspection-a4');
  L.assert(pdf3.pages >= 2, '80 行打印成多页（' + pdf3.pages + ' 页）');
  if (pdf3.info) {
    for (let i = 1; i < pdf3.info.pages; i++) {
      const top = pdf3.info.info[i].top.join(' ');
      L.assert(
        top.indexOf('时间段') >= 0 && top.indexOf('点位') >= 0,
        '第 ' + (i + 1) + ' 页顶部重复表头：' + top.slice(0, 120)
      );
    }
    const foot = pdf3.info.info[0].bottom.join(' ');
    L.assert(/1\s*\/\s*\d/.test(foot), '页脚页码：' + foot);
    L.assert(pdf3.info.info[pdf3.info.pages - 1].text.indexOf('制表人') >= 0, '签字栏在最后一页');
  }
  await page.emulateMedia({ media: 'screen' });

  /* ----- 设置 ----- */
  step('设置：修改单位名称与抽查名称，顶栏、导航、打印表头跟着变');
  await go(page, 'settings');
  await checkButtons(page, '设置');
  await page.fill('input[name="orgName"]', '示例物业');
  await page.fill('input[name="inspectionTitle"]', '夜间巡查');
  await page.click('[data-role="settings-save"]');
  await page.waitForFunction(() => document.querySelector('.brand-text small').textContent === '示例物业 · 安全部');
  L.assert((await page.textContent('#nav')).indexOf('夜间巡查') >= 0, '导航名称');
  await go(page, 'inspection');
  L.eq(await page.textContent('h1'), '夜间巡查', '页面标题');
  await go(page, 'settings');
  await page.fill('input[name="orgName"]', '');
  await page.click('[data-role="settings-save"]');
  L.assert((await page.textContent('.page-head')).length > 0, '空单位名称也能保存');
  await go(page, 'schedule');
  L.eq(await page.textContent('.page-sub'), '安全部 2026 年 12 月排班表', '单位名称为空时表头自动去掉多余空格');
  await go(page, 'settings');
  await page.fill('input[name="orgName"]', '示例广场');
  await page.fill('input[name="inspectionTitle"]', '夜间抽查');
  await page.click('[data-role="settings-save"]');
  for (const r of ['settings/shifts', 'settings/inspection', 'settings/holidays', 'settings/data']) {
    await go(page, r);
    await checkButtons(page, r);
    await noRawKeys(page, r);
  }

  step('数据：导出备份、清空需要输入确认词、导入备份恢复、坏文件被拒绝');
  await go(page, 'settings/data');
  const before2 = await data(page);
  const dl6 = await download(page, () => page.click('[data-role="export-backup"]'), 'backup.json');
  const backup = JSON.parse(fs.readFileSync(dl6.file, 'utf8'));
  L.eq(
    [backup.app, backup.version, backup.staff.length, backup.boxes.length],
    ['property-office-desk', 2, before2.staff.length, before2.boxes.length],
    '备份内容'
  );
  await page.click('[data-role="clear-all"]');
  await page.waitForSelector('.modal-confirm input');
  await page.fill('.modal-confirm input', '删除');
  await page.click('.modal-confirm [data-role="confirm-ok"]');
  await page.waitForFunction(() => /输入的内容不是「清空」/.test(document.querySelector('.modal-confirm').textContent));
  L.eq((await data(page)).staff.length, 6, '输错确认词不清空');
  await page.fill('.modal-confirm input', '清空');
  await page.click('.modal-confirm [data-role="confirm-ok"]');
  await modalClosed(page);
  d = await data(page);
  L.eq(
    [d.staff.length, d.boxes.length, Object.keys(d.inspection.records).length, d.settings.orgName],
    [0, 0, 0, '示例广场'],
    '清空后（保留设置）'
  );
  const badFile = path.join(OUT, 'bad-backup.json');
  fs.writeFileSync(badFile, JSON.stringify({ app: 'property-office-desk', version: 99 }));
  await page.setInputFiles('input[aria-label="选择备份文件"]', badFile);
  await page.click('[data-role="import-backup"]');
  await page.waitForFunction(() => /比当前工具支持的版本 2 新/.test(document.querySelector('.imp-result').textContent));
  L.eq((await data(page)).staff.length, 0, '坏文件不改动数据');
  await page.setInputFiles('input[aria-label="选择备份文件"]', dl6.file);
  await page.click('[data-role="import-backup"]');
  await page.waitForSelector('.modal-confirm');
  await page.click('.modal-confirm [data-role="confirm-ok"]');
  await modalClosed(page);
  d = await data(page);
  L.eq(
    [d.staff.length, d.boxes.length, Object.keys(d.inspection.records).length],
    [before2.staff.length, before2.boxes.length, Object.keys(before2.inspection.records).length],
    '导入后恢复'
  );
  L.eq(d.adjustments['2026-12'].s2.note, '20 日休息日顶班，补记白班', '恢复的微调');

  step('全部页面：每个按钮都有点击处理，界面没有漏翻的 key');
  for (const r of [
    '',
    'schedule',
    'attendance',
    'boxes',
    'inspection',
    'inspection/history',
    'inspection/issues',
    'settings'
  ]) {
    await go(page, r);
    await checkButtons(page, r || 'home');
    await noRawKeys(page, r || 'home');
  }
  await go(page, 'nope');
  L.assert((await page.textContent('#view')).indexOf('没有这个页面') >= 0, '未知路由');
  await browser.close();
  return snapshot;
}

/** 生成「别人做的」导入表：优先用 openpyxl（真正的非 SheetJS 写出的文件），没有时用 SheetJS */
function makeImportXlsx(file) {
  const code = String.raw`
import sys, datetime, openpyxl
wb = openpyxl.Workbook(); ws = wb.active; ws.title = '档案盒清单'
ws.append(['示例公司 档案盒清单'])
ws.append(['序号', '编号*', '名称（必填）', '存放 位置', '状态', '借阅人', '借出日期', '应还日期', '备注'])
ws.append([1, 7, '示例公司 消防演练记录', 'E 区', 'In stock', None, None, None, '数字编号'])
ws.append([2, 'DA-202', '示例公司 钥匙登记簿', 'E 区', '借出', '钱七', datetime.date(2026, 12, 20), datetime.datetime(2026, 12, 27, 17, 30), None])
ws.append([3, 'DA-203', '示例公司 旧档案', 'E 区', '丢失', None, None, None, None])
ws['B3'].number_format = '000'
ws['G4'].number_format = 'yyyy/m/d'
ws['H4'].number_format = 'm/d/yy h:mm'
wb.save(sys.argv[1])
print('ok')
`;
  const { spawnSync } = require('node:child_process');
  const exe = process.env.PYTHON || 'python3';
  const r = spawnSync(exe, ['-c', code, file], { encoding: 'utf8' });
  if (r.status === 0) return 'openpyxl';
  skip('用 openpyxl 生成导入样例', '没有 openpyxl，改用 SheetJS 生成');
  const ws = XLSX.utils.aoa_to_sheet([
    ['示例公司 档案盒清单'],
    ['序号', '编号*', '名称（必填）', '存放 位置', '状态', '借阅人', '借出日期', '应还日期', '备注'],
    [1, { t: 'n', v: 7, z: '000' }, '示例公司 消防演练记录', 'E 区', 'In stock', '', '', '', '数字编号'],
    [
      2,
      'DA-202',
      '示例公司 钥匙登记簿',
      'E 区',
      '借出',
      '钱七',
      { t: 'n', v: 46376, z: 'yyyy/m/d' },
      { t: 'n', v: 46383.73, z: 'm/d/yy h:mm' },
      ''
    ],
    [3, 'DA-203', '示例公司 旧档案', 'E 区', '丢失', '', '', '', '']
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, '档案盒清单');
  fs.writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  return 'SheetJS';
}

/* ---------- 截图（干净的演示数据） ---------- */

async function screenshots(pw, snapshot) {
  const snap = JSON.parse(snapshot);
  snap.meta.lastBackupAt = NOW.getTime(); // 截图里不出现备份提醒
  const clean = JSON.stringify(snap);
  const browser = await launch(pw, 'zh-CN');

  step('截图：桌面 1280×800 浅色');
  let s = await newPage(browser, { label: '桌面浅色', snapshot: clean });
  await s.page.goto(INDEX);
  await s.page.waitForSelector('.dash');
  await shot(s.page, 'home-desktop-light');
  for (const [r, n] of [
    ['schedule', 'schedule-desktop-light'],
    ['attendance', 'attendance-desktop-light'],
    ['boxes', 'boxes-desktop-light'],
    ['inspection?d=2026-12-29', 'inspection-desktop-light'],
    ['settings', 'settings-desktop-light']
  ]) {
    await go(s.page, r);
    await shot(s.page, n);
  }
  await s.ctx.close();

  step('截图：桌面深色（跟随系统）');
  s = await newPage(browser, { label: '桌面深色', snapshot: clean, colorScheme: 'dark' });
  await s.page.goto(INDEX);
  await s.page.waitForSelector('.dash');
  L.assert(
    (await s.page.evaluate(() => getComputedStyle(document.body).backgroundColor)) !== 'rgb(255, 255, 255)',
    '跟随系统进入深色'
  );
  await shot(s.page, 'home-desktop-dark');
  await go(s.page, 'schedule');
  await shot(s.page, 'schedule-desktop-dark');
  await go(s.page, 'boxes');
  await shot(s.page, 'boxes-desktop-dark');
  await s.ctx.close();

  step('手机 390×844：底部导航、档案盒卡片、长按格子弹出班次菜单');
  s = await newPage(browser, { label: '手机浅色', snapshot: clean, width: 390, height: 844, mobile: true });
  await s.page.goto(INDEX);
  await s.page.waitForSelector('.dash');
  L.eq(
    await s.page.evaluate(() => getComputedStyle(document.querySelector('.nav')).position),
    'fixed',
    '手机上导航在底部'
  );
  await shot(s.page, 'home-mobile-light');
  await go(s.page, 'schedule');
  const cell = s.page.locator('td.cell[data-sid="s2"][data-day="3"]');
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  const before = await s.page.evaluate(() => PMApp.store.get().schedule['2026-12'].s2['3']);
  await cell.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    clientX: box.x + 10,
    clientY: box.y + 10,
    bubbles: true
  });
  await s.page.waitForTimeout(650);
  await s.page.waitForSelector('.popmenu');
  await cell.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  await shot(s.page, 'schedule-mobile-light');
  await s.page.click('.popmenu button:has-text("请假")');
  L.eq(
    await s.page.evaluate(() => PMApp.store.get().schedule['2026-12'].s2['3']),
    'sl',
    '长按菜单选班次（原来是 ' + before + '）'
  );
  await go(s.page, 'boxes');
  L.eq(
    await s.page.evaluate(() => getComputedStyle(document.querySelector('table.cards tr')).display),
    'block',
    '档案盒在手机上是卡片'
  );
  await shot(s.page, 'boxes-mobile-light');
  await noRawKeys(s.page, '手机档案盒');
  await s.ctx.close();

  step('手机深色');
  s = await newPage(browser, {
    label: '手机深色',
    snapshot: clean,
    width: 390,
    height: 844,
    mobile: true,
    colorScheme: 'dark'
  });
  await s.page.goto(INDEX);
  await s.page.waitForSelector('.dash');
  await shot(s.page, 'home-mobile-dark');
  await go(s.page, 'inspection?d=2026-12-29');
  await shot(s.page, 'inspection-mobile-dark');
  await s.ctx.close();
  await browser.close();
}

/* ---------- 英文界面 ---------- */

async function englishFlow(pw) {
  const browser = await launch(pw, 'en-US');
  const { page } = await newPage(browser, { label: '英文', locale: 'en-US' });
  await page.goto(INDEX);
  step('英文界面：向导切换语言、写字楼预设、全部页面无中文残留和漏翻 key');
  await page.waitForSelector('.modal-wizard');
  await page.locator('.modal-wizard').getByRole('radio', { name: 'English' }).click();
  await page.waitForFunction(() => /Welcome/.test(document.querySelector('.modal-title').textContent));
  await page.click('[data-preset="office-building"]');
  await page.click('[data-role="next"]');
  L.eq(await page.inputValue('input[name="orgName"]'), 'Sample Property', 'English preset organization');
  await page.click('[data-role="next"]');
  await page.click('[data-start="demo"]');
  await page.click('[data-role="finish"]');
  await modalClosed(page);
  for (const r of [
    '',
    'schedule',
    'attendance',
    'boxes',
    'inspection',
    'inspection/history',
    'inspection/issues',
    'settings',
    'settings/shifts',
    'settings/inspection',
    'settings/holidays',
    'settings/data'
  ]) {
    await go(page, r);
    const text = await noRawKeys(page, 'en ' + (r || 'home'));
    // 语言切换按钮和语言下拉框里的「中文」是有意保留的
    const zh = text
      .split('中文（简体）')
      .join('')
      .split('中文')
      .join('')
      .match(/[\u4e00-\u9fff]+/);
    L.assert(!zh, 'en ' + (r || 'home') + ' 出现中文：' + (zh && zh[0]));
    await checkButtons(page, 'en ' + (r || 'home'));
  }
  await go(page, 'schedule');
  const dl = await download(page, () => page.getByRole('button', { name: 'Export Excel' }).click(), 'schedule-en.xlsx');
  const sj = readSheetJS(dl.file);
  L.eq(sj.rows[0][0][0], 'Sample Property Office Tower Service Center Duty Roster 2026-12', 'English title');
  L.eq(sj.rows[0][1][0], 'Name', 'English header');
  L.eq(sj.rows[0][3][0], 'Zhang San', 'English demo names');
  crossCheck(dl.file, sj, [{ title: 'Sample Property Office Tower Service Center Duty Roster 2026-12' }]);
  await page.evaluate(() => PMApp.store.markBackedUp()); // 截图里不出现备份提醒
  await shot(page, 'schedule-desktop-en');
  await browser.close();
}

/* ---------- 入口 ---------- */

async function main() {
  const found = L.loadPlaywright();
  if (!found) {
    console.log(
      [
        '没有找到 Playwright，跳过端到端测试（退出码 0）。',
        '安装方法（只用于测试，不影响工具本身）：',
        '  npm install --no-save playwright-core && npx playwright install chromium',
        '或者把已安装的 playwright-core 路径写进环境变量：',
        '  PLAYWRIGHT_CORE_PATH=/path/to/playwright-core npm run test:e2e',
        'No Playwright found; skipping e2e (exit code 0). See README → Self-test.'
      ].join('\n')
    );
    return 0;
  }
  L.mkdirp(OUT);
  L.mkdirp(SHOTS);
  console.log('Playwright：' + found.from);
  const snapshot = await mainFlow(found.pw);
  await screenshots(found.pw, snapshot);
  await englishFlow(found.pw);
  report.problems = problems;
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
  L.eq(problems, [], '控制台错误、警告与未捕获异常');
  console.log(
    '\n端到端测试通过：' +
      report.steps.length +
      ' 个步骤，' +
      report.screenshots.length +
      ' 张截图，按钮检查 ' +
      Object.keys(report.buttons).length +
      ' 个界面。'
  );
  if (report.skipped.length) console.log('跳过：\n  ' + report.skipped.join('\n  '));
  return 0;
}

// 总时长保护：任何一步卡住都不会让命令永远不结束
const watchdog = setTimeout(
  () => {
    console.error('\n端到端测试超时（步骤：' + currentStep + '）');
    process.exit(1);
  },
  15 * 60 * 1000
);
watchdog.unref();

main().then(
  async (code) => {
    await closeAll();
    process.exitCode = code;
  },
  async (err) => {
    await closeAll();
    report.problems = problems;
    report.error = String((err && err.stack) || err);
    try {
      L.mkdirp(OUT);
      fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
    } catch (e) {
      // 忽略
    }
    console.error('\n端到端测试失败（步骤：' + currentStep + '）\n' + ((err && err.stack) || err));
    if (problems.length) console.error('控制台问题：\n  ' + problems.join('\n  '));
    process.exitCode = 1;
  }
);
