#!/usr/bin/env node
/**
 * 网页模块主题三档检查 / Theme check for the web modules（决策 D-33）
 *
 * 每个网页模块都要做到（和常见 AI 产品一样）：
 *   1. 浅色 / 深色 / 跟随系统三档，默认跟随系统；
 *   2. 跟随系统时，系统切换深浅色，页面立刻跟着变（不用刷新）；
 *   3. 选择保存在本机，刷新后还在。
 * 桌面 1280×800 和手机 390×844 各跑一遍：清空存储打开 → 检查默认跟随系统 → 用页面上的主题按钮（或设置页）
 * 依次切到三档 → 每一档刷新后检查还在。页面是深色还是浅色看 body 的背景亮度，不依赖各模块的实现细节。
 *
 * Every web module must, like common AI products: offer light / dark / system with system as the default,
 * follow live OS changes while on system, and keep the choice in local storage across reloads.
 * Runs at 1280×800 and 390×844: open with empty storage → default follows the OS → switch through all three
 * with the page's own theme control (or its settings page) → reload after each and check it stuck.
 * Dark or light is read from the body background luminance, so it doesn't depend on each module's internals.
 *
 * 用法 / Usage: npm --prefix design-system run test:theme [-- --only patrol-pwa,mall-tycoon]
 * 需要 tools/wx-preview 的 playwright-core（cd tools/wx-preview && npm install）；WXP_CHROMIUM 可指定浏览器。
 */
'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const { launch } = require(path.join(ROOT, 'tools', 'wx-preview', 'lib', 'browser.js'));

const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json'
};

/** 只读静态服务，只监听 127.0.0.1，拒绝目录穿越 / read-only static server on 127.0.0.1, no path traversal */
function serve() {
  const server = http.createServer((req, res) => {
    let rel;
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    const file = path.join(ROOT, path.normalize(rel));
    if (!file.startsWith(ROOT + path.sep)) return res.writeHead(403).end();
    const target = fs.existsSync(file) && fs.statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
    if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(target)] || 'application/octet-stream' });
    fs.createReadStream(target).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

/**
 * 首次打开时弹出的引导、欢迎框：等它出现（最多 appear 毫秒），点掉，再等它消失。
 * 很多模块是启动后延时弹出的（品牌设计在启动结束后 300ms），慢机器上启动本身就要一两秒，
 * 只看“此刻有没有”会错过它，之后它弹出来挡住主题按钮，点击超时（Muse 上品牌设计桌面主题失败的原因）。
 * First-run onboarding: wait up to `appear` ms for it, dismiss it, then wait until it is gone. Several modules open it
 * after a delay (Brand Studio 300 ms after boot), and on a slow machine boot itself takes a second or two, so checking
 * only "is it there right now" misses it; it then pops up over the theme button and the click times out.
 */
const dismissLater =
  (button, dialog, appear = 5000) =>
  async (page) => {
    const btn = page.locator(button).first();
    if (
      !(await btn.waitFor({ state: 'visible', timeout: appear }).then(
        () => true,
        () => false
      ))
    )
      return;
    await btn.click();
    if (dialog) await page.waitForSelector(dialog, { state: 'detached', timeout: 5000 }).catch(() => {});
  };

const visible = (sel) => async (page) => {
  const el = page.locator(sel).first();
  if (await el.isVisible().catch(() => false)) await el.click();
};

/** 各模块怎么进到主界面、主题控件在哪 / how to reach each module's main UI and where its theme control is */
const MODULES = [
  {
    dir: 'property-office-desk',
    cycle: '.theme-btn',
    prepare: async (page) => {
      await page.waitForSelector('.modal-wizard', { timeout: 5000 }).catch(() => {});
      if (
        !(await page
          .locator('.modal-wizard')
          .isVisible()
          .catch(() => false))
      )
        return;
      await page.click('[data-preset="mall-security"]');
      await page.click('[data-role="next"]');
      await page.fill('input[name="orgName"]', '示例广场');
      await page.fill('input[name="deptName"]', '安全部');
      for (let i = 0; i < 6 && !(await page.locator('[data-role="finish"]').isVisible()); i++)
        await page.click('[data-role="next"]');
      await page.click('[data-role="finish"]');
      await page.waitForSelector('.modal-wizard', { state: 'detached' });
    }
  },
  { dir: 'ai-chat-workbench', cycle: '#theme-btn' },
  { dir: 'shift-scheduler', cycle: '#btn-theme' },
  {
    dir: 'patrol-pwa',
    settings: { hash: '#/settings', option: (v) => `[data-action="settings:theme"][data-value="${v}"]` }
  },
  {
    dir: 'knowledge-base',
    cycle: '#themeBtn',
    // 首次打开是欢迎页；手机上主题按钮在侧栏抽屉里 / first run shows a welcome view; on phones the button is in the drawer
    prepare: async (page) => {
      if (page.viewportSize().width >= 760) return; // 桌面上侧栏一直在 / the sidebar is always there on desktop
      // 慢机器上首页渲染得晚：先等欢迎页或笔记页出现 / on slow machines the first view renders late: wait for either
      await page
        .waitForSelector('#welcomeView [data-action="load-demo"]:visible, #noteView:not([hidden])', { timeout: 8000 })
        .catch(() => {});
      await visible('#welcomeView [data-action="load-demo"]')(page);
      await page.waitForSelector('#noteView:not([hidden])', { timeout: 8000 }).catch(() => {});
    },
    reveal: ['#noteView [data-action="back-to-list"]', '#listPane [data-action="open-drawer"]']
  }, // 手机上主题按钮在侧栏抽屉里 / on phones it lives in the drawer
  {
    dir: 'brand-studio',
    cycle: '#themeBtn',
    // 引导在启动结束后 300ms 才弹出，和模块自己的端到端测试一样等它 / the tour opens 300 ms after boot; wait for it like the module's own e2e
    prepare: dismissLater('[data-dialog="welcome"] [data-action="welcome-skip"]', '[data-dialog="welcome"]')
  },
  {
    dir: 'mall-tycoon',
    cycle: '#themeBtn',
    // 每次打开都会弹欢迎框，有存档时点「继续」/ the welcome dialog shows on every load; continue the saved game
    afterReload: async (page) => {
      await page
        .waitForSelector('[data-dialog="welcome"] [data-action="welcome-continue"]', { timeout: 4000 })
        .catch(() => {});
      await visible('[data-dialog="welcome"] [data-action="welcome-continue"]')(page);
      await page.waitForSelector('[data-dialog="welcome"]', { state: 'detached', timeout: 4000 }).catch(() => {});
    },
    prepare: async (page) => {
      await page.waitForSelector('[data-dialog="welcome"]', { timeout: 5000 }).catch(() => {});
      if (
        !(await page
          .locator('[data-dialog="welcome"]')
          .isVisible()
          .catch(() => false))
      )
        return;
      await page.click('[data-dialog="welcome"] [data-action="new-game"]');
      await page.waitForSelector('[data-dialog="newgame"]');
      await page.click('[data-dialog="newgame"] [data-action="ng-start"]');
      await page.waitForSelector('[data-dialog="newgame"]', { state: 'detached' });
      // 新手引导会盖住顶栏 / the tour covers the top bar
      await page.waitForSelector('[data-dialog="tour"] [data-action="tour-skip"]', { timeout: 4000 }).catch(() => {});
      await visible('[data-dialog="tour"] [data-action="tour-skip"]')(page);
    }
  }
];

const VIEWPORTS = [
  { label: '桌面 desktop', viewport: { width: 1280, height: 800 } },
  { label: '手机 phone', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
];

async function isDark(page) {
  await page.waitForTimeout(120); // 过渡动画 / transitions
  return page.evaluate(() => {
    const pick = (el) => getComputedStyle(el).backgroundColor;
    let c = pick(document.body);
    if (/rgba\(0, 0, 0, 0\)|transparent/.test(c)) c = pick(document.documentElement);
    const [r, g, b] = (c.match(/[\d.]+/g) || [255, 255, 255]).map(Number);
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.4;
  });
}

/** 当前是哪一档：分别模拟系统深色、浅色看页面 / which setting is active: look at the page under OS dark, then OS light */
async function mode(page) {
  await page.emulateMedia({ colorScheme: 'dark' });
  const underDark = await isDark(page);
  await page.emulateMedia({ colorScheme: 'light' });
  const underLight = await isDark(page);
  if (underDark && !underLight) return 'system';
  if (!underDark && !underLight) return 'light';
  if (underDark && underLight) return 'dark';
  return 'inverted';
}

// ACCEPT_CPU_THROTTLE=8：把页面的 CPU 放慢 8 倍，模拟慢机器，用来复现和防回退时序问题（Chromium 的 CDP 节流）
// ACCEPT_CPU_THROTTLE=8 slows the page's CPU 8x to simulate a slow machine, for reproducing timing races (Chromium CDP throttling)
const THROTTLE = Number(process.env.ACCEPT_CPU_THROTTLE || 0);

async function openFresh(browser, base, mod, vp) {
  const ctx = await browser.newContext({ ...vp, colorScheme: 'dark', locale: 'zh-CN' });
  const page = await ctx.newPage();
  if (THROTTLE > 1) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message || e)));
  await page.goto(`${base}/${mod.dir}/index.html`);
  await page.waitForLoadState('networkidle').catch(() => {});
  if (mod.prepare) await mod.prepare(page);
  return { ctx, page, errors };
}

async function themeButton(page, mod) {
  const btn = page.locator(mod.cycle).first();
  // 手机上按钮可能收在抽屉里：依次点开路径上的按钮 / on phones the button may sit in a drawer: open the path step by step
  for (const sel of [].concat(mod.reveal || [])) {
    if (await btn.isVisible().catch(() => false)) break;
    const step = page.locator(sel).first();
    if (await step.isVisible().catch(() => false)) await step.click();
    await btn.waitFor({ state: 'visible', timeout: 1500 }).catch(() => {});
  }
  return btn;
}

async function setTo(page, mod, want) {
  if (mod.settings) {
    if (!page.url().endsWith(mod.settings.hash)) {
      await page.evaluate((h) => (location.hash = h), mod.settings.hash);
      await page.waitForTimeout(300);
    }
    const opt = page.locator(mod.settings.option(want)).first();
    await opt.scrollIntoViewIfNeeded();
    await opt.click();
    return mode(page);
  }
  let m = await mode(page);
  for (let i = 0; i < 3 && m !== want; i++) {
    await (await themeButton(page, mod)).click();
    m = await mode(page);
  }
  return m;
}

async function checkModule(browser, base, mod, vp) {
  const problems = [];
  const { ctx, page, errors } = await openFresh(browser, base, mod, vp);
  try {
    // 1. 默认跟随系统 / default is system
    const first = await mode(page);
    if (first !== 'system') problems.push(`默认不是跟随系统（是 ${first}）/ default is ${first}, not system`);

    // 2. 控件在这个宽度下看得见 / the control is visible at this width
    if (mod.cycle) {
      const btn = await themeButton(page, mod);
      if (!(await btn.isVisible().catch(() => false))) {
        problems.push(`主题按钮 ${mod.cycle} 在这个宽度下看不见 / theme control not visible at this width`);
        return problems;
      }
      // 3. 按钮依次点三下能走遍三档并回到起点 / three presses cycle through all three and back
      const seen = [];
      for (let i = 0; i < 3; i++) {
        await (await themeButton(page, mod)).click();
        seen.push(await mode(page));
      }
      const all = new Set(seen);
      if (!(all.has('light') && all.has('dark') && seen[2] === 'system'))
        problems.push(
          `按钮点三下的结果是 ${seen.join(' → ')}，应该走遍浅色、深色并回到跟随系统 / three presses gave ${seen.join(' → ')}`
        );
    }

    // 4. 每一档都保存在本机，刷新后还在 / each setting survives a reload
    for (const want of ['light', 'dark', 'system']) {
      const got = await setTo(page, mod, want);
      if (got !== want) {
        problems.push(`切不到「${want}」（停在 ${got}）/ cannot switch to ${want} (got ${got})`);
        continue;
      }
      await page.reload();
      await page.waitForLoadState('networkidle').catch(() => {});
      if (mod.afterReload) await mod.afterReload(page);
      const after = await mode(page);
      if (after !== want) problems.push(`「${want}」刷新后变成了 ${after} / ${want} became ${after} after reload`);
    }
    if (errors.length) problems.push(`页面报错 / page errors: ${errors.slice(0, 3).join(' | ')}`);
  } finally {
    await ctx.close();
  }
  return problems;
}

async function main() {
  const onlyArg = process.argv.indexOf('--only');
  const only = onlyArg > 0 ? process.argv[onlyArg + 1].split(',') : null;
  const mods = MODULES.filter((m) => !only || only.includes(m.dir)).filter((m) =>
    fs.existsSync(path.join(ROOT, m.dir, 'index.html'))
  );
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await launch();
  let failed = 0;
  try {
    for (const mod of mods) {
      for (const vp of VIEWPORTS) {
        const { label, ...opts } = vp;
        let problems;
        try {
          problems = await checkModule(browser, base, mod, opts);
        } catch (e) {
          const lines = String(e.message || e).split('\n');
          const why = lines
            .filter((l) => /waiting for|intercepts pointer/.test(l))
            .slice(-2)
            .map((l) => l.trim());
          problems = [`出错 / error: ${[lines[0]].concat(why).join(' · ')}`];
        }
        if (problems.length) failed++;
        console.log(
          `${problems.length ? '✗' : '✓'} ${mod.dir} · ${label}${problems.length ? '\n    ' + problems.join('\n    ') : ''}`
        );
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  const total = mods.length * VIEWPORTS.length;
  console.log(`\n主题检查 / theme check: ${total - failed}/${total} 通过 passed`);
  process.exit(failed ? 1 : 0);
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { MODULES, VIEWPORTS, serve, openFresh };
