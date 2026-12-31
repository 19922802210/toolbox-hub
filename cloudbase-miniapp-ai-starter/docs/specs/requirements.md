# 需求（开源版）/ Requirements

## 背景 / Background
腾讯云小程序成长计划赠送大模型 Token 与生图额度，很多开发者领了不知道怎么用。本项目 cloudbase-miniapp-ai-starter 是开箱即用的微信小程序 AI 模板：填入自己的 AppID 与 CloudBase 环境 ID，即可使用 AI 对话、AI 生图、文案工坊和本地工具箱。

English: an out-of-the-box WeChat mini program template for CloudBase AI. Fill in your own AppID and environment ID to get chat, image generation, copywriting templates and local tools.

## 范围 / Scope
继承自用版全部功能（对话、生图、文案工坊、工具箱、主题、收藏、备份），在此基础上新增：

1. 脱敏：源码、文案、测试不含个人名字、真实环境 ID、原始 ID、工作痕迹。演示数据只用张三、李四、示例公司。
2. 统一配置：`config.example.js` 全为占位符；真实配置放 `config.js`（被 `.gitignore` 忽略）；统一由 `utils/config.js` 读取。
3. 演示模式：环境 ID 为空或占位符时进入演示模式，不调用 `wx.cloud.init`，AI 返回预置演示数据（FEAT-002 实现）。
4. 中英双语界面（FEAT-003 已实现）：全部界面文案、页面标题、自定义 tabBar、错误提示、模板、预设、工具名称都有中英文两套，设置页可切换（跟随系统/中文/English），切换立即生效；英文界面下发给模型的提示词也是英文。README 顶部英文简介在后续步骤补。
5. 开源标配文件：LICENSE（MIT）、README、CONTRIBUTING、Issue/PR 模板、CI（ESLint）、CHANGELOG、Release 草稿（后续步骤）。
6. 合规：只做小程序内正常调用，不提供 API 网关、反代、access token 转发。

English summary of the scope: (1) sanitized sources, copy and tests; (2) one config path — placeholder-only `config.example.js`, git-ignored `config.js`, read by `utils/config.js`; (3) demo mode when the environment ID is empty or a placeholder; (4) a complete zh / en UI; (5) the standard open-source files; (6) compliance — only normal in-app calls, no gateway, reverse proxy or token forwarding. 0.2.0 adds the dated model list following the Growth Plan phases and the single-request input guard.

## 验收 / Acceptance
- `node --test`、`node scripts/check.js`、`npx eslint .` 全部通过。
- 仓库内搜不到个人名字、真实环境 ID、密钥形似字符串。
- 没有 `config.js` 时 `isDemo()` 为 true（占位符、空串、异常三种情形有单测）。
- 真机与 WXML 渲染没有微信开发者工具可验证，一律写「未验证」。

English: `node --test`, `node scripts/check.js` and `npx eslint .` all pass; no personal names, real environment IDs or key-like strings anywhere; without `config.js`, `isDemo()` is true (placeholder, empty and error cases have unit tests); real-device and WXML rendering cannot be checked without DevTools and are marked "not verified".

## 非目标 / Non-goals
不部署云函数、不建数据库、不引入付费服务、不引入来历不明的第三方库。
English: no cloud functions to deploy, no database, no paid services and no third-party libraries of unknown origin.
