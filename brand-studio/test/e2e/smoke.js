#!/usr/bin/env node
'use strict';
/**
 * 品牌设计生成器 · 浏览器冒烟测试 / browser smoke test（npm run test:e2e）
 *
 * 用 Chromium 打开 index.html（file://），按真实用户的顺序走一遍：首次引导 → 新建项目 → 选模板 → 改文字 →
 * 拖动元素 → 从色卡取色 → 撤销 / 重做 → 生成色卡并检查对比度 → 导出 SVG / PNG / 图标 ZIP / 品牌包 ZIP →
 * 项目 JSON 导出再导入 → 未保存离开提醒 → 深色主题与英文界面 → 手机布局；全程不能有控制台错误或未捕获异常。
 * 下载的文件放在系统临时目录（不进仓库），逐个按格式检查：SVG 用严格 XML 解析器和浏览器 DOMParser 解析，
 * PNG 读签名与 IHDR 尺寸，ZIP 自己解析中央目录并校验 CRC32，再用 Python zipfile 的 testzip() 交叉检查。
 * 截图写到 docs/screenshots/（PNG，单张应小于 300 KB）。
 *
 * 查找 Playwright 的顺序：环境变量 PLAYWRIGHT_CORE_PATH → require('playwright-core') → require('playwright')；
 * 都找不到时打印安装说明并以退出码 0 跳过（本测试不进默认的 npm test）。
 * 可选环境变量：E2E_HEADFUL=1 显示浏览器窗口；E2E_NO_SCREENSHOTS=1 不写截图。
 *
 * 本环境的无头 Chromium 在同一个页面里连续操作约 5 分钟后可能崩掉渲染进程（与具体操作无关），
 * 所以每一大段都在同一个浏览器上下文里开新页面继续：localStorage / IndexedDB 在上下文内共享，项目数据不丢。
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { parseXml, walkXml, textContent } = require('../helpers/xml.js');

const ROOT = path.resolve(__dirname, '..', '..');
const URL_INDEX = 'file://' + path.join(ROOT, 'index.html').split(path.sep).join('/');
const SHOTS = path.join(ROOT, 'docs', 'screenshots');
const SHOT_LIMIT = 300 * 1024;
const ICON_SIZES = [16, 32, 48, 180, 192, 512];

// ---------------------------------------------------------------------------
// 输出与断言
// ---------------------------------------------------------------------------

const results = [];
const shotsTaken = [];
const t0 = Date.now();

function step(name) {
  results.push({ name, ok: null });
  process.stdout.write('· ' + name + ' … ');
}

function pass(extra) {
  results[results.length - 1].ok = true;
  console.log('通过 / passed' + (extra ? '（' + extra + '）' : ''));
}

function assert(cond, msg) {
  if (!cond) throw new Error('断言失败 / assertion failed: ' + msg);
}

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

// ---------------------------------------------------------------------------
// 文件格式检查（只用 Node 内置模块，不依赖被测代码）
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 从结束记录找到中央目录，逐条读出并对照本地文件头，校验 CRC32 */
function readZipCentralDirectory(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  assert(eocd >= 0, 'ZIP 没有中央目录结束记录 / no end of central directory');
  const count = buf.readUInt16LE(eocd + 10);
  const cdSize = buf.readUInt32LE(eocd + 12);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  assert(cdOffset + cdSize === eocd, '中央目录的位置与大小对不上 / central directory offset or size mismatch');
  assert(buf.readUInt16LE(eocd + 8) === count, '本磁盘条目数与总条目数不一致');
  const entries = [];
  let p = cdOffset;
  for (let i = 0; i < count; i++) {
    assert(buf.readUInt32LE(p) === 0x02014b50, '中央目录记录签名错误：第 ' + (i + 1) + ' 条');
    const madeBy = buf.readUInt16LE(p + 4);
    const flags = buf.readUInt16LE(p + 8);
    const method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16);
    const csize = buf.readUInt32LE(p + 20);
    const usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28);
    const xlen = buf.readUInt16LE(p + 30);
    const clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    assert(buf.readUInt32LE(local) === 0x04034b50, '本地文件头签名错误：' + name);
    const lnlen = buf.readUInt16LE(local + 26);
    const lxlen = buf.readUInt16LE(local + 28);
    assert(buf.toString('utf8', local + 30, local + 30 + lnlen) === name, '本地文件头文件名不一致：' + name);
    assert(buf.readUInt32LE(local + 14) === crc, '本地文件头 CRC 不一致：' + name);
    const start = local + 30 + lnlen + lxlen;
    const data = buf.subarray(start, start + csize);
    entries.push({ name, madeBy, flags, method, crc, csize, usize, data, crcOk: crc32(data) === crc });
    p += 46 + nlen + xlen + clen;
  }
  assert(p === eocd, '中央目录后面还有多余字节');
  return entries;
}

/** Python zipfile 交叉检查；没有 python3 时返回 null */
function pythonTestZip(file) {
  const code = [
    'import sys, zipfile',
    'z = zipfile.ZipFile(sys.argv[1])',
    'bad = z.testzip()',
    'print("bad " + bad if bad else "ok %d" % len(z.namelist()))'
  ].join('\n');
  try {
    return execFileSync('python3', ['-c', code, file], { encoding: 'utf8' }).trim();
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new Error('python zipfile 报错 / failed: ' + (e.stderr || e.message), { cause: e });
  }
}

/** Info-ZIP unzip 交叉检查：-t 校验数据，-Z1 列出它读到的文件名；没有 unzip 时返回 null */
function unzipCheck(file) {
  const opts = { encoding: 'utf8', env: Object.assign({}, process.env, { LC_ALL: 'C.UTF-8' }) };
  try {
    const test = execFileSync('unzip', ['-tq', file], opts).trim();
    const names = execFileSync('unzip', ['-Z1', file], opts).split('\n').filter(Boolean);
    return { test, names };
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new Error('unzip 报错 / failed: ' + (e.stderr || e.message), { cause: e });
  }
}

/** PNG：签名、IHDR 宽高、颜色类型；第一个像素（左上角）的 RGBA（第一行第一个像素与滤波方式无关） */
function pngInfo(buf) {
  assert(buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', 'PNG 签名不对 / bad PNG signature');
  assert(buf.toString('ascii', 12, 16) === 'IHDR', 'PNG 第一个块不是 IHDR');
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const bitDepth = buf[24];
  const colorType = buf[25];
  const idat = [];
  let p = 8;
  while (p < buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    if (type === 'IEND') break;
    p += 12 + len;
  }
  let corner = null;
  if (bitDepth === 8 && colorType === 6 && idat.length) {
    const raw = zlib.inflateSync(Buffer.concat(idat));
    corner = Array.from(raw.subarray(1, 5));
  }
  return { width, height, bitDepth, colorType, corner };
}

/** WCAG 2.x 对比度（独立实现，用来核对页面上显示的数值） */
function wcagRatio(a, b) {
  const lum = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** 导出的 SVG：严格 XML、带 viewBox、没有编辑器内部属性 */
function checkCleanSvg(text) {
  const root = parseXml(text);
  assert(root.name === 'svg', '根元素应为 <svg>');
  assert(root.attrs.xmlns === 'http://www.w3.org/2000/svg', '缺少 SVG 命名空间');
  const internal = [];
  walkXml(root, (n) => {
    for (const [k, v] of Object.entries(n.attrs)) {
      if (k.startsWith('data-') || k === 'pointer-events') internal.push(n.name + ' ' + k);
      if (k === 'class' && /\bbs-hit\b/.test(v)) internal.push(n.name + ' class=bs-hit');
      if (k === 'id' && /^ed-/.test(v)) internal.push(n.name + ' id=' + v);
    }
  });
  assert(!internal.length, '导出的 SVG 里还有编辑器内部属性：' + internal.slice(0, 5).join('; '));
  return root;
}

// ---------------------------------------------------------------------------
// 页面工具
// ---------------------------------------------------------------------------

async function openPage(ctx, errors, label) {
  const page = await ctx.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${label}] console.${m.type()}: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`[${label}] pageerror: ${e.message}`));
  page.on('crash', () => errors.push(`[${label}] 页面崩溃 / page crashed`));
  await page.goto(URL_INDEX);
  await page.waitForFunction(() => window.BrandStudio && window.BrandStudio.ready === true);
  return page;
}

async function skipWelcome(page) {
  // 首次打开时引导会在 300ms 后弹出；只在新的浏览器上下文里出现
  const dlg = await page.waitForSelector('[data-dialog="welcome"]', { timeout: 3000 }).catch(() => null);
  if (dlg) {
    await page.click('[data-action="welcome-skip"]');
    await page.waitForSelector('[data-dialog="welcome"]', { state: 'detached' });
  }
}

async function dismissToasts(page) {
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove()));
}

async function shot(page, name) {
  if (process.env.E2E_NO_SCREENSHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const file = path.join(SHOTS, name);
  await dismissToasts(page);
  // 指针移到左上角的品牌标志上（不可点击），避免截图里出现悬停样式
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  await page.screenshot({ path: file });
  const size = fs.statSync(file).size;
  assert(size <= SHOT_LIMIT, `截图 ${name} 有 ${Math.round(size / 1024)} KB，超过 300 KB`);
  shotsTaken.push(name + '（' + Math.round(size / 1024) + ' KB）');
}

/** 页面上渲染出来的每个 [data-action] 都要有处理函数（补充单测里无法静态确定的操作名） */
async function assertActionsBound(page, where) {
  const missing = await page.evaluate(() => {
    const acts = window.BrandStudio.app.actions;
    return Array.from(
      new Set(Array.from(document.querySelectorAll('[data-action]')).map((e) => e.dataset.action))
    ).filter((a) => typeof acts[a] !== 'function');
  });
  assert(!missing.length, where + ' 有没绑定处理函数的按钮：' + missing.join(', '));
}

async function download(page, tmp, trigger) {
  const [dl] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const file = path.join(tmp, dl.suggestedFilename());
  await dl.saveAs(file);
  return { file, name: dl.suggestedFilename(), buf: fs.readFileSync(file) };
}

/** 当前文档里的元素（按图层从下到上），只取测试需要的字段 */
function docElements(page) {
  return page.evaluate(() =>
    window.BrandStudio.app.doc().elements.map((e) => ({
      id: e.id,
      type: e.type,
      name: e.name,
      role: e.role || null,
      x: e.x,
      y: e.y,
      w: e.w,
      h: e.h,
      fill: e.fill.color,
      fillType: e.fill.type,
      stroke: e.stroke.color,
      text: e.text ? e.text.content : null
    }))
  );
}

function appState(page) {
  return page.evaluate(() => {
    const a = window.BrandStudio.app;
    const p = a.state.project;
    return {
      id: p.id,
      name: p.name,
      width: p.doc.width,
      height: p.doc.height,
      count: p.doc.elements.length,
      palette: p.palette,
      selection: a.state.selection.slice(),
      zoom: a.state.view.zoom,
      projects: a.store.list().length,
      save: a.state.save.state
    };
  });
}

async function centerOf(page, selector) {
  const box = await page.locator(selector).first().boundingBox();
  assert(box && box.width > 0, '找不到元素 / not found: ' + selector);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function openExportTab(page, tab) {
  if (!(await page.$('[data-dialog="export"]'))) {
    await page.click('[data-action="open-export"]');
    await page.waitForSelector('[data-dialog="export"] #exportBody .tab-strip');
  }
  await page.click(`[data-dialog="export"] [data-action="export-tab"][data-tab="${tab}"]`);
  await page.waitForSelector(
    `[data-dialog="export"] [data-action="export-tab"][data-tab="${tab}"][aria-selected="true"]`
  );
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

async function main() {
  const pw = loadPlaywright();
  if (!pw) {
    console.log('没有找到 Playwright，跳过浏览器冒烟测试。/ Playwright not found, browser smoke test skipped.');
    console.log('安装方法（只用于测试，不写进依赖）/ install for testing only:');
    console.log('  npm install --no-save playwright-core && npx playwright-core install chromium');
    console.log(
      '或者设置 PLAYWRIGHT_CORE_PATH 指向已安装的 playwright-core 目录 / or point PLAYWRIGHT_CORE_PATH to it.'
    );
    return 0;
  }
  const args = [];
  if (typeof process.getuid === 'function' && process.getuid() === 0) args.push('--no-sandbox');
  const browser = await pw.chromium.launch({ headless: !process.env.E2E_HEADFUL, args });
  const errors = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-studio-e2e-'));
  let pythonUsed = false;
  try {
    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      locale: 'zh-CN',
      colorScheme: 'light',
      acceptDownloads: true
    });

    // ========== 第 1 段：首次引导、新建项目、模板、文字、拖动、取色、撤销重做 ==========
    let page = await openPage(ctx, errors, 'editor');

    step('首次打开：示例项目 + 欢迎引导，逐步走完 / first run: sample project and guided tour');
    await page.waitForSelector('[data-dialog="welcome"]');
    let st = await appState(page);
    assert(st.projects === 1 && st.count > 0, '首次打开应自动放一个示例项目');
    await page.click('[data-action="welcome-start"]');
    let tourSteps = 0;
    while (await page.$('.tour-pop')) {
      tourSteps++;
      assert(tourSteps <= 10, '引导步骤过多');
      const label = await page.textContent('.tour-pop .step');
      assert(/^\d+ \/ \d+$/.test(label.trim()), '引导进度：' + label);
      await page.click('.tour-pop [data-action="tour-next"]');
    }
    assert(tourSteps === 6, '引导应有 6 步，实际 ' + tourSteps);
    pass(tourSteps + ' 步');

    step('按 ? 打开快捷键面板 / "?" opens the shortcut panel');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('?');
    await page.waitForSelector('[data-dialog="shortcuts"] .shortcut-row');
    const rows = await page.$$eval('[data-dialog="shortcuts"] .shortcut-row', (els) => els.length);
    assert(rows >= 30, '快捷键条目 ' + rows);
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-dialog="shortcuts"]', { state: 'detached' });
    await assertActionsBound(page, '编辑器');
    pass(rows + ' 条');

    step('新建空白项目 / create a blank project');
    await page.click('.tabs [data-view="projects"]');
    await page.waitForSelector('#projectsView .project-card');
    await assertActionsBound(page, '项目页');
    await page.click('#projectsView .page-head [data-action="project-new"]');
    await page.waitForSelector('[data-dialog="newProject"] #newName');
    await assertActionsBound(page, '新建项目弹窗');
    await page.fill('#newName', '示例咖啡工坊');
    await page.click('[data-dialog="newProject"] [data-action="new-create"]');
    await page.waitForSelector('[data-dialog="newProject"]', { state: 'detached' });
    await page.waitForFunction(() => !document.querySelector('#viewEditor').hidden);
    await page.waitForSelector('#canvasEmpty:not([hidden])');
    st = await appState(page);
    assert(st.projects === 2 && st.count === 0 && st.name === '示例咖啡工坊', JSON.stringify(st));
    pass(st.width + '×' + st.height + '，' + st.projects + ' 个项目');

    step('选模板：徽章 · 咖啡店，品牌名写入画布 / pick a template');
    await page.click('[data-action="left-tab"][data-tab="templates"]');
    await page.waitForSelector('#tplGrid .tpl-card');
    const tplCount = await page.$$eval('#tplGrid .tpl-card', (els) => els.length);
    assert(tplCount >= 8, '模板数量 ' + tplCount);
    assert((await page.inputValue('#tplBrand')) === '示例咖啡工坊', '模板面板的品牌名应取项目名');
    await page.click('#tplGrid [data-action="apply-template"][data-template="cafe-badge"]');
    await page.waitForFunction(() => window.BrandStudio.app.doc().elements.length === 5);
    let els = await docElements(page);
    const brandEl = els.find((e) => e.role === 'brand');
    const sloganEl = els.find((e) => e.role === 'slogan');
    const iconEl = els.find((e) => e.type === 'path');
    assert(brandEl && brandEl.text === '示例咖啡工坊', '品牌名：' + (brandEl && brandEl.text));
    assert(sloganEl && iconEl, '模板应包含标语和图标');
    await page.waitForFunction(() => document.querySelector('#docLayer').textContent.includes('示例咖啡工坊'));
    pass(tplCount + ' 个模板，' + els.length + ' 个元素');

    step('一键替换品牌名 / replace the brand name in one click');
    await page.fill('#tplBrand', '示例咖啡馆');
    await page.click('[data-action="replace-brand-text"]');
    await page.waitForFunction(
      (id) => window.BrandStudio.app.doc().elements.find((e) => e.id === id).text.content === '示例咖啡馆',
      brandEl.id
    );
    st = await appState(page);
    assert(st.name === '示例咖啡馆', '项目名应跟着品牌名更新：' + st.name);
    pass(st.name);

    step('双击画布上的标语直接改文字 / edit text on the canvas');
    await page.click('[data-action="left-tab"][data-tab="layers"]');
    const sloganAt = await centerOf(page, `#docLayer [data-id="${sloganEl.id}"]`);
    await page.mouse.dblclick(sloganAt.x, sloganAt.y);
    await page.waitForSelector('#textEditor:not([hidden])');
    await page.fill('#textEditorInput', '手冲 · 烘焙 · 甜点');
    await page.keyboard.press('Control+Enter');
    await page.waitForSelector('#textEditor[hidden]', { state: 'attached' });
    await page.waitForFunction(() => document.querySelector('#docLayer').textContent.includes('手冲 · 烘焙 · 甜点'));
    els = await docElements(page);
    assert(els.find((e) => e.id === sloganEl.id).text === '手冲 · 烘焙 · 甜点', '标语未更新');
    pass();

    step('自动保存提示，截图：编辑器（浅色、中文）/ autosave notice, screenshot: editor light zh');
    await page.click(`#layersPanel [data-action="layer-select"][data-id="${brandEl.id}"]`);
    await page.waitForSelector('#propsPanel .swatch-btn');
    await page.waitForSelector('#saveStatus[data-state="saved"]');
    const saved = (await page.textContent('#saveStatus')).trim();
    assert(/^已自动保存 \d\d:\d\d:\d\d$/.test(saved), '保存状态：' + saved);
    await shot(page, 'desktop-editor-light.png');
    pass(saved);

    step('拖动图标元素 / drag an element');
    const before = els.find((e) => e.id === iconEl.id);
    const zoom = (await appState(page)).zoom;
    const from = await centerOf(page, `#docLayer [data-id="${iconEl.id}"]`);
    const DX = 72;
    const DY = -48;
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + (DX * i) / 8, from.y + (DY * i) / 8);
    await page.mouse.up();
    await page.waitForTimeout(100);
    els = await docElements(page);
    const after = els.find((e) => e.id === iconEl.id);
    const tol = 7 / zoom + 1; // 智能吸附最多把位置拉动 6 个屏幕像素
    assert(Math.abs(after.x - before.x - DX / zoom) <= tol, `x 移动 ${after.x - before.x}，应约为 ${DX / zoom}`);
    assert(Math.abs(after.y - before.y - DY / zoom) <= tol, `y 移动 ${after.y - before.y}，应约为 ${DY / zoom}`);
    st = await appState(page);
    assert(st.selection.length === 1 && st.selection[0] === iconEl.id, '拖动后应选中该元素');
    const xField = Number(await page.inputValue('#propsPanel input[data-f="x"]'));
    assert(Math.abs(xField - after.x) < 0.11, '属性面板 X 应与画布同步：' + xField);
    pass(`Δ ${Math.round(after.x - before.x)}, ${Math.round(after.y - before.y)}（缩放 ${Math.round(zoom * 100)}%）`);

    step('属性面板里从品牌色卡取色 / pick a brand color in the properties panel');
    await page.click(`#layersPanel [data-action="layer-select"][data-id="${brandEl.id}"]`);
    await page.waitForSelector('#propsPanel textarea[data-f="text.content"]');
    st = await appState(page);
    const accent = st.palette.colors.find((c) => c.role === 'accent').hex;
    const oldFill = (await docElements(page)).find((e) => e.id === brandEl.id).fill;
    assert(oldFill !== accent, '测试前提：品牌名颜色与点缀色不同');
    const swatchCount = await page.$$eval('#propsPanel .swatch-btn[data-f="fill.color"]', (b) => b.length);
    assert(swatchCount === st.palette.colors.length + 2, '色块数 = 色卡颜色 + 白 + 黑');
    await page.click(`#propsPanel .swatch-btn[data-f="fill.color"][data-hex="${accent}"]`);
    await page.waitForFunction(
      ([id, hex]) => window.BrandStudio.app.doc().elements.find((e) => e.id === id).fill.color === hex,
      [brandEl.id, accent]
    );
    // 面板在下一帧刷新（rafThrottle），所以等它同步
    await page
      .waitForFunction(
        (hex) => document.querySelector('#propsPanel input[data-f="fill.color"][data-hex]').value === hex,
        accent,
        { timeout: 3000 }
      )
      .catch(async () => {
        const v = await page.inputValue('#propsPanel input[data-f="fill.color"][data-hex]');
        throw new Error('属性面板 HEX 应同步为 ' + accent + '，实际 ' + v);
      });
    await page.waitForFunction((hex) => !!document.querySelector(`#docLayer text[fill="${hex}"]`), accent);
    pass(oldFill + ' → ' + accent);

    step('撤销 / 重做（快捷键与工具栏按钮）/ undo and redo');
    await page.keyboard.press('Control+z');
    await page.waitForFunction(
      ([id, hex]) => window.BrandStudio.app.doc().elements.find((e) => e.id === id).fill.color === hex,
      [brandEl.id, oldFill]
    );
    await page.keyboard.press('Control+Shift+z');
    await page.waitForFunction(
      ([id, hex]) => window.BrandStudio.app.doc().elements.find((e) => e.id === id).fill.color === hex,
      [brandEl.id, accent]
    );
    await page.click('#undoBtn');
    await page.click('#undoBtn');
    await page.waitForFunction(
      ([id, x]) => Math.abs(window.BrandStudio.app.doc().elements.find((e) => e.id === id).x - x) < 0.01,
      [iconEl.id, before.x]
    );
    await page.click('#redoBtn');
    await page.click('#redoBtn');
    await page.waitForFunction(
      ([id, hex]) => window.BrandStudio.app.doc().elements.find((e) => e.id === id).fill.color === hex,
      [brandEl.id, accent]
    );
    const undoTitle = await page.getAttribute('#undoBtn', 'title');
    assert(/撤销/.test(undoTitle), '撤销按钮提示：' + undoTitle);
    pass(undoTitle);

    step('撤销栈至少 100 步 / at least 100 undo steps');
    const depth = await page.evaluate(() => {
      const a = window.BrandStudio.app;
      const el = a.doc().elements[0];
      const x0 = el.x;
      for (let i = 0; i < 120; i++) {
        a.doc().elements[0].x += 1;
        a.commit('move');
      }
      const BS = window.BrandStudio;
      const d = BS.History.depth(a.history);
      for (let i = 0; i < 100; i++) a.undo();
      return { d, back: a.doc().elements[0].x - x0 };
    });
    assert(depth.d >= 120 && Math.abs(depth.back - 20) < 1e-6, JSON.stringify(depth));
    // 再退 20 步回到压力测试之前，然后撤销取色和拖动，后面的导出与截图用干净的版式
    await page.evaluate(() => {
      for (let i = 0; i < 22; i++) window.BrandStudio.app.undo();
    });
    els = await docElements(page);
    assert(els.find((e) => e.id === brandEl.id).fill === oldFill, '撤销后品牌名恢复原色');
    assert(Math.abs(els.find((e) => e.id === iconEl.id).x - before.x) < 0.01, '撤销后图标回到原位');
    await page.waitForSelector('#saveStatus[data-state="saved"]');
    pass('可撤销 ' + depth.d + ' 步');

    // ========== 第 2 段：品牌色卡与对比度 ==========
    await page.close();
    page = await openPage(ctx, errors, 'palette');

    step('品牌色卡：改主色、换配色方案，Logo 跟随色卡 / palette: base color and scheme');
    st = await appState(page);
    assert(st.name === '示例咖啡馆', '重新打开应回到上次的项目：' + st.name);
    const baseFillBefore = (await docElements(page)).find((e) => e.name && e.type === 'ellipse').fill;
    assert(baseFillBefore === st.palette.colors[0].hex, '徽章底色应为主色');
    await page.click('.tabs [data-view="palette"]');
    await page.waitForSelector('#paletteView .swatch-card');
    await assertActionsBound(page, '色卡页');
    await page.fill('#pBaseHex', '#2F6BFF');
    await page.press('#pBaseHex', 'Enter');
    await page.waitForFunction(() => window.BrandStudio.app.state.project.palette.base === '#2F6BFF');
    await page.click('[data-action="palette-scheme"][data-scheme="complementary"]');
    await page.waitForSelector('[data-action="palette-scheme"][data-scheme="complementary"][aria-pressed="true"]');
    st = await appState(page);
    assert(st.palette.scheme === 'complementary' && st.palette.colors[0].hex === '#2F6BFF', JSON.stringify(st.palette));
    const cards = await page.$$eval('#paletteView .swatch-card', (c) =>
      c.map((x) => ({
        ramp: x.querySelectorAll('.ramp button').length,
        hex: x.querySelector('.value-row span:last-child').textContent
      }))
    );
    assert(
      cards.length === 4 && cards.every((c) => c.ramp === 10),
      '4 个颜色、每个 10 档梯度：' + JSON.stringify(cards)
    );
    assert(
      cards.map((c) => c.hex).join() === st.palette.colors.map((c) => c.hex).join(),
      '卡片上的 HEX 与色卡数据一致'
    );
    const ramp = await page.$$eval('#paletteView .swatch-card:first-child .ramp button', (b) =>
      b.map((x) => x.textContent.trim())
    );
    assert(ramp.join(',') === '50,100,200,300,400,500,600,700,800,900', '梯度档位：' + ramp.join(','));
    const baseFillAfter = (await docElements(page)).find((e) => e.type === 'ellipse' && e.fill === '#2F6BFF');
    assert(baseFillAfter, 'Logo 里的主色应跟着换成 #2F6BFF');
    pass(st.palette.colors.map((c) => c.hex).join(' '));

    step('锁定辅助色后重新生成，只有未锁定的颜色变化 / lock a color and regenerate');
    const sec0 = st.palette.colors.find((c) => c.role === 'secondary').hex;
    const acc0 = st.palette.colors.find((c) => c.role === 'accent').hex;
    await page.click('#paletteView [data-action="palette-lock"][data-id="secondary"]');
    await page.waitForSelector('#paletteView [data-action="palette-lock"][data-id="secondary"][aria-pressed="true"]');
    await page.click('#paletteView [data-action="palette-regenerate"]');
    await page.waitForFunction((a) => {
      const p = window.BrandStudio.app.state.project.palette;
      return p.seed > 0 && p.colors.find((c) => c.role === 'accent').hex !== a;
    }, acc0);
    st = await appState(page);
    assert(st.palette.colors.find((c) => c.role === 'secondary').hex === sec0, '锁定的辅助色不应变化');
    pass(acc0 + ' → ' + st.palette.colors.find((c) => c.role === 'accent').hex);

    step('对比度：白字 / 主色 300 不达标，应用最近合格色后达标 / contrast check and nearest passing color');
    await page.selectOption('#cFg', 'white');
    await page.selectOption('#cBg', 'primary-300');
    await page.waitForFunction(
      () => document.querySelector('#cBgHex') && document.querySelector('#cFgHex').value === '#FFFFFF'
    );
    const bgHex = await page.inputValue('#cBgHex');
    const expected = wcagRatio('#FFFFFF', bgHex);
    const shown = (await page.textContent('#contrastBody .ratio')).trim();
    assert(
      shown === (Math.floor(expected * 100) / 100).toFixed(2) + ':1',
      `显示 ${shown}，独立计算 ${expected.toFixed(4)}`
    );
    const aa = await page.textContent('#contrastBody .check-item:first-child .badge');
    assert(expected < 4.5 && aa.trim() === '不通过', 'AA 正文应不通过：' + aa);
    const sugg = await page.getAttribute('#contrastBody [data-action="contrast-use"][data-which="bg"]', 'data-hex');
    const suggRatio = wcagRatio('#FFFFFF', sugg);
    assert(suggRatio >= 4.5 && suggRatio < 4.8, `建议色 ${sugg} 的对比度 ${suggRatio.toFixed(3)} 应刚好达标`);
    await page.click('#contrastBody [data-action="contrast-use"][data-which="bg"]');
    await page.waitForFunction((h) => document.querySelector('#cBgHex').value === h, sugg);
    const aa2 = await page.textContent('#contrastBody .check-item:first-child .badge');
    assert(aa2.trim() === '通过', '应用建议后 AA 应通过：' + aa2);
    pass(`${bgHex} ${expected.toFixed(2)}:1 → ${sugg} ${suggRatio.toFixed(2)}:1`);

    step('截图：色卡与对比度 / screenshots: palette and contrast');
    await page.evaluate(() => {
      // 色卡页的滚动容器：从对比度卡片往上找第一个能滚动的祖先
      window.paletteScroller = () => {
        let el = document.querySelector('#contrastBody');
        const scrolls = (x) => /auto|scroll/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1;
        while (el && el !== document.body && !scrolls(el)) el = el.parentElement;
        return el && el !== document.body ? el : document.scrollingElement;
      };
    });
    await page.waitForSelector('#saveStatus[data-state="saved"]');
    await page.evaluate(() => window.paletteScroller().scrollTo(0, 0));
    await shot(page, 'desktop-palette.png');
    const scrolled = await page.evaluate(() => {
      const card = document.querySelector('#contrastBody').closest('.card');
      card.scrollIntoView({ block: 'start' });
      return Math.round(card.getBoundingClientRect().top);
    });
    assert(scrolled < 120, '对比度卡片应滚动到顶部附近：' + scrolled);
    await shot(page, 'desktop-contrast.png');
    await page.evaluate(() => window.paletteScroller().scrollTo(0, 0));
    pass();

    step('导出色卡：PNG、SVG、CSS 变量、Design Tokens、Tailwind v4 / v3 / palette exports');
    const pal = (await appState(page)).palette;
    const exported = {};
    for (const kind of ['png', 'svg', 'css', 'json', 'tw4', 'tw3']) {
      await page.click('#paletteView [data-action="palette-export-menu"]');
      await page.waitForSelector(`.menu [data-action="palette-export"][data-kind="${kind}"]`);
      await assertActionsBound(page, '色卡导出菜单');
      exported[kind] = await download(page, tmp, () =>
        page.click(`.menu [data-action="palette-export"][data-kind="${kind}"]`)
      );
    }
    const cardPng = pngInfo(exported.png.buf);
    assert(
      cardPng.width === 2400 && cardPng.height === 2 * (176 + pal.colors.length * 200 + 40),
      JSON.stringify(cardPng)
    );
    const cardSvg = parseXml(exported.svg.buf.toString('utf8'));
    assert(cardSvg.attrs.viewBox === '0 0 1200 ' + (176 + pal.colors.length * 200 + 40), '色卡 SVG viewBox');
    const cardText = textContent(cardSvg);
    assert(
      pal.colors.every((c) => cardText.includes(c.hex)),
      '色卡 SVG 包含每个颜色的 HEX'
    );
    const css = exported.css.buf.toString('utf8');
    assert(css.includes('--brand-primary: #2F6BFF;') && css.includes('--brand-primary-900:'), 'CSS 变量');
    const tokens = JSON.parse(exported.json.buf.toString('utf8'));
    assert(tokens.color.$type === 'color' && tokens.color.primary.base.$value.hex === '#2f6bff', 'tokens 结构');
    assert(Object.keys(tokens.color.primary).filter((k) => /^\d+$/.test(k)).length === 10, 'tokens 有 10 档梯度');
    assert(exported.tw4.buf.toString('utf8').includes('@theme {'), 'Tailwind v4 @theme');
    // v3 片段能否被 Node 执行已由单测覆盖（palette.test.js），这里只核对下载下来的内容
    const tw3 = exported.tw3.buf.toString('utf8');
    assert(tw3.includes('module.exports = {') && tw3.includes("DEFAULT: '#2F6BFF'"), 'Tailwind v3 配置');
    pass(
      Object.values(exported)
        .map((f) => f.name)
        .join('、')
    );

    // ========== 第 3 段：一键生成 ==========
    await page.close();
    page = await openPage(ctx, errors, 'generate');

    step('一键生成 6 个候选，同样的种子结果相同 / generate 6 candidates, deterministic by seed');
    await page.click('[data-action="open-generate"]');
    await page.waitForSelector('#genName');
    await page.fill('#genName', '示例咖啡');
    await page.selectOption('#genIndustry', 'cafe');
    await page.click('[data-action="gen-style"][data-style="warm"]');
    await page.fill('#genSeed', '7');
    await page.click('[data-action="gen-run"]');
    await page.waitForSelector('.gen-card [data-action="gen-use"]');
    await assertActionsBound(page, '一键生成弹窗');
    const summaries = () =>
      page.$$eval('.gen-card .info > span:first-child', (s) => s.map((x) => x.textContent.trim()));
    const first = await summaries();
    assert(first.length === 6, '候选数量 ' + first.length);
    await page.click('[data-action="gen-more"]');
    await page.waitForFunction(() => document.querySelector('#genSeed').value === '8');
    await page.waitForSelector('.gen-card [data-action="gen-use"]');
    const second = await summaries();
    assert(second.join('|') !== first.join('|'), '换一批应得到不同的方案');
    await page.fill('#genSeed', '7');
    await page.click('[data-action="gen-run"]');
    await page.waitForFunction(
      () =>
        document.querySelector('#genSeed').value === '7' &&
        document.querySelectorAll('.gen-card [data-action="gen-use"]').length === 6
    );
    const third = await summaries();
    assert(third.join('|') === first.join('|'), '同样的种子应得到同样的 6 个方案');
    const heights = await page.$$eval('.gen-card .thumb', (t) =>
      t.map((x) => Math.round(x.getBoundingClientRect().height))
    );
    assert(new Set(heights).size === 1, '候选缩略图高度应一致：' + heights.join(','));
    await shot(page, 'desktop-generate.png');
    pass(first[0]);

    step('使用一个候选：当前项目不为空，所以新建项目 / use a candidate as a new project');
    const nProjects = (await appState(page)).projects;
    await page.click('.gen-card:nth-child(2) [data-action="gen-use"]');
    await page.waitForSelector('[data-dialog="generate"]', { state: 'detached' });
    await page.waitForFunction((n) => window.BrandStudio.app.store.list().length === n + 1, nProjects);
    st = await appState(page);
    assert(st.name === '示例咖啡' && st.count > 0, JSON.stringify({ name: st.name, count: st.count }));
    assert((await page.textContent('#docLayer')).includes('示例咖啡'), '候选的品牌名应在画布上');
    pass(st.projects + ' 个项目');

    // ========== 第 4 段：导出 ==========
    await page.close();
    page = await openPage(ctx, errors, 'export');

    step('从项目列表打开咖啡项目 / open a project from the list');
    await page.click('.tabs [data-view="projects"]');
    await page.waitForSelector('#projectsView .project-card');
    const cafeId = await page.evaluate(
      () => window.BrandStudio.app.store.list().find((x) => x.name === '示例咖啡馆').id
    );
    await page.click(`#projectsView [data-action="project-open"][data-id="${cafeId}"]`);
    await page.waitForFunction(
      (id) => window.BrandStudio.app.state.project.id === id && !document.querySelector('#viewEditor').hidden,
      cafeId
    );
    st = await appState(page);
    pass(st.name + ' · ' + st.width + '×' + st.height);

    step('导出 SVG：严格 XML、DOMParser 可解析、带 viewBox、不含编辑器内部属性 / export SVG');
    await openExportTab(page, 'svg');
    await assertActionsBound(page, '导出弹窗 SVG');
    assert(await page.isVisible('[data-dialog="export"] .notice.warn'), '有文字时应显示字体提示');
    const svgFile = await download(page, tmp, () => page.click('[data-action="export-download-svg"]'));
    const svgText = svgFile.buf.toString('utf8');
    const svgRoot = checkCleanSvg(svgText);
    assert(svgRoot.attrs.viewBox === `0 0 ${st.width} ${st.height}`, 'viewBox：' + svgRoot.attrs.viewBox);
    const dom = await page.evaluate((text) => {
      const d = new DOMParser().parseFromString(text, 'image/svg+xml');
      return {
        error: !!d.querySelector('parsererror'),
        root: d.documentElement.nodeName,
        texts: d.querySelectorAll('text').length
      };
    }, svgText);
    assert(!dom.error && dom.root === 'svg' && dom.texts >= 2, 'DOMParser：' + JSON.stringify(dom));
    assert(svgText.includes('示例咖啡馆') && svgText.includes('手冲 · 烘焙 · 甜点'), 'SVG 里应有改过的文字');
    pass(svgFile.name + '，' + svgFile.buf.length + ' 字节');

    step('导出 PNG：2× 透明背景、4× 白色背景，检查签名、像素尺寸和左上角像素 / export PNG');
    await openExportTab(page, 'png');
    await assertActionsBound(page, '导出弹窗 PNG');
    const png2 = await download(page, tmp, () => page.click('[data-action="export-download-png"]'));
    const i2 = pngInfo(png2.buf);
    assert(i2.width === st.width * 2 && i2.height === st.height * 2, '2× 尺寸：' + i2.width + '×' + i2.height);
    assert(i2.corner && i2.corner[3] === 0, '透明背景的左上角应完全透明：' + i2.corner);
    await page.click('[data-action="export-scale"][data-scale="4"]');
    await page.click('[data-action="export-pngbg"][data-value="custom"]');
    await page.waitForSelector('[data-action="export-pngbg"][data-value="custom"][aria-pressed="true"]');
    const png4 = await download(page, tmp, () => page.click('[data-action="export-download-png"]'));
    const i4 = pngInfo(png4.buf);
    assert(i4.width === st.width * 4 && i4.height === st.height * 4, '4× 尺寸：' + i4.width + '×' + i4.height);
    assert(i4.corner && i4.corner.join() === '255,255,255,255', '白色背景的左上角：' + i4.corner);
    pass(`${png2.name} ${i2.width}×${i2.height}、${png4.name} ${i4.width}×${i4.height}`);

    step('导出图标 ZIP：6 个尺寸 + icon.svg，解析中央目录、校验 CRC，Python testzip / icon ZIP');
    await openExportTab(page, 'icons');
    await assertActionsBound(page, '导出弹窗图标包');
    const iconsZip = await download(page, tmp, () => page.click('[data-action="export-download-icons"]'));
    const iconEntries = readZipCentralDirectory(iconsZip.buf);
    const iconNames = iconEntries.map((e) => e.name);
    assert(
      iconNames.join() ===
        ICON_SIZES.map((s) => 'icon-' + s + '.png')
          .concat(['icon.svg', 'README.txt'])
          .join(),
      '条目：' + iconNames.join(', ')
    );
    assert(
      iconEntries.every(
        (e) => e.crcOk && e.method === 0 && e.csize === e.usize && e.flags & 0x800 && e.madeBy >> 8 === 3
      ),
      'CRC / 存储方式 / UTF-8 标志 / 创建者为 Unix'
    );
    for (const s of ICON_SIZES) {
      const info = pngInfo(iconEntries.find((e) => e.name === 'icon-' + s + '.png').data);
      assert(info.width === s && info.height === s, `icon-${s}.png 尺寸 ${info.width}×${info.height}`);
    }
    checkCleanSvg(iconEntries.find((e) => e.name === 'icon.svg').data.toString('utf8'));
    const pyIcons = pythonTestZip(iconsZip.file);
    if (pyIcons !== null) {
      pythonUsed = true;
      assert(pyIcons === 'ok ' + iconNames.length, 'python testzip：' + pyIcons);
    }
    pass(iconsZip.name + '，' + iconNames.length + ' 个文件' + (pyIcons ? '，python: ' + pyIcons : '，未找到 python3'));

    step('导出品牌包 ZIP：Logo、多尺寸 PNG、色卡、tokens、brand-guide.html，Python 与 unzip 交叉检查 / brand kit ZIP');
    await openExportTab(page, 'pack');
    await assertActionsBound(page, '导出弹窗品牌包');
    await shot(page, 'desktop-export-kit.png');
    const kitZip = await download(page, tmp, () => page.click('[data-action="export-download-pack"]'));
    const kitEntries = readZipCentralDirectory(kitZip.buf);
    const kitNames = kitEntries.map((e) => e.name);
    const prefix = kitNames[0].split('/')[0] + '/';
    assert(prefix === '示例咖啡馆-brand-kit/', '根目录：' + prefix);
    assert(
      kitEntries.every((e) => e.crcOk && e.name.startsWith(prefix)),
      'CRC 与统一的根目录'
    );
    // 「名字@2x.png」这类文件名拼出来写，否则仓库的脱敏扫描会把它当成邮箱地址
    const logoPng = (n) => 'logo/示例咖啡馆-logo' + '@' + n + 'x.png';
    const want = [
      'logo/示例咖啡馆-logo.svg',
      ...[1, 2, 4].map(logoPng),
      ...ICON_SIZES.map((s) => 'icons/icon-' + s + '.png'),
      'icons/icon.svg',
      'colors/palette.png',
      'colors/palette.svg',
      'colors/tokens.json',
      'colors/colors.css',
      'colors/tailwind-theme.css',
      'colors/tailwind.config.js',
      'brand-guide.html',
      'README.txt'
    ];
    const missingKit = want.filter((w) => !kitNames.includes(prefix + w));
    assert(!missingKit.length, '品牌包缺少：' + missingKit.join(', '));
    const kit = (n) => kitEntries.find((e) => e.name === prefix + n).data;
    const guide = kit('brand-guide.html').toString('utf8');
    assert(/^<!DOCTYPE html>/.test(guide) && guide.includes("default-src 'none'"), 'brand-guide.html 有 CSP');
    assert(
      !/<script/i.test(guide) && !/(?:src|href)=["']?(?:https?:)?\/\//i.test(guide),
      'brand-guide.html 不含脚本和外部资源'
    );
    assert(guide.includes('示例咖啡馆') && guide.includes('#2F6BFF'), 'brand-guide.html 含品牌名和色值');
    const kitTokens = JSON.parse(kit('colors/tokens.json').toString('utf8'));
    assert(kitTokens.color.primary.base.$value.hex === '#2f6bff', '品牌包 tokens');
    const logo4 = pngInfo(kit(logoPng(4)));
    assert(logo4.width === st.width * 4, '4× Logo 宽度 ' + logo4.width);
    checkCleanSvg(kit('logo/示例咖啡馆-logo.svg').toString('utf8'));
    assert(kit('README.txt').toString('utf8').includes('工具箱中枢'), 'README.txt 说明出处');
    const pyKit = pythonTestZip(kitZip.file);
    if (pyKit !== null) assert(pyKit === 'ok ' + kitNames.length, 'python testzip：' + pyKit);
    // Info-ZIP unzip 要能原样读出中文文件名（创建者写成 MS-DOS 时这里会变成乱码）
    const uz = unzipCheck(kitZip.file);
    if (uz) {
      assert(/No errors detected/.test(uz.test), 'unzip -t：' + uz.test);
      assert(uz.names.join('|') === kitNames.join('|'), 'unzip 读到的文件名：' + uz.names.slice(0, 2).join(', '));
    }
    await page.keyboard.press('Escape');
    pass(
      kitZip.name +
        '，' +
        kitNames.length +
        ' 个文件，' +
        Math.round(kitZip.buf.length / 1024) +
        ' KB' +
        (pyKit ? '，python: ' + pyKit : '') +
        (uz ? '，unzip -t 通过、中文文件名正确' : '，未找到 unzip')
    );

    // ========== 第 5 段：项目文件、缩略图列表、离开提醒 ==========
    await page.close();
    page = await openPage(ctx, errors, 'projects');

    step('项目列表：每个项目都有缩略图 / project list with thumbnails');
    await page.click('.tabs [data-view="projects"]');
    await page.waitForSelector('#projectsView .project-card');
    const total = (await appState(page)).projects;
    await page.waitForFunction(
      (n) => document.querySelectorAll('#projectsView .project-thumb img').length === n,
      total,
      { timeout: 10000 }
    );
    await shot(page, 'desktop-projects.png');
    pass(total + ' 个项目');

    step('项目 JSON：从列表导出，再导入为副本 / export project JSON and import it back');
    st = await appState(page);
    const projFile = await download(page, tmp, () =>
      page.click(`#projectsView .project-card [data-action="project-export"][data-id="${st.id}"]`)
    );
    const proj = JSON.parse(projFile.buf.toString('utf8'));
    assert(proj.format === 'brand-studio-project' && proj.version === 1 && proj.id === st.id, '项目文件头');
    assert(proj.doc.elements.length === st.count && proj.palette.colors.length >= 4, '项目文件内容');
    assert(projFile.name.endsWith('.brand.json'), '文件名：' + projFile.name);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('[data-action="project-import"]')
    ]);
    await chooser.setFiles(projFile.file);
    await page.waitForSelector('[data-dialog="choice"] [data-choice="copy"]');
    await page.click('[data-dialog="choice"] [data-choice="copy"]');
    await page.waitForFunction((n) => window.BrandStudio.app.store.list().length === n + 1, total);
    await page.waitForFunction((id) => window.BrandStudio.app.state.project.id !== id, st.id);
    const imported = await appState(page);
    assert(imported.name === st.name && imported.count === st.count, '导入的副本与原项目一致');
    pass(projFile.name + ' → 新 id ' + imported.id.slice(0, 6) + '…');

    step('导入格式不对的 JSON：拒绝并保持数据不变 / invalid JSON is rejected');
    await page.click('.tabs [data-view="projects"]');
    const [chooser2] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.click('[data-action="project-import"]')
    ]);
    await chooser2.setFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"format":"other"}')
    });
    await page.waitForSelector('[data-dialog="importError"]');
    await page.keyboard.press('Escape');
    assert((await appState(page)).projects === total + 1, '项目数不应变化');
    pass();

    step('未保存离开提醒（beforeunload）/ unsaved-leave warning');
    await page.click('.tabs [data-view="editor"]');
    await page.click('#canvasWrap', { position: { x: 5, y: 5 } });
    await page.evaluate(() => {
      const a = window.BrandStudio.app;
      a.doc().elements[0].x += 3;
      a.commit('move');
    });
    assert((await appState(page)).save === 'dirty', '修改后应显示未保存');
    const dialogType = new Promise((resolve) => page.once('dialog', (d) => d.accept().then(() => resolve(d.type()))));
    await page.close({ runBeforeUnload: true });
    const type = await Promise.race([dialogType, new Promise((r) => setTimeout(() => r('none'), 5000))]);
    assert(type === 'beforeunload', '应弹出离开确认，实际：' + type);
    pass();

    // ========== 第 6 段：深色主题 + 英文 ==========
    page = await openPage(ctx, errors, 'dark-en');

    step('设置：深色主题、English 界面 / settings: dark theme and English');
    await page.click('[data-action="open-help-menu"]');
    await page.waitForSelector('.menu [data-action="open-settings"]');
    await assertActionsBound(page, '帮助菜单');
    await page.click('.menu [data-action="open-settings"]');
    await page.waitForSelector('[data-dialog="settings"]');
    await page.click('[data-dialog="settings"] [data-action="settings-theme"][data-value="dark"]');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.click('[data-dialog="settings"] [data-action="settings-lang"][data-value="en"]');
    await page.waitForFunction(() => document.documentElement.lang === 'en');
    await page.keyboard.press('Escape');
    const tab = (await page.textContent('.tabs [data-view="editor"]')).trim();
    assert(tab === 'Logo editor', '英文页签：' + tab);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const lum =
      bg
        .match(/\d+/g)
        .slice(0, 3)
        .map(Number)
        .reduce((s, v) => s + v, 0) / 3;
    assert(lum < 80, '深色主题背景应为深色：' + bg);
    pass(tab + ' · ' + bg);

    step('英文界面下用横版胶囊模板新建项目：图层名与示例文字都是英文 / new English project from a wide template');
    await page.click('.tabs [data-view="projects"]');
    await page.click('#projectsView .page-head [data-action="project-new"]');
    await page.waitForSelector('[data-dialog="newProject"] #newName');
    await page.click('[data-dialog="newProject"] [data-action="new-template"][data-template="shop-pill"]');
    await page.waitForSelector('[data-action="new-template"][data-template="shop-pill"][aria-pressed="true"]');
    await page.click('[data-dialog="newProject"] [data-action="new-create"]');
    await page.waitForFunction(() => !document.querySelector('#viewEditor').hidden);
    st = await appState(page);
    els = await docElements(page);
    const enBrand = els.find((e) => e.role === 'brand');
    assert(st.width === 1200 && st.height === 400, '横版模板尺寸：' + st.width + '×' + st.height);
    assert(st.name === 'Sample Shop' && enBrand && enBrand.text === 'Sample Shop', '英文示例品牌名：' + st.name);
    assert(
      els.every((e) => !/[\u4e00-\u9fff]/.test(e.name)),
      '图层名应为英文：' + els.map((e) => e.name).join(', ')
    );
    await page.click(`#layersPanel [data-action="layer-select"][data-id="${enBrand.id}"]`);
    await page.waitForSelector('#propsPanel textarea[data-f="text.content"]');
    await page.waitForSelector('#saveStatus[data-state="saved"]');
    await shot(page, 'desktop-editor-dark-en.png');
    pass(st.name + ' · ' + els.map((e) => e.name).join(', '));

    step('英文界面下的色卡页与导出弹窗 / palette and export dialog in English');
    await page.click('.tabs [data-view="palette"]');
    await page.waitForSelector('#paletteView .swatch-card');
    const h1 = (await page.textContent('#paletteView h1')).trim();
    assert(h1 === 'Brand palette' || /palette/i.test(h1), '英文标题：' + h1);
    await page.click('[data-action="open-export"]');
    await page.waitForSelector('[data-dialog="export"]');
    const expTitle = (await page.textContent('[data-dialog="export"] h2')).trim();
    assert(/export/i.test(expTitle), '导出弹窗标题：' + expTitle);
    await page.keyboard.press('Escape');
    await page.close();
    pass(h1 + ' · ' + expTitle);

    await ctx.close();

    // ========== 第 7 段：手机布局 ==========
    step('手机布局（390×844）：画布、面板页签、属性面板 / phone layout');
    const mctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true,
      locale: 'zh-CN',
      colorScheme: 'light',
      acceptDownloads: true
    });
    const m = await openPage(mctx, errors, 'mobile');
    await skipWelcome(m);
    assert(await m.isVisible('.mobile-panel-tabs'), '手机上应显示面板页签');
    assert(!(await m.isVisible('.side.right')), '默认显示图层面板，属性面板收起');
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(overflow <= 0, '页面不应横向溢出：' + overflow + 'px');
    const fitBox = await m.locator('[data-action="zoom-fit"]').boundingBox();
    assert(fitBox && fitBox.x + fitBox.width <= 390, '缩放按钮应在屏幕内');
    await shot(m, 'mobile-editor.png');
    await m.click('.mobile-panel-tabs [data-panel="props"]');
    await m.waitForSelector('.side.right #propsPanel .panel-section', { state: 'visible' });
    await m.click('.tabs [data-view="palette"]');
    await m.waitForSelector('#paletteView .swatch-card');
    // 主题按钮依次切换：跟随系统 → 浅色 → 深色
    while ((await m.getAttribute('html', 'data-theme')) !== 'dark') await m.click('#themeBtn');
    await shot(m, 'mobile-palette-dark.png');
    await mctx.close();
    pass();

    step('没有控制台错误和未捕获异常 / no console errors or uncaught exceptions');
    assert(!errors.length, '\n  ' + errors.join('\n  '));
    pass();
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const sec = Math.round((Date.now() - t0) / 1000);
  if (shotsTaken.length) console.log('\n截图 / screenshots: ' + shotsTaken.join('、'));
  if (!pythonUsed)
    console.log('提示：没有找到 python3，ZIP 只用 Node 解析检查。/ python3 not found; ZIPs checked in Node only.');
  console.log(
    `\n浏览器冒烟测试：${results.length} 项全部通过（${sec} 秒）。/ Browser smoke test: all ${results.length} steps passed (${sec} s).`
  );
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e) => {
    console.log('失败 / failed');
    console.error(e && e.stack ? e.stack : e);
    const done = results.filter((r) => r.ok).length;
    console.log(`\n浏览器冒烟测试：第 ${done + 1} 项失败。/ Browser smoke test failed at step ${done + 1}.`);
    process.exitCode = 1;
  }
);
