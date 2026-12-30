# 模块接入设计系统

[English](INTEGRATION.en.md)

给各模块的作者（以及界面线自己）用的操作清单。每一步都能单独提交、单独回退。

先体检，看还差哪几步（只读，不改文件；有「✗」时退出码 1，可以放进模块的检查脚本）：

```bash
node design-system/scripts/doctor.js <模块目录>
```

小程序检查组件库是否同步且最新、`app.wxss` 是否引入 `dl-tokens.wxss`、`darkmode`、原生导航栏和窗口颜色、自定义 tabBar；网页检查 `vendor/dl-ui/` 是否最新、样式引入顺序、适配层位置、`dl-ui.js` 与 `DlUI.theme.init()`、CSP 的 `img-src` 是否允许 `data:`（图标要用）。写死的颜色、没接主题行为的页面作为提示列出。加 `--lang en` 输出英文，`--json` 同时带中英文。

## 小程序模块（以 dinglaoban-toolbox 系列为例）

在 dinglaoban-toolbox 小程序模板的本地副本上完整走过一遍（见下方「验证记录」）。

1. **同步组件库**

   ```bash
   node design-system/scripts/sync.js mp <小程序根目录>
   ```

   会覆盖同名的 `components/dl-empty`、`dl-error`、`dl-icon`、`dl-loading`、`dl-menu`、`dl-skeleton`、`dl-toast`（接口兼容，页面不用改），新增其余 `dl-*` 组件、`styles/dl-*.wxss`、`utils/dl-ui.js`、`utils/dl-tokens.js`、`utils/dl-chart.js`、`behaviors/dl-theme.js`。模块自己的 `dl-markdown`、`demo-banner` 等不动。

2. **换色板**：把模块原来的主题文件（例如 `styles/theme.wxss`）整个换成一行：

   ```css
   @import "./dl-tokens.wxss";
   ```

   旧变量名 `--bg`、`--card`、`--text`、`--primary`、`--code-bg`、`--bubble-user` 等在 `dl-tokens.wxss` 的每个主题块里都有别名，页面样式不用改。`app.wxss` 里 `page { background: #… }` 这类写死的颜色改成 `var(--c-bg-page)`。

   **原生导航栏和窗口也要换色**，否则顶部会留一条旧底色：
   - `sync.js mp <目录> --theme-json` 复制 `theme.json`，`app.json` 加 `"themeLocation": "theme.json"`，`window` 的颜色写成 `@navBg`、`@navText`、`@bg`、`@bgText`，`tabBar` 的 `color` / `selectedColor` 写成 `@tabColor` / `@tabSelected`（照抄本目录示例的 `app.json`）。
   - 代码里写死导航栏颜色的地方（例如 `utils/theme.js` 里的 `BG = { light: '#FFF7EE', … }` 和 `wx.setNavigationBarColor`）改成调用 `require('./dl-ui').applyWindow(theme)`。

3. **自定义 tabBar**：`custom-tab-bar/index.wxml` 换成

   ```xml
   <dl-tabbar list="{{list}}" selected="{{selected}}" bind:change="onChange" bind:reselect="onReselect" />
   ```

   `list` 每项 `{ pagePath, text, icon }`（`icon` 用设计系统的图标名，选中态自动用 `-fill`，图标集里没有实心版时继续用线性），`onChange` 里 `wx.switchTab(e.detail.item.pagePath)`。tab 页内容底部留白用 `--tabbar-space`。

   模块如果是靠根节点上的 `.theme-dark` 类切主题（没有用 `page-meta`），tabBar 不在页面根节点里面，拿不到深色变量：在 `custom-tab-bar/index.wxml` 外面包一层 `<view class="theme-{{theme}}">`，`index.wxss` 只留 `@import "../styles/theme.wxss";`，`theme` 沿用模块原来的主题监听。

4. **演示模式提示条**：`usingComponents` 里把 `demo-banner` 指向 `/components/dl-demo-banner/index`，页面上加 `url="/pages/setup/index"`（配置说明页）。

5. **语言**：模块切换界面语言时调用一次 `require('/utils/dl-ui').setLocale(lang)`，组件内置的「确定 / 取消 / 重试」等会跟着切。页面文案的写法可以参考示例小程序的 `data/i18n.js`（中英 key 一一对应，有测试检查）。

6. **主题（可选，推荐）**：页面加 `behaviors: [require('../../behaviors/dl-theme')]` 和第一行 `<page-meta page-style="{{dlThemeStyle}}" />`，用户在设置里选的浅色 / 深色就会作用到整页（包括弹层和 tabBar）；`setThemePref()` 写入的偏好所有页面自动同步。

7. **检查**：`node tools/wx-preview/shoot.js` 截浅色 / 深色，`node tools/wx-preview/audit.js` 做无假按钮巡检，报告放模块的 `docs/ui-audit.md`。

### 验证记录

- dinglaoban-toolbox 的小程序模板（`cloudbase-miniapp-ai-starter`）本地副本，第 1、2 步：首页、对话、工具箱、我的四个页面在 wx-preview 里渲染正常，浅色 / 深色都换成了新色板，聊天气泡、代码块、演示提示条通过旧变量别名生效，页面代码没有改动。
- dinglaoban-toolbox 的综合工具箱本地副本（A1 `miniapp-toolbox` 的来源），第 1～3 步：页面里用到 24 个 CSS 变量，其中 21 个颜色、阴影变量在设计系统里都有别名，另外 3 个动效变量由模块自己的 `app.wxss` 定义、不受影响；按上面的做法换了原生导航栏颜色和 tabBar 后，首页、对话、工具箱、我的、设置、JSON 工具、文案页浅色 / 深色正常；三个 tab 页 52 个可点元素巡检 0 缺方法 0 报错。这次发现 tab 用的 `image`、`toolbox` 没有实心图标（已补进图标集，`dl-tabbar` 也改成缺实心版时用线性），以及导航栏颜色需要单独换（已写进第 2 步）。
- 两份副本都不进仓库，也没有复制其中任何配置文件。

## 网页模块

1. **同步**：`node design-system/scripts/sync.js web <模块目录>`，产物在 `<模块>/vendor/dl-ui/`（根目录的 ESLint、Prettier、脱敏扫描都已排除 `vendor/`）。

2. **引入**（在模块自己的样式之前）：

   ```html
   <link rel="stylesheet" href="vendor/dl-ui/dl-tokens.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-ui.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-icons.css" />
   <script src="vendor/dl-ui/dl-ui.js"></script>
   ```

   CSP 需要 `img-src 'self' data:`（图标是 data URI 遮罩）；不需要 `'unsafe-inline'`。

3. **已经写好的页面先套适配层**（最快）：`sync.js web <模块> --adapter` 会多复制一份 `dl-adapter.css`，放在模块样式**之后**引入。它把 `.topbar .nav .btn .btn-primary .card .input .state .modal .toast .tbl .notice` 这些常见类名和 `--bg --card --text --muted --border --primary` 这些变量映射到设计系统，HTML 和 JS 不用改：顶栏毛玻璃、胶囊导航、橙色主按钮、卡片标题色条、带光圈的空状态、圆角弹窗、胶囊 toast，手机上底部导航变成浮动胶囊。类名不完全一样时把它复制成模块的 `css/ui-polish.css` 再删改。

   在 dinglaoban-toolbox 的「商场物业办公工具台」副本上验证过：首页、排班表桌面 1280 宽与手机 390 宽深色都正常。

4. **映射变量**：模块原有的颜色变量指向设计令牌，例如

   ```css
   :root {
     --brand: var(--c-primary);
     --surface: var(--c-bg-card);
     --ink: var(--c-text-1);
   }
   ```

   深色模式由 `dl-tokens.css` 处理（跟随系统 + `<html data-theme>`），模块自己的深色变量可以删掉。

5. **主题切换**：启动时 `DlUI.theme.init()`；设置里用 `DlUI.theme.set('system' | 'light' | 'dark')`。如果模块原来有自己的主题开关，把它的回调改成调用 `DlUI.theme.set`，保持一个存储键（`dl-theme`）。

6. **三态与反馈**：列表区域用 `DlUI.state()`，按钮用 `DlUI.busy()` 防重复点击，危险操作用 `DlUI.confirm({ danger: true })`，结果用 `DlUI.toast()`。

7. **手机底部 tab**：页面主导航在 900px 以下用 `.dl-tabbar`，以上用 `.dl-sidebar`（`.dl-app--sidebar` 布局会自动切换）。

8. **检查**：`node tools/wx-preview/web-shot.js <模块>/index.html --out <模块>/docs/screenshots/<名字>.png --width 390 --height 844 --theme dark`，桌面再截一张 1280 宽。页面跟随浏览器语言时，加 `--locale en-US` 截英文版。

## 分支与 PR（界面线怎么接入主建设的模块）

规则见 [D-25](DECISIONS.md)：

1. 模块已经合入 `main`：从 `main` 切出 `ui/<模块文件夹>`（例如 `ui/miniapp-toolbox`），PR 指向 `main`。
2. 模块还没合入：从对应的 `hub/*` 分支切出，PR 的基线设成那个 `hub/*` 分支，这样 PR 里只显示界面改动；PR 描述写明「不要合进 `hub/*`」，等模块合入 `main` 后把基线改成 `main`。
3. 界面线不往任何 `hub/*` 分支推送提交，也不改模块的功能代码；需要改功能时在 PR 里列出来，交给主建设处理。
4. 每个模块的 PR 带上：同步后的 `vendor/dl-ui/`（网页）或 `dl-*` 组件（小程序）、页面样式调整、`docs/screenshots/` 下的浅色 / 深色截图（模块有英文界面时再加一套英文截图给 README.en.md）、`docs/ui-audit.md` 巡检报告，以及 README / README.en 截图表的更新。PR 说明中英双语。
5. 指向 `hub/*` 的 PR 合并前，那个 `hub/*` 已经合进 `main` 的话，改动到不了 `main`：从 `main` 新切分支、cherry-pick 同一个提交重开 PR（[D-32](DECISIONS.md)）。

### 接入记录（收尾）

收尾阶段按 [D-29](DECISIONS.md) 只换色板，网页模块的主色按 [D-30](DECISIONS.md) 用 `primary-text`。每个模块都跑了自己的单测、端到端测试（网页）或 `tools/wx-preview` 巡检（小程序），并重拍了 README 截图。

| 模块 | PR | 改了什么 | 界面检查 |
|---|---|---|---|
| A1 综合工具箱 `miniapp-toolbox` | #14（随 #7 进 `main`） | `styles/theme.wxss`、`dl-icon` 颜色表、窗口与 tabBar 颜色，修了英文截图 | 34 页 310 个可点元素巡检，0 缺方法 0 报错，8 个 ⚠ 人工确认 |
| A2 CloudBase AI Starter `cloudbase-miniapp-ai-starter` | #21（接替 #16） | 同 A1 | 24 页 205 个可点元素巡检，0 缺方法 0 报错，6 个 ⚠ 人工确认 |
| A3 物业办公工具台 `property-office-desk` | #17 | 三个 token 块，模块自带的对比度测试全过 | 端到端 25 步，37 个界面的按钮检查 |
| B11 AI 聊天工作台 `ai-chat-workbench` | #20 | token 块、代码块和 toast 的写死颜色、橙色图标 | 端到端 31 步，含设置页无假按钮 |
| B8 智能排班求解器 `shift-scheduler` | #23 | token 块、7 处写死颜色、橙色图标 | 端到端 56 项 |
| B12 物业安全巡检 `patrol-pwa` | #24 | token 块、大字号覆盖、应用图标、`theme-color`，更新 Service Worker 指纹 | 端到端 20 步 |

网页模块的端到端测试在本仓库里这样跑：`PLAYWRIGHT_CORE_PATH` 指向 `tools/wx-preview/node_modules/playwright-core`，中文字体用 `FONTCONFIG_FILE=tools/wx-preview/.cache/fonts.conf`（字体由 `tools/wx-preview` 下载），否则截图里的中文是空的。
