# 小程序组件库与示例小程序

[English](README.en.md)

本目录既是**组件库**（`components/`、`styles/`、`utils/`、`behaviors/`），也是一个**能直接导入微信开发者工具的示例小程序**（`app.json`、`pages/`、`custom-tab-bar/`）。示例里全部是本地示例数据，不连云开发。

示例页面同时是常见页面的模板：首页（问候、头图指标与趋势线、功能宫格、待办）、AI 对话（打字机输出、停止、复制 / 重新生成 / 收藏、快捷提问、模型切换）、列表三态与下拉刷新、设置、透明导航栏详情页。

示例全部页面中英双语：「我的 → 语言」切换页面文案和组件内置按钮文字并记住选择，没选过时跟随微信语言。页面文案集中在 `data/i18n.js`，示例数据的英文版在 `data/demo.js`。

## 截图

浅色 / 深色（[wx-preview](../../tools/wx-preview/README.md) 渲染，iPhone 14 尺寸，390 宽）：

| 总览 | 组件 | 状态与反馈 | AI 助手 | 我的 | 详情 |
|---|---|---|---|---|---|
| ![总览浅色](../docs/screenshots/mp-overview-light.png) | ![组件浅色](../docs/screenshots/mp-components-light.png) | ![状态浅色](../docs/screenshots/mp-states-light.png) | ![对话浅色](../docs/screenshots/mp-chat-light.png) | ![我的浅色](../docs/screenshots/mp-mine-light.png) | ![详情浅色](../docs/screenshots/mp-detail-light.png) |
| ![总览深色](../docs/screenshots/mp-overview-dark.png) | ![组件深色](../docs/screenshots/mp-components-dark.png) | ![状态深色](../docs/screenshots/mp-states-error-dark.png) | ![对话深色](../docs/screenshots/mp-chat-dark.png) | ![我的深色](../docs/screenshots/mp-mine-dark.png) | ![详情深色](../docs/screenshots/mp-detail-dark.png) |

## 快速开始

1. 微信开发者工具 → 导入项目 → 选择 `design-system/miniprogram/`；AppID 用自己的，或选「测试号」。
2. 基础库选 3.x（`project.config.json` 写的是 3.7.0，最低需要 2.9.2：Page 的 behaviors 与 `page-meta`）。
3. 编译后底部是自定义 tabBar：总览 / 组件 / 状态 / 我的。「我的 → 外观」可以切跟随系统 / 浅色 / 深色，「我的 → 语言」切中文 / English。

## 接入到自己的小程序

把这些复制进项目（目录结构保持一致）：

```
styles/dl-tokens.wxss   设计令牌（构建生成）
styles/dl-base.wxss     页面基础样式与常用类（.dl-page、.dl-card、.dl-tile、.dl-tag、.dl-list …）
utils/dl-tokens.js      令牌的 JS 版（构建生成）
utils/dl-ui.js          主题、内置文案、toast / confirm 封装、selectTab
utils/dl-chart.js       趋势图（生成 SVG 的 data URI，给 <image> 用；纯函数，可选）
behaviors/dl-theme.js   页面 / 组件的主题行为
components/dl-*/        组件
theme.json              原生导航栏、窗口、tabBar 的深浅色（构建生成）
```

也可以直接运行 `node design-system/scripts/sync.js mp <小程序根目录>`（见[接入指南](../docs/INTEGRATION.md)）。`behaviors/demo-lang.js` 和 `data/` 是示例自己的，不会被复制。

然后：

1. `app.wxss` 开头引入：

   ```css
   @import "./styles/dl-tokens.wxss";
   @import "./styles/dl-base.wxss";
   ```

2. `app.json` 打开 `"darkmode": true`、`"themeLocation": "theme.json"`，窗口颜色写成 `@navBg` 这类变量（见本目录的 `app.json`）；在 `usingComponents` 里注册要用的组件。
3. 每个页面：

   ```js
   const dlTheme = require('../../behaviors/dl-theme');
   Page({ behaviors: [dlTheme], /* … */ });
   ```

   ```xml
   <page-meta page-style="{{dlThemeStyle}}" />
   <view class="dl-page">…</view>
   ```

   tab 页用 `dl-page--tab` 给浮动 tabBar 留位置，并在 `onShow` 里 `require('../../utils/dl-ui').selectTab(this, 下标)`。

已有页面如果用的是 dinglaoban-toolbox 的变量名（`--bg`、`--card`、`--text`、`--primary` …），`dl-tokens.wxss` 里有别名，不改代码也能用上新色板。

## 组件

| 组件 | 用途 | 主要属性 / 方法 | 事件 |
|---|---|---|---|
| `dl-icon` | 图标（遮罩，颜色跟随文字） | `name`、`size`（`"24px"`；纯数字按 rpx）、`color`（令牌名或颜色）、`spin` | — |
| `dl-button` | 按钮（防重复点击） | `type`（primary / secondary / soft / ghost / danger / danger-soft）、`size`、`block`、`round`、`icon`、`loading`、`disabled`、`throttle`、`open-type`、`custom-class` | `tap`，开放能力事件原样转发 |
| `dl-cell` / `dl-cell-group` | 列表行 / 分组 | `icon`、`tone`、`title`、`desc`、`value`、`arrow`、`url`、`danger`；slot `right` | `tap` |
| `dl-section` | 分组标题 | `title`、`desc`、`more`、`url`；slot `extra` | `more` |
| `dl-segmented` | 分段控件（滑块动画） | `items`、`value`、`block`、`size` | `change {value, index}` |
| `dl-search` | 搜索框 | `value`、`placeholder`、`focus` | `input`、`confirm`、`clear` |
| `dl-state` | 三态容器 | `status`（loading / empty / error / offline / ready）、`skeleton`、`empty-*`、`error-*` | `action`、`retry` |
| `dl-empty` | 空状态 | `icon`、`title`、`desc`、`action-text`、`compact` | `action` |
| `dl-error` | 错误 / 断网 | `type`、`title`、`desc`、`code`、`retry-text`、`show-retry` | `retry` |
| `dl-skeleton` | 骨架屏 | `preset`（text / list / card / grid / detail / chat）、`rows`、`count`、`image`、`ratio` | — |
| `dl-loading` | 加载中（内联 / 遮罩） | `show`、`text`、`mode`；方法 `open(text)`、`close()` | — |
| `dl-toast` | 轻提示 | 方法 `show({ text, type, duration })`、`hide()`；type 含 loading | — |
| `dl-dialog` | 确认框 | 方法 `open({ title, content, danger, alert, confirmText, cancelText })` → `Promise<boolean>` | — |
| `dl-menu` | 底部操作菜单 | 方法 `open({ title, items })` → `Promise<key \| null>` | `select`、`close` |
| `dl-sheet` | 底部面板 | `show`、`title`、`closable`、`mask-closable`；slot `footer` | `close` |
| `dl-navbar` | 自定义导航栏 | `title`、`back`、`home-url`、`background`（page / card / glass / transparent）、`scroll-top`、`fade-at`、`placeholder` | `back` |
| `dl-tabbar` | 浮动底部 tab（给 `custom-tab-bar` 用） | `list`、`selected` | `change`、`reselect` |
| `dl-demo-banner` | 演示模式提示条 | `show`（默认读 `globalData.demo`）、`text`、`url`、`action-text` | `action` |

`dl-empty`、`dl-error`、`dl-loading`、`dl-toast`、`dl-skeleton`、`dl-menu`、`dl-icon` 的属性、方法和事件名与 dinglaoban-toolbox 系列一致，可以直接替换。组件内置文案（确定 / 取消 / 重试 …）用 `require('utils/dl-ui').setLocale('en' | 'zh')` 切换语言。

## 趋势图

`utils/dl-chart.js` 把一组数字画成平滑趋势线，输出 SVG 的 data URI，放进 `<image>` 就能显示，不用 canvas，也不需要图表库：

```js
const chart = require('../../utils/dl-chart');
const ui = require('../../utils/dl-ui');

Page({
  behaviors: [dlTheme],
  // 颜色只能传色值。dl-theme 行为第一次同步和每次换主题都会调用这个方法
  onDlThemeChange(theme) {
    this.setData({ spark: chart.sparklineUri([38, 42, 40, 47, 51, 49, 59], { color: ui.color('primary', theme), stretch: true }) });
  }
});
```

```xml
<image class="spark" src="{{spark}}" mode="scaleToFill" aria-hidden="true" />
```

| 选项 | 默认 | 说明 |
|---|---|---|
| `width` / `height` | 120 / 36 | 画布尺寸，和 `<image>` 的显示尺寸一致时最清晰 |
| `color` | `#FF7A24` | 只收 `#rgb`、`#rrggbb`、`rgb()`、`rgba()`，别的字符串回落到默认色 |
| `strokeWidth` | 2 | 线宽 |
| `fill` | `true` | 线下渐变填充 |
| `dot` | `true`（`stretch` 时 `false`） | 末端圆点 |
| `stretch` | `false` | 图片宽度不固定（`width: 100%`）时打开：横向铺满，线宽不变 |

总览页头图和组件页「数据卡片」是两个现成例子。

## 注意

- 组件样式是隔离的，组件 WXSS 里只用类选择器（微信不支持在组件里用标签选择器）；颜色全部来自页面上的 CSS 变量，所以组件不需要 `theme` 属性（保留只为兼容）。
- 系统开了「减少动态效果」（iOS 的「减弱动态效果」、安卓的「移除动画」）时，页面和组件的动画、过渡都缩到 1ms。页面上的动画由 `dl-base.wxss` 统一处理；自己写组件时，在组件样式里加一段 `@media (prefers-reduced-motion: reduce)` 覆盖（写法照抄任一 `dl-*` 组件）。
- `dl-button` 用了 `virtualHost`，宽度、外边距请用 `custom-class` 或 `custom-style` 传入。
- 用 `utils/dl-ui.js` 的 `toast(page, …)` / `confirm(page, …)` 时，页面里放了 `<dl-toast id="dl-toast" />` / `<dl-dialog id="dl-dialog" />` 就用组件，没放就退回 `wx.showToast` / `wx.showModal`。

## 自测结果

| 已验证 | 模拟验证 | 未验证 |
|---|---|---|
| `npm test`：6 个页面与组件文件齐全、页面文案中英 key 一一对应且英文里没有漏翻的中文、页面和组件的 WXML 不写死中文（组件内置的「返回 / 关闭 / 清除 / 加载中」等跟着 setLocale 切换）、`usingComponents` 路径存在、WXML 里每个事件绑定都有对应方法、组件事件都有 `triggerEvent`、组件 WXSS 没有标签选择器、每个组件动画都有「减少动态效果」覆盖、旧组件接口兼容、主题行为按时调用 `onDlThemeChange`、趋势图的坐标 / base64 / 颜色与尺寸过滤 | wx-preview 渲染全部 6 个页面的浅色 / 深色截图；巡检全部可点元素 0 缺方法 0 报错；三态切换、toast、确认框、菜单、底部面板、遮罩加载、tab 切换动画在预览器里手动点过；运行中切换深色后，数据卡片的趋势线和开关颜色跟着换；模拟「减少动态效果」后，页面错峰进场和组件过渡都缩到 1ms；模拟英文微信（`lang=en`）截了英文版，页面、tabBar、原生弹窗都是英文 | 微信开发者工具与真机渲染；`<image>` 显示 SVG data URI（含渐变、`vector-effect`）在真机上的表现；`page-meta` 注入变量在 Skyline 渲染引擎下的表现；`backdrop-filter` 在低版本安卓上的效果；真机上 `prefers-reduced-motion` 是否生效（逐项清单见 [DEVICE-CHECKLIST.md](../docs/DEVICE-CHECKLIST.md)） |
