# v0.1.0 发布说明（草稿）

> 草稿，等全部 PR 合并并由仓库所有者确认后，再手动发布到 GitHub Releases。本项目不会自动发布。建议标签 `v0.1.0`，标题「工具箱中枢 v0.1.0 / Toolbox Hub v0.1.0」。

## 亮点

工具箱中枢的第一个版本：两个按官方方式接入腾讯云开发 AI 的微信小程序，七个纯本地运行的网页工具，全部中英双语、自带演示模式，仓库里没有任何密钥。

| 模块 | 一句话 |
|---|---|
| 综合工具箱 `miniapp-toolbox/` | AI 对话、生图、文案工坊，19 个本地小工具，行业模板包，首页个性化；附带二期云同步实验版（默认关闭，云函数需手动部署） |
| CloudBase AI 小程序模板 `cloudbase-miniapp-ai-starter/` 0.2.0 | 克隆、填环境 ID 就有一个能用的 AI 小程序；模型清单按成长计划期次带日期，单次输入长度保护 |
| 物业办公工具台 `property-office-desk/` | 排班、考勤、档案盒台账、夜间抽查，导出 Excel、A4 横向打印 |
| 智能排班求解器 `shift-scheduler/` | 按约束自动排班，排不出来时给出极小冲突集和放宽建议 |
| 品牌设计生成器 `brand-studio/` | Logo SVG 编辑器、品牌色卡与 WCAG 对比度检查，导出图标 ZIP 和品牌包 |
| 多模型 AI 聊天工作台 `ai-chat-workbench/` | 自己填接口和 Key，2~4 个模型并排对比，不做任何代理 |
| 物业安全巡检 PWA `patrol-pwa/` | 离线巡检打卡、异常转工单、统计图表、二维码标签 |
| 个人知识库 `knowledge-base/` | Markdown、双向链接、关系图谱、全文搜索，兼容 Obsidian 的导入导出 |
| 商场物业经营模拟 `mall-tycoon/` | 36 个月经营小游戏，27 种随机事件，所有公式公开 |

配套：工具箱中枢设计系统 `design-system/`、小程序预览器 `tools/wx-preview/`；统一的 ESLint / Prettier、脱敏扫描（含 git 历史）、模块规范检查和 CI。共 2003 项单测，8 套浏览器端到端测试。

## 安装与运行

- 网页工具：下载源码，双击模块里的 `index.html`；巡检 PWA 的安装与离线缓存需要在模块目录运行 `npm run serve` 后用 `http://localhost` 打开。
- 微信小程序：用微信开发者工具导入模块文件夹，没有 AppID 时用测试号，自动进入演示模式；真实调用 AI 时复制 `config.example.js` 为 `config.js` 并填自己的环境 ID。
- 开发：Node.js 22.13+，`npm ci && npm run check`。

## 已知问题

- 两个小程序没有在微信开发者工具和真机上验证；README 截图是近似渲染。
- 二期云同步是实验功能，云函数没有部署过，需要在真实环境按 `miniapp-toolbox/docs/phase2/test-plan.md` 验证；倒数日暂不同步。
- 成长计划三期（2027-01-01 起）的生图模型待核对：官方表格只列 `hy-image-v3.5`，小程序目前调用 `hy-image-v3.5-preview`（见 `docs/COMPLIANCE.md`）。
- 网页工具只在 Chromium 里完整测试过。
- 各模块自己的已知问题见模块 README 的「已知问题」一节；完整清单见 [ACCEPTANCE.md](ACCEPTANCE.md)。

## 致谢

感谢所有提交 Issue 和 PR 的朋友。

---

# v0.1.0 Release Notes (draft)

> Draft. It will be published by hand after all PRs are merged and the repository owner approves; the project never publishes on its own. Suggested tag `v0.1.0`, title "Toolbox Hub v0.1.0 / 工具箱中枢 v0.1.0".

## Highlights

The first release of Toolbox Hub: two WeChat Mini Programs that call Tencent CloudBase AI the officially supported way and seven offline web tools, all bilingual (Chinese / English) with demo modes, and no keys anywhere in the repository.

| Module | In one line |
|---|---|
| All-in-One Toolbox `miniapp-toolbox/` | AI chat, images and Copy Studio, 19 local tools, industry template packs, home personalization; ships an experimental phase-2 cloud sync (off by default, cloud functions deployed by hand) |
| CloudBase AI Starter `cloudbase-miniapp-ai-starter/` 0.2.0 | Clone it, fill in an environment ID and you have a working AI mini program; dated model list per Growth Plan phase, input-length guard |
| Property Office Desk `property-office-desk/` | Rosters, attendance, archive-box ledger and night checks, Excel export, A4 landscape printing |
| Shift Scheduler `shift-scheduler/` | Constraint-based rostering with minimal conflict sets and relaxations when no roster exists |
| Brand Studio `brand-studio/` | Logo SVG editor, brand palette with WCAG contrast checks, icon ZIP and brand kit export |
| AI Chat Workbench `ai-chat-workbench/` | Bring your own endpoint and key, compare 2–4 models side by side, no proxy of any kind |
| Patrol PWA `patrol-pwa/` | Offline patrol check-ins, issues to work orders, statistics charts, QR labels |
| Knowledge Base `knowledge-base/` | Markdown, wiki links, graph view, full-text search, Obsidian-compatible import / export |
| Mall Tycoon `mall-tycoon/` | A 36-month mall management game with 27 random events and all formulas public |

Supporting pieces: the Toolbox Hub Design System `design-system/`, the mini program previewer `tools/wx-preview/`, shared ESLint / Prettier, a sanitization scan (including git history), module checks and CI. 2003 unit tests and 8 browser e2e suites.

## Install and run

- Web tools: download the source and open `index.html` in the module folder; the Patrol PWA's install and offline cache need `npm run serve` in its folder and a `http://localhost` URL.
- WeChat Mini Programs: import the module folder into WeChat DevTools; with a test account and no AppID it starts in demo mode. For real AI calls, copy `config.example.js` to `config.js` and fill in your own environment ID.
- Development: Node.js 22.13+, `npm ci && npm run check`.

## Known issues

- Neither mini program was checked in WeChat DevTools or on a device; README screenshots are approximate renderings.
- Phase-2 cloud sync is experimental: its cloud functions have never been deployed and need verification in a real environment per `miniapp-toolbox/docs/phase2/test-plan.en.md`; countdowns do not sync yet.
- The Growth Plan phase-3 image model (from 2027-01-01) needs checking: the official table lists only `hy-image-v3.5`, while the mini programs call `hy-image-v3.5-preview` (see `docs/COMPLIANCE.en.md`).
- The web tools were fully tested in Chromium only.
- Each module lists its own known issues in its README; the full list is in [ACCEPTANCE.en.md](ACCEPTANCE.en.md).

## Thanks

Thanks to everyone who files issues and pull requests.
