# v0.2.0 Release 说明草稿 / Release notes draft

> 草稿。由仓库所有者确认后手动发布，本项目的自动化流程不会创建 Release。v0.1.0 没有公开发布过，v0.2.0 将是第一个公开版本。
> Draft. The repository owner publishes it by hand after review; no automation creates a Release. v0.1.0 was never published, so v0.2.0 will be the first public version.

## 亮点 / Highlights

- 原生微信小程序模板，只通过 `wx.cloud.extend.AI` 调用云开发 AI，**无云函数、无数据库、无密钥、无构建**。
- 演示模式：用开发者工具的游客模式就能导入运行，所有页面都能点，不消耗额度。
- 模型清单跟随成长计划期次：每个模型带可抵扣日期与下线日期，到期自动置灰并切换，避免在不知情时从套餐扣费。
- 单次输入长度保护：避开官方 50k Token 风控线，超长时自动省略最早的对话。
- 功能完整：AI 对话（流式、多会话、Markdown、提示词预设）、AI 生图、12 个文案模板、11 个本地工具、深浅主题、中英双语、数据备份。
- MIT 许可证，ESLint 10、350 项单测、12 条静态自检规则，CI 使用 Node 22。

English:

- A native WeChat mini program template that calls CloudBase AI only through `wx.cloud.extend.AI`: **no cloud functions, no database, no keys, no build step**.
- Demo mode: import it with a DevTools tourist account and every page works without using any quota.
- The model list follows the Growth Plan phases: each model carries the dates its free quota applies and its retirement date, and expired models are grayed out and replaced automatically, so the plan is never billed without you knowing.
- Single-request input guard: stays below the official 50k-token risk-control limit by dropping the oldest turns when a conversation gets too long.
- Complete features: AI chat (streaming, multiple chats, Markdown, prompt presets), image generation, 12 copy templates, 11 local tools, light and dark themes, Chinese and English UI, data backup.
- MIT license, ESLint 10, 350 unit tests, 12 static self-check rules, CI on Node 22.

## 安装方法 / Install

1. 下载源码，用微信开发者工具导入本文件夹（游客模式即可看演示），调试基础库选 3.17.4 以上。/ Download the source and import this folder in WeChat DevTools (a tourist account is enough for the demo); pick base library 3.17.4 or later.
2. 要真实调用：复制 `config.example.js` 为 `config.js` 填 `appid` 与 `envId`，并把 `project.config.json` 的 `appid` 改成自己的。/ For real calls, copy `config.example.js` to `config.js`, fill in `appid` and `envId`, and set your own `appid` in `project.config.json`.
3. 上传体验版并添加体验成员。/ Upload a trial version and add trial members.

详见 / Details: [README](../README.md#快速开始) · [README (English)](../README.en.md#quick-start)。

## 已知问题 / Known issues

- 没有在微信开发者工具和真机上验证过（开发环境没有这些工具），真实流式、生图、保存相册、深浅主题外观等以真机为准。/ Not verified in WeChat DevTools or on a device (neither was available); real streaming, image generation, saving to the album and theme appearance are decided by a real device.
- 个人主体的小程序没有 AI 问答类目，只能体验版自用。/ Mini programs registered to individuals cannot get the AI Q&A category, so they are limited to personal use in a trial version.
- 「停止生成」只丢弃后续内容，不能取消服务端请求。/ "Stop" only discards the rest of the output; it cannot cancel the server request.
- 流式接口不返回用量，本地用量按字数估算。/ The streaming API returns no usage, so local usage is estimated from the text length.
- 模型期次日期写在 `config/models.js`，官方调整后需要手动更新。/ Phase dates live in `config/models.js` and must be updated by hand when the official plan changes.
- 成长计划三期（2027-01-01 起）的生图模型官方只列 `hy-image-v3.5`，模板目前调用 `hy-image-v3.5-preview`，三期开始前需要核对（见仓库 `docs/COMPLIANCE.md`）。/ For phase 3 (from 2027-01-01) the official table lists only `hy-image-v3.5` as the image model while the template calls `hy-image-v3.5-preview`; check before phase 3 starts (see the repository's `docs/COMPLIANCE.en.md`).

## 发布前检查 / Before publishing

- [ ] `node scripts/sanitize-scan.js <本文件夹 / this folder> --deny-file <私有词表 / private word list>` 零命中 / zero hits
- [ ] `npm ci && npm run lint && npm test && node scripts/check.js` 通过 / pass
- [ ] 截图放进 `docs/screenshots/` 并在 README 引用（已有 8 张近似渲染）/ Screenshots in `docs/screenshots/` and referenced from the README (8 approximate renderings exist)
- [ ] 填写仓库简介与 Topics（见 `docs/仓库设置建议.md`）/ Fill in the description and topics (see `docs/仓库设置建议.md`)
