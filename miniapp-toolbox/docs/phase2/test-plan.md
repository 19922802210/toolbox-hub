# 二期测试计划

简体中文 | [English](test-plan.en.md)

> **English summary.** All phase-2 code is covered by zero-dependency `node:test` suites that run with the module's `npm test` (99 tests in `test/phase2-*.test.js`). The cloud functions are tested against an in-memory fake of the `wx-server-sdk` database (`test/phase2-fake-db.js`) and a fake AI that records the user-identity instance; the mini program side is tested against the real cloud-function handlers through a local transport, plus fake `wx` / `Page` objects for the page. These are **simulations, not a real CloudBase environment**: database semantics, SDK behaviour, call-size limits, billing and the user-identity AI path must still be verified after manual deployment (section 4).

核对日期：2026-12-30。

## 1. 怎么运行

```bash
cd miniapp-toolbox
npm test                                   # 全部单测（含二期 99 项），不需要 npm install
node --test test/phase2-*.test.js          # 只跑二期
node scripts/check.js                      # 静态检查 12 条规则（新页面、云函数目录都在检查范围内）
node scripts/sync-cloud-shared.js --check  # 云函数共享模块的复制品是否与权威版本一致
node scripts/resource-estimate.js          # 资源点估算表
```

## 2. 单测覆盖

| 文件 | 项数 | 验证内容 |
|---|---|---|
| `test/phase2-sync.test.js` | 15 | hub-sync：ping 不访问数据库；身份与来源（无 OPENID、`wx_http`、`wx_client,scf`、`wx_trigger`、跨账号都拒绝，开发者工具允许）；**用户隔离**（B 伪造 `openid` / `_openid` / `userInfo` 仍读不到、改不了、删不掉 A 的数据，同一个键在不同用户下是不同文档，ID 不含 OPENID）；**增量游标**（同一毫秒多条分页不重不漏、只返回新变化、回退窗口只多不漏、非法游标拒绝）；**批量上限与超大数据**（51 条、单条 > 128KB、中文按 UTF-8 计、单批 > 256KB、重复键、坏种类 / 坏键、墓碑带数据、NaN、Date、坏设备 ID，全部在写库前拒绝）；**墓碑**；**冲突 LWW**（较旧输并返回云端版本、较新赢、内容相同不写库、平局按设备 ID、时钟超前截断）；**比较并交换竞争**；每日配额（按用户、跨北京时间零点恢复、删除不受限）；云端空间上限；突发限制；删除全部需确认；导出分页；**错误与日志不泄露**（数据库报错只回 `E_DB`、集合不存在提示、日志无 OPENID 和内容）；每次调用的数据库请求数（估算依据） |
| `test/phase2-usage.test.js` | 10 | hub-usage：按天按模型**原子累加**、模型键转换；**幂等**（同一 reportId 只算一次、只留 50 个）；**并发上报**（20 个请求同时新建当天文档，计数准确）；输入校验；每日上报上限；我的用量（最近 N 天、今天合计、超限标记、只看自己的）；**北京时间切日**；导出分页；数据库请求数；伪造身份无效 |
| `test/phase2-ai.test.js` | 15 | hub-ai：**用带 user 的实例调用**，原始 event / context 原样传入、每次新建；**模型白名单与日期**（二期 / 三期 / 下线后的替代建议）；每日生文次数、Token、生图上限；**失败退还额度**并映射错误码（429、并发、额度、INVALID_PARAM、超时、模型不存在、审核、未知），响应不带原始报错；真实超时；无 usage 时估算；输入校验与 32k 上限（校验失败不占额度）；生图两种返回结构、尺寸白名单、地址 12 小时、空结果退还、拒绝非 http 地址；可选内容安全（不通过不调用、接口不可用时拒绝、默认关闭不调用）；同用户并发；突发限制；来源拒绝时不调用 AI |
| `test/phase2-shared.test.js` | 15 | 共享模块复制品与权威版本一致；**模型白名单与小程序端 `config/models.js` 逐项一致**，9 个时间点上「能否调用」「替代模型」结论相同；输入长度规则一致；上限的环境变量覆盖与范围、来源只能收窄；身份解析；错误响应白名单；切日；突发限制；**入口懒加载**（测试环境没有安装 `wx-server-sdk` 也能加载入口）；**hub-ai 入口用 `createNewInstance({ env: DYNAMIC_CURRENT_ENV, user: { event, context } })`，从不调用管理员 `cloud.ai()`**；`config.json` 无触发器、无 HTTP、超时与内存在范围内、不申请开放接口权限；`package.json` 依赖版本；安全规则；源码无环境 ID、密钥参数、HTTP 服务代码 |
| `test/phase2-client-core.test.js` | 13 | 客户端纯逻辑：指纹；快照字段（画廊无路径、设置无主题、输入框草稿不同步、演示数据不同步）；会话 100KB 窗口；变化检测（新增 / 修改 / 删除 / 墓碑不重复）；默认设置不覆盖自定义；分批；**写回本机**（会话窗口合并保留旧消息、画廊保留本机文件、重复收藏跳过、本机已满不写、非法数据拒绝、删除时删本机文件）；草稿与设置写回；冲突判断、退避、游标回退、与云函数相同的切日；用量增量（重置、生图、未知模型）；真实调用通道的错误码映射（未部署、断网、超时、返回格式不对）；演示通道 |
| `test/phase2-client-sync.test.js` | 15 | **小程序端 ↔ 真实云函数逻辑 ↔ 内存数据库**：默认关闭零调用；两台设备双向同步收敛、不重复上传；冲突两种方向及提示；墓碑（含画廊文件）；大批量删除暂停 / 恢复 / 确认；端到端用户隔离；用量上报（开启前不报、响应丢失后重试只记一次、无新用量不调用）；失败退避与手动同步；未部署暂停与恢复、每日上限暂停到次日 0 点；拉取中途失败后从断点继续；同时只跑一个同步；导出与删除；诊断与测试云端生成；演示模式不碰真实通道、状态分开保存；状态损坏与存储写满 |
| `test/phase2-page.test.js` | 12 | 云同步页与设置页入口（假 wx / 假 Page）：默认关闭、开启需确认、取消复位；首次同步与防重复；用量与占用的空 / 就绪 / 错误态；导出复制 JSON；删除两次确认；关闭需确认、关闭后不自动同步；诊断；大批量删除恢复；演示模式；中英切换；读取失败的错误态与重试；设置入口不调用云端；静态检查（按钮绑定与无障碍标签、无硬编码中文）；页面估算数字与估算脚本一致 |
| `test/phase2-docs.test.js` | 4 | 四篇文档及其英文版（`*.en.md`）齐全、有语言切换行，中文版开头有英文摘要与核对日期；部署文档开头醒目提示需人工确认并包含关键步骤；**估算表与估算脚本输出逐字一致**；设计文档覆盖要求的主题 |

另外，模块原有的 453 项单测（模板底座与工具箱）全部继续通过（包括 `scripts/check.js` 的自测、语言包 key 一致性、「只有 services/ai.js 访问 wx.cloud.extend」等守卫）。

## 3. 模拟验证的边界

- `test/phase2-fake-db.js` 按官方文档实现了用到的数据库子集（等值与 command 条件、点路径、and / or、数组的包含判断、`inc` / `set` / `remove` / `push(each, slice)`、普通嵌套对象按字段合并、主键重复报错、`get` 默认 100 条），但它**不是**真实数据库：并发是 JS 事件循环里的交错，不是真正的多实例并发；`where().update()` 的原子性是假设成立的。
- 假 AI 只验证调用方式与参数（用了哪个实例、传了什么），没有真的调用模型；真实的返回结构以官方文档为准，代码同时兼容两种生图返回结构。
- 页面测试没有真实渲染 WXML / WXSS，只验证数据与事件；外观需要在开发者工具或预览工具里看。

## 4. 需要真实环境才能验证的项目

| 编号 | 项目 | 验证方法 | 预期 |
|---|---|---|---|
| R-01 | 三个函数能部署、云端安装依赖成功 | deploy.md 第 6 步 | 列表里状态正常 |
| R-02 | `getWXContext().SOURCE` 的实际取值 | 诊断 → 检查云函数连接；或临时在日志里看 | 小程序为 `wx_client`、开发者工具为 `wx_devtools`；若不同，调整 `HUB_ALLOWED_SOURCES` 或代码 |
| R-03 | 以用户身份调用 AI 生效、计入成长计划额度 | 诊断 → 测试云端生成，看控制台「AI 模型用量」 | 成长计划 Token 增加；没有报 `E_AI_IDENTITY` |
| R-04 | `wx-server-sdk ^4.0.3` 云端安装后的实际版本、`@cloudbase/ai` 是否 ≥ 2.32.0 | 控制台函数代码里看 node_modules，或临时打印版本 | 符合要求 |
| R-05 | 生图的真实返回结构与耗时 | 小程序端调用 hub-ai `image`（目前页面没有入口，可在开发者工具 Console 用 `wx.cloud.callFunction({ name: 'hub-ai', data: { action: 'image', prompt: '猫' } })`） | 返回 `url`；耗时在 150 秒内 |
| R-06 | 条件更新的原子性与并发 | 两台设备同时同步同一条；或用脚本并发上报 | 计数准确、无覆盖 |
| R-07 | callFunction 的请求 / 响应大小上限 | 推送接近 256KB 的批次、拉取大页 | 不报「请求体过大」；否则调小 `SIZE` 和客户端分批 |
| R-08 | `doc` 层面以外的操作是否都被安全规则拦截 | deploy.md 第 9 步 #5 | 客户端直连失败 |
| R-09 | `where().remove()` 一次能删多少条 | 云端数据很多时执行删除全部 | 循环删除能删干净 |
| R-10 | `config.json` 的 `timeout` / `memorySize` 是否被开发者工具读取 | 上传后看控制台函数配置 | 若未生效，按 deploy.md 第 7 步手动设置 |
| R-11 | 资源点实际消耗 | 部署一周后看「用量明细」 | 与 resource-estimate.md 同一量级；`小程序 API 调用`、`云开发 API 调用`、`环境-出流量` 是否计量以账单为准 |
| R-12 | 小程序端 `callFunction` 的超时（生图 150 秒） | 生图一次 | 小程序端不先超时；若先超时，生图仍走小程序端 `wx.cloud.extend.AI` |
| R-13 | 冷启动耗时与内存峰值（hub-ai 128MB 是否够） | 控制台监控、日志 | 无内存超限；否则调到 256MB 并重新估算 |
| R-14 | 真机上的开关、弹窗、进度条、深浅色外观 | 体验版真机 | 正常显示 |
| R-15 | 自动同步时机（`App.onShow` / `onHide`） | 切前后台，看控制台调用次数 | 开启后按间隔同步；关闭后不调用 |
| R-16 | 内容安全检查（可选） | deploy.md 第 10 步 | 不通过的内容被拒绝 |
| R-17 | 云函数级权限控制 / 限频（可选） | deploy.md 第 8 步 | 设置后小程序调用仍正常 |
| R-18 | 拉取用的复合条件 `_.and([{_openid, …}, _.or([…])])` 与 `orderBy('_id')` | 同一毫秒写入多条后分页拉取（推送 50 条后用 `limit: 2` 拉） | 不重不漏 |
| R-19 | 用量幂等用到的数组条件 `reports: _.neq(id)` 与 `_.push({ each, slice })` | 同一个 reportId 连续上报两次；上报 60 次后看 `reports` 长度 | 第二次返回 `duplicate: true`；`reports` 只留 50 个。若不支持，改为「先读再写」并接受极小概率的重复计数 |
| R-20 | `project.config.json` 的 `cloudfunctionRoot` 与 `packOptions.ignore` 里的 `cloudfunctions` | 开发者工具里看云函数目录；上传体验版后看代码包内容 | 云函数目录正常显示、能上传；小程序代码包里不含云函数代码 |

## 5. 回归清单（每次改动后）

- [ ] `npm test` 全部通过
- [ ] `node scripts/check.js` 全部规则通过
- [ ] `node scripts/sync-cloud-shared.js --check` 一致（改了 `scripts/cloud-shared/` 要先同步）
- [ ] 改了任何一篇二期文档：同步更新对应的英文版 `*.en.md`（估算表用 `node scripts/resource-estimate.js --en` 重新生成）
- [ ] 改了模型清单：小程序端 `config/models.js` 与 `scripts/cloud-shared/models.js` 一起改
- [ ] 改了单价或画像：重新运行估算脚本，更新 `pages/cloud/logic.js` 的 `ESTIMATE` 与 resource-estimate.md
- [ ] 改了数据结构：`schema` 版本号、迁移、design.md §4
