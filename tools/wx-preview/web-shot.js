#!/usr/bin/env node
'use strict';
/**
 * 网页截图（给双击打开的网页模块用）：
 *   node tools/wx-preview/web-shot.js <index.html[#/路由] 或 URL> --out shot.png [--width 390] [--height 844]
 *        [--theme light|dark] [--locale zh-CN|en-US] [--scale 1] [--full] [--wait 800] [--scroll 像素或选择器] [--eval "JS 表达式"] [--click 选择器]
 *
 * --locale 是浏览器语言（navigator.language），跟随浏览器语言的页面会显示对应语言，默认 zh-CN。
 *
 * --scroll 写选择器（例如 "#lists"）时把那个元素滚到顶部（遵守 scroll-margin-top），页面内容变长变短也不用改数字。
 *
 * 本地文件用 file:// 打开，和用户双击的效果一致；--theme 同时设置系统配色并写 localStorage 的 dl-theme。
 * 控制台错误会打印出来，有错误时退出码 2（截图照常保存）。
 */
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { launch } = require('./lib/browser');

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
}

async function shoot(target, opts) {
  const o = Object.assign({ width: 390, height: 844, theme: 'light', scale: 1, full: false, wait: 800 }, opts);
  // 本地文件可以带 #/路由（单页应用常用），# 后面的部分不能被当成文件名编码
  let url = target;
  if (!/^https?:|^file:/.test(target)) {
    const hash = target.indexOf('#');
    const file = hash >= 0 ? target.slice(0, hash) : target;
    url = pathToFileURL(path.resolve(file)).href + (hash >= 0 ? target.slice(hash) : '');
  }
  const browser = await launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({
      viewport: { width: +o.width, height: +o.height },
      deviceScaleFactor: +o.scale,
      colorScheme: o.theme === 'dark' ? 'dark' : 'light',
      locale: o.locale || 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      reducedMotion: o.motion ? 'no-preference' : 'reduce'
    });
    await ctx.addInitScript((theme) => {
      try {
        localStorage.setItem('dl-theme', theme);
      } catch (e) {
        /* file:// 下可能不可用 */
      }
    }, o.theme);
    const page = await ctx.newPage();
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(url);
    await page.waitForTimeout(+o.wait);
    if (o.click) {
      for (const sel of String(o.click).split('|')) {
        await page.click(sel);
        await page.waitForTimeout(400);
      }
    }
    if (o.scroll) {
      const found = await page.evaluate((v) => {
        if (/^\d+$/.test(v)) {
          window.scrollTo(0, +v);
          return true;
        }
        const el = document.querySelector(v);
        if (el) el.scrollIntoView({ block: 'start' });
        return !!el;
      }, String(o.scroll));
      if (!found) errors.push('--scroll 找不到元素：' + o.scroll);
      await page.waitForTimeout(300);
    }
    if (o.eval) {
      await page.evaluate(String(o.eval));
      await page.waitForTimeout(400);
    }
    fs.mkdirSync(path.dirname(path.resolve(o.out)), { recursive: true });
    await page.screenshot({ path: o.out, fullPage: !!o.full });
    await ctx.close();
  } finally {
    await browser.close();
  }
  return errors;
}

if (require.main === module) {
  const target = process.argv[2];
  if (!target || target.startsWith('--')) {
    console.error(
      '用法 / Usage: node tools/wx-preview/web-shot.js <index.html 或 URL> --out shot.png [--width 390 --height 844 --theme dark --locale en-US --scroll #id --full]'
    );
    process.exit(1);
  }
  const opts = {
    out: arg('out', 'shot.png'),
    width: arg('width', 390),
    height: arg('height', 844),
    theme: arg('theme', 'light'),
    scale: arg('scale', 1),
    full: !!arg('full', false),
    wait: arg('wait', 800),
    eval: arg('eval', ''),
    click: arg('click', ''),
    scroll: arg('scroll', 0),
    motion: !!arg('motion', false),
    locale: arg('locale', 'zh-CN')
  };
  shoot(target, opts).then(
    (errors) => {
      console.log(`✓ ${opts.out}`);
      if (errors.length) {
        console.log('控制台错误 / console errors:\n  ' + errors.join('\n  '));
        process.exitCode = 2;
      }
    },
    (e) => {
      console.error(e);
      process.exitCode = 1;
    }
  );
}

module.exports = { shoot };
