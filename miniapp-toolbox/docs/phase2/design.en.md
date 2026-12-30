# Phase 2 design: optional cloud sync, user isolation, usage statistics and server-side generation

[简体中文](design.md) | English

Checked on 2026-12-30. Wherever official rules are involved, the official documentation is authoritative. The links are under "References" at the end.

## 1. Goals and non-goals

**Goals**

- One WeChat user sees the same chats, favorites, gallery records, copy drafts and settings on several devices (phone, tablet, WeChat for PC).
- Each user's cloud data is strictly isolated. A user can read and write only their own data.
- AI usage is totaled per user per day, with a daily soft limit and a notice when it is exceeded.
- When server-side generation is needed (batch generation of long copy, or generation whose result must be stored in the database), the cloud function calls AI **as the user**, which meets the Growth Plan source rules.
- Off by default. When off, there are zero cloud calls and zero resource points used. When the cloud is unavailable, the app keeps working locally.
- Deployment, billing and rollback are documented. The repository owner runs them by hand after confirming.

**Non-goals**

- No account system, and no sharing of data across WeChat accounts.
- No real-time collaboration (no `watch()` push). Sync runs when the user opens or leaves the mini program, or taps sync.
- Image files are not synced (only metadata). Storing images in cloud storage is out of scope (§3 only discusses it as an option).
- No HTTP API, no gateway, no reverse proxy, no token forwarding. AI capabilities are not exposed to any caller outside the mini program.
- No enforced limit on direct AI calls from the mini program (the server cannot block them, only warn; see §7).
- Cloud Functions V2 environments are not supported (billing and deployment differ; see §13).

## 2. Architecture

```mermaid
flowchart LR
  subgraph MP["Mini program (the user's device)"]
    Page[Cloud sync page pages/cloud<br/>entry on the settings page]
    Sync[services/cloud-sync.js<br/>switch · sync · backoff · usage reports]
    Core[services/cloud-sync-core.js<br/>snapshot · change detection · write-back · merge]
    Tr[services/cloud-transport.js<br/>real: wx.cloud.callFunction<br/>demo: cloud simulated on the device]
    Store[(device storage)]
    AI1[services/ai.js<br/>wx.cloud.extend.AI]
  end
  subgraph CB[Your own CloudBase environment]
    F1[hub-sync]
    F2[hub-usage]
    F3[hub-ai<br/>createNewInstance user]
    D1[(hub_items)]
    D2[(hub_usage)]
    D3[(hub_meta)]
    M[AI model service]
  end
  Page --> Sync --> Core --> Store
  Sync --> Tr
  Tr -- callFunction --> F1 & F2 & F3
  F1 --> D1 & D2 & D3
  F2 --> D2
  F3 --> D2
  F3 -- as the user --> M
  AI1 -- default chat / image generation, not through cloud functions --> M
```

In words: the mini program pages talk only to `services/cloud-sync.js`. It uses the pure functions in `cloud-sync-core.js` to compare the data on the device with the last sync state, and calls the three cloud functions through `cloud-transport.js`. The cloud functions are the only way to reach the three collections (the collections' security rules forbid direct client access). Default AI chat and image generation still go through `wx.cloud.extend.AI` in the mini program. They do not pass through cloud functions and use no cloud function resource points.

| Component | File | Responsibility |
|---|---|---|
| Cloud sync page | `pages/cloud/index.*`, `pages/cloud/logic.js` | Explanation, switch, "Sync now", status, conflicts, usage, export / delete, diagnostics |
| Settings page entry | `pages/settings/index.*` | The "Cloud sync (beta)" card shows whether sync is on; tap it to open the page |
| Sync service | `services/cloud-sync.js` | Reading, writing and migrating the state, the sync flow, backoff, usage reports, export / delete, diagnostics |
| Pure sync logic | `services/cloud-sync-core.js` | Normalization, fingerprints, snapshots, change detection, batching, writing back to the device, merging, backoff calculation |
| Call channel | `services/cloud-transport.js` | Real mode calls the cloud functions; demo mode simulates the cloud on the device |
| Automatic sync | `onShow` / `onHide` in `app.js` | When sync is on, it runs automatically on returning to the mini program (at least 15 minutes since the last sync) or on leaving it (at least 2 minutes) |
| Cloud functions | `cloudfunctions/hub-sync`, `hub-usage`, `hub-ai` | The `index.js` entry only does dependency injection; the logic is in `sync.js`, `usage.js` and `ai.js` |
| Shared modules | `scripts/cloud-shared/` → each function's `shared/` | Error codes, identity, validation, day boundaries, limits, atomic counters, logging, model allow-list |
| Security rules | `cloudfunctions/database-rules/` | `{"read": false, "write": false}` for all three collections |

## 3. What syncs and what does not

| Data | What syncs | Notes |
|---|---|---|
| Chats | Title, model, prompt preset, update time, total message count; **the latest ~100KB of messages** (`windowStart` records where the window starts) | Older messages stay on each device. On write-back, local messages older than the window are kept (§5.6), so no history is lost because another device only has the window |
| Favorites | Type, title, content (≤ 20,000 characters), time, extra info ≤ 2KB | When two devices favorited the same text, it is not written twice |
| Gallery | **Metadata only**: prompt, size, width and height, time | Local file paths differ per device and remote image URLs expire after 12 hours, so neither is uploaded. Images from other devices show as "missing file" on this device, and their prompts can be reused to generate again |
| Copy drafts | What was filled in for each Copy Studio template (`draft:copy:*`) | The chat input draft is not synced |
| Settings | All settings except the theme and internal flags (default model, number of turns, temperature, prompt preset, custom prompts, UI language and so on) | The theme stays with the device; settings fields added in new versions are included automatically |
| Usage | Not a sync item. During sync, the **increment** of the mini program's AI usage is reported to `hub-usage` per day | See §7 |

**Not synced**: image files, recent items, the chat input draft, demo data (sample chats and images with `demo: true`, except in the on-device simulation of demo mode), raw local usage records, and cloud sync's own state.

**Optional approach for gallery images (not implemented)**: after generation, a cloud function downloads the image and uploads it to cloud storage, and the item stores only the `fileID`. The benefit is that images show on other devices too. The costs are storage capacity (3.94 points / GB / day), CDN traffic for every download (210 points / GB), upload write requests, and a larger privacy surface (the images are in the cloud). 100 images of 1MB are about 0.1GB. Storage costs about 12 points a month, but each device viewing them once costs about 21 points of traffic. Not done by default. Evaluate it as a next feature if needed.

## 4. Data model

Three collections. Only the cloud functions can read or write them (§6.3).

### 4.1 `hub_items`: sync items

| Field | Type | Notes |
|---|---|---|
| `_id` | string | `i_` + the first 40 characters of SHA-256(OPENID + kind + key). Derived from the OPENID that the server obtains, so a client cannot point at another user's document |
| `_openid` | string | Owner, from `getWXContext().OPENID` |
| `kind` | string | `session` / `fav` / `gallery` / `draft` / `settings` |
| `key` | string | Local ID (`s_…`, `f_…`, `g_…`, `copy:<template>`, `settings`); the format is validated per kind |
| `body` | string | The data as JSON text (an empty string for a tombstone). Stored as a string so the size is easy to compute, and so that merging of nested fields and `$` or `.` in field names cannot affect it |
| `size` | number | UTF-8 byte length of `body` |
| `deleted` | boolean | Tombstone (deletion record) |
| `version` | number | Server version number, +1 on every write |
| `updatedAt` | number | The client's change time (ms), used for last-writer-wins on conflicts; values more than 5 minutes ahead of server time are clamped |
| `serverAt` | number | Server write time (ms), the cursor for incremental pulls |
| `device` | string | ID of the writing device (randomly generated, no personal information), compared on ties |
| `createdAt`, `schema` | number | Creation time, schema version (1) |

Index: `_openid` ascending + `serverAt` ascending (pulls, export).

### 4.2 `hub_usage`: one document per user per day

`_id` = `u_` + user digest + `_` + Beijing date (`YYYYMMDD`). Fields: `client.*` (calls, tokens, images and estimated calls of direct AI calls from the mini program), `server.*` (hub-ai text generations, images and tokens), `models.<model key>.*` (split by model; dots in model IDs become underscores), `sync.*` (sync calls, written items and written bytes for the day, used as the daily quota), `usage.reports` (reports that day), `reports` (the last 50 report IDs, for idempotency). Index: `_openid` ascending + `day` descending.

### 4.3 `hub_meta`: one document per user

`_id` = `m_` + user digest. Fields: `bytes` (total bytes of cloud items), `items` (item count, tombstones included), `live` (items not deleted), `kinds.*` (count per kind), `lastPushAt`. Maintained with atomic increments and used for the cloud space limit and the "My cloud data" display. The numbers are approximate (in rare cases, a failed single write can leave them undercounted).

### 4.4 Controlling document size

| Limit | Value | Where |
|---|---|---|
| Single item | 128KB (the client pre-checks at 120KB) | `hub-sync` `SIZE.itemBytes` |
| Chat message window | About 100KB (a single message ≤ 20,000 characters) | `cloud-sync-core` `SESSION_WINDOW_BYTES` |
| Single push | ≤ 50 items, ≤ 256KB (the client batches at 240KB) | `SIZE.batchItems`, `SIZE.batchBytes` |
| Single pull page | ≤ 100 items, ≈ 512KB | `SIZE.pageItems`, `SIZE.pageBytes` |
| Cloud space per user | 10MB, 2000 items (tombstones included) | Environment variables `HUB_LIMIT_USER_BYTES`, `HUB_LIMIT_USER_ITEMS` |

We did not find the request and response size limits of `wx.cloud.callFunction` in the official documentation (checked on 2026-12-30). The values above are conservative assumptions and must be verified in a real environment ([test-plan.en.md](test-plan.en.md) R-07).

## 5. Sync protocol

### 5.1 The order of one sync

1. **Pull**: page through from the last cursor (≤ 100 items per page, at most 50 pages) and write each item back to the device (§5.4).
2. **Push**: recompute the local snapshot, compare it with the sync state to find the changes, and push them in batches (§5.3).
3. **Report usage**: report the increment of the mini program's AI usage over the baseline to `hub-usage` (§7).
4. Save the sync state; on failure, back off as in §5.8. The state is saved to storage after every pushed batch, so a failure midway does not lose the finished part.

Pull before push: the device sees the latest cloud state first, so most conflicts are resolved on the device by the rules, and pushes rarely conflict.

### 5.2 Incremental cursor

- The cursor is `(serverAt, _id)`. The pull condition is `serverAt > t or (serverAt = t and _id > id)`, paged in ascending `serverAt, _id` order, so items written in the same millisecond are neither repeated nor missed (covered by unit tests).
- After a full pull, the saved cursor moves back 10 seconds (`{ t: last serverAt − 10000, id: '' }`). Clocks on different cloud function instances differ slightly. When one instance takes the time and then commits, its write can become visible later than a write from another instance. The rewind window covers this case. Items fetched again are skipped by version number (idempotent).

### 5.3 Change detection and the "offline queue"

- Each syncable item on the device is first normalized (only allowed fields, serialized after sorting), and a 64-bit fingerprint is computed.
- The sync state records `{h: fingerprint, v: cloud version, u: change time, d: is tombstone}` for each item.
- To upload = items whose fingerprint changed + items that are gone from the device but still alive in the sync state (deletions).
- **How the offline queue works**: there is no separate operation log. The queue is recomputed every time from "device data vs. sync state". Benefits: no change on the device is missed, however it was made (including old code paths, importing a backup, clearing all data); losing the network, killing the process or failing halfway through a write never loses or duplicates anything; `utils/storage.js` needs no changes. Cost: every sync reads the device data once (the messages of 50 chats are a few hundred KB, read locally, no resource points). Usage reports are the only thing queued explicitly: a report with a `reportId` is saved to storage first and then sent, and retries use the same ID.
- The time each change was first detected is recorded in `dirty`. Data without its own timestamp (renames, settings, drafts) uses it as the change time.

### 5.4 Writing back to the device

| Kind | Rule |
|---|---|
| Chat | Metadata is overwritten; messages are merged by window (§5.6); when the device already has 50 chats, the item is skipped and counted |
| Favorite | Overwritten by ID; skipped when the device already has a favorite with the same content and a different ID (no duplicates) |
| Gallery | Already on the device: only the metadata is updated and the file path is kept. Not on the device: a "missing file" placeholder is added. Tombstone: the image file saved on the device is deleted too |
| Draft | `setDraft`; deleted on a tombstone |
| Settings | Only allowed fields are merged (not the theme); when the language changes, the pages are told to refresh |

Items that fail to write back (device full, invalid data, storage write failed) are not recorded in the sync state. So they are never mistaken for "deleted on this device" and then deleted from the cloud.

### 5.5 Conflicts: version number + last writer wins + notice

- Each pushed item carries `baseVersion` (the cloud version this device saw last). The server:
  - not in the cloud → create it (version 1);
  - cloud version == `baseVersion` → normal update, version +1;
  - not equal (another device changed it) → compare `updatedAt`, and the newer one wins; on a tie, compare device IDs (every device reaches the same result);
  - content identical to the cloud → confirm directly without writing to the database (retries, or two devices making the same change).
- Writes use "`where version = the version read`, then update" as compare-and-swap. If 0 documents are updated, the item was changed concurrently in the meantime, so the server reads it again and decides again (a unit test simulates this race).
- Results: `ok`, `conflict-win` (this device overwrote an older change in the cloud), `conflict-lose` (the cloud version is returned and the client adopts it), `retry` (push again later).
- During a pull, if the device also has an unuploaded change to the same item, the change times are compared the same way. If the device's change is newer, the device keeps it and records the cloud version number, so the next push does not conflict.
- Every conflict is shown under "Recent conflicts", for example: Chat "Weekly report": a newer change from another device was kept (at most 20 are kept, on the device only).
- Limits: last writer wins discards the change of the older side (no field-level merge). Change times come from device clocks, so a wrong clock affects the outcome (anything more than 5 minutes ahead is clamped). Chat messages are merged by window to keep this loss as small as possible.

### 5.6 Merging the chat message window

A chat uploads only the latest ~100KB of messages and records the window start `windowStart`. On write-back, older local messages with `ts < windowStart` are kept, the cloud wins inside the window, and the latest 200 messages are kept after merging (the device limit). So a long chat on the phone is not truncated because another device has only the window, and deletions and regenerations inside the window still sync.

### 5.7 Tombstone deletion and protection against mass deletion

- A deletion syncs as a tombstone (`deleted: true`, `body` emptied). Other devices delete their local data when they pull it (for the gallery, the file too). Tombstones are small (about 200 bytes) and stay in the cloud, so a device that was offline for a long time still receives the deletion when it comes back. "Delete my cloud data" clears them too.
- **When one sync would propagate 10 or more deletions, it pauses first** (so that a mistake such as clearing all favorites does not spread to every device). The page says "N items were deleted on this device", and the user chooses "Sync deletes" (with a second confirmation) or "Restore" (restore from the cloud: forget the sync records of these items, pull again from the start, and download whatever the device is missing).

### 5.8 Failures, retries and backoff

| Situation | Handling |
|---|---|
| Retryable (no network, timeout, cloud function busy, database temporarily unavailable) | After the nth failure, wait 30 seconds × 2^(n−1), at most 30 minutes, with ±20% jitter. Automatic sync is skipped meanwhile; manual sync is not limited |
| Daily quota used up | Paused until 00:00 Beijing time the next day |
| Not retryable (not deployed, CloudBase not initialized, space full, source not accepted) | Automatic sync pauses and the page shows the reason; it resumes after a successful manual sync |
| Some items return `retry` | They stay in the upload list and are pushed next time |
| Several triggers at once | Only one sync runs at a time, and repeated calls get the same result; the page button also blocks repeated taps |

### 5.9 First enable and re-enable

- On the first enable, the baseline of local usage is recorded. **Usage from before sync was turned on is not reported.**
- When the device's settings are exactly the defaults, the first sync records their change time as 1. A new device's default settings never overwrite custom settings from other devices (covered by unit tests).
- Importing a backup or clearing all data clears the sync state: cloud sync goes back to off, and the "My cloud data" card is hidden too. The first sync after turning it on again merges with the cloud as in §5.5 (to delete the cloud data, turn sync on once to see the delete button).
- A pull records its progress after every page. After a failure midway, the next sync continues from that point instead of pulling everything again.
- After "Delete my cloud data" succeeds, the sync state is cleared and sync is turned off. Turning it on again uploads all device data once.

## 6. User isolation

### 6.1 Source of identity

- Only `cloud.getWXContext().OPENID` is used ([official docs](https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html)). `openid`, `_openid`, `userId` and `userInfo` in `event` are never read (unit tests forge these fields, and the call is still handled as the real caller).
- `OPENID` must be 6 to 64 letters, digits, underscores or hyphens; otherwise the result is `E_NO_USER`.
- The call source `SOURCE` must **equal, as a whole string,** one of `wx_client` (mini program), `wx_devtools` (WeChat DevTools) or `wx_localdebug` (local debugging). `wx_http` (HTTP API), `wx_trigger`, `scf` (the chain `wx_client,scf` when one cloud function calls another) and all others are rejected (`E_SOURCE_DENIED`). The environment variable `HUB_ALLOWED_SOURCES` can narrow the list further (for example, keep only `wx_client` after launch), but cannot widen it.
- Cross-account calls with `FROM_APPID` / `FROM_OPENID` (environment sharing) are rejected (`E_CROSS_ACCOUNT`).

### 6.2 Every read and write filters by `_openid`

- Every query, update and delete has an `_openid: OPENID` condition. Writes set `_openid` explicitly (the server SDK does not fill it in).
- Document IDs are derived from the OPENID (§4), so the same key is a different document for each user. IDs never contain the OPENID itself.
- Export and delete-all also work only by `_openid`.

### 6.3 Database security rules

All three collections use `{"read": false, "write": false}` ([database-rules/](../../cloudfunctions/database-rules/README.md#english)). The client SDK cannot reach any document directly, and cloud functions (administrator permission) are not affected. Reason: validation, quotas and conflict rules are implemented in one place only, the cloud functions, and the client has no path around them. Users also cannot change the quota counters. PostgreSQL environments (`database_v2`) have no security rules; choosing the basic collection permission "No permission" has the same effect.

### 6.4 Cloud functions act only on the current user

The cloud function code has no interface that takes the user as a parameter. `hub-ai` calls AI with an instance that carries the identity of the current caller. The unit tests "用户隔离" (user isolation) in `test/phase2-sync.test.js`, "身份" (identity) in `test/phase2-usage.test.js` and "用户隔离（端到端）" (user isolation, end to end) in `test/phase2-client-sync.test.js` show that B cannot read, change or delete A's data.

## 7. Usage statistics

- **Client records**: the local totals in `services/usage.js` are reused (unchanged). During sync, "current totals − baseline" gives the increment per model, which is sent as one report. The `reportId` is saved to storage before sending.
- **Daily aggregation in the cloud**: `hub-usage` adds atomically with one conditional update (`where _id and reports does not contain this reportId and today's report count is under the limit` → `inc`). When the day's document does not exist, it is created; when concurrent creation hits a duplicate primary key, it retries. So concurrent reports are counted correctly and a repeated report counts only once (covered by unit tests).
- **Day boundary**: Beijing time (UTC+8). After being offline across midnight, a device may still report for yesterday; anything older counts toward today.
- **Daily limits**:
  - Enforced by the server: `hub-sync` calls, written items and written bytes; `hub-ai` text generations, images and tokens. They all use the same atomic "check and add", and return `E_DAILY_LIMIT` when over the limit.
  - Warning only: calls, tokens and images of direct AI calls from the mini program (`HUB_LIMIT_CLIENT_*`). The server cannot stop the client from calling AI directly. It only returns an over-limit flag in reports and in "My cloud usage", and the page says "Today's usage is over the soft limit". To enforce the limit, route the requests through `hub-ai` instead.
- **Viewing**: "My cloud usage" on the cloud sync page shows three progress bars for today and the last 7 days. The numbers are estimates; the CloudBase console is authoritative.

## 8. Server-side generation (hub-ai, optional)

- Calling as the user: for every request, the function creates `cloud.createNewInstance({ env: cloud.DYNAMIC_CURRENT_ENV, user: { event, context } })` and uses its `ai()` (`createModel('cloudbase').generateText` / `createImageModel('cloudbase').generateImage`). The original `event` and `context` are passed in unchanged. `cloud.ai()` without the user parameter runs as administrator and does not count as a mini program source ([Growth Plan usage guide](https://docs.cloudbase.net/ai/ai-inspire-plan-guide)), so the code never uses it.
- Dependencies: `wx-server-sdk ^4.0.3` (officially, the user parameter works only from 4.0.3-beta.2; on npm, 4.0.3 is already a stable release and depends on `@cloudbase/node-sdk 3.19.1`). `@cloudbase/ai ^2.32.0` is declared explicitly (officially, calling hy-image-v3.5-preview needs `@cloudbase/ai >= 2.32.0`; node-sdk 3.19.1 depends on `^2.23.0`, which currently resolves to 2.32.0, but declaring it explicitly is safer).
- Allow-list and dates: the model data is copied from the mini program's `config/models.js` into the cloud functions (`shared/models.js`). A unit test compares them item by item and compares "can it be called" and "replacement model" at 9 points in time. A model outside the period in which the quota covers it is rejected, and a suggested replacement model is returned. Image generation allows only `hy-image-v3.5-preview` and 5 sizes (same as the mini program).
- Order: validation → allow-list and dates → optional content security check → atomically reserve today's quota → call as the user → record usage. On failure, the quota is refunded. A single input estimated at more than 32k tokens is rejected (officially, 50k triggers risk control).
- No streaming; the result comes back in one piece. Timeouts: 60 seconds for text, 150 seconds for images (the timeout in `cloud.init` is also raised to 150 seconds); the cloud function timeout is set to 160 seconds. Each user can have at most 2 AI requests at a time and 6 per minute (within one instance).
- Error codes: concurrency / 429 → `E_AI_BUSY`; quota → `E_AI_QUOTA`; `INVALID_PARAM` (officially returned when the user parameter is given but the user identity cannot be obtained; it never falls back to administrator) → `E_AI_IDENTITY`; timeout → `E_TIMEOUT`; content moderation → `E_CONTENT_RISK`.
- Mini program side: for now it is called only from "Diagnostics → Test cloud generation" on the cloud sync page (`cloudSync.testAi`). Default chat, copywriting and image generation never go through it.

## 9. Security boundaries

| Aspect | Approach |
|---|---|
| No HTTP access | All three functions are ordinary (event-triggered) cloud functions with no triggers in `config.json`. The deployment guide requires confirming that there is no HTTP access service or HTTP gateway route. Even if a function is called through the HTTP API, `SOURCE=wx_http` is rejected |
| Input validation | Every action validates each field's type, length, range and format. Data must be plain JSON (NaN, Date, functions and too-deep nesting are rejected). Unknown actions are rejected; unknown top-level fields are ignored (WeChat injects fields such as `userInfo`) |
| Size and rate | The size limits in §4.4; a daily quota per user (persisted, accurate across instances); a per-user burst limit per minute within one instance; optionally, "per-client rate limiting" configured in the console (UserID, [rate limit settings](https://docs.cloudbase.net/envconfig/ratelimit/intro)) |
| Errors leak no internals | A response contains only an error code, whether it is retryable, one fixed English phrase and structured details from an allow-list (field name, limit). Exception messages, database errors and stack traces are never returned (asserted by unit tests) |
| Logs record no user content | One JSON line per call: function name, action, error code, item count, duration and an 8-character user digest. No raw OPENID and no content (asserted by unit tests) |
| Content security (optional) | After you set the environment variable `HUB_AI_CONTENT_CHECK=1` for `hub-ai` and declare the `security.msgSecCheck` permission in `config.json`, text gets a security check before generation. When the check API is unavailable, the request is rejected rather than let through |
| Least privilege | The collections forbid direct client access; the cloud functions request no open API permissions by default; no keys are needed (`DYNAMIC_CURRENT_ENV` + `getWXContext`) |
| Deletion protection | Delete-all requires `confirm: 'DELETE_ALL'`, and the page asks twice; mass deletions pause first |

## 10. Privacy

- Before sync is turned on, a dialog explains (consistent with the "Privacy" section of the page): what is uploaded (the latest ~100KB of messages per chat, favorites, gallery prompts and sizes, copy drafts, settings, daily usage totals), what is not uploaded (image files, recent items, the input draft, demo data, any keys), where it is stored (this mini program's own CloudBase environment, isolated by OPENID; **environment administrators can see it in the console**), and how to turn it off, export or delete.
- Users can turn it off at any time. After that, "My cloud data" can still export and delete (it calls a cloud function once, only when tapped).
- Export: pages through all sync items and the daily usage records; copy the JSON, or write a file and share it.
- Delete: after two confirmations, all of the user's own documents in `hub_items`, `hub_usage` and `hub_meta` are deleted and cloud sync is turned off. Data on the device is not touched.
- Before launch: update the "User Privacy Protection Guidelines" in the mini program admin console to say that user-generated content is stored in the cloud (the official requirements are authoritative; see [docs/COMPLIANCE.en.md](../../../docs/COMPLIANCE.en.md)).

## 11. Failures and degradation

- When the cloud is unavailable (not deployed, no network, over the limit, quota used up), chat, image generation, copywriting, tools and backup on the device all work as usual. They just do not sync.
- In demo mode (no environment ID configured), sync targets a cloud simulated on the device. The whole interface and flow work, and no requests are sent. Real mode and demo mode keep separate sync states.
- When the local sync state turns out to be corrupt, the original value is saved aside to `cloud:corrupt`, and sync starts again from off with a notice.
- When device storage is full and the sync state cannot be saved, the page says so, and the next sync compares again (idempotent, so nothing is written to the cloud twice).

## 12. Configuration

The cloud functions' limits are adjusted with **cloud function environment variables**, with no code changes (`scripts/cloud-shared/limits.js`):

| Environment variable | Default | Meaning |
|---|---|---|
| `HUB_LIMIT_SYNC_CALLS` | 200 | hub-sync calls per user per day |
| `HUB_LIMIT_SYNC_WRITES` | 1500 | Written items per user per day |
| `HUB_LIMIT_SYNC_BYTES` | 8388608 (8MB) | Written bytes per user per day |
| `HUB_LIMIT_USER_BYTES` | 10485760 (10MB) | Maximum cloud bytes per user |
| `HUB_LIMIT_USER_ITEMS` | 2000 | Maximum cloud items per user (tombstones included) |
| `HUB_LIMIT_USAGE_REPORTS` | 100 | Usage reports per user per day |
| `HUB_LIMIT_AI_TEXT` / `HUB_LIMIT_AI_IMAGE` / `HUB_LIMIT_AI_TOKENS` | 50 / 10 / 300000 | hub-ai text generations / images / tokens per user per day |
| `HUB_LIMIT_CLIENT_CALLS` / `HUB_LIMIT_CLIENT_TOKENS` / `HUB_LIMIT_CLIENT_IMAGES` | 300 / 1000000 / 30 | Daily soft limits for direct AI calls from the mini program (warning only) |
| `HUB_LIMIT_BURST_PER_MINUTE` / `HUB_LIMIT_AI_BURST_PER_MINUTE` / `HUB_LIMIT_AI_CONCURRENT` | 30 / 6 / 2 | Per user within one instance: calls per minute, AI calls per minute, concurrent AI requests |
| `HUB_ALLOWED_SOURCES` | `wx_client,wx_devtools,wx_localdebug` | Can only be narrowed |
| `HUB_AI_CONTENT_CHECK` | Not set | Set to `1` to turn on the content security check (the permission must also be declared) |

Values outside the allowed range are ignored, and the default is used. The mini program has no new configuration items: the switch is on the page, and the function names are fixed as `hub-sync`, `hub-usage` and `hub-ai`.

## 13. Trade-offs and known limits

- **Cloud Functions V2 is not supported**: new environments are gradually moving to Cloud Functions V2, which bills by instance run time (less than 1 minute counts as 1 minute). One occasional call costs about 1.83 points, much more than on V1. V2 cannot be deployed with WeChat DevTools, and database access needs `@cloudbase/node-sdk` 4.x and API Key settings ([Cloud Functions V2](https://docs.cloudbase.net/cloud-function/v2)). This design targets V1 only. Do not deploy it to a V2 environment (step 2 of the deployment guide shows how to tell).
- **Last writer wins**: the change of the older side is discarded (with a notice, without field-level merging). It depends on device clocks.
- **AI usage from the mini program can only be warned about**: the server cannot block direct AI calls. Usage counts toward the date of the report (after a long time offline, it counts toward the day of the sync).
- **Chats sync only the latest ~100KB**: older messages stay on each device.
- **Tombstones are kept indefinitely**: about 200 bytes each, and they count toward the 2000-item limit. They are cleared when the user deletes all cloud data.
- **`hub_meta` is an approximate count**: rare cases such as a failed single write can undercount.
- **The size limits of callFunction were not found**: the values are conservative and must be verified in a real environment.
- **Image model and Growth Plan phases**: the official Growth Plan page (checked on 2026-12-30) lists `hy-image-v3.5` as the image model for phase 3 (from 2027-01-01) and `hy-image-v3.5-preview` for phase 2. The repository's [docs/COMPLIANCE.en.md](../../../docs/COMPLIANCE.en.md) used to say that both are available in phase 3; the wrap-up corrected it to match the official page and listed it as an item for the owner to check before 2027-01-01. The mini program and the cloud functions currently both use only `hy-image-v3.5-preview`, so the two sides agree. To change this, edit `config` and `shared/models.js` together (a unit test reports any mismatch).
- **Individual entities**: a mini program registered to an individual can only be used as a trial version by its own members (see the module README), so the risk of strangers driving up usage is very low. A mini program registered to an organization needs stricter rate limiting and monitoring before it goes live.

## 14. References (checked on 2026-12-30)

- Mini Program Growth Plan usage guide (cloud functions calling as the user): https://docs.cloudbase.net/ai/ai-inspire-plan-guide
- Growth Plan (model table per phase, rules after the quota runs out): https://docs.cloudbase.net/ai/ai-inspire-plan
- Announcement on governing the call sources of the AI resource pack: https://docs.cloudbase.net/ai/ai-inspire-plan-usage-governance
- Image generation in cloud functions (wx-server-sdk, `@cloudbase/ai >= 2.32.0`): https://docs.cloudbase.net/ai/image-model/wx-server-sdk
- `cloud.ai` in cloud functions: https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/extend/ai/server.html
- `getWXContext` (OPENID, SOURCE values): https://developers.weixin.qq.com/miniprogram/dev/wxcloudservice/wxcloud/reference-sdk-api/utils/Cloud.getWXContext.html
- Database security rules: https://docs.cloudbase.net/database/security-rules, basic permissions: https://docs.cloudbase.net/database/data-permission, database and database_v2: https://docs.cloudbase.net/database/introduce, indexes: https://docs.cloudbase.net/database/data-index
- Cloud function access control: https://docs.cloudbase.net/cloud-function/security-rules, basic configuration (timeout, memory): https://docs.cloudbase.net/cloud-function/function-configuration/config, Cloud Functions V2: https://docs.cloudbase.net/cloud-function/v2
- Rate limit settings: https://docs.cloudbase.net/envconfig/ratelimit/intro
- Billing: see [resource-estimate.en.md](resource-estimate.en.md)
