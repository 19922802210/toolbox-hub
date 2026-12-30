# 贡献指南 / Contributing

感谢你愿意改进 CloudBase AI Starter。Thanks for helping improve this project. 中文为主，关键处附英文。

## 提 Issue / Filing an issue

1. 先搜索现有 Issue，避免重复。
2. 选择模板：Bug 报告或功能建议（`.github/ISSUE_TEMPLATE/`）。
3. Bug 报告请写清：基础库版本、开发者工具或微信版本、演示模式还是真实模式、界面语言、复现步骤、错误码或控制台报错。
4. **不要在 Issue 里贴环境 ID、AppID、密钥或任何个人数据。** Never paste environment IDs, AppIDs, keys or personal data.

## 提 PR / Opening a pull request

1. Fork 后从 `main` 新建分支，分支名如 `fix/chat-retry`、`feat/tool-hash`。
2. 一个 PR 只做一件事，保持改动小而聚焦。
3. 提交前在仓库根目录本地跑通：

   ```bash
   npm install
   npm run lint           # 0 报错 0 警告
   node --test            # 全部通过
   node scripts/check.js  # 静态自检通过
   ```

4. 改了界面文案时，`locales/zh` 与 `locales/en` 必须同时改，key 一一对应，英文包不能含汉字（`scripts/check.js` 规则 11 会检查）。WXML 里不要硬编码中文（规则 12）。
5. 新增逻辑尽量放进页面的 `logic.js` 纯函数并补 `test/` 单测。
6. 没法在开发者工具或真机验证的部分，请在 PR 里如实写「未验证」。
7. 按 PR 模板填写。

## 代码风格 / Code style

- 原生小程序，CommonJS，无构建，不引入运行时 npm 依赖；要引入第三方库先在 Issue 里讨论，并在 README 的「第三方库」表登记名称、用途、许可证。
- 注释用中文，关键函数写 JSDoc。
- AI 调用只能在 `services/ai.js`；配置只能经 `utils/config.js` 读取，不要在源码里写环境 ID。
- 不要加 API 网关、反向代理、access token 转发之类绕过额度来源治理的功能，这类 PR 会被拒绝。
- ESLint 配置在 `eslint.config.js`，以它为准。缩进 2 空格，单引号，分号结尾。

## 提交信息格式 / Commit messages

`类型: 简述`，类型取下列之一：

| 类型 | 用途 |
|---|---|
| `feat` | 新功能 |
| `fix` | 修 bug |
| `docs` | 文档 |
| `refactor` | 重构，不改行为 |
| `test` | 测试 |
| `chore` | 构建、依赖、配置 |

示例：`fix: 生图超时后按钮不可再点`、`docs: 补充基础库版本说明`。

## 行为准则

友善、就事论事。不接受人身攻击与骚扰。
