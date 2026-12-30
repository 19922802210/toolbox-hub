# 终审报告 · 内核测试

简体中文 | [English](final-audit.en.md)

- 对象：`main` 分支 `32779fb`（#1～#34 全部合并之后），11 个子项目 + 仓库脚本。
- 环境：Node 22.24.0、npm 11.4.2；仓库根目录先 `npm ci`。
- 范围：全量单测、覆盖率、lint、格式、模块规范、脱敏扫描（工作区 + 全部分支和标签的历史）、gitleaks、CI 配置检查、依赖安全检查（npm audit、注册表签名、随仓库提供的第三方库版本）。
- 结果：所有门槛都通过。发现 4 个问题：修复 3 个（FA-01～FA-03），1 个是上游依赖的问题，记录风险和建议（FA-04）；另有覆盖率说明（FA-05）。

## 检查结果

| 检查 | 命令 | 结果 |
|---|---|---|
| 仓库脚本单测 | `npm test`（第一步） | 148 项通过；覆盖率 行 97.40%、分支 90.04%、函数 92.72%（门槛 90 / 80 / 85） |
| 子项目单测 | `npm test`（第二步，`scripts/run-tests.js`） | 11 个子项目全部通过，共 1,867 项；修复后 1,868 项 |
| ESLint | `npm run lint`（强制根配置） | 0 错误、0 警告 |
| Prettier | `npm run format:check` | 通过 |
| 模块规范 | `npm run check:modules` | 10 个模块，错误 0、警告 0 |
| 脱敏扫描：工作区 | `node scripts/sanitize-scan.js` | 1,479 个文件，0 命中 |
| 脱敏扫描：历史 | `node scripts/sanitize-scan.js --history --all-refs` | 全部远程分支：147 个提交、1,965 个文件版本，0 命中 |
| gitleaks | `gitleaks git --log-opts="--all"` | 13.39 MB，no leaks found |
| CI 配置 | `actionlint`（含 shellcheck） | 根目录与模板自带的工作流 0 问题 |
| 依赖漏洞：根目录 | `npm audit` | 80 个包，0 个漏洞 |
| 依赖签名：根目录 | `npm audit signatures` | 注册表签名全部通过，24 个包带构建证明 |
| 依赖漏洞：A2 模板 | `npm audit --package-lock-only` | 79 个包，0 个漏洞 |
| 依赖漏洞：二期云函数 | 见 FA-04 | 102 个包，7 条通告（高 5、中 2），全部来自 `wx-server-sdk` 的间接依赖 |
| 随仓库提供的第三方库 | 读版本号 | SheetJS 0.20.3（3 份，已包含原型污染 CVE-2023-30533 和 ReDoS CVE-2024-22363 的修复）；qrcode-generator 1.4.4（3 份，没有已知通告） |

历史扫描仍有两条已知警告，只能由所有者处理：31 个网页合并提交的标题含形似手机号的账号名，32 个提交的作者邮箱不是 noreply 地址（输出已掩码）。处理办法见 [repo-settings.md](../repo-settings.md)。

## 各子项目覆盖率

`node --test --experimental-test-coverage`，排除 `test/`、`lib/`（第三方）和 `node_modules/`。只统计测试加载到的文件。

| 子项目 | 单测 | 行 % | 分支 % | 函数 % | 行覆盖最低的文件 |
|---|---|---|---|---|---|
| ai-chat-workbench | 133 | 96.33 | 81.57 | 95.00 | `serve.js` 54.95（本地开发服务） |
| brand-studio | 136 | 97.67 | 84.99 | 96.18 | `store-core.js` 85.42 |
| cloudbase-miniapp-ai-starter | 350 | 90.45 | 88.70 | 90.68 | `utils/qrcode.js` 61.04（第三方原文） |
| design-system | 69 | 85.91 | 80.51 | 69.08 | `dl-ui.js` 50～54（界面交互） |
| knowledge-base | 92 | 98.00 | 86.10 | 95.67 | `kb-graph.js` 94.18 |
| mall-tycoon | 107 | 97.21 | 89.69 | 92.42 | `js/core/balance.js` 60.83（数值配置表） |
| miniapp-toolbox | 552 → 553 | 92.80 | 87.85 | 91.10 | 云函数 `shared/validate.js` 的三份副本 47～86（见 FA-05） |
| patrol-pwa | 129 | 98.06 | 85.42 | 95.28 | `scripts/stamp-sw.js` 72.22 |
| property-office-desk | 106 | 98.75 | 86.14 | 98.85 | `store.js` 94.72 |
| shift-scheduler | 131 | 97.74 | 88.90 | 96.04 | `describe.js` 81.25 |
| tools/wx-preview | 62 | 65.55 | 79.89 | 67.19 | `shoot.js` 38.27、`audit.js` 51.57（浏览器脚本） |

## 问题与处理

| # | 级别 | 问题 | 处理 |
|---|---|---|---|
| FA-01 | 低 | AI 聊天工作台的性能测试「恶意输出不会让渲染退化成平方级」用绝对阈值 1000 毫秒。开覆盖率后稳定失败（brackets 1,859 毫秒），不开时通过。渲染本身是线性的：5 万个 `[` 在 1.25 万 / 2.5 万 / 5 万 / 10 万时分别是 33 / 65 / 111 / 220 毫秒。慢一些的 CI 机器上同样会误报 | 已修：改成比较「输入翻倍后耗时涨了几倍」（线性约 2 倍，平方级约 4 倍，阈值 3 倍加 30 毫秒）。改进前的平方级实现仍会被拦下；开覆盖率和不开各跑 3 次都通过 |
| FA-02 | 低 | 二期云函数共享校验的 `utf8Bytes` 把「高位代理后面跟着不是低位代理的字符」当成一对，记 4 字节并跳过下一个字符，算少了字节数。2 万个含落单代理项的随机字符串里 12,498 个和 `Buffer.byteLength` 不一致。现在唯一的调用处（`hub-sync` 的大小检查）传入的是 `JSON.stringify` 的结果，落单代理项已被转义，所以目前碰不到；以后用它检查原始字符串时，大小上限会被绕过约三分之一 | 已修：只有后面紧跟低位代理时才算一对。改在权威版本 `scripts/cloud-shared/validate.js`，用 `sync-cloud-shared.js` 同步到三个云函数。测试：`云函数校验：UTF-8 字节数与 Buffer.byteLength 一致，含落单的代理项`（修复前失败） |
| FA-03 | 低 | 文档里的测试数过时：模板 README 写 341（实际 350），排班求解器 README 写 122（实际 131），CHANGELOG 里 A1、A2、B8 三条也是交付时的数字 | 已修：改成 350、131；CHANGELOG 的 A1 改成 453（二期那一条另记 99 项新单测，合计 553 里含本次新增的 1 项） |
| FA-04 | 中（上游） | 二期云函数 `hub-ai`、`hub-sync`、`hub-usage` 依赖 `wx-server-sdk` ^4.0.3。按今天能解析到的版本：`@cloudbase/node-sdk` 4.3.0 自带 axios 0.27.2（CSRF、绝对地址导致的 SSRF 与凭证泄露），`@cloudbase/database` 用 `lodash.set` / `lodash.unset`（原型污染），还有 `fast-xml-parser`（二次方时间的 ReDoS）。`wx-server-sdk` 4.0.3 和 `@cloudbase/node-sdk` 4.3.0 已经是最新版，npm 给的「修复」是降级到 2.5.3，不可行 | 未改，记录风险：客户端数据以 JSON 文本存进数据库，字段路径都由服务端写死，`lodash.set` 的路径污染从客户端够不到；SDK 请求的是固定的腾讯云地址，用户输入控制不了 URL；XML 解析的是腾讯云服务的响应。云函数目前没有部署（二期默认关闭）。建议：部署前在云函数目录重新跑 `npm audit`，关注 `wx-server-sdk` 的更新；可以考虑提交锁文件，让云端安装的版本可复现 |
| FA-05 | 说明 | 有些文件低于 T2 的 90%：都是界面或浏览器脚本（`tools/wx-preview` 的 `shoot.js` / `audit.js`、设计系统的 `dl-ui.js`、各模块的本地开发服务）、第三方原文、数值配置表，靠端到端测试和人工检查覆盖。云函数 `shared/validate.js` 三份副本是同一份代码（有测试保证），合起来的行覆盖约 92% | 不改：收尾阶段不新增界面测试。纯逻辑文件都达到 T2 |

## 没有在这里做的

- 私有词表扫描：词表在仓库外，只有所有者能跑 `npm run sanitize:history -- --deny-file <词表>`。
- git 历史里的账号名和个人邮箱：改不改历史由所有者决定。
- 云函数的真实部署和在云端安装依赖：红线不部署。

## 脱敏自查

新增的测试里，代理项样例都在运行时拼出来，没有真实 ID、密钥、手机号或邮箱。改动后重新跑了脱敏扫描和 gitleaks，0 命中。
