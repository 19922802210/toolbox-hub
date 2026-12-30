'use strict';
/**
 * 接入体检：看一个模块接入设计系统到了哪一步，列出还要做的事。只读，不改任何文件。
 *
 *   node design-system/scripts/doctor.js <模块目录> [--json]
 *
 * 有 app.json 的按小程序检查，有 index.html 的按网页模块检查（规则来自 docs/INTEGRATION.md）。
 * 结果分三种：✓ 通过；✗ 需要处理（有一项就退出码 1）；· 提示，不影响退出码。参数写错时退出码 2。
 */
const fs = require('fs');
const path = require('path');
const { sync, listComponents, UsageError } = require('./sync');

const HEX = /#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/gi; // 计数用（match 全局匹配）
const HAS_HEX = /#[0-9a-f]{3}(?:[0-9a-f]{3})?\b/i; // 判断用（不带 g，没有 lastIndex 状态）
const SKIP_DIRS = new Set(['node_modules', 'vendor', '.git', 'miniprogram_npm', 'coverage', 'docs', 'test']);

function walk(root, exts, rel = '', out = []) {
  for (const name of fs.readdirSync(path.join(root, rel))) {
    const r = rel ? rel + '/' + name : name;
    const st = fs.statSync(path.join(root, r));
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(root, exts, r, out);
    } else if (exts.some((e) => name.endsWith(e))) out.push(r);
  }
  return out;
}

const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (root, rel) => fs.existsSync(path.join(root, rel));
const stripComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** 设计系统自己的文件（同步过来的），体检时跳过 */
function isKitFile(rel) {
  return /^(components\/dl-[\w-]+\/|styles\/dl-[\w-]+\.wxss$|utils\/dl-(ui|tokens|chart)\.js$|behaviors\/dl-theme\.js$)/.test(
    rel
  );
}

/** 统计写死的颜色，返回 { total, files: [[文件, 次数]] }（按次数从多到少） */
function hexCount(root, files) {
  const files2 = [];
  let total = 0;
  for (const f of files) {
    const n = (stripComments(read(root, f)).match(HEX) || []).length;
    if (n) {
      files2.push([f, n]);
      total += n;
    }
  }
  files2.sort((a, b) => b[1] - a[1]);
  return { total, files: files2 };
}

function hexHint(h, how) {
  const top = h.files
    .slice(0, 4)
    .map(([f, n]) => `${f}（${n}）`)
    .join('、');
  return { level: 'hint', text: `${h.total} 处写死的颜色：${top}${h.files.length > 4 ? ' 等' : ''}`, fix: how };
}

/** 同步检查：只看模块已经用到的组件，版本文件不算（选部分组件时哈希本来就不同） */
function syncCheck(kind, root, opts) {
  const res = sync(kind, root, Object.assign({ check: true }, opts));
  const stale = res.stale.filter((f) => !/(^|\/)(VERSION|dl-ui\.VERSION)$/.test(f));
  return { files: res.files.length - 1, stale };
}

/* ---------------- 小程序 ---------------- */
function importsTokens(root, file, seen = new Set()) {
  if (seen.has(file) || !exists(root, file)) return false;
  seen.add(file);
  const css = stripComments(read(root, file));
  for (const m of css.matchAll(/@import\s+["']([^"']+)["']/g)) {
    const ref = m[1].startsWith('/') ? m[1].slice(1) : path.posix.join(path.posix.dirname(file), m[1]);
    const target = path.posix.normalize(ref);
    if (/(^|\/)dl-tokens\.wxss$/.test(target)) return true;
    if (importsTokens(root, target, seen)) return true;
  }
  return false;
}

function checkMiniprogram(root) {
  const items = [];
  const app = JSON.parse(read(root, 'app.json'));
  const present = listComponents().filter((c) => exists(root, `components/${c}/index.json`));

  if (!present.length || !exists(root, 'utils/dl-ui.js')) {
    items.push({
      level: 'fail',
      text: '还没有同步设计系统的组件库',
      fix: 'node design-system/scripts/sync.js mp <目录>（INTEGRATION.md 第 1 步）'
    });
  } else {
    const r = syncCheck('mp', root, { components: present });
    items.push(
      r.stale.length
        ? {
            level: 'fail',
            text: `组件库有 ${r.stale.length} 个文件和设计系统不一致：${r.stale.slice(0, 3).join('、')}${r.stale.length > 3 ? ' 等' : ''}`,
            fix:
              present.length === listComponents().length
                ? 'node design-system/scripts/sync.js mp <目录>'
                : `node design-system/scripts/sync.js mp <目录> --components ${present.join(',')}`
          }
        : { level: 'ok', text: `组件库已同步且是最新（${present.length} 个组件，${r.files} 个文件）` }
    );
  }

  items.push(
    importsTokens(root, 'app.wxss')
      ? { level: 'ok', text: 'app.wxss 引入了 dl-tokens.wxss（新色板和旧变量名别名）' }
      : {
          level: 'fail',
          text: 'app.wxss 没有引入 dl-tokens.wxss，页面还是旧色板',
          fix: '把模块原来的主题文件换成 @import "./dl-tokens.wxss";（INTEGRATION.md 第 2 步）'
        }
  );

  items.push(
    app.darkmode === true
      ? { level: 'ok', text: 'app.json 打开了 darkmode' }
      : {
          level: 'fail',
          text: 'app.json 没有打开 "darkmode": true，跟随系统深色不会生效',
          fix: 'app.json 加 "darkmode": true'
        }
  );

  const win = app.window || {};
  const hardWindow = ['navigationBarBackgroundColor', 'backgroundColor'].filter((k) => /^#/.test(String(win[k] || '')));
  items.push(
    hardWindow.length || !app.themeLocation
      ? {
          level: 'fail',
          text: `原生导航栏和窗口颜色没有跟主题走：${hardWindow.map((k) => `window.${k} = ${win[k]}`).join('，') || '缺少 themeLocation'}`,
          fix: 'sync.js mp <目录> --theme-json，app.json 加 "themeLocation": "theme.json"，颜色写成 @navBg、@bg 等变量（INTEGRATION.md 第 2 步）'
        }
      : { level: 'ok', text: '原生导航栏和窗口颜色来自 theme.json' }
  );

  const js = walk(root, ['.js']).filter((f) => !isKitFile(f));
  const hardNav = js.filter((f) => {
    const src = read(root, f);
    return /setNavigationBarColor|setBackgroundColor/.test(src) && HAS_HEX.test(src.replace(/\/\/.*$/gm, ''));
  });
  if (hardNav.length)
    items.push({
      level: 'hint',
      text: `代码里写死了导航栏 / 窗口颜色：${hardNav.join('、')}`,
      fix: "改成 require('./dl-ui').applyWindow(theme)，颜色跟设计系统一致"
    });

  if (app.tabBar && app.tabBar.custom) {
    const wxml = exists(root, 'custom-tab-bar/index.wxml') ? read(root, 'custom-tab-bar/index.wxml') : '';
    items.push(
      /<dl-tabbar\b/.test(wxml)
        ? { level: 'ok', text: '自定义 tabBar 用的是 dl-tabbar' }
        : {
            level: 'fail',
            text: '自定义 tabBar 还是模块自己的样式',
            fix: 'custom-tab-bar/index.wxml 换成 <dl-tabbar …/>（INTEGRATION.md 第 3 步）'
          }
    );
  }

  const pages = (app.pages || []).filter((p) => exists(root, p + '.wxml'));
  const themed = pages.filter((p) => /<page-meta[^>]*dlThemeStyle/.test(read(root, p + '.wxml')));
  items.push({
    level: 'hint',
    text: `${themed.length} / ${pages.length} 个页面用了主题行为（page-meta 注入，可选）`,
    fix: themed.length < pages.length ? '想让「我的 → 外观」里的手动选择作用到整页时再加（INTEGRATION.md 第 6 步）' : ''
  });

  const h = hexCount(
    root,
    walk(root, ['.wxss']).filter((f) => !isKitFile(f))
  );
  if (h.total) items.push(hexHint(h, '能用令牌的换成 var(--c-…)；二维码底色这类必须固定的保留'));
  return { kind: 'mp', items };
}

/* ---------------- 网页 ---------------- */
function checkWeb(root) {
  const items = [];
  const html = read(root, 'index.html');
  const adapterLinked = /vendor\/dl-ui\/dl-adapter\.css/.test(html);

  if (!exists(root, 'vendor/dl-ui/dl-ui.css')) {
    items.push({
      level: 'fail',
      text: '还没有同步设计系统',
      fix: 'node design-system/scripts/sync.js web <目录>（INTEGRATION.md 网页第 1 步）'
    });
  } else {
    const r = syncCheck('web', root, { adapter: adapterLinked || exists(root, 'vendor/dl-ui/dl-adapter.css') });
    items.push(
      r.stale.length
        ? {
            level: 'fail',
            text: `vendor/dl-ui/ 有 ${r.stale.length} 个文件和设计系统不一致：${r.stale.join('、')}`,
            fix: 'node design-system/scripts/sync.js web <目录>' + (adapterLinked ? ' --adapter' : '')
          }
        : { level: 'ok', text: `vendor/dl-ui/ 已同步且是最新（${r.files} 个文件）` }
    );
  }

  // 打印样式（media="print"）不参与先后顺序
  const links = [...html.matchAll(/<link\b[^>]*rel=["']?stylesheet[^>]*>/gi)]
    .filter((m) => !/media=["']?print/i.test(m[0]))
    .map((m) => (m[0].match(/href=["']?([^"'\s>]+)/i) || [])[1] || '');
  const kitAt = (name) => links.findIndex((h) => h.endsWith('vendor/dl-ui/' + name));
  const isOwn = (h) => !/vendor\/dl-ui\//.test(h);
  const js = walk(root, ['.js']);
  const sources = [html].concat(js.map((f) => read(root, f)));
  const usesIcons = sources.some((t) => /\bdl-icon\b|DlUI\.icon\(/.test(t));
  const usesDlUI = sources.some((t) => /\bDlUI\./.test(t));
  const hasScript = /<script\b[^>]*src=["']?[^"'>]*vendor\/dl-ui\/dl-ui\.js/i.test(html);

  const missing = ['dl-tokens.css', 'dl-ui.css'].filter((n) => kitAt(n) < 0);
  const firstOwn = links.findIndex(isOwn);
  if (missing.length) {
    items.push({
      level: 'fail',
      text: `index.html 没有引入 ${missing.join('、')}`,
      fix: '按 dl-tokens.css → dl-ui.css → dl-icons.css → 模块自己的样式的顺序引入（INTEGRATION.md 网页第 2 步）'
    });
  } else if (firstOwn >= 0 && firstOwn < Math.max(kitAt('dl-tokens.css'), kitAt('dl-ui.css'))) {
    items.push({
      level: 'fail',
      text: '模块自己的样式写在设计系统前面，会被设计系统覆盖',
      fix: '设计系统的样式放在最前面'
    });
  } else {
    items.push({ level: 'ok', text: 'index.html 按顺序引入了设计系统的样式' });
  }
  if (kitAt('dl-icons.css') < 0)
    items.push(
      usesIcons
        ? {
            level: 'fail',
            text: '页面用到了 dl-icon，但 index.html 没有引入 dl-icons.css',
            fix: '在 dl-ui.css 后面引入 vendor/dl-ui/dl-icons.css'
          }
        : { level: 'hint', text: '没有引入 dl-icons.css（用到设计系统的图标时再加）' }
    );
  if (adapterLinked) {
    const lastOwn = links.reduce((at, h, i) => (isOwn(h) ? i : at), -1);
    items.push(
      kitAt('dl-adapter.css') < lastOwn
        ? {
            level: 'fail',
            text: 'dl-adapter.css 要放在模块自己的样式后面才能生效',
            fix: '把它挪到模块样式之后（打印样式除外）'
          }
        : { level: 'ok', text: '旧页面适配层 dl-adapter.css 放在模块样式之后' }
    );
  }

  if (hasScript) {
    items.push({ level: 'ok', text: 'index.html 引入了 dl-ui.js' });
    items.push(
      sources.some((t) => /DlUI\.theme\.init\(/.test(t))
        ? { level: 'ok', text: '启动时调用了 DlUI.theme.init()' }
        : {
            level: 'fail',
            text: '没有调用 DlUI.theme.init()，保存的浅色 / 深色选择不会生效',
            fix: '模块启动时调用一次 DlUI.theme.init()（INTEGRATION.md 网页第 5 步）'
          }
    );
  } else if (usesDlUI) {
    items.push({
      level: 'fail',
      text: '代码里用了 DlUI，但 index.html 没有引入 vendor/dl-ui/dl-ui.js',
      fix: '在模块脚本之前加 <script src="vendor/dl-ui/dl-ui.js"></script>'
    });
  } else {
    items.push({
      level: 'hint',
      text: '没有用 dl-ui.js：主题切换、toast、确认框、空 / 加载 / 错误状态还是模块自己的实现',
      fix: '需要统一时换成 DlUI.theme / toast / confirm / state（INTEGRATION.md 网页第 5、6 步）'
    });
  }

  // CSP 的值里有 'self' 这样的单引号，按开头的引号找结尾，meta 的属性先后顺序不限
  const cspTag = (html.match(/<meta\b[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/i) || [])[0];
  const csp = cspTag ? (cspTag.match(/\bcontent=(["'])([\s\S]*?)\1/i) || [])[2] : null;
  if (csp) {
    const img =
      (csp.match(/(?:^|;)\s*img-src\s+([^;]+)/i) || csp.match(/(?:^|;)\s*default-src\s+([^;]+)/i) || [])[1] || '';
    items.push(
      /\bdata:/.test(img)
        ? { level: 'ok', text: 'CSP 的 img-src 允许 data:（图标用 data URL 遮罩）' }
        : {
            level: 'fail',
            text: 'CSP 的 img-src 不允许 data:，图标会全部显示不出来',
            fix: "img-src 加上 data:（例如 img-src 'self' data:）"
          }
    );
  }

  const h = hexCount(root, walk(root, ['.css']));
  if (h.total)
    items.push(
      hexHint(
        h,
        adapterLinked
          ? '适配层已经接管了常见变量和类名；剩下能用令牌的换成 var(--c-…)'
          : '能用令牌的换成 var(--c-…)；或者先用 sync.js web <目录> --adapter 套适配层'
      )
    );
  return { kind: 'web', items };
}

function doctor(dir) {
  if (!dir) throw new UsageError('缺少模块目录');
  const root = path.resolve(dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) throw new UsageError('目录不存在：' + dir);
  if (fs.existsSync(path.join(root, 'app.json'))) return checkMiniprogram(root);
  if (fs.existsSync(path.join(root, 'index.html'))) return checkWeb(root);
  throw new UsageError('认不出模块类型：既没有 app.json（小程序），也没有 index.html（网页）');
}

const MARK = { ok: '✓', fail: '✗', hint: '·' };

function main(argv) {
  const json = argv.includes('--json');
  const pos = argv.filter((a) => a !== '--json');
  const bad = pos.find((a) => a.startsWith('--'));
  try {
    if (bad) throw new UsageError('不认识的参数：' + bad);
    const res = doctor(pos[0]);
    const fails = res.items.filter((i) => i.level === 'fail').length;
    if (json) console.log(JSON.stringify(res, null, 2));
    else {
      console.log(`接入体检：${path.basename(path.resolve(pos[0]))}（${res.kind === 'mp' ? '小程序' : '网页'}）`);
      for (const it of res.items) {
        console.log(`${MARK[it.level]} ${it.text}`);
        if (it.fix && it.level !== 'ok') console.log(`   → ${it.fix}`);
      }
      console.log(fails ? `结果：${fails} 项需要处理` : '结果：没有需要处理的项');
    }
    return fails ? 1 : 0;
  } catch (e) {
    if (e instanceof UsageError) {
      console.error('参数错误：' + e.message);
      console.error('用法：node design-system/scripts/doctor.js <模块目录> [--json]');
      return 2;
    }
    throw e;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));

module.exports = { doctor, main };
