#!/usr/bin/env node
'use strict';
/**
 * 无假按钮巡检：node tools/wx-preview/audit.js <小程序根目录> [--pages a,b] [--query 页面=查询串] [--out 报告.md] [--json]
 *
 * 逐页打开，找出所有绑定了 tap / longpress 的元素（含自定义组件内部），每次重新加载页面后点一个，
 * 看点完之后有没有「看得见的效果」：setData、跳转、toast / 弹窗 / 菜单、剪贴板、存储、振动、开放能力等。
 *   ✓ 有效果     处理函数执行了，并产生了上面任意一种效果
 *   ⚠ 无效果     处理函数执行了，但什么都没发生（多半是假按钮，或者效果依赖真机能力）
 *   ✗ 缺方法     绑定的方法不存在
 *   ✗ 报错       处理函数抛出了异常
 * 另外检查页面文字里有没有「敬请期待」「开发中」这类占位入口。
 *
 * --notes：把一份人工确认说明（⚠ 项为什么没问题、弹层里没点到的元素怎么验证的）附在报告末尾，重新生成时不会丢。
 * 需要 playwright-core 和 Chromium（见 README）；退出码：有 ✗ 时为 1。
 */
const fs = require('fs');
const path = require('path');
const { start } = require('./serve');
const { launch } = require('./lib/browser');

const PLACEHOLDER_RE = /敬请期待|开发中|即将上线|coming soon|todo/i;
const EFFECT_TYPES = new Set([
  'setData',
  'navigate',
  'navigateBack',
  'switchTab',
  'toast',
  'modal',
  'actionSheet',
  'picker',
  'clipboard',
  'storage',
  'vibrate',
  'previewImage',
  'saveImage',
  'openType',
  'phoneCall',
  'navigateToMiniProgram',
  'request',
  'capsule',
  'pageScrollTo'
]);

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
}

// 在浏览器里执行：列出当前页面所有绑定了点击的元素（穿透组件 shadow root）
const LIST_TARGETS = () => {
  const top = window.__wxPreview.topPage();
  if (!top) return [];
  const out = [];
  const visit = (root, depth) => {
    for (const el of root.querySelectorAll('*')) {
      const evs = el.__wxEvents || [];
      // 绑定值为空串（例如 bindtap="{{可点 ? 'onTap' : ''}}" 不可点时）不算可点击
      const taps = evs.filter((e) => (e[0] === 'tap' || e[0] === 'longpress' || e[0] === 'longtap') && e[1]);
      if (taps.length) {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
        const owner = el.__wxEventOwner ? el.__wxEventOwner.def.path : '';
        const text = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24);
        out.push({
          tag: el.tagName.toLowerCase().replace(/^wx-/, ''),
          cls: String(el.getAttribute('class') || '')
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 3)
            .join('.'),
          text,
          owner,
          handlers: taps.map((e) => e[0] + ':' + e[1]).join(', '),
          event: taps[0][0],
          visible
        });
      }
      if (el.shadowRoot) visit(el.shadowRoot, depth + 1);
    }
  };
  visit(top.dom.shadow, 0);
  return out;
};

// 在浏览器里执行：点第 index 个目标，返回目标是否找到
const CLICK_TARGET = ([index, event]) => {
  const top = window.__wxPreview.topPage();
  const list = [];
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      const evs = el.__wxEvents || [];
      if (evs.some((e) => (e[0] === 'tap' || e[0] === 'longpress' || e[0] === 'longtap') && e[1])) list.push(el);
      if (el.shadowRoot) visit(el.shadowRoot);
    }
  };
  visit(top.dom.shadow);
  const el = list[index];
  if (!el) return false;
  window.__wxPreview.clearEffects();
  window.__wxAuditErrors = window.__wxPreview.errors().length;
  if (event === 'tap') el.click();
  else el.dispatchEvent(new CustomEvent('wx-' + event, { bubbles: true, composed: true, detail: { detail: {} } }));
  return true;
};

const COLLECT = () => ({
  effects: window.__wxPreview.effects(),
  errors: window.__wxPreview.errors().slice(window.__wxAuditErrors || 0)
});

function classify(effects, errors) {
  if (errors.length) return { status: 'error', note: errors[0].split('\n')[0].slice(0, 120) };
  const missing = effects.find((e) => e.type === 'missingHandler');
  if (missing) return { status: 'missing', note: `${missing.info.handler} 不存在 / does not exist` };
  const visible = effects.filter((e) => EFFECT_TYPES.has(e.type));
  if (visible.length) {
    const kinds = Array.from(new Set(visible.map((e) => (e.type === 'setData' ? 'setData' : e.type))));
    return { status: 'ok', note: kinds.join(', ') };
  }
  const ran = effects.some((e) => e.type === 'handler' || e.type === 'triggerEvent');
  return {
    status: ran ? 'noop' : 'unhandled',
    note: ran
      ? '处理函数执行了，但没有可见效果 / handler ran, no visible effect'
      : '点击没有触发任何处理函数 / tap triggered no handler'
  };
}

async function auditPage(browser, port, route, query) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai'
  });
  const page = await ctx.newPage();
  const url = () => {
    const qs = new URLSearchParams({ page: route, shot: '1', fresh: '1' });
    if (query) qs.set('q', query);
    return `http://127.0.0.1:${port}/?${qs}`;
  };
  const load = async () => {
    await page.goto(url());
    await page.waitForFunction(() => window.__wx && window.__wx.booted, null, { timeout: 15000 });
    await page.waitForTimeout(700);
  };
  await load();
  const targets = await page.evaluate(LIST_TARGETS);
  const text = await page.evaluate(() => {
    const top = window.__wxPreview.topPage();
    return top ? top.dom.shadow.textContent || '' : '';
  });
  const placeholder = PLACEHOLDER_RE.exec(text);
  const results = [];
  for (let i = 0; i < targets.length; i += 1) {
    const t = targets[i];
    if (!t.visible) {
      results.push(
        Object.assign({}, t, {
          status: 'hidden',
          note: '当前不可见（条件渲染或在弹层里），未点击 / not visible (conditional or in an overlay), not clicked'
        })
      );
      continue;
    }
    if (i > 0) await load();
    const found = await page.evaluate(CLICK_TARGET, [i, t.event]);
    if (!found) {
      results.push(Object.assign({}, t, { status: 'hidden', note: '重新加载后找不到该元素 / not found after reload' }));
      continue;
    }
    await page.waitForTimeout(t.event === 'tap' ? 450 : 600);
    const { effects, errors } = await page.evaluate(COLLECT);
    results.push(Object.assign({}, t, classify(effects, errors)));
  }
  await ctx.close();
  return { route, results, placeholder: placeholder ? placeholder[0] : '' };
}

const MARK = { ok: '✓', noop: '⚠', unhandled: '⚠', missing: '✗', error: '✗', hidden: '·' };

function toMarkdown(report) {
  let md = '# 无假按钮巡检报告 / Dead-button audit\n\n';
  md += `由 \`tools/wx-preview/audit.js\` 自动生成：逐个点击页面上绑定了 tap / longpress 的元素，记录有没有可见效果。\n`;
  md +=
    'Generated by `tools/wx-preview/audit.js`: every element bound to tap / longpress is clicked once and checked for a visible effect.\n\n';
  md +=
    '✓ 有效果 effect　⚠ 没有可见效果，需要人工确认 no visible effect, check by hand　✗ 缺方法或报错 missing handler or error　· 当前不可见，未点击 not visible, not clicked\n\n';
  let total = 0;
  const count = { ok: 0, noop: 0, unhandled: 0, missing: 0, error: 0, hidden: 0 };
  for (const p of report) {
    md += `## ${p.route}\n\n`;
    if (p.placeholder) md += `> ⚠ 页面文字里有占位词「${p.placeholder}」/ placeholder text on the page\n\n`;
    if (!p.results.length) {
      md += '没有可点击的元素。No tappable elements.\n\n';
      continue;
    }
    md += '| # | 元素 Element | 文字 Text | 绑定 Binding | 结果 Result | 说明 Note |\n|---|---|---|---|---|---|\n';
    p.results.forEach((r, i) => {
      total += 1;
      count[r.status] += 1;
      const el = `${r.tag}${r.cls ? '.' + r.cls : ''}`.replace(/\|/g, '\\|');
      md += `| ${i + 1} | \`${el}\` | ${(r.text || '').replace(/\|/g, '\\|')} | \`${r.handlers}\` | ${MARK[r.status]} | ${(r.note || '').replace(/\|/g, '\\|')} |\n`;
    });
    md += '\n';
  }
  md += `## 汇总 / Summary\n\n共 ${total} 个可点击元素：有效果 ${count.ok}，没有可见效果 ${count.noop + count.unhandled}，缺方法 ${count.missing}，报错 ${count.error}，未点击 ${count.hidden}。\n\n`;
  md += `${total} tappable elements: ${count.ok} with an effect, ${count.noop + count.unhandled} without a visible effect, ${count.missing} missing handlers, ${count.error} errors, ${count.hidden} not clicked.\n`;
  return { md, count, total };
}

async function main() {
  const root = process.argv[2];
  if (!root || root.startsWith('--') || !fs.existsSync(path.join(root, 'app.json'))) {
    console.error(
      '用法 / Usage: node tools/wx-preview/audit.js <小程序根目录 mini-program-root> [--pages a,b] [--query page=query] [--out report.md] [--notes notes.md] [--json]'
    );
    process.exitCode = 2;
    return;
  }
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  let pages = app.pages.slice();
  for (const sp of app.subPackages || app.subpackages || [])
    for (const p of sp.pages || []) pages.push(sp.root.replace(/\/$/, '') + '/' + p);
  const only = arg('pages', '');
  if (only && only !== true) pages = pages.filter((p) => only.split(',').includes(p));
  const queries = {};
  const qi = process.argv.indexOf('--query');
  if (qi >= 0) {
    for (const pair of String(process.argv[qi + 1] || '').split(';')) {
      const at = pair.indexOf('=');
      if (at > 0) queries[pair.slice(0, at)] = pair.slice(at + 1);
    }
  }
  const server = await start(root, 0);
  const port = server.address().port;
  // 浏览器启动失败（没装 Chromium 等）时也要关掉预览服务，否则它让进程一直挂着、CI 卡到超时
  // If the browser fails to launch, close the preview server too; otherwise it keeps the process alive.
  let browser;
  try {
    browser = await launch();
  } catch (e) {
    server.close();
    throw e;
  }
  const report = [];
  try {
    for (const route of pages) {
      process.stdout.write(`巡检 audit ${route} … `);
      const r = await auditPage(browser, port, route, queries[route]);
      report.push(r);
      const bad = r.results.filter((x) => x.status === 'missing' || x.status === 'error').length;
      const warn = r.results.filter((x) => x.status === 'noop' || x.status === 'unhandled').length;
      console.log(
        `${r.results.length} 个元素 elements，✗ ${bad}，⚠ ${warn}${r.placeholder ? '，有占位词 placeholder text' : ''}`
      );
    }
  } finally {
    await browser.close();
    server.close();
  }
  const built = toMarkdown(report);
  let md = built.md;
  const { count } = built;
  const notes = arg('notes', '');
  if (notes && notes !== true) md += '\n' + fs.readFileSync(notes, 'utf8');
  const out = arg('out', '');
  if (out && out !== true) {
    fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
    fs.writeFileSync(out, md);
    console.log('报告 / report: ' + out);
  }
  if (arg('json', false) === true) console.log(JSON.stringify(report, null, 2));
  if (count.missing || count.error) process.exitCode = 1;
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
}

module.exports = { classify, toMarkdown };
