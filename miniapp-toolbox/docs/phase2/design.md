# 二期设计：可选的云同步、用户隔离、用量统计与服务端生成

简体中文 | [English](design.en.md)

> **English summary.** Phase 2 adds *optional* cloud features to the mini program: multi-device sync of chats, favorites, gallery metadata, Copy Studio drafts and settings; per-user daily usage aggregation; and an optional cloud function that calls AI models **as the current mini program user** (`cloud.createNewInstance({ user: { event, context } })`). Everything is **off by default**; with sync off the app makes zero cloud calls and uses zero resource points. Three cloud functions (`hub-sync`, `hub-usage`, `hub-ai`) are the only way to reach three database collections whose security rules deny all client access. Identity comes only from `cloud.getWXContext().OPENID`; the functions reject calls that do not come from the mini program (no HTTP trigger, `SOURCE` checked). Sync is incremental (`(serverAt, _id)` cursor), conflict-safe (compare-and-swap on a server version, last-writer-wins by client change time, conflict notices), uses tombstones for deletes, batches and size limits, retries with backoff, and asks before propagating mass deletions. Nothing here has been deployed or run against a real CloudBase environment; see [test-plan.md](test-plan.md).

核对日期：2026-12-30。涉及官方规则的地方都以官方文档为准，链接见文末「参考资料」。

## 1. 目标与非目标

**目标**

- 同一个微信用户在多台设备（手机、平板、电脑版微信）上看到同样的会话、收藏、画廊记录、文案草稿和设置。
- 每个用户的云端数据严格隔离，只能读写自己的。
- 按用户按天汇总 AI 用量，给出每日提示线，超出时提示。
- 需要服务端生成时（批量生成长文案、需要落库的生成），云函数以**用户身份**调用 AI，满足成长计划来源规则。
- 默认关闭；关闭时零云端调用、零资源点消耗；云端不可用时本地照常使用。
- 部署、计费、回滚都写成文档，由仓库所有者确认后手动执行。

**非目标**

- 不做账号体系，不支持跨微信账号共享数据。
- 不做实时协同（没有 `watch()` 推送，同步在打开 / 离开小程序或手动点击时进行）。
- 不同步图片文件（只同步元数据），不做云存储图片的方案（只在 §3 讨论可选做法）。
- 不提供 HTTP 接口，不做网关、反向代理、token 转发，不把 AI 能力暴露给小程序以外的调用方。
- 不强制限制小程序端直接调用 AI 的用量（服务端拦不住，只能提示，见 §7）。
- 不支持云函数 V2 环境（计费与部署方式不同，见 §13）。

## 2. 架构

```mermaid
flowchart LR
  subgraph MP[小程序（用户的设备）]
    Page[pages/cloud 云同步页<br/>设置页入口]
    Sync[services/cloud-sync.js<br/>开关 · 同步 · 退避 · 用量上报]
    Core[services/cloud-sync-core.js<br/>快照 · 变化检测 · 写回 · 合并]
    Tr[services/cloud-transport.js<br/>真实：wx.cloud.callFunction<br/>演示：本机模拟云端]
    Store[(本机 storage)]
    AI1[services/ai.js<br/>wx.cloud.extend.AI]
  end
  subgraph CB[你自己的云开发环境]
    F1[hub-sync]
    F2[hub-usage]
    F3[hub-ai<br/>createNewInstance user]
    D1[(hub_items)]
    D2[(hub_usage)]
    D3[(hub_meta)]
    M[AI 模型服务]
  end
  Page --> Sync --> Core --> Store
  Sync --> Tr
  Tr -- callFunction --> F1 & F2 & F3
  F1 --> D1 & D2 & D3
  F2 --> D2
  F3 --> D2
  F3 -- 用户身份 --> M
  AI1 -- 默认的对话 / 生图，不经过云函数 --> M
```

文字版：小程序页面只和 `services/cloud-sync.js` 打交道；它用 `cloud-sync-core.js` 的纯函数比较本机数据与上次同步状态，经 `cloud-transport.js` 调用三个云函数。云函数是访问三个集合的唯一通道（集合的安全规则禁止客户端直连）。默认的 AI 对话和生图仍然走小程序端 `wx.cloud.extend.AI`，不经过云函数，也不消耗云函数资源点。

| 组件 | 文件 | 职责 |
|---|---|---|
| 云同步页 | `pages/cloud/index.*`、`pages/cloud/logic.js` | 说明、开关、立即同步、状态、冲突、用量、导出 / 删除、诊断 |
| 设置页入口 | `pages/settings/index.*` | 「云同步（实验）」卡片，显示开启状态，点击进入 |
| 同步服务 | `services/cloud-sync.js` | 状态读写与迁移、同步流程、退避、用量上报、导出 / 删除、诊断 |
| 同步纯逻辑 | `services/cloud-sync-core.js` | 规范化、指纹、快照、变化检测、分批、写回本机、合并、退避计算 |
| 调用通道 | `services/cloud-transport.js` | 真实模式调用云函数；演示模式在本机模拟云端 |
| 自动同步 | `app.js` 的 `onShow` / `onHide` | 开启后回到小程序（间隔 ≥ 15 分钟）或离开（间隔 ≥ 2 分钟）时自动同步 |
| 云函数 | `cloudfunctions/hub-sync`、`hub-usage`、`hub-ai` | 入口 `index.js` 只做依赖注入；逻辑在 `sync.js`、`usage.js`、`ai.js` |
| 共享模块 | `scripts/cloud-shared/` → 各函数 `shared/` | 错误码、身份、校验、切日、上限、原子计数、日志、模型白名单 |
| 安全规则 | `cloudfunctions/database-rules/` | 三个集合 `{"read": false, "write": false}` |

## 3. 同步哪些数据，不同步什么

| 数据 | 同步内容 | 说明 |
|---|---|---|
| 会话 | 标题、模型、提示词预设、更新时间、消息总数；**最近约 100KB 的消息**（`windowStart` 记录窗口起点） | 更早的消息只留在各自设备上；写回时保留本机比窗口更早的消息（§5.6），不会因为别的设备只有窗口而丢历史 |
| 收藏 | 类型、标题、内容（≤ 2 万字）、时间、≤ 2KB 的附加信息 | 两台设备各自收藏了同一句话时不重复写入 |
| 画廊 | **只同步元数据**：提示词、尺寸、宽高、时间 | 本机文件路径因设备而异，远程图片地址 12 小时后失效，都不上传；别的设备上的图在本机显示为「缺文件」，可复用提示词重新生成 |
| 文案草稿 | 文案工坊各模板的填写内容（`draft:copy:*`） | 对话输入框的草稿不同步 |
| 设置 | 除主题和内部标记以外的全部设置（默认模型、轮数、温度、提示词预设、自定义提示词、界面语言等） | 主题跟着设备走；新版本增加的设置字段会自动纳入 |
| 用量 | 不作为同步条目；同步时把小程序端 AI 用量的**增量**按天上报给 `hub-usage` | 见 §7 |

**不同步**：图片文件、最近使用、对话输入框草稿、演示数据（`demo: true` 的示例会话和图片；演示模式的本机模拟除外）、本地用量的原始记录、云同步自己的状态。

**画廊图片的可选方案（未实现）**：生成后在云函数里下载图片上传云存储，条目里只存 `fileID`。好处是换设备也能看图；代价是存储容量（3.94 点 / GB / 天）、每次下载的 CDN 流量（210 点 / GB）、上传写请求，以及隐私面变大（图片进了云端）。100 张 1MB 的图约 0.1GB，存储每月约 12 点，但每台设备看一遍约 21 点流量。默认不做，需要时作为下一步功能评估。

## 4. 数据模型

三个集合，全部只能由云函数读写（§6.3）。

### 4.1 `hub_items`：同步条目

| 字段 | 类型 | 说明 |
|---|---|---|
| `_id` | string | `i_` + SHA-256(OPENID + 种类 + 键) 前 40 位。由服务端取到的 OPENID 派生，客户端无法指到别人的文档 |
| `_openid` | string | 所有者，来自 `getWXContext().OPENID` |
| `kind` | string | `session` / `fav` / `gallery` / `draft` / `settings` |
| `key` | string | 本机 ID（`s_…`、`f_…`、`g_…`、`copy:模板`、`settings`），格式按种类校验 |
| `body` | string | 数据的 JSON 文本（墓碑为空串）。存成字符串：大小好算，不受嵌套字段合并和字段名里 `$`、`.` 的影响 |
| `size` | number | `body` 的 UTF-8 字节数 |
| `deleted` | boolean | 墓碑 |
| `version` | number | 服务端版本号，每次写入 +1 |
| `updatedAt` | number | 客户端的修改时间（毫秒），用于冲突时的最后写入者胜；超过服务器时间 5 分钟的部分截断 |
| `serverAt` | number | 服务端写入时间（毫秒），增量拉取的游标 |
| `device` | string | 写入的设备 ID（随机生成，不含个人信息），冲突平局时比较 |
| `createdAt`、`schema` | number | 创建时间、结构版本（1） |

索引：`_openid` 升序 + `serverAt` 升序（拉取、导出）。

### 4.2 `hub_usage`：每用户每天一条

`_id` = `u_` + 用户摘要 + `_` + 北京时间日期（`YYYYMMDD`）。字段：`client.*`（小程序端直接调用 AI 的次数、Token、张数、估算次数）、`server.*`（hub-ai 的生文次数、生图张数、Token）、`models.<模型键>.*`（按模型拆分，模型 ID 里的点号换成下划线）、`sync.*`（当天同步调用次数、写入条数、写入字节，用作每日配额）、`usage.reports`（当天上报次数）、`reports`（最近 50 个上报 ID，用于幂等）。索引：`_openid` 升序 + `day` 降序。

### 4.3 `hub_meta`：每用户一条

`_id` = `m_` + 用户摘要。字段：`bytes`（云端条目总字节）、`items`（条目数，含墓碑）、`live`（未删除条目数）、`kinds.*`（各种类数量）、`lastPushAt`。用原子自增维护，用于云端空间上限和「我的云端数据」展示；是近似值（极端情况下单条写入失败后可能少计）。

### 4.4 单文档大小控制

| 限制 | 值 | 位置 |
|---|---|---|
| 单条数据 | 128KB（客户端按 120KB 预检） | `hub-sync` `SIZE.itemBytes` |
| 会话消息窗口 | 约 100KB（单条消息内容 ≤ 2 万字） | `cloud-sync-core` `SESSION_WINDOW_BYTES` |
| 单次推送 | ≤ 50 条、≤ 256KB（客户端按 240KB 分批） | `SIZE.batchItems`、`SIZE.batchBytes` |
| 单页拉取 | ≤ 100 条、≈ 512KB | `SIZE.pageItems`、`SIZE.pageBytes` |
| 每用户云端空间 | 10MB、2000 条（含墓碑） | 环境变量 `HUB_LIMIT_USER_BYTES`、`HUB_LIMIT_USER_ITEMS` |

`wx.cloud.callFunction` 的请求与响应大小上限在官方文档里没有查到（核对日期 2026-12-30），以上取值是保守假设，需在真实环境验证（[test-plan.md](test-plan.md) R-07）。

## 5. 同步协议

### 5.1 一次同步的顺序

1. **拉取**：从上次的游标开始分页拉取（每页 ≤ 100 条，最多 50 页），逐条写回本机（§5.4）。
2. **推送**：重新计算本机快照，与同步状态比较出变化，分批推送（§5.3）。
3. **上报用量**：把小程序端 AI 用量相对基线的增量报给 `hub-usage`（§7）。
4. 保存同步状态；失败时按 §5.8 退避。每推完一批就落盘一次，中途失败不会丢已完成的部分。

先拉后推：设备先看到最新的云端状态，绝大多数冲突在本机按规则解决，推送时就很少再冲突。

### 5.2 增量游标

- 游标是 `(serverAt, _id)`：拉取条件 `serverAt > t 或 (serverAt = t 且 _id > id)`，按 `serverAt, _id` 升序分页，同一毫秒写入的多条也不会重复或遗漏（单测覆盖）。
- 一轮拉完后，保存的游标回退 10 秒（`{ t: 最后的 serverAt − 10000, id: '' }`）。不同云函数实例的时钟有细微误差，一个实例先取时间后提交时，可能比另一个实例更晚可见；回退窗口兜住这种情况。多拿到的条目按版本号直接跳过（幂等）。

### 5.3 变化检测与「离线队列」

- 本机每条可同步数据先规范化（只取允许的字段、排序后序列化），算 64 位指纹。
- 同步状态里给每条记 `{h: 指纹, v: 云端版本, u: 修改时间, d: 是否墓碑}`。
- 待上传 = 指纹变了的条目 + 本机已经没有、同步状态里还活着的条目（删除）。
- **离线队列的实现方式**：不额外维护操作日志，而是每次从「本机数据 vs 同步状态」重新算出来。优点：本机怎么改（包括旧代码路径、导入备份、清空）都不会漏；断网、杀进程、写到一半失败都不会丢或重复；不需要改动 `utils/storage.js`。代价：每次同步要读一遍本机数据（50 个会话的消息约几百 KB，本机读取，不花资源点）。用量上报是唯一显式排队的东西：先生成带 `reportId` 的上报落盘，再发送，重试用同一个 ID。
- 每条变化第一次被发现的时间记在 `dirty` 里，没有自带时间戳的数据（重命名、设置、草稿）用它作为修改时间。

### 5.4 写回本机

| 种类 | 规则 |
|---|---|
| 会话 | 元信息覆盖；消息按窗口合并（§5.6）；本机已满 50 个会话时跳过并计数 |
| 收藏 | 按 ID 覆盖；本机已有内容相同、ID 不同的收藏时跳过（不重复） |
| 画廊 | 本机已有：只更新元数据，保留文件路径；本机没有：加一条「缺文件」占位；墓碑：同时删除本机保存的图片文件 |
| 草稿 | `setDraft`；墓碑删除 |
| 设置 | 只合并允许的字段（不含主题）；语言变了时通知页面刷新 |

写回失败（本机已满、数据不合法、存储写不进）的条目不记入同步状态，所以不会被误当成「本机删除了」去删云端。

### 5.5 冲突：版本号 + 最后写入者胜 + 提示

- 推送时每条带 `baseVersion`（这台设备上次看到的云端版本）。服务端：
  - 云端没有 → 新建（版本 1）；
  - 云端版本 == `baseVersion` → 正常更新，版本 +1；
  - 不相等（别的设备改过）→ 比较 `updatedAt`，较新的胜；相同再比较设备 ID（各端得出同样的结论）；
  - 内容与云端完全相同 → 直接确认，不写库（重试、两台设备做了同样的修改）。
- 写入用「`where 版本号 = 读到的版本号` 再更新」做比较并交换；更新 0 条说明期间被并发修改，重读后再判断一次（单测模拟了这个竞争）。
- 结果：`ok`、`conflict-win`（本机覆盖了云端较旧的修改）、`conflict-lose`（返回云端版本，客户端采用）、`retry`（稍后再推）。
- 拉取时如果本机这条也有未上传的修改，同样按修改时间比较；本机较新就保留本机、记下云端版本号，随后推送时不再冲突。
- 每次冲突都在「最近的冲突」里提示，例如「会话『周报』：另一台设备的修改较新，已采用云端版本」（最多保留 20 条，只存本机）。
- 局限：最后写入者胜会丢掉较旧那一方的修改（不做字段级合并）；修改时间取自设备时钟，时钟不准会影响判断（超前超过 5 分钟的部分截断）。会话消息按窗口合并，最大限度减少这种损失。

### 5.6 会话消息窗口合并

会话只上传最近约 100KB 的消息，并记下窗口起点 `windowStart`。写回时：本机 `ts < windowStart` 的旧消息保留，窗口内以云端为准，合并后保留最近 200 条（本机上限）。这样手机上的长会话不会因为另一台设备只有窗口而被截断，窗口内的删除、重新生成也能同步。

### 5.7 墓碑删除与大批量删除保护

- 删除同步为墓碑（`deleted: true`，`body` 清空），其他设备拉到后删除本机数据（画廊连文件一起删）。墓碑很小（约 200 字节），保留在云端，离线很久的设备回来也能收到删除；「删除我的云端数据」会一起清掉。
- **一次要同步 10 项及以上的删除时先暂停**（防止「清空收藏」之类的误操作扩散到所有设备），页面提示「本机删除了 N 项」，用户选「同步删除」（二次确认）或「从云端恢复」（忘掉这些条目的同步记录，从头拉一遍，本机缺的重新下载）。

### 5.8 失败、重试与退避

| 情况 | 处理 |
|---|---|
| 可重试（断网、超时、云函数繁忙、数据库暂不可用） | 第 n 次失败后等待 30 秒 × 2^(n−1)，最多 30 分钟，±20% 抖动；期间自动同步跳过，手动同步不受限 |
| 每日配额用完 | 暂停到第二天北京时间 0 点 |
| 不可重试（未部署、云开发未初始化、空间已满、来源不被接受） | 暂停自动同步，页面提示原因；用户手动同步成功后恢复 |
| 部分条目 `retry` | 留在待上传里，下次再推 |
| 同时多次触发 | 同一时间只跑一个同步，重复调用拿到同一个结果；页面按钮另有防重复点击 |

### 5.9 首次开启与重新开启

- 首次开启时记下本地用量的基线，**开启前的历史用量不上报**。
- 本机设置与默认值完全相同时，首次同步把它的修改时间记为 1：新设备的默认设置永远不会覆盖其他设备上的自定义设置（单测覆盖）。
- 导入备份、清空全部数据会清掉同步状态，云同步回到关闭，「我的云端数据」卡片也会隐藏；重新开启后的第一次同步与云端按 §5.5 合并（要删除云端数据时，重新开启一次即可看到删除按钮）。
- 拉取每处理完一页就记下进度，中途失败时下一次从断点继续，不会从头重拉。
- 「删除我的云端数据」成功后，同步状态清空并关闭；重新开启会把本机数据完整上传一次。

## 6. 用户隔离

### 6.1 身份来源

- 只用 `cloud.getWXContext().OPENID`（[官方说明](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html)）。`event` 里的 `openid`、`_openid`、`userId`、`userInfo` 一律不读（单测伪造这些字段，结果仍按真实调用者处理）。
- `OPENID` 必须是 6~64 位字母数字下划线短横线，否则 `E_NO_USER`。
- 调用来源 `SOURCE` 必须**整串等于** `wx_client`（小程序）、`wx_devtools`（开发者工具）或 `wx_localdebug`（本地调试）之一；`wx_http`（HTTP API）、`wx_trigger`、`scf`（云函数互调链路 `wx_client,scf`）等全部拒绝（`E_SOURCE_DENIED`）。可以用环境变量 `HUB_ALLOWED_SOURCES` 进一步收窄（例如上线后只留 `wx_client`），但不能放开。
- 带 `FROM_APPID` / `FROM_OPENID` 的跨账号调用（环境共享）拒绝（`E_CROSS_ACCOUNT`）。

### 6.2 所有读写都按 `_openid` 过滤

- 每个查询、更新、删除都带 `_openid: OPENID` 条件；写入时显式写 `_openid`（服务端 SDK 不会自动填）。
- 文档 ID 由 OPENID 派生（§4），同一个键在不同用户下是不同的文档；ID 里不含 OPENID 原文。
- 导出、删除全部也只按 `_openid` 操作。

### 6.3 数据库安全规则

三个集合都是 `{"read": false, "write": false}`（[database-rules/](../../cloudfunctions/database-rules/README.md)）：客户端 SDK 不能直连任何一条数据，云函数（管理员权限）不受影响。理由：校验、配额、冲突规则只在云函数里一处实现，客户端没有绕过它们的路径；配额计数也不能被用户改。PostgreSQL 环境（`database_v2`）没有安全规则，选集合基础权限「无权限」，效果相同。

### 6.4 云函数只操作当前用户

云函数代码里没有任何「按参数指定用户」的接口；`hub-ai` 调用 AI 用的是本次调用者的身份实例。单测 `test/phase2-sync.test.js`「用户隔离」、`test/phase2-usage.test.js`「身份」、`test/phase2-client-sync.test.js`「用户隔离（端到端）」证明：B 读不到、改不了、删不掉 A 的数据。

## 7. 用量统计

- **客户端记录**：沿用 `services/usage.js` 的本地累计（不改它）。同步时用「当前累计 − 基线」算出按模型的增量，作为一次上报，`reportId` 先落盘再发送。
- **云端按日聚合**：`hub-usage` 用一次带条件的更新原子累加（`where _id 且 reports 不含该 reportId 且 当天上报次数未超限` → `inc`），当天文档不存在时新建，并发新建撞主键后重试，所以并发上报计数准确、重复上报只算一次（单测覆盖）。
- **切日**：按北京时间（UTC+8）；离线跨零点时允许补报昨天，更早的算到今天。
- **每日上限**：
  - 服务端能拦的：`hub-sync` 的调用次数、写入条数、写入字节；`hub-ai` 的生文次数、生图张数、Token。用同一种原子「检查并累加」实现，超限返回 `E_DAILY_LIMIT`。
  - 只能提示的：小程序端直接调用 AI 的次数、Token、张数（`HUB_LIMIT_CLIENT_*`）。服务端拦不住客户端直连 AI，只在上报和「我的云端用量」里返回超限标记，页面提示「今天的用量已超过提示线」。需要强制时让请求改走 `hub-ai`。
- **查看**：云同步页「我的云端用量」显示今天的三条进度条和最近 7 天，数字是估算，以云开发控制台为准。

## 8. 服务端生成（hub-ai，可选）

- 以用户身份调用：每次请求在函数里新建 `cloud.createNewInstance({ env: cloud.DYNAMIC_CURRENT_ENV, user: { event, context } })`，用它的 `ai()`（`createModel('cloudbase').generateText` / `createImageModel('cloudbase').generateImage`）。原始 `event`、`context` 原样传入。不带 user 的 `cloud.ai()` 是管理员身份，不算小程序来源（[成长计划使用指南](https://docs.cloudbase.net/ai/ai-inspire-plan-guide)），代码里不使用。
- 依赖：`wx-server-sdk ^4.0.3`（官方要求 4.0.3-beta.2 及以上 user 才生效；npm 上 4.0.3 已是正式版，依赖 `@cloudbase/node-sdk 3.19.1`）；显式声明 `@cloudbase/ai ^2.32.0`（官方：调用 hy-image-v3.5-preview 需要 `@cloudbase/ai >= 2.32.0`；node-sdk 3.19.1 依赖 `^2.23.0`，当前会解析到 2.32.0，显式声明更稳）。
- 白名单与日期：模型数据从小程序端 `config/models.js` 复制到云函数（`shared/models.js`），单测逐项比对，并在 9 个时间点比较「能否调用」和「替代模型」；不在可抵扣区间的模型拒绝，返回建议的替代模型。生图只允许 `hy-image-v3.5-preview` 与 5 种尺寸（与小程序端一致）。
- 顺序：校验 → 白名单与日期 → 可选内容安全 → 原子占用当日额度 → 用户身份调用 → 记账；失败时退还额度。单次输入估算超过 32k Token 拒绝（官方 50k 触发风控）。
- 不支持流式，整段返回。超时：生文 60 秒、生图 150 秒（`cloud.init` 的 timeout 也放到 150 秒）；云函数超时配置 160 秒。同一用户同时最多 2 个 AI 请求、每分钟 6 次（单实例内）。
- 错误码：并发 / 429 → `E_AI_BUSY`；额度 → `E_AI_QUOTA`；`INVALID_PARAM`（官方：带 user 取不到用户身份时返回，不会回退管理员）→ `E_AI_IDENTITY`；超时 → `E_TIMEOUT`；内容审核 → `E_CONTENT_RISK`。
- 小程序端：本次只在云同步页「诊断 → 测试云端生成」里调用（`cloudSync.testAi`），默认的对话、文案、生图都不经过它。

## 9. 安全边界

| 方面 | 做法 |
|---|---|
| 不开放 HTTP | 三个函数都是普通云函数（事件触发），`config.json` 没有触发器；部署文档要求确认没有 HTTP 访问服务 / HTTP 网关路由；即使被 HTTP API 调到，`SOURCE=wx_http` 也会被拒绝 |
| 输入校验 | 每个动作逐字段校验类型、长度、范围、格式；数据必须是纯 JSON（拒绝 NaN、Date、函数、过深嵌套）；未知动作拒绝；顶层未知字段忽略（微信会注入 `userInfo` 等字段） |
| 大小与频率 | §4.4 的大小上限；每用户每日配额（持久化，跨实例准确）；单实例内每用户每分钟突发上限；可选在控制台配置「客户端维度限频」（UserID，[限频设置](https://docs.cloudbase.net/envconfig/ratelimit/intro)） |
| 错误不泄露内部信息 | 响应只有错误码、是否可重试、一句固定英文短语和白名单里的结构化细节（字段名、上限）；异常原文、数据库报错、堆栈都不返回（单测断言） |
| 日志不记录用户内容 | 每次调用一行 JSON：函数名、动作、错误码、条数、耗时、8 位用户摘要；不含 OPENID 原文与任何内容（单测断言） |
| 内容安全（可选） | `hub-ai` 设置环境变量 `HUB_AI_CONTENT_CHECK=1` 并在 `config.json` 声明 `security.msgSecCheck` 权限后，生成前先做文本安全检查；检查接口不可用时拒绝而不是放行 |
| 最小权限 | 集合禁止客户端直连；云函数默认不申请任何开放接口权限；不需要任何密钥（`DYNAMIC_CURRENT_ENV` + `getWXContext`） |
| 删除保护 | 删除全部要求 `confirm: 'DELETE_ALL'`，页面两次确认；大批量删除先暂停 |

## 10. 隐私

- 开启前弹窗告知（与页面「隐私说明」一致）：上传什么（会话最近约 100KB 的消息、收藏、画廊的提示词与尺寸、文案草稿、设置、按天汇总的用量）、不上传什么（图片文件、最近使用、输入框草稿、演示数据、任何密钥）、存在哪里（本小程序自己的云开发环境，按 OPENID 隔离，**环境管理员可以在控制台看到**）、怎么关闭 / 导出 / 删除。
- 用户可以随时关闭；关闭后「我的云端数据」仍可导出、删除（只在点击时调用一次云函数）。
- 导出：分页导出全部同步条目和每天的用量记录，复制 JSON 或写文件分享。
- 删除：两次确认后删除 `hub_items`、`hub_usage`、`hub_meta` 里属于自己的全部文档，云同步关闭，本机数据不动。
- 上线前：在小程序后台更新《用户隐私保护指引》，说明会把用户生成的内容存储在云端（具体要求以官方为准，见 [docs/COMPLIANCE.md](../../../docs/COMPLIANCE.md)）。

## 11. 失败与降级

- 云端不可用（未部署、断网、超限、额度用完）时，本机的对话、生图、文案、工具、备份全部照常使用，只是不同步。
- 演示模式（没有配置环境 ID）下同步对象是本机模拟的云端，界面和流程完整可用，不发任何请求；真实模式和演示模式的同步状态分开保存。
- 本机同步状态读到损坏的数据：原值另存到 `cloud:corrupt`，从关闭状态重新开始并提示。
- 本机存储写满：同步状态保存失败时页面提示，下次同步重新比对（幂等，不会重复写云端）。

## 12. 配置项

云函数的上限通过**云函数环境变量**调整，不用改代码（`scripts/cloud-shared/limits.js`）：

| 环境变量 | 默认 | 含义 |
|---|---|---|
| `HUB_LIMIT_SYNC_CALLS` | 200 | 每用户每天 hub-sync 调用次数 |
| `HUB_LIMIT_SYNC_WRITES` | 1500 | 每用户每天写入条数 |
| `HUB_LIMIT_SYNC_BYTES` | 8388608（8MB） | 每用户每天写入字节 |
| `HUB_LIMIT_USER_BYTES` | 10485760（10MB） | 每用户云端最多字节 |
| `HUB_LIMIT_USER_ITEMS` | 2000 | 每用户云端最多条数（含墓碑） |
| `HUB_LIMIT_USAGE_REPORTS` | 100 | 每用户每天上报次数 |
| `HUB_LIMIT_AI_TEXT` / `HUB_LIMIT_AI_IMAGE` / `HUB_LIMIT_AI_TOKENS` | 50 / 10 / 300000 | hub-ai 每用户每天生文次数 / 生图张数 / Token |
| `HUB_LIMIT_CLIENT_CALLS` / `HUB_LIMIT_CLIENT_TOKENS` / `HUB_LIMIT_CLIENT_IMAGES` | 300 / 1000000 / 30 | 小程序端直接调用 AI 的每日提示线（只提示） |
| `HUB_LIMIT_BURST_PER_MINUTE` / `HUB_LIMIT_AI_BURST_PER_MINUTE` / `HUB_LIMIT_AI_CONCURRENT` | 30 / 6 / 2 | 单实例内每用户每分钟次数、AI 并发 |
| `HUB_ALLOWED_SOURCES` | `wx_client,wx_devtools,wx_localdebug` | 只能收窄 |
| `HUB_AI_CONTENT_CHECK` | 未设置 | 设为 `1` 开启内容安全检查（还需声明权限） |

超出允许范围的值会被忽略，用默认值。小程序端没有新增配置项：开关在页面上，函数名固定为 `hub-sync`、`hub-usage`、`hub-ai`。

## 13. 取舍与已知限制

- **云函数 V2 不适配**：新建环境逐步使用云函数 V2，按实例运行时长计费（不足 1 分钟按 1 分钟），零星调用一次约 1.83 点，比 V1 贵得多；V2 不能用微信开发者工具部署，访问数据库需要 `@cloudbase/node-sdk` 4.x 与 API Key 设置（[云函数 V2 说明](https://docs.cloudbase.net/cloud-function/v2)）。本方案只针对 V1，V2 环境请不要部署（部署文档第 2 步有判断方法）。
- **最后写入者胜**：较旧一方的修改会被丢弃（有提示，没有字段级合并）；依赖设备时钟。
- **小程序端 AI 用量只能提示**：服务端拦不住直连 AI；用量按上报时的日期计（离线很久后再同步，会算到同步那天）。
- **会话只同步最近约 100KB**：更早的消息留在各自设备上。
- **墓碑一直保留**：每条约 200 字节，计入 2000 条上限；用户删除全部云端数据时清空。
- **`hub_meta` 是近似统计**：单条写入失败等极端情况会少计。
- **callFunction 的大小上限未查到**：保守取值，需真实环境验证。
- **生图模型与期次**：官方成长计划页面（核对 2026-12-30）三期（2027-01-01 起）的生图模型列为 `hy-image-v3.5`，二期为 `hy-image-v3.5-preview`；仓库 [docs/COMPLIANCE.md](../../../docs/COMPLIANCE.md) 原来写的是三期两者都可用，收尾时已按官方页面更正，并列为所有者在 2027-01-01 前要核对的事项。小程序端与云函数目前都只用 `hy-image-v3.5-preview`，两边一致；如需调整，`config` 与 `shared/models.js` 一起改（单测会提示不一致）。
- **个人主体**：个人主体小程序只能体验版自用（见模块 README），被陌生人刷量的风险很低；企业主体正式上线前需要更严格的限频与监控。

## 14. 参考资料（核对日期 2026-12-30）

- 小程序成长计划使用指南（云函数以用户身份调用）：https://docs.cloudbase.net/ai/ai-inspire-plan-guide
- 成长计划（期次模型表、额度用完后的规则）：https://docs.cloudbase.net/ai/ai-inspire-plan
- AI 资源包调用来源治理公告：https://docs.cloudbase.net/ai/ai-inspire-plan-usage-governance
- 云函数生图（wx-server-sdk，`@cloudbase/ai >= 2.32.0`）：https://docs.cloudbase.net/ai/image-model/wx-server-sdk
- 云函数 `cloud.ai`：https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/extend/ai/server.html
- `getWXContext`（OPENID、SOURCE 枚举）：https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html
- 数据库安全规则：https://docs.cloudbase.net/database/security-rules ；基础权限：https://docs.cloudbase.net/database/data-permission ；database 与 database_v2：https://docs.cloudbase.net/database/introduce ；索引：https://docs.cloudbase.net/database/data-index
- 云函数访问控制：https://docs.cloudbase.net/cloud-function/security-rules ；基础配置（超时、内存）：https://docs.cloudbase.net/cloud-function/function-configuration/config ；云函数 V2：https://docs.cloudbase.net/cloud-function/v2
- 限频设置：https://docs.cloudbase.net/envconfig/ratelimit/intro
- 计费：见 [resource-estimate.md](resource-estimate.md)
