#!/usr/bin/env node
'use strict';
/**
 * 浏览器端到端冒烟测试（Chromium，打开 file:// 下的 index.html）。
 *
 * 覆盖流程：演示模式发送 → 流式显示 → 停止（Esc）→ 重新生成 → 会话参数 → 编辑重发 → 导出会话 Markdown
 * → 新建对比选 3 个演示模型 → 并排流式 → 打分 / 最佳 → 复制代码 → 拖动栏宽 → 导出对比 Markdown / HTML（检查下载内容）
 * → 深色 / 手机截图 → 英文界面（聊天、对比、设置、手机截图）
 * → 接口设置：错误 Key 得到 401、获取模型列表、测试连接成功 → 用本地假服务器真实流式对话（OpenAI 兼容）
 * → Anthropic Messages（Key 只存 sessionStorage）与 Ollama 原生接口的真实流式对话 → HTTP 500 的错误提示
 * → 备份导出（检查不含 Key）→ 导入校验（坏文件被拒绝）→ 合并导入不覆盖本机较新的会话（刷新后检查）
 * → 导入长会话检查分段渲染 → 会话菜单 → 提示词 → 搜索 → 断网提示 → 刷新后数据仍在 → 清除所有 Key。
 * 全程断言没有控制台错误、没有未捕获异常，每个界面检查「没有假按钮」。
 *
 * 运行：npm run test:e2e
 * 查找 Playwright 的顺序：环境变量 PLAYWRIGHT_CORE_PATH → require('playwright-core') → require('playwright')；
 * 都找不到时打印安装说明并以退出码 0 跳过。浏览器需要 Playwright 自带的 Chromium（npx playwright install chromium）。
 * 截图输出到 docs/screenshots/。命令行输出为中英双语。
 */

const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { startFakeServer } = require('./fake-server.js');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const INDEX = 'file://' + path.join(ROOT, 'index.html');

/** 命令行输出双语：中文 / English */
const L = (zh, en) => zh + ' / ' + en;

function loadPlaywright() {
  const tries = [];
  if (process.env.PLAYWRIGHT_CORE_PATH) tries.push(process.env.PLAYWRIGHT_CORE_PATH);
  tries.push('playwright-core', 'playwright');
  for (const name of tries) {
    try {
      const mod = require(name);
      if (mod && mod.chromium) return mod;
    } catch (e) {
      // 继续尝试下一个
    }
  }
  return null;
}

let stepNo = 0;
function step(zh, en) {
  stepNo++;
  console.log('• ' + String(stepNo).padStart(2, '0') + ' ' + L(zh, en));
}

/**
 * @param {*} cond
 * @param {string} zh 中文说明
 * @param {string} en 英文说明
 * @param {string} [detail] 实际值等补充信息
 */
function assert(cond, zh, en, detail) {
  if (!cond) throw new Error(L('断言失败', 'Assertion failed') + ': ' + L(zh, en) + (detail ? ' → ' + detail : ''));
}

// 主题按钮是三档循环（跟随系统 → 浅色 → 深色），点到想要的那一档为止 / the theme button cycles three ways; press until the wanted one
async function themeTo(p, want) {
  for (let i = 0; i < 3 && (await p.getAttribute('html', 'data-theme')) !== want; i++) await p.click('#theme-btn');
}

async function main() {
  const pw = loadPlaywright();
  if (!pw) {
    console.log(L('未找到 Playwright，跳过浏览器测试', 'Playwright not found; browser tests skipped') + '.');
    console.log(L('安装方法（任选其一）', 'How to install (either one)') + ':');
    console.log('  1. npm install --no-save playwright-core && npx playwright install chromium');
    console.log(
      '  2. ' +
        L('已有 Playwright 时设置', 'or point to an existing copy with') +
        ' PLAYWRIGHT_CORE_PATH=/path/to/playwright-core'
    );
    return 0;
  }
  const started = Date.now();
  fs.mkdirSync(SHOTS, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aiwb-e2e-'));
  // 测试用的 Key 在运行时随机生成，文件里不出现任何 Key 形态的字符串
  const KEY = 'e2e-' + crypto.randomBytes(10).toString('hex');
  const KEY2 = 'e2e-session-' + crypto.randomBytes(10).toString('hex');
  const server = await startFakeServer({ port: 0, key: KEY }); // OpenAI 兼容：要求 Key
  const server2 = await startFakeServer({ port: 0 }); // Anthropic / Ollama：不检查 Key
  let browser;
  const problems = [];
  const shots = [];
  // 故意制造的 HTTP 错误（401 / 500）会让浏览器在控制台记一条网络日志；只在对应步骤放过这一条
  const allowStatus = new Set();

  try {
    browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox'] });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      acceptDownloads: true,
      locale: 'zh-CN',
      colorScheme: 'light',
      reducedMotion: 'reduce'
    });
    const watch = (page, label) => {
      page.on('console', (m) => {
        if (m.type() !== 'error') return;
        const text = m.text();
        const st = /status of (\d{3})/.exec(text);
        if (st && allowStatus.has(Number(st[1]))) return;
        problems.push(label + ' console.error: ' + text);
      });
      page.on('pageerror', (e) => problems.push(label + ' pageerror: ' + e.message));
    };
    const page = await context.newPage();
    watch(page, 'desktop');

    const shot = async (p, name, opts) => {
      // 临时提示条（toast）会挡住内容，截图前移除；对比视图可选把每栏滚到顶部，展示回答开头
      await p.evaluate(
        (top) => {
          document.querySelectorAll('.toast').forEach((t) => t.remove());
          if (top) document.querySelectorAll('.cmp-col-body').forEach((b) => (b.scrollTop = 0));
        },
        !!(opts && opts.top)
      );
      await p.waitForTimeout(150);
      const file = path.join(SHOTS, name);
      await p.screenshot({ path: file });
      const kb = Math.round(fs.statSync(file).size / 1024);
      shots.push(name + ' (' + kb + ' KB)');
      console.log('    ' + L('截图', 'screenshot') + ' docs/screenshots/' + name + ' · ' + kb + ' KB');
    };
    /** 当前页面里每个可点元素都有真实的处理函数，按钮都有可读标签 */
    const checkNoFakeButtons = async (p, where) => {
      const bad = await p.evaluate(() => {
        const out = [];
        document.querySelectorAll('[data-action]').forEach((el) => {
          if (!window.AIWB.hasAction(el.getAttribute('data-action')))
            out.push('action:' + el.getAttribute('data-action'));
        });
        document.querySelectorAll('[data-change]').forEach((el) => {
          if (!window.AIWB.hasChange(el.getAttribute('data-change')))
            out.push('change:' + el.getAttribute('data-change'));
        });
        document.querySelectorAll('[data-input]').forEach((el) => {
          if (!window.AIWB.hasInput(el.getAttribute('data-input'))) out.push('input:' + el.getAttribute('data-input'));
        });
        document.querySelectorAll('button').forEach((b) => {
          const form = b.closest('form');
          const ok = b.hasAttribute('data-action') || (b.type === 'submit' && form && form.hasAttribute('data-submit'));
          if (!ok) out.push('button:' + (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 30));
          if (!b.textContent.trim() && !b.getAttribute('aria-label') && !b.closest('[aria-label]'))
            out.push('no-label:' + b.outerHTML.slice(0, 60));
        });
        return out;
      });
      assert(!bad.length, where + ' 有未绑定或缺少标签的可点元素', 'unbound or unlabeled controls', bad.join(', '));
    };
    const waitIdle = (p, scope) =>
      p.waitForFunction(
        (sel) => {
          const root = document.querySelector(sel);
          return root && !root.querySelector('[aria-busy="true"]') && window.AIWB.runner.count() === 0;
        },
        scope || '#main',
        { timeout: 20000 }
      );
    /** 发一条消息并等它生成完 */
    const sendAndWait = async (p, text) => {
      await p.fill('#composer', text);
      await p.press('#composer', 'Enter');
      await p.waitForSelector('.msg-assistant[aria-busy="true"]');
      await waitIdle(p);
    };
    /** 截图前把最后一个问题滚到消息区顶部，问题和回答开头都在画面里 */
    const scrollToQuestion = (p) =>
      p.evaluate(() => {
        const s = document.querySelector('#chat-scroll');
        const list = document.querySelectorAll('.view-chat .msg-user');
        const u = list[list.length - 1];
        s.scrollTop += u.getBoundingClientRect().top - s.getBoundingClientRect().top - 16;
      });
    const providerId = (p, name) =>
      p.evaluate((n) => window.AIWB.app.state.settings.providers.find((x) => x.name === n).id, name);
    const convIdByTitle = (p, title) =>
      p.evaluate(
        (tt) => (Array.from(window.AIWB.app.state.conversations.values()).find((c) => c.title === tt) || {}).id,
        title
      );
    const download = async (p, trigger) => {
      const [dl] = await Promise.all([p.waitForEvent('download'), trigger()]);
      const file = path.join(tmp, dl.suggestedFilename());
      await dl.saveAs(file);
      return { name: dl.suggestedFilename(), file, text: fs.readFileSync(file, 'utf8') };
    };
    const openProviders = async (p) => {
      await p.click('[data-action="open-settings"]');
      await p.click('[data-action="settings-tab"][data-tab="providers"]');
      await p.waitForSelector('#tpl-select');
    };
    /** 清掉还在显示的提示条，之后等到的提示条一定是这次操作产生的 */
    const clearToasts = (p) => p.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
    const importFile = async (p, file, mode) => {
      await clearToasts(p);
      const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-action="data-import"]')]);
      await chooser.setFiles(file);
      if (!mode) return;
      await p.waitForSelector('#dialog[open] input[name="mode"][value="' + mode + '"]');
      await p.check('#dialog input[name="mode"][value="' + mode + '"]');
      await p.click('#dialog [data-action="dialog-resolve"][data-value="import"]');
      await p.waitForSelector('.toast-success');
    };

    /* ---------------- 演示模式：聊天 ---------------- */

    step('打开页面，自动进入演示模式', 'open the page; demo mode starts automatically');
    await page.goto(INDEX);
    await page.waitForSelector('html[data-ready="true"]');
    assert(await page.isVisible('#demo-badge'), '没有显示演示模式标识', 'demo badge missing');
    assert((await page.textContent('#banners')).includes('演示模式'), '没有演示模式提示条', 'demo banner missing');
    await checkNoFakeButtons(page, '聊天欢迎页');

    step('选择「演示 · 详细」，发送 → 流式显示 → Esc 停止', 'pick "Demo · Detailed", send, stream, stop with Esc');
    await page.selectOption('#conv-model', 'demo::demo-detailed');
    await page.fill('#composer', '如何制定一份可执行的学习计划？');
    await page.press('#composer', 'Enter');
    await page.waitForSelector('.msg-assistant[aria-busy="true"]');
    assert(await page.isVisible('#stop-btn'), '生成中没有显示停止按钮', 'no stop button while generating');
    await page.waitForFunction(() => {
      const el = document.querySelector('.msg-assistant .msg-content');
      return el && el.textContent.length > 20;
    });
    await page.keyboard.press('Escape');
    await waitIdle(page);
    const note = await page.textContent('.msg-assistant .msg-note');
    assert(note && note.includes('已停止'), '停止后没有「已停止」提示', 'no "stopped" note', note);

    step('重新生成，等待完成', 'regenerate and wait for completion');
    await page.click('[data-action="regenerate"]');
    await page.waitForSelector('.msg-assistant[aria-busy="true"]');
    await waitIdle(page);
    const done = await page.textContent('.msg-assistant .msg-content');
    assert(done.includes('演示模式'), '重新生成的内容不完整', 'regenerated reply incomplete');
    const meta = await page.textContent('.msg-assistant .msg-meta');
    assert(/首字/.test(meta) && /tokens/.test(meta), '回复下方没有耗时和用量', 'no timing / usage under reply', meta);
    assert(
      await page.isVisible('.msg-assistant .md-table-wrap, .msg-assistant .md ol, .msg-assistant .md ul'),
      'Markdown 没有渲染',
      'Markdown not rendered'
    );
    await checkNoFakeButtons(page, '聊天');

    step('会话参数：设置 temperature 并保存', 'chat parameters: set temperature and save');
    await page.click('[data-action="open-params"]');
    await page.waitForSelector('#dialog[open] input[name="temperature"]');
    await checkNoFakeButtons(page, '参数对话框');
    await page.fill('#dialog input[name="temperature"]', '0.5');
    await page.click('#dialog [data-action="dialog-resolve"][data-value="save"]');
    await page.waitForFunction(() => document.querySelector('#params-chip').textContent.includes('0.5'));

    step('编辑上一条用户消息后重发', 'edit the last question and resend');
    await page.hover('.msg-user');
    await page.click('[data-action="edit-msg"]');
    await page.waitForSelector('#edit-box');
    await page.fill('#edit-box', '怎样做一份按周推进的学习计划？');
    await page.click('[data-action="save-edit"]');
    await page.waitForSelector('.msg-assistant[aria-busy="true"]');
    await waitIdle(page);
    assert((await page.textContent('.msg-user .bubble')).includes('按周推进'), '编辑后的内容没有生效', 'edit ignored');
    assert((await page.textContent('.msg-user')).includes('已编辑'), '没有「已编辑」标记', 'no "edited" mark');
    assert((await page.$$('.view-chat .msg')).length === 2, '编辑重发后应只剩一问一答', 'expected one Q&A pair');
    // 截图时让问题和回答开头都在画面里
    await scrollToQuestion(page);
    await shot(page, 'desktop-chat-light.png');

    step('导出会话 Markdown 并检查内容', 'export the chat as Markdown and check the file');
    const convMd = await download(page, () => page.click('[data-action="export-current-md"]'));
    [
      '# 如何制定一份可执行的学习计划？',
      '| 模型 | 演示 · 详细 |',
      'temperature 0.5',
      '**系统提示词（通用助手）**',
      '### 用户 · ',
      '· 已编辑',
      '### 助手 · 演示 · 详细 · ',
      '首字 ',
      '总耗时 ',
      '用量为估算值'
    ].forEach((s) =>
      assert(convMd.text.includes(s), '导出的会话 Markdown 缺少「' + s + '」', 'chat export lacks ' + s)
    );
    assert(/\.md$/.test(convMd.name), '文件名应以 .md 结尾', 'file name should end with .md', convMd.name);

    /* ---------------- 演示模式：并排对比 ---------------- */

    step('新建对比，选 3 个演示模型，并排流式', 'new comparison with 3 demo models, streaming side by side');
    await page.click('[data-action="view-compare"]');
    await page.waitForSelector('.view-compare-new');
    const checked = await page.$$eval('input[name="pick"]:checked', (els) => els.map((e) => e.value));
    assert(
      checked.length === 3 && checked.every((v) => v.startsWith('demo::')),
      '演示模式下应默认选中 3 个演示模型',
      'demo mode should preselect 3 demo models',
      checked.join(',')
    );
    await checkNoFakeButtons(page, '新建对比');
    await page.click('#cmp-create');
    await page.waitForSelector('.view-compare .cmp-col');
    assert((await page.$$('.cmp-col')).length === 3, '应该有 3 栏', 'expected 3 columns');
    await page.fill('#cmp-input', '「一次到位」和「分阶段推进」各有什么优缺点？');
    await page.press('#cmp-input', 'Enter');
    await page.waitForSelector('.cmp-col [aria-busy="true"]');
    await waitIdle(page);
    const stats = await page.$$eval('.col-stats', (els) => els.map((e) => e.textContent));
    assert(
      stats.length === 3 && stats.every((s) => s.includes('首字') && s.includes('用时')),
      '每栏都应显示首字与总耗时',
      'every column should show first-token and total time',
      stats.join(' | ')
    );
    assert((await page.$$('.lead')).length >= 1, '应该标出首字最快 / 总耗时最短', 'no "fastest" marker');

    step('打分、标记最佳', 'rate columns and mark the best one');
    await page.click('.cmp-col:nth-of-type(1) [data-action="cmp-rate"][data-value="4"]');
    await page.click('.cmp-col >> nth=1 >> [data-action="cmp-best"]');
    assert(
      (await page.$$('.cmp-col >> nth=0 >> .star.is-on')).length === 4,
      '第 1 栏应该是 4 星',
      'column 1 not 4 stars'
    );
    assert(await page.isVisible('.cmp-col.is-best'), '应该有一栏被标记为最佳', 'no best column');
    await checkNoFakeButtons(page, '并排对比');

    step('复制代码块', 'copy a code block');
    await page.click('.cmp-col >> nth=2 >> .md-code-copy >> nth=0');
    await page.waitForFunction(
      () => document.querySelector('.md-code-copy.is-done') || document.querySelector('.toast')
    );
    await shot(page, 'desktop-compare-light.png', { top: true });

    step('拖动栏宽', 'drag a column divider');
    const handle = await page.$('.cmp-resizer');
    const hb = await handle.boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + 120, hb.y + hb.height / 2, { steps: 5 });
    await page.mouse.up();
    const cols = await page.$eval('#cmp-grid', (g) => g.style.getPropertyValue('--cmp-cols'));
    assert(/minmax\(0, 1\.\d+fr\)/.test(cols), '拖动后栏宽没有变化', 'column width unchanged', cols);

    step('导出对比 Markdown 并检查内容', 'export the comparison as Markdown and check the file');
    const cmpMd = await download(page, () => page.click('[data-action="cmp-export-md-current"]'));
    [
      '并排对比：',
      '| # | 模型 | 评分 | 最佳 |',
      '演示 · 快速',
      '演示 · 详细',
      '演示 · 代码',
      '★★★★☆',
      '✓',
      '首字',
      '## 1. '
    ].forEach((s) =>
      assert(cmpMd.text.includes(s), '导出的对比 Markdown 缺少「' + s + '」', 'compare export lacks ' + s)
    );
    assert(/\.md$/.test(cmpMd.name), '文件名应以 .md 结尾', 'file name should end with .md', cmpMd.name);

    step('导出对比 HTML（单文件，不含脚本）', 'export the comparison as a single HTML file without scripts');
    const cmpHtml = await download(page, async () => {
      await page.click('[data-action="cmp-menu-current"]');
      await page.click('#menu [data-action="cmp-export-html"]');
    });
    assert(
      cmpHtml.text.startsWith('<!doctype html>') && !/<script/i.test(cmpHtml.text),
      '导出的 HTML 不符合要求',
      'exported HTML is not a script-free document'
    );

    step('深色主题截图', 'dark theme screenshots');
    await themeTo(page, 'dark');
    assert((await page.getAttribute('html', 'data-theme')) === 'dark', '没有切换到深色', 'dark theme not applied');
    await shot(page, 'desktop-compare-dark.png', { top: true });
    await page.click('[data-action="view-chat"]');
    await page.waitForSelector('.view-chat .msg-assistant');
    await shot(page, 'desktop-chat-dark.png');
    await themeTo(page, 'light');

    step('手机尺寸：侧边栏抽屉、对比标签页', 'phone size: sidebar drawer and comparison tabs');
    const mobile = await context.newPage();
    watch(mobile, 'mobile');
    await mobile.setViewportSize({ width: 390, height: 844 });
    await mobile.goto(INDEX);
    await mobile.waitForSelector('html[data-ready="true"]');
    assert(
      !(await mobile.isVisible('.sidebar .side-list .side-item')),
      '手机上侧边栏默认应收起',
      'drawer should be closed'
    );
    await mobile.click('#drawer-btn');
    await mobile.waitForSelector('.drawer-open');
    await mobile.waitForTimeout(300);
    await mobile.click('.side-item .side-main >> nth=0');
    await mobile.waitForSelector('body:not(.drawer-open)');
    await mobile.waitForSelector('.view-chat .msg');
    await shot(mobile, 'mobile-chat-light.png');
    await mobile.click('[data-action="view-compare"]');
    await mobile.waitForSelector('.cmp-tabs .cmp-tab');
    assert((await mobile.$$('.cmp-tab')).length === 3, '小屏应显示 3 个标签页', 'expected 3 tabs on a phone');
    assert(
      (await mobile.$$eval('.cmp-col', (els) => els.filter((e) => getComputedStyle(e).display !== 'none').length)) ===
        1,
      '小屏一次只显示一栏',
      'phone should show one column at a time'
    );
    await mobile.click('.cmp-tab >> nth=2');
    assert(await mobile.isVisible('.cmp-col.is-tab-active'), '切换标签页无效', 'tab switch failed');
    await themeTo(mobile, 'dark');
    await checkNoFakeButtons(mobile, '手机对比');
    await shot(mobile, 'mobile-compare-dark.png', { top: true });
    await themeTo(mobile, 'light');
    await mobile.close();
    await page.reload();
    await page.waitForSelector('html[data-ready="true"]');

    step('接口设置：从模板新建（截图，不填 Key）', 'API settings: new from template (screenshot, no key)');
    await page.click('#demo-badge');
    await page.waitForSelector('.view-settings');
    await checkNoFakeButtons(page, '接口设置');
    await page.selectOption('#tpl-select', 'deepseek');
    await page.click('[data-action="prov-new-from-tpl"]');
    await page.waitForSelector('#prov-form');
    await page.evaluate(() => (document.querySelector('#settings-panel').scrollTop = 0));
    await shot(page, 'desktop-settings-light.png');
    await page.click('[data-action="prov-cancel"]');
    await page.waitForSelector('#prov-form', { state: 'detached' });

    /* ---------------- 英文界面 ---------------- */

    step('英文界面：欢迎页、聊天、对比、设置截图', 'English UI: welcome, chat, comparison and settings screenshots');
    await page.click('[data-action="view-chat"]');
    await page.click('#lang-btn');
    assert((await page.getAttribute('html', 'lang')) === 'en', '没有切换到英文', 'language not switched');
    assert((await page.textContent('.topnav')).includes('Compare'), '英文界面没有生效', 'English labels missing');
    await page.click('[data-action="side-new"]');
    await page.waitForSelector('.welcome');
    await checkNoFakeButtons(page, '英文欢迎页');
    await shot(page, 'desktop-welcome-en.png');
    await page.selectOption('#conv-model', 'demo::demo-detailed');
    await sendAndWait(page, 'How do I make a weekly study plan I can stick to?');
    const enReply = await page.textContent('.msg-assistant .msg-content');
    assert(enReply.includes('Demo mode'), '英文界面下的演示回复应为英文', 'demo reply should be in English', enReply);
    await scrollToQuestion(page);
    await shot(page, 'desktop-chat-en-light.png');
    await page.click('[data-action="side-tab-compares"]');
    await page.click('[data-action="side-new"]');
    await page.waitForSelector('.view-compare-new');
    await page.click('#cmp-create');
    await page.waitForSelector('.view-compare .cmp-col');
    await page.fill('#cmp-input', 'What are the pros and cons of doing it all at once versus in stages?');
    await page.press('#cmp-input', 'Enter');
    await page.waitForSelector('.cmp-col [aria-busy="true"]');
    await waitIdle(page);
    await page.click('.cmp-col:nth-of-type(1) [data-action="cmp-rate"][data-value="5"]');
    await page.click('.cmp-col >> nth=0 >> [data-action="cmp-best"]');
    await themeTo(page, 'dark');
    await shot(page, 'desktop-compare-en-dark.png', { top: true });
    await page.click('#demo-badge');
    await page.waitForSelector('.view-settings');
    await page.selectOption('#tpl-select', 'anthropic');
    await page.click('[data-action="prov-new-from-tpl"]');
    await page.waitForSelector('#prov-form');
    await page.evaluate(() => (document.querySelector('#settings-panel').scrollTop = 0));
    await shot(page, 'desktop-settings-en-dark.png');
    await page.click('[data-action="prov-cancel"]');
    await page.waitForSelector('#prov-form', { state: 'detached' });
    await themeTo(page, 'light');
    const mobileEn = await context.newPage();
    watch(mobileEn, 'mobile-en');
    await mobileEn.setViewportSize({ width: 390, height: 844 });
    await mobileEn.goto(INDEX);
    await mobileEn.waitForSelector('html[data-ready="true"]');
    await mobileEn.waitForSelector('.view-compare .cmp-tab');
    await themeTo(mobileEn, 'dark');
    await checkNoFakeButtons(mobileEn, '英文手机对比');
    await shot(mobileEn, 'mobile-compare-en-dark.png', { top: true });
    await themeTo(mobileEn, 'light');
    await mobileEn.close();
    await page.click('[data-action="settings-back"]');
    await page.click('#lang-btn');
    assert((await page.getAttribute('html', 'lang')) === 'zh-CN', '没有切回中文', 'language not switched back');

    /* ---------------- 真实接口（本机假服务器） ---------------- */

    step(
      'OpenAI 兼容接口指向本机假服务器：错误 Key → 401；获取模型列表；测试连接成功；保存',
      'OpenAI-compatible API on the fake server: wrong key gives 401, fetch models, test passes, save'
    );
    await page.click('#demo-badge');
    await page.waitForSelector('#tpl-select');
    await page.selectOption('#tpl-select', 'openai-compatible');
    await page.click('[data-action="prov-new-from-tpl"]');
    await page.waitForSelector('#prov-form');
    await page.fill('#prov-form input[name="name"]', '本机假服务器');
    await page.fill('#prov-form input[name="baseUrl"]', server.url + '/v1');
    await page.fill('#prov-key', 'wrong-key-for-test');
    allowStatus.add(401);
    await page.click('[data-action="prov-form-test"]');
    await page.waitForSelector('#form-test .test-res.is-err');
    const errText = await page.textContent('#form-test');
    assert(errText.includes('401'), '错误 Key 应提示 401', 'wrong key should report 401', errText);
    allowStatus.delete(401);
    await page.fill('#prov-key', KEY);
    await page.click('[data-action="prov-fetch-models"]');
    await page.waitForSelector('#fetch-result input[name="fetched"]');
    await page.check('#fetch-result input[value="fake-chat"]');
    await page.click('[data-action="prov-fetched-add"]');
    assert(
      (await page.inputValue('#prov-form textarea[name="models"]')).includes('fake-chat'),
      '获取的模型没有加入列表',
      'fetched model not added'
    );
    await page.click('[data-action="prov-form-test"]');
    await page.waitForSelector('#form-test .test-res.is-ok');
    await page.click('#prov-form button[type="submit"]');
    await page.waitForSelector('.prov-card');
    assert(!(await page.textContent('body')).includes(KEY), '界面上出现了 Key 原文', 'raw key visible in the page');
    assert(!(await page.isVisible('#demo-badge')), '配置接口后应退出演示模式', 'demo mode should end');
    await checkNoFakeButtons(page, '接口列表');
    await page.click('.prov-card [data-action="prov-test"]');
    await page.waitForSelector('.prov-card .test-res.is-ok');

    step('用本地假服务器真实流式对话（OpenAI 兼容）', 'real streaming chat with the fake server (OpenAI compatible)');
    await page.click('[data-action="settings-back"]');
    await page.click('[data-action="view-chat"]');
    await page.click('[data-action="side-new"]');
    await page.waitForSelector('.welcome');
    const modelKey = await page.inputValue('#conv-model');
    assert(
      modelKey.endsWith('::fake-chat'),
      '新会话应默认使用真实接口的模型',
      'new chat should use the real model',
      modelKey
    );
    await page.fill('#composer', '你好，假服务器');
    await page.click('#send-btn');
    await page.waitForSelector('.msg-assistant[aria-busy="true"]');
    await waitIdle(page);
    const real = await page.textContent('.msg-assistant .msg-content');
    assert(real.includes('本地假服务器'), '没有收到假服务器的内容', 'fake server reply missing', real);
    const realMeta = await page.textContent('.msg-assistant .msg-meta');
    assert(
      /tokens/.test(realMeta) && !/估算/.test(realMeta),
      '应显示接口返回的真实用量',
      'real usage expected',
      realMeta
    );
    const chatReq = server.requests.filter((r) => r.path === '/v1/chat/completions').pop();
    assert(
      chatReq && chatReq.authOk && chatReq.body.stream === true,
      '请求应带正确的 Key 并流式',
      'key + stream expected'
    );
    assert(
      chatReq.body.stream_options && chatReq.body.stream_options.include_usage,
      '应请求用量',
      'usage not requested'
    );
    assert(chatReq.headers.cookie === '', '请求不应带 Cookie', 'cookie sent');
    assert(chatReq.headers.referer === '', '请求不应带 Referer', 'referer sent', chatReq.headers.referer);
    assert(
      chatReq.headers.origin === 'null',
      'file:// 的 Origin 应为 null',
      'Origin should be null',
      chatReq.headers.origin
    );

    step(
      'Anthropic Messages（本机假服务器，Key 仅本次有效）：测试连接、流式对话、请求头与参数',
      'Anthropic Messages on the fake server with a session-only key: test, stream, headers and parameters'
    );
    await openProviders(page);
    await page.selectOption('#tpl-select', 'anthropic');
    await page.click('[data-action="prov-new-from-tpl"]');
    await page.waitForSelector('#prov-form');
    await page.fill('#prov-form input[name="name"]', 'Fake Anthropic');
    await page.fill('#prov-form input[name="baseUrl"]', server2.url);
    await page.fill('#prov-key', KEY2);
    await page.check('#prov-form input[name="keyPersist"][value="session"]');
    await page.fill('#prov-form textarea[name="models"]', 'fake-chat');
    await page.click('#prov-form details.advanced > summary');
    await page.fill('#prov-form input[name="temperature"]', '0.7');
    await checkNoFakeButtons(page, 'Anthropic 表单');
    await page.click('[data-action="prov-form-test"]');
    await page.waitForSelector('#form-test .test-res.is-ok');
    await page.click('#prov-form button[type="submit"]');
    await page.waitForSelector('.prov-card >> nth=1');
    const anthropicId = await providerId(page, 'Fake Anthropic');
    const stores = await page.evaluate(() => ({
      local: JSON.stringify(Object.assign({}, localStorage)),
      session: JSON.stringify(Object.assign({}, sessionStorage))
    }));
    assert(
      !stores.local.includes(KEY2),
      '「仅本次有效」的 Key 不应写进 localStorage',
      'session key found in localStorage'
    );
    assert(
      stores.session.includes(KEY2),
      '「仅本次有效」的 Key 应在 sessionStorage',
      'session key not in sessionStorage'
    );
    await page.click('[data-action="settings-back"]');
    await page.click('[data-action="side-new"]');
    await page.waitForSelector('.welcome');
    await page.selectOption('#conv-model', anthropicId + '::fake-chat');
    await sendAndWait(page, 'Anthropic 流式测试');
    assert(
      (await page.textContent('.msg-assistant .msg-content')).includes('本地假服务器'),
      'Anthropic 事件流没有显示内容',
      'Anthropic stream not shown'
    );
    assert(
      !/估算/.test(await page.textContent('.msg-assistant .msg-meta')),
      'Anthropic 应显示接口返回的用量',
      'Anthropic usage should come from the API'
    );
    await page.waitForFunction(() =>
      Array.from(document.querySelectorAll('.toast')).some((t) => t.textContent.includes('temperature'))
    );
    const aReq = server2.requests.filter((r) => r.path === '/v1/messages').pop();
    assert(aReq.headers['x-api-key'] === 'present', 'Anthropic 请求应带 x-api-key', 'x-api-key missing');
    assert(aReq.headers['anthropic-version'] === '2026-10-21', 'anthropic-version 不对', 'wrong anthropic-version');
    assert(
      aReq.headers['anthropic-dangerous-direct-browser-access'] === 'true',
      '缺少浏览器直连头',
      'no direct-access header'
    );
    assert(
      aReq.body.temperature === undefined && aReq.body.stream === true,
      '2026-10-21 版不应发 temperature',
      'temperature sent'
    );
    assert(
      typeof aReq.body.system === 'string' && aReq.body.max_tokens > 0,
      '系统提示词或 max_tokens 不对',
      'bad system / max_tokens'
    );

    step(
      'Ollama 原生接口（本机假服务器）：获取模型列表、NDJSON 流式对话',
      'Ollama native API on the fake server: fetch models, NDJSON streaming chat'
    );
    await openProviders(page);
    await page.selectOption('#tpl-select', 'ollama');
    await page.click('[data-action="prov-new-from-tpl"]');
    await page.waitForSelector('#prov-form');
    await page.fill('#prov-form input[name="name"]', 'Fake Ollama');
    await page.fill('#prov-form input[name="baseUrl"]', server2.url);
    await page.click('[data-action="prov-fetch-models"]');
    await page.waitForSelector('#fetch-result input[name="fetched"]');
    await page.click('[data-action="prov-fetched-all"]');
    await page.click('[data-action="prov-fetched-add"]');
    await page.click('[data-action="prov-form-test"]');
    await page.waitForSelector('#form-test .test-res.is-ok');
    await page.click('#prov-form button[type="submit"]');
    await page.waitForSelector('.prov-card >> nth=2');
    const ollamaId = await providerId(page, 'Fake Ollama');
    await page.click('[data-action="settings-back"]');
    await page.click('[data-action="side-new"]');
    await page.waitForSelector('.welcome');
    await page.selectOption('#conv-model', ollamaId + '::fake-chat');
    await sendAndWait(page, 'Ollama 流式测试');
    assert(
      (await page.textContent('.msg-assistant .msg-content')).includes('本地假服务器'),
      'Ollama NDJSON 没有显示内容',
      'Ollama stream not shown'
    );
    const oReq = server2.requests.filter((r) => r.path === '/api/chat').pop();
    assert(
      oReq && oReq.body.stream === true && Array.isArray(oReq.body.messages),
      'Ollama 请求体不对',
      'bad Ollama body'
    );

    step(
      '服务商返回 HTTP 500：显示人话错误和重试按钮',
      'provider returns HTTP 500: plain-language error and retry button'
    );
    await page.selectOption('#conv-model', ollamaId + '::fake-error');
    allowStatus.add(500);
    await page.fill('#composer', '出错测试');
    await page.press('#composer', 'Enter');
    await page.waitForSelector('.msg-assistant.is-error');
    await waitIdle(page);
    const errBox = await page.textContent('.msg-assistant.is-error .msg-error');
    assert(
      errBox.includes('HTTP 500') && errBox.includes('fake internal error'),
      '500 错误提示不对',
      'bad 500 message',
      errBox
    );
    assert(
      await page.isVisible('.msg-assistant.is-error [data-action="retry-msg"]'),
      '没有重试按钮',
      'no retry button'
    );
    await page.selectOption('#conv-model', ollamaId + '::fake-chat');
    await page.click('[data-action="retry-msg"]');
    await page.waitForSelector('.msg-assistant[aria-busy="true"]');
    await waitIdle(page);
    allowStatus.delete(500);
    assert(!(await page.$('.msg-assistant.is-error')), '重试后错误应消失', 'error should clear after retry');

    /* ---------------- 备份与导入 ---------------- */

    step('导出 JSON 备份：默认不含 Key', 'export a JSON backup: no keys by default');
    await page.click('[data-action="open-data-settings"]');
    await page.waitForSelector('[data-action="data-export"]');
    await checkNoFakeButtons(page, '数据设置');
    const bak = await download(page, () => page.click('[data-action="data-export"]'));
    const bakObj = JSON.parse(bak.text);
    assert(bakObj.kind === 'ai-chat-workbench-backup' && bakObj.includesKeys === false, '备份格式不对', 'bad backup');
    assert(!bak.text.includes(KEY) && !bak.text.includes(KEY2), '默认备份里出现了 Key', 'key found in backup');
    const counts = await page.evaluate(() => ({
      c: Array.from(window.AIWB.app.state.conversations.values()).filter((c) => c.messages.length).length,
      m: window.AIWB.app.state.compares.size
    }));
    assert(
      bakObj.data.conversations.length === counts.c && bakObj.data.compares.length === counts.m && counts.m === 2,
      '备份内容不完整',
      'backup incomplete',
      JSON.stringify(counts)
    );

    step('导入校验：坏文件被拒绝，现有数据不变', 'import validation: a bad file is rejected and nothing changes');
    const badPath = path.join(tmp, 'bad.json');
    fs.writeFileSync(badPath, JSON.stringify({ hello: 'world' }));
    await importFile(page, badPath);
    await page.waitForSelector('.toast-error');
    assert((await page.textContent('.toast-error')).includes('备份无法导入'), '坏文件应被拒绝', 'bad file accepted');

    step(
      '合并导入旧备份不会覆盖本机较新的会话（刷新后检查）',
      'merging an older backup keeps newer local chats (checked after reload)'
    );
    const fakeConvId = await convIdByTitle(page, '你好，假服务器');
    await page.click('[data-action="settings-back"]');
    await page.click('.side-main[data-id="' + fakeConvId + '"]');
    await page.waitForSelector('.view-chat[data-conv="' + fakeConvId + '"]');
    await sendAndWait(page, '备份之后的新问题');
    const newerCount = (await page.$$('.view-chat .msg')).length;
    await page.evaluate(() => window.AIWB.persist.flush());
    await page.click('[data-action="open-data-settings"]');
    await importFile(page, bak.file, 'merge');
    await page.reload();
    await page.waitForSelector('html[data-ready="true"]');
    await page.click('[data-action="view-chat"]');
    await page.click('.side-main[data-id="' + fakeConvId + '"]');
    await page.waitForSelector('.view-chat[data-conv="' + fakeConvId + '"] .msg');
    const afterCount = (await page.$$('.view-chat .msg')).length;
    assert(
      afterCount === newerCount,
      '合并导入后本机较新的会话被旧备份覆盖',
      'older backup overwrote newer chat',
      afterCount + ' vs ' + newerCount
    );

    step(
      '导入一个 150 条消息的长会话（合并），检查分段渲染',
      'import a 150-message chat (merge) and check segmented rendering'
    );
    const now = Date.now();
    const longConv = {
      id: 'long-conv',
      title: '长会话（导入测试）',
      createdAt: now - 1000,
      updatedAt: now + 60000,
      modelKey: 'demo::demo-fast',
      messages: Array.from({ length: 150 }, (_, i) =>
        i % 2
          ? {
              id: 'a' + i,
              role: 'assistant',
              content: '第 ' + i + ' 条回复，**Markdown** 正常。',
              createdAt: now + i,
              status: 'done'
            }
          : { id: 'u' + i, role: 'user', content: '第 ' + i + ' 条提问', createdAt: now + i }
      )
    };
    const imp = Object.assign({}, bakObj, {
      data: Object.assign({}, bakObj.data, { conversations: [longConv], compares: [] })
    });
    const impPath = path.join(tmp, 'long.json');
    fs.writeFileSync(impPath, JSON.stringify(imp));
    await page.click('[data-action="open-data-settings"]');
    await importFile(page, impPath, 'merge');
    await page.click('[data-action="view-chat"]');
    await page.waitForSelector('.side-main[data-id="long-conv"]');
    await page.click('.side-main[data-id="long-conv"]');
    await page.waitForSelector('[data-action="show-earlier"]');
    const rendered = (await page.$$('.view-chat .msg')).length;
    assert(rendered === 60, '长会话应先只渲染最后 60 条', 'expected the last 60 messages first', String(rendered));
    await page.click('[data-action="show-earlier"]');
    assert((await page.$$('.view-chat .msg')).length === 150, '展开后应显示全部 150 条', 'expected all 150 messages');
    assert((await page.$$('.side-main')).length >= 3, '合并导入不应删除原有会话', 'merge removed chats');

    step('会话菜单：重命名、置顶、删除（二次确认）', 'chat menu: rename, pin, delete with confirmation');
    await page.click('.side-more[data-id="long-conv"]');
    await page.click('#menu [data-action="conv-rename"]');
    await page.waitForSelector('#dialog[open] input[name="value"]');
    await page.fill('#dialog input[name="value"]', '改名后的长会话');
    await page.press('#dialog input[name="value"]', 'Enter');
    await page.waitForFunction(() => document.querySelector('#chat-title').textContent === '改名后的长会话');
    await page.click('.side-more[data-id="long-conv"]');
    await page.click('#menu [data-action="conv-pin"]');
    await page.waitForSelector('.side-item .pin-mark');
    await page.click('.side-more[data-id="long-conv"]');
    await page.click('#menu [data-action="conv-delete"]');
    await page.waitForSelector('#dialog[open] .btn-danger');
    await page.click('#dialog [data-action="dialog-resolve"][data-value="cancel"]');
    assert(await page.isVisible('.side-main[data-id="long-conv"]'), '取消删除后会话应还在', 'chat deleted on cancel');
    await page.click('.side-more[data-id="long-conv"]');
    await page.click('#menu [data-action="conv-delete"]');
    await page.click('#dialog [data-action="dialog-resolve"][data-value="ok"]');
    await page.waitForSelector('.side-main[data-id="long-conv"]', { state: 'detached' });

    step('提示词预设：新建一个；各设置页没有假按钮', 'prompt presets: add one; no dead buttons on any settings page');
    await page.click('[data-action="open-settings"]');
    await page.click('[data-action="settings-tab"][data-tab="presets"]');
    await page.click('[data-action="preset-new"]');
    await page.fill('#preset-form input[name="name"]', '周报助手');
    await page.fill(
      '#preset-form textarea[name="content"]',
      '把用户的工作记录整理成周报：本周完成、问题与风险、下周计划。'
    );
    await page.click('#preset-form button[type="submit"]');
    await page.waitForFunction(() => document.querySelector('.preset-list').textContent.includes('周报助手'));
    await checkNoFakeButtons(page, '提示词设置');
    for (const tab of ['general', 'about']) {
      await page.click('[data-action="settings-tab"][data-tab="' + tab + '"]');
      await checkNoFakeButtons(page, '设置-' + tab);
    }
    await page.click('[data-action="settings-back"]');
    await page.click('[data-action="view-chat"]');

    step('搜索会话（Ctrl+K）', 'search chats with Ctrl+K');
    await page.keyboard.press('Control+K');
    assert(
      await page.evaluate(() => document.activeElement && document.activeElement.id === 'side-search'),
      'Ctrl+K 没有聚焦搜索框',
      'Ctrl+K did not focus search'
    );
    await page.keyboard.type('按周推进');
    await page.waitForFunction(() => document.querySelectorAll('.side-main').length === 1);
    await page.fill('#side-search', '没有这个词');
    await page.waitForFunction(() => document.querySelector('#side-list').textContent.includes('没有找到'));
    await page.fill('#side-search', '');

    step('断网提示', 'offline notice');
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await page.waitForSelector('#offline-badge:not([hidden])');
    assert((await page.textContent('#banners')).includes('网络已断开'), '断网后没有提示', 'no offline banner');
    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForSelector('#offline-badge', { state: 'hidden' });

    step('刷新后数据仍在（IndexedDB）', 'data survives a reload (IndexedDB)');
    await page.reload();
    await page.waitForSelector('html[data-ready="true"]');
    assert((await page.$$('.side-main')).length >= 2, '刷新后会话丢失', 'chats lost after reload');
    assert(
      (await page.textContent('#storage-mode')).includes('IndexedDB'),
      '应使用 IndexedDB 存储',
      'not using IndexedDB'
    );

    step('清除所有 Key：本机存储里不再有 Key', 'clear all keys: no key left in browser storage');
    await openProviders(page);
    await page.click('[data-action="prov-clear-keys"]');
    await page.waitForSelector('#dialog[open] .btn-danger');
    await clearToasts(page);
    await page.click('#dialog [data-action="dialog-resolve"][data-value="ok"]');
    await page.waitForSelector('.toast-success');
    const after = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage, sessionStorage)));
    assert(!after.includes(KEY) && !after.includes(KEY2), '清除后存储里还有 Key', 'keys left in storage');
    assert((await page.$$('.prov-card')).length === 3, '清除 Key 不应删除接口', 'clearing keys removed APIs');

    await context.close();
  } finally {
    if (browser) await browser.close();
    await server.close();
    await server2.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log('\n' + L('截图', 'Screenshots') + ' (' + shots.length + '): ' + shots.join(', '));
  if (problems.length) {
    console.error('\n' + L('控制台错误 / 未捕获异常', 'Console errors / uncaught exceptions') + ':');
    problems.forEach((p) => console.error('  - ' + p));
    return 1;
  }
  const secs = ((Date.now() - started) / 1000).toFixed(0);
  console.log(
    '\n' +
      L(
        '端到端测试通过：' + stepNo + ' 步，没有控制台错误，没有未捕获异常（' + secs + ' 秒）',
        'E2E passed: ' + stepNo + ' steps, no console errors, no uncaught exceptions (' + secs + ' s)'
      )
  );
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.error('\n' + L('端到端测试失败', 'E2E failed') + ': ' + (e && e.stack ? e.stack : e));
    process.exitCode = 1;
  }
);
