#!/usr/bin/env node
/**
 * 批量截图：node tools/wx-preview/shoot.js [--config tools/wx-preview/shots.config.js] [--only 名称片段[,名称片段…]]
 *   --only 只截名称包含任一片段的截图，逗号分隔；一个都没匹配上时退出码 2（防止拼错名字却显示成功）。
 *
 * 配置文件导出 { root, out, device, scale, now, lang?, shots: [{ name, page, q?, themes?, lang?, storage?, actions?, full?, wait? }] }
 *   lang：模拟的微信语言（zh_CN / en），决定 wx.getAppBaseInfo().language 和原生弹窗、菜单的文字
 *   actions：截图前在页面里执行的步骤，例如 [{ tap: '.dl-tab:nth-child(2)' }, { wait: 300 }, { scroll: 400 }, { eval: '...' }]
 * 输出 PNG 到 out 目录，文件名 <name>-<theme>.png；同时把控制台错误汇总打印出来，有报错时退出码 1。
 */
const fs = require('fs');
const path = require('path');
const { start } = require('./serve');
const { launch } = require('./lib/browser');

const DEVICES = {
  iphone14: { width: 390, height: 844, dpr: 3 },
  iphonese: { width: 375, height: 667, dpr: 2 },
  iphone15promax: { width: 430, height: 932, dpr: 3 },
  android: { width: 393, height: 851, dpr: 2.75 },
  ipad: { width: 820, height: 1180, dpr: 2 }
};

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : def;
}

// 在预览器的 shadow DOM 里按选择器找元素（会穿透组件）
const FIND = `(sel) => {
  const walk = (root) => {
    const hit = root.querySelector(sel);
    if (hit) return hit;
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) { const r = walk(el.shadowRoot); if (r) return r; }
    return null;
  };
  const top = window.__wxPreview.topPage();
  return top ? walk(top.dom.shadow) : null;
}`;

async function runActions(page, actions) {
  for (const a of actions || []) {
    if (a.wait) await page.waitForTimeout(a.wait);
    if (a.tap) {
      const handle = await page.evaluateHandle(`(${FIND})(${JSON.stringify(a.tap)})`);
      const el = handle.asElement();
      if (!el) throw new Error('找不到元素 ' + a.tap);
      await el.click();
      await page.waitForTimeout(a.after || 350);
    }
    if (a.scroll !== undefined) {
      await page.evaluate((y) => {
        const top = window.__wxPreview.topPage();
        if (top) top.dom.scroller.scrollTop = y;
      }, a.scroll);
      await page.waitForTimeout(200);
    }
    if (a.eval) await page.evaluate(a.eval);
    if (a.navigate) {
      await page.evaluate((u) => window.wx.navigateTo({ url: u }), a.navigate);
      await page.waitForTimeout(a.after || 500);
    }
  }
}

/** --only 的取值拆成片段；名称包含任一片段就截 */
function matchOnly(only) {
  const parts = String(only || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return (name) => !parts.length || parts.some((p) => name.includes(p));
}

async function shootAll(config, only) {
  const wanted = matchOnly(only);
  if (!config.shots.some((s) => wanted(s.name))) {
    const err = new Error(
      `--only ${only} 没有匹配任何截图 / matched no screenshot. 可选 / available: ${config.shots.map((s) => s.name).join(', ')}`
    );
    err.code = 'NO_MATCH';
    throw err;
  }
  const root = path.resolve(config.root);
  const out = path.resolve(config.out);
  fs.mkdirSync(out, { recursive: true });
  const port = config.port || 5179;
  const server = await start(root, port);
  const browser = await launch();
  const results = [];
  try {
    for (const shot of config.shots) {
      if (!wanted(shot.name)) continue;
      const device = shot.device || config.device || 'iphone14';
      const d = DEVICES[device];
      for (const theme of shot.themes || config.themes || ['light', 'dark']) {
        const ctx = await browser.newContext({
          viewport: { width: d.width, height: d.height },
          deviceScaleFactor: config.scale || 2,
          colorScheme: theme,
          locale: 'zh-CN',
          timezoneId: 'Asia/Shanghai'
        });
        const page = await ctx.newPage();
        const errors = [];
        page.on('console', (m) => {
          if (m.type() === 'error' || (m.type() === 'warning' && /\[wx-preview\]/.test(m.text())))
            errors.push(m.text());
        });
        page.on('pageerror', (e) => errors.push(String(e)));
        const qs = new URLSearchParams({ page: shot.page, theme, device, shot: '1', fresh: '1' });
        if (shot.q) qs.set('q', shot.q);
        if (config.now) qs.set('now', config.now);
        if (shot.storage) qs.set('storage', JSON.stringify(shot.storage));
        if (shot.lang || config.lang) qs.set('lang', shot.lang || config.lang);
        await page.goto(`http://127.0.0.1:${port}/?${qs}`);
        await page.waitForFunction(() => window.__wx && window.__wx.booted, null, { timeout: 15000 });
        await page.waitForTimeout(shot.wait || config.wait || 900);
        try {
          await runActions(page, shot.actions);
        } catch (e) {
          errors.push('动作失败：' + e.message);
        }
        await page.waitForTimeout(250);
        const file = path.join(out, `${shot.name}-${theme}.png`);
        await page.screenshot({ path: file, fullPage: false });
        results.push({ file: path.relative(process.cwd(), file), errors });
        await ctx.close();
        console.log(
          `${errors.length ? '!' : '✓'} ${path.relative(process.cwd(), file)}${errors.length ? '\n   ' + errors.slice(0, 6).join('\n   ') : ''}`
        );
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  return results;
}

if (require.main === module) {
  const cfgPath = path.resolve(arg('config', path.join(__dirname, 'shots.config.js')));
  const config = require(cfgPath);
  if (arg('root')) config.root = arg('root');
  if (arg('out')) config.out = arg('out');
  shootAll(config, arg('only')).then(
    (results) => {
      // 有截图带了报错（页面异常、动作失败）时退出码 1，截图照常保存，方便对照
      const bad = results.filter((r) => r.errors.length).length;
      if (bad) {
        console.error(`✗ ${bad} 张截图有报错，见上面的 ! 行 / ${bad} screenshot(s) had errors, see the ! lines above`);
        process.exitCode = 1;
      }
    },
    (e) => {
      console.error(e.code === 'NO_MATCH' ? e.message : e);
      process.exit(e.code === 'NO_MATCH' ? 2 : 1);
    }
  );
}

module.exports = { shootAll, runActions, matchOnly, FIND, DEVICES };
