# 丁老板设计系统（design-system）

[English](README.en.md)

仓库里所有网页模块和小程序模块共用的界面基础：一份设计令牌（颜色、间距、圆角、阴影、字号、动效），生成网页和小程序两套产物，再加上一组现成组件。暖橙主题，浅色 / 深色双主题，默认跟随系统。

## 功能清单

- **设计令牌**：`tokens.js` 是唯一来源，构建时自动校验 32 组文字对比度（正文 AAA、辅助文字和标签 AA）。
- **网页组件**（经典脚本，双击 `index.html` 就能用，不加载任何外链）：应用外壳（侧栏 / 顶栏 / 手机底部 tab）、按钮、表单、卡片、指标、列表、表格、标签、选项卡、空 / 加载 / 错误三态、骨架屏、toast、确认框、底部面板、演示模式提示条、主题切换、中英文内置文案。
- **小程序组件**：同一套令牌的 WXSS 版本、遮罩图标、主题工具；组件库见 [`miniprogram/README.md`](miniprogram/README.md)。
- **图标**：227 个 Phosphor 图标（线性 / 实心 / 双色），CSS 遮罩实现，颜色跟随文字色。
- **组件展示页**：[`gallery/index.html`](gallery/index.html)，双击打开；每个按钮都有真实效果。

## 截图

| 桌面 · 浅色 | 桌面 · 深色 |
|---|---|
| ![组件展示页桌面浅色](docs/screenshots/gallery-desktop-light.png) | ![组件展示页桌面深色](docs/screenshots/gallery-desktop-dark.png) |

| 手机 · 浅色 | 手机 · 深色 |
|---|---|
| ![组件展示页手机浅色](docs/screenshots/gallery-mobile-light.png) | ![组件展示页手机深色](docs/screenshots/gallery-mobile-dark.png) |

## 快速开始

### 看效果

双击 `design-system/gallery/index.html`。右上角切换跟随系统 / 浅色 / 深色、中文 / English。

### 网页模块接入

1. 把 `web/` 下的四个文件复制进模块的 `vendor/dl-ui/`（以后用同步脚本，见路线图）：`dl-tokens.css`、`dl-ui.css`、`dl-icons.css`、`dl-ui.js`。
2. 在 `index.html` 里先引设计系统，再引模块自己的样式：

   ```html
   <link rel="stylesheet" href="vendor/dl-ui/dl-tokens.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-ui.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-icons.css" />
   <link rel="stylesheet" href="css/style.css" />
   <script src="vendor/dl-ui/dl-ui.js"></script>
   ```

3. 启动时调用一次 `DlUI.theme.init()`；之后按需使用：

   ```js
   DlUI.toast('已保存', { type: 'success' });
   const ok = await DlUI.confirm({ title: '清空全部记录？', message: '清空后无法恢复', danger: true });
   DlUI.state(listEl, { status: 'empty', title: '还没有排班', actionText: '新建排班', onAction: create });
   await DlUI.busy(saveButton, () => save());
   ```

4. 模块原有的 CSS 变量可以直接改成设计令牌（例如 `--c-primary`、`--c-bg-card`），或者在模块样式里引用它们。

基础样式都包在 `:where()` 里，优先级为 0，模块自己的样式不用加 `!important` 就能覆盖。

### 改令牌

```bash
node design-system/scripts/build.js          # 生成 web/、miniprogram/ 下的产物和 docs/tokens.md
node design-system/scripts/build.js --check  # 只检查产物是否过期、对比度是否达标（npm test 会跑）
```

## 目录

```
design-system/
├── tokens.js            设计令牌（唯一来源）
├── icons.js             图标源（Phosphor 子集，scripts/icons-pick.js 生成）
├── scripts/             build.js 构建、icons-pick.js 挑图标
├── web/                 网页产物：dl-tokens.css、dl-icons.css（生成），dl-ui.css、dl-ui.js（手写）
├── miniprogram/         小程序产物与组件
├── gallery/             组件展示页
├── docs/                规范 DESIGN-SYSTEM.md、令牌表 tokens.md、决策 DECISIONS.md、截图
├── licenses/            第三方许可证原文
└── test/                node:test 单测
```

## 文档

- [规范](docs/DESIGN-SYSTEM.md)：颜色、文字、间距、动效、图标、三态、tabBar、适配、无假按钮、演示模式、可访问性。
- [令牌表与对比度报告](docs/tokens.md)（自动生成）。
- [决策记录](docs/DECISIONS.md)。

## 常见问题

**为什么不直接引用 `design-system/web/` 的文件？** 工程约定要求每个模块复制出去也能单独运行，所以产物要复制进模块的 `vendor/dl-ui/`。

**能不能只用颜色变量？** 可以，只引 `dl-tokens.css`。

**图标为什么是 CSS 遮罩？** 不需要字体文件和 JS，颜色跟着 `color` 走，深色模式自动适配。需要 `img-src` 允许 `data:`（工程约定里已放开）。

**`file://` 下复制失败？** 浏览器在 `file://` 下不开放剪贴板接口；展示页会退回 `execCommand('copy')`，再不行就把内容显示在 toast 里。

## 路线图

- 小程序组件库（`dl-*` 组件、自定义 tabBar、导航栏、底部面板），保持与 dinglaoban-toolbox 系列组件的接口兼容。
- `scripts/sync.js`：一条命令把产物同步进各模块的 `vendor/dl-ui/`。
- 逐个模块接入设计系统、补截图和无假按钮检查记录。

## 已知问题

- 深色主按钮白字对比度 3.02:1，只满足界面元素和大号文字的 3:1（取舍见 [D-02](docs/DECISIONS.md)）。
- `dl-icons.css` 约 150KB（227 个图标）；对体积敏感的模块可以删掉用不到的图标类。

## 自测结果

| 已验证 | 模拟验证 | 未验证 |
|---|---|---|
| `npm test`：令牌产物与源一致、32 组对比度全部达标、图标路径结构正确、代码里引用的图标名都存在、`dl-ui.js` 纯函数；ESLint、Prettier、脱敏扫描通过；Chromium 无头浏览器以 `file://` 打开展示页，1280 / 390 宽、浅色 / 深色截图，控制台无报错 | — | Safari、Firefox 与真机浏览器的外观；屏幕阅读器朗读效果 |

## 第三方

| 名称 | 版本 | 用途 | 许可证 | 来源 |
|---|---|---|---|---|
| Phosphor Icons（`@phosphor-icons/core`） | 2.1.1 | 图标 SVG 源（构建时内联，运行时不依赖） | MIT，见 [`licenses/phosphor-icons.txt`](licenses/phosphor-icons.txt) | https://phosphoricons.com |

## 许可证

MIT，见仓库根目录 [LICENSE](../LICENSE)。
