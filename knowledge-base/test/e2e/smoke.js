#!/usr/bin/env node
'use strict';
/**
 * 浏览器冒烟测试（npm run test:e2e）：用 Chromium 打开 index.html（file://），走一遍主要流程，
 * 断言没有控制台错误和未捕获异常，并生成 docs/screenshots/ 下的截图。
 *
 * 查找 Playwright 的顺序：环境变量 PLAYWRIGHT_CORE_PATH → require('playwright-core') → require('playwright')。
 * 都找不到时打印安装说明并以退出码 0 跳过（本测试不进默认的 npm test）。
 * 可选环境变量：E2E_HEADFUL=1 显示浏览器窗口；E2E_SKIP_PERF=1 跳过 1000 节点性能检查；E2E_NO_SCREENSHOTS=1 不写截图。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { readZip } = require('../helpers/zip-reader.js');

const ROOT = path.resolve(__dirname, '..', '..');
const URL_INDEX = 'file://' + path.join(ROOT, 'index.html').split(path.sep).join('/');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');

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

const results = [];
function step(name) {
  results.push({ name, ok: null });
  process.stdout.write('· ' + name + ' … ');
}
function pass(extra) {
  results[results.length - 1].ok = true;
  console.log('通过' + (extra ? '（' + extra + '）' : ''));
}
function assert(cond, msg) {
  if (!cond) throw new Error('断言失败：' + msg);
}

async function newPage(browser, opts, errors) {
  const ctx = await browser.newContext(Object.assign({ acceptDownloads: true, locale: 'zh-CN' }, opts));
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      errors.push(`[${opts.label || 'page'}] console.${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${opts.label || 'page'}] pageerror: ${e.message}`));
  page.on('crash', () => console.log(`[${opts.label || 'page'}] 页面崩溃 / page crashed`));
  page.on('close', () => console.log(`[${opts.label || 'page'}] 页面关闭 / page closed`));
  await page.goto(URL_INDEX);
  await page.waitForSelector('#app:not([data-view="loading"])');
  return { ctx, page };
}

async function shot(page, name) {
  if (process.env.E2E_NO_SCREENSHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const file = path.join(SHOTS, name);
  // 截图前关掉提示条，画面更干净
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
  await page.waitForTimeout(150);
  await page.screenshot({ path: file });
  const kb = Math.round(fs.statSync(file).size / 1024);
  console.log(`  截图 ${name}（${kb} KB）`);
}

async function loadDemo(page) {
  await page.click('#welcomeView [data-action="load-demo"]');
  await page.waitForFunction(() => document.querySelectorAll('#noteList .note-item').length >= 20);
  await page.waitForSelector('#noteView:not([hidden])');
}

async function openNoteByTitle(page, title) {
  // 右栏打开时列表可能被临时收起：先让列表显示出来
  if (!(await page.isVisible('#listPane'))) await page.click('#listToggle');
  await page.click(`#noteList .note-item-main:has(.note-item-text:text-is("${title}"))`);
  await page.waitForFunction((t) => document.querySelector('#titleInput').value === t, title);
}

async function dismissToasts(page) {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
}

async function main() {
  const pw = loadPlaywright();
  if (!pw) {
    console.log('没有找到 Playwright，跳过浏览器冒烟测试。');
    console.log('安装方法（只用于测试，不写进依赖）：');
    console.log('  npm install --no-save playwright-core && npx playwright-core install chromium');
    console.log('或者设置 PLAYWRIGHT_CORE_PATH 指向已安装的 playwright-core 目录，再运行 npm run test:e2e。');
    return 0;
  }
  const args = [];
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox');
  const browser = await pw.chromium.launch({ headless: !process.env.E2E_HEADFUL, args });
  const errors = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kb-e2e-'));
  try {
    // ---------- 桌面浅色：主流程 ----------
    // 后面会换成新的页面（见「设置」一步前的说明），所以用 let
    let { ctx: mainCtx, page } = await newPage(
      browser,
      { viewport: { width: 1280, height: 800 }, colorScheme: 'light', label: 'desktop' },
      errors
    );

    step('首次打开显示欢迎页（空状态）');
    await page.waitForSelector('#welcomeView:not([hidden])');
    assert((await page.$$('#noteList .note-item')).length === 0, '列表应为空');
    pass();

    step('载入示例知识库');
    await loadDemo(page);
    const count = await page.$$eval('#noteList .note-item', (els) => els.length);
    assert(count >= 20, '示例笔记数量 ' + count);
    assert(await page.isVisible('#banner .banner-info'), '应显示示例横幅');
    pass(count + ' 篇');

    step('打开笔记，预览渲染正确');
    await openNoteByTitle(page, 'Markdown 语法速查');
    await page.waitForSelector('#preview .callout-warning');
    const pv = await page.evaluate(() => {
      const p = document.querySelector('#preview');
      return {
        table: !!p.querySelector('table th.al-c'),
        code: !!p.querySelector('.code-block .tk-k'),
        task: p.querySelectorAll('input.task-check').length,
        wiki: !!p.querySelector('a.wikilink[data-note="安全巡检规程"]'),
        dangling: !!p.querySelector('a.wikilink.is-dangling'),
        embed: !!p.querySelector('.embed .embed-body'),
        img: !!p.querySelector('img[data-attachment]'),
        footnote: !!p.querySelector('.footnotes li'),
        script: !!p.querySelector('script')
      };
    });
    assert(
      pv.table && pv.code && pv.task >= 2 && pv.wiki && pv.dangling && pv.embed && pv.img && pv.footnote && !pv.script,
      JSON.stringify(pv)
    );
    pass('表格、代码高亮、任务、链接、虚线链接、嵌入、附件图片、脚注');

    step('预览里勾选任务会回写源码');
    const before = await page.inputValue('#editor');
    await page.click('#preview input.task-check:not([checked])');
    await page.waitForFunction((b) => document.querySelector('#editor').value !== b, before);
    const after = await page.inputValue('#editor');
    assert(
      (after.match(/- \[x\]/g) || []).length === (before.match(/- \[x\]/g) || []).length + 1,
      '应多一个已完成任务'
    );
    pass();

    step('编辑：输入 [[ 弹出补全，选择后插入链接');
    await openNoteByTitle(page, '待整理的想法');
    await page.click('#editor');
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n\n- 复习一遍 [[安全');
    await page.waitForSelector('#kb-autocomplete:not([hidden]) .ac-item');
    const acText = await page.textContent('#kb-autocomplete .ac-item.is-active');
    assert(acText.includes('安全巡检规程'), '补全第一项：' + acText);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#editor').value.includes('- 复习一遍 [[安全巡检规程]]'));
    pass(acText.trim());

    step('预览显示新链接，自动保存');
    await page.waitForSelector('#preview a.wikilink[data-note="安全巡检规程"]');
    await page.waitForSelector('#saveStatus.is-saved', { timeout: 5000 });
    pass();

    step('点击预览里的链接跳转，反向链接面板列出来源');
    await page.click('#preview a.wikilink[data-note="安全巡检规程"]');
    await page.waitForFunction(() => document.querySelector('#titleInput').value === '安全巡检规程');
    if ((await page.getAttribute('#rightToggle', 'aria-pressed')) !== 'true') await page.click('#rightToggle');
    await page.waitForSelector('#rightPane .ref-title:has-text("待整理的想法")');
    const blCount = await page.$$eval('#rightPane .ref-group', (els) => els.length);
    pass(blCount + ' 篇反向链接');

    step('未链接的提及：列出并一键转成链接');
    await page.click('#rightPane [data-tab="mentions"]');
    await page.waitForSelector('#rightPane [data-action="link-mention"]');
    await page.click('#rightPane [data-action="link-mention"]');
    await page.waitForSelector('.toast-success');
    await dismissToasts(page);
    pass();

    step('重命名：确认框列出受影响的笔记，确认后链接全部更新');
    const newTitle = '安全巡检规程（2027 版）';
    await page.fill('#titleInput', newTitle);
    await page.press('#titleInput', 'Enter');
    await page.waitForSelector('dialog[open] .affected-list li');
    const affected = await page.$$eval('dialog[open] .affected-list li', (els) => els.length);
    await page.click('dialog[open] [data-action="rename-ok"]');
    await page.waitForSelector('dialog[open]', { state: 'detached' });
    await page.waitForSelector('.toast-success');
    await openNoteByTitle(page, '待整理的想法');
    const ideas = await page.inputValue('#editor');
    assert(
      ideas.includes('[[' + newTitle + ']]') && !ideas.includes('[[安全巡检规程]]'),
      '「待整理的想法」里的链接应已更新'
    );
    await openNoteByTitle(page, '示例公司新员工入职指南');
    assert((await page.inputValue('#editor')).includes('[[' + newTitle + ']]'), '入职指南里的链接应已更新');
    await dismissToasts(page);
    pass(affected + ' 篇笔记');

    step('历史版本：重命名前自动保存了快照，可查看差异');
    await openNoteByTitle(page, newTitle);
    await page.click('#noteMenuBtn');
    await page.click('.menu-item:has-text("历史版本")');
    await page.waitForSelector('dialog[open] .hist-item');
    await page.waitForSelector('dialog[open] .diff-row, dialog[open] .diff-same');
    const snaps = await page.$$eval('dialog[open] .hist-item', (els) => els.length);
    await page.click('dialog[open] [data-action="dialog-close"]');
    pass(snaps + ' 个快照');

    step('截图：编辑 + 预览 + 反向链接（桌面浅色）');
    await openNoteByTitle(page, newTitle);
    if ((await page.getAttribute('#rightToggle', 'aria-pressed')) !== 'true') await page.click('#rightToggle');
    await page.click('#rightPane [data-tab="backlinks"]');
    await page.waitForSelector('#rightPane .ref-group');
    assert(!(await page.isVisible('#listPane')), '1280 宽时打开右栏会临时收起列表');
    await page.evaluate(() => (document.querySelector('#previewPane').scrollTop = 0));
    await shot(page, 'desktop-editor-light.png');
    await page.click('#listToggle');
    assert(await page.isVisible('#listPane'), '点列表按钮恢复列表');
    pass();

    step('关系图谱：画布非空，定位并点击节点跳转');
    await page.click('#navList [data-action="open-graph"]');
    await page.waitForSelector('#graphView:not([hidden])');
    await page.waitForTimeout(2500);
    const painted = await page.evaluate(() => {
      const c = document.querySelector('#graphCanvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 16) if (d[i] > 0) n++;
      return n;
    });
    assert(painted > 500, '画布像素 ' + painted);
    const stats = await page.textContent('#graphStats');
    await shot(page, 'desktop-graph-light.png');
    await page.fill('#graphLocateInput', '团队介绍');
    await page.press('#graphLocateInput', 'Enter');
    await page.waitForTimeout(300);
    const box = await page.$eval('#graphCanvas', (c) => {
      const r = c.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    await page.mouse.click(box.x, box.y);
    await page.waitForFunction(() => document.querySelector('#titleInput').value === '团队介绍');
    pass(stats.trim() + '，点击后打开「团队介绍」');

    step('局部图谱：显示当前笔记的邻居');
    if ((await page.getAttribute('#rightToggle', 'aria-pressed')) !== 'true') await page.click('#rightToggle');
    await page.click('#rightPane [data-tab="local"]');
    await page.waitForTimeout(1200);
    const localPainted = await page.evaluate(() => {
      const c = document.querySelector('#localCanvas');
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 16) if (d[i] > 0) n++;
      return n;
    });
    assert(localPainted > 100, '局部图谱像素 ' + localPainted);
    await page.click('#rightPane [data-action="local-depth"][data-depth="2"]');
    pass();

    step('搜索：Ctrl+Shift+F 聚焦搜索框，中文、语法、高亮');
    await page.keyboard.press('Control+Shift+F');
    await page.waitForFunction(() => document.activeElement === document.querySelector('#searchInput'));
    await page.keyboard.type('巡检');
    await page.waitForSelector('#noteList .note-item mark');
    const hits = await page.$$eval('#noteList .note-item', (els) => els.length);
    await page.fill('#searchInput', 'tag:规程/安全 两人');
    await page.waitForFunction(() => document.querySelectorAll('#noteList .note-item').length === 1);
    const only = await page.textContent('#noteList .note-item-text');
    assert(only.includes('夜间巡检注意事项'), 'tag 语法结果：' + only);
    // 读书笔记文件夹 4 篇，其中 3 篇提到了「费曼」，排除后只剩「卡片笔记法」
    await page.fill('#searchInput', 'folder:读书笔记 -费曼');
    await page.waitForFunction(() => {
      const items = document.querySelectorAll('#noteList .note-item-text');
      return items.length === 1 && items[0].textContent.includes('卡片笔记法');
    });
    await page.fill('#searchInput', '"两人同行"');
    await page.waitForSelector('#noteList .note-item mark');
    await page.click('#listInfo [data-action="clear-search"]');
    pass(`「巡检」${hits} 篇，tag:规程/安全 两人 → ${only.trim()}`);

    step('快速切换器（Ctrl+P）');
    await page.keyboard.press('Control+P');
    await page.waitForSelector('#switcherInput');
    await page.keyboard.type('费曼');
    await page.waitForSelector('.switch-item.is-active:has-text("费曼学习法")');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#titleInput').value === '费曼学习法');
    pass();

    step('每日笔记：一键创建今天的笔记（按模板）');
    await page.click('#sidebar [data-action="open-daily"]');
    await page.waitForFunction(() => /^\d{4}-\d{2}-\d{2}$/.test(document.querySelector('#titleInput').value));
    const dailyBody = await page.inputValue('#editor');
    assert(/\[\[\d{4}-\d{2}-\d{2}\]\]/.test(dailyBody) && dailyBody.includes('## 今日重点'), '模板内容');
    pass(await page.inputValue('#titleInput'));

    step('导出 ZIP：按文件夹结构，附件在 attachments/，CRC 正确，链接保持 [[ ]]');
    await page.click('#sidebar [data-action="open-export"]');
    const [zipDl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('dialog[open] [data-action="export-zip"]')
    ]);
    const zipPath = path.join(tmp, zipDl.suggestedFilename());
    await zipDl.saveAs(zipPath);
    const zip = readZip(fs.readFileSync(zipPath));
    const names = zip.entries.map((e) => e.name);
    assert(
      zip.entries.every((e) => e.crcOk),
      'CRC 校验'
    );
    assert(names.includes('入职/示例公司新员工入职指南.md'), '应包含入职指南');
    assert(names.includes('attachments/巡检路线示意图.svg'), '应包含附件');
    const guide = zip.entries.find((e) => e.name === '入职/示例公司新员工入职指南.md').data.toString('utf8');
    assert(guide.includes('[[' + newTitle + ']]'), '链接保持 [[ ]]');
    const proc = zip.entries.find((e) => e.name === '规程/' + newTitle + '.md').data.toString('utf8');
    assert(proc.includes('](../attachments/'), '附件改成相对路径');
    await page.keyboard.press('Escape');
    pass(`${names.length} 个条目，${zipDl.suggestedFilename()}`);

    step('导出 JSON 完整备份');
    await page.click('#sidebar [data-action="open-export"]');
    const [jsonDl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('dialog[open] [data-action="export-json"]')
    ]);
    const backupPath = path.join(tmp, 'backup.json');
    await jsonDl.saveAs(backupPath);
    const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    assert(backup.app === 'dinglaoban-knowledge-base' && backup.version === 1 && backup.notes.length >= 22, '备份结构');
    assert(backup.attachments.length >= 1 && backup.attachments[0].data.length > 100, '附件 base64');
    await page.keyboard.press('Escape');
    pass(backup.notes.length + ' 篇');

    step('导出单篇 .md 与 HTML');
    await openNoteByTitle(page, '费曼学习法');
    await page.click('#noteMenuBtn');
    const [mdDl] = await Promise.all([
      page.waitForEvent('download'),
      page.click('.menu-item:has-text("导出 Markdown")')
    ]);
    const mdText = fs.readFileSync(await mdDl.path(), 'utf8');
    assert(mdDl.suggestedFilename() === '费曼学习法.md' && mdText.includes('[[间隔重复]]'), '单篇 md');
    await page.click('#noteMenuBtn');
    const [htmlDl] = await Promise.all([page.waitForEvent('download'), page.click('.menu-item:has-text("导出 HTML")')]);
    const htmlText = fs.readFileSync(await htmlDl.path(), 'utf8');
    assert(
      htmlText.startsWith('<!doctype html>') && !/<script/i.test(htmlText) && htmlText.includes("default-src 'none'"),
      '单篇 HTML'
    );
    pass();

    step('导入多个 .md：front matter、同名处理（重命名）、图片附件');
    await page.click('#sidebar [data-action="open-import"]');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('dialog[open] [data-action="import-pick"][data-input="fileMd"]')
    ]);
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    await chooser.setFiles([
      {
        name: 'import-a.md',
        mimeType: 'text/markdown',
        buffer: Buffer.from(
          '---\ntitle: 导入测试 A\ntags: [导入]\ncreated: 2026-01-02\n---\n链接到 [[费曼学习法]]。\n\n![图](pixel.png)\n'
        )
      },
      { name: '费曼学习法.md', mimeType: 'text/markdown', buffer: Buffer.from('同名笔记，应该被改名导入') },
      { name: 'pixel.png', mimeType: 'image/png', buffer: png }
    ]);
    await page.waitForSelector('dialog[open] #importSummary');
    const summary = await page.textContent('dialog[open] #importSummary');
    await page.click('dialog[open] [data-action="dialog-result"][data-value="go"]');
    await page.waitForSelector('.toast-success:has-text("导入完成")');
    await page.waitForFunction(() => document.querySelector('#titleInput').value === '导入测试 A');
    await page.waitForSelector('#preview img[data-attachment]');
    const titles = await page.$$eval('#noteList .note-item-text', (els) => els.map((e) => e.textContent));
    assert(titles.includes('费曼学习法 (2)'), '同名笔记应改名为「费曼学习法 (2)」');
    pass(summary.replace(/\s+/g, ' ').trim().slice(0, 60));

    step('删除到回收站，再恢复');
    {
      // 在新的页面里验证（长时间连续操作的主页面在本环境的无头 Chromium 里会在这一步出现渲染进程崩溃，原因待查，见 README 已知问题）
      const { ctx: tctx, page: tp } = await newPage(browser, { label: 'trash' }, errors);
      await loadDemo(tp);
      await tp.click('#noteList .note-item');
      await tp.click('#noteMenuBtn');
      await tp.click('.menu-item.is-danger');
      await tp.waitForSelector('.toast:has-text("回收站")');
      await tp.click('#navList [data-kind="trash"]');
      await tp.waitForSelector('#noteList [data-action="restore-note"]');
      await tp.click('#noteList [data-action="restore-note"]');
      await tp.waitForSelector('.toast-success:has-text("已恢复")');
      await tctx.close();
    }
    pass();

    step('JSON 备份校验：格式不对时拒绝并保持数据不变');
    const before2 = await page.$$eval('#noteList .note-item', (els) => els.length);
    await page.click('#sidebar [data-action="open-import"]');
    const [chooser2] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('dialog[open] [data-action="import-pick"][data-input="fileJson"]')
    ]);
    await chooser2.setFiles([
      { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"other","notes":[]}') }
    ]);
    await page.waitForSelector('dialog[open] .error-list li');
    await page.click('dialog[open] .dialog-foot [data-action="dialog-close"]');
    const after2 = await page.$$eval('#noteList .note-item', (els) => els.length);
    assert(before2 === after2, '数据不应改变');
    pass();

    // 本环境的无头 Chromium 中，同一页面连续操作约 5 分钟后渲染进程会崩溃（与具体操作无关，原因待查，见 README 已知问题），
    // 所以后面的步骤换一个新页面继续，并重新载入示例数据
    await mainCtx.close();
    ({ ctx: mainCtx, page } = await newPage(
      browser,
      { viewport: { width: 1280, height: 800 }, colorScheme: 'light', label: 'desktop-2' },
      errors
    ));
    await loadDemo(page);

    step('设置：字号、每日笔记模板可配置并生效');
    await page.click('#sidebar [data-action="open-settings"]');
    await page.waitForSelector('dialog[open] #setFont');
    await page.$eval('dialog[open] #setFont', (el) => {
      el.value = '18';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const fs18 = await page.evaluate(() => getComputedStyle(document.querySelector('#editor')).fontSize);
    assert(fs18 === '18px', '编辑器字号 ' + fs18);
    await page.fill('dialog[open] #setName', '示例团队知识库');
    await page.click('dialog[open] [data-action="settings-save-kb"]');
    await page.waitForFunction(() => document.querySelector('#kbName').textContent === '示例团队知识库');
    await page.$eval('dialog[open] #setFont', (el) => {
      el.value = '15';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.keyboard.press('Escape');
    pass();

    step('专注模式隐藏侧栏，Esc 退出');
    await openNoteByTitle(page, '卡片笔记法');
    await page.click('#focusBtn');
    assert(!(await page.isVisible('#sidebar')), '侧栏应隐藏');
    await page.keyboard.press('Escape');
    assert(await page.isVisible('#sidebar'), '侧栏应恢复');
    pass();

    step('深色主题截图');
    while ((await page.getAttribute('html', 'data-theme')) !== 'dark') await page.click('#themeBtn');
    await dismissToasts(page);
    await openNoteByTitle(page, 'Markdown 语法速查');
    await page.evaluate(() => (document.querySelector('#previewPane').scrollTop = 0));
    await shot(page, 'desktop-dark.png');
    pass();

    step('切换英文界面，搜索截图');
    await page.click('#langBtn');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    const allNotes = await page.textContent('#navList [data-kind="all"] .nav-label');
    assert(allNotes === 'All notes', '英文导航：' + allNotes);
    while ((await page.getAttribute('html', 'data-theme')) !== 'light') await page.click('#themeBtn');
    await page.fill('#searchInput', '巡检 规程');
    await page.waitForSelector('#noteList .note-item mark');
    await page.click('#noteList .note-item-main');
    await page.waitForSelector('#noteView:not([hidden])');
    await shot(page, 'desktop-search-en.png');
    await page.click('#langBtn');
    pass(allNotes);

    // ---------- 英文示例知识库 ----------
    {
      step('英文界面下载入英文示例知识库');
      const { page: p2, ctx } = await newPage(
        browser,
        { viewport: { width: 1280, height: 800 }, colorScheme: 'light', label: 'english' },
        errors
      );
      await p2.click('#langBtn');
      await p2.waitForFunction(() => document.documentElement.lang === 'en');
      await loadDemo(p2);
      const t2 = await p2.inputValue('#titleInput');
      assert(t2 === 'Welcome to your knowledge base', '英文示例：' + t2);
      await p2.click('#navList [data-action="open-graph"]');
      await p2.waitForTimeout(2500);
      await shot(p2, 'desktop-graph-dark-en.png').catch(() => {});
      await ctx.close();
      pass(t2);
    }

    // ---------- 手机 ----------
    for (const scheme of ['light', 'dark']) {
      step(`手机单栏布局（${scheme === 'light' ? '浅色' : '深色'}）`);
      const { page: m, ctx } = await newPage(
        browser,
        {
          viewport: { width: 390, height: 844 },
          deviceScaleFactor: 1,
          isMobile: true,
          hasTouch: true,
          colorScheme: scheme,
          label: 'mobile-' + scheme
        },
        errors
      );
      await loadDemo(m);
      await m.click('#banner [data-action="hide-demo-banner"]');
      assert(await m.isVisible('#noteView'), '载入后显示笔记');
      assert(!(await m.isVisible('#listPane')), '单栏：笔记视图时隐藏列表');
      if (scheme === 'light') {
        await shot(m, 'mobile-note-light.png');
        await m.click('#noteView [data-action="back-to-list"]');
        await m.waitForSelector('#listPane:visible');
        await m.click('#listPane [data-action="open-drawer"]');
        await m.waitForSelector('#sidebar:visible');
        await m.click('#sidebar [data-action="close-drawer"]');
      } else {
        await m.click('#noteView [data-action="back-to-list"]');
        await m.waitForSelector('#listPane:visible');
        await shot(m, 'mobile-list-dark.png');
      }
      await ctx.close();
      pass();
    }

    // ---------- 1000 个节点 ----------
    if (!process.env.E2E_SKIP_PERF) {
      step('1000 篇笔记的图谱（导入 JSON 备份后测帧时间）');
      const notes = [];
      let seed = 7;
      const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
      for (let i = 0; i < 1000; i++) {
        const links = [];
        const k = 1 + Math.floor(rnd() * 3);
        for (let j = 0; j < k; j++) links.push('[[笔记 ' + Math.floor(rnd() * 1000) + ']]');
        notes.push({
          id: 'p' + i,
          title: '笔记 ' + i,
          folder: '分组' + (i % 8),
          body: '压力测试 ' + links.join(' '),
          created: 1,
          updated: 1 + i
        });
      }
      const big = {
        app: 'dinglaoban-knowledge-base',
        kind: 'backup',
        version: 1,
        exportedAt: new Date().toISOString(),
        notes,
        folders: [],
        attachments: [],
        history: [],
        settings: {}
      };
      const { page: p3, ctx } = await newPage(
        browser,
        { viewport: { width: 1280, height: 800 }, label: 'perf' },
        errors
      );
      await p3.click('#welcomeView [data-action="open-import"]');
      const [ch] = await Promise.all([
        p3.waitForEvent('filechooser'),
        p3.click('dialog[open] [data-action="import-pick"][data-input="fileJson"]')
      ]);
      await ch.setFiles([{ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(big)) }]);
      await p3.click('dialog[open] [data-action="json-import-ok"]');
      await p3.waitForFunction(() => document.querySelectorAll('#noteList .note-item').length >= 200);
      await p3.click('#navList [data-action="open-graph"]');
      const perf = await p3.evaluate(
        () =>
          new Promise((resolve) => {
            const times = [];
            let last = performance.now();
            const end = last + 3000;
            const tick = (now) => {
              times.push(now - last);
              last = now;
              if (now < end) requestAnimationFrame(tick);
              else {
                times.sort((a, b) => a - b);
                resolve({
                  frames: times.length,
                  median: times[Math.floor(times.length / 2)],
                  p90: times[Math.floor(times.length * 0.9)]
                });
              }
            };
            requestAnimationFrame(tick);
          })
      );
      const stats1000 = await p3.textContent('#graphStats');
      assert(/1000/.test(stats1000), '应有 1000 个节点：' + stats1000);
      assert(perf.median < 50, '帧时间中位数 ' + perf.median.toFixed(1) + 'ms');
      await ctx.close();
      pass(
        `${stats1000.trim()}，3 秒 ${perf.frames} 帧，中位数 ${perf.median.toFixed(1)}ms，P90 ${perf.p90.toFixed(1)}ms`
      );
    }

    step('没有控制台错误和未捕获异常');
    assert(!errors.length, '\n  ' + errors.join('\n  '));
    pass();
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => r.ok === false);
  console.log(`\n浏览器冒烟测试：${results.length} 项全部通过。`);
  return failed.length ? 1 : 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.log('失败');
    console.error(e && e.stack ? e.stack : e);
    process.exitCode = 1;
  }
);
