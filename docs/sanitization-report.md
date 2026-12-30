# 脱敏自查报告

每个 PR 合并前都会重新跑一遍，结果追加在下面。命中内容在报告里一律掩码，不写出真实值。

## 怎么查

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

## 记录

### 2026-12-30 · 开源底座（`hub/00-foundation`）

| 项 | 结果 |
|---|---|
| 规则扫描 | 31 个文件，0 命中 |
| 私有词表（7 个词：环境 ID 片段、原始 ID、账号名、邮箱前缀、本地路径） | 0 命中 |
| 登记放过 | 0 处 |
| 仅查词表的文件 | `package-lock.json` |

仓库外的问题（不在文件内容里，需要所有者决定）：仓库首个提交由 GitHub 网页创建，提交作者信息是创建者账号的邮箱；账号用户名本身形似手机号。处理建议见 [repo-settings.md](repo-settings.md) 的「公开前检查清单」。
