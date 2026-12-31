#!/usr/bin/env node
'use strict';
/**
 * 首屏点击与适配检查 / First-screen click and layout check
 *   node tools/accept/ux-audit.js [--only=a,b]      （一键验收 scripts/accept.sh 会自动调用 / run by scripts/accept.sh）
 *
 * 从「新人第一次打开」的角度检查 7 个网页工具，只读、不改仓库里的任何文件：
 *   - 桌面 1280×800、平板 768×1024、手机 390×844 各打开一次：没有页面报错和控制台错误；平板和手机没有横向溢出
 *   - 首屏每个能点到的按钮、链接、标签页，各在一个全新的浏览器环境里点一次，必须有可见效果
 *     （DOM 变化、跳转、弹窗、下载、选文件）；指向当前页面的导航项除外
 * 浏览器：PLAYWRIGHT_CORE_PATH → tools/wx-preview/node_modules/playwright-core → playwright-core；WXP_CHROMIUM 指定可执行文件。
 * 报告 .cache/accept/ux-report.md，截图 .cache/accept/shots/。退出码：通过 0，有问题 1，没有浏览器 2。
 */
const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT = path.resolve(__dirname, '..', '..');
const CACHE = path.join(ROOT, '.cache', 'accept');
const SHOTS = path.join(CACHE, 'shots');
const WEB = [
  'property-office-desk',
  'shift-scheduler',
  'brand-studio',
  'ai-chat-workbench',
  'patrol-pwa',
  'knowledge-base',
  'mall-tycoon'
];
// 断点参考常见的交付检查清单：手机 390、平板 768、桌面 1280 / breakpoints: phone, tablet, desktop
const VIEWPORTS = {
  desktop: { width: 1280, height: 800 },
  tablet: { width: 768, height: 1024, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  mobile: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }
};

const args = process.argv.slice(2);
const onlyArg = args.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.slice(7).split(',').filter(Boolean) : null;
const want = (m) => !ONLY || ONLY.includes(m);

const say = (zh, en) => console.log(en ? `${zh} / ${en}` : zh);

// ---------- 1. 浏览器 ----------
function findPlaywright() {
  const tries = [
    process.env.PLAYWRIGHT_CORE_PATH,
    path.join(ROOT, 'tools', 'wx-preview', 'node_modules', 'playwright-core'),
    'playwright-core',
    'playwright'
  ];
  for (const t of tries) {
    if (!t) continue;
    try {
      return require(require.resolve(t, { paths: [ROOT] }));
    } catch (e) {
      /* 继续找 */
    }
  }
  return null;
}

// ---------- 静态服务器 ----------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8'
};

function serveStatic(root, port, extra) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (extra && extra(req, res, p)) return;
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(root + path.sep) || /[\\/]\.(git|cache)[\\/]|node_modules/.test(file)) {
      res.writeHead(403).end();
      return;
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404).end('not found');
        return;
      }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

// ---------- 2. 网页模块：打开、适配、首屏点击 ----------
const CLICKABLE =
  'button, [role="button"], [role="tab"], [role="menuitem"], a[href], summary, input[type="checkbox"], input[type="radio"], label[for], [data-action]';

async function collect(page) {
  return page.evaluate((sel) => {
    const out = [];
    document.querySelectorAll(sel).forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      if (
        r.width < 2 ||
        r.height < 2 ||
        cs.visibility === 'hidden' ||
        cs.display === 'none' ||
        el.disabled ||
        el.getAttribute('aria-disabled') === 'true'
      )
        return;
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r2 = el.getBoundingClientRect();
      const top = document.elementFromPoint(r2.left + r2.width / 2, r2.top + r2.height / 2);
      if (!top || (top !== el && !el.contains(top))) return; // 被弹窗或遮罩挡住：新人点不到
      const href = el.getAttribute('href');
      const label = (el.getAttribute('aria-label') || el.title || el.textContent || el.value || el.tagName)
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 40);
      // 指向当前页面的导航项（已选中的标签 / 当前路由）点了本来就不会变化，不算假按钮
      const current =
        el.getAttribute('aria-current') === 'page' ||
        el.getAttribute('aria-selected') === 'true' ||
        (!!href && href.startsWith('#') && el.href === location.href);
      out.push({
        i,
        tag: el.tagName.toLowerCase(),
        label,
        href,
        current,
        external: !!href && /^(https?:|mailto:)/.test(href) && !href.startsWith(location.origin)
      });
    });
    window.scrollTo(0, 0);
    return out;
  }, CLICKABLE);
}

async function openPage(browser, url, vp, onError) {
  const ctx = await browser.newContext(
    Object.assign(
      { viewport: { width: vp.width, height: vp.height }, acceptDownloads: true },
      vp.isMobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: vp.deviceScaleFactor } : {}
    )
  );
  await ctx.addInitScript(() => {
    window.__mut = 0;
    new MutationObserver((l) => (window.__mut += l.length)).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true
    });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => onError('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|ERR_FILE_NOT_FOUND.*\.map/.test(m.text())) onError('console: ' + m.text());
  });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  return { ctx, page };
}

async function auditWeb(browser, base, mod) {
  const res = { mod, errors: [], overflow: null, clicks: [], shots: [] };
  const url = `${base}/${mod}/index.html`;
  for (const [name, vp] of Object.entries(VIEWPORTS)) {
    const { ctx, page } = await openPage(browser, url, vp, (e) => res.errors.push(`[${name}] ${e}`));
    if (name !== 'desktop') {
      res.overflow = await page
        .evaluate(() => {
          const w = document.documentElement.clientWidth;
          const bad = [];
          document.querySelectorAll('body *').forEach((el) => {
            const r = el.getBoundingClientRect();
            if (r.width && r.right > w + 2 && getComputedStyle(el).position !== 'fixed') {
              let p = el.parentElement;
              let clipped = false;
              while (p && p !== document.body) {
                const o = getComputedStyle(p).overflowX;
                if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') {
                  clipped = true;
                  break;
                }
                p = p.parentElement;
              }
              if (!clipped)
                bad.push(
                  (el.id
                    ? '#' + el.id
                    : el.tagName.toLowerCase() +
                      (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : '')) +
                    ` right=${Math.round(r.right)}`
                );
            }
          });
          return { docWidth: document.documentElement.scrollWidth, viewport: w, elements: bad.slice(0, 5) };
        })
        .then((o) =>
          res.overflow && res.overflow.docWidth - res.overflow.viewport > o.docWidth - o.viewport
            ? res.overflow
            : Object.assign(o, { at: name })
        );
    }
    const shot = path.join(SHOTS, `${mod}-${name}.png`);
    await page.screenshot({ path: shot });
    res.shots.push(path.relative(CACHE, shot));
    await ctx.close();
  }
  // 首屏点击：每个元素都在全新的浏览器环境里点，互不影响
  const probe = await openPage(browser, url, VIEWPORTS.desktop, () => {});
  const items = await collect(probe.page);
  await probe.ctx.close();
  for (const it of items) {
    if (it.external || it.current) {
      res.clicks.push(Object.assign(it, { ok: true, effect: it.external ? 'external link' : 'current page' }));
      continue;
    }
    const errs = [];
    const { ctx, page } = await openPage(browser, url, VIEWPORTS.desktop, (e) => errs.push(e));
    let effect = null;
    page.on('dialog', (d) => {
      effect = effect || 'dialog';
      d.dismiss().catch(() => {});
    });
    page.on('download', () => (effect = effect || 'download'));
    page.on('filechooser', () => (effect = effect || 'file chooser'));
    ctx.on('page', () => (effect = effect || 'new tab'));
    const before = await page.evaluate(() => ({ url: location.href, mut: window.__mut }));
    try {
      await page.evaluate(
        ([sel, i]) => {
          const el = document.querySelectorAll(sel)[i];
          el.scrollIntoView({ block: 'center', inline: 'center' });
        },
        [CLICKABLE, it.i]
      );
      await page.waitForTimeout(150);
      const b = await page.evaluate(() => window.__mut);
      const h = (await page.$$(CLICKABLE))[it.i];
      await h.click({ timeout: 3000 });
      await page.waitForTimeout(600);
      const after = await page.evaluate(() => ({ url: location.href, mut: window.__mut }));
      if (!effect && after.url !== before.url) effect = 'navigation';
      if (!effect && after.mut > b) effect = 'DOM change';
    } catch (e) {
      errs.push('click failed: ' + e.message.split('\n')[0]);
    }
    await ctx.close();
    res.clicks.push(Object.assign(it, { ok: !!effect && !errs.length, effect, errors: errs }));
  }
  return res;
}

// ---------- 主流程 ----------
async function main() {
  fs.rmSync(SHOTS, { recursive: true, force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  const pw = findPlaywright();
  if (!pw) {
    say(
      '✗ 找不到 playwright-core（先运行 bash scripts/accept.sh 安装）',
      '✗ playwright-core missing (run bash scripts/accept.sh first)'
    );
    process.exit(2);
  }
  let browser;
  try {
    browser = await pw.chromium.launch(
      Object.assign(
        { headless: true, args: ['--no-sandbox'] },
        process.env.WXP_CHROMIUM ? { executablePath: process.env.WXP_CHROMIUM } : {}
      )
    );
  } catch (e) {
    say('✗ Chromium 启动失败：' + e.message.split('\n')[0], 'Chromium failed to start');
    process.exit(2);
  }
  const server = await serveStatic(ROOT, 0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const report = { web: [] };
  for (const mod of WEB.filter(want)) {
    process.stdout.write(`· ${mod} … `);
    const r = await auditWeb(browser, base, mod);
    report.web.push(r);
    const bad = r.clicks.filter((c) => !c.ok).length;
    const over = r.overflow.docWidth > r.overflow.viewport + 2;
    console.log(
      `${r.errors.length || over || bad ? '✗' : '✓'} 报错 errors ${r.errors.length} · 溢出 overflow ${over ? r.overflow.at : 'no'} · 首屏可点 clickable ${r.clicks.length}，无效果 no effect ${bad}`
    );
  }
  await browser.close();
  server.close();

  // ---------- 判定与报告 ----------
  const fails = [];
  const lines = [
    '# 首屏点击与适配 / First-screen clicks and layout',
    '',
    `时间 / time: ${new Date().toISOString()}`,
    '',
    '## 网页模块：打开、手机适配、首屏点击 / Web modules: open, phone layout, first-screen clicks',
    '',
    '| 模块 / Module | 报错 / Errors | 手机横向溢出 / Phone overflow | 首屏可点 / Clickable | 无效果 / No effect | 截图 / Shots |',
    '|---|---|---|---|---|---|'
  ];
  for (const r of report.web) {
    const over = r.overflow.docWidth > r.overflow.viewport + 2;
    const bad = r.clicks.filter((c) => !c.ok);
    if (r.errors.length) fails.push(`${r.mod}: ${r.errors.length} 个页面报错 / page errors`);
    if (over)
      fails.push(
        `${r.mod}: ${r.overflow.at} 宽度横向溢出 / horizontal overflow at ${r.overflow.at} width (${r.overflow.elements.join(', ')})`
      );
    if (bad.length)
      fails.push(
        `${r.mod}: ${bad.length} 个首屏可点元素没有效果 / clickable elements with no effect: ${bad.map((c) => c.label).join('、')}`
      );
    lines.push(
      `| ${r.mod} | ${r.errors.length} | ${over ? '✗ ' + r.overflow.docWidth + 'px' : '✓'} | ${r.clicks.length} | ${bad.length ? '✗ ' + bad.length : '✓ 0'} | ${r.shots.map((s) => `[${path.basename(s, '.png').split('-').pop()}](${s})`).join(' ')} |`
    );
  }
  for (const r of report.web) {
    if (!r.errors.length && r.clicks.every((c) => c.ok)) continue;
    lines.push('', `### ${r.mod}`);
    r.errors.slice(0, 10).forEach((e) => lines.push(`- ✗ ${e}`));
    r.clicks
      .filter((c) => !c.ok)
      .forEach((c) =>
        lines.push(
          `- ⚠ 「${c.label}」(${c.tag}) ${c.errors && c.errors.length ? c.errors.join('; ') : '没有可见效果 / no visible effect'}`
        )
      );
  }
  lines.push(
    '',
    '## 结论 / Verdict',
    '',
    fails.length ? fails.map((f) => `- ✗ ${f}`).join('\n') : '- ✓ 全部通过 / all passed',
    ''
  );
  fs.writeFileSync(path.join(CACHE, 'ux-report.md'), lines.join('\n'));
  fs.writeFileSync(path.join(CACHE, 'ux-report.json'), JSON.stringify(report, null, 2));
  console.log('');
  say(
    `报告：${path.relative(ROOT, path.join(CACHE, 'ux-report.md'))}，截图：${path.relative(ROOT, SHOTS)}/`,
    'report and screenshots written'
  );
  if (fails.length) {
    fails.forEach((f) => console.log('✗ ' + f));
    process.exit(1);
  }
  say('✓ 全部通过', 'all passed');
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
