# Phase 2 resource point consumption estimate

[简体中文](resource-estimate.md) | English

Checked on 2026-12-30. **An estimate is not a bill**: the official unit prices are authoritative, and so is the usage shown under "Plan usage" and "Usage details" in the CloudBase console. See §9 for how to recompute.

## 1. Summary of conclusions

| Profile | Cloud function calls / day | Database requests / day | Per user per day (minimum basis) | Per user per day (conservative basis) | Per user per month (conservative basis) | Daily active users the personal plan supports |
|---|---|---|---|---|---|---|
| Light | 5 | 15 | 0.385 | 0.64 | 19.2 | 2083 |
| Medium | 15 | 50 | 1.342 | 2.251 | 67.5 | 592 |
| Heavy | 40 | 157 | 4.058 | 7.161 | 214.8 | 186 |
| Heavy + server-side generation | 63 | 203 | 11.696 | 15.901 | 477 | 83 |

- The "minimum basis" counts only items that the official docs clearly bill per call or by usage: cloud function calls, cloud function resource usage (GBs), database calls, database capacity and AI calls.
- The "conservative basis" also adds items that may be metered too, although the official docs do not say how they are counted per call: each `callFunction` counted as one "mini program API call", each database request inside a cloud function counted once more as a "CloudBase API call", data returned to the mini program counted as "environment outbound traffic", data sent to the AI counted as "cloud function internet outbound traffic", and log traffic. The real value most likely lies between the two.
- "Daily active users the personal plan supports" = 40,000 ÷ 30 ÷ the conservative cost per user per day. For a mixed population, weight by share. For example, 70% light + 25% medium + 5% heavy is about 1.37 points per user per day, or about 970 daily active users.
- **Off by default**: users who have not turned on cloud sync cost 0.
- **Server-side generation is expensive**: every `hub-ai` call waits for the model to generate (estimated at 15 seconds for text and 60 seconds for an image), and that time is billed as cloud function run time. One user with 20 text generations + 3 images a day adds about 8.7 points. Default chat and image generation go through `wx.cloud.extend.AI` in the mini program, not through cloud functions, and **use no cloud function resource points**. So use `hub-ai` only when server-side processing is really needed.

## 2. Official billing rules (what we checked)

### 2.1 Plans and resource points

| Plan | Resource points per month | Price (the purchase page is authoritative) |
|---|---|---|
| Free trial plan | 3,000 | ¥0 (cloud function timeout fixed at 3 seconds and memory fixed at 256MB; resource packs and pay-as-you-go cannot be added) |
| Personal plan | 40,000 | List price ¥39.9 / month, promotional price from ¥19.9 / month |
| Standard plan | 330,000 | ¥199 / month |
| Enterprise plan | 1,500,000 | ¥999 / month |

- Billing basis for resource points: 1000 points ≈ ¥1. Deduction order: plan resource points → resource packs → pay-as-you-go. Usage statistics for each resource are delayed (by no more than 2 days), and points are deducted only after the statistics are complete.
- Sources: [Billing overview for cloud database environments](https://cloud.tencent.com/document/product/876/140498), [Billing overview (PostgreSQL environments)](https://cloud.tencent.com/document/product/876/127357), [Resource point billing FAQ](https://docs.cloudbase.net/quick-start/resource-point), [pricing page](https://tcb.cloud.tencent.com/en/pricing).
- Mini Program Growth Plan: applicants who have no CloudBase environment when they sign up get a personal plan environment valid for 6 months ([Growth Plan](https://docs.cloudbase.net/ai/ai-inspire-plan)).
- The 3-second timeout of the free trial plan makes `hub-ai` practically unusable (generation takes more than ten seconds).

### 2.2 Unit prices used in this design (cloud database environment, Shanghai region)

| Billing item | Unit price | Use in this design | Source |
|---|---|---|---|
| Cloud function calls | 13.3 points / 10,000 calls | Every `callFunction` | 140498 |
| Cloud function resource usage | 0.11108 points / GBs (configured memory × billed duration) | Every run | 140498 |
| Cloud function internet outbound traffic | 800 points / GB | hub-ai requests to the model (conservative basis) | 140498 |
| Document database calls | 200 points / 10,000 calls | Every query / update / create / delete | 140498 |
| Document database capacity | 40 points / GB / day | Sync items, usage, space statistics | 140498 |
| Mini program API calls | 200 points / 10,000 calls | "Calls to CloudBase resources made through the WeChat SDK in a WeChat mini program"; assumes that every `callFunction` counts once (conservative basis) | 140498 |
| CloudBase API calls | 100 points / 10,000 calls | "Made through the CloudBase SDK or HTTP API"; assumes that every database request inside a cloud function also counts once (conservative basis) | 140498 |
| Environment outbound traffic | 800 points / GB | Data the cloud functions return to the mini program (conservative basis); metered from 2026-12-21 | 127357 |
| AI calls | 10 points / 10,000 calls | Every hub-ai generation | 140498 |
| Log traffic / storage | 350 points / GB; 11.5 points / GB / day | About 1.2KB of logs per call (assumption) | 140498 |
| Cloud storage capacity / CDN traffic / read and write requests | 3.94 points / GB / day; 210 points / GB; 10 points / 10,000 each | Not used in this design (gallery images do not go to the cloud, see design.en.md §3) | 140498 |
| Cloud Functions V2 compute | 220 points / CU (less than 1 minute counts as 1 minute) | This design does not support V2 | [Cloud Functions V2](https://docs.cloudbase.net/cloud-function/v2) |

Notes: 140498 = [Billing overview for cloud database environments](https://cloud.tencent.com/document/product/876/140498), 127357 = [Billing overview (PostgreSQL environments)](https://cloud.tencent.com/document/product/876/127357). "Environment outbound traffic" appears only on the PostgreSQL environment page, which says that it "applies to all environments billed by resource points". The page for cloud database environments has no such row, so this estimate counts it on the conservative basis.

### 2.3 AI tokens and image quota are separate from resource points

- The tokens gifted by the Growth Plan (1 billion per phase) and the image quota (100,000 images per phase) form a separate "AI resource pack" and **do not use resource points**. Only three sources consume it: the mini program base library, cloud functions / CloudBase Run called by the mini program (as the user), and the CloudBase console ([governance announcement](https://docs.cloudbase.net/ai/ai-inspire-plan-usage-governance)).
- When the gifted tokens run out, the platform does not charge separately outside the plan. Later calls are deducted from the resource points of the CloudBase plan instead, **provided that the environment has switched to a resource point plan**; otherwise the calls fail ([Growth Plan FAQ](https://docs.cloudbase.net/ai/ai-inspire-plan)). Calls from sources that are not allowed (cloud functions without the user identity, Web, scripts and so on) never consume the gifted quota in the first place. They are deducted from the plan only with "a resource point plan + the model enabled in the console", and fail otherwise.
- When the image quota runs out: CloudBase plans **do not support deducting image generation for now**, and there is no image resource pack (same source).
- So: sync and usage statistics consume only resource points; `hub-ai` consumes both resource points (cloud function run time, database) and the AI resource pack (tokens / images); default AI calls from the mini program consume only the AI resource pack (plus a tiny amount of "AI calls" and the like, which these tables leave out because it is unrelated to phase 2).

## 3. Estimation method

Resource points per user per day = Σ (usage × unit price). The usage comes from:

1. **Calls**: pulls + push batches + usage reports + page views × 2 (one each for usage and space) + hub-ai calls.
2. **Database requests** (from the code paths that the unit tests actually exercise: the "数据库调用次数" (database call count) cases in `test/phase2-sync.test.js` and `test/phase2-usage.test.js`):

   | Action | Database requests |
   |---|---|
   | Pull (with or without new data) | 2 (daily quota 1 + query 1) |
   | Push n items | n + 4 (daily quota 1 + read current state 1 + read space 1 + write space 1 + 1 per item; unchanged items are not written) |
   | Usage report | 2 (3 for the first one of the day) |
   | View usage / space | 1 / 2 |
   | One hub-ai generation | 2 (reserve quota 1 + record usage 1, plus 1 refund on failure) |
   | ping (diagnostics) | 0 |

3. **Cloud function run time** (assumed, not measured): hub-sync 256MB × 0.4 seconds, hub-usage 128MB × 0.3 seconds (both include a share of about 10% cold starts); hub-ai 128MB × 15 seconds for text / 60 seconds for an image.
4. **Traffic**: pulled items (light 0, medium 15 items × 8KB, heavy 60 items × 15KB) + about 1KB per response + about 2KB per text reply; data sent to the AI is about 8KB for text and about 1KB for an image.
5. **Storage**: cloud data per user (light 0.5MB, medium 3MB, heavy 8MB) × 1.5 (extra space for indexes and field names, assumed) × 40 points / GB / day.

### 3.1 User profiles (per daily active user per day)

| Profile | Automatic / manual pulls | Push batches × items per batch | Usage reports | Cloud sync page opens | Items pulled from other devices | Cloud data | hub-ai |
|---|---|---|---|---|---|---|---|
| Light | 3 | 1 × 3 | 1 | 0 | 0 | 0.5MB | None |
| Medium | 8 | 3 × 5 | 2 | 1 | 15 (two devices) | 3MB | None |
| Heavy | 20 | 10 × 6 | 4 | 3 | 60 (two devices) | 8MB | None |
| Heavy + server-side generation | 20 | 10 × 6 | 4 | 3 | 60 | 8MB | 20 text generations + 3 images |

The code limits the number of pulls: returning to the mini program syncs automatically only when more than 15 minutes have passed since the last sync, leaving it syncs only after more than 2 minutes, and failures retry with backoff (design.en.md §5.8).

### 3.2 Breakdown by item (per user per day, resource points)

| Billing item | Light | Medium | Heavy | Heavy + server-side generation |
|---|---|---|---|---|
| Cloud function calls | 0.0067 | 0.02 | 0.0532 | 0.0838 |
| Cloud function resource usage (GBs) | 0.0486 | 0.1458 | 0.3957 | 7.0605 |
| Database calls | 0.3 | 1 | 3.14 | 4.06 |
| Database capacity | 0.0293 | 0.1758 | 0.4688 | 0.4688 |
| AI calls | 0 | 0 | 0 | 0.023 |
| Subtotal: minimum basis | **0.385** | **1.342** | **4.058** | **11.696** |
| Mini program API calls (conservative) | 0.1 | 0.3 | 0.8 | 1.26 |
| CloudBase API calls (conservative) | 0.15 | 0.5 | 1.57 | 2.03 |
| Environment outbound traffic (conservative) | 0.0038 | 0.103 | 0.7172 | 0.7652 |
| Cloud function internet outbound traffic (conservative) | 0 | 0 | 0 | 0.1244 |
| Log traffic (conservative) | 0.002 | 0.006 | 0.016 | 0.0252 |
| Total: conservative basis | **0.64** | **2.251** | **7.161** | **15.901** |

## 4. How many daily active users the personal plan supports

- All light: about 2,080 daily active users (conservative basis), about 3,460 on the minimum basis.
- All medium: about 590; all heavy: about 185; all heavy and all using server-side generation: about 83.
- Free trial plan (3,000 points / month): about 156 light or 44 medium daily active users; `hub-ai` is practically unusable because of the 3-second timeout.
- Note that **storage is billed every day for all users who have ever stored data in the cloud**, not only for daily active users. 1,000 users with 3MB each (about 4.4GB including the extra space) cost about 176 points a day, or about 5,300 points a month, about 13% of the personal plan. The data of inactive users keeps being billed until the users delete it themselves.

## 5. Main cost items

1. **Database requests** (about 75% of the minimum basis for sync): 2 per pull, n + 4 per push.
2. **Cloud function run time** (about 60% of the minimum basis with server-side generation): all time spent waiting for the model is billed.
3. **Storage**: grows with the number of users and the length of chats, and inactive users are billed too.
4. **Outbound traffic**: with several devices, every change is downloaded once by each of the other devices; a chat item is up to about 100KB.

## 6. Optimizations

Already implemented in the code:

| Measure | Implementation |
|---|---|
| Off by default | Zero cloud calls when sync is not on (a unit test asserts 0 database requests) |
| Throttling | Automatic sync only when ≥ 15 minutes have passed since the last sync on returning to the mini program, or ≥ 2 minutes on leaving it; only one sync runs at a time; the page button blocks repeated taps |
| Sync only changes | Fingerprints are compared, so unchanged items are not uploaded; the server does not write when the content is the same |
| Batching | One push writes up to 50 items together (one read of the current state, one write of the space statistics), and the writes run concurrently to shorten run time |
| Report only new usage | hub-usage is not called when there is no increment |
| Control item size | Chats sync only the latest ~100KB; the gallery uploads no images |
| Daily quotas and space limits | §7 |
| Backoff on failure | Starts at 30 seconds and doubles, up to 30 minutes, so failures do not cause endless retries |
| Diagnostics cost nothing | ping does not touch the database or call AI |
| Low memory | hub-usage and hub-ai use 128MB (half the GBs) |

Could also be done (not implemented; evaluate as needed):

- Merge calls further: fold the usage report into the push request, which saves 1 call per sync.
- Compression: shorter field names or a compression algorithm for chat messages (the mini program would need its own decompression).
- Periodic cleanup: clean up the data of users who have been inactive for more than N days (needs a timer trigger, and users must be told in advance).
- Before pulling, compare the "last change time in the cloud" and skip the pull when nothing changed (needs an extra metadata read; the benefit depends on the ratio of reads to writes).

## 7. Cases that may exceed the free or plan quota, and safeguards

| Case | Impact | Safeguard |
|---|---|---|
| Heavy use of hub-ai | Run time is billed; a heavy user adds about 8.7 points a day | Default chat / image generation do not use hub-ai; per-user daily limits of 50 text generations, 10 images and 300,000 tokens; ≤ 2 at a time and ≤ 6 per minute |
| Several devices + long chats | Every change is downloaded by the other devices (outbound traffic), and the whole item is rewritten | 100KB chat window; only changes sync; daily write limits of 1500 items and 8MB |
| First sync after switching phones / reinstalling | One pull of all data (≤ 10MB, about 8–9 points, mostly outbound traffic) | ≤ 10MB of cloud data per user; ≤ 512KB per page |
| A modified client hammering the API | Every call costs call and run-time fees even when it is rejected (about 0.005–0.05 points) | Daily quotas block database writes and AI; burst limits per instance; configuring "per-client rate limiting" in the console is recommended (UserID, 1–5 QPS per user); a mini program registered to an individual can be used only by its trial members, so the risk is very low |
| Many users, never cleaned up | Storage is billed every day | Space limits; users can delete their own data; periodic cleanup if needed |
| Advanced logging or shipping logs to CLS turned on | Logs are billed separately | Only one log line per call; do not turn these on unless needed |
| Content security check turned on | We did not find whether `msgSecCheck` is billed (text moderation in Cloud Infinite costs 1,250 points / 1,000 calls, but that is a different service) | Off by default |
| "Pay-as-you-go overage" turned on for the plan | The excess is billed directly | The cost checklist in the deployment guide requires confirming that it is **not** on; the platform sends an alert when the resource point balance falls below 10% |
| Cloud Functions V2 environment | About 1.83 points per occasional call, and every number in this document becomes invalid | V2 is not supported; check before deploying (deploy.en.md step 2) |

## 8. Items not found, estimated by assumption

| Item | Assumption | Impact |
|---|---|---|
| Whether each callFunction counts as a "mini program API call" | Counts once (conservative basis) | 0.02 points each |
| Whether database requests inside cloud functions also count as "CloudBase API calls" | Count once (conservative basis) | 0.01 points each |
| Whether data the cloud functions return to the mini program counts as "environment outbound traffic" | Counted (conservative basis) | 800 points / GB |
| Whether cloud function access to the AI model counts as internet outbound traffic | Counted (conservative basis) | Very small |
| Rounding of the billed cloud function duration, share of cold starts | Average 0.4 seconds / 0.3 seconds, including a share of about 10% cold starts | The GBs item |
| Model generation time | 15 seconds for text, 60 seconds for an image | The GBs of hub-ai |
| Log volume per call | 1.2KB | Very small |
| Extra space counted in database capacity | Actual data × 1.5 | The storage item |
| callFunction request / response size limits | Not found; designed conservatively at 256KB / 512KB | Does not affect the estimate |

All of these are listed among the real-environment checks in [test-plan.en.md](test-plan.en.md). After deployment, compare them with "Usage details" in the console ([billing analysis with log monitoring](https://docs.cloudbase.net/logger/billing-usage) shows how to recompute per function and per collection).

## 9. Recomputing

```bash
node scripts/resource-estimate.js          # print the §1 table (Chinese version)
node scripts/resource-estimate.js --en     # print the §1 table of this document (English)
node scripts/resource-estimate.js --json   # print the per-item details
```

The unit prices are in `RATES` at the top of the script, the user profiles in `PROFILES`, and the database requests per call in `DB_OPS`. The unit test `test/phase2-page.test.js` checks that "about 12–19 points / 40–68 points per user per month" shown on the cloud sync page matches the script's result. When official prices or the profiles change, update the script, then `ESTIMATE` in `pages/cloud/logic.js`, then this document.
