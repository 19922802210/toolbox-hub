# 更新日志 / Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [未发布] / Unreleased

### 新增 / Added

- 终审验收测试报告 `docs/ACCEPTANCE-TEST.md` / `.en.md`；补齐 7 篇文档的英文段落，更新 3 个 README 的单测数量。/ Final acceptance test report; English added to 7 documents; unit test counts updated in 3 READMEs.
- 收尾验收报告 `docs/ACCEPTANCE.md` / `docs/ACCEPTANCE.en.md`：完成清单、测试结果（全部 PR 合并后单测合计 2015 项、8 套浏览器端到端）、脱敏终查、未完成与降级项、所有者待办与改名建议；发布说明草稿 `docs/RELEASE-v0.1.0.md` 补全；README 增加「配套工具」一节。/ Wrap-up acceptance report (done list, test results, final sanitization check, unfinished items, owner to-dos and rename suggestions), completed release-notes draft, and a "Supporting tools" section in the READMEs.
- 商场物业经营模拟 `mall-tycoon/`：36 个月回合制经营游戏（招商谈判、合同续约、客流连乘模型、四部门编制与培训、设备劣化与保养、营销边际递减与疲劳、季度消防检查、重大事故、贷款与损益表、27 种随机事件），可设种子可复现，存档带版本号与校验和，帮助页与 docs/game-design 的表格同源生成，`node tools/balance.js` 4 策略 × 200 局平衡模拟；107 项单测 + 19 步端到端测试。/ Mall Tycoon: a 36-month turn-based mall management sim (leasing, renewals, footfall model, staffing, equipment, marketing with diminishing returns, fire inspections, major accidents, loans and P&L, 27 random events), seedable and reproducible, versioned saves with checksums, help page and design-doc tables generated from the same data, a 4-strategy × 200-game balance tool; 107 unit tests and a 19-step e2e.
- 品牌设计生成器 `brand-studio/`：Logo SVG 编辑器（文字 / 图形 / 60 个自绘图标 / 组合，8 向手柄、旋转、对齐分布、图层、200 步撤销）、10 个起步模板与一键生成 6 个候选（本地规则 + 种子，不调用 AI）、OKLCH 品牌色卡（5 种方案、50~900 梯度、锁定后重新生成）、WCAG 对比度检查与最近合格色、导出 SVG / PNG 1×·2×·4× / 图标 ZIP / 品牌包 ZIP（含 brand-guide.html，自写仅存储 ZIP + CRC32）、多项目本地存储与 JSON 导入导出；136 项单测 + 32 步端到端测试。/ Brand Studio: logo SVG editor, 10 templates and 6 locally generated designs, OKLCH brand palette with 50–900 shades, WCAG contrast with nearest passing colors, SVG / PNG / icon ZIP / brand kit export, local projects with JSON import / export; 136 unit tests and a 32-step e2e.
- 综合工具箱二期云同步（实验，默认关闭）`miniapp-toolbox/`：云函数 `hub-sync` / `hub-usage` / `hub-ai`（`wx-server-sdk` ^4.0.3，以调用者的用户身份调用 AI，只允许小程序调用、没有 HTTP 访问），数据库安全规则全部禁止客户端直连，多设备同步、按天用量、导出 / 删除我的云端数据、演示模式本机模拟云端；中英文方案设计、资源点估算、部署步骤与测试计划；99 项新单测。**未部署**，部署需所有者确认。/ Toolbox phase-2 cloud sync (experimental, off by default): three cloud functions that only the mini program can call (AI as the calling user), security rules with no direct client access, multi-device sync, daily usage, export / delete, demo-mode simulation; bilingual design, estimate, deployment and test docs; 99 new tests. **Not deployed**; deployment needs the owner's confirmation.
- 个人知识库 `knowledge-base/`：Markdown（自研解析器、防 XSS）、`[[双向链接]]`、反向链接与未链接提及、重命名自动改写链接、力导向关系图谱（Barnes-Hut，1000 篇流畅）、中英文全文搜索、历史版本、导入 .md / 文件夹 / JSON、导出 ZIP / JSON / HTML；92 项单测 + 31 项端到端检查。/ Knowledge Base with Markdown, wiki links and backlinks, rename rewriting, a force-directed graph, bilingual search, history and Obsidian-compatible import / export; 92 unit tests and 31 e2e checks.
- 物业安全巡检 PWA `patrol-pwa/`：离线巡检（扫码 / 编码 / 列表打卡、检查项、照片压缩）、异常工单状态机与时间线、8 类 SVG 统计图表、二维码标签、Service Worker 离线与安装、IndexedDB 备份；修复防抖保存在 flush 时丢失待保存文字的 bug；129 项单测 + 20 步端到端测试。/ Patrol PWA with offline check-ins, work-order state machine, SVG statistics, QR labels, offline install, IndexedDB backup; fixed a debounced-save data-loss bug; 129 unit tests and a 20-step e2e.
- 智能排班求解器 `shift-scheduler/`：约束传播 + 回溯（MRV、Luby 重启）找可行解、模拟退火优化公平性，无解时必要条件检查 + QuickXplain 极小冲突集 + 已验证的最小放宽建议；导出 Excel / CSV / 打印，命令行；131 项单测 + 56 项端到端检查。/ Shift Scheduler: constraint search plus annealing, minimal conflict sets and verified relaxations, Excel / CSV / print, CLI; 131 unit tests and 56 e2e checks.
- 多模型 AI 聊天工作台 `ai-chat-workbench/`：OpenAI 兼容 / Anthropic / Ollama 接口在设置页填写（Key 只存本机，可选只本次有效，备份默认不含 Key），流式与降级、停止、编辑重发、Markdown 防 XSS，2~4 个模型并排对比与打分，演示模式，导出 Markdown / JSON / HTML；不提供任何代理；133 项单测 + 31 步端到端测试（含本地假 SSE 服务器）。/ AI Chat Workbench: bring-your-own endpoints, streaming, side-by-side comparison, demo mode, Markdown export, no proxy; 133 unit tests and a 31-step e2e.
- 物业办公工具台 `property-office-desk/` v2：排班 / 考勤 / 档案盒 / 夜间抽查，可配置单位与班次、4 套预设、首次向导、轮换填充、借还记录、中英界面；SheetJS 升级到 0.20.3；四类 Excel 导出与 A4 打印在 Chromium 里验证，106 项单测 + 25 步端到端测试。/ Property Office Desk v2 with configurable organization, presets, wizard, rotation fill, borrow history, zh / en UI, SheetJS 0.20.3, exports and printing verified in Chromium.
- 开源模板 `cloudbase-miniapp-ai-starter/` 0.2.0：带日期的模型清单（成长计划二期 / 三期）、单次输入长度保护、游客模式演示、预览审查回归修复，350 项单测；目录自带 LICENSE、CI、Issue / PR 模板，可单独拆仓。/ CloudBase AI Starter 0.2.0: dated model catalog, input guard, tourist-mode demo, regression fixes, 350 tests, ready to split into its own repository.
- 综合工具箱 `miniapp-toolbox/`：AI 对话 / 生图 / 文案工坊 + 19 个本地工具（新增人民币大写、房贷、倒数日、文本对比、进制、颜色、正则、随机），物业安保 / 电商 / 自媒体模板包，首页个性化，演示模式，中英双语，453 项单测。/ All-in-One Toolbox mini program with 19 local tools, industry template packs, home personalization, demo mode, zh / en UI and 453 unit tests.
- 仓库开源底座：MIT 许可证、中英文 README、贡献指南、行为准则、安全策略、Issue / PR 模板、CI（lint、格式检查、脱敏扫描、单测）、工程约定与合规说明。
- 脱敏扫描脚本 `scripts/sanitize-scan.js`：识别小程序原始 ID / AppID、环境 ID 形态、各类密钥、手机号、身份证号、个人邮箱、本机路径，支持仓库外的私有词表。
- 子项目测试汇总脚本 `scripts/run-tests.js`。
- 中英双语的工程约定、合规说明、仓库设置建议（`docs/*.en.md`），PROGRESS 中英对照。
- (EN) Open-source foundation: MIT license, bilingual READMEs, contributing guide, code of conduct, security policy, issue / PR templates, CI, bilingual engineering conventions, compliance notes and repository-settings suggestions.
- (EN) `scripts/sanitize-scan.js` and `scripts/run-tests.js` (see the core-quality entries below for later hardening).
- 脱敏扫描支持 git 历史（`--history`、`--all-refs`）：每个提交里的每个文件版本、提交说明，以及作者邮箱检查；新增 URL 账号密码、群机器人 webhook、npm 令牌、配置文件里不带引号的密钥等规则。
- (EN) The sanitization scan covers the git history (`--history`, `--all-refs`): every file version in every commit, commit messages, and an author email check. New rules for user names and passwords in URLs, group bot webhooks, npm tokens, unquoted secrets in config files and more.
- 模块规范检查 `scripts/check-modules.js`（`npm run check:modules`），把 CONVENTIONS 里能机器判定的规则放进 CI。
- (EN) Module conventions check `scripts/check-modules.js` (`npm run check:modules`), which puts the rules in CONVENTIONS that a machine can check into CI.
- CI 增加 git 历史扫描和 gitleaks 第二道扫描；Action 固定到提交 SHA，由 Dependabot 每月升级。
- (EN) CI adds the git history scan and gitleaks as a second scan; Actions are pinned to commit SHAs and upgraded monthly by Dependabot.
- 质量基线与审查清单 `docs/QUALITY.md`、开发常见问题 `docs/DEV-FAQ.md`、审查报告 `docs/reviews/`。
- (EN) Quality baseline and review checklist `docs/QUALITY.md`, developer FAQ `docs/DEV-FAQ.md` and review reports `docs/reviews/`.

### 变更 / Changed

- 合规说明：成长计划三期（2027-01-01 起）的生图模型按官方页面更正为只有 `hy-image-v3.5`（之前误写为同时包含 `hy-image-v3.5-preview`），并说明小程序当前调用 `-preview`、需要所有者在三期前核对。/ Compliance notes: the phase-3 image model now matches the official page (`hy-image-v3.5` only), with a note that the mini programs still call `-preview` and the owner must check before phase 3.
- 展示名统一改为中性名，不再用人名打头：仓库总称「工具箱中枢 / Toolbox Hub」，小程序「综合工具箱 / All-in-One Toolbox」，办公台「物业办公工具台 / Property Office Desk」，设计系统「工具箱中枢设计系统 / Toolbox Hub Design System」；README、界面标题、文档、示例称呼、截图和社交预览图同步更新。仓库地址暂不变。
- (EN) Display names are now neutral and no longer start with a personal name: "Toolbox Hub / 工具箱中枢" for the repository, "All-in-One Toolbox / 综合工具箱" for the mini program, "Property Office Desk / 物业办公工具台" and "Toolbox Hub Design System / 工具箱中枢设计系统". READMEs, UI titles, docs, demo greetings, screenshots and the social preview are updated. The repository URL is unchanged for now.
- 内核质量线的文档全部中英两份（`docs/QUALITY.en.md`、`docs/DEV-FAQ.en.md`、`docs/reviews/*.en.md`）；脱敏扫描、模块规范检查、测试汇总的命令行输出中英双语；根目录 `npm run lint` 始终用根配置，模块自带的 ESLint 配置不再放宽检查。
- (EN) Core-quality docs now come in Chinese and English (`docs/QUALITY.en.md`, `docs/DEV-FAQ.en.md`, `docs/reviews/*.en.md`); the sanitization scan, module conventions check and test runner print bilingual output; the root `npm run lint` always uses the root config, so a module's own ESLint config can no longer relax the rules.

### 移除 / Removed

- 物业办公工具台 `property-office-desk/` 已迁至私有仓库，本仓库不再包含；README 项目地图只留一行说明，Issue 模板、一键验收、网页预览、首屏点击检查和主题检查里的对应项一并删除，发布说明草稿的模块数和测试数随之更新（单测 1916 项、浏览器端到端 7 套，本次实测）。
- (EN) Property Office Desk `property-office-desk/` moved to a private repository and is no longer part of this one. The README module map keeps a one-line note; its entries in the issue templates, acceptance, web preview, first-screen click check and theme check are removed, and the release-notes draft now counts six web tools, 1916 unit tests and 7 browser e2e suites (measured on this change).

### 修复 / Fixed

- 脱敏扫描：参数拼错、`--deny-file` 漏写路径、放过清单写错时不再「什么都没查就显示通过」，改为报错退出（退出码 2）；`**/` 不再匹配半个目录名；`+86` 前缀和带分隔符的手机号、带符号的密码不再漏报；私有词表命中不再露出词的头尾字符。
- (EN) Sanitization scan: a misspelled argument, a missing path after `--deny-file` or a malformed allow list no longer "checks nothing and reports a pass"; the scan now stops with an error (exit code 2). `**/` no longer matches part of a folder name; phone numbers with a `+86` prefix or separators, and passwords with symbols, are no longer missed; private word list hits no longer show the first and last characters of the word.
- `run-tests.js --only` 写错文件夹名时报错，不再显示通过。
- (EN) `run-tests.js --only` with a misspelled folder name is an error instead of a pass.
- `npm run lint` 有警告时也会失败。
- (EN) `npm run lint` also fails on warnings.
- CI 历史扫描：GitHub 网页合并生成的标题 `Merge pull request #N from <账号名>/<分支>` 里的账号名改为警告，不再让之后每个 PR 的 CI 都失败；提交 SHA 里恰好出现的 11 位数字不再被当成手机号。复盘见 `docs/reviews/incident-2026-12-30-ci.md`。
- (EN) CI history scan: the account name in the title that GitHub generates for web merges, `Merge pull request #N from <account>/<branch>`, is now a warning, so it no longer fails CI on every later PR; 11 digits that happen to appear in a commit SHA are no longer taken for a phone number. Incident review: `docs/reviews/incident-2026-12-30-ci.md`.
- CI 里某一项检查失败时，其余检查照常运行，一次就能看到全部问题。
- (EN) When one CI check fails, the other checks still run, so one CI run shows every problem.
- 脱敏扫描（第三轮独立审查，详见 `docs/reviews/round3-tooling.md`）：二进制文件、没有 BOM 的 UTF-16、GBK 文本、zip / xlsx / docx / gzip 不再漏查；文件路径、提交者信息、附注标签也扫描；私有词表编码不对或为空时报错；历史里按文件出现过的每个路径扫描；补上 docker-compose、Dockerfile、PHP、微信支付密钥等写法；扫描没能完成时退出码 2。
- (EN) Sanitization scan (round 3, independent review; details in `docs/reviews/round3-tooling.md`): binary files, UTF-16 without a BOM, GBK text and zip / xlsx / docx / gzip are no longer missed; file paths, author and committer info and annotated tags are scanned too; a private word list with the wrong encoding or no words is an error; the history is scanned under every path a file has had; docker-compose, Dockerfile, PHP, WeChat Pay keys and similar forms are now caught; a scan that cannot finish exits with code 2.
- 模块规范检查：CSP 检查取值（`default-src` 只能是 `'self'` 或 `'none'`）；HTML 按浏览器的方式分词；补上 `<base>`、SVG、`image-set()` 等写法；`scripts.test` 对不上文件时报错；长页面不再变慢。
- (EN) Module conventions check: the CSP check looks at the values (`default-src` may only be `'self'` or `'none'`); HTML is tokenized the way browsers do it; `<base>`, SVG, `image-set()` and similar forms are now caught; a `scripts.test` that matches no files is an error; long pages are no longer slow.
- `run-tests.js`：每个子项目默认 300 秒超时；显示 npm 自己的报错。
- (EN) `run-tests.js`: each subproject has a 300-second timeout by default; npm's own errors are shown.
- 第四轮审查修复（报告见 `docs/reviews/`）：界面线预览器与设计系统 25 项（#8、#9）；综合工具箱与 CloudBase AI 小程序模板 17 项，含对话页清空后新消息不保存、备份导入原型键损坏图库、JSON 大数被改（#18、#19）；排班求解器 8 项，含锁定格被传播强制指派时有解项目被判成无解（#32）。
- (EN) Review round 4 fixes (reports in `docs/reviews/`): 25 in the UI line's previewer and design system (#8, #9); 17 in the All-in-One Toolbox and the CloudBase AI Starter, including new chat messages lost after clearing history, gallery corruption from prototype keys in backups and big numbers changed by the JSON tool (#18, #19); 8 in the shift scheduler, including solvable projects reported as infeasible when propagation had already assigned a locked cell (#32).
- 终审（`docs/reviews/final-audit.md`）：AI 聊天工作台的性能测试改为比较增长倍数，开覆盖率时不再误报；二期云函数共享校验的 UTF-8 字节数在落单代理项上与真实编码一致；更正文档里过时的测试数。
- (EN) Final audit (`docs/reviews/final-audit.en.md`): the AI Chat Workbench performance test compares growth instead of absolute time, so it no longer fails under coverage; the cloud functions' shared UTF-8 byte counter matches real encoding for lone surrogates; outdated test counts in docs are corrected.
- 知识库导出测试不再依赖本机时区（原来在洛杉矶等 UTC 以西的时区失败）；断言改成写死的本地时间（比按实现现算期望值更严）。CI 换时区再跑子项目单测由 #46 完成（洛杉矶 UTC−8、基里巴斯 UTC+14）。
- (EN) The knowledge base export test no longer depends on the machine's time zone (it failed west of UTC, e.g. Los Angeles); the assertion is now a literal local time, stricter than computing the expectation with the implementation. CI re-running the subproject tests in other zones came with #46 (Los Angeles UTC−8, Kiritimati UTC+14).
