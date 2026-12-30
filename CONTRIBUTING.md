# 参与贡献 / Contributing

感谢你愿意帮忙改进这个项目。下面的约定适用于仓库里的所有模块，模块自己的 README 有补充说明时以模块为准。English version below.

## 提 Issue

1. 先搜一下已有的 Issue，避免重复。
2. 用对应的模板：**Bug 报告** 或 **功能建议**。Bug 请写清复现步骤、期望结果、实际结果、浏览器或微信版本。
3. **不要贴任何密钥、AppID、云开发环境 ID、手机号、真实姓名或聊天记录原文。** 截图前先打码。
4. 安全漏洞不要公开提 Issue，按 [SECURITY.md](SECURITY.md) 私下报告。

## 提 Pull Request

1. Fork 仓库，从 `main` 切出分支，分支名建议 `类型/模块-简述`，例如 `feat/patrol-pwa-photo-compress`、`fix/shift-scheduler-night-limit`。
2. 一个 PR 只做一件事。改动跨多个模块时，先开 Issue 讨论。
3. 提交前在仓库根目录运行：

   ```bash
   npm ci
   npm run check   # lint + 格式检查 + 脱敏扫描 + 模块规范检查 + 全部单测
   ```

4. 按 PR 模板填写：做了什么、怎么测的、哪些没测（例如没有真机）、截图（已打码）。
5. 改了界面就附截图；改了数据结构就说明旧数据怎么迁移。

## 提交信息

使用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/)：`类型(模块): 说明`。

| 类型 | 用于 |
|---|---|
| `feat` | 新功能 |
| `fix` | 修 bug |
| `docs` | 只改文档 |
| `style` | 不影响逻辑的格式调整 |
| `refactor` | 重构，不改行为 |
| `perf` | 性能优化 |
| `test` | 只改测试 |
| `build` / `ci` | 构建脚本、CI 配置 |
| `chore` | 其他杂项 |

例子：`feat(shift-scheduler): 支持按周循环的班次模板`、`fix(miniapp-toolbox): 修复深色模式下二维码背景`。

## 代码风格

- 格式交给 Prettier，规则交给 ESLint，配置都在仓库根目录；`npm run lint:fix` 和 `npm run format` 可以自动修大部分问题。
- 注释用中文，说清「为什么」；关键函数写 JSDoc。
- 纯逻辑和界面分开写，纯逻辑必须有 `node:test` 单测。
- 网页模块不引入构建步骤，不加载 CDN；确实需要第三方库时，把库文件和许可证一起放进模块的 `lib/`，并在 README 写明名称、版本、用途、许可证、来源。
- 更细的约定见 [docs/CONVENTIONS.md](docs/CONVENTIONS.md)。
- 文档中英双语（分两份或中英对照），界面文案提供中英切换。

## 脱敏与示例数据

- 仓库里不能出现：密钥、密码、Token、真实 AppID、小程序原始 ID、真实云开发环境 ID、真实姓名、手机号、身份证号、个人邮箱、本机用户目录路径。
- 配置只提交 `config.example.*`（全是占位符），真实配置文件已被 `.gitignore` 忽略。
- 示例数据只用虚构内容：张三、李四、王五、示例公司、示例广场；电话写成 `138****0001` 这样的掩码；邮箱用 `@example.com`。
- `npm run sanitize` 会扫描整个仓库，CI 也会跑。确认是误报时，在同一行写 `sanitize-allow: 原因`，或登记到 `.sanitize-allow.json`。
- CI 还会扫描这次要合并的**全部 git 历史**：在分支里提交过、后来又删掉的敏感内容同样会被拦下，需要改写分支历史后再推送（做法见 [docs/DEV-FAQ.md](docs/DEV-FAQ.md)）。本地可以先跑 `npm run sanitize -- --history`。
- 提交作者邮箱请用 GitHub 的 noreply 地址（Settings → Emails → Keep my email addresses private），作者邮箱会随仓库公开。

## 合规

本项目不接受 API 网关、反向代理、access token 转发，或把小程序额度包装成外部接口之类的功能，详见 [docs/COMPLIANCE.md](docs/COMPLIANCE.md)。

## 许可

提交贡献即表示你同意以 [MIT 许可证](LICENSE) 授权你的贡献。

---

## English

- **Issues:** search first, use the bug or feature template, and never paste keys, AppIDs, CloudBase environment IDs, phone numbers, real names or private chat logs. Report vulnerabilities privately per [SECURITY.md](SECURITY.md).
- **Pull requests:** branch from `main` (`type/module-short-name`), keep one change per PR, run `npm ci && npm run check` at the repository root, and fill in the PR template (what changed, how it was tested, what was not tested, redacted screenshots).
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org/), e.g. `fix(patrol-pwa): keep photos when import fails`.
- **Style:** Prettier and ESLint configs live at the root. Comments are in Chinese. Keep pure logic separate from UI and cover it with `node:test`. Web modules have no build step and load nothing from CDNs; vendored libraries go into the module's `lib/` with their license and are listed in its README. Details in [docs/CONVENTIONS.en.md](docs/CONVENTIONS.en.md).
- **Sample data:** fictional only. `npm run sanitize` must pass. CI also scans the full git history of the change, so content that was committed and later deleted still fails; rewrite your branch history instead. Use your GitHub noreply address as the commit author email.
- **Compliance:** no gateways, reverse proxies, token forwarding or quota repackaging. See [docs/COMPLIANCE.en.md](docs/COMPLIANCE.en.md).
- **Bilingual:** docs come in Chinese and English (two files or side by side), and user-facing UI text has a zh / en switch.
- **License:** contributions are accepted under the [MIT License](LICENSE).
