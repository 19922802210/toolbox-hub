# 工具箱中枢 · Toolbox Hub

[English](README.en.md) | 简体中文

> **第一次用？** 看[新手上手与验收](docs/GETTING-STARTED.md)：`bash scripts/preview.sh` 预览，`bash scripts/accept.sh` 一条命令验收。

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

> **English summary.** Toolbox Hub is a collection of ready-to-use open-source tools by Xiaoding Studio: two WeChat Mini Programs that call Tencent CloudBase AI the officially supported way, and a set of offline-first web tools for property-management offices and everyday work (rostering, attendance, archive boxes, night checks, a shift-scheduling solver, a patrol PWA, a personal knowledge base, a brand kit designer, a multi-model AI chat workbench and a mall-management simulation game). Nothing needs a server and the repository contains no keys. Every module has a demo mode, so you can see all pages before configuring anything. Full English docs: [README.en.md](README.en.md).

一组「下载就能用」的开源小工具：两个按官方方式接入腾讯云开发 AI 的微信小程序，以及一批纯本地运行的网页工具（物业办公工具台、排班求解、安全巡检、知识库、品牌设计、AI 聊天工作台、经营模拟游戏）。

- **不需要服务器**：网页工具双击 `index.html` 就能用，数据存在你自己的浏览器里；小程序只调用你自己的云开发环境。
- **仓库里没有任何密钥**：配置一律走 `config.example.*` 示例文件或页面里的设置项，真实配置只留在本机。
- **先看再配**：每个模块都有演示模式，用虚构的示例数据把所有页面跑一遍，填了配置才发起真实调用。

## 项目地图

| 模块 | 文件夹 | 类型 | 一句话介绍 | 状态 |
|---|---|---|---|---|
| 综合工具箱 | [`miniapp-toolbox/`](miniapp-toolbox/) | 微信小程序 | AI 对话、生图、文案工坊，19 个纯本地小工具，可选的行业模板包，首页个性化；二期云同步（实验，默认关闭，云函数需你确认后手动部署） | 可用 |
| CloudBase AI 小程序模板 | [`cloudbase-miniapp-ai-starter/`](cloudbase-miniapp-ai-starter/) | 微信小程序模板 | 给领了成长计划额度的开发者：克隆、填环境 ID，就有一个能用的 AI 小程序；可单独拆成仓库 | 可用 |
| 物业办公工具台 | [`property-office-desk/`](property-office-desk/) | 本地网页 | 排班、考勤、档案盒台账、夜间抽查，导出 Excel、A4 横向打印，4 套场景预设，中英界面 | 可用 |
| 智能排班求解器 | [`shift-scheduler/`](shift-scheduler/) | 本地网页 + 命令行 | 按约束自动排班，排不出来时给出极小冲突集和可一键应用的放宽建议，导出 Excel | 可用 |
| 品牌设计生成器 | [`brand-studio/`](brand-studio/) | 本地网页 | Logo SVG 编辑器（60 个自绘图标、10 个模板、一键生成 6 个方案）、品牌色卡（5 种配色方案、50~900 梯度、WCAG 对比度与最近合格色）、导出 SVG / PNG / 图标 ZIP / 品牌包 | 可用 |
| 多模型 AI 聊天工作台 | [`ai-chat-workbench/`](ai-chat-workbench/) | 本地网页 | 自己填接口和 Key（只存本机，可选只本次有效），2~4 个模型并排对比，演示模式，导出 Markdown | 可用 |
| 物业安全巡检 PWA | [`patrol-pwa/`](patrol-pwa/) | PWA | 离线巡检打卡（扫码 / 编码 / 列表）、异常拍照转工单、SVG 统计图表、二维码标签，数据存 IndexedDB | 可用 |
| 个人知识库 | [`knowledge-base/`](knowledge-base/) | 本地网页 | Markdown 笔记、`[[双向链接]]` 与反向链接、关系图谱、全文搜索、历史版本、导入导出（兼容 Obsidian） | 可用 |
| 商场物业经营模拟 | [`mall-tycoon/`](mall-tycoon/) | 网页游戏 | 按月推进的商场物业经营小游戏：招商谈判与续约、客流模型、人员与设备、营销边际递减、消防检查与重大事故、损益表与 SVG 曲线、27 种随机事件、3 个存档位 + 自动存档，所有公式公开 | 可用 |

状态说明：**可用** = 已合并进 `main` 且自测通过；**评审中** = 已有对应的 Pull Request；**规划中** = 还没开始。各模块的进度和自测记录见 [PROGRESS.md](PROGRESS.md)，收尾验收清单（完成项、测试结果、未完成 / 降级项、需要你做的事）见 [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md)。

**配套工具**（给模块开发者用，不是独立产品）：

| 名称 | 文件夹 | 用途 |
|---|---|---|
| 工具箱中枢设计系统 | [`design-system/`](design-system/) | 统一的颜色、字号、间距、圆角令牌，网页与小程序两套组件，深浅主题；各模块的界面配色来自这里 |
| 小程序预览器 | [`tools/wx-preview/`](tools/wx-preview/) | 没有微信开发者工具时，在浏览器里近似渲染小程序页面并截图（小程序 README 的截图都由它生成，以真机为准） |

## 快速开始（10 分钟）

### 网页工具

1. 下载本仓库：`git clone` 或在 GitHub 页面点 **Code → Download ZIP** 后解压。
2. 进入想用的文件夹，用新版 Chrome、Edge、Firefox 或 Safari 打开 `index.html`（双击即可，不需要联网）。
3. 第一次打开时点页面上的「载入演示数据」先看效果，正式使用前再清空。

需要 Service Worker 的功能（例如巡检 PWA 的「安装到桌面」和离线缓存）必须通过 `http://localhost` 打开：在模块目录运行 `npm run serve`（只用 Node 自带模块，不用安装依赖），或者用任何静态文件服务器。

### 微信小程序

1. 安装 [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)。
2. 导入 `miniapp-toolbox/` 或 `cloudbase-miniapp-ai-starter/` 文件夹。没有 AppID 时选「测试号」，项目会自动进入演示模式，所有页面都能点。
3. 需要真实调用 AI 时，把模块里的 `config.example.js` 复制为 `config.js`，填入你自己的 AppID 和云开发环境 ID（`config.js` 已被 `.gitignore` 忽略，不会被提交）。详细步骤见各模块 README。

### 参与开发

需要 Node.js 22.13 或更高版本：

```bash
npm ci          # 安装 ESLint 与 Prettier（只有开发时需要）
npm run check   # lint + 格式检查 + 脱敏扫描 + 模块规范检查 + 全部单测
```

合格标准见 [docs/QUALITY.md](docs/QUALITY.md)，检查报错、脱敏误报、CI 失败等问题见 [docs/DEV-FAQ.md](docs/DEV-FAQ.md)。

## 合规声明

- 小程序只在小程序内正常调用云开发 AI：小程序端用基础库自带的 `wx.cloud.extend.AI`；需要云函数的功能由小程序调用云函数，并在云函数里以本次调用的用户身份发起 AI 请求。
- **本项目不提供、也不接受**任何 API 网关、反向代理、access token 转发，或把小程序额度包装成外部 OpenAI 兼容接口之类绕过来源治理的功能。
- 小程序成长计划赠送的 Token 和生图额度只认三类来源：小程序基础库、小程序调用的云函数 / 云托管、云开发控制台。其他来源（例如拿 API Key 直接请求 HTTP API）不会消耗赠送额度，会改从云开发套餐扣除，套餐不能抵扣时直接失败。
- 网页项目（例如 AI 聊天工作台）调用的是你自己填写的第三方接口和 Key，与成长计划额度无关，费用由对应服务商按其规则收取。
- 规则会变，一律以腾讯云官方文档为准：[小程序成长计划](https://docs.cloudbase.net/ai/ai-inspire-plan)、[成长计划使用指南](https://docs.cloudbase.net/ai/ai-inspire-plan-guide)。更完整的说明见 [docs/COMPLIANCE.md](docs/COMPLIANCE.md)。

## 隐私与数据

- 没有自建服务器、没有统计埋点、不加载任何第三方 CDN，网页工具断网也能用。
- 数据存在本机：浏览器的 localStorage / IndexedDB，或小程序的本地存储。每个模块都提供 JSON 备份导出与导入。
- 演示数据全部虚构（张三、李四、示例公司），不包含真实的人、电话或地址。
- 提交前有脱敏扫描（`npm run sanitize`），CI 也会跑一遍，扫描规则见 [scripts/sanitize-scan.js](scripts/sanitize-scan.js)。

## 常见问题

**需要买服务器或开通付费服务吗？**
不需要。网页工具完全在本地运行；小程序的演示模式不访问云端。真实调用 AI 时用的是你自己云开发环境里的额度，本项目不会替你开通任何付费项目。

**数据会被上传吗？**
不会。除了你在 AI 相关模块里主动发起的请求（发往你自己配置的云开发环境或接口），所有数据都只在本机。

**换电脑或换浏览器，数据怎么搬？**
在原来的浏览器里用「导出备份（JSON）」，到新环境里「导入」。注意：同一台电脑上，双击打开（`file://`）和用 `localhost` 打开是两个独立的存储空间。

**为什么双击打开后有的功能不能用？**
浏览器只允许在 `http(s)` 页面里注册 Service Worker，所以 PWA 的安装和离线缓存需要 `npm run serve`。其余功能双击打开即可使用。

**没有小程序 AppID 能运行吗？**
能。用开发者工具的「测试号」导入，项目会自动进入演示模式。要真实调用 AI，必须有自己的 AppID 和云开发环境。

**成长计划的额度为什么没扣，反而扣了套餐资源点？**
多半是调用来源不在允许范围内，或者调用了不在赠送范围的模型。先看 [docs/COMPLIANCE.md](docs/COMPLIANCE.md) 里的来源规则和模型清单，再到云开发控制台的「AI 模型用量」核对。

**可以商用吗？**
代码按 MIT 许可证开放，可以商用。但小程序上线要自己满足平台规则，例如服务类目、主体资质、内容安全和生成式 AI 相关的备案要求。

**为什么不做 API 网关或「把额度转成 OpenAI 接口」？**
这类做法违反成长计划的来源治理规则，可能导致额度被停用。本项目不做，也不会合并相关的 PR。

**只想用其中一个工具，可以只拷一个文件夹吗？**
可以。每个模块的文件夹都能单独运行；网页工具不依赖仓库里的其他文件。

**README 里的截图是真机截图吗？**
网页工具的截图来自无头 Chromium 浏览器；小程序截图会注明来源。没有真机或开发者工具验证过的内容，各模块都在「自测结果」里写明了。

## 路线图

- **v0.1.0（待发布）**：上表全部模块的首个可用版本，统一的 lint、格式、脱敏扫描、模块规范检查与 CI；综合工具箱附带二期云同步的实验版（默认关闭，云函数没有部署）。发布说明草稿见 [docs/RELEASE-v0.1.0.md](docs/RELEASE-v0.1.0.md)，由仓库所有者确认后手动发布。
- **v0.2.0**：在真实云开发环境部署并验证小程序二期（按 `miniapp-toolbox/docs/phase2/test-plan.md` 逐项确认），补上倒数日同步；在微信开发者工具和真机上走一遍两个小程序；更多文案模板与行业模板包。
- **以后**：根据 Issue 反馈决定。欢迎在 [Issues](../../issues) 里提需求。

## 参与贡献

欢迎提 Issue 和 Pull Request。开始前请读 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [docs/CONVENTIONS.md](docs/CONVENTIONS.md)，并遵守 [行为准则](CODE_OF_CONDUCT.md)。发现安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 许可证

[MIT](LICENSE) © 2026 Xiaoding Studio。各模块引用的第三方库及其许可证列在对应模块的 README 里。
