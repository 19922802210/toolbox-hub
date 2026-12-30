# 脱敏自查报告 / Sanitization report

每个 PR 合并前都会重新跑一遍，结果追加在下面。命中内容在报告里一律掩码，不写出真实值。
The scan runs again before every PR is merged and results are appended below. Hits are always masked; real values are never written here.

## 怎么查 / How to run

```bash
npm run sanitize                                     # 规则扫描（CI 也会跑）
npm run sanitize -- --history                        # 再加上当前分支的 git 历史（CI 也会跑）
npm run sanitize:history -- --deny-file <私有词表>    # 全部分支的历史 + 私有精确词表（公开前必跑）
```

CI 另外用 gitleaks 扫描一遍这次要合并的历史，作为第二道检查。

- 扫描范围：git 已跟踪的文件 + 尚未提交但没有被 `.gitignore` 忽略的新文件，也就是「会被提交的全部内容」。
- 规则：小程序原始 ID、AppID、环境 ID 形态（配置赋值 + 字符串形态两条）、`sk-` / AKID / AWS / GitHub / Slack / Google 密钥、私钥块、JWT、密码与令牌赋值、Bearer 令牌、手机号、身份证号（带校验码验证）、非保留域名邮箱、本机用户目录路径。完整列表：`node scripts/sanitize-scan.js --list-rules`。
- 私有词表：真实环境 ID、小程序原始 ID、账号名、邮箱等精确词，保存在仓库之外，不提交；二进制文件和第三方压缩文件也会查这张表。
- 第三方原文（`package-lock.json`、`lib/*.min.js` 等）只查私有词表，登记在 `.sanitize-allow.json`。

English: the scan covers every file that would be committed (tracked files plus new files not ignored by `.gitignore`). Rules cover mini program original IDs, AppIDs, environment-ID shapes, common API keys and tokens, private keys, JWTs, password / token assignments, phone numbers, ID numbers (checksum-validated), non-reserved email domains and local user paths (`--list-rules` prints them). A private exact-match word list (real IDs, account names) is kept outside the repository and is also applied to binary and vendored files.

## 记录 / Log

### 2026-12-30 · 开源底座 / Foundation（`hub/00-foundation`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits |
| 私有词表（7 个词：环境 ID 片段、原始 ID、账号名、邮箱前缀、本地路径）/ Private word list (7 entries) | 0 命中 / 0 hits |
| 登记放过 / Allow-listed | 0 |
| 仅查词表的文件 / Word-list only | `package-lock.json` |

仓库外的问题（不在文件内容里，需要所有者决定）：仓库首个提交由 GitHub 网页创建，提交作者信息是创建者账号的邮箱；账号用户名本身形似手机号。处理建议见 [repo-settings.md](repo-settings.md) 的「公开前检查清单」。
Outside the file contents (owner's decision): the first commit, created on the GitHub website, carries the creator account's email in its author metadata, and the account name itself looks like a phone number. See the pre-publication checklist in [repo-settings.en.md](repo-settings.en.md).

### 2026-12-30 · A1 综合工具箱 / All-in-One Toolbox（`hub/a1-miniapp-toolbox`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描（`miniapp-toolbox/`）/ Rule scan | 0 命中 / 0 hits |
| 私有词表 / Private word list | 0 命中 / 0 hits |
| 说明 / Notes | 测试里的负面样例在运行时拼接；`config.example.js` 只有占位符；`project.config.json` 的 `appid` 为游客模式 `touristappid`。/ Negative samples in tests are built at runtime; only placeholders in `config.example.js`; tourist-mode appid. |

### 2026-12-30 · A2 开源模板 / CloudBase AI Starter（`hub/a2-miniapp-ai-starter`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描（`cloudbase-miniapp-ai-starter/`）/ Rule scan | 0 命中 / 0 hits |
| 私有词表 / Private word list | 0 命中 / 0 hits |
| 说明 / Notes | 详见模块内 `docs/脱敏自查.md`。/ See the module's `docs/脱敏自查.md`. |

### 2026-12-30 · A3 物业办公工具台 / Property Office Desk（`hub/a3-property-office-desk`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits（`lib/xlsx.full.min.js` 为第三方原文，只查私有词表 / vendored, word list only） |
| 私有词表 / Private word list | 0 命中 / 0 hits |

### 2026-12-30 · B11 AI 聊天工作台 / AI Chat Workbench（`hub/b11-ai-chat-workbench`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits |
| 私有词表 / Private word list | 0 命中 / 0 hits |
| 说明 / Notes | 代码与仓库零真实 Key；接口模板不含 Key；测试用假 fetch 与本地假 SSE 服务器。/ No real keys; provider presets carry no keys; tests use fake fetch and a local fake SSE server. |

### 2026-12-30 · B8 排班求解器 / Shift Scheduler（`hub/b08-shift-scheduler`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits（`lib/xlsx.full.min.js` 只查私有词表 / word list only） |
| 私有词表 / Private word list | 0 命中 / 0 hits |

### 2026-12-30 · B12 巡检 PWA / Patrol PWA（`hub/b12-patrol-pwa`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits（`lib/` 第三方原文只查私有词表 / vendored files: word list only） |
| 私有词表 / Private word list | 0 命中 / 0 hits |

### 2026-12-30 · B13 知识库 / Knowledge Base（`hub/b13-knowledge-base`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits |
| 私有词表 / Private word list | 0 命中 / 0 hits |

### 2026-12-30 · C 小程序二期 / Mini program phase 2（`hub/c-miniapp-phase2`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | `miniapp-toolbox/` 440 个文件 0 命中 / 440 files, 0 hits（`utils/qrcode.js` 第三方原文只查私有词表 / vendored file: word list only） |
| 私有词表 / Private word list | 0 命中 / 0 hits |
| 测试里的假身份 / Fake identities in tests | 假 OPENID 运行时拼接，示例人名只用张三、李四、王五 / Fake OPENIDs are built at runtime; sample names are placeholders |

### 2026-12-30 · B10 品牌设计生成器 / Brand Studio（`hub/b10-brand-studio`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits |
| 私有词表 / Private word list | 0 命中 / 0 hits |
| 旧展示名 / Old display names | 0 处 / none |

### 2026-12-30 · B14 商场物业经营模拟 / Mall Tycoon（`hub/b14-mall-tycoon`）

| 项 / Item | 结果 / Result |
|---|---|
| 规则扫描 / Rule scan | 0 命中 / 0 hits |
| 私有词表 / Private word list | 0 命中 / 0 hits |
| 旧展示名 / Old display names | 0 处 / none |

### 2026-12-30 · D 收尾终查 / Final check（`hub/d-wrap-up`）

命令 / Commands：`npm run sanitize -- --deny-file <私有词表>`、`npm run sanitize:history -- --deny-file <私有词表>`（全部分支 / all refs）。

| 项 / Item | 结果 / Result |
|---|---|
| 文件内容（规则 + 私有词表）/ File contents (rules + private list) | 1462 个文件 0 命中 / 1462 files, 0 hits（第三方原文 6 个只查私有词表 / 6 vendored files: word list only） |
| git 历史里的文件版本 / File versions in history | 119 个提交、1863 个文件版本，0 命中 / 119 commits, 1863 file versions, 0 hits |
| 提交元数据 / Commit metadata | 命中只在 GitHub 网页生成的元数据：18 个「Merge pull request」合并提交的标题含账号名（形似手机号），这 18 个合并提交与首个提交的作者 / 提交者信息是账号名和账号邮箱（19 个提交的作者邮箱不是 noreply）。不在任何文件里，PR 无法修改，处理方式由所有者决定，见 [repo-settings.md](repo-settings.md) 的公开前检查清单 / Hits only in metadata generated by GitHub's web merges and the first commit (account name in 18 merge titles; account name and email in the author / committer fields of those 19 commits). Not in any file and not fixable by a PR; the owner decides (pre-publication checklist in repo-settings) |
| 旧展示名 / Old display names | 0 处（#25 的防回退测试在模拟合并结果上通过）/ none (the #25 regression test passes on the simulated merge) |
