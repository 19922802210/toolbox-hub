# 更新日志 / Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/)，版本号遵循语义化版本。

## [0.2.0] - 2026-12-30

### Changed / 变更
- 模型清单改为带日期的配置：按成长计划期次标注每个模型可抵扣赠送额度的区间与下线时间；2027-01-01 起三期新增 `deepseek-v4.1-flash-1214`，`deepseek-v4.1-flash` 与 `-1017` 不再抵扣并于 2027-01-22 下线。不在可抵扣区间的模型置灰并写明原因，请求前自动换成同系列可用模型或 `hy4-flash`。
- `project.config.json` 的 `appid` 默认改为 `touristappid`，没有 AppID 也能导入并运行演示模式；快速开始改为「先看演示，再接入环境」。
- 成长计划说明按 2026-12-30 的官方文档更新：报名入口、二期 / 三期额度、来源治理、单次输入 50k Token 风控。
- 开发依赖升级到 ESLint 10、`@eslint/js` 10、`globals` 17；CI 改用 Node 22 与 `actions/checkout@v7`、`actions/setup-node@v7`，权限只读。
- 代码按仓库统一的 Prettier 规则格式化（WXML 除外）。

### Added / 新增
- 单次输入长度保护：发送前保守估算 Token，超过 32k 时从最早的对话开始省略（回复下方注明省略了几条），单条输入过长时拒绝发送（错误码 `E_INPUT_TOO_LONG`）。
- 错误归一化识别官方并发超限错误 `EXCEED_CONCURRENT_REQUEST_LIMIT`（归为可重试的 `E_RATE`，提示稍后重试或换模型）。
- 不可选模型被点击时，提示具体原因（已下线 / 某日起可用 / 已不在赠送额度内）。
- 新增单测 9 项（输入长度保护、错误码、提示文案），共 337 项。

### Fixed / 修复
- 演示模式预置消息补上 id（读取旧数据时自动补齐），复制 / 收藏 / 重新生成不再找错消息；style v2 下按钮恢复整行宽度、禁用态保留原色；首页宫格去掉与 tabBar 重复的「我的」；`scripts/check.js` 跳过 `.tmp/`；通过更严格的 ESLint 规则。
- 关于页额度说明随日期给出当前可抵扣的模型名单，不再写死「4 个模型」。
- 静态检查的模型白名单改为读取 `config/models.js`，与配置保持一致。
- 单测里的「密钥 / 手机号 / AppID」负面样例改为运行时拼接，仓库脱敏扫描 0 命中。

### English summary

- Dated model catalog following the Growth Plan phases (`deepseek-v4.1-flash-1214` from 2027-01-01; `deepseek-v4.1-flash` / `-1017` stop using the free quota then and retire on 2027-01-22); unusable models are greyed out with the reason and requests switch automatically.
- Single-request input guard below the official 50k-token limit (`E_INPUT_TOO_LONG`), concurrency-limit error mapping, reason-specific toasts for disabled models.
- `touristappid` by default so the demo runs without an AppID; Growth Plan notes updated from the official docs (2026-12-30).
- ESLint 10, Node 22 CI with `actions/*@v7`, Prettier formatting.
- Fixes: demo messages get ids, full-width and readable buttons under style v2, no duplicate "Me" home entry, `check.js` skips temp folders, About page model list follows the date, check-script whitelist read from `config/models.js`, runtime-built negative samples (sanitization scan: 0 hits). 341 tests.

## [0.1.0] - 2026-12-29

首个开源版本 / First open-source release.

### 新增 / Added

- AI 对话：4 个文本模型、流式输出、多会话、Markdown 渲染、系统提示词预设、复制/重新生成/收藏。
- AI 生图：`hy-image-v3.5-preview`、8 种风格词、5 种尺寸、画廊、保存相册。
- 文案工坊：12 个模板，填空表单与流式生成。
- 工具箱：11 个纯本地工具。
- 演示模式：没有配置环境 ID 时使用预置回复、占位图与示例数据，不调用云端。
- 配置：`config.example.js` 与 `utils/config.js` 统一读取，根目录 `config.js` 被 git 忽略（`.gitignore` 写作 `/config.js`），`utils/config.js` 入库。
- 中英双语界面，设置页可切换并立即生效，英文界面下发给模型的提示词也是英文。
- 浅色、深色、跟随系统主题；自定义 tabBar；数据备份与恢复。
- 开源标配：MIT 许可证、中英文 README、CONTRIBUTING、Issue/PR 模板、GitHub Actions CI、ESLint。
- 静态自检脚本 `scripts/check.js`（12 条规则）与 328 项单元和流程测试。

### 已知问题 / Known issues

见 README「已知问题」。未在微信开发者工具与真机上验证。
