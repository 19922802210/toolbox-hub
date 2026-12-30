# 仓库设置建议

简体中文 | [English](repo-settings.en.md)

这些设置只能由仓库所有者在 GitHub 网页上修改，本项目不会自动改动。**仓库目前保持私有**，下面的「公开前检查清单」全部完成并由你确认后，再决定是否改为公开。

## About（仓库简介）

- 中文：开箱即用的开源工具集：接入云开发 AI 的微信小程序、物业办公与排班巡检等离线网页工具，无服务器、无密钥、带演示模式。
- English: Ready-to-use open-source tools: WeChat Mini Programs for CloudBase AI plus offline web apps for property offices, rostering and patrols. No server, no keys, demo mode included.
- Website：留空（没有线上部署）。
- 勾选：Releases、Packages 不勾；Deployments 不勾。

## Topics（最多 20 个，建议按顺序填）

```
wechat-miniprogram, mini-program, cloudbase, tencent-cloud, hunyuan, ai,
property-management, facility-management, shift-scheduling, constraint-solver,
pwa, offline-first, indexeddb, knowledge-base, markdown, svg-editor,
simulation-game, vanilla-javascript, chinese, open-source
```

## 功能开关

| 设置 | 建议 | 原因 |
|---|---|---|
| Issues | 开 | 收集反馈 |
| Discussions | 可选 | 问答多了再开 |
| Wiki | 关 | 文档都在仓库里 |
| Projects | 关 | 暂不需要 |
| Private vulnerability reporting | 开（Settings → Code security） | SECURITY.md 依赖它 |
| Dependabot alerts | 开 | 只涉及开发依赖（ESLint、Prettier） |
| Actions | 开，权限保持默认只读 | CI 只做 lint、格式、脱敏扫描、单测 |
| 分支保护 `main` | 要求 PR、要求 CI 通过 | 防止误推 |
| Automatically delete head branches | 开 | 合并后自动删分支 |
| Pull Requests → Allow merge commits → Default commit message | 选「Pull request title」 | 默认的「Default message」会把标题写成 `Merge pull request #N from <账号名>/<分支>`，账号名就进了每一个合并提交。账号名形似手机号时，CI 的历史扫描会对此给出警告（不算失败，见 [QUALITY.md](QUALITY.md) 的 Q-15） |
| 个人设置 → Emails → Keep my email addresses private | 开 | 在网页上点「Merge」时，合并提交的作者邮箱用的是账号邮箱；开启后改用 noreply 地址 |

## 社交预览图

Settings → Social preview 上传一张 1280×640 的 PNG：左侧放项目名「工具箱中枢 / Toolbox Hub」和一句话简介，右侧放 2~3 个模块的截图拼图；底色用浅色，文字不小于 48px。截图从各模块的 `docs/screenshots/` 里挑。

## 公开前检查清单

- [ ] 所有模块的 PR 已合并，`main` 上 CI 通过。
- [ ] 在仓库根目录运行 `npm run sanitize -- --deny-file <你的私有词表>`，零命中。私有词表写你的真实环境 ID、小程序原始 ID、AppID、姓名、手机号、邮箱，一行一个，**放在仓库外面**。
- [ ] 检查 **git 提交历史里的作者信息**：仓库第一个提交和网页上点「Merge」生成的合并提交，作者邮箱都是账号邮箱；合并提交的标题里还有账号名（`npm run sanitize:history` 会列出这两类警告）。如果不希望公开，需要在 GitHub 设置里开启「Keep my email addresses private」，并决定是否重写历史或新建干净仓库后推送（重写历史是不可逆操作，请自己确认后再做）。
- [ ] 账号用户名本身是否包含不想公开的信息（例如手机号）；如有，考虑转移到组织账号再公开。
- [ ] 截图里没有真实数据。
- [ ] README 里的 CI 徽章在公开后能正常显示。
- [ ] 确认 `docs/RELEASE-v0.1.0.md` 的内容，再手动发布 Release（本项目不会自动发布）。
