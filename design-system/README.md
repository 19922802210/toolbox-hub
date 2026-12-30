# 丁老板设计系统（design-system）

[English](README.en.md)

仓库里所有网页模块和小程序模块共用的界面基础：一份设计令牌（颜色、间距、圆角、阴影、字号、动效），生成网页和小程序两套产物，再加上一组现成组件。暖橙主题，浅色 / 深色双主题，默认跟随系统。

## 功能清单

- **设计令牌**：`tokens.js` 是唯一来源，构建时自动校验 36 组文字对比度（正文 AAA、辅助文字和标签 AA、主按钮白字 ≥3:1）。
- **网页组件**（经典脚本，双击 `index.html` 就能用，不加载任何外链）：应用外壳（侧栏 / 顶栏 / 手机底部 tab）、按钮、表单、卡片、指标与趋势线、列表、表格、标签、选项卡、空 / 加载 / 错误三态、骨架屏、toast、确认框、底部面板、演示模式提示条、主题切换、中英文内置文案。
- **小程序组件库**：19 个 `dl-*` 组件（按钮、列表行、分段控件、搜索、三态容器、骨架屏、toast、确认框、操作菜单、底部面板、自定义导航栏、浮动 tabBar、演示模式提示条等）和不用 canvas 的趋势图工具，主题行为与 `page-meta` 注入，接口兼容 dinglaoban-toolbox 系列；附一个能直接导入开发者工具、中英双语的示例小程序，见 [`miniprogram/README.md`](miniprogram/README.md)。
- **图标**：230 个 Phosphor 图标（线性 / 实心 / 双色），CSS 遮罩实现，颜色跟随文字色。
- **组件展示页**：[`gallery/index.html`](gallery/index.html)，双击打开；中文 / English 一键切换（没选过时跟随浏览器语言），每个按钮都有真实效果。

## 截图

| 桌面 · 浅色 | 桌面 · 深色 |
|---|---|
| ![组件展示页桌面浅色](docs/screenshots/gallery-desktop-light.png) | ![组件展示页桌面深色](docs/screenshots/gallery-desktop-dark.png) |

| 手机 · 浅色 | 手机 · 深色 |
|---|---|
| ![组件展示页手机浅色](docs/screenshots/gallery-mobile-light.png) | ![组件展示页手机深色](docs/screenshots/gallery-mobile-dark.png) |

小程序示例（[wx-preview](../tools/wx-preview/README.md) 渲染）：

| 总览 · 浅色 | 总览 · 深色 | 状态 · 出错 | 详情 |
|---|---|---|---|
| ![小程序总览浅色](docs/screenshots/mp-overview-light.png) | ![小程序总览深色](docs/screenshots/mp-overview-dark.png) | ![小程序错误状态](docs/screenshots/mp-states-error-dark.png) | ![小程序详情](docs/screenshots/mp-detail-light.png) |

## 快速开始

### 看效果

双击 `design-system/gallery/index.html`。右上角切换跟随系统 / 浅色 / 深色、中文 / English。

### 网页模块接入

1. 把产物复制进模块的 `vendor/dl-ui/`：

   ```bash
   node design-system/scripts/sync.js web <模块目录>          # 复制 dl-tokens.css、dl-ui.css、dl-icons.css、dl-ui.js、许可证、VERSION
   node design-system/scripts/sync.js web <模块目录> --check  # 只检查是否最新（可以放进模块的 npm test）
   ```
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

### 接入体检

```bash
node design-system/scripts/doctor.js <模块目录>   # 列出模块接入设计系统还差哪几步，只读；--lang en 输出英文
```

规则和每一步的做法见[接入指南](docs/INTEGRATION.md)。

### 小程序接入

```bash
node design-system/scripts/sync.js mp <小程序根目录>                          # 全部组件
node design-system/scripts/sync.js mp <小程序根目录> --components dl-empty,dl-toast   # 只要部分组件（依赖自动带上）
```

然后 `app.wxss` 引入两份样式，页面加 `behaviors: [dlTheme]` 和 `<page-meta page-style="{{dlThemeStyle}}" />`，详见 [`miniprogram/README.md`](miniprogram/README.md)。`theme.json` 默认不覆盖，需要时加 `--theme-json`。

### 浏览器冒烟测试

```bash
cd tools/wx-preview && npm install && cd ../..   # 只需一次：安装 playwright-core
npm --prefix design-system run test:e2e
```

以 `file://` 打开展示页，在 1280 与 360 宽下点遍所有按钮，断言没有报错、没有横向溢出、每个按钮都有反应；再用 `audit.js` 巡检示例小程序。不进默认的 `npm test`（需要浏览器）。

### 改令牌

```bash
node design-system/scripts/build.js          # 生成 web/、miniprogram/ 下的产物和 docs/tokens.md / tokens.en.md
node design-system/scripts/build.js --check  # 只检查产物是否过期、对比度是否达标（npm test 会跑）
```

### 截图与社交预览图

```bash
npm --prefix design-system run shots   # 展示页 4 张、示例小程序 12 张、社交预览图，约 1 分钟
```

和冒烟测试一样，需要先在 `tools/wx-preview` 里 `npm install`（playwright-core）。展示页深色截图按分区选择器滚动（`#lists`、`#cards`），页面变长也不用改参数；示例小程序的截图配置在 `docs/shots.config.js`。

`docs/repo-settings.md` 要求的 1280×640 社交预览图：[`docs/social-preview.png`](docs/social-preview.png)（源文件 `social/index.html`，用设计系统的令牌和示例截图拼成）。仓库公开前在 Settings → Social preview 上传即可。

## 目录

```
design-system/
├── tokens.js            设计令牌（唯一来源）
├── icons.js             图标源（Phosphor 子集，scripts/icons-pick.js 生成）
├── scripts/             build.js 构建、sync.js 同步进模块、doctor.js 接入体检、shots.js 截图、icons-pick.js 挑图标
├── web/                 网页产物：dl-tokens.css、dl-icons.css（生成），dl-ui.css、dl-ui.js、dl-adapter.css（手写）
├── miniprogram/         小程序组件库 + 示例小程序（可直接导入开发者工具）
├── gallery/             组件展示页
├── social/              社交预览图源文件
├── docs/                规范、令牌表、决策、接入指南、真机验证清单（都有中英两份），截图
├── licenses/            第三方许可证原文
└── test/                node:test 单测
```

## 文档

每份文档都有中文版（`X.md`）和英文版（`X.en.md`）。

- [规范](docs/DESIGN-SYSTEM.md)：颜色、文字、间距、动效、图标、三态、tabBar、适配、无假按钮、演示模式、可访问性。
- [接入指南](docs/INTEGRATION.md)：模块怎么接入设计系统，界面线怎么开分支和 PR。
- [令牌表与对比度报告](docs/tokens.md)（自动生成）。
- [决策记录](docs/DECISIONS.md)。
- [真机与开发者工具验证清单](docs/DEVICE-CHECKLIST.md)（待办，不阻塞合并）。
- [小程序组件库与示例小程序](miniprogram/README.md)。

## 常见问题

**为什么不直接引用 `design-system/web/` 的文件？** 工程约定要求每个模块复制出去也能单独运行，所以产物要复制进模块的 `vendor/dl-ui/`。

**能不能只用颜色变量？** 可以，只引 `dl-tokens.css`。

**图标为什么是 CSS 遮罩？** 不需要字体文件和 JS，颜色跟着 `color` 走，深色模式自动适配。需要 `img-src` 允许 `data:`（工程约定里已放开）。

**`file://` 下复制失败？** 浏览器在 `file://` 下不开放剪贴板接口；展示页会退回 `execCommand('copy')`，再不行就把内容显示在 toast 里。

**界面文案怎么做中英双语？** 组件内置文案（确定 / 取消 / 重试 …）调用 `DlUI.setLocale('en')`（网页）或 `require('utils/dl-ui').setLocale('en')`（小程序）就切换；页面自己的文案参考示例小程序的 `data/i18n.js` 和展示页的文案表，两种语言的 key 一一对应，并用测试检查。

## 路线图

- 逐个模块接入设计系统、补截图和无假按钮检查记录。

## 已知问题

- 深色主按钮白字对比度 3.02:1、深色危险按钮 3.37:1，只满足界面元素和大号文字的 3:1（取舍见 [D-02](docs/DECISIONS.md)）。
- `dl-icons.css` 约 150KB（230 个图标）；对体积敏感的模块可以删掉用不到的图标类。

## 自测结果

| 已验证 | 模拟验证 | 未验证 |
|---|---|---|
| `npm test` 69 项：令牌产物与源一致、36 组对比度全部达标、图标路径结构正确、代码里引用的图标名都存在、`dl-ui.js` 纯函数、小程序页面与组件文件齐全、页面文案中英 key 一一对应且英文里没有漏翻的中文、页面和组件的 WXML 不写死中文、每份文档都有互相链接的英文版、事件绑定都有方法、组件事件都有 `triggerEvent`、组件样式只用类选择器、组件动画都有「减少动态效果」覆盖、旧组件接口兼容、tabBar 缺实心图标时用线性、主题行为的 `onDlThemeChange` 调用时机、趋势图（坐标、base64、颜色与尺寸过滤）、同步脚本（复制、`--check`、依赖自动带上、组件名校验、参数错误退出码 2）、网页和小程序趋势线画出同一条线、展示页文案都有英文、截图脚本覆盖 README 引用的截图、接入体检（没接入 / 接入完 / 适配层模式 / 参数错误 / 英文输出）；ESLint、Prettier、脱敏扫描通过；Chromium 无头浏览器以 `file://` 打开展示页，1280 / 390 宽、浅色 / 深色截图，控制台无报错 | `npm run test:e2e`：展示页 1280 / 360 宽各点 55 个按钮（200 多个图标格子行为相同，抽前 6 个）0 个无反应 0 个错误；示例小程序 6 个页面 116 个可点元素巡检 0 缺方法 0 报错；wx-preview 截图浅色 / 深色、中文 / 英文 | 微信开发者工具与真机；Safari、Firefox 与真机浏览器的外观；屏幕阅读器朗读效果（逐项清单见 [DEVICE-CHECKLIST.md](docs/DEVICE-CHECKLIST.md)） |

## 第三方

| 名称 | 版本 | 用途 | 许可证 | 来源 |
|---|---|---|---|---|
| Phosphor Icons（`@phosphor-icons/core`） | 2.1.1 | 图标 SVG 源（构建时内联，运行时不依赖） | MIT，见 [`licenses/phosphor-icons.txt`](licenses/phosphor-icons.txt) | https://phosphoricons.com |

## 许可证

MIT，见仓库根目录 [LICENSE](../LICENSE)。
