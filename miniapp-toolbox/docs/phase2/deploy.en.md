# Phase 2 deployment steps (documentation only, do not run automatically)

[简体中文](deploy.md) | English

> ## ⚠️ To be run by hand only after the repository owner confirms
>
> The steps below create collections and deploy cloud functions in your CloudBase environment, and after deployment every use consumes resource points. During the development of this repository, **these steps were never run in any real environment** (nothing was deployed, and no Tencent Cloud or WeChat account was logged in). So the location of each screen and the name of each button may differ from what you see; the official console is authoritative. Before you start, read all of [resource-estimate.en.md](resource-estimate.en.md) and the cost checklist in section 12 of this guide.

Checked on 2026-12-30.

Labels in the CloudBase console and WeChat DevTools are translated. Where it helps you find them in the Chinese interface, the original Chinese label follows in parentheses.

## 1. Prerequisites

| Requirement | Notes |
|---|---|
| Your own mini program AppID | CloudBase cannot be used in tourist mode (`touristappid`) |
| An activated CloudBase environment | The personal plan or above is recommended. On the free trial plan, the cloud function timeout is fixed at 3 seconds, so `hub-ai` is practically unusable; sync works, but there are only 3,000 points a month |
| WeChat DevTools | The stable build is enough. It is used to upload the cloud functions and the trial version |
| The mini program already runs in real mode | Configure `config.js` and the AppID in `project.config.json` as described in the module README, [Quick start → Step 3: configure real AI calls](../../README.en.md#step-3-configure-real-ai-calls) |
| Time | About 30–60 minutes for the first deployment plus verification |

This design needs only the items above. It needs no keys, no API Key and no extra paid services.

## 2. Check the environment type first (do not deploy if it does not match)

1. **Cloud function version**: in the CloudBase console, go to Cloud functions → New cloud function (云函数 → 新建云函数) and look at "Configuration → Environment configuration" (配置信息 → 环境配置). If it shows "Memory" (内存配置), it is Cloud Functions V1 (you can deploy). If it shows "Instance spec" (实例规格, such as 0.5 core 1 GB), it is Cloud Functions V2 (**do not deploy**: V2 bills by instance run time, about 1.83 points per occasional call, and WeChat DevTools cannot deploy to it either; see [Cloud Functions V2](https://docs.cloudbase.net/cloud-function/v2)). Cancel when you are done looking; you do not need to actually create a function.
2. **Database type**: if you can create collections under "Database" (数据库) in the console and the permission settings offer "Custom security rules" (自定义安全规则), it is the original cloud database (`database`). Environments that use PostgreSQL (`database_v2`) have only basic permissions, so use "No permission" (无权限) in step 5 instead ([details](https://docs.cloudbase.net/database/introduce)).
3. **Billing mode**: under "Plan usage" (套餐用量) in the console, confirm that billing is by resource points, and write down the resource points left this month.

## 3. Mini program side

1. Confirm real mode: after compiling, there is no "Demo mode" banner at the top of the page, and "Me → About" shows the environment ID.
2. `project.config.json` already contains `"cloudfunctionRoot": "cloudfunctions/"` (added in this repository). The `cloudfunctions` folder on the left side of WeChat DevTools shows the current environment name. If it shows "No environment selected" (未选择环境), right-click it and choose your environment.
3. `cloudfunctions/database-rules/` is **not a cloud function**. Do not upload it.

## 4. Create the collections and indexes

CloudBase console → Database → New collection (数据库 → 新建集合). Create these one by one (the names must match exactly):

| Collection | Index (Index management → New / 索引管理 → 新建) |
|---|---|
| `hub_items` | Compound index: `_openid` ascending + `serverAt` ascending |
| `hub_usage` | Compound index: `_openid` ascending + `day` descending |
| `hub_meta` | No extra index needed |

Expected result: all three collections are empty. If a collection is missing, the mini program's diagnostics say "Database collections are missing" (error code `E_DB`, reason `collection`).

## 5. Configure the security rules

For each collection, go to Permission settings → Custom security rules (权限设置 → 自定义安全规则) and paste the following (the same as `cloudfunctions/database-rules/*.json`):

```json
{
  "read": false,
  "write": false
}
```

- Meaning: the mini program and the Web cannot read or write directly; cloud functions are not affected ([security rules](https://docs.cloudbase.net/database/security-rules)).
- `database_v2` environments: set the collection permission to "No permission" (无权限).
- Why not "Only the creator can read and write" (仅创建者可读写): see [database-rules/README.md](../../cloudfunctions/database-rules/README.md#english).

## 6. Upload and deploy the cloud functions

In WeChat DevTools, do this for each of the three folders under `cloudfunctions`:

1. Right-click `hub-sync` → **Upload and deploy: install dependencies in the cloud (do not upload node_modules)**, labeled 上传并部署：云端安装依赖（不上传 node_modules） in the Chinese interface.
2. Right-click `hub-usage` → same as above.
3. Right-click `hub-ai` → same as above. `hub-ai` is optional: if you do not need server-side generation, you can skip it (diagnostics then show "Cloud functions are not deployed" for it, which does not affect sync).

About dependencies: `package.json` says `wx-server-sdk: ^4.0.3` (officially, calling AI as the user requires 4.0.3-beta.2 or later; as of the check date, 4.0.3 is a stable release on npm), and `hub-ai` also declares `@cloudbase/ai: ^2.32.0` explicitly (calling `hy-image-v3.5-preview` needs ≥ 2.32.0, [official docs](https://docs.cloudbase.net/ai/image-model/wx-server-sdk)). Installing dependencies in the cloud picks the latest compatible versions within these two ranges.

Expected result: the three functions appear in the "Cloud functions" list in the console, with a normal status.

## 7. Timeout, memory and environment variables

Console → Cloud functions → select the function → Function configuration → Edit (云函数 → 函数配置 → 编辑):

| Function | Timeout | Memory | Notes |
|---|---|---|---|
| `hub-sync` | 10 seconds | 256 MB | Each call does only a few database reads and writes, normally within 1 second |
| `hub-usage` | 5 seconds | 128 MB | |
| `hub-ai` | 160 seconds | 128 MB | Image generation waits up to 150 seconds; with little memory, the time spent waiting for the model also costs less |

`config.json` also sets the same `timeout` and `memorySize`, but whether WeChat DevTools reads these two fields on upload has **not been verified**; what the console shows is authoritative. For ordinary V1 cloud functions, the timeout range is 1–900 seconds and memory is 64–3072 MB ([basic configuration](https://docs.cloudbase.net/cloud-function/function-configuration/config)).

Environment variables (optional, on the same page):

- To adjust limits, set for example `HUB_LIMIT_AI_TEXT=30`. The full list is in [design.en.md §12](design.en.md).
- When verification on the trial version is done and you are ready to let more people use it, you can set `HUB_ALLOWED_SOURCES=wx_client` to accept only calls from the mini program client (calls from WeChat DevTools are then rejected).

## 8. Confirm that HTTP access is off

All three functions should be called only by the mini program through `wx.cloud.callFunction`:

1. Console → Cloud functions: for each function, "Trigger management / HTTP access service" (触发管理 / HTTP 访问服务) has no trigger and no access path.
2. Console → HTTP access service / HTTP gateway (the name in the console is authoritative) has no route pointing to `hub-sync`, `hub-usage` or `hub-ai`.
3. Even if one gets configured by mistake later, the cloud functions reject calls whose `SOURCE` is not the mini program (`E_SOURCE_DENIED`). Do not rely on that, though.

Optional hardening (after changing these, always verify again as in step 9, and revert if anything breaks):

- **Per-client rate limiting**: Console → Environment configuration → Security control → Cloud function rate limiting (环境配置 → 安全管控 → 云函数限频). For the three functions, choose "Client dimension: UserID" (客户端维度：UserID) with a threshold of 1–5 QPS ([rate limit settings](https://docs.cloudbase.net/envconfig/ratelimit/intro)).
- **Per-function permission control**: Console → Cloud functions → Permission control (云函数 → 权限控制). Whether the expressions in the official docs (such as `auth != null`) apply to calls from mini program users has **not been verified**. If unsure, keep the default ([access control](https://docs.cloudbase.net/cloud-function/security-rules)).

## 9. Verify with a test account / trial version

Verify in WeChat DevTools first, then upload a trial version and verify on a real device (only a real device shows the real network and identity behavior). The expected result of each step:

| # | Action | Expected |
|---|---|---|
| 1 | Me → Settings → "Cloud sync (beta)" | The cloud sync page opens with the status "Off", and there are no cloud calls at all (the cloud function call count in the console does not change) |
| 2 | Turn on the switch → confirm | "Cloud sync is on" appears, then "Synced: 0 down, N up" (N = the number of your chats, favorites, gallery items and drafts + 1 for settings) |
| 3 | Diagnostics → Check cloud functions | All three rows show "OK (xx ms)". For reference: `E_NOT_DEPLOYED` means not deployed; "Database collections are missing" means see step 4; `E_SOURCE_DENIED` means the call source is not in the allowed list (if you set `HUB_ALLOWED_SOURCES`, WeChat DevTools is rejected, which is expected); `E_NO_USER` means no OPENID was available (the "Cloud test" (云端测试) in WeChat DevTools carries no user identity, so this is normal there) |
| 4 | Console → Database → `hub_items` | There are documents; `_openid` is your OPENID; `body` is JSON text; `hub_meta` has 1 document, and `hub_usage` has 1 for today |
| 5 | In the Console of the WeChat DevTools debugger, run `wx.cloud.database().collection('hub_items').get()` | A permission error or an empty list (the security rules forbid direct access) |
| 6 | Open the trial version on a second device with the same WeChat account and turn on sync | The data from the first device arrives (gallery items show as missing files, and their prompts can be reused); after a change on either device, the other one receives it on its next sync |
| 7 | Have another trial member turn on sync | They cannot see your data; a second `_openid` appears in the console |
| 8 | On two offline devices, change the title of the same chat, then sync each | The later change wins; "Recent conflicts" on the page shows a notice |
| 9 | Delete 10 or more favorites at once, then sync | "Delete on all devices?" appears; after you choose "Restore", the favorites come back |
| 10 | Chat two or three times → Sync now → My cloud usage → Refresh | Today's call count goes up (the numbers are estimates) |
| 11 | Diagnostics → Test cloud generation (if hub-ai is deployed) | "Cloud reply: cloud generation works"; the Growth Plan tokens under "AI model usage" (AI 模型用量) in the console go up, which shows that the call was made as the user, from the mini program source. `E_AI_IDENTITY` means the dependency version is wrong: check the `wx-server-sdk` version installed in the cloud |
| 12 | My cloud data → Export my cloud data → Copy JSON | The clipboard holds JSON with `"kind":"cloud-export"` that contains your items |
| 13 | My cloud data → Delete my cloud data → confirm twice | A message says the data was deleted and the switch is off; your documents are gone from all three collections in the console, and the data on the device is unchanged |
| 14 | After turning off the switch, send the app to the background and bring it back a few times | The cloud function call count in the console no longer goes up |
| 15 | After a day or two, look at "Plan usage" and "Usage details" (用量明细) in the console | Compare with the estimate in [resource-estimate.en.md](resource-estimate.en.md); if the gap is large, check item by item with the [billing analysis](https://docs.cloudbase.net/logger/billing-usage) |

## 10. Optional: turn on the content security check (hub-ai)

1. Add `"security.msgSecCheck"` to `permissions.openapi` in `cloudfunctions/hub-ai/config.json`, then "Upload and deploy" again (permission settings are cached for about 10 minutes).
2. In the console, add the environment variable `HUB_AI_CONTENT_CHECK=1` to `hub-ai`.
3. Verify: Diagnostics → Test cloud generation still works. When the check API is unavailable, generation is rejected rather than let through (error code `E_INTERNAL`).
4. The official docs are authoritative for this API's parameters and quota (during this check, the official page could not be reached, so the latest parameters were not verified).

## 11. Rollback and shutdown

| Goal | How | Effect |
|---|---|---|
| One user stops using it | The user turns off the switch on the cloud sync page | No more cloud calls; data on the device and in the cloud is kept |
| A user deletes their own cloud data | Cloud sync page → Delete my cloud data | Deletes only this user's data |
| Global pause (data kept) | Delete the three cloud functions in the console | Clients get "Cloud functions are not deployed", pause automatic sync and cause no more call charges; redeploy later to resume |
| Roll back the cloud function code | "Upload and deploy" the previous version of the code again | You can roll back directly as long as the data structure `schema: 1` is unchanged |
| Roll back the mini program | Upload the previous trial version / release | Old versions have no cloud sync entry and never call the cloud |
| Remove completely | Export first (a database export in the console, or let users export their own data), then delete the three cloud functions and the three collections | Cannot be undone |

## 12. Cost checklist

- [ ] The environment is billed by resource points; if you use `hub-ai`, it is on the personal plan or above (not the free trial plan)
- [ ] "Pay-as-you-go overage" (超限按量付费) is **not** turned on (otherwise the excess is billed directly)
- [ ] You can receive resource point balance alerts (the platform alerts by email and in the console when the balance falls below 10%)
- [ ] The cloud functions are V1 (step 2)
- [ ] The three functions have no HTTP access service or gateway route (step 8)
- [ ] Provisioned concurrency is not turned on for these three functions (it causes idle charges)
- [ ] Advanced logging and shipping logs to CLS are not turned on (or you understand how they are billed)
- [ ] Memory and timeout are set as in step 7 (`hub-ai` 128 MB)
- [ ] The daily limits have been adjusted to your number of users (defaults in design.en.md §12)
- [ ] For the first week after deployment, check "Plan usage" once a day and compare it with the estimate
- [ ] When it is no longer needed, pause or remove it as in section 11

## 13. FAQ

**Upload fails with ResourceNotFound.Namespace?** Your environment uses Cloud Functions V2. WeChat DevTools cannot deploy to it, and this design does not support V2 either (step 2).

**Diagnostics show hub-ai as not deployed, but sync works?** That is expected. `hub-ai` is optional; not deploying it does not affect sync or usage.

**Why does the "Cloud test" in WeChat DevTools fail?** The cloud test carries no mini program user identity, so the cloud function gets no OPENID and rejects the call (`E_NO_USER`). Verify through the diagnostics on the cloud sync page in the mini program instead.

**Can a web page or another system call these functions too?** No, and it should not. This project provides no gateway, reverse proxy or token forwarding, and the Growth Plan quota accepts only the mini program as a source.

**What happens when the daily sync count is used up?** Sync pauses for the day and resumes automatically after 00:00 Beijing time the next day; the app keeps working on the device. If needed, raise `HUB_LIMIT_SYNC_CALLS` and estimate the cost again.
