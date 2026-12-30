#!/usr/bin/env node
'use strict';
/**
 * 浏览器冒烟测试（不进默认的 npm test，见 docs/CONVENTIONS.md §8）：npm run test:e2e
 *
 *   1. 网页组件展示页：以 file:// 打开（和双击一致），在 1280 与 360 宽下点遍所有可用按钮（图标格子抽前 6 个），
 *      每次点击后关掉弹出的对话框 / 面板；断言页面没有报错、没有横向溢出、按钮点了都有反应（toast、对话框、面板或状态变化）。
 *   2. 示例小程序：用 tools/wx-preview/audit.js 巡检全部页面，断言没有缺方法和报错。
 *
 * 依赖 tools/wx-preview 的 playwright-core（cd tools/wx-preview && npm install），浏览器路径可用 WXP_CHROMIUM 指定。
 */
const path = require('path');
const { pathToFileURL } = require('url');
const { spawnSync } = require('child_process');

const DS = path.resolve(__dirname, '..');
const TOOLS = path.join(DS, '..', 'tools', 'wx-preview');

async function galleryCheck(width, height) {
  const { launch } = require(path.join(TOOLS, 'lib', 'browser'));
  const browser = await launch();
  const problems = [];
  try {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: 'zh-CN' });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(pathToFileURL(path.join(DS, 'gallery', 'index.html')).href);
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    if (overflow > 1) problems.push(`${width}px 宽有横向溢出 ${overflow}px`);
    const count = await page.evaluate(() => {
      // 图标格子 200 多个、行为都一样（复制代码），抽前 6 个点，其余跳过
      const icons = Array.from(document.querySelectorAll('#icon-grid .g-icon'));
      const skip = new Set(icons.slice(6));
      window.__dlButtons = Array.from(document.querySelectorAll('main button:not([disabled]), main a.dl-card')).filter(
        (b) => !skip.has(b)
      );
      return window.__dlButtons.length;
    });
    let silent = 0;
    for (let i = 0; i < count; i += 1) {
      const before = await page.evaluate(() => ({
        toasts: document.querySelectorAll('.dl-toast').length,
        dialogs: document.querySelectorAll('dialog[open]').length,
        html: document.querySelector('main').innerHTML.length,
        theme: document.documentElement.getAttribute('data-theme'),
        lang: document.documentElement.lang
      }));
      const label = await page.evaluate((idx) => {
        const el = window.__dlButtons[idx];
        if (!el || !el.isConnected) return null;
        el.scrollIntoView({ block: 'center' });
        el.click();
        return (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20);
      }, i);
      if (label === null) continue;
      await page.waitForTimeout(250);
      const after = await page.evaluate(() => ({
        toasts: document.querySelectorAll('.dl-toast').length,
        dialogs: document.querySelectorAll('dialog[open]').length,
        busy: document.querySelectorAll('[aria-busy="true"]').length,
        html: document.querySelector('main').innerHTML.length,
        theme: document.documentElement.getAttribute('data-theme'),
        lang: document.documentElement.lang
      }));
      const reacted =
        after.toasts > before.toasts ||
        after.dialogs > before.dialogs ||
        after.busy > 0 ||
        after.html !== before.html ||
        after.theme !== before.theme ||
        after.lang !== before.lang;
      if (!reacted) {
        silent += 1;
        problems.push(`${width}px：按钮「${label}」点了没有反应`);
      }
      // 关掉打开的对话框 / 面板，等 busy 结束
      await page.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
      await page.waitForTimeout(after.busy ? 1300 : 50);
    }
    if (errors.length) problems.push(...errors.map((e) => `${width}px 控制台错误：${e}`));
    console.log(
      `展示页 ${width}px：点了 ${count} 个按钮，${silent} 个没有反应，${errors.length} 个错误 / gallery ${width}px: ${count} buttons clicked, ${silent} without a reaction, ${errors.length} errors`
    );
    await ctx.close();
  } finally {
    await browser.close();
  }
  return problems;
}

function auditMiniProgram() {
  const r = spawnSync(
    process.execPath,
    [path.join(TOOLS, 'audit.js'), path.join(DS, 'miniprogram'), '--query', 'pages/detail/index=key=patrol'],
    {
      encoding: 'utf8'
    }
  );
  process.stdout.write(r.stdout);
  if (r.status !== 0) return ['示例小程序巡检失败：\n' + r.stderr];
  return [];
}

async function main() {
  try {
    require.resolve('playwright-core', { paths: [TOOLS] });
  } catch (e) {
    console.error('缺少 playwright-core / playwright-core is missing: cd tools/wx-preview && npm install');
    return 2;
  }
  const problems = [];
  problems.push(...(await galleryCheck(1280, 900)));
  problems.push(...(await galleryCheck(360, 740)));
  problems.push(...auditMiniProgram());
  if (problems.length) {
    console.error('\n✗ 发现问题 / problems found:\n  ' + problems.join('\n  '));
    return 1;
  }
  console.log('\n✓ 浏览器冒烟测试通过 / browser smoke test passed');
  return 0;
}

main().then(
  (code) => (process.exitCode = code),
  (e) => {
    console.error(e);
    process.exitCode = 1;
  }
);
