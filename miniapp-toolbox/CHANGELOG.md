# 更新日志 / Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/)，版本号遵循语义化版本。本模块的底座来自开源模板 `cloudbase-miniapp-ai-starter` 0.2.0，底座本身的变更见模板的 CHANGELOG。

## [Unreleased]

### 新增 / Added

- 二期云同步（实验，默认关闭）：「我的 → 设置 → 云同步（实验）」同步会话（每个会话最近约 100KB）、收藏、画廊记录（不含图片文件）、文案草稿和设置（含模板包、首页常用和称呼，不含主题）；先拉后推，断网修改下次补传；冲突以较新的修改为准并提示；一次删除 10 项以上先确认；按天的云端用量；导出 / 删除我的云端数据；演示模式在本机模拟云端。/ Phase-2 cloud sync (experimental, off by default): chats (latest ~100 KB each), favorites, gallery records (no image files), copy drafts and settings (packs, home tools and name, not the theme); pull then push, offline changes catch up; newer change wins with a note; bulk deletes need confirmation; daily cloud usage; export or delete my cloud data; demo mode simulates the cloud on the device.
- 云函数 `hub-sync`、`hub-usage`、`hub-ai`（`wx-server-sdk` ^4.0.3，`hub-ai` 用 `cloud.createNewInstance({ env: cloud.DYNAMIC_CURRENT_ENV, user: { event, context } }).ai()` 以调用者身份调用 AI），三个集合的安全规则（全部禁止客户端直连），`docs/phase2/` 的方案设计、资源点估算、部署步骤和测试计划（中英文）。**没有部署**，部署需仓库所有者确认后按文档手动执行。/ Cloud functions `hub-sync`, `hub-usage` and `hub-ai` (`hub-ai` calls AI as the calling user), security rules for the three collections (no direct client access), and the design, resource estimate, deployment guide and test plan in `docs/phase2/` (Chinese and English). **Not deployed**; the owner deploys by hand after review.
- 99 项二期单测（云函数用内存假数据库），云同步页截图 3 张（近似渲染）。/ 99 phase-2 unit tests (cloud functions on an in-memory fake database) and three cloud page screenshots (approximate renderings).

### 变更 / Changed

- 关于页隐私说明补充：只有手动开启云同步后，部分数据才会同步到本小程序自己的云开发环境。/ The About page privacy note now says data syncs to the mini program's own environment only after cloud sync is turned on.
- 云函数的输入长度估算与小程序端 `utils/token.js` 的新规则一致（非 ASCII 字符按码点各算 1），单测比对。/ The cloud functions' input-token estimate follows the client's updated rule (each non-ASCII code point counts as 1); a test compares them.

## [0.1.0] - 2026-12-30

### 修复 / Fixed

- 演示模式预置的会话消息缺 id，导致复制 / 收藏 / 重新生成可能找错消息；预置时补上 id，读取旧数据时自动补齐。/ Seeded demo messages lacked ids; ids are now assigned on seeding and repaired on load.
- style v2 下 `.btn` 被基础样式限宽 184px、禁用态变成浅灰：用更高优先级恢复整行按钮与原色。/ Full-width buttons and readable disabled buttons under style v2.
- 首页功能入口去掉与 tabBar 重复的「我的」，四个入口一行。/ Removed the duplicate "Me" home entry.
- `scripts/check.js` 跳过 `.tmp/` 等临时目录。/ `check.js` skips temporary folders.
- 通过仓库更严格的 ESLint 规则（不抛字面量、循环条件可变）。/ Passes the stricter repository ESLint rules.
- 新增中英文设计文档与 README 截图（近似渲染）。/ English design docs and README screenshots (approximate renderings).

「综合工具箱」首个版本 / First release of All-in-one Toolbox.

### 新增 / Added

- 8 个纯本地工具，工具箱共 19 个：人民币大写（到分、含零读法、整、负数、最大 9999 亿）与千分位；房贷计算（等额本息 / 等额本金、利息对比、还款明细）；倒数日 / 纪念日（每年重复、置顶到首页）；文本对比（按行 Myers 差分、只看差异）；进制转换（2 / 8 / 10 / 16 / 36，BigInt 与逐位计算两条路径）；颜色转换（HEX / RGB / HSL、WCAG 对比度）；正则测试（匹配与分组、高亮、灾难回溯写法拦截）；随机抽签（抽签、随机数、骰子，优先 `wx.getRandomValues`）。
- 文案模板包：通用办公包（原 12 个模板，始终开启）+ 可选的物业安保包（6 个）、电商运营包（4 个）、自媒体包（4 个）；每个模板中英文字段、提示词齐全，演示模式有示例成稿。
- 对话预设分包：物业安保包附「信息安全审查」，电商运营包附「电商运营助手」，自媒体包附「自媒体编辑」；关闭包时用到的预设回落到通用助手。
- 设置页「个性化」：模板包开关页、首页个性化页（问候称呼、常用工具最多 8 个，可排序 / 移除 / 添加 / 恢复默认）。
- 首页：称呼问候、置顶的倒数日卡片（最多 3 张）、随模板包变化的功能入口、常用工具宫格；文案工坊按模板包分组，可从首页入口直达某个包。
- 数据备份纳入模板包开关、首页常用、称呼和倒数日；旧备份和开源模板的备份都能导入，缺少的字段按默认处理。
- 13 个新测试文件，单测与页面流程测试共 438 项。

### 变更 / Changed

- 品牌：小程序显示名「综合工具箱 / All-in-one Toolbox」，`project.config.json` 的 `projectname` 为 `miniapp-toolbox`，`appid` 为游客模式 `touristappid`，关于页增加品牌卡片；备份标识改为 `miniapp-toolbox`，导出文件名 `toolbox-backup-<时间>.json`。
- 模块不再自带 LICENSE、CONTRIBUTING、`.github/`、ESLint 配置和 `package-lock.json`，统一使用仓库根的文件与配置；为通过根 ESLint 配置，把 4 处只赋值一次的 `let` 改为 `const`（不影响逻辑）。

### 已知问题 / Known issues

见 README「已知问题」。没有在微信开发者工具与真机上验证。
