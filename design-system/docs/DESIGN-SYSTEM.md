# 工具箱中枢设计系统 · 规范

[English](DESIGN-SYSTEM.en.md)

适用于仓库里的网页模块和小程序模块。数值以 [`tokens.md`](tokens.md)（自动生成）为准，这里讲用法。

## 1. 原则

1. **橙色是点缀，不是底色。** 页面用暖灰底 + 白卡片，橙色只给主操作、选中态、关键数字和头图。一屏里大面积橙色最多一块。
2. **一眼看懂层级。** 页面标题 24 → 分组标题 17 → 正文 15 → 辅助 12；同一层级只用一种字号和字重。
3. **每个状态都有样子。** 列表和异步区域必须同时设计「有数据 / 空 / 加载 / 出错」四种样子，加载用骨架屏，出错给原因、错误码和重试。
4. **能点的一定有反应。** 按下有缩放或底色变化，处理中按钮转圈并禁用，结果用 toast 告知。没有功能的入口不放（见 §12）。
5. **动效短而轻。** 160–360ms，只用位移、透明度、缩放（趋势图例外：从左到右展开）；尊重系统的「减少动态效果」。

## 2. 主题

| 端 | 默认 | 跟随系统 | 手动指定 |
|---|---|---|---|
| 网页 | `:root` 浅色变量 | `@media (prefers-color-scheme: dark)` | `<html data-theme="light\|dark">`，由 `DlUI.theme.set()` 写入并存进 `localStorage['dl-theme']` |
| 小程序 | `page` 浅色变量 | `app.json` 开 `"darkmode": true` 后媒体查询生效 | 页面首个节点 `<page-meta page-style="{{dlThemeStyle}}">` 注入整套变量；或在节点上挂 `.theme-light` / `.theme-dark` |

- 页面和组件只写语义变量（`var(--c-text-2)`），**不写色值**。图表、canvas、导航栏这类只能传色值的地方，小程序用 `utils/dl-ui.js` 的 `color(名称, theme)` 取色，并在页面的 `onDlThemeChange(theme)` 里重新生成（趋势图见 `utils/dl-chart.js`）；网页用 `getComputedStyle` 读取。
- 深色不是简单反色：卡片比底色亮一级（`--c-bg-card`），弹层再亮一级（`--c-bg-elevated`），阴影换成细描边高光（`--shadow-edge`）。
- 二维码、证件照这类内容在深色下保持白底。

## 3. 颜色用法

| 用途 | 变量 |
|---|---|
| 页面底 / 卡片 / 弹层 / 卡片内输入框 | `--c-bg-page` / `--c-bg-card` / `--c-bg-elevated` / `--c-bg-sunken` |
| 正文 / 次要 / 辅助 / 占位 | `--c-text-1` / `--c-text-2` / `--c-text-3` / `--c-text-4`（占位只做装饰，不承载信息） |
| 主按钮底、选中态填充 | `--c-primary`（按下 `--c-primary-pressed`） |
| 橙色文字、链接 | `--c-primary-text` |
| 图标、进度、强调点缀 | `--c-primary-vivid` |
| 选中 chip、图标底、提示条 | `--c-primary-soft`（描边 `--c-primary-soft-2`） |
| 成功 / 提醒 / 错误 / 信息 | `--c-success` 等；标签用 `-soft` 底 + `-text` 字 |
| 模块点缀（宫格图标底、图表系列） | `--c-accent-{orange,amber,green,teal,blue,violet,pink,slate}` 与对应 `-soft` |

对比度在构建时自动校验，报告见 [`tokens.md`](tokens.md#对比度报告)。主按钮白字的取舍见 [DECISIONS.md D-02](DECISIONS.md)。

## 4. 文字

| 层级 | 变量 | 用在哪 |
|---|---|---|
| hero 36 / display 30 | `--fs-hero` / `--fs-display` | 头图里的金额、核心指标 |
| title1 24 | `--fs-title1` | 页面标题（一页一个） |
| title2 20 / title3 17 | `--fs-title2` / `--fs-title3` | 分组标题 / 卡片标题 |
| body 15 / sub 14 | `--fs-body` / `--fs-sub` | 正文 / 列表次行、按钮 |
| footnote 13 / caption 12 / micro 10 | … | 时间戳、标签、tabBar 文字 |

- 数字用 `.dl-num`（网页）或 `font-family: var(--font-num)` + `font-variant-numeric: tabular-nums`，列对齐、不跳动。iOS 自带 DIN Alternate，安卓回落 Roboto。
- 中文不加字间距；只有全大写的英文小标签加 `letter-spacing: 0.04em`。
- 一行最多约 36 个汉字；更长的说明分段或折叠。
- 英文文案用直引号和直撇号（`'`、`"`）：中文字体会把弯引号排成全角。

## 5. 间距、圆角、阴影

- 间距只用 4px 栅格：组件内部 8 / 12，卡片内边距 16，卡片之间 12 / 16，分组之间 24。页面左右留白 `--page-x`（16）。
- 圆角：按钮和输入框 12，卡片 16，大卡片 20，头图与浮动 tabBar 24，底部面板上沿 32，胶囊 999。**嵌套时内圆角 = 外圆角 − 间距**，例如 16 的卡片里放 4px 内边距的块，块用 12。
- 阴影只分三档常用：卡片 `--shadow-sm`，悬浮 / 下拉 `--shadow-md`，浮动 tabBar 和 toast `--shadow-lg`；主按钮额外 `--shadow-primary`。不要叠加多层自定义阴影。

## 6. 动效

| 场景 | 时长 | 曲线 | 做法 |
|---|---|---|---|
| 按下 | 90ms | standard | `scale(0.97)` |
| 颜色、底色变化 | 160ms | standard | `transition` |
| 页面 / 列表进入 | 360ms | out | 位移 8px + 淡入，列表每项延迟 40ms，最多 12 项 |
| 弹窗 | 240ms | out | 位移 8px + 缩放 0.97 |
| 底部面板 | 360ms | out | 从底部滑入 |
| toast | 240ms | spring | 从上方弹入 |
| 骨架屏 | 1.4s 循环 | standard | 流光从左到右 |
| tabBar 选中 | 240ms | spring | 图标换实心并轻微放大，底色胶囊弹出 |
| 趋势图出现 | 520ms | out | 用 `clip-path` 从左到右展开，延迟 240ms，等所在卡片先进场 |

`prefers-reduced-motion: reduce` 时，所有动画和过渡缩短到 1ms、不循环、不错峰，骨架屏流光关闭。网页靠 `dl-ui.css` 的通配规则；小程序页面靠 `dl-base.wxss` 里的标签选择器（模块页面自己写的动画也能管到），组件样式是隔离的，每个组件在自己的样式里覆盖，`npm test` 会检查有没有漏掉。

## 7. 图标

- 线性图标用于界面操作；`-fill` 实心用于选中态（tabBar、收藏、点赞）；`-duo` 双色用于模块宫格和空状态插画位。
- 尺寸：行内 16–18，按钮 18，列表 20，tabBar 24，宫格 24–30，空状态 40。
- 只有图标的按钮必须写 `aria-label`（网页）或在附近给出文字（小程序）。
- 全部图标与名称见组件展示页的「图标」一节；新增图标改 `scripts/icons-pick.js` 后重新生成。

## 8. 组件清单

### 网页（`web/dl-ui.css` + `web/dl-ui.js`）

| 类别 | 类名 / 函数 |
|---|---|
| 外壳 | `.dl-app`（`--sidebar` 桌面侧栏）、`.dl-topbar`、`.dl-sidebar`、`.dl-nav-item`、`.dl-tabbar`（手机底部 tab）、`.dl-container`、`.dl-page-head`、`.dl-section-title` |
| 按钮 | `.dl-btn` + `--primary` `--soft` `--ghost` `--danger` `--danger-soft` `--sm` `--lg` `--block` `--icon` `--pill`；处理中 `DlUI.busy()` |
| 表单 | `.dl-field` `.dl-label` `.dl-hint` `.dl-input` `.dl-select` `.dl-textarea` `.dl-input-group` `.dl-search` `.dl-check` `.dl-switch` `.dl-segmented` |
| 展示 | `.dl-card`（`--hover` `--hero` `--flat`）、`.dl-stat`、`.dl-trend`、趋势线 `DlUI.sparkline()`（`.dl-spark--success` 等换色）、`.dl-list` / `.dl-list-item`、`.dl-tile`（8 种点缀色）、`.dl-table-wrap` / `.dl-table`、`.dl-tag`、`.dl-badge`、`.dl-avatar`、`.dl-progress`、`.dl-tabs`、`.dl-kbd`、`.dl-callout` |
| 状态 | `DlUI.state()`（empty / loading / error / offline）、`DlUI.skeleton()`（list / cards / table / detail）、`.dl-spinner` |
| 浮层 | `DlUI.toast()`、`DlUI.confirm()` / `DlUI.alert()`、`DlUI.sheet()`（配合 `<dialog class="dl-sheet">`） |
| 其他 | `DlUI.theme`、`DlUI.demoBanner()`、`DlUI.reveal()`、`DlUI.countUp()`、`DlUI.tabs()`、`DlUI.segmented()`、`DlUI.setLocale()` |

### 小程序（`miniprogram/`）

见 [`../miniprogram/README.md`](../miniprogram/README.md)。

## 9. 空 / 加载 / 错误

- **空**：说清「为什么是空的」+「下一步做什么」，配一个主按钮。不要只写「暂无数据」。例：标题「还没有排班」，说明「新建第一张排班表，或者导入上个月的」，按钮「新建排班」。
- **加载**：首屏和列表用与真实布局一致的骨架屏；按钮内的处理用转圈；超过 10 秒给出「仍在处理」的说明。
- **错误**：标题说结果（「巡检记录加载失败」），说明给原因和办法（「本机存储空间已满，先导出备份再清理旧照片」），附错误码，按钮「重试」。网络断开单独用 offline 样式。
- 三种状态都要能从界面上触发验证（演示数据里放一个空列表、一个会失败的操作），截图里各留一张。

## 10. 自定义 tabBar

- 网页：`.dl-tabbar` 浮动胶囊，宽屏（≥900px）有侧栏时自动隐藏；页面主区加 `.dl-has-tabbar` 留出底部空间；当前项写 `aria-current="page"`。
- 小程序：`custom-tab-bar/` + `dl-tabbar` 组件，浮动胶囊、选中项实心图标 + 胶囊底色弹出；tab 页底部留白用 `--tabbar-space`。
- tab 最多 5 个，文字 2–4 个字（英文 1–2 个短词）；角标只用数字或红点，不放文字。

## 11. 移动端与大屏

| 宽度 | 布局 |
|---|---|
| 360–479 | 单列，卡片全宽，表格横向滚动，对话框按钮等分 |
| 480–899 | 单列，内容限宽，底部 tab |
| ≥900 | 侧栏 + 主区，隐藏底部 tab |
| ≥1200 | 宽容器 `.dl-container--wide`，栅格自动多列 |

- 点击区域不小于 44×44（`--tap-min`）。
- 顶栏和 tab 用 `env(safe-area-inset-*)` 避开刘海和底部横条。
- 小程序在 iPad / PC 上内容限宽 680px 居中；`app.json` 建议开 `"resizable": true`。
- 小程序宫格 `.dl-grid` 手机 4 列、宽屏（≥560px）6 列；写了 `dl-grid--2` / `dl-grid--3` 的保持列数；正好 8 个入口时加 `dl-grid--8`，宽屏排成一行，不会剩下半行空位。

## 12. 无假按钮

逐页检查表（结果写进各模块的 `docs/ui-audit.md`）：

1. 每个可点元素都有处理函数，且处理函数会产生可见结果（跳转、弹窗、toast、数据变化）。
2. 暂时做不了的功能，入口直接去掉，不放「敬请期待」。
3. 禁用态必须说明为什么不可用（旁边的提示文字或 toast）。
4. 危险操作二次确认，确认框默认焦点在「取消」。
5. 写数据、导出、发请求的按钮防重复点击。

小程序用 `tools/wx-preview/audit.js` 自动点一遍所有绑定了 tap 的元素，没有任何效果的会列出来；网页模块用浏览器冒烟测试补充。

## 13. 演示模式与截图

- 演示模式提示条放在页面内容最上方，一句话说明 + 「如何配置」入口；截图模式（`shot=1`）下照常显示，让读者知道是示例数据。
- 示例数据遵守 `docs/CONVENTIONS.md` §7：张三、李四、示例公司、`138****0001`。
- 截图固定时间 09:41、固定数据，浅色和深色各一套；手机 390 宽，桌面 1280 宽，单张小于 300KB。英文 README 用的英文截图（文件名带 `-en`）按同样规格生成。

## 14. 可访问性

- 文字对比度：正文 ≥7:1，辅助文字 ≥4.5:1（构建时校验）。
- 焦点可见：`:focus-visible` 统一橙色描边或光环。
- 选项卡、分段控件支持方向键；对话框 Esc 关闭、打开时焦点进入、危险操作默认聚焦「取消」。
- 状态块带 `role="status"` / `role="alert"`，toast 区域 `aria-live="polite"`。
- 界面文案提供中文和英文，`aria-label`、`placeholder` 也要翻译。
