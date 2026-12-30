#!/usr/bin/env node
'use strict';
/**
 * 设计令牌构建：node design-system/scripts/build.js [--check]
 *
 * 读 tokens.js 与 icons.js，生成：
 *   web/dl-tokens.css                      网页用 CSS 变量（:root 浅色、跟随系统深色、[data-theme] 手动切换）
 *   web/dl-icons.css                       网页图标类（.dl-icon.i-名称）
 *   miniprogram/styles/dl-tokens.wxss      小程序 CSS 变量（page 浅色、跟随系统深色、.theme-light / .theme-dark）
 *   miniprogram/components/dl-icon/icons.wxss  小程序图标类
 *   miniprogram/utils/dl-tokens.js         同一份数值的 JS 版（导航栏取色、canvas、page-meta 注入）
 *   miniprogram/theme.json                 原生导航栏、窗口背景、tabBar 的深浅色（app.json 用 @变量 引用）
 *   docs/tokens.md / docs/tokens.en.md     令牌表与对比度报告（中文 / 英文）
 *   gallery/icon-names.js                  组件展示页用的图标清单
 *
 * --check：不写文件，只比对；产物过期或对比度不达标时退出码 1（npm test 会跑）。
 * 只依赖 Node 内置模块；如果能找到仓库根目录装的 Prettier，就用它格式化产物，保证 format:check 通过。
 */
const fs = require('fs');
const path = require('path');
const tokens = require('../tokens');
const icons = require('../icons');

const ROOT = path.resolve(__dirname, '..');
const HEADER = '/* 自动生成，请勿手改。来源：design-system/tokens.js，命令：node design-system/scripts/build.js */\n';

/* ---------------- 颜色与对比度 ---------------- */

/**
 * 解析颜色：#rgb、#rrggbb、#rrggbbaa、rgb()、rgba()。不认识的格式返回 null。
 * 令牌里用别的写法（hsl、颜色名）时，checkContrast 会带上令牌名报错，而不是在后面抛看不懂的 TypeError。
 */
function parseColor(str) {
  const s = String(str).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return { r, g, b, a: 1 };
  }
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  }
  m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(s);
  if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] };
  return null;
}

/** 解析令牌里的颜色，失败时报出是哪个令牌（审查 U-09） */
function tokenColor(name, ti) {
  const raw = tokens.color[name] && tokens.color[name][ti];
  const c = parseColor(raw);
  if (!c)
    throw new Error(
      `令牌 --c-${name}（${ti === 0 ? '浅色' : '深色'}）的颜色写法不支持：${raw}；请用 #rrggbb、#rgb、#rrggbbaa 或 rgb()/rgba()`
    );
  return c;
}

/** 半透明颜色叠到底色上，得到实色 */
function flatten(fg, bg) {
  if (fg.a >= 1) return fg;
  return {
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1
  };
}

/** WCAG 2.1 相对亮度 */
function luminance({ r, g, b }) {
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function checkContrast() {
  const rows = [];
  const failures = [];
  for (const [fgName, bgName, min, note, noteEn] of tokens.contrastRules) {
    for (const [ti, theme] of [
      [0, '浅色'],
      [1, '深色']
    ]) {
      const bgRaw = tokens.color[bgName] && tokens.color[bgName][ti];
      const fgRaw = tokens.color[fgName] && tokens.color[fgName][ti];
      if (!bgRaw || !fgRaw) {
        failures.push(`对比度规则引用了不存在的令牌：${fgName} / ${bgName}`);
        continue;
      }
      const pageBg = tokenColor('bg-page', ti);
      const bg = flatten(tokenColor(bgName, ti), pageBg);
      const fg = flatten(tokenColor(fgName, ti), bg);
      const ratio = contrast(fg, bg);
      const ok = ratio + 1e-9 >= min;
      rows.push({ fgName, bgName, theme, themeEn: ti ? 'dark' : 'light', ratio, min, ok, note, noteEn });
      if (!ok) failures.push(`${theme} ${fgName} 在 ${bgName} 上对比度 ${ratio.toFixed(2)}，低于 ${min}（${note}）`);
    }
  }
  return { rows, failures };
}

/* ---------------- CSS 变量 ---------------- */

const px = (n) => (n === 0 ? '0' : `${n}px`);
const spaceKey = (k) => String(k).replace('.', '_');

function colorVars(ti) {
  const out = [];
  for (const [name, pair] of Object.entries(tokens.color)) out.push([`--c-${name}`, pair[ti]]);
  for (const [name, pair] of Object.entries(tokens.gradient)) out.push([`--g-${name}`, pair[ti]]);
  for (const [name, pair] of Object.entries(tokens.shadow)) out.push([`--shadow-${name}`, pair[ti]]);
  return out;
}

function staticVars() {
  const out = [];
  for (const [k, v] of Object.entries(tokens.space)) out.push([`--sp-${spaceKey(k)}`, px(v)]);
  for (const [k, v] of Object.entries(tokens.radius)) out.push([`--r-${k}`, px(v)]);
  for (const [k, v] of Object.entries(tokens.font)) out.push([`--font-${k}`, v]);
  for (const [k, [size, lh]] of Object.entries(tokens.type)) {
    out.push([`--fs-${k}`, px(size)]);
    out.push([`--lh-${k}`, px(lh)]);
  }
  for (const [k, v] of Object.entries(tokens.weight)) out.push([`--fw-${k}`, String(v)]);
  for (const [k, v] of Object.entries(tokens.motion.duration)) out.push([`--dur-${k}`, `${v}ms`]);
  for (const [k, v] of Object.entries(tokens.motion.easing)) out.push([`--ease-${k}`, v]);
  for (const [k, v] of Object.entries(tokens.zIndex)) out.push([`--z-${k}`, String(v)]);
  for (const [k, v] of Object.entries(tokens.layout)) out.push([`--${k}`, px(v)]);
  return out;
}

const block = (selector, vars, extra = []) =>
  `${selector} {\n${vars
    .concat(extra)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join('\n')}\n}\n`;

function buildWebTokens() {
  const light = colorVars(0);
  const dark = colorVars(1);
  let css = HEADER;
  css +=
    '/*\n * 主题：默认跟随系统；<html data-theme="light|dark"> 手动指定（dl-ui.js 的 DlUI.theme.set 会写这个属性）。\n */\n';
  css += block(':root', staticVars().concat(light), [['color-scheme', 'light']]);
  css += '@media (prefers-color-scheme: dark) {\n';
  css += block(":root:not([data-theme='light'])", dark, [['color-scheme', 'dark']])
    .split('\n')
    .map((l) => (l ? '  ' + l : l))
    .join('\n');
  css += '}\n';
  css += block(":root[data-theme='dark']", dark, [['color-scheme', 'dark']]);
  return css;
}

function buildMpTokens() {
  const light = colorVars(0);
  const dark = colorVars(1);
  const mpStatic = staticVars().concat([
    // 浮动 tabBar 占位：内容高 + 上下间距 + 底部安全区。tab 页底部留白直接用它。
    ['--tabbar-space', 'calc(var(--tabbar-h) + var(--tabbar-gap) * 2 + env(safe-area-inset-bottom))']
  ]);
  // 旧变量别名要跟着每个主题块一起声明：var() 在声明它的元素上就算好了值再继承，
  // 只写在 page 上的话，节点挂 .theme-dark 时旧变量还是浅色的值
  const legacy = Object.entries(tokens.legacyAlias);
  let css = HEADER;
  css += '/*\n * 主题机制（见 design-system/docs/DESIGN-SYSTEM.md §2）：\n';
  css += ' *   1. page 默认浅色；app.json 开 "darkmode": true 后，跟随系统的深色由媒体查询生效；\n';
  css +=
    ' *   2. 用户手动选了浅 / 深色时，页面用 <page-meta page-style="{{dlThemeStyle}}"> 注入整套变量（优先级最高）；\n';
  css += ' *   3. 也可以在节点上挂 .theme-light / .theme-dark 局部强制某个主题（兼容旧页面写法）。\n */\n';
  css += block('page', mpStatic);
  css += block('page,\n.theme-light', light, [['--theme', 'light']].concat(legacy));
  css += '@media (prefers-color-scheme: dark) {\n';
  css += block('page', dark, [['--theme', 'dark']].concat(legacy))
    .split('\n')
    .map((l) => (l ? '  ' + l : l))
    .join('\n');
  css += '}\n';
  css += block('.theme-dark', dark, [['--theme', 'dark']].concat(legacy));
  css += block('.theme-light', light, [['--theme', 'light']].concat(legacy));
  return css;
}

/* ---------------- 图标 ---------------- */

function svgToDataUri(svg) {
  // base64 比 URL 编码稳妥：WXSS 里不用处理 # 和引号
  return 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
}

function iconClasses(selector) {
  let css = '';
  for (const [name, svg] of Object.entries(icons.svgs)) {
    css += `${selector}.i-${name} {\n  --dl-icon: url('${svgToDataUri(svg)}');\n}\n`;
  }
  return css;
}

function buildWebIcons() {
  let css = HEADER;
  css += '/* 图标：<i class="dl-icon i-home" aria-hidden="true"></i>。颜色跟随 color，大小跟随 font-size（1em）。 */\n';
  css +=
    '.dl-icon {\n  display: inline-block;\n  flex-shrink: 0;\n  width: 1em;\n  height: 1em;\n  vertical-align: -0.125em;\n' +
    '  background-color: currentColor;\n  -webkit-mask: var(--dl-icon) center / contain no-repeat;\n  mask: var(--dl-icon) center / contain no-repeat;\n}\n';
  css += iconClasses('.dl-icon');
  return css;
}

function buildMpIcons() {
  let css = HEADER;
  css +=
    '/* 图标遮罩：背景色取 currentColor，颜色跟随 color，深浅主题自动适配。每个图标的数据只写一次（--dl-icon）。 */\n';
  css +=
    '.dl-i {\n  display: block;\n  width: 100%;\n  height: 100%;\n  background-color: currentColor;\n' +
    '  -webkit-mask: var(--dl-icon) center / contain no-repeat;\n  mask: var(--dl-icon) center / contain no-repeat;\n}\n';
  css += iconClasses('.dl-i');
  return css;
}

/* ---------------- JS 令牌（小程序） ---------------- */

function buildMpTokensJs() {
  const toObj = (pairs) => Object.fromEntries(pairs);
  const light = toObj(colorVars(0));
  const dark = toObj(colorVars(1));
  const styleString = (obj) =>
    Object.entries(obj)
      .map(([k, v]) => `${k}:${v}`)
      .join(';');
  const data = {
    style: { light: styleString(light) + ';--theme:light', dark: styleString(dark) + ';--theme:dark' },
    color: {
      light: Object.fromEntries(Object.entries(tokens.color).map(([k, v]) => [k, v[0]])),
      dark: Object.fromEntries(Object.entries(tokens.color).map(([k, v]) => [k, v[1]]))
    },
    motion: tokens.motion,
    layout: tokens.layout,
    icons: Object.keys(icons.svgs)
  };
  return (
    '// 自动生成，请勿手改。来源：design-system/tokens.js，命令：node design-system/scripts/build.js\n' +
    "// 用法：const tokens = require('../utils/dl-tokens'); tokens.color.light['bg-page']\n" +
    'module.exports = ' +
    JSON.stringify(data, null, 2) +
    ';\n'
  );
}

/* ---------------- theme.json（小程序原生导航栏、窗口、tabBar 的深浅色） ---------------- */

function buildThemeJson() {
  const pick = (ti) => ({
    navBg: tokens.color['bg-page'][ti],
    navText: ti === 0 ? 'black' : 'white',
    bg: tokens.color['bg-page'][ti],
    bgText: ti === 0 ? 'dark' : 'light',
    tabColor: tokens.color['text-3'][ti],
    tabSelected: tokens.color['primary-text'][ti],
    tabBg: tokens.color['bg-card'][ti],
    tabBorder: ti === 0 ? 'black' : 'white'
  });
  return JSON.stringify({ light: pick(0), dark: pick(1) }, null, 2) + '\n';
}

/* ---------------- 文档 ---------------- */

const code = (v) => '`' + v + '`';

function buildDoc(report) {
  let md = '<!-- 自动生成，请勿手改。来源：design-system/tokens.js，命令：node design-system/scripts/build.js -->\n\n';
  md +=
    '# 设计令牌表\n\n[English](tokens.en.md)\n\n页面和组件只写语义变量（例如 `var(--c-text-2)`），不写色值。改色只改 `design-system/tokens.js`。\n\n';
  md += '## 颜色\n\n| 变量 | 浅色 | 深色 |\n|---|---|---|\n';
  for (const [name, [l, d]] of Object.entries(tokens.color)) md += `| \`--c-${name}\` | ${code(l)} | ${code(d)} |\n`;
  md += '\n## 渐变与阴影\n\n| 变量 | 浅色 | 深色 |\n|---|---|---|\n';
  for (const [name, [l, d]] of Object.entries(tokens.gradient)) md += `| \`--g-${name}\` | ${code(l)} | ${code(d)} |\n`;
  for (const [name, [l, d]] of Object.entries(tokens.shadow))
    md += `| \`--shadow-${name}\` | ${code(l)} | ${code(d)} |\n`;
  md += '\n## 间距（4px 栅格）\n\n| 变量 | 值 |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.space)) md += `| \`--sp-${spaceKey(k)}\` | ${px(v)} |\n`;
  md += '\n## 圆角\n\n| 变量 | 值 | 用途 |\n|---|---|---|\n';
  for (const [k, v] of Object.entries(tokens.radius))
    md += `| \`--r-${k}\` | ${px(v)} | ${tokens.radiusUsage[k] || ''} |\n`;
  md += '\n## 字号\n\n| 变量 | 字号 / 行高 |\n|---|---|\n';
  for (const [k, [s, l]] of Object.entries(tokens.type)) md += `| \`--fs-${k}\` / \`--lh-${k}\` | ${s}px / ${l}px |\n`;
  md += '\n## 动效\n\n| 变量 | 值 |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.motion.duration)) md += `| \`--dur-${k}\` | ${v}ms |\n`;
  for (const [k, v] of Object.entries(tokens.motion.easing)) md += `| \`--ease-${k}\` | \`${v}\` |\n`;
  md += '\n## 层级\n\n| 变量 | 值 |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.zIndex)) md += `| \`--z-${k}\` | ${v} |\n`;
  md += '\n## 布局\n\n| 变量 | 值 |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.layout)) md += `| \`--${k}\` | ${px(v)} |\n`;
  md += '| `--tabbar-space`（仅小程序） | tabBar 高 + 上下间距 + 底部安全区 |\n';
  md += '\n## 旧变量别名（仅小程序）\n\n兼容 dinglaoban-toolbox 系列项目的变量名，旧页面不改代码也能用上新色板。\n\n';
  md += '| 旧变量 | 指向 |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.legacyAlias)) md += `| \`${k}\` | \`${v}\` |\n`;
  md += '\n## 对比度报告\n\n按 WCAG 2.1 相对亮度公式计算，半透明色先叠到底色上。构建时不达标直接报错。\n\n';
  md += '| 前景 | 背景 | 主题 | 对比度 | 门槛 | 结果 | 说明 |\n|---|---|---|---|---|---|---|\n';
  for (const r of report.rows) {
    md += `| \`${r.fgName}\` | \`${r.bgName}\` | ${r.theme} | ${r.ratio.toFixed(2)} | ${r.min} | ${r.ok ? '通过' : '**不通过**'} | ${r.note} |\n`;
  }
  md += `\n## 图标\n\n共 ${Object.keys(icons.svgs).length} 个，来自 ${icons.source.name} ${icons.source.version}（${icons.source.license}）。`;
  md += '无后缀为线性，`-fill` 为实心（选中态），`-duo` 为双色（模块宫格）。\n\n';
  md += Object.keys(icons.svgs)
    .map((n) => '`' + n + '`')
    .join(' ');
  md += '\n';
  return md;
}

/** 英文令牌表：结构和 tokens.md 相同 */
function buildDocEn(report) {
  let md =
    '<!-- Generated, do not edit. Source: design-system/tokens.js, command: node design-system/scripts/build.js -->\n\n';
  md +=
    '# Design tokens\n\n[中文](tokens.md)\n\nPages and components use semantic variables only (for example `var(--c-text-2)`), never raw color values. To change a color, edit `design-system/tokens.js`.\n\n';
  md += '## Colors\n\n| Variable | Light | Dark |\n|---|---|---|\n';
  for (const [name, [l, d]] of Object.entries(tokens.color)) md += `| \`--c-${name}\` | ${code(l)} | ${code(d)} |\n`;
  md += '\n## Gradients and shadows\n\n| Variable | Light | Dark |\n|---|---|---|\n';
  for (const [name, [l, d]] of Object.entries(tokens.gradient)) md += `| \`--g-${name}\` | ${code(l)} | ${code(d)} |\n`;
  for (const [name, [l, d]] of Object.entries(tokens.shadow))
    md += `| \`--shadow-${name}\` | ${code(l)} | ${code(d)} |\n`;
  md += '\n## Spacing (4px grid)\n\n| Variable | Value |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.space)) md += `| \`--sp-${spaceKey(k)}\` | ${px(v)} |\n`;
  md += '\n## Radius\n\n| Variable | Value | Used for |\n|---|---|---|\n';
  for (const [k, v] of Object.entries(tokens.radius))
    md += `| \`--r-${k}\` | ${px(v)} | ${tokens.radiusUsageEn[k] || ''} |\n`;
  md += '\n## Type sizes\n\n| Variable | Size / line height |\n|---|---|\n';
  for (const [k, [s, l]] of Object.entries(tokens.type)) md += `| \`--fs-${k}\` / \`--lh-${k}\` | ${s}px / ${l}px |\n`;
  md += '\n## Motion\n\n| Variable | Value |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.motion.duration)) md += `| \`--dur-${k}\` | ${v}ms |\n`;
  for (const [k, v] of Object.entries(tokens.motion.easing)) md += `| \`--ease-${k}\` | \`${v}\` |\n`;
  md += '\n## Layers\n\n| Variable | Value |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.zIndex)) md += `| \`--z-${k}\` | ${v} |\n`;
  md += '\n## Layout\n\n| Variable | Value |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.layout)) md += `| \`--${k}\` | ${px(v)} |\n`;
  md += '| `--tabbar-space` (mini program only) | tab bar height + gaps above and below + bottom safe area |\n';
  md +=
    '\n## Legacy variable aliases (mini program only)\n\nKeep the variable names of the dinglaoban-toolbox projects working, so old pages get the new palette without code changes.\n\n';
  md += '| Legacy variable | Points to |\n|---|---|\n';
  for (const [k, v] of Object.entries(tokens.legacyAlias)) md += `| \`${k}\` | \`${v}\` |\n`;
  md +=
    '\n## Contrast report\n\nComputed with the WCAG 2.1 relative luminance formula; translucent colors are first composited onto their background. The build fails if any rule is not met.\n\n';
  md += '| Foreground | Background | Theme | Ratio | Minimum | Result | Note |\n|---|---|---|---|---|---|---|\n';
  for (const r of report.rows) {
    md += `| \`${r.fgName}\` | \`${r.bgName}\` | ${r.themeEn} | ${r.ratio.toFixed(2)} | ${r.min} | ${r.ok ? 'pass' : '**fail**'} | ${r.noteEn || r.note} |\n`;
  }
  md += `\n## Icons\n\n${Object.keys(icons.svgs).length} icons from ${icons.source.name} ${icons.source.version} (${icons.source.license}). `;
  md += 'No suffix means outline, `-fill` is filled (selected states), `-duo` is two-tone (module grids).\n\n';
  md += Object.keys(icons.svgs)
    .map((n) => '`' + n + '`')
    .join(' ');
  md += '\n';
  return md;
}

/* ---------------- 格式化 / 写出 / 比对 ---------------- */

function loadPrettier() {
  try {
    return require(require.resolve('prettier', { paths: [ROOT, path.join(ROOT, '..')] }));
  } catch (e) {
    return null;
  }
}

async function format(prettier, file, content) {
  if (!prettier || file.endsWith('.md')) return content;
  const options = (await prettier.resolveConfig(file)) || {};
  return prettier.format(content, { ...options, filepath: file });
}

function outputs(report) {
  return [
    [path.join(ROOT, 'web/dl-tokens.css'), buildWebTokens()],
    [path.join(ROOT, 'web/dl-icons.css'), buildWebIcons()],
    [path.join(ROOT, 'miniprogram/styles/dl-tokens.wxss'), buildMpTokens()],
    [path.join(ROOT, 'miniprogram/components/dl-icon/icons.wxss'), buildMpIcons()],
    [path.join(ROOT, 'miniprogram/utils/dl-tokens.js'), buildMpTokensJs()],
    [path.join(ROOT, 'miniprogram/theme.json'), buildThemeJson()],
    [path.join(ROOT, 'docs/tokens.md'), buildDoc(report)],
    [path.join(ROOT, 'docs/tokens.en.md'), buildDocEn(report)],
    [
      path.join(ROOT, 'gallery/icon-names.js'),
      '// 自动生成：组件展示页的图标清单\nwindow.DL_ICON_NAMES = ' + JSON.stringify(Object.keys(icons.svgs)) + ';\n'
    ]
  ];
}

/**
 * 没有 Prettier 时的比对：去掉空白、统一引号，只比内容不比排版。
 * 单独复制 design-system 文件夹运行 npm test 时（约定 §8：单测只依赖 Node 内置模块）找不到仓库根目录的 Prettier，
 * 按字节比对会把每个产物都报成「不一致」。令牌值、选择器、图标数据有任何改动，归一化后仍然不同
 * （只改大小写的改动除外）。
 * Without Prettier, compare content only (whitespace removed, quotes unified), so a standalone copy can run its tests.
 */
function normalizeForCompare(text) {
  // Prettier 会：改空白和换行、统一引号、去掉对象键的引号、去掉末尾逗号和右花括号前的分号、去掉小数末尾的 0、把 CSS 里的十六进制颜色改成小写
  return (
    String(text)
      .replace(/\s+/g, '')
      .replace(/"/g, "'")
      .replace(/'([A-Za-z_$][\w$]*)':/g, '$1:')
      .replace(/,([}\])])/g, '$1')
      .replace(/;}/g, '}')
      // 小数末尾的 0：0.20 → 0.2，1.0 → 1
      .replace(/(\d)\.(\d*?)0+(?!\d)/g, (m, a, b) => a + (b ? '.' + b : ''))
      .toLowerCase()
  );
}

async function main() {
  const check = process.argv.includes('--check');
  const report = checkContrast();
  const prettier = loadPrettier();
  let stale = 0;
  for (const [file, raw] of outputs(report)) {
    const content = await format(prettier, file, raw);
    const rel = path.relative(ROOT, file);
    if (check) {
      const cur = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
      const same =
        prettier || cur === null ? cur === content : normalizeForCompare(cur) === normalizeForCompare(content);
      if (!same) {
        stale += 1;
        console.error(`✗ ${rel} 与令牌不一致 / out of date, run: node design-system/scripts/build.js`);
      }
    } else {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
      console.log(`✓ ${rel}（${Buffer.byteLength(content)} 字节）`);
    }
  }
  if (check && !prettier) {
    console.log(
      '提示：没找到 Prettier，只比对了内容、没有比对排版（在仓库根目录 npm ci 后可以完整比对） / ' +
        'Prettier not found: compared content only, not formatting (run npm ci at the repository root for a full check)'
    );
  }
  for (const f of report.failures) console.error('✗ 对比度 / contrast: ' + f);
  console.log(`对比度 / contrast: ${report.rows.filter((r) => r.ok).length}/${report.rows.length} 项通过 passed`);
  return report.failures.length || stale ? 1 : 0;
}

if (require.main === module) {
  main().then(
    (code) => (process.exitCode = code),
    (e) => {
      console.error(e);
      process.exitCode = 1;
    }
  );
}

module.exports = {
  parseColor,
  tokenColor,
  contrast,
  luminance,
  flatten,
  checkContrast,
  svgToDataUri,
  outputs,
  normalizeForCompare
};
