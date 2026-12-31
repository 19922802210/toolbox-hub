# CloudBase AI Starter

[English](README.en.md) | 简体中文

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![CI](https://img.shields.io/badge/CI-github%20actions-lightgrey.svg)](.github/workflows/ci.yml)

> 徽章是占位：CI 徽章在仓库发布后换成 `https://github.com/<owner>/<repo>/actions/workflows/ci.yml/badge.svg`。

**English summary.** CloudBase AI Starter is a native WeChat mini program template that calls Tencent CloudBase AI models through the built-in `wx.cloud.extend.AI` API. It has no cloud functions, no database, no build step and no secrets. It ships chat (4 text models, streaming, Markdown), image generation, 12 copywriting templates, 11 local tools, light/dark themes and a Chinese/English UI. Without a config file it runs in demo mode with built-in sample replies, so you can try every page before connecting your own CloudBase environment. See [README.en.md](README.en.md) for the full English documentation.

## 项目简介

原生微信小程序（WXML/WXSS/JS，无构建，运行时无 npm 依赖）。AI 能力只通过小程序基础库的 `wx.cloud.extend.AI` 调用云开发 AI 模型，不部署云函数、不建数据库、不含任何密钥。数据全部存在本机（storage 与本地文件）。

没有配置环境 ID 时自动进入**演示模式**：对话返回预置示例回复，生图返回本地占位图，不调用云端，不消耗额度，适合先看效果再决定要不要接入自己的环境。

> 本项目的开发环境没有微信开发者工具，导入、WXML 渲染、真机行为都没有验证过，详见文末「自测结果」。

## 功能清单

| 模块 | 内容 |
|---|---|
| 首页 | 按时段问候与日期、本地额度概览、功能宫格、最近使用（长按删除）、收藏提示词快捷入口 |
| AI 对话 | 按成长计划期次自动调整的文本模型、流式打字机、停止、多会话（抽屉，新建/切换/重命名/删除）、Markdown 渲染（代码块可复制、表格可横滑）、复制/重新生成/收藏、长按菜单、系统提示词预设与自定义、上下文轮数与温度、快捷提问 |
| AI 生图 | hy-image-v3.5-preview、8 种风格词、5 种尺寸、骨架屏、超时重试、画廊（最多 100 张）、预览、保存相册、复用提示词 |
| 文案工坊 | 12 个模板（工作周报、通知公告、邮件草稿、活动策划、会议纪要、请假条、工作总结、朋友圈文案、商品标题、短视频脚本、中英翻译、文章润色），填空表单、流式生成、可编辑结果、复制、收藏、记住上次填写 |
| 工具箱 | 11 个纯本地工具：时间戳、JSON、字数统计、文本去重/排序、大小写、URL 编解码、Base64、随机密码、日期间隔、单位换算、二维码 |
| 演示模式 | 无需配置即可体验全部页面；顶部提示条、配置说明页、示例会话与画廊（带「示例」标记，可一键清除） |
| 中英双语界面 | 全部界面文案、页面标题、tabBar、错误提示、模板、预设、工具名称都有中文与英文两套；英文界面下发给模型的提示词也是英文。切换方法：**我的 → 语言 / Language**，选「跟随系统 / 中文 / English」，立即生效，无需重启；「跟随系统」按微信语言判断，读不到时用中文 |
| 我的 | 主题（浅色/深色/跟随系统）、界面语言、默认模型/轮数/温度、清空历史（逐项二次确认）、用量统计、收藏、数据备份/恢复、关于 |

模型：`hy4-flash`（默认，快）、`hy4`（强），以及当期成长计划可抵扣的 DeepSeek V4.1 Flash 系列（见「模型清单」）。生图：`hy-image-v3.5-preview`。

## 界面截图

> 以下截图在演示模式下由仓库的小程序预览器 `tools/wx-preview` 生成，是**近似渲染，不是微信开发者工具或真机截图**，以真机为准。重新生成（在仓库根目录）：`node tools/wx-preview/shoot.js --config cloudbase-miniapp-ai-starter/docs/shots.config.js`。单独拆仓时可以换成开发者工具截图，尺寸 750×1334。
> Approximate renderings by the repository's preview tool in demo mode, not WeChat DevTools or device captures.

| 首页 · 浅色 | 首页 · 深色 | AI 对话 | AI 生图 |
|---|---|---|---|
| ![首页浅色](docs/screenshots/home-light.png) | ![首页深色](docs/screenshots/home-dark.png) | ![对话](docs/screenshots/chat-light.png) | ![生图画廊](docs/screenshots/image-light.png) |

| 文案工坊 | 工具箱 · 深色 | JSON 工具 | 设置 · English |
|---|---|---|---|
| ![文案工坊](docs/screenshots/copy-light.png) | ![工具箱](docs/screenshots/tools-dark.png) | ![JSON 工具](docs/screenshots/tool-json-light.png) | ![英文设置](docs/screenshots/settings-en-light.png) |

界面配色取自仓库的设计系统 [`design-system`](../design-system/README.md)（暖灰底、橙色点缀，深浅两套）。色值直接写在 `styles/theme.wxss`，单独拆仓后也不依赖它。全部 24 个页面的无假按钮巡检见 [`docs/ui-audit.md`](docs/ui-audit.md)：205 个可点元素 0 缺方法 0 报错，6 个 ⚠ 已人工确认。

## 快速开始

### 第 1 步：下载

```bash
git clone https://github.com/<owner>/<repo>.git
cd <repo>/cloudbase-miniapp-ai-starter   # 如果本模板单独成仓，直接进入仓库根目录
```

运行小程序不需要 `npm install`，只有开发时跑 ESLint 才需要。

### 第 2 步：先看演示（没有 AppID 也行）

1. 安装并登录[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。
2. 「导入项目」，目录选本文件夹（里面有 `app.json`）。仓库里的 `project.config.json` 没有写 AppID（不写死游客号）。导入对话框里填你自己的 AppID，还没有就点「测试号」。
3. 「详情 → 本地设置 → 调试基础库」选 **3.17.4 或更高**。
4. 编译。页面顶部有「演示模式」提示条：对话返回预置回复（带打字机效果），生图返回本地示例图，文案工坊和工具箱都能用，不访问云端、不消耗额度。

### 第 3 步：接入自己的云开发环境

游客模式不能使用云开发，要真实调用 AI 必须有自己的小程序和云开发环境：

1. 复制 `config.example.js` 为 `config.js`（已被 `.gitignore` 忽略，不会提交）。
2. 填 `appid`：微信公众平台 → 开发管理 → 开发设置 → AppID(小程序ID)。
3. 填 `envId`：云开发控制台 → 环境概览 → 环境 ID。环境需要已开通，并且领取了 AI 额度（见下一节）。
4. 也可以用一条命令完成第 1~3 步：在仓库根目录运行 `node scripts/setup-miniprogram.js <本文件夹> --appid 你的AppID --env 你的环境ID`。它把 AppID 写进 `project.private.config.json`、从 `config.example.js` 生成 `config.js`，两个文件都被 `.gitignore` 忽略。
5. 重新编译。提示条消失、「我的 → 关于」里显示了环境 ID，就是真实模式。

常见问题：编译报「AppID 不合法」——检查导入时填的 AppID 和 `config.js` 的 `appid`；对话报「环境未初始化 / 未授权」——`envId` 填错或该环境不属于这个小程序。

### 第 4 步：上传体验版

1. 开发者工具右上角「上传」，填版本号和备注。
2. 登录[小程序后台](https://mp.weixin.qq.com/)，「管理 → 版本管理」，把刚上传的版本「选为体验版」。
3. 「管理 → 成员管理 → 体验成员」添加微信号，被添加的人用体验版二维码打开。
4. 个人主体的小程序只能体验版自用，见「已知问题」。

## 成长计划报名与领取

以下内容整理自腾讯云官方文档（核对日期 2026-12-30），**规则会变，以官方页面为准**：[小程序成长计划](https://docs.cloudbase.net/ai/ai-inspire-plan)、[使用指南](https://docs.cloudbase.net/ai/ai-inspire-plan-guide)。

- 报名入口：微信公众平台 → 行业能力 → 小程序成长计划。
- 权益：每期赠送生文 10 亿 Token、生图 10 万张（二期 2026-07-01 ~ 2026-12-31，三期 2027-01-01 ~ 2027-06-30）；报名时没有云开发环境的，可获得一个 6 个月有效的个人版环境。
- 限制：**一个小程序只能参加一次**；领取后不能换腾讯云账号或云开发环境；生文单次输入不能超过 50k Token，否则触发风控暂停使用。
- 用量查看：云开发控制台 → AI 模型用量。首页的数字只是本地估算。

### 额度来源规则提醒

自 2026-12-24 起，赠送额度只认三类调用来源：

1. 小程序基础库直接调用（本项目走这一种）；
2. 小程序调用的云函数 / 云托管（需以调用者的用户身份发起）；
3. 云开发控制台。

其他来源（例如从自己的服务器或第三方客户端用 API Key 直接请求）不会消耗赠送额度，改从云开发套餐扣除，套餐不能抵扣时调用失败。

## 配置说明

| 位置 | 字段 | 说明 |
|---|---|---|
| `config.js`（由 `config.example.js` 复制） | `appid` | 小程序 AppID，可选，用于关于页展示 |
| `config.js` | `envId` | 云开发环境 ID。空值或占位符（`your-xxx`、`<xxx>`）即演示模式 |
| `project.private.config.json` | `appid` | 开发者工具优先读取（已被 `.gitignore` 忽略）。仓库里的 `project.config.json` 不写 AppID；导入时填写，或用 `node scripts/setup-miniprogram.js` 写入 |
| `project.config.json` | `libVersion` | 调试基础库，3.17.4 |
| `app.json` | `darkmode` | 已设为 true，「跟随系统」主题才有效 |
| 我的 → 语言 | 界面语言 | 跟随系统 / 中文 / English |

配置统一由 `utils/config.js` 读取，源码里没有其他地方硬编码环境 ID。

## 模型清单

模型清单在 `config/models.js`，每个模型写明了赠送额度可抵扣的日期区间和下线日期，界面按当前日期自动置灰不可用的模型，发请求前自动换成可用的模型。官方规则变化时只改这一个文件。

| 模型 | 类型 | 赠送额度可抵扣 | 说明 |
|---|---|---|---|
| `hy4-flash` | 文本 | 二期、三期 | 默认，响应快 |
| `hy4` | 文本 | 二期、三期 | 能力更强 |
| `deepseek-v4.1-flash` | 文本 | 截至 2026-12-31 | 2027-01-01 起置灰并改用 `-1214`；2027-01-22 下线 |
| `deepseek-v4.1-flash-1017` | 文本 | 截至 2026-12-31 | 同上 |
| `deepseek-v4.1-flash-1214` | 文本 | 2027-01-01 起 | 三期新增；之前置灰显示「起可用」 |
| `hy-image-v3.5-preview` | 生图 | 二期、三期 | 8 种风格词、5 种尺寸，基础库 3.17.4+，图片地址 12 小时有效 |

来源：[期次模型表](https://docs.cloudbase.net/ai/ai-inspire-plan)、[已下线模型列表](https://docs.cloudbase.net/ai/deprecated-models)，核对日期 2026-12-30。

## 两种模式与判断方法

| | 演示模式 | 真实模式 |
|---|---|---|
| 触发条件 | 没有 `config.js`，或 `envId` 为空/占位符 | `config.js` 里有真实 `envId` |
| 对话 | 预置示例回复（按提问语言选择），打字机分块输出 | 调用云开发 AI |
| 生图 | 本地占位图，带「示例」角标 | 调用生图模型 |
| 额度 | 不消耗 | 消耗赠送额度 |
| 界面标志 | 各页顶部有提示条 | 无提示条 |

判断方法：看页面顶部有没有演示提示条；或「我的 → 关于」里环境 ID 一栏是否显示「未配置」；或打开「配置说明」页看「当前模式」。

## 常见问题 FAQ

**1. 模型下拉是空的怎么办？**
先确认不是演示模式以外的异常：当前版本的模型列表写在 `config/models.js`，不依赖云端。如果下拉为空，多半是页面没编译成功，清缓存重新编译；仍为空请带上控制台报错提 Issue。

**2. 调用失败，错误码怎么看？**
页面会显示错误码和提示。常见：422 内容审核未通过，换一种说法；429 请求过于频繁，稍等再试；超时（对话 60 秒、生图 150 秒）点重试；提示额度不足见第 5 条。其余见下面「常见报错排查」。

**3. 基础库需要多少版本？**
文本对话最低 3.15.1，生图最低 3.17.4。开发者工具里调高调试基础库，真机升级微信。

**4. 生图点了没反应？**
先看基础库是否 3.17.4+，页面会提示「请升级微信/基础库」。演示模式下返回的是本地占位图，不是 AI 结果。真实模式下检查环境是否有生图额度；保存相册失败多半是 downloadFile 合法域名没配置或拒绝了相册授权。

**5. 额度扣的是哪一笔？**
赠送额度只认小程序基础库、小程序调用的云函数/云托管、云开发控制台三类来源。本项目走小程序基础库，属于第一类。第三方 API 调用扣的是套餐资源点，需要开套餐抵扣。首页数字是本地估算，以云开发控制台为准。

**6. 能不能商用？**
代码是 MIT 许可，可以商用、修改和再分发，保留版权声明即可。但个人主体的小程序没有「深度合成 - AI 问答」服务类目，不能提交审核上线；企业主体上线前需要自行确认类目、备案和内容安全要求。AI 额度与活动规则以腾讯云官方为准。

**7. 能不能换环境？**
可以。改 `config.js` 里的 `envId`（必要时同时改 `appid` 与 `project.config.json`），重新编译。环境必须属于该小程序所关联的账号并已开通云开发。本地数据不跟着环境走。

**8. 演示模式怎么关？**
复制 `config.example.js` 为 `config.js` 并填入真实 `envId`，重新编译，顶部提示条消失即成功。演示模式预置的示例会话和图片可在配置说明页「清除演示数据」，只删带示例标记的数据，不动你自己的内容。

**9. 怎么切换英文界面？**
「我的 → 语言 / Language」选 English，立即生效。已经显示在页面上的一次性结果（例如工具算出的结果行、已生成的回复）不会重译，下次操作时用新语言。

**10. 提示「游客模式不能用云开发」？**
测试号不支持云开发。换成自己的 AppID（`node scripts/setup-miniprogram.js <文件夹> --appid … --env …`）。

**11. 为什么某个模型变灰了？**
模型清单按官方期次带了日期：不在赠送额度可抵扣区间的模型（还没开始、已经结束或已下线）会置灰，并写明原因，例如「2027年1月1日 起可用」「已不在赠送额度内」。这样不会在你不知情时从套餐扣费。之前选中的模型变灰后，发请求时会自动换成同系列可用的模型或 `hy4-flash`，并提示一次。

**12. 提示「内容太长，超过了单次输入上限」？**
官方规定单次输入超过 50k Token 会触发风控。本项目发送前按保守方式估算，超过 32k 时先省略最早的对话（回复下方会注明省略了几条），单条输入本身过长时拒绝发送。上限在 `services/ai-core.js` 的 `INPUT_TOKEN_LIMIT`。

**13. 画廊里的图片显示「已过期」？**
生图返回的图片地址 12 小时内有效。生成后会尝试下载保存到本机，保存失败（例如没配置 downloadFile 合法域名）的图片过期后就打不开了，只能复用提示词重新生成。

**14. 报错「请求太频繁或环境并发已满」？**
环境的并发打满了（官方错误码 `EXCEED_CONCURRENT_REQUEST_LIMIT`）。稍等几秒重试，或换一个模型（不同模型的资源池相互独立）。

## 常见报错排查

| 现象 | 原因与处理 |
|---|---|
| 提示基础库过低、生图页显示「请升级微信/基础库」 | 文本需要基础库 3.15.1+，生图需要 3.17.4+。升级微信，开发者工具里调高调试基础库 |
| AI 调用一直失败、提示云开发未初始化或环境不可用 | 用了游客模式或没开通云开发。换成自己的 AppID，并确认 `config.js` 的 `envId` 属于该小程序 |
| 提示额度不足 | 额度只认小程序基础库、小程序调云函数/云托管、云开发控制台三种来源（2026-12-24 起）。去云开发控制台查额度；首页的数字是本地估算，仅供参考 |
| 提示内容审核未通过（422） | 换一种说法，去掉敏感内容 |
| 提示请求过于频繁（429） | 稍等再试，生图同时只能有限并发 |
| 提示超时 | 对话 60 秒无响应、生图 150 秒无结果会判超时，点重试。小程序侧的超时上限没有官方说明（**未核实**） |
| 保存相册、复制、导入文件报 `privacy` 相关错误 | 没在隐私保护指引里声明对应接口，按下面的隐私清单补充并重新提交体验版 |
| 保存相册没反应或提示无权限 | 之前拒绝过授权，页面会引导打开设置页，打开「保存到相册」权限 |
| 生图成功但保存相册失败、图片显示「12 小时内有效」 | 远程图片 URL 只有 12 小时有效；下载失败多半是 downloadFile 合法域名没配置。页面提示的域名需要加到小程序后台「开发管理 → 开发设置 → 服务器域名 → downloadFile 合法域名」（图片域名**未核实**，以实际提示为准） |
| 回复显示「已降级整段」 | 当前基础库没有流式接口或迭代器不可用，自动改为整段返回，内容不受影响，只是没有打字机效果 |
| 调节温度后报参数错误 | 小程序基础库是否接受所有模型的 `temperature` **未核实**。应用在温度被拒时会自动去掉温度重试一次；仍失败请把温度设置恢复默认 |
| 选了 deepseek 模型被换成 hy4-flash | 这两个模型 2027-01-22 下线，到期后自动换回 `hy4-flash` 并提示 |
| 开发者工具导入报 `theme.json` 相关错误 | 项目没有 `theme.json`，见下面「深色模式配置」 |

### 深色模式配置

`app.json` 里设了 `"darkmode": true`，这样 `wx.getAppBaseInfo().theme` 才会返回系统主题，「跟随系统」才有效。按[官方文档](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/darkmode.html)，`theme.json` 与 `themeLocation` 只用来让 `app.json`/页面 json 里的颜色用 `@变量` 随主题切换，不是 `darkmode` 的前置条件，所以本项目没有提供。导航栏、窗口背景和 tabBar 的深色由代码里的 `wx.setNavigationBarColor`、`wx.setBackgroundColor` 和自定义 tabBar 处理。这一结论来自文档，没有在开发者工具里实测。

## 数据备份

在「我的 → 数据备份」：

- **导出**：生成 JSON（版本号、导出时间、设置、会话、收藏、用量、自定义提示词、生图画廊的元数据）。可以「复制 JSON」自己保存，也可以写成文件后「分享到文件传输助手」。
- **导入**：粘贴 JSON 或从聊天记录里选 `.json` 文件。先校验格式与版本并显示摘要，确认后才覆盖；校验失败不会改动现有数据，写入中途失败会回滚。
- **图片文件不在备份中**：生图画廊只备份提示词、尺寸、时间等元数据。恢复后这些图片显示占位图，只能「复用提示词」或删除。重要的图请先保存到相册。
- 备份里没有任何密钥。旧备份没有语言字段时按「跟随系统」处理。

## 已知问题

- **个人主体不能正式发布**：官方文档写明「深度合成 - AI 问答」服务类目个人主体不可用，所以只适合体验版自用，不能提交审核上线。
- **模型期次切换**：`deepseek-v4.1-flash` 与 `-1017` 只在 2026-12-31 前抵扣赠送额度，2027-01-22 下线；三期（2027-01-01 起）改为 `deepseek-v4.1-flash-1214`。本项目按日期自动切换，日期写在 `config/models.js`，官方调整时需要手动更新。
- **停止不取消服务端**：点「停止」只是丢弃后续内容、保留已生成部分，基础库文档没有提供取消请求的方法，服务端仍可能继续生成并消耗额度。
- **流式用量是估算**：流式接口只返回文本，没有 usage，用量按字数估算并标记「估算」；以云开发控制台为准。
- **温度参数未核实**：靠「被拒后去参重试」兜底。
- **工作日不含法定节假日**：日期间隔里的工作日只排除周六日。
- **切换语言不重译已显示的一次性结果**，见 FAQ 第 9 条。
- **本环境没有微信开发者工具**：导入、WXML/WXSS 渲染、深浅主题的实际外观、canvas 绘制、真机上的流式、生图、保存相册、剪贴板、`wx.shareFileMessage`、`wx.chooseMessageFile` 都没有验证过。

## 路线图

- 在开发者工具和真机上走一遍全部页面，修渲染与交互问题，补 downloadFile 域名。
- 如果拿到额度来源和计费细则，增加按官方 usage 的精确用量。
- 对话支持图片输入、会话搜索与导出为 Markdown。
- 备份增加图片文件打包（受体积限制，需要分片或云存储）。
- 工具箱追加更多纯本地小工具；工作日计算支持节假日表。
- 更多界面语言。

## 合规声明

本项目只做小程序内的正常调用。**不提供 API 网关、反向代理、access token 转发等绕过成长计划来源治理的功能**，源码中也没有这类代码。请勿把本项目用于违反微信、腾讯云平台规则或当地法律法规的用途。AI 生成内容需要自行审核后再使用。

## 隐私清单

小程序后台「设置 → 服务内容声明 → 用户隐私保护指引」需要声明：

| 接口 | 声明项 | 用途 |
|---|---|---|
| `wx.setClipboardData` / `wx.getClipboardData` | 剪切板 | 一键复制结果 |
| `wx.saveImageToPhotosAlbum` | 相册（仅写入） | 保存生成的图片、二维码 |
| `wx.chooseMessageFile` | 选中的照片或文件 | 导入备份 JSON |

其他说明：

- 对话内容、提示词会发送给云开发 AI 模型服务处理，这是 AI 功能本身所需。
- 历史、收藏、设置、用量只存在本机，不上传到任何自建服务器。
- 本项目没有设置 `__usePrivacyCheck__`。官方正文里没有直接查到这一开关的说明，**未核实**。

## 第三方库

| 名称 | 许可证 | 用途 | 来源 |
|---|---|---|---|
| qrcode-generator 1.4.4（作者 Kazuhiko Arase） | MIT | 二维码生成，文件 `utils/qrcode.js`，仅在文件头加了来源与许可说明，库代码未改 | [https://unpkg.com/qrcode-generator@1.4.4/qrcode.js](https://unpkg.com/qrcode-generator@1.4.4/qrcode.js) |
| eslint（开发依赖，不进小程序包） | MIT | 代码检查 | [https://eslint.org](https://eslint.org) |
| @eslint/js、globals（开发依赖，不进小程序包） | MIT | ESLint 推荐规则与全局变量表 | [https://www.npmjs.com/package/globals](https://www.npmjs.com/package/globals) |

运行时没有 npm 依赖。

## 开发与自检

需要 Node.js 22.13 或更高（CI 使用 Node 22）：

```bash
npm install            # 只安装 ESLint 等开发依赖
npm run lint           # ESLint，要求 0 报错 0 警告
node --test            # 单元与流程测试
node scripts/check.js  # 静态自检（12 条规则：页面文件、事件绑定、密钥、环境 ID、模型名白名单、语言包 key 一致等）
node scripts/pack.js   # 可选：在上一级目录生成 zip（不提交到仓库）
```

目录：`pages/`（页面，每页 `index.*` 加纯函数 `logic.js`）、`components/`（`dl-*` 公共组件）、`custom-tab-bar/`、`utils/`（存储、主题、备份、Markdown、i18n 等）、`services/`（`ai.js` 是唯一调用 `wx.cloud.extend.AI` 的地方）、`config/`（模型、工具、模板、演示数据）、`locales/`（中英语言包）、`test/`、`scripts/`。设计文档在 `docs/specs/`。

## 贡献

欢迎提 Issue 和 PR，流程与代码风格见 [CONTRIBUTING.md](CONTRIBUTING.md)。版本记录见 [CHANGELOG.md](CHANGELOG.md)。

## 许可证

[MIT](LICENSE)，Copyright (c) 2026 Xiaoding Studio。

## 自测结果

自测日期 2026-12-30，环境 Node 24、无微信开发者工具、无真机。

| 类别 | 内容 |
|---|---|
| **已验证**（Node 里真实执行） | `node --test` 350 项全部通过：Markdown 解析、存储上限与去重、备份导出 / 校验 / 导入 / 回滚往返、Token 估算与单次输入长度保护、Base64、主题解析、模型期次（二期 / 三期边界、下线、替代模型、选择器提示）、AI 错误归一化（含并发超限、内容审核、额度）、11 个工具与 12 个模板的纯函数、二维码库与中文 UTF-8、演示模式分流与示例数据、中英语言包 key 一致与切换流程；`node scripts/check.js` 12 条静态规则通过；ESLint 10 零报错；仓库脱敏扫描零命中（见 [docs/脱敏自查.md](docs/脱敏自查.md)） |
| **模拟验证**（假 `wx`、注入假 AI、真实页面对象，不是真机） | 对话流式落块、停止、降级、错误重试、重新生成、多会话、超长上下文裁剪；生图成功 / 超时 / 保存 / 画廊过期；文案生成与收藏；首页、收藏、设置、用量、备份、关于、我的页的数据与点击逻辑；工具页的复制与最近使用；演示模式完整流程；页面卸载与进后台时停止生成 |
| **未验证** | 导入开发者工具；WXML/WXSS 在真实渲染器里的外观与深浅主题；基础库 3.17.4 实机；`wx.cloud.extend.AI` 的真实返回、流式、温度参数与生图；保存相册、剪贴板、`chooseMessageFile`、`shareFileMessage` 真机表现；canvas 2d 二维码绘制；英文界面排版；长按手势、`textarea` 自适应高度；真实的额度 / 审核 / 并发错误对象；downloadFile 合法域名 |
