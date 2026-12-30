# wx-preview：在浏览器里预览原生小程序

[English](README.en.md)

开发工具，不进小程序包。把原生微信小程序（WXML / WXSS / JS）编译成浏览器能跑的代码，在无头 Chromium 里渲染页面，用来：

- 给小程序模块的 README 截图（浅色 / 深色、不同机型）；
- 不开微信开发者工具，也能看到页面大概长什么样；
- 自动点一遍页面上所有可点的元素，找出没有任何效果的「假按钮」（`audit.js`）。

**它不是微信官方渲染。** 布局和样式走的是 Chromium，和真机上的 WebView 渲染很接近，但字体、原生组件（video、map、canvas 2d 以外的接口）、性能和部分 API 行为都不同。截图可以放进 README，真机效果仍然要在自测表里写「未验证」。

## 能做什么

- WXML：`{{}}` 表达式、`wx:if / elif / else`、`wx:for`（含 `wx:key`、`wx:for-item`、`wx:for-index`）、`block`、`template`（`name` / `is` / `data`）、`import` / `include`、`wxs`（内联和 `src`）、`slot`（含具名）、事件绑定 `bind` / `catch` / `capture-*` / `mut-bind`、`data-*`、`mark:`、`hover-class`。
- WXSS：`@import` 展开、`rpx` 按机型宽度换算、`env(safe-area-inset-*)`、`vh` 按页面可视高度换算、`prefers-color-scheme` 跟随预览主题、内置组件标签选择器（`view`、`page`…）。
- 自定义组件：`properties`（类型转换、`observer`）、`data`、`observers`（含 `**`）、`lifetimes`、`pageLifetimes`、`behaviors`、`triggerEvent`（`bubbles` / `composed`）、`selectComponent`、`externalClasses`、样式隔离（`isolated` / `apply-shared` / `shared`，用 Shadow DOM 实现）、`virtualHost`、`export`。
- 页面：`Page()` 与用 `Component()` 写的页面，完整生命周期、页面栈（最多 10 层）、`switchTab` 保留 tab 页实例、`onPageScroll` / `onReachBottom`、`page-meta`、`navigation-bar`、自定义 tabBar（`getTabBar()`）。
- 外壳：状态栏、导航栏（含返回 / 首页按钮、`navigationStyle: custom`）、胶囊按钮、toast / loading / modal / actionSheet / picker 的微信样式。
- `wx` API：路由、界面、存储（会话内保存；按文档模拟单个 key 1MB、总共 10MB 的上限，超出时 `setStorageSync` 抛错，Date 读出来仍是 Date，读不存在的 key 返回空字符串，见 `runtime/storage.js`）、系统信息（按机型）、剪贴板、选择器查询、交叉观察器、主题变化等常用接口；`wx.request`、`wx.cloud.*`、登录、选图等一律返回失败，正好用来验证演示模式和错误状态。没模拟的接口会在控制台提示，不会让页面崩掉。
- 机型：`iphone14`（默认）、`iphonese`、`iphone15promax`、`android`、`ipad`。

## 快速开始

需要 Node 22+。

```bash
cd tools/wx-preview
npm install                           # 只装 playwright-core（截图用）；单测不需要
npx playwright-core install chromium  # 或者设置环境变量 WXP_CHROMIUM 指向已有的 Chromium
node setup-fonts.js                   # 下载 Noto Sans SC 到 .cache/（截图里的中文不会变方块）
```

### 在浏览器里看

```bash
node tools/wx-preview/serve.js <小程序根目录>
# 打开 http://127.0.0.1:5178/?page=pages/home/index&theme=dark&device=iphone14
```

只监听 `127.0.0.1`。网址参数：

| 参数 | 说明 |
|---|---|
| `page` | 打开的页面，默认 `app.json` 的第一个页面 |
| `q` | 页面 query，URL 编码，例如 `q=id%3D1` |
| `theme` | `light` / `dark` |
| `device` | 机型，见上 |
| `shot=1` | 截图模式：隐藏工具栏、关掉过渡动画和自动播放 |
| `now` | 固定时间，例如 `2026-12-30T09:41:00+08:00` |
| `fresh=1` | 清空模拟的本地存储 |
| `storage` | 预置本地存储，JSON |
| `lang` | 模拟的微信语言，`zh_CN`（默认）或 `en`：决定 `wx.getAppBaseInfo().language`，原生弹窗按钮、操作菜单、复制提示等也跟着换成英文 |

工具栏可以切深浅色、机型和中文 / English。

### 批量截图

```bash
node tools/wx-preview/shoot.js --config <配置文件>
node tools/wx-preview/shoot.js --config <配置文件> --only home,chat   # 只截名称包含这些片段的截图
```

`--only` 一个都没匹配上时退出码 2，并列出可选的名称；有截图带报错（页面异常、动作失败）时退出码 1，截图照常保存。配置里可以给整份或单张截图写 `lang: 'en'`，截英文版。

配置文件示例（放在模块自己的目录里，例如 `miniapp-toolbox/docs/shots.config.js`）：

```js
module.exports = {
  root: __dirname + '/..',            // 小程序根目录
  out: __dirname + '/screenshots',    // 输出目录
  now: '2026-12-30T09:41:00+08:00',
  scale: 1,                           // 390 宽截图；2 倍图写 2
  shots: [
    { name: 'home', page: 'pages/home/index' },
    { name: 'chat', page: 'pages/chat/index', themes: ['light'] },
    { name: 'tools-search', page: 'pages/tools/index', actions: [{ tap: '.search' }, { wait: 300 }] }
  ]
};
```

`actions` 支持 `tap`（选择器，会穿透组件查找）、`wait`、`scroll`、`navigate`、`eval`。

### 无假按钮巡检

```bash
node tools/wx-preview/audit.js <小程序根目录> --out <模块>/docs/ui-audit.md [--notes 人工确认.md] [--query "pages/detail/index=id=1"]
```

逐页打开，找出所有绑定了 tap / longpress 的元素（包括自定义组件内部），每次重新加载页面后点一个，看有没有可见效果：`setData`、跳转、toast / 弹窗 / 菜单、剪贴板、存储、振动、开放能力、页面滚动等。结果分四种：✓ 有效果、⚠ 处理函数执行了但没有可见效果（需要人工确认）、✗ 方法不存在或报错（退出码 1）、· 当前不可见没有点。页面文字里出现「敬请期待」「开发中」这类占位词也会标出来。`--notes` 把人工确认说明附在报告末尾，重新生成时不会丢。报告的标题、图例、表头和汇总都是中英双语。

### 网页模块截图

```bash
node tools/wx-preview/web-shot.js <模块>/index.html --out <模块>/docs/screenshots/home-dark.png --width 390 --height 844 --theme dark
```

用 `file://` 打开，和双击的效果一样；`--theme` 同时设置系统配色和 `localStorage['dl-theme']`。`--locale en-US` 设置浏览器语言（跟随浏览器语言的页面会显示英文）。`--scroll` 可以写像素，也可以写选择器（例如 `--scroll "#lists"`，把那个元素滚到顶部），页面变长变短不用改数字。默认模拟「减少动态效果」，截到的是动画结束后的样子；要看动画中间态加 `--motion`。

## 原理

1. `lib/bundle.js` 遍历小程序目录：JS 包成模块，WXML 用 `lib/wxml.js` 编译成渲染函数，WXSS 用 `lib/wxss.js` 展开 `@import` 并给内置组件标签加 `wx-` 前缀。
2. 浏览器端 `runtime/core.js` 实现模块系统、组件实例、`setData` / observers 和一个小型虚拟 DOM；每个自定义组件是一个带 Shadow DOM 的宿主元素，样式隔离和 `slot` 直接用浏览器原生能力。
3. `runtime/builtins.js` 实现 `image`、`button`、`input`、`scroll-view`、`swiper`、`switch` 等内置组件的外观和事件；`runtime/shell.js` 实现外壳、页面栈和 `wx` API。

编译出的模板代码用了 `with` 和 `new Function`（只在这个开发工具里，工程约定 §3 允许），小程序代码本身不受影响。

## 已知差异

- 文本渲染用 Noto Sans SC，真机是苹方 / 系统字体，字宽略有差别。
- `video`、`map`、`camera`、`web-view` 等原生组件只画占位框。
- `wx.createAnimation`、`movable-view` 拖动、下拉刷新手势没有实现。
- 选择器查询返回的尺寸以预览器布局为准；`>>>` 跨组件选择器按后代选择器处理。

## 自测结果

| 已验证 | 模拟验证 | 未验证 |
|---|---|---|
| `npm test` 62 项：WXML 解析与渲染（for / if / template / wxs / 事件）、WXSS 转换（前缀、@import、@media、循环引用）、打包与在隔离环境里执行、本地服务的安全回归（路径穿越、坏编码、目录请求、Host 校验）、rich-text 链接与图片地址白名单（制表符、换行、控制字符等 20 种绕过写法）、巡检结果分类与报告、批量截图的 `--only` 过滤、README 中英两份一致；用 dinglaoban-toolbox 的小程序模板做对照，首页、工具箱、对话页截图与页面结构一致；设计系统示例小程序 6 个页面巡检 116 个可点元素，0 缺方法 0 报错 | — | 与微信开发者工具、真机逐像素对比 |

## 第三方

| 名称 | 用途 | 许可证 | 是否必须 |
|---|---|---|---|
| playwright-core | 启动无头 Chromium 截图 | Apache-2.0 | 只有截图需要；单测和本地服务不需要 |
| Noto Sans SC（运行 `setup-fonts.js` 下载，不进仓库） | 截图里的中文字体 | SIL OFL 1.1 | 截图需要 |

## 许可证

MIT，见仓库根目录 [LICENSE](../../LICENSE)。
