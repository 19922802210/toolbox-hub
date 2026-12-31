# All-in-One Toolbox · 综合工具箱

English | [简体中文](README.md)

All-in-One Toolbox is a **ready-to-use native WeChat mini program**: 19 offline tools, 26 copy templates, AI chat and image generation out of the box. Turn on the template packs for your line of work and pin the tools you use most to the home screen.

It shares its base code (page framework, AI service, dated model list, storage, backup, demo mode, Chinese/English UI) with the open-source template [cloudbase-miniapp-ai-starter](../cloudbase-miniapp-ai-starter/) in the same repository. The differences:

| | All-in-One Toolbox (this module) | CloudBase AI mini program template |
|---|---|---|
| For | People who want to use it: install the trial version and get to work | Developers who want to build their own mini program on top of it |
| Local tools | 19 (the template's 11 + RMB in words, loan calculator, countdown, text diff, number base, color converter, regex tester, random picker) | 11 |
| Copy templates | 12 in the General office pack + 14 in the optional Property & security, E-commerce and Creators packs | 12 |
| Home screen | Optional name in the greeting, a "My tools" grid (up to 8, reorderable), pinned countdown cards, entries that follow the template packs | Fixed grid |
| Base fixes | Kept in sync with the template (dated model list, input length guard, error codes, ...) | Same |

Start from the template if you want to build your own product; import this module if you want to use it now.

## Features

| Area | What you get |
|---|---|
| Home | Greeting (with an optional name, e.g. "Good morning, Zhang San"), up to 3 pinned countdown cards, local usage overview, feature entries (each enabled template pack adds a shortcut), "My tools" grid (up to 8 tools or templates), recent items, saved prompts |
| AI chat | Text models that follow the Growth Plan periods, streaming, stop, multiple chats, Markdown, copy / regenerate / favorite, system prompt presets (packs add industry presets) and custom prompts, context rounds and temperature |
| AI images | `hy-image-v3.5-preview`, 8 styles, 5 sizes, gallery, save to album, reuse prompts |
| Copy Studio | Grouped by template pack; fill-in forms, streaming generation, editable result, copy, favorite, drafts saved automatically |
| Toolbox | 19 local tools, see below |
| Me / Settings | Theme, language, default model, chat parameters, clear data; **Personalize**: template pack switches, home name and tools; usage, favorites, backup and restore, about |
| Cloud sync (phase 2, experimental) | Off by default. When on, chats, favorites, gallery prompts, copy drafts and settings sync to your own CloudBase environment so several devices stay the same; daily cloud usage; export or delete my cloud data. The cloud functions must first be deployed by hand per the [deployment guide](docs/phase2/deploy.en.md); demo mode simulates the cloud on the device. See "Phase 2: cloud sync" below |
| Demo mode | Every page works without any config: chat and copy use canned samples (industry templates have their own samples), images use local placeholders, nothing goes to the cloud |
| Two languages | All UI, tool messages, templates and presets exist in Chinese and English; in English the prompts sent to the model are English too |

### The 19 local tools

| Tool | Notes |
|---|---|
| RMB in words (new) | Amount in Chinese uppercase down to the fen, following the official rules for zeros and the "whole" mark; negative amounts; up to 12 integer digits (999,999,999,999.99); also gives the comma format and the ¥ money format. The written result is Chinese in both UI languages |
| Loan calculator (new) | Equal payments / equal principal; amount in 10k yuan or yuan, 1–600 months, 0–36% annual rate; interest comparison; first 12 / 60 or all repayment rows; computed in fen, the last month settles the remainder |
| Countdown (new) | Local list with add / edit / delete; days until / since; yearly repeat (29 Feb counts as 28 Feb in common years); up to 3 pinned to Home; up to 50 items |
| Text diff (new) | Line-by-line diff (Myers), added / removed / unchanged in colors, changed-line count; ignore leading/trailing spaces and case; changes-only view; up to 3000 lines and 60000 characters each |
| Number base (new) | Base 2 / 8 / 10 / 16 / 36, integers of any length up to 1024 bits, negatives; BigInt when available, digit-by-digit otherwise; points at invalid characters |
| Color converter (new) | HEX / RGB / HSL, color preview, WCAG 2.1 contrast with white and black and the level |
| Regex tester (new) | Pattern + flags (g i m s u) + text, all matches and groups, highlighted preview; blocks patterns that cause catastrophic backtracking (such as nested quantifiers) before running; text up to 10000 characters, up to 200 matches listed |
| Random picker (new) | Draw names without repeats, random numbers (range, count, optional no-repeat and sorting), dice; uses `wx.getRandomValues` and falls back to `Math.random` with a notice |
| Timestamp, JSON, word count, dedupe/sort lines, case, URL, Base64, password, date difference, unit converter, QR code | From the template, unchanged |

## Template packs

Copy templates and chat presets come in packs. **The General office pack is always on**; the other three are off by default and are switched in **Me → Settings → Personalize → Template packs**.

| Pack | Copy templates | Chat preset |
|---|---|---|
| General office (always on) | Weekly report, notice, email draft, event plan, meeting minutes, leave request, work summary, Moments post, product titles, short video script, translation, polishing | General assistant, Office writing, Proofreader, Translator, Code helper |
| Property & security | Safety inspection report, shift schedule note, night patrol record, equipment repair request, fire drill summary, resident / tenant notice | Privacy & security review |
| E-commerce | Selling points, customer service replies, review replies, promotion copy | E-commerce assistant |
| Creators | Xiaohongshu note, Official Account titles, livestream script, Channels video script | Content editor |

When a pack is on:

- Copy Studio shows it as its own group;
- Home gets a shortcut that opens Copy Studio filtered to that pack;
- AI chat lists the pack's preset;
- the pack's templates can be pinned to "My tools".

Turning a pack off only hides it: drafts and favorites stay; pinned templates are hidden until you turn it back on; chats that use its preset fall back to the General assistant and switch back when the pack returns.

> The "Privacy & security review" preset lives in the Property & security pack: property and security staff handle residents' phone numbers, ID numbers and plates all the time, so a check before sending a notice or a sheet is most useful there. The 5 presets of the General office pack stay identical to the open-source template.

## Screenshots

> These screenshots were produced in demo mode by the repository's preview tool [`tools/wx-preview`](../tools/wx-preview/README.md). They are **approximate renderings, not WeChat DevTools or device captures**; real devices have the final say. Regenerate with `node tools/wx-preview/shoot.js --config miniapp-toolbox/docs/shots.config.js`.

| Home · light | Home · dark | AI chat | Image generation |
|---|---|---|---|
| ![Home light](docs/screenshots/home-light.png) | ![Home dark](docs/screenshots/home-dark.png) | ![Chat](docs/screenshots/chat-light.png) | ![Image gallery](docs/screenshots/image-light.png) |

| Copy studio | Tools · dark | RMB in words | Template packs | Settings · English |
|---|---|---|---|---|
| ![Copy studio](docs/screenshots/copy-light.png) | ![Tools](docs/screenshots/tools-dark.png) | ![RMB in words](docs/screenshots/tool-rmb-light.png) | ![Template packs](docs/screenshots/packs-light.png) | ![English settings](docs/screenshots/settings-en-light.png) |

| Cloud sync · off (Chinese UI) | Cloud sync · on, demo mode (Chinese UI) | Cloud sync · English · dark |
|---|---|---|
| ![Cloud sync off](docs/screenshots/cloud-light.png) | ![Cloud sync on](docs/screenshots/cloud-on-light.png) | ![Cloud sync in English](docs/screenshots/cloud-on-en-dark.png) |

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark; values in `styles/theme.wxss`). The dead-button audit of all 34 pages is in [`docs/ui-audit.md`](docs/ui-audit.md): 310 tappable elements, 0 missing handlers, 0 errors, and 8 ⚠ items checked by hand.

## Quick start

You need [WeChat DevTools](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html). Running the mini program does not need `npm install`.

### Step 1: download

```bash
git clone https://github.com/<owner>/toolbox-hub.git
cd toolbox-hub/miniapp-toolbox
```

Or use **Code → Download ZIP** on GitHub and unzip it.

### Step 2: watch the demo first (no AppID needed)

1. In WeChat DevTools choose "Import project" and select `miniapp-toolbox` (the folder with `app.json`). The committed `project.config.json` has no AppID: enter your own in the import dialog, or click "Test account" if you do not have one yet.
2. Set "Details → Local settings → Debug base library" to **3.17.4 or later**.
3. Compile. A demo-mode banner shows at the top: chat and copy return canned samples, images return local placeholders, all 19 tools work, nothing goes to the cloud and no quota is used.
4. Try it: turn on the Property & security pack in **Me → Settings → Personalize → Template packs**, then look at Home and Copy Studio.

### Step 3: configure real AI calls

A test account cannot use CloudBase. You need your own mini program AppID and a CloudBase environment:

1. Copy `config.example.js` to `config.js` (ignored by `.gitignore`, never committed).
2. `appid`: WeChat MP console → Development → Development settings → AppID.
3. `envId`: CloudBase console → Environment overview → Environment ID. The environment must be active and have the Growth Plan quota.
4. Or write the AppID with one command from the repository root: `node scripts/set-appid.js YOUR_APPID <this folder>`. It edits only your local `project.config.json` and tells git to ignore the change, so your AppID is not committed; `node scripts/set-appid.js --reset` empties it again.
5. Compile again. When the banner is gone and "Me → About" shows the environment ID, you are in real mode.

### Step 4: upload a trial version

1. Click "Upload" in DevTools and fill in a version number and note.
2. In the [mini program console](https://mp.weixin.qq.com/), "Management → Version management", set the upload as the trial version.
3. "Management → Members → Trial members": add WeChat IDs; they open it from the trial QR code.
4. Mini programs registered to individuals can only be used as trial versions, see Known issues.

## Configuration

| Where | Field | Notes |
|---|---|---|
| `config.js` (copied from `config.example.js`) | `appid` | Mini program AppID, optional, shown on the About page |
| `config.js` | `envId` | CloudBase environment ID. Empty or a placeholder (`your-xxx`, `<xxx>`) means demo mode |
| `project.config.json` | `appid` | Empty in the repository (no hard-coded guest id). Enter it in DevTools at import, or write it locally with `node scripts/set-appid.js YOUR_APPID` (git will not commit it) |
| `project.config.json` | `libVersion` | Debug base library 3.17.4 |
| Me → Settings | Theme, language, default model, chat parameters | Same as the template |
| Me → Settings → Personalize → Template packs | Property & security, E-commerce, Creators | Only General office is on by default |
| Me → Settings → Personalize → Home screen | Name (up to 12 characters, optional), My tools (up to 8) | Also reachable from "Edit" next to My tools on Home |

`utils/config.js` is the only place that reads the configuration; no environment ID is hard-coded anywhere. Settings stay on the device and are part of the backup.

### Which mode am I in

| | Demo mode | Real mode |
|---|---|---|
| When | No `config.js`, or `envId` empty / a placeholder | `config.js` has a real `envId` |
| Chat and copy | Canned samples (picked by the language of the prompt), typed out in chunks | CloudBase AI |
| Images | Local placeholder | Image model |
| Quota | Not used | Your own environment's quota |
| Sign | Banner at the top of pages | No banner |

## Growth Plan and models

Summarized from Tencent Cloud documentation (checked 2026-12-30). **Rules change; the official pages win**: [Growth Plan](https://docs.cloudbase.net/ai/ai-inspire-plan), [guide](https://docs.cloudbase.net/ai/ai-inspire-plan-guide).

- Sign up in the WeChat MP console → Industry capabilities → Mini program Growth Plan; **each mini program can join only once**.
- Each period grants text tokens and images (period 2: 2026-07-01 to 2026-12-31, period 3: 2027-01-01 to 2027-06-30).
- A single text request must stay under 50k input tokens or it triggers risk control; the app estimates conservatively before sending and drops the oldest turns above 32k.
- The model list in `config/models.js` records when each model can use the free quota and when it retires; unusable models are greyed out by date. Default `hy4-flash`; images `hy-image-v3.5-preview`.

## Data and backup

By default everything stays in the mini program's local storage on the device (keys are prefixed with `dl:`); there is no server. Only when "Cloud sync (beta)" is turned on does some data sync to this mini program's own CloudBase environment (next section):

| Data | Storage |
|---|---|
| Settings (template packs `packs`, My tools `pins`, name `nickname`) | `settings` |
| Countdowns | `countdowns`, shaped `{ v: 1, items: [...] }`; damaged data is copied to `countdowns:broken` before the next save |
| Chats, favorites, gallery records, usage, recent items, drafts | Same as the template |

**Me → Data backup**:

- **Export**: JSON with `app: "miniapp-toolbox"`, version, time, settings, chats, favorites, usage, gallery metadata, countdowns and drafts. Copy it, or write `toolbox-backup-<time>.json` and share it to File Transfer.
- **Import**: validated first with a summary, then overwrites after you confirm; a failed check changes nothing and a failed write rolls back.
- **Compatibility**: old backups without packs, tools, name or countdowns get the defaults (General office only, default tools, no name, no countdowns); backups exported by the `cloudbase-miniapp-ai-starter` template import directly.
- **Not included**: generated image files (only their prompts and metadata) and any keys.

## Phase 2: cloud sync (experimental, optional)

> **Status**: code and unit tests are done. It has **not been deployed anywhere** and has not been verified in a real CloudBase environment. The deployment steps are in [docs/phase2/deploy.en.md](docs/phase2/deploy.en.md) and are to be run by hand after the repository owner confirms them. Everything else in the mini program works without deploying anything.

- **Where**: Me → Settings → Cloud sync (beta). Off by default; turning it on or off asks for confirmation.
- **What syncs**: chats (the latest ~100 KB of messages per chat), favorites, gallery records (text only, such as the prompt and size; no image files), copy drafts and settings (including template packs, home tools and your name, but not the theme). **Not synced**: image files, countdowns, recent items, the chat input draft and any keys.
- **How**: pull first, then push. Changes made offline are uploaded on the next sync, so nothing is lost. When the same item was changed on two devices, the newer change wins and the page tells you. Deleting 10 or more items at once pauses sync and lets you choose "sync the deletion" or "restore from the cloud". Failures back off from 30 seconds, doubling each time.
- **Cloud usage**: calls and tokens per model per day (Beijing time); the page shows today and the last 7 days.
- **My cloud data**: export (copy the JSON or share a file) or delete (two confirmations) at any time.
- **Demo mode**: without an environment configured, the cloud is simulated on the device (same interface and responses, no requests), so you can try the switch, syncing, conflict notes and the usage page.

| Part | Where | What it does |
|---|---|---|
| Cloud function `hub-sync` | `cloudfunctions/hub-sync/` | Pull, push (version compare-and-swap), stats, export, delete my data |
| Cloud function `hub-usage` | `cloudfunctions/hub-usage/` | Report and read usage per day and per model (reports are idempotent) |
| Cloud function `hub-ai` (optional) | `cloudfunctions/hub-ai/` | Text and image generation as the calling user: `cloud.createNewInstance({ env: cloud.DYNAMIC_CURRENT_ENV, user: { event, context } }).ai()`; model allow-list, daily limits, per-user concurrency limit |
| Database security rules | `cloudfunctions/database-rules/` | All three collections `hub_items`, `hub_usage` and `hub_meta` use `{"read": false, "write": false}`: the mini program cannot reach the database directly, only through the cloud functions |
| Mini program side | `services/cloud-sync*.js`, `services/cloud-transport.js`, `pages/cloud/` | Sync logic, retry with backoff, the simulated cloud for demo mode, the cloud sync page |
| Docs | `docs/phase2/` | Design, resource point estimate, deployment and test plan, each in Chinese and English |

**Identity and isolation**: the cloud functions trust only `getWXContext().OPENID` and accept only calls made by the mini program (`SOURCE` is `wx_client`, `wx_devtools` or `wx_localdebug`). Every read and write is scoped to the calling user. There is no HTTP access, no gateway, no reverse proxy and no token forwarding, and the code needs no keys. The functions depend on `wx-server-sdk` ^4.0.3 (plus `@cloudbase/ai` ^2.32.0 for `hub-ai`), installed in the cloud at deployment time and not stored in the repository.

**Resource points**: syncing uses your environment's resource points (40,000 a month on the personal plan). With the default limits, a light user costs about 12–19 points a month (the personal plan covers roughly 2,000 daily users), a medium user about 68, a heavy user about 215, and a heavy user of `hub-ai` server-side generation about 477. Chat and image generation still go through `wx.cloud.extend.AI` in the mini program by default and use no resource points. By default each user may sync 200 times and write 1,500 items a day and store at most 10 MB / 2,000 items; cloud function environment variables `HUB_LIMIT_*` change the limits. Method, assumptions and official sources: [docs/phase2/resource-estimate.en.md](docs/phase2/resource-estimate.en.md).

Docs: [design](docs/phase2/design.en.md) · [resource estimate](docs/phase2/resource-estimate.en.md) · [deployment](docs/phase2/deploy.en.md) · [test plan](docs/phase2/test-plan.en.md); the Chinese originals are the files without `.en`.

## FAQ

**1. How do I leave demo mode?**
Copy `config.example.js` to `config.js` with a real `envId`, set your own `appid` in `project.config.json`, and compile again. The banner disappears.

**2. Do I lose my work when I turn a pack off?**
No. Drafts and favorites stay; pinned templates come back when the pack is on again; chats using its preset use the General assistant until then.

**3. How many tools can I pin, and how do I reorder them?**
Up to 8 tools or copy templates. Tap "Edit" next to My tools on Home: arrows reorder, × removes, tapping a candidate adds it; "Restore defaults" brings back the default 7.

**4. Why does the loan result differ from my bank by a few fen?**
Interest is rounded to the fen every month and the last month settles the remainder (shown as "Last month (rounding)"). Banks may round or count days differently; their numbers win. Rate changes and early repayment are not modeled.

**5. Why does the regex tester say "Blocked"?**
Regular expressions in a mini program have no timeout; a pattern like `(a+)+$` backtracks exponentially on text that does not match and freezes the page. Three risky shapes (nested quantifiers, overlapping branches in a repeated group, neighboring unbounded quantifiers) are detected before running, with a suggestion. The check is heuristic and cannot catch every case.

**6. Can I trust the random picker?**
It uses the system secure random source `wx.getRandomValues` with rejection sampling to avoid modulo bias. When that is unavailable it falls back to `Math.random` and says so; do not rely on that for prize draws.

**7. How large can "RMB in words" go, and why is 20000.10 written without an extra zero?**
Up to 12 integer digits (999,999,999,999.99 yuan). The official rules allow writing a zero or leaving it out in some positions (for example 1680.32 and 107000.53); the tool always uses the form without the optional zero. Both forms are valid.

**8. Which quota is used?**
The free quota only counts calls from the mini program base library, cloud functions / CloudBase Run called by the mini program, and the CloudBase console. This app only uses `wx.cloud.extend.AI` in the base library, the first kind. Home shows a local estimate; the CloudBase console has the real numbers.

**9. Can I use it commercially? Can an individual publish it?**
The code is MIT licensed: use, modify and redistribute it, keeping the copyright notice. Individually registered mini programs cannot get the "deep synthesis – AI Q&A" category, so they stay trial versions; organizations should confirm the category, filing and content safety rules before going live.

**10. How do I switch to English?**
**Me → Settings → 语言 / Language → English** takes effect at once. Results already on screen switch on the next action.

**11. How are 29 February anniversaries counted?**
With yearly repeat, 29 Feb counts as 28 Feb in common years and 29 Feb in leap years.

**12. Does cloud sync cost money? What if I leave it off?**
Left off, nothing changes: everything stays on the device and no cloud function is called. Turned on, it uses resource points of your own environment (estimates in "Phase 2: cloud sync" above) but no AI tokens; only "Test cloud generation" and `hub-ai` server-side generation use the Growth Plan AI quota. Do not turn on pay-as-you-go overage or auto-renewal for it.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Base library too old, or the image page asks to update WeChat | Text needs base library 3.15.1+, images 3.17.4+ |
| AI calls fail, CloudBase not initialized | You are in tourist mode or CloudBase is not enabled: use your own AppID and check that `envId` belongs to this mini program |
| Quota exhausted | Check the resource packs in the CloudBase console; do not enable pay-as-you-go you do not need |
| Content moderation failed (422) | Rephrase and remove sensitive content |
| Too many requests (429) or concurrency full | Wait a few seconds or switch models |
| "Too long for a single request" | Shorten the content or send it in parts |
| `privacy` errors when saving to the album, copying or importing | Declare the APIs in the user privacy guide in the console, see the privacy list below |

## Known issues

- **Individual entities cannot publish**: AI Q&A requires the "deep synthesis" category, which individuals cannot get.
- **Stop does not cancel the server**: it discards the rest of the stream; the server may keep generating and use quota.
- **Streaming usage is estimated**: the stream has no usage data, so tokens are estimated and marked.
- **Workdays ignore public holidays** in the date tools.
- **The regex risk check is heuristic**: common risky patterns are blocked, but not every backtracking case is guaranteed to be caught.
- **Loan results are for reference**: rounding may differ from your bank; LPR changes and early repayment are not modeled.
- **Not verified in WeChat DevTools or on devices**: see Test results.
- **Cloud sync (beta) is not verified in a real environment**: the cloud functions have never been deployed. 20 items, such as the real `SOURCE` values, whether AI calls made as the user count against the Growth Plan quota and the atomicity of conditional database updates, need a real environment; see [docs/phase2/test-plan.en.md](docs/phase2/test-plan.en.md) §4.
- **Cloud sync trusts the device clock** to decide which change is newer, so a wrong clock can let an older change win. Chats sync only their latest ~100 KB, and deletion records are kept and count toward the 2,000-item limit per user.
- **Countdowns do not sync**: phase 2 was designed on the open-source template's base, and countdowns are data this module added. They are on the roadmap.
- **Importing a backup or clearing all data turns cloud sync off**: turn it on again; the cloud data is not affected.

## Roadmap

- Walk through every page in DevTools and on devices, fix rendering and interaction issues, and generate real screenshots.
- **Phase 2 cloud sync**: an experimental version is included (see above, off by default). Next: deploy it to a real environment per the deployment guide, work through the test plan, and add countdown sync.
- More industry packs (for example training schools and restaurants); community packs plug into the same structure.
- Early repayment and rate changes in the loan calculator; holiday tables for the date tools.
- Category filters on the toolbox page.

## Compliance

- The app **only makes normal calls inside the mini program**: by default CloudBase AI through the base library's `wx.cloud.extend.AI`. The optional phase-2 cloud functions can only be called by this mini program (no HTTP access); `hub-ai` calls AI as the calling user (`createNewInstance({ user: { event, context } })`), which is the "cloud functions called by the mini program" source.
- It provides **no API gateway, reverse proxy or access token forwarding**, and does not wrap the mini program's AI quota as an externally callable API. There is no such code in the source.
- The Growth Plan free quota **only counts three sources**: the mini program base library, cloud functions / CloudBase Run called by the mini program (as the calling user), and the CloudBase console. Other sources do not use the free quota; they are billed to the CloudBase plan or fail when the plan cannot cover them.
- Do not use this project in ways that break WeChat or Tencent Cloud rules or local law, and review AI output before using it. See [docs/COMPLIANCE.md](../docs/COMPLIANCE.md) in the repository.

## Privacy list

Declare in the console under "Settings → Service declaration → User privacy guide":

| API | Item | Purpose |
|---|---|---|
| `wx.setClipboardData` | Clipboard | Copy results |
| `wx.saveImageToPhotosAlbum` | Album (write only) | Save generated images and QR codes |
| `wx.chooseMessageFile` | Chosen photos or files | Import backup JSON |

Chat content and prompts go to the AI service of your own CloudBase environment; everything else (settings, countdowns, favorites, history) stays on the device by default. All 19 tools compute locally. With "Cloud sync (beta)" on, chats, favorites, gallery prompts, copy drafts, settings and daily usage are stored in this mini program's CloudBase environment (isolated per WeChat user, visible to the environment's administrators in the console). Say so truthfully in the privacy guide before going live; users can turn it off, export or delete the data at any time.

## Third-party libraries

| Name | License | Use | Source |
|---|---|---|---|
| qrcode-generator 1.4.4 (Kazuhiko Arase) | MIT | QR codes, file `utils/qrcode.js`; only a source and license header was added | [https://unpkg.com/qrcode-generator@1.4.4/qrcode.js](https://unpkg.com/qrcode-generator@1.4.4/qrcode.js) |

| wx-server-sdk ^4.0.3 | MIT | Phase-2 cloud function SDK (database, user identity, AI as the calling user); declared only in the cloud functions' `package.json` and installed in the cloud at deployment | [npm](https://www.npmjs.com/package/wx-server-sdk) |
| @cloudbase/ai ^2.32.0 | Apache-2.0 | Declared only by `hub-ai`: image model `hy-image-v3.5-preview` needs 2.32.0 or later | [npm](https://www.npmjs.com/package/@cloudbase/ai) |

The 8 new tools (amount in words, loans, diff, number base, color, regex risk check, random numbers) are implemented here; no new third-party library was added. The mini program has no npm runtime dependencies; the two cloud function dependencies are not stored in the repository and do not go into the mini program package.

## Development and checks

Node.js 22.13 or later. In this folder:

```bash
npm test               # node --test "test/*.test.js": unit and page-flow tests with a fake wx
node scripts/check.js  # 12 static rules: page files, event bindings, no dead buttons, keys, env IDs, model names, locale keys, no hard-coded Chinese in WXML, ...
node scripts/pack.js   # optional: zip into the parent folder (not committed)
node scripts/sync-cloud-shared.js --check  # phase 2: the shared-module copies in the cloud functions match scripts/cloud-shared/
node scripts/resource-estimate.js          # phase 2: print the resource point estimate (same as docs/phase2/resource-estimate.md)
```

ESLint, Prettier and the sanitization scan use the repository-wide configuration; run them at the repository root:

```bash
npx eslint miniapp-toolbox
npx prettier --check miniapp-toolbox
node scripts/sanitize-scan.js miniapp-toolbox
```

Without WeChat DevTools you can render approximate screenshots with the repository's preview tool [`tools/wx-preview`](../tools/wx-preview/README.md) (config: `docs/shots.config.js`) (an approximation; devices have the final say).

Layout: `pages/` (each page is `index.*` plus pure functions in `logic.js`; new tools in `pages/tools/<id>/`, template packs in `pages/packs/`, home settings in `pages/personalize/`), `config/` (`template-packs.js`, `demo-packs.js` with demo results for industry templates, `tools.js`), `utils/` (`prefs.js` personalization, `backup-ext.js` backup extension), `locales/` (`toolbox-*.js` hold the strings this module adds or overrides, see `locales/merge.js`). Phase 2: `cloudfunctions/` (three cloud functions and the database security rules), `scripts/cloud-shared/` (the source of truth for the functions' shared modules; run `node scripts/sync-cloud-shared.js` after editing), `services/cloud-*.js`, `pages/cloud/`, `docs/phase2/`. Design notes: [docs/specs/](docs/specs/) and [docs/phase2/](docs/phase2/design.en.md).

## License

[MIT](../LICENSE), Copyright (c) 2026 Xiaoding Studio.

## Test results

Tested on 2026-12-30 with Node 24, no WeChat DevTools and no device.

| Category | Details |
|---|---|
| **Verified** (really executed in Node) | `npm test`: all 553 tests pass (453 for the template base and the toolbox + 99 for phase-2 cloud sync). Phase 2: the cloud functions run pull / push / conflicts / quotas / space limits / export / delete against an in-memory fake database, plus identity and source checks, the parameters of AI calls made as the user and the refund of the daily quota on failure; on the client, backoff, resuming an interrupted pull, the bulk-delete confirmation, setting a damaged state aside and demo mode; `node scripts/sync-cloud-shared.js --check` passes. Toolbox: pure functions of the 8 new tools (official examples and edge cases of amounts in words, loans with 0% / 1 / 360 / 600 months, yearly countdowns and 29 Feb, minimal diffs checked against LCS, BigInt and digit-by-digit radix paths agreeing, contrast ratios, regex risk detection and limits, no-repeat draws and a rough chi-square check), template pack structure and bilingual prompts, demo results, personalization rules, backup round trips and old-backup compatibility; `node scripts/check.js` passes all 12 rules; root ESLint and Prettier checks pass; sanitization scan (with the private deny list) finds 0 hits |
| **Simulated** (fake `wx`, real page objects, not a device) | Input → result → copy flows of the 8 new tools; countdown add / edit / delete, pin limit, saving damaged data aside, storage-full message; template pack switches and save failures; home screen settings (name, reorder, remove, add, full at 8, restore defaults); Home following the settings; settings summaries; Copy Studio grouping and pack filter; industry templates generating in demo mode; language switching. Light and dark screenshots of the new pages were also rendered with the repository's preview tool for a layout check (approximate rendering) |
| **Not verified** | The phase-2 cloud functions were never deployed; the 20 items that need a real CloudBase environment are listed in [docs/phase2/test-plan.en.md](docs/phase2/test-plan.en.md) §4; importing into WeChat DevTools; WXML / WXSS in the real renderer; `wx.getRandomValues`, clipboard, the `switch` component, the date `picker` and `pageScrollTo` on devices; `BigInt` availability across base library versions (there is a digit-by-digit fallback, not verified on devices); real AI calls (same as the template, see its README) |
