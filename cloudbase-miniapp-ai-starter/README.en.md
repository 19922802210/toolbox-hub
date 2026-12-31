# CloudBase AI Starter

English | [简体中文](README.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![CI](https://img.shields.io/badge/CI-github%20actions-lightgrey.svg)](.github/workflows/ci.yml)

> The badges are placeholders. After the repository is published, point the CI badge to `https://github.com/<owner>/<repo>/actions/workflows/ci.yml/badge.svg`.

CloudBase AI Starter is a native WeChat mini program template (WXML/WXSS/JS, no build step, no runtime npm dependencies). It calls Tencent CloudBase AI models only through the built-in `wx.cloud.extend.AI` API, so there are no cloud functions to deploy, no database to create and no secrets in the code. Everything you create is stored on the device.

Without a config file the app starts in **demo mode**: chat returns built-in sample replies and image generation returns local placeholder images. No cloud call is made and no quota is used, so you can try every page before connecting your own environment.

> The environment this project was developed in had no WeChat DevTools. Importing, WXML rendering and real-device behavior have not been verified. See "Self-test results" at the end.

## Features

| Module | What it does |
|---|---|
| Home | Greeting and date, local quota overview, feature grid, recent items (long press to remove), shortcuts to favorite prompts |
| AI chat | Text models that follow the Growth Plan phases, streaming typewriter output, stop, multiple sessions (drawer: create, switch, rename, delete), Markdown rendering (copyable code blocks, scrollable tables), copy / regenerate / favorite, long-press menu, system prompt presets and custom prompts, context rounds and temperature, quick questions |
| AI image | hy-image-v3.5-preview, 8 style keywords, 5 aspect sizes, skeleton loading, timeout retry, gallery (up to 100 images), preview, save to album, reuse prompt |
| Copywriting | 12 templates (weekly report, announcement, email draft, event plan, meeting minutes, leave request, work summary, social post, product title, short-video script, CN/EN translation, article polish), fill-in forms, streaming generation, editable result, copy, favorite, remembers last input |
| Toolbox | 11 local-only tools: timestamp, JSON, word count, dedupe/sort lines, case conversion, URL encode/decode, Base64, random password, date difference, unit conversion, QR code |
| Demo mode | Try every page with no configuration; top banner, setup page, sample sessions and gallery (marked "Sample", removable in one tap) |
| Chinese / English UI | All UI text, page titles, tab bar, error messages, templates, presets and tool names exist in both Chinese and English. In English the prompts sent to the model are English too. **To switch: Me → Language / 语言**, choose "Follow system / 中文 / English"; it takes effect immediately without restart. "Follow system" uses the WeChat language and falls back to Chinese if it cannot be read |
| Me | Theme (light / dark / follow system), UI language, default model / rounds / temperature, clear history (confirm per item), usage stats, favorites, backup and restore, about |

Models: `hy4-flash` (default, fast), `hy4` (stronger), and the DeepSeek V4.1 Flash models covered by the current Growth Plan phase (see Models). Image: `hy-image-v3.5-preview`.

## Screenshots

> Produced in demo mode by the repository's preview tool `tools/wx-preview`. These are **approximate renderings, not WeChat DevTools or device captures**; real devices have the final say. Regenerate from the repository root: `node tools/wx-preview/shoot.js --config cloudbase-miniapp-ai-starter/docs/shots.config.js`. If you split this template into its own repository, replace them with DevTools captures (750×1334).

| Home · light | Home · dark | AI chat | Image generation |
|---|---|---|---|
| ![Home light](docs/screenshots/home-light.png) | ![Home dark](docs/screenshots/home-dark.png) | ![Chat](docs/screenshots/chat-light.png) | ![Image gallery](docs/screenshots/image-light.png) |

| Copy studio | Tools · dark | JSON tool | Settings · English |
|---|---|---|---|
| ![Copy studio](docs/screenshots/copy-light.png) | ![Tools](docs/screenshots/tools-dark.png) | ![JSON tool](docs/screenshots/tool-json-light.png) | ![English settings](docs/screenshots/settings-en-light.png) |

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark). The values are written straight into `styles/theme.wxss`, so the template does not depend on it after you split it out. The dead-button audit of all 24 pages is in [`docs/ui-audit.md`](docs/ui-audit.md): 205 tappable elements, 0 missing handlers, 0 errors, and 6 ⚠ items checked by hand.

## Quick start

### Step 1: Download

```bash
git clone https://github.com/<owner>/<repo>.git
cd <repo>/cloudbase-miniapp-ai-starter   # if this template lives in its own repository, stay at its root
```

Running the mini program needs no `npm install`; you only need it for ESLint during development.

### Step 2: Try the demo first (no AppID needed)

1. Install and sign in to [WeChat DevTools](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html).
2. Import this folder (it contains `app.json`). The committed `project.config.json` has no AppID (no hard-coded tourist id): enter your own AppID in the import dialog, or click "Test account" if you do not have one yet.
3. Under Details → Local Settings → Debug base library, pick **3.17.4 or later**.
4. Compile. A "Demo mode" banner appears at the top: chat returns built-in replies with a typewriter effect, image generation returns local sample images, and the copy workshop and tools all work. Nothing reaches the cloud and no quota is used.

### Step 3: Connect your own CloudBase environment

A test account cannot use CloudBase. Real AI calls need your own mini program and environment:

1. Copy `config.example.js` to `config.js` (git-ignored, never committed).
2. `appid`: WeChat MP console → Development → Development Settings → AppID.
3. `envId`: CloudBase console → Environment overview → Environment ID. The environment must be active and have AI quota (see the next section).
4. Or do steps 1–3 with one command from the repository root: `node scripts/setup-miniprogram.js <this folder> --appid YOUR_APPID --env YOUR_ENV_ID`. It writes the AppID into `project.private.config.json` and generates `config.js` from `config.example.js`; both are git-ignored.
5. Recompile. When the banner is gone and Me → About shows your environment ID, you are in real mode.

If compilation reports an invalid AppID, check the AppID entered at import and `appid` in `config.js`. If chat reports that the environment is not initialized or not authorized, the `envId` is wrong or belongs to a different mini program.

### Step 4: Upload a trial version

1. Click Upload in DevTools and fill in a version and note.
2. In the [MP console](https://mp.weixin.qq.com/), Management → Version Management, set the uploaded version as the trial version.
3. Management → Members → Trial members: add WeChat IDs; they open the app via the trial QR code.
4. Mini programs owned by individuals can only be used as trial versions; see Known issues.

## Growth Plan sign-up and claiming

Summarized from the official Tencent Cloud docs (checked 2026-12-30). **Rules change; the official pages win:** [Mini Program Growth Plan](https://docs.cloudbase.net/ai/ai-inspire-plan), [usage guide](https://docs.cloudbase.net/ai/ai-inspire-plan-guide).

- Sign-up: WeChat MP console → Industry capabilities → Mini Program Growth Plan.
- Benefits per phase: 1 billion text tokens and 100,000 images (phase 2: 2026-07-01 to 2026-12-31; phase 3: 2027-01-01 to 2027-06-30). Without an existing environment you get a personal-tier environment valid for 6 months.
- Limits: **one mini program can join only once**; after claiming you cannot switch Tencent Cloud account or environment; a single text request must stay under 50k input tokens or the platform pauses usage.
- Usage: CloudBase console → AI model usage. Numbers on the home page are local estimates.

### Quota source rules

Since 2026-12-24 the gifted quota counts only for three sources:

1. The mini program base library calling directly (this project);
2. Cloud functions / CloudBase Run invoked by the mini program (requests must carry the caller's user identity);
3. The CloudBase console.

Other sources, such as your own server or third-party clients calling with an API key, do not use the gifted quota. They are billed against your CloudBase plan, or fail if the plan cannot cover them.

## Configuration

| Where | Field | Description |
|---|---|---|
| `config.js` (copied from `config.example.js`) | `appid` | Mini program AppID. Optional, shown on the About page |
| `config.js` | `envId` | CloudBase environment ID. Empty or placeholder (`your-xxx`, `<xxx>`) means demo mode |
| `project.private.config.json` | `appid` | Read first by DevTools (git-ignored). The committed `project.config.json` has no AppID; enter it at import or write it with `node scripts/setup-miniprogram.js` |
| `project.config.json` | `libVersion` | Debug base library, 3.17.4 |
| `app.json` | `darkmode` | Set to true so "follow system" theme works |
| Me → Language | UI language | Follow system / 中文 / English |

All configuration is read through `utils/config.js`. No other source file hardcodes an environment ID.

## Models

The list lives in `config/models.js`. Each model records the dates during which the gifted quota covers it and when it retires. The UI greys out models that are not usable today, and requests switch to a usable model automatically. When the official rules change, edit only that file.

| Model | Type | Covered by the gifted quota | Notes |
|---|---|---|---|
| `hy4-flash` | Text | Phases 2 and 3 | Default, fast |
| `hy4` | Text | Phases 2 and 3 | Stronger |
| `deepseek-v4.1-flash` | Text | Until 2026-12-31 | Greyed out from 2027-01-01 and replaced by `-1214`; retires 2027-01-22 |
| `deepseek-v4.1-flash-1017` | Text | Until 2026-12-31 | Same as above |
| `deepseek-v4.1-flash-1214` | Text | From 2027-01-01 | New in phase 3; shown as "Available from" before that |
| `hy-image-v3.5-preview` | Image | Phases 2 and 3 | 8 style presets, 5 sizes, base library 3.17.4+, image URLs valid for 12 hours |

Sources: [phase model table](https://docs.cloudbase.net/ai/ai-inspire-plan), [retired models](https://docs.cloudbase.net/ai/deprecated-models), checked 2026-12-30.

## The two modes and how to tell them apart

| | Demo mode | Real mode |
|---|---|---|
| Trigger | No `config.js`, or `envId` empty / placeholder | `config.js` has a real `envId` |
| Chat | Built-in sample replies (chosen by the language of your question), typewriter output | Calls CloudBase AI |
| Image | Local placeholder images marked "Sample" | Calls the image model |
| Quota | Not used | Uses the free quota |
| UI sign | A banner at the top of each page | No banner |

To tell: look for the demo banner at the top of a page, check whether Me → About shows "Not configured" for the environment ID, or open the setup page and read "Current mode".

## FAQ

**1. The model dropdown is empty. What now?**
The model list is defined in `config/models.js` and does not depend on the cloud. An empty dropdown usually means the page did not compile properly. Clear the cache and recompile. If it is still empty, open an issue with the console error.

**2. A call failed. How do I read the error code?**
The page shows the code and a hint. Common ones: 422 means content moderation rejected the input, so rephrase; 429 means too many requests, so wait; a timeout (60 s for chat, 150 s for images) means tap retry; insufficient quota is covered in question 5. See "Troubleshooting" below for more.

**3. Which base library version do I need?**
Text chat needs 3.15.1+, image generation needs 3.17.4+. Raise the debug base library in DevTools, and update WeChat on a real device.

**4. Image generation does nothing when I tap it.**
First check the base library is 3.17.4+; the page tells you to upgrade if not. In demo mode the result is a local placeholder, not an AI image. In real mode check that the environment has image quota. If saving to the album fails, the downloadFile domain is probably not configured or album permission was denied.

**5. Which quota is charged?**
The free quota only counts three sources: the mini program base library, cloud functions / cloud hosting called by the mini program, and the CloudBase console. This project uses the base library, the first one. Third-party API calls consume plan resource points and need a plan to cover them. The Home page number is a local estimate, so trust the CloudBase console.

**6. Can I use it commercially?**
The code is MIT licensed, so you can use, modify and redistribute it commercially if you keep the copyright notice. However, an individual-owned mini program cannot use the "Deep synthesis - AI Q&A" service category and cannot be submitted for release. A company-owned one must check categories, filing and content-safety requirements itself. Quota and campaign rules follow Tencent Cloud's official pages.

**7. Can I switch environments?**
Yes. Change `envId` in `config.js` (and `appid` plus `project.config.json` if needed) and recompile. The environment must belong to the account linked to the mini program and have CloudBase enabled. Local data does not move with the environment.

**8. How do I turn demo mode off?**
Copy `config.example.js` to `config.js`, fill in a real `envId`, and recompile. The banner disappears when it works. Sample sessions and images can be removed from the setup page ("Clear demo data"), which only deletes items marked as samples.

**9. How do I switch to the English UI?**
Me → Language / 语言, choose English. It applies immediately. One-off results already on screen (for example a tool's result line or a generated reply) are not re-translated; the next action uses the new language.

**10. "Tourist mode cannot use CloudBase".**
A test account cannot use CloudBase. Use your own AppID (`node scripts/setup-miniprogram.js <folder> --appid … --env …`).

**11. Why is a model greyed out?**
Models carry official phase dates. Models outside the gifted-quota window (not started yet, ended, or retired) are greyed out with the reason, such as "Available from 2027-1-1" or "No longer covered by the free quota", so your plan is never charged without you knowing. If your selected model becomes unusable, requests switch to a usable model of the same family or `hy4-flash` and you are told once.

**12. "This message is too long for a single request"?**
The platform pauses text models when one request exceeds 50k input tokens. This project estimates conservatively before sending; above 32k it leaves out the oldest turns (the reply notes how many), and refuses a single message that is too long by itself. The limit is `INPUT_TOKEN_LIMIT` in `services/ai-core.js`.

**13. A gallery image says "Expired"?**
Generated image URLs are valid for 12 hours. The app tries to save each image locally; if saving failed (for example the downloadFile domain is not allowed), the image cannot be opened after it expires. Reuse the prompt to generate it again.

**14. "Too many requests or the environment is at its concurrency limit"?**
The environment's concurrency is exhausted (official code `EXCEED_CONCURRENT_REQUEST_LIMIT`). Wait a few seconds and retry, or switch models; models have separate resource pools.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Base library too old, image page asks to upgrade | Text needs base library 3.15.1+, images need 3.17.4+. Update WeChat and raise the debug base library in DevTools |
| AI calls keep failing, CloudBase not initialized or environment unavailable | Tourist mode, or CloudBase is not enabled. Use your own AppID and make sure `envId` in `config.js` belongs to that mini program |
| Insufficient quota | Quota only counts the three sources above (from 2026-12-24). Check the CloudBase console; the Home number is a local estimate |
| Content moderation failed (422) | Rephrase and remove sensitive content |
| Too many requests (429) | Wait and retry. Image generation has limited concurrency |
| Timeout | Chat times out after 60 s without a reply, images after 150 s. Tap retry. The mini program side timeout limit is not documented (**not verified**) |
| `privacy` errors when saving to album, copying or importing a file | The API is not declared in the privacy guide. Add it per the privacy list below and resubmit the trial version |
| Saving to album does nothing or says no permission | Authorization was denied earlier. The page guides you to the settings page; enable "Save to album" |
| Image generated but saving fails, or "valid for 12 hours" | Remote image URLs are valid for 12 hours. A failed download is usually an unconfigured downloadFile domain. Add the domain shown on the page under mini program console → Development → Development Settings → Server domain → downloadFile (the image domain is **not verified**, follow the actual message) |
| Reply shows "downgraded to full response" | The base library has no streaming interface or iterator, so the whole reply returns at once. Content is unaffected, only the typewriter effect is lost |
| Parameter error after changing temperature | Whether the base library accepts `temperature` for every model is **not verified**. The app retries once without temperature if it is rejected. If it still fails, reset temperature to default |
| A deepseek model was replaced by hy4-flash | Both models retire on 2027-01-22. After that the app switches back to `hy4-flash` and tells you |
| DevTools import reports a `theme.json` error | The project has no `theme.json`. See "Dark mode setup" below |

### Dark mode setup

`app.json` sets `"darkmode": true` so that `wx.getAppBaseInfo().theme` returns the system theme and "follow system" works. According to the [official docs](https://developers.weixin.qq.com/miniprogram/dev/framework/ability/darkmode.html), `theme.json` and `themeLocation` only let colors in `app.json` and page json switch with `@variables`. They are not a prerequisite of `darkmode`, so this project does not include them. Dark navigation bar, window background and tab bar are handled in code with `wx.setNavigationBarColor`, `wx.setBackgroundColor` and the custom tab bar. This conclusion comes from the docs and was not tested in DevTools.

## Data backup

Me → Data backup:

- **Export**: produces JSON (version, export time, settings, sessions, favorites, usage, custom prompts, image gallery metadata). Copy the JSON to keep it, or write it to a file and share it to File Transfer.
- **Import**: paste JSON or pick a `.json` file from a chat. The format and version are validated and a summary is shown, and existing data is only overwritten after you confirm. A failed validation changes nothing, and a failure during writing rolls back.
- **Image files are not in the backup**: the gallery only backs up prompts, sizes and times. After restore those images show a placeholder and you can only reuse the prompt or delete them. Save important images to the album first.
- The backup contains no secrets. Older backups without a language field are treated as "Follow system".

## Known issues

- **Individual-owned mini programs cannot be released**: the official docs say the "Deep synthesis - AI Q&A" category is not available to individuals, so this is for personal trial use only and cannot be submitted for review.
- **Model phase changes**: `deepseek-v4.1-flash` and `-1017` use the gifted quota only until 2026-12-31 and retire on 2027-01-22; phase 3 (from 2027-01-01) covers `deepseek-v4.1-flash-1214` instead. The app switches automatically based on the dates in `config/models.js`, which must be updated by hand if the official rules change.
- **Stop does not cancel the server**: "Stop" discards later content and keeps what was generated. The base library docs offer no way to cancel, so the server may keep generating and using quota.
- **Streaming usage is an estimate**: the streaming API returns text only, no usage. Usage is estimated from character count and marked "estimated". Trust the CloudBase console.
- **Temperature support is not verified**: handled by retrying without it when rejected.
- **Working days ignore public holidays**: the date-difference tool only skips Saturday and Sunday.
- **Switching language does not re-translate one-off results already shown**, see FAQ 9.
- **No WeChat DevTools was available**: import, WXML/WXSS rendering, the real look of light/dark themes, canvas drawing, and on a real device streaming, image generation, saving to album, clipboard, `wx.shareFileMessage` and `wx.chooseMessageFile` are all unverified.

## Roadmap

- Walk through every page in DevTools and on a real device, fix rendering and interaction issues, add the downloadFile domain.
- Exact usage from official usage data, if quota source and billing details become available.
- Image input in chat, session search, export to Markdown.
- Image files in backups (size-limited, needs chunking or cloud storage).
- More local tools; holiday table for working-day calculation.
- More UI languages.

## Compliance statement

This project only makes normal calls from inside the mini program. **It does not provide an API gateway, reverse proxy, access token forwarding or any other feature that bypasses the Growth Plan's quota source governance**, and the source contains no such code. Do not use it for anything that violates WeChat or Tencent Cloud platform rules or local law. Review AI-generated content before you use it.

## Privacy list

Declare these in the mini program console under Settings → Service content declaration → User privacy protection guide:

| API | Item to declare | Purpose |
|---|---|---|
| `wx.setClipboardData` / `wx.getClipboardData` | Clipboard | One-tap copy of results |
| `wx.saveImageToPhotosAlbum` | Album (write only) | Save generated images and QR codes |
| `wx.chooseMessageFile` | Selected photos or files | Import backup JSON |

Notes:

- Chat content and prompts are sent to the CloudBase AI model service. That is required for AI features.
- History, favorites, settings and usage stay on the device. Nothing is uploaded to any server of ours.
- This project does not set `__usePrivacyCheck__`. The official text has no direct description of that switch, so this is **not verified**.

## Third-party libraries

| Name | License | Purpose | Source |
|---|---|---|---|
| qrcode-generator 1.4.4 (by Kazuhiko Arase) | MIT | QR code generation, file `utils/qrcode.js`. Only a source and license note was added to the file header; the library code is unchanged | [https://unpkg.com/qrcode-generator@1.4.4/qrcode.js](https://unpkg.com/qrcode-generator@1.4.4/qrcode.js) |
| eslint (dev dependency, not in the mini program package) | MIT | Linting | [https://eslint.org](https://eslint.org) |
| @eslint/js, globals (dev dependencies, not in the package) | MIT | ESLint recommended rules and global variable tables | [https://www.npmjs.com/package/globals](https://www.npmjs.com/package/globals) |

There are no runtime npm dependencies.

## Development and self-check

Requires Node.js 22.13 or later (CI uses Node 22):

```bash
npm install            # installs dev dependencies such as ESLint only
npm run lint           # ESLint, must be 0 errors and 0 warnings
node --test            # unit and flow tests
node scripts/check.js  # static checks (12 rules: page files, event bindings, secrets, environment ID, model allowlist, locale key parity, etc.)
node scripts/pack.js   # optional: build a zip in the parent folder (not committed)
```

Layout: `pages/` (each page has `index.*` plus pure-function `logic.js`), `components/` (shared `dl-*` components), `custom-tab-bar/`, `utils/` (storage, theme, backup, Markdown, i18n, etc.), `services/` (`ai.js` is the only place that calls `wx.cloud.extend.AI`), `config/` (models, tools, templates, demo data), `locales/` (Chinese and English packs), `test/`, `scripts/`. Design docs are in `docs/specs/`.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for the process and code style, and [CHANGELOG.md](CHANGELOG.md) for release notes.

## License

[MIT](LICENSE), Copyright (c) 2026 Xiaoding Studio.

## Self-test results

Tested 2026-12-30 with Node 24, without WeChat DevTools or a real device.

| Category | Details |
|---|---|
| **Verified** (really executed in Node) | `node --test`: all 350 tests pass (Markdown parsing, storage limits and dedupe, backup export / validation / import / rollback, token estimates and the single-request input guard, Base64, theme resolution, model phases (phase 2 / 3 boundaries, retirement, replacements, picker notes), AI error normalization (concurrency limit, moderation, quota), pure functions of the 11 tools and 12 templates, the QR library with Chinese UTF-8, demo-mode routing and sample data, zh/en key parity and switching); `node scripts/check.js`: all 12 static rules pass; ESLint 10: zero errors; repository sanitization scan: zero hits (see `docs/脱敏自查.md`) |
| **Simulated** (fake `wx`, injected fake AI, real page objects; not a device) | Chat streaming, stop, fallback, retry, regenerate, multiple sessions, long-context trimming; image success / timeout / save / gallery expiry; copywriting and favorites; data and tap logic of Home, Favorites, Settings, Usage, Backup, About and Me; tool copy and recents; the full demo-mode flow; stopping generation on unload and app hide |
| **Not verified** | Importing into DevTools; WXML/WXSS in the real renderer and both themes; base library 3.17.4 on a device; real `wx.cloud.extend.AI` responses, streaming, temperature and image generation; saving to the album, clipboard, `chooseMessageFile`, `shareFileMessage` on a device; canvas 2d QR drawing; English layout; long-press gestures and auto-height `textarea`; real quota / moderation / concurrency error objects; downloadFile domain allowlist |
