# 云函数（二期，可选）/ Cloud functions (phase 2, optional)

简体中文 | [English](#english)

> **English summary.** Optional cloud functions for multi-device sync, per-user usage aggregation and server-side AI generation as the current mini program user. They are **not deployed by this project**; follow [docs/phase2/deploy.md](../docs/phase2/deploy.md) after review. Each function is called only from the mini program through `wx.cloud.callFunction` (no HTTP trigger), trusts only `cloud.getWXContext().OPENID`, and needs no keys.

**默认不需要部署。** 小程序不部署这些函数也能完整使用（云同步页面默认关闭）。需要多设备同步时，由仓库所有者按 [docs/phase2/deploy.md](../docs/phase2/deploy.md) 手动部署。设计说明见 [docs/phase2/design.md](../docs/phase2/design.md)，费用估算见 [docs/phase2/resource-estimate.md](../docs/phase2/resource-estimate.md)。

| 目录 | 是什么 | 超时 / 内存 |
|---|---|---|
| `hub-sync/` | 同步：增量拉取、批量推送（冲突处理、墓碑）、占用统计、导出、删除我的全部云端数据 | 10 秒 / 256 MB |
| `hub-usage/` | 用量：按天按模型原子累加、幂等上报、查询我的用量与每日上限 | 5 秒 / 128 MB |
| `hub-ai/` | 可选：以用户身份生文 / 生图（`createNewInstance({ user: { event, context } })`），白名单模型、每日上限 | 160 秒 / 128 MB |
| `database-rules/` | **不是云函数**：三个集合的安全规则 JSON，部署时手动粘贴到控制台 | — |

## 代码结构

- `index.js`：入口，只做依赖注入（数据库、身份、环境变量），懒加载 `wx-server-sdk`。
- `sync.js` / `usage.js` / `ai.js`：纯逻辑，接收注入的 `db`、`getWXContext`、`createUserAI`，Node 里可直接单测。
- `shared/`：共享模块的**复制品**。权威版本在 `../scripts/cloud-shared/`，修改后运行 `node scripts/sync-cloud-shared.js`；单测会检查两边一致。每个函数单独部署，不能引用目录外的文件，所以各放一份。
- `package.json`：`wx-server-sdk: ^4.0.3`；`hub-ai` 另有 `@cloudbase/ai: ^2.32.0`。
- `config.json`：不配置任何触发器（没有 HTTP 触发），不申请开放接口权限。

## 本地测试

```bash
cd miniapp-toolbox
node --test test/phase2-*.test.js   # 不需要安装 wx-server-sdk
```

## 约束（请保持）

- 只接受小程序调用（`SOURCE` 检查），不要为这些函数开启 HTTP 访问服务或网关路由。
- 不要把 AI 能力包装成对外接口；本项目不提供网关、反向代理或 token 转发。
- 身份只用 `getWXContext().OPENID`；所有读写都带 `_openid` 条件。
- 不需要、也不要写入任何密钥或环境 ID（使用 `cloud.DYNAMIC_CURRENT_ENV`）。

## English

**No deployment is needed by default.** The mini program works fully without these functions (the cloud sync page is off by default). When multi-device sync is needed, the repository owner deploys them by hand following [docs/phase2/deploy.en.md](../docs/phase2/deploy.en.md). The design is described in [docs/phase2/design.en.md](../docs/phase2/design.en.md), and the cost estimate is in [docs/phase2/resource-estimate.en.md](../docs/phase2/resource-estimate.en.md).

| Folder | What it is | Timeout / memory |
|---|---|---|
| `hub-sync/` | Sync: incremental pull, batch push (conflict handling, tombstones), space statistics, export, deleting all of my cloud data | 10 seconds / 256 MB |
| `hub-usage/` | Usage: atomic accumulation per day and per model, idempotent reports, querying my usage and the daily limits | 5 seconds / 128 MB |
| `hub-ai/` | Optional: text / image generation as the user (`createNewInstance({ user: { event, context } })`), allow-listed models, daily limits | 160 seconds / 128 MB |
| `database-rules/` | **Not a cloud function**: the security rule JSON for the three collections, pasted into the console by hand during deployment | — |

### Code layout

- `index.js`: the entry. It only does dependency injection (database, identity, environment variables) and loads `wx-server-sdk` lazily.
- `sync.js` / `usage.js` / `ai.js`: pure logic that receives the injected `db`, `getWXContext` and `createUserAI`, so it can be unit tested directly in Node.
- `shared/`: **copies** of the shared modules. The source of truth is in `../scripts/cloud-shared/`; after editing it, run `node scripts/sync-cloud-shared.js`. A unit test checks that both sides match. Each function is deployed on its own and cannot reference files outside its folder, so each one keeps its own copy.
- `package.json`: `wx-server-sdk: ^4.0.3`; `hub-ai` also has `@cloudbase/ai: ^2.32.0`.
- `config.json`: no triggers at all (no HTTP trigger), and no open API permissions requested.

### Local tests

```bash
cd miniapp-toolbox
node --test test/phase2-*.test.js   # no need to install wx-server-sdk
```

### Constraints (please keep them)

- Accept calls only from the mini program (the `SOURCE` check). Do not turn on an HTTP access service or a gateway route for these functions.
- Do not wrap the AI capabilities as an external API. This project provides no gateway, reverse proxy or token forwarding.
- Identity comes only from `getWXContext().OPENID`, and every read and write has an `_openid` condition.
- No keys or environment IDs are needed, so do not write any in (use `cloud.DYNAMIC_CURRENT_ENV`).
