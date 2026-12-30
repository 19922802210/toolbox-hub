# Phase 2 test plan

[简体中文](test-plan.md) | English

Checked on 2026-12-30.

## 1. How to run

```bash
cd miniapp-toolbox
npm test                                   # all unit tests (including the 99 phase-2 tests); no npm install needed
node --test test/phase2-*.test.js          # phase 2 only
node scripts/check.js                      # 12 static check rules (the new page and the cloud function folders are covered)
node scripts/sync-cloud-shared.js --check  # whether the copies of the shared cloud function modules match the source of truth
node scripts/resource-estimate.js          # resource point estimate table (add --en for the English table)
```

## 2. Unit test coverage

| File | Tests | What is verified |
|---|---|---|
| `test/phase2-sync.test.js` | 15 | hub-sync: ping does not touch the database; identity and source (no OPENID, `wx_http`, `wx_client,scf`, `wx_trigger` and cross-account calls are all rejected, WeChat DevTools is allowed); **user isolation** (B forging `openid` / `_openid` / `userInfo` still cannot read, change or delete A's data, the same key is a different document for different users, IDs do not contain the OPENID); **incremental cursor** (several items in the same millisecond are paged without repeats or gaps, only new changes are returned, the rewind window may return extra items but never misses any, invalid cursors are rejected); **batch limits and oversized data** (51 items, a single item > 128KB, Chinese text counted as UTF-8, a batch > 256KB, duplicate keys, bad kind / bad key, a tombstone with data, NaN, Date, bad device ID, all rejected before writing to the database); **tombstones**; **LWW conflicts** (the older side loses and gets the cloud version back, the newer side wins, identical content is not written, ties are broken by device ID, clocks running ahead are clamped); **compare-and-swap race**; daily quota (per user, resets across midnight Beijing time, deletion is not limited); cloud space limit; burst limit; delete-all requires confirmation; paged export; **errors and logs leak nothing** (database errors come back only as `E_DB`, a notice for a missing collection, no OPENID and no content in logs); database requests per call (the basis of the estimate) |
| `test/phase2-usage.test.js` | 10 | hub-usage: **atomic accumulation** per day and per model, model key conversion; **idempotency** (one reportId counts only once, only 50 are kept); **concurrent reports** (20 requests creating the day's document at the same time are counted correctly); input validation; daily report limit; my usage (last N days, today's totals, over-limit flags, only one's own data); **Beijing-time day boundary**; paged export; database request counts; forged identity has no effect |
| `test/phase2-ai.test.js` | 15 | hub-ai: **calls through an instance with user**, the original event / context passed unchanged, a new instance every time; **model allow-list and dates** (Growth Plan phase 2 / phase 3 / suggested replacement after retirement); daily limits on text generations, tokens and images; **quota refunded on failure** with error codes mapped (429, concurrency, quota, INVALID_PARAM, timeout, model not found, moderation, unknown), and no raw error in the response; real timeouts; estimation when the response has no usage; input validation and the 32k limit (failed validation reserves no quota); both image response shapes, size allow-list, 12-hour URLs, refund on empty results, rejection of non-http URLs; optional content security check (no AI call when the check fails, rejection when the check API is unavailable, no check when it is off by default); concurrency for one user; burst limit; no AI call when the source is rejected |
| `test/phase2-shared.test.js` | 15 | The copies of the shared modules match the source of truth; **the model allow-list matches the mini program's `config/models.js` item by item**, with the same "can it be called" and "replacement model" results at 9 points in time; the same input length rules; environment variable overrides and ranges for the limits, sources can only be narrowed; identity parsing; error response allow-list; day boundary; burst limit; **lazy loading of the entries** (the entries load even though the test environment has no `wx-server-sdk` installed); **the hub-ai entry uses `createNewInstance({ env: DYNAMIC_CURRENT_ENV, user: { event, context } })` and never calls the administrator `cloud.ai()`**; `config.json` has no triggers and no HTTP, timeout and memory are in range, and no open API permissions are requested; `package.json` dependency versions; security rules; the source code contains no environment IDs, key parameters or HTTP server code |
| `test/phase2-client-core.test.js` | 13 | Pure client logic: fingerprints; snapshot fields (no paths for the gallery, no theme in settings, the input draft is not synced, demo data is not synced); the 100KB chat window; change detection (create / update / delete / tombstones not repeated); default settings do not overwrite custom ones; batching; **writing back to the device** (the chat window merge keeps old messages, the gallery keeps local files, duplicate favorites are skipped, nothing is written when the device is full, invalid data is rejected, deletion also removes local files); writing back drafts and settings; conflict decisions, backoff, cursor rewind, the same day boundary as the cloud functions; usage increments (reset, images, unknown models); error code mapping of the real call channel (not deployed, no network, timeout, malformed response); the demo channel |
| `test/phase2-client-sync.test.js` | 15 | **Mini program ↔ real cloud function logic ↔ in-memory database**: off by default means zero calls; two devices sync both ways and converge without repeated uploads; conflicts in both directions and their notices; tombstones (including gallery files); pausing / restoring / confirming mass deletions; end-to-end user isolation; usage reports (nothing before enabling, a retry after a lost response is recorded only once, no call without new usage); backoff on failure and manual sync; pausing and resuming when not deployed, pausing until 00:00 the next day at the daily limit; resuming an interrupted pull where it stopped; only one sync at a time; export and delete; diagnostics and the cloud generation test; demo mode never touches the real channel and keeps a separate state; corrupt state and full storage |
| `test/phase2-page.test.js` | 12 | The cloud sync page and the settings entry (fake wx / fake Page): off by default, enabling needs confirmation, cancel resets; first sync and repeated-tap protection; empty / ready / error states of usage and space; export copies JSON; delete needs two confirmations; turning off needs confirmation and stops automatic sync; diagnostics; restoring after mass deletion; demo mode; switching between Chinese and English; error state and retry when reading fails; the settings entry makes no cloud calls; static checks (button bindings and accessibility labels, no hard-coded Chinese); the estimate numbers on the page match the estimate script |
| `test/phase2-docs.test.js` | 4 | The four documents and their English versions (`*.en.md`) are complete with a language switch line, and the Chinese ones start with an English summary and the check date; the deployment guide starts with a prominent notice that it needs human confirmation, and contains the key steps; **the estimate table matches the estimate script output word for word**; the design document covers the required topics |

In addition, all 453 existing unit tests of the module (template base and toolbox) still pass (including the self-tests of `scripts/check.js`, locale key consistency, and guards such as "only services/ai.js accesses wx.cloud.extend").

## 3. Limits of the simulation

- `test/phase2-fake-db.js` implements, following the official docs, the subset of the database that the code uses (equality and command conditions, dot paths, and / or, array containment checks, `inc` / `set` / `remove` / `push(each, slice)`, field-by-field merging of plain nested objects, errors on duplicate primary keys, `get` returning 100 items by default). But it is **not** a real database: concurrency is interleaving in the JS event loop, not real concurrency across instances, and the atomicity of `where().update()` is assumed.
- The fake AI only verifies how it is called (which instance was used, what was passed); no model is really called. The official docs are authoritative for the real response structure, and the code accepts both image response structures.
- The page tests do not really render WXML / WXSS; they verify only data and events. The appearance has to be checked in WeChat DevTools or the preview tool.

## 4. Items that need a real environment

| ID | Item | How to verify | Expected |
|---|---|---|---|
| R-01 | The three functions deploy, and installing dependencies in the cloud succeeds | deploy.en.md step 6 | Normal status in the list |
| R-02 | The actual values of `getWXContext().SOURCE` | Diagnostics → Check cloud functions; or look in the logs temporarily | `wx_client` for the mini program, `wx_devtools` for WeChat DevTools; if they differ, adjust `HUB_ALLOWED_SOURCES` or the code |
| R-03 | Calling AI as the user works and counts against the Growth Plan quota | Diagnostics → Test cloud generation, then look at "AI model usage" in the console | Growth Plan tokens go up; no `E_AI_IDENTITY` |
| R-04 | The actual version of `wx-server-sdk ^4.0.3` after installing in the cloud, and whether `@cloudbase/ai` is ≥ 2.32.0 | Look at node_modules in the function code in the console, or print the versions temporarily | Meets the requirements |
| R-05 | The real response structure and duration of image generation | Call hub-ai `image` from the mini program (the page has no entry for it yet; in the WeChat DevTools Console you can use `wx.cloud.callFunction({ name: 'hub-ai', data: { action: 'image', prompt: '猫' } })`) | Returns `url`; finishes within 150 seconds |
| R-06 | Atomicity and concurrency of conditional updates | Sync the same item on two devices at the same time; or report concurrently with a script | Counts are correct, nothing is overwritten |
| R-07 | Request / response size limits of callFunction | Push a batch close to 256KB, pull a large page | No "request body too large" error; otherwise lower `SIZE` and the client batch size |
| R-08 | Whether operations beyond the `doc` level are all blocked by the security rules | deploy.en.md step 9 #5 | Direct client access fails |
| R-09 | How many documents one `where().remove()` can delete | Run delete-all when there is a lot of cloud data | The deletion loop deletes everything |
| R-10 | Whether WeChat DevTools reads `timeout` / `memorySize` from `config.json` | Look at the function configuration in the console after uploading | If they did not take effect, set them by hand as in deploy.en.md step 7 |
| R-11 | Actual resource point consumption | Look at "Usage details" a week after deployment | Same order of magnitude as resource-estimate.en.md; whether "mini program API calls" (`小程序 API 调用`), "CloudBase API calls" (`云开发 API 调用`) and "environment outbound traffic" (`环境-出流量`) are metered is decided by the bill |
| R-12 | The `callFunction` timeout on the mini program side (150 seconds for images) | Generate one image | The mini program side does not time out first; if it does, image generation stays on `wx.cloud.extend.AI` in the mini program |
| R-13 | Cold start time and peak memory (whether 128MB is enough for hub-ai) | Console monitoring, logs | No out-of-memory errors; otherwise raise it to 256MB and estimate again |
| R-14 | Switch, dialogs, progress bars and light / dark appearance on a real device | Trial version on a real device | Displayed correctly |
| R-15 | Timing of automatic sync (`App.onShow` / `onHide`) | Switch between foreground and background and watch the call count in the console | When on, sync follows the intervals; when off, no calls |
| R-16 | Content security check (optional) | deploy.en.md step 10 | Content that fails the check is rejected |
| R-17 | Function-level permission control / rate limiting (optional) | deploy.en.md step 8 | Mini program calls still work after the change |
| R-18 | The compound pull condition `_.and([{_openid, …}, _.or([…])])` and `orderBy('_id')` | Write several items in the same millisecond, then pull page by page (after pushing 50 items, pull with `limit: 2`) | No repeats, no gaps |
| R-19 | The array condition `reports: _.neq(id)` and `_.push({ each, slice })` used for usage idempotency | Report the same reportId twice in a row; after 60 reports, check the length of `reports` | The second call returns `duplicate: true`; `reports` keeps only 50. If this is not supported, change to "read, then write" and accept a tiny chance of double counting |
| R-20 | `cloudfunctionRoot` in `project.config.json` and `cloudfunctions` in `packOptions.ignore` | Look at the cloud function folder in WeChat DevTools; after uploading a trial version, check the contents of the code package | The cloud function folder shows up and can be uploaded; the mini program code package contains no cloud function code |

## 5. Regression checklist (after every change)

- [ ] `npm test` passes completely
- [ ] `node scripts/check.js` passes all rules
- [ ] `node scripts/sync-cloud-shared.js --check` reports a match (after editing `scripts/cloud-shared/`, sync first)
- [ ] Changed any phase-2 document: update its English version `*.en.md` too (regenerate the estimate table with `node scripts/resource-estimate.js --en`)
- [ ] Model list changed: change the mini program's `config/models.js` and `scripts/cloud-shared/models.js` together
- [ ] Unit prices or profiles changed: rerun the estimate script, update `ESTIMATE` in `pages/cloud/logic.js` and resource-estimate.md
- [ ] Data structure changed: the `schema` version number, migration, design.md §4
