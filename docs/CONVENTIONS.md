# 工程约定

简体中文 | [English](CONVENTIONS.en.md)

适用于仓库里的所有模块。目标：陌生人照着模块 README，10 分钟内能跑起来；代码里没有任何密钥和真实个人信息；每个功能都真的能用。

## 0. 中英双语

- **文档**：README 和说明文档全部中英双语：分成两份（`README.md` + `README.en.md`、`docs/x.md` + `docs/x.en.md`，互相链接），或短文档在同一文件里中英对照。
- **界面**：面向用户的文案提供中文 / English 切换（语言包分文件、key 一一对应、有一致性测试）；做不到切换的地方（导出的表头、打印标题）跟随当前界面语言或写成双语标注。
- **命令行输出**：面向用户的提示用双语（例如 `通过 / passed`），或跟随 `LANG` 环境变量。
- 代码注释以中文为主。

## 1. 目录

每个模块是仓库根目录下的一个独立文件夹，英文小写短横线命名（例如 `shift-scheduler`）。模块内至少包含：

```
<module>/
├── README.md          中文说明（必须）
├── README.en.md       英文说明（必须）
├── package.json       name、version、private: true、license: MIT、scripts.test
├── index.html         网页模块的入口（小程序模块没有）
├── js/ css/ assets/   网页模块的源码与静态资源
├── lib/               第三方库原文 + 许可证文件（没有就不建）
├── docs/              设计说明、截图（docs/screenshots/）
└── test/              node:test 单测（*.test.js）
```

模块之间不互相引用文件，复制单个文件夹也能运行。

## 2. 运行方式

- **网页模块**：纯静态文件，**双击 `index.html` 即可使用**。因此：
  - 用经典 `<script>`，不用 `type="module"`（浏览器在 `file://` 下会拦截 ES 模块）；
  - 不加载任何 CDN、外链字体、统计脚本，断网可用；
  - 不需要构建步骤，不需要 `npm install` 才能运行。
- 需要 Service Worker 的模块（PWA）另外提供 `npm run serve`：一个只用 Node 内置模块写的静态服务器，监听 `127.0.0.1`。
- **小程序模块**：用微信开发者工具直接导入文件夹；运行时没有 npm 依赖。

## 3. 代码组织

- 纯逻辑（计算、校验、解析、导入导出格式、求解算法）放在独立文件里，不碰 DOM，用 UMD 写法同时支持浏览器全局变量和 Node `require`：

  ```js
  (function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.ShiftCore = factory();
  })(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    // ……
    return { solve };
  });
  ```

- 界面代码（DOM、事件）单独放，通过全局命名空间调用纯逻辑。
- 注释用中文，写清「为什么」；关键函数写 JSDoc（参数、返回值、异常）。
- 显示用户输入前必须转义（`textContent` 或统一的 `escapeHtml`），不拼接未经转义的 HTML。
- 页面加 Content-Security-Policy（`<meta http-equiv="Content-Security-Policy">`），至少限制 `default-src 'self'`，图片可放开 `data:` `blob:`。需要调用外部接口的模块（例如 AI 聊天工作台）在 `connect-src` 里说明原因。
- 不用 `eval` / `new Function`（开发工具除外，并在文件头说明）。

## 4. 界面

- 中文界面为默认，提供中文 / English 切换（见第 0 节）。
- 深色 / 浅色两套主题，默认跟随系统，可手动切换并记住。
- 适配 360px 宽的手机到 1920px 宽的大屏；大屏内容限宽居中，表格在小屏可横向滚动。
- 每个异步或列表区域都有：空状态、加载状态、错误状态（含「重试」）。
- 会写数据、导出、发请求的按钮要防重复点击（处理中禁用）。
- **不留假按钮**：界面上每个可点的东西都要有真实功能；暂时做不了的就不放。
- 可访问性：按钮和输入框有可读的标签（`aria-label`），键盘可以操作主要功能，焦点样式可见；尊重 `prefers-reduced-motion`。
- 危险操作（清空、删除、覆盖导入）要二次确认。

## 5. 数据

- 存本机：小数据用 localStorage，大数据或文件（照片）用 IndexedDB；小程序用 `wx.setStorageSync` 等，并统一封装在存储模块里。
- 存储结构带版本号，升级时写迁移函数和单测；读到损坏的数据不能直接覆盖，要提示并保留原值。
- 存储不可用或写满时给出明确提示，降级为内存模式。
- 提供 JSON 备份导出 / 导入：导入前校验结构和版本，校验不过不动现有数据；覆盖前确认。

## 6. 配置、密钥与演示模式

- **仓库里不放任何真实的密钥、AppID、环境 ID、账号、密码。**
- 需要配置的模块：提交 `config.example.*`（全部是占位符，注释写明去哪里获取），真实文件 `config.*` 加进 `.gitignore`；或者在页面的设置里填写，只存本机。
- 没有配置时自动进入**演示模式**：界面有醒目的「演示模式」提示，点开能看到怎么配置；演示的回复、图片、数据都来自本地，不发网络请求。
- 填了配置才走真实调用；README 写清两种模式怎么切换、怎么判断当前是哪种。

## 7. 示例数据

- 人名：张三、李四、王五、赵六、钱七、孙八等常见化名。
- 单位：示例公司、示例广场、示例物业；地址：示例路 1 号。
- 电话写成 `138****0001` 这样的掩码；邮箱只用 `@example.com`；不出现身份证号、车牌号、真实门店名。

## 8. 测试与验收

- 纯逻辑：`node:test` 单测，只依赖 Node 内置模块，模块目录下 `npm test` 即可运行（`"test": "node --test \"test/*.test.js\""`）。
- 网页模块：额外写浏览器冒烟测试（Playwright 或同等工具），覆盖主要页面能打开、主要操作不报错、控制台没有错误；不放进默认的 `npm test`，单独 `npm run test:e2e`，在 README 说明怎么运行。
- 截图放 `docs/screenshots/`，PNG，宽度 1280（桌面）或 390（手机），单张尽量小于 300KB。
- README 的「自测结果」分三栏如实写：**已验证**（真的跑过）、**模拟验证**（用假环境跑过）、**未验证**（没条件验证的，例如真机、某个浏览器、打印机实际打印）。

## 9. 文档

模块 README 至少包含：简介、功能清单、截图、快速开始（10 分钟内能跑起来）、配置说明、数据与备份、常见问题、路线图、已知问题、自测结果、第三方库（名称、版本、用途、许可证、来源）、许可证。

## 10. 风格与检查

- 根目录的 ESLint（`eslint.config.js`）和 Prettier（`.prettierrc.json`）对全仓生效，`npm run check` 必须通过。
- 不能通过时不要关规则绕过；确实需要时在代码旁写明原因。
- 提交信息用 Conventional Commits，详见 [CONTRIBUTING.md](../CONTRIBUTING.md)。

## 11. 合规

- 不做 API 网关、反向代理、access token 转发，不把小程序额度包装成外部接口。
- 小程序 AI 只通过 `wx.cloud.extend.AI`，或由小程序调用、以用户身份发起请求的云函数。
- 详见 [COMPLIANCE.md](COMPLIANCE.md)（[English](COMPLIANCE.en.md)）。
