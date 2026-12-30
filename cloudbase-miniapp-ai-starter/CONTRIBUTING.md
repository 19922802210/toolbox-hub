# 贡献指南 / Contributing

感谢你愿意改进 CloudBase AI Starter。下面每一条都有中文和英文。
Thanks for helping improve CloudBase AI Starter. Every item below is in Chinese and English.

## 提 Issue / Filing an issue

1. 先搜索现有 Issue，避免重复。/ Search existing issues first to avoid duplicates.
2. 选择模板：Bug 报告或功能建议（`.github/ISSUE_TEMPLATE/`）。/ Pick a template: bug report or feature request (`.github/ISSUE_TEMPLATE/`).
3. Bug 报告请写清：基础库版本、开发者工具或微信版本、演示模式还是真实模式、界面语言、复现步骤、错误码或控制台报错。/ For bugs, include the base library version, the DevTools or WeChat version, demo or real mode, the UI language, steps to reproduce, and the error code or console output.
4. **不要在 Issue 里贴环境 ID、AppID、密钥或任何个人数据。** / **Never paste environment IDs, AppIDs, keys or personal data in an issue.**

## 提 PR / Opening a pull request

1. Fork 后从 `main` 新建分支，分支名如 `fix/chat-retry`、`feat/tool-hash`。/ Fork, then branch from `main` with a name such as `fix/chat-retry` or `feat/tool-hash`.
2. 一个 PR 只做一件事，保持改动小而聚焦。/ One PR does one thing; keep changes small and focused.
3. 提交前在仓库根目录本地跑通：/ Before submitting, run these in the repository root:

   ```bash
   npm install
   npm run lint           # 0 报错 0 警告 / 0 errors, 0 warnings
   node --test            # 全部通过 / all pass
   node scripts/check.js  # 静态自检通过 / static self-check passes
   ```

4. 改了界面文案时，`locales/zh` 与 `locales/en` 必须同时改，key 一一对应，英文包不能含汉字（`scripts/check.js` 规则 11 会检查）。WXML 里不要硬编码中文（规则 12）。/ When you change UI text, change `locales/zh` and `locales/en` together with matching keys, and keep Chinese characters out of the English pack (rule 11 of `scripts/check.js`). Do not hard-code Chinese in WXML (rule 12).
5. 新增逻辑尽量放进页面的 `logic.js` 纯函数并补 `test/` 单测。/ Put new logic in the page's pure `logic.js` functions where possible and add unit tests under `test/`.
6. 没法在开发者工具或真机验证的部分，请在 PR 里如实写「未验证」。/ If you could not check something in DevTools or on a device, say "not verified" in the PR.
7. 按 PR 模板填写。/ Fill in the PR template.

## 代码风格 / Code style

- 原生小程序，CommonJS，无构建，不引入运行时 npm 依赖；要引入第三方库先在 Issue 里讨论，并在 README 的「第三方库」表登记名称、用途、许可证。/ Native mini program, CommonJS, no build step and no runtime npm dependencies. Discuss any third-party library in an issue first and list its name, purpose and license in the README's third-party table.
- 注释用中文，关键函数写 JSDoc。/ Comments are in Chinese; key functions have JSDoc.
- AI 调用只能在 `services/ai.js`；配置只能经 `utils/config.js` 读取，不要在源码里写环境 ID。/ AI calls live only in `services/ai.js`; configuration is read only through `utils/config.js`; never write an environment ID in the source.
- 不要加 API 网关、反向代理、access token 转发之类绕过额度来源治理的功能，这类 PR 会被拒绝。/ Do not add API gateways, reverse proxies, access token forwarding or anything else that bypasses the quota source rules; such PRs are rejected.
- ESLint 配置在 `eslint.config.js`，以它为准。缩进 2 空格，单引号，分号结尾。/ `eslint.config.js` is the reference: 2-space indentation, single quotes, semicolons.

## 提交信息格式 / Commit messages

`类型: 简述`，类型取下列之一：/ `type: summary`, where type is one of:

| 类型 / Type | 用途 / Use |
|---|---|
| `feat` | 新功能 / new feature |
| `fix` | 修 bug / bug fix |
| `docs` | 文档 / documentation |
| `refactor` | 重构，不改行为 / refactoring without behavior change |
| `test` | 测试 / tests |
| `chore` | 构建、依赖、配置 / build, dependencies, configuration |

示例 / Examples：`fix: 生图超时后按钮不可再点`、`docs: 补充基础库版本说明`、`fix: keep the image button usable after a timeout`。

## 行为准则 / Code of conduct

友善、就事论事。不接受人身攻击与骚扰。/ Be kind and stick to the issue. Personal attacks and harassment are not accepted.
