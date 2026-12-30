# 数据库安全规则 / Database security rules

简体中文 | [English](#english)

> **这个文件夹不是云函数，不要在开发者工具里对它点「上传并部署」。** 它只存放三个集合的安全规则，部署时手动复制到云开发控制台。
>
> This folder is **not** a cloud function. Do not deploy it. It only holds the security rules for the three collections; copy them into the CloudBase console by hand.

| 文件 | 集合 | 规则 |
|---|---|---|
| `hub_items.json` | `hub_items`（同步的会话、收藏、画廊元数据、文案草稿、设置） | `{"read": false, "write": false}` |
| `hub_usage.json` | `hub_usage`（每用户每天的用量与配额计数） | `{"read": false, "write": false}` |
| `hub_meta.json` | `hub_meta`（每用户的云端占用统计） | `{"read": false, "write": false}` |

## 为什么选「客户端一律不能直连」

安全规则只约束小程序端 / Web 端 SDK 的直接读写，云函数（服务端 SDK）有管理员权限，不受规则影响（[安全规则说明](https://docs.cloudbase.net/database/security-rules)，核对日期 2026-12-30）。本方案的所有读写都经过 `hub-sync`、`hub-usage`、`hub-ai` 三个云函数，所以把客户端直连全部关掉：

1. **校验只有一处**：条数、大小、频率、每日配额、冲突规则都在云函数里检查。如果允许客户端直连，被改过的客户端可以绕过这些检查直接写库，资源点和数据结构都失去保护。
2. **用户隔离不依赖规则写对**：云函数里每次读写都带 `_openid = getWXContext().OPENID`，文档 ID 也由 OPENID 派生；客户端没有任何直连路径，就不存在「规则写漏一个条件」的风险。
3. **配额文档不能被用户改**：`hub_usage` 里存着每日上限的计数，必须只能由服务端累加。

另一种做法是 `{"read": "doc._openid == auth.openid", "write": "doc._openid == auth.openid"}`（只能读写自己的文档）。它也能隔离用户，但客户端仍能绕过大小与配额检查，所以本方案不采用。

## database 与 database_v2

- 原有的云数据库（`database`，微信云开发环境通常是这种）：在「云开发控制台 → 数据库 → 集合 → 权限设置」切换到「自定义安全规则」，粘贴对应 JSON。
- PostgreSQL 环境里的文档型数据库（`database_v2`）不支持安全规则，只有集合级基础权限：选「无权限」（仅管理端与云函数可读写），效果相同。见 [能力差异](https://docs.cloudbase.net/database/introduce)。

## 建议的索引

| 集合 | 索引 | 用途 |
|---|---|---|
| `hub_items` | `_openid` 升序 + `serverAt` 升序 | 增量拉取、导出 |
| `hub_usage` | `_openid` 升序 + `day` 降序 | 查询我最近 N 天的用量 |
| `hub_meta` | 无需额外索引（按 `_id` 读写） | — |

完整部署步骤见 [docs/phase2/deploy.md](../../docs/phase2/deploy.md)。

## English

> **This folder is not a cloud function. Do not click "Upload and deploy" on it in WeChat DevTools.** It only holds the security rules for the three collections; copy them into the CloudBase console by hand during deployment.

| File | Collection | Rule |
|---|---|---|
| `hub_items.json` | `hub_items` (synced chats, favorites, gallery metadata, copy drafts, settings) | `{"read": false, "write": false}` |
| `hub_usage.json` | `hub_usage` (usage and quota counters per user per day) | `{"read": false, "write": false}` |
| `hub_meta.json` | `hub_meta` (cloud space statistics per user) | `{"read": false, "write": false}` |

### Why "no direct client access at all"

Security rules only restrict direct reads and writes through the mini program / Web SDK. Cloud functions (the server SDK) have administrator permission and are not affected by the rules ([security rules](https://docs.cloudbase.net/database/security-rules), checked on 2026-12-30). In this design, every read and write goes through the three cloud functions `hub-sync`, `hub-usage` and `hub-ai`, so direct client access is turned off completely:

1. **Validation lives in one place**: item counts, sizes, rates, daily quotas and conflict rules are all checked in the cloud functions. If direct client access were allowed, a modified client could bypass these checks and write to the database directly, and neither the resource points nor the data structure would be protected.
2. **User isolation does not depend on writing the rules correctly**: every read and write in the cloud functions carries `_openid = getWXContext().OPENID`, and document IDs are derived from the OPENID too. Without any direct client path, there is no risk of "a rule missing one condition".
3. **Users cannot change the quota documents**: `hub_usage` stores the counters for the daily limits, so only the server may add to them.

Another approach is `{"read": "doc._openid == auth.openid", "write": "doc._openid == auth.openid"}` (users can read and write only their own documents). It also isolates users, but the client could still bypass the size and quota checks, so this design does not use it.

### database and database_v2

- The original cloud database (`database`, which WeChat CloudBase environments usually use): in CloudBase console → Database → collection → Permission settings (数据库 → 集合 → 权限设置), switch to "Custom security rules" (自定义安全规则) and paste the matching JSON.
- The document database in PostgreSQL environments (`database_v2`) does not support security rules and has only basic collection-level permissions: choose "No permission" (无权限; only the admin side and cloud functions can read and write), which has the same effect. See [capability differences](https://docs.cloudbase.net/database/introduce).

### Recommended indexes

| Collection | Index | Purpose |
|---|---|---|
| `hub_items` | `_openid` ascending + `serverAt` ascending | Incremental pulls, export |
| `hub_usage` | `_openid` ascending + `day` descending | Querying my usage for the last N days |
| `hub_meta` | No extra index needed (read and written by `_id`) | — |

The full deployment steps are in [docs/phase2/deploy.en.md](../../docs/phase2/deploy.en.md).
