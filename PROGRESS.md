# 进度记录 / PROGRESS

记录规则：每完成一步就更新本文件并提交。状态只写事实：**已验证** = 真的跑过；**模拟验证** = 用假环境跑过；**未验证** = 没有条件验证（例如真机、微信开发者工具）。时间为北京时间。
Rules: updated after every step. **Verified** = actually run; **simulated** = run against a fake environment; **not verified** = no way to check here (e.g. a real phone or WeChat DevTools). Times are UTC+8.

## 总览 / Overview

| 编号 / # | 工作项 / Item | 文件夹 / Folder | 分支 / Branch | PR | 状态 / Status |
|---|---|---|---|---|---|
| 0 | 仓库开源底座 / Open-source foundation | 根目录 / root | `hub/00-foundation` | #1 | 已合并 / Merged |
| A1 | 小程序综合工具箱（成熟版）/ All-in-One Toolbox mini program | `miniapp-toolbox/` | `hub/a1-miniapp-toolbox` | #7 | 已合并 / Merged |
| A2 | 开源模板 / CloudBase AI Starter | `cloudbase-miniapp-ai-starter/` | `hub/a2-miniapp-ai-starter` | #10 | 已合并 / Merged |
| A3 | 物业办公工具台 / Property Office Desk | `property-office-desk/` | `hub/a3-property-office-desk` | #11 | 已合并 / Merged |
| B8 | 智能排班求解器 / Shift Scheduler | `shift-scheduler/` | `hub/b08-shift-scheduler` | #13 | 已合并 / Merged |
| B10 | 品牌设计生成器 / Brand Studio | `brand-studio/` | `hub/b10-brand-studio` | #30 | 评审中 / In review |
| B11 | 多模型 AI 聊天工作台 / AI Chat Workbench | `ai-chat-workbench/` | `hub/b11-ai-chat-workbench` | #12 | 已合并 / Merged |
| B12 | 物业安全巡检 PWA / Patrol PWA | `patrol-pwa/` | `hub/b12-patrol-pwa` | #15 | 已合并 / Merged |
| B13 | 个人知识库 / Knowledge Base | `knowledge-base/` | `hub/b13-knowledge-base` | #22 | 已合并 / Merged |
| B14 | 商场物业经营模拟游戏 / Mall Tycoon | `mall-tycoon/` | `hub/b14-mall-tycoon` | #31 | 评审中 / In review |
| C | 小程序二期方案（设计 + 云函数）/ Mini program phase 2 | `miniapp-toolbox/cloudfunctions/` 等 | `hub/c-miniapp-phase2` | #27 | 评审中 / In review（未部署 / not deployed） |
| D | 收尾：总览、风格统一、验收报告 / Wrap-up | 根目录 / root | `hub/d-wrap-up` | #34 | 评审中 / In review |

不在本清单内：任务 3~7 由另一个会话负责，本会话不做、不改它的分支；任务 9 未分配给本会话。
Out of scope: tasks 3–7 belong to another session (their branches are never touched here); task 9 was not assigned to this session.

## 合并顺序 / Merge order

分支按上表顺序叠加：每个分支都从上一个分支切出，所有 PR 都指向 `main`。**请按编号顺序合并**；先合并后面的 PR 会把前面的提交一起带进 `main`。只看某个 PR 自己的改动，用 PR 描述里给出的对比链接。
Branches are stacked in the order above and every PR targets `main`. **Merge in order**; merging a later PR first also brings in the earlier commits. Each PR description links to a compare view that shows only its own changes.

收尾时剩下的合并顺序 / Remaining merge order: #27 → #30 → #31 → #34（#21~#25、#28、#29、#32、#33 已于 12-30 合并 / merged on 12-30）。

## 决策记录 / Decisions

| # | 决定 / Decision | 原因 / Why |
|---|---|---|
| D-01 | 各模块平铺在仓库根目录，英文短横线命名，中文名写在 README / Modules sit at the root with kebab-case English names | 跨平台路径不出问题，方便单独复制 / Portable paths; each folder can be copied alone |
| D-02 | 每个工作项一个分支，按顺序叠加，PR 全部指向 `main` / One stacked branch per item, all PRs target `main` | 根目录的 README、PROGRESS、CHANGELOG 不会互相冲突 / Shared root files never conflict |
| D-03 | 旧仓库只读参考；小程序以其中已脱敏的开源版为底座重新整理，含真实 ID 的自用版文件一律不复制 / The old repository is read-only; only its sanitized open-source version is reused | 本仓库要公开，git 历史里不能出现真实 ID / The history must never contain real IDs |
| D-04 | 首个提交（GitHub 网页创建）的作者邮箱不改写历史，只在公开前检查清单里提示 / Do not rewrite history for the first commit's author email; flag it in the checklist | 改写历史不可逆，需要所有者决定 / Irreversible; owner's call |
| D-05 | 网页模块用经典脚本 + UMD，不用 ES 模块、不构建、不加载 CDN / Web modules use classic scripts + UMD, no build, no CDN | 双击 `index.html` 就能用，断网可用 / Works by double-click and offline |
| D-06 | 文档、界面、PR 说明全部中英双语（所有者 2026-12-30 追加要求）/ Docs, UI and PR descriptions are bilingual (owner's request) | 开源给所有人用 / Open to everyone |
| D-07 | CI 只跑一个 Node 22 任务：lint、格式、脱敏扫描、单测；浏览器测试本地跑 / CI runs one Node 22 job; browser tests run locally | 私有仓库的 Actions 分钟数有限 / Limited Actions minutes on a private repo |
| D-08 | 小程序模型清单做成带日期的配置：2027-01-01 起三期只抵扣 hy4-flash、hy4、deepseek-v4.1-flash-1214 / Dated model list following the official plan phases | 避免在用户不知情时从套餐扣费 / Never bill the plan without the user knowing |
| D-09 | 小程序请求前估算输入 Token，超过 32k 裁剪上下文 / Trim context above an estimated 32k input tokens | 官方单次输入超过 50k 会触发风控 / The platform pauses usage above 50k |
| D-10 | 大块开发交给子代理在仓库外的工作区并行完成，由本会话审查、集成、自测、提交 / Large pieces are built by sub-agents in isolated workspaces, then reviewed and committed here | 工作量大；集成前统一过 lint、脱敏扫描和测试 / Throughput, with one quality gate |
| D-11 | 运行环境对并行子代理限流：每批最多 2~3 个，每个子代理随时写进度笔记，中断后由新的子代理接手 / Sub-agent runs are rate-limited: 2–3 per batch, progress notes allow resumption | 第一批 11 个并行全部被限流 / The first batch of 11 was throttled |
| D-12 | 自研的小程序预览器只用于内部审查，不提交；截图和界面检查统一用界面线已合并的 `tools/wx-preview` / My previewer stays internal; screenshots use the merged `tools/wx-preview` | 避免两个功能重复的工具 / Avoid duplicate tools |
| D-13 | 模块接入设计系统由界面线负责（另开 `ui/<模块>` 分支）；本线只修功能性 bug 和明显的布局故障，色板与整体视觉不动 / The UI line integrates the design system; this line fixes functional bugs and broken layout only | 与界面线分工，不重复 / Division of work between lines |
| D-15 | B 组按完成先后入栈（B11 先于 B8），合并仍按 PR 编号顺序 / B modules are stacked in the order they finish; merge by PR number | 已完成的先交付，不等慢的 / Ship what is ready |
| D-16 | 改名由内核质量线的 #25 统一完成；本线不重复改，只让自己的分支不引入旧名，并在收尾分支合并 #25，使状态表与改名后的文字一致 / The rename is done once in #25; this line keeps its branches clean and merges #25 into the wrap-up branch | 避免三条线重复改同一批文件产生冲突 / Avoid three lines editing the same files |
| D-17 | 二期生图模型维持 `hy-image-v3.5-preview`，只更正合规说明并列为所有者待核对项 / Keep `hy-image-v3.5-preview` for now; correct the compliance doc and flag it | 官方尚未给出 `hy-image-v3.5` 的小程序调用方式，凭猜测改代码风险更大 / No official client call documented yet for `hy-image-v3.5` |
| D-14 | 12-31 收尾冻结：不再加新功能，只做收尾、双语、测试、脱敏终查、截图、PR；做不完的列为未完成项，不留半成品分支 / Feature freeze on 12-31 | 所有者要求 12-31 完成 / Owner's deadline |

## 工作日志 / Log

### 2026-12-30

- 读取参考仓库（只读）并核对官方文档：`wx.cloud.extend.AI` 生文 / 流式 / 生图、`wx-server-sdk` 4.0.3 以用户身份调用、成长计划来源治理与期次模型表、已下线模型。
  Read the reference repository (read-only) and checked the official docs on mini program AI, user-identity calls in cloud functions, quota source rules, plan phases and retired models.
- 开源底座 PR #1：LICENSE、中英 README、贡献指南、行为准则、安全策略、中英工程约定与合规说明、仓库设置建议、Issue / PR 模板、CI（GitHub Actions 已实际运行通过）、脱敏扫描与测试汇总脚本。
  Foundation PR #1: license, bilingual READMEs, community files, bilingual conventions and compliance notes, templates, CI (passed on GitHub Actions), sanitization scan and test runner.
- 开源模板 0.2.0 底座改进（本会话完成）：带日期的模型清单、单次输入长度保护、并发超限错误码、游客模式演示、测试负面样例改为运行时拼接，337 项单测通过。
  Starter 0.2.0 core work: dated model catalog, input-length guard, concurrency error mapping, tourist-mode demo, runtime-built negative samples; 337 tests pass.
- 子代理完成：小程序预览工具（111 项单测，样例 64 个预览 0 失败）、综合工具箱新功能（8 个新工具、模板包、首页个性化，438 项单测）、二期方案（设计、资源点估算、部署文档、3 个云函数、客户端云同步，99 项新单测）。
  Sub-agents finished the preview tool, the toolbox features and the phase-2 design and code.
- 进行中：界面审查问题修复、物业办公工具台、B 组各模块（部分完成，等待限流解除后接手）。
  In progress: UI review fixes, the office desk and the B modules (partly done; resuming when throttling clears).

- 12-30 下午：内核质量线（#3~#5）与界面线（#6）已合并；本线 #1 已合并。A1 改为基于最新 `main`，补回 #1 合并后才推送的双语文档提交。
  Afternoon: the quality line (#3–#5) and UI line (#6) merged; #1 merged. A1 now starts from the latest `main` and re-applies the bilingual-docs commit pushed after #1 was merged.
- A1 综合工具箱：子代理完成的新功能 + 本会话的回归修复（演示消息 id、按钮宽度、禁用态、首页宫格、check.js、ESLint 新规则），442 项单测、check.js 12 条、根目录 lint / 格式 / 模块规范 / 脱敏全部通过；README 截图用 `tools/wx-preview` 生成。
  A1: sub-agent features plus regression fixes here; 442 tests and all repository checks pass; README screenshots from `tools/wx-preview`.
- A2 开源模板 0.2.0：本会话完成的底座改进 + 与工具箱相同的回归修复；341 项单测、check.js 12 条、根目录检查全部通过；README 截图用 `tools/wx-preview` 生成。被限流中断的界面修复子任务改动了一部分文件但没有完成，已整体丢弃，改用干净的 0.2.0 快照重做回归修复。
  A2 starter 0.2.0: core work plus the same regression fixes as the toolbox; 341 tests and all checks pass. Partial edits from an interrupted UI sub-agent were discarded; fixes were redone on the clean 0.2.0 snapshot.
- A3 物业办公工具台 v2：子代理完成功能、修复与端到端测试，本会话补完中英 README 与设计 / 需求 / 任务文档、许可证文件命名、清理临时文件；106 项单测、25 步 e2e（四类导出逐格核对 + openpyxl 交叉读取、A4 横向 PDF 检查）通过。两个档案盒小问题写进已知问题。
  A3 office desk v2: features, fixes and e2e by sub-agents; bilingual docs and cleanup here; 106 unit tests and the 25-step e2e pass. Two small archive-box issues are listed as known issues.
- B11 AI 聊天工作台：两位子代理完成功能、修复（合并导入会丢数据的 bug 等）与 31 步 e2e；本会话清理临时文件、修 ESLint 新规则；133 项单测通过。
  B11 workbench: features, fixes and the 31-step e2e by sub-agents; cleanup and lint fixes here; 133 unit tests pass.
- B8 排班求解器：子代理完成求解器、诊断、界面、命令行与 e2e；本会话补写中英 README（含算法与自测用例表）与中英算法文档，修 ESLint 新规则与一处被格式化打断的测试；122 项单测、56 项 e2e 通过，示例 12 人 31 天约 0.1 秒求解。
  B8 scheduler: solver, diagnosis, UI, CLI and e2e by a sub-agent; bilingual README (algorithm + test cases) and algorithm docs plus lint fixes here; 122 unit tests and 56 e2e checks pass.
- B12 巡检 PWA：子代理完成功能与测试；本会话修复真实 bug（防抖保存的 flush 丢掉待保存的回调，离开页面时未保存的文字会丢，并导致「一键转工单」卡住），修 e2e 两处（Blob 不能序列化回 Node、无头 Chromium 刷新后重置 navigator.onLine），补中英 README 与设计文档、许可证文件命名；129 项单测、20 步 e2e 通过。
  B12 patrol PWA: fixed a real debounced-save data-loss bug and two e2e issues; bilingual README and design docs; 129 unit tests and the 20-step e2e pass.
- B13 知识库：子代理完成功能与测试；本会话补中英 README 与设计文档、修 ESLint 新规则、调整 e2e（本环境无头 Chromium 同一页面连续操作约 5 分钟后渲染进程崩溃，改为分段在新页面继续，写进已知问题）；92 项单测、31 项 e2e 通过。
  B13 knowledge base: bilingual docs, lint fixes and an e2e split (a headless-Chromium renderer crash after ~5 minutes on one page, documented as a known issue); 92 unit tests and 31 e2e checks pass.
- C 小程序二期（云同步，实验）：子代理完成的设计、3 个云函数与客户端整合进最新 `main` 的综合工具箱（应用入口、页面清单、语言包分层、设置页入口、项目配置）；云函数的输入长度估算跟上质量线对 `utils/token.js` 的新规则；修 ESLint 新规则；补中英 README 一节、四篇 `docs/phase2/*.en.md`、云同步页截图 3 张；关于页隐私说明补充云同步。552 项单测（二期 99 项）、check.js 12 条、根目录检查通过。**没有部署**，`docs/phase2/deploy.md` 等所有者确认后手动执行。
  C phase 2 (cloud sync, experimental): integrated into the latest toolbox on `main`; token estimate aligned with the client; lint fixes; bilingual README section, English phase-2 docs and three screenshots; About privacy note updated. 552 tests (99 for phase 2) and all checks pass. **Not deployed**; the owner runs `docs/phase2/deploy.en.md` after review.
- B10 品牌设计生成器：上一位子代理被限流中断后由新的子代理接手补完：修双击编辑无效、ZIP 中文文件名在 Linux 上乱码、窄屏缩放按钮被挤出、缩略图缺失等问题，补 e2e、截图 9 张、中英 README 与设计文档；本会话复核并加 package.json。136 项单测、32 步 e2e（ZIP 用 Node 解析、Python `testzip()`、`unzip -t` 三重校验）、根目录检查通过。
  B10 Brand Studio: resumed after throttling; fixed double-click editing, garbled Chinese ZIP names on Linux, hidden zoom buttons and missing thumbnails; e2e, 9 screenshots, bilingual README and design docs. 136 unit tests and a 32-step e2e pass.
- B14 商场物业经营模拟：前一位子代理写好核心逻辑后被限流中断，由新的子代理在其基础上补完界面、存档、语言包、平衡脚本、测试与文档，并修了核心里的问题（事件按错的月份触发、所有事件共用一个随机流、现金不足时重大事故两个选项都付不起导致无法结束本月、激进营销没有代价、开局几乎没有意向商户、主力店必亏）。107 项单测、19 步 e2e，`node tools/balance.js` 4 种策略各 200 局：均衡 99% 过关、只省钱 1% 过关且 47% 破产。
  B14 Mall Tycoon: UI, saves, i18n, balance tool, tests and docs built on the earlier core; six core bugs fixed. 107 unit tests, a 19-step e2e; balance: balanced 99% pass, cost-cutting 1% pass and 47% bankrupt.
- 12-30 晚：所有者要求改名（工具箱中枢 / Toolbox Hub、综合工具箱 / All-in-One Toolbox、物业办公工具台）。内核质量线已在 #25 统一替换并加防回退测试；本线让 C 避开 #25 改动的行，B13 的备份标识改为中性的 `knowledge-base`（#22 补充提交），B10、B14 直接用新名字。
  Evening: rename requested by the owner. #25 (quality line) does the replacement with a regression test; this line keeps its branches clear of #25's lines and renamed B13's backup id.
- D 收尾：合并 #25；README 中英总览的状态改为合并后的实际状态，补「配套工具」（设计系统、小程序预览器）与验收报告入口；合规说明更正三期生图模型（官方只列 `hy-image-v3.5`）并列为待核对；发布说明草稿补全；脱敏终查（文件 + 全部分支历史 + 私有词表）；新增中英验收报告 `docs/ACCEPTANCE.md`。把全部未合并 PR（#21~#34）按编号顺序模拟合并：无冲突，`npm run check` 通过，8 套浏览器 e2e 全部通过，单测合计 2015 项。
  D wrap-up: merged #25; README statuses, supporting tools and acceptance link; compliance correction for the phase-3 image model; release notes draft; final sanitization scan; bilingual acceptance report. Simulated merging every open PR (#21–#34) in number order: no conflicts, full check and all 8 e2e suites pass, 2015 unit tests in total.
- 12-30 晚：所有者合并 #21~#25、#28、#29、#32、#33。本线把最新 `main` 依次合并进 C → B10 → B14 → D（git 没有报文本冲突，GitHub 显示的冲突状态在推送后消失），四个分支各自自测通过。#29 合进的是 `hub/b13-knowledge-base`，没有进 `main`，已在验收报告里提示。
  Evening: the owner merged #21–#25, #28, #29, #32 and #33. The latest `main` was merged into C → B10 → B14 → D in turn (no textual conflicts) and each branch passed its self-test. #29 went into `hub/b13-knowledge-base`, not `main`; flagged in the acceptance report.

### 2026-12-31

- 终审验收测试（`main` 32779fb，#21~#34 全部合并后）：`npm run check`、2015 项单测、8 套浏览器 e2e、两个小程序自检、二期共享模块、设计系统产物、平衡脚本、GitHub CI 全部通过；脱敏（文件 + 全部分支历史 + 私有词表）文件内容 0 命中；用当前代码重拍 107 张截图对比，提交的截图与代码一致。修复：3 个 README 的过时测试数量、7 篇文档里只有中文的段落；#29（知识库配色）没进 `main`，界面线已开 #37 接替，本线不重复改。报告见 `docs/ACCEPTANCE-TEST.md`。
  Final acceptance test on `main` 32779fb: full check, 2015 unit tests, 8 e2e suites, self-checks and CI pass; 0 hits in file contents; re-shot screenshots match the code. Fixed: stale test counts in 3 READMEs and Chinese-only passages in 7 docs; #29 not reaching `main` is left to the UI line's #37. Report: `docs/ACCEPTANCE-TEST.en.md`.
