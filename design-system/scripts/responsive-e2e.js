#!/usr/bin/env node
/**
 * 网页模块响应式与触摸检查 / Responsive and touch check for the web modules（决策 D-34）
 *
 * 手机 390×844（触摸）和电脑 1280×800 各打开一遍，进到主界面后检查：
 *   1. 页面没有横向溢出：文档宽度不超过窗口宽度（溢出会让整页左右晃）；
 *   2. 标签栏、导航这类横排容器，内容比容器宽时可以横向滑动（overflow-x 为 auto / scroll），不能被裁掉；
 *   3. 手机上每个可见的按钮、链接、标签的点按区域不小于 32×32 像素（太小的触摸目标很难点中）。
 * Opens each module on a 390×844 touch phone and a 1280×800 desktop and checks, on the main screen:
 *   1. no horizontal page overflow; 2. rows of tabs / navigation wider than their container can scroll sideways, not be clipped;
 *   3. on phones every visible button, link and tab has a tap area of at least 32×32 px.
 *
 * 用法 / Usage: npm --prefix design-system run test:responsive [-- --only patrol-pwa]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { MODULES, VIEWPORTS, serve, openFresh } = require('./theme-e2e.js');

const ROOT = path.resolve(__dirname, '..', '..');
const { launch } = require(path.join(ROOT, 'tools', 'wx-preview', 'lib', 'browser.js'));

const MIN_TAP = Number(process.env.MIN_TAP || 32);

function inspect({ minTap, isPhone }) {
  const out = { overflow: null, clipped: [], small: [] };
  const de = document.documentElement;
  if (de.scrollWidth > window.innerWidth + 1) out.overflow = `${de.scrollWidth}px > ${window.innerWidth}px`;
  const label = (el) => {
    const t = (el.getAttribute('aria-label') || el.textContent || el.title || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 24);
    return `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : ''}${t ? ' “' + t + '”' : ''}`;
  };
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return (
      r.width > 0 &&
      r.height > 0 &&
      cs.visibility !== 'hidden' &&
      cs.display !== 'none' &&
      r.bottom > 0 &&
      r.top < window.innerHeight * 3
    );
  };
  // 2. 容器比窗口宽的内容必须能横向滑动 / content wider than its box must scroll sideways
  for (const el of document.querySelectorAll(
    'nav, [role="tablist"], [class*="tabs"], [class*="seg"], [class*="topnav"], [class*="nav"]'
  )) {
    if (!shown(el)) continue;
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 2 && !/(auto|scroll)/.test(cs.overflowX) && /hidden|clip/.test(cs.overflowX))
      out.clipped.push(`${label(el)} (${el.scrollWidth}px in ${el.clientWidth}px)`);
  }
  // 3. 触摸目标 / touch targets
  if (isPhone) {
    const seen = new Set();
    for (const el of document.querySelectorAll(
      'button, a[href], [role="tab"], [role="button"], input[type="checkbox"], input[type="radio"], select'
    )) {
      if (!shown(el) || el.disabled) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= minTap && r.height >= minTap) continue;
      if (el.closest('label') && r.width >= 20 && r.height >= 20) continue; // 勾选框整行可点 / the label row is the target
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue; // 正文里的行内链接不算（WCAG 例外）/ inline links in running text are exempt
      const key = label(el);
      if (!seen.has(key)) {
        seen.add(key);
        out.small.push(`${key} ${Math.round(r.width)}×${Math.round(r.height)}`);
      }
    }
  }
  return out;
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
        const isPhone = !!opts.isMobile;
        let line;
        try {
          const { ctx, page } = await openFresh(browser, base, mod, opts);
          await page.waitForTimeout(400);
          const r = await page.evaluate(inspect, { minTap: MIN_TAP, isPhone });
          await ctx.close();
          const bad = [];
          if (r.overflow) bad.push(`页面横向溢出 page overflows sideways: ${r.overflow}`);
          if (r.clipped.length)
            bad.push(`横排容器被裁掉、不能滑动 clipped, not scrollable: ${r.clipped.slice(0, 3).join('; ')}`);
          if (r.small.length)
            bad.push(
              `触摸目标小于 ${MIN_TAP}px tap targets under ${MIN_TAP}px (${r.small.length}): ${r.small.slice(0, 4).join('; ')}`
            );
          line = bad;
        } catch (e) {
          line = [`出错 error: ${String(e.message || e).split('\n')[0]}`];
        }
        if (line.length) failed++;
        console.log(
          `${line.length ? '✗' : '✓'} ${mod.dir} · ${label}${line.length ? '\n    ' + line.join('\n    ') : ''}`
        );
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
  const total = mods.length * VIEWPORTS.length;
  console.log(`\n响应式检查 / responsive check: ${total - failed}/${total} 通过 passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
