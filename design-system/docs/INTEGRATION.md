# 模块接入设计系统

给各模块的作者（以及界面线自己）用的操作清单。每一步都能单独提交、单独回退。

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

3. **自定义 tabBar**：`custom-tab-bar/index.wxml` 换成

   ```xml
   <dl-tabbar list="{{list}}" selected="{{selected}}" bind:change="onChange" bind:reselect="onReselect" />
   ```

   `list` 每项 `{ pagePath, text, icon }`（`icon` 用设计系统的图标名，选中态自动用 `-fill`），`onChange` 里 `wx.switchTab`。tab 页内容底部留白用 `--tabbar-space`。

4. **演示模式提示条**：`usingComponents` 里把 `demo-banner` 指向 `/components/dl-demo-banner/index`，页面上加 `url="/pages/setup/index"`（配置说明页）。

5. **语言**：模块切换界面语言时调用一次 `require('/utils/dl-ui').setLocale(lang)`，组件内置的「确定 / 取消 / 重试」等会跟着切。

6. **主题（可选，推荐）**：页面加 `behaviors: [require('../../behaviors/dl-theme')]` 和第一行 `<page-meta page-style="{{dlThemeStyle}}" />`，用户在设置里选的浅色 / 深色就会作用到整页（包括弹层和 tabBar）；`setThemePref()` 写入的偏好所有页面自动同步。

7. **检查**：`node tools/wx-preview/shoot.js` 截浅色 / 深色，`node tools/wx-preview/audit.js` 做无假按钮巡检，报告放模块的 `docs/ui-audit.md`。

### 验证记录

在 dinglaoban-toolbox 的小程序模板（`cloudbase-miniapp-ai-starter`）本地副本上做了第 1、2 步：首页、对话、工具箱、我的四个页面在 wx-preview 里渲染正常，浅色 / 深色都换成了新色板，聊天气泡、代码块、演示提示条通过旧变量别名生效，页面代码没有改动。副本不进仓库。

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

8. **检查**：`node tools/wx-preview/web-shot.js <模块>/index.html --out <模块>/docs/screenshots/<名字>.png --width 390 --height 844 --theme dark`，桌面再截一张 1280 宽。

## 分支与 PR（界面线怎么接入主建设的模块）

规则见 [D-25](DECISIONS.md)：

1. 模块已经合入 `main`：从 `main` 切出 `ui/<模块文件夹>`（例如 `ui/miniapp-toolbox`），PR 指向 `main`。
2. 模块还没合入：从对应的 `hub/*` 分支切出，PR 的基线设成那个 `hub/*` 分支，这样 PR 里只显示界面改动；PR 描述写明「不要合进 `hub/*`」，等模块合入 `main` 后把基线改成 `main`。
3. 界面线不往任何 `hub/*` 分支推送提交，也不改模块的功能代码；需要改功能时在 PR 里列出来，交给主建设处理。
4. 每个模块的 PR 带上：同步后的 `vendor/dl-ui/`（网页）或 `dl-*` 组件（小程序）、页面样式调整、`docs/screenshots/` 下的浅色 / 深色截图、`docs/ui-audit.md` 巡检报告，以及 README 截图表的更新。
