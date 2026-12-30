# AI Chat Workbench

[简体中文](README.md) | English

A local chat interface that **needs no deployment: open it and start**. Enter your own API address and key (they stay in your browser) to chat with OpenAI-compatible APIs, Anthropic, or local Ollama / LM Studio models. You can also **send one question to 2–4 models at once and compare them side by side** on quality, speed and usage, then export the result to Markdown or a single HTML file.

- Double-click `index.html` to use it. Nothing to install, build or download.
- With no API configured it starts in **demo mode**: built-in sample replies stream locally, so you can try every page first.
- Your browser calls the API you enter **directly**. This project provides no proxy, gateway or relay, and none is involved.
- No keys in the repository or the code; backups leave keys out by default.

> **Compliance**: this workbench has nothing to do with the WeChat Mini Program Growth Plan and **cannot and will not** use its free quota. Calls are billed by the provider you configure, under its own terms. Mini Program AI quota only counts calls from officially allowed sources (the Mini Program base library, cloud functions or cloud hosting called by the Mini Program, and the CloudBase console). This project provides no API gateway, reverse proxy or token relay and ships no Tencent CloudBase HTTP API template. See [docs/COMPLIANCE.md](../docs/COMPLIANCE.md) in the repository.

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Quick start (10 minutes)](#quick-start-10-minutes)
- [Configuring APIs](#configuring-apis)
- [Config file (config.example.json)](#config-file-configexamplejson)
- [Security](#security)
- [About CORS](#about-cors)
- [Data and backups](#data-and-backups)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [FAQ](#faq)
- [Roadmap](#roadmap) · [Known issues](#known-issues) · [Test status](#test-status) · [Development](#development) · [Third-party libraries](#third-party-libraries) · [License](#license)

## Features

**APIs**

- Several APIs of three types: OpenAI compatible (`/chat/completions`), Anthropic Messages (`/v1/messages`) and Ollama native (`/api/chat`).
- Per API: name, base URL, key, models (type them, or click "Fetch model list" to load `/models` and pick), custom headers, timeout and default parameters (temperature, max tokens, top_p; empty means "not sent").
- Key-free templates: OpenAI compatible (generic), OpenAI, Anthropic, DeepSeek, Moonshot (Kimi), Zhipu GLM, Qwen (Alibaba Cloud compatible mode), Ollama (local) and LM Studio (local). Addresses come from each provider's official docs; sources and check dates are in [docs/providers.en.md](docs/providers.en.md).
- "Test connection" first asks for the free model list and only sends a tiny request when needed. Results are explained in plain words: invalid key (401), access denied (403), address or model not found (404), rate limit or balance (429 / 402), CORS or unreachable, timeout, blocked by the page security policy, and so on.
- Choose where keys live: on this device (localStorage, plain text) or **this session only** (sessionStorage, cleared when the tab closes). "Clear all keys" removes them in one click.
- Import / export a config file (without keys) to share API settings between computers.

**Chat**

- Multiple chats: create, rename, delete (with confirmation), pin and search (titles and content).
- Streaming: parses OpenAI `data:` lines and `[DONE]`, Anthropic event streams and Ollama NDJSON; falls back to a single response when streaming is unsupported.
- Stop (Esc), regenerate, edit the last question and resend, copy.
- Markdown: headings, lists, task lists, tables, quotes, links and code blocks with a language label and copy button. The renderer is built in and escapes everything, so model output cannot inject HTML or scripts.
- System prompts: five built-in presets (general assistant, Chinese ⇄ English translator, coding assistant, writing editor, key points) that you can edit, add to or restore, plus a custom prompt per chat.
- Model and parameters per chat; context message limit, context token limit, and a "sends N messages · about X tokens" hint before sending.
- Each reply shows time to first token, total time, output length and usage (real values when the API returns them, otherwise an estimate marked "≈"). Reasoning from thinking models is shown in a collapsible block.

**Side-by-side comparison**

- Pick 2–4 models (from different APIs if you like); the same question goes to all of them and the replies stream in columns.
- Each column shows first-token time, total time, output length, usage and speed, with "fastest first token" and "shortest total time" highlighted.
- Follow up with one column or with all of them; stop, regenerate or set parameters per column.
- Rate each column 1–5 stars and mark the best one; comparisons are saved separately under "Comparisons" in the sidebar.
- Resize columns by dragging (keyboard works too); small screens switch to tabs.

**Export and backup**

- Export a chat or a comparison to Markdown (with model, parameters, times, durations and usage; comparisons get a summary table plus sections), or to a single offline HTML file without scripts.
- JSON backup of everything: imports are validated first, then merged or used to replace local data (replace asks twice). Backups leave keys out by default; including them needs an extra confirmation.

**Experience**

- Light and dark themes (follow the system or choose and remember), Chinese and English interface.
- Shortcuts: Enter to send, Shift+Enter for a new line, Ctrl/⌘+K to search, Esc to stop.
- Auto-growing input; long chats render in segments (last 60 messages first) to stay fast; offline notice; works from phones to large screens; keyboard accessible with labelled buttons; respects reduced motion.
- Personal touches are settings rather than code: workbench name, default model, default system prompt, context defaults and whether to show demo models.

## Screenshots

Taken with headless Chromium (generated by `npm run test:e2e`) in demo mode: replies are built-in samples and all data is fictional. Screenshots of the Chinese interface are in [README.md](README.md#截图). The screenshot environment has no monospace font installed, so code blocks use the regular font there; on your computer they use the system monospace font.

| Chat (light) | Comparison (dark) |
|---|---|
| ![Chat in English, light theme](docs/screenshots/desktop-chat-en-light.png) | ![Three demo models side by side, dark theme](docs/screenshots/desktop-compare-en-dark.png) |
| **API settings (new from template, dark)** | **Welcome page** |
| ![API settings in English, dark theme](docs/screenshots/desktop-settings-en-dark.png) | ![English welcome page](docs/screenshots/desktop-welcome-en.png) |

| Phone: comparison (tabs, dark) | Phone: chat (Chinese interface) |
|---|---|
| ![Phone comparison in English](docs/screenshots/mobile-compare-en-dark.png) | ![Phone chat](docs/screenshots/mobile-chat-light.png) |

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark; values at the top of `css/app.css`). The primary color is used for both text and buttons, so it is the design system's text-safe orange, with 5.3:1 contrast for white text.

## Quick start (10 minutes)

### 1. Open it (1 minute)

1. Download the repository (`git clone`, or **Code → Download ZIP** on GitHub and unzip). If you only want this tool, the `ai-chat-workbench/` folder on its own is enough.
2. Open `ai-chat-workbench/index.html` in a recent Chrome, Edge, Firefox or Safari (double-click it).

### 2. Look around in demo mode (2 minutes)

Without an API, the top right shows "Demo mode" and a banner explains it. Three demo models (Demo · Fast / Detailed / Code) stream built-in replies that you can stop and regenerate, and "Compare" sends one question to all three. Demo mode sends no network requests at all.

### 3. Add your own API (5 minutes)

1. Click "Demo mode" at the top right, or go to Settings → APIs.
2. Choose a template (for example DeepSeek) and click "New from template".
3. Paste the key you created in the provider's console. On a shared computer choose "This session only".
4. Click "Fetch model list" and tick the models you want (or type one per line in "Models").
5. Click "Test connection". When it says "Connected", click "Save".
6. Back in chat, new chats use this API's first model and the "Demo mode" badge disappears.

If the test fails, read the reason (401, 404, CORS…) and check [common errors](#common-errors).

### 4. Local models (optional)

- **Ollama**: a double-clicked page comes from `file://`, which Ollama does not allow by default (it allows `127.0.0.1` and similar). The easiest fix is to run `npm run serve` in `ai-chat-workbench/` (Node built-ins only, nothing to install) and open the printed `http://127.0.0.1:5178/`. Alternatively set `OLLAMA_ORIGINS` before starting Ollama (see [About CORS](#about-cors)). Use the "Ollama (local)" template and leave the key empty.
- **LM Studio**: turn on "Enable CORS" in the server settings and use the "LM Studio (local)" template.

### 5. Try the real-API flow without a key (optional)

Run `npm run fake-server` in `ai-chat-workbench/`. It starts a local API that returns fixed content and prints its base URL (for example `http://127.0.0.1:PORT/v1`). Create an API from the "OpenAI compatible (generic)" template with that address and an empty key to try model fetching, connection tests and real streaming. It never contacts anything outside your computer.

**Which mode am I in?** A "Demo mode" badge at the top right and a "Demo" tag on replies mean built-in content. Without them, and with model names shown as "API name · model", replies come from a real API.

## Configuring APIs

### The three API types

| Type | Base URL | Requests | Authentication |
|---|---|---|---|
| OpenAI compatible | Up to `/v1`, for example `https://api.example.com/v1` | `POST {Base}/chat/completions`, `GET {Base}/models` | `Authorization: Bearer <key>` |
| Anthropic Messages | Root address, for example `https://api.anthropic.com` (ending with `/v1` also works) | `POST {Base}/v1/messages`, `GET {Base}/v1/models` | `x-api-key` by default, or `Authorization: Bearer` |
| Ollama native | For example `http://localhost:11434` | `POST {Base}/api/chat` (NDJSON), `GET {Base}/api/tags` | Usually none; a key is sent as Bearer |

- If you paste a full endpoint (for example `.../chat/completions`) as the base URL, the endpoint path is removed and you get a notice.
- Query strings (such as `?api-version=...`) are kept; the endpoint path goes in front of them.
- Empty **default parameters** are not sent, so the provider default applies. Chat parameters override API defaults.
- **Advanced**: custom headers (names containing key, token, auth, secret and similar are secrets: stored like keys and left out of exports); timeout (longest wait for a response and between two streamed chunks, 60 seconds by default); streaming on or off; for OpenAI-compatible APIs, whether to request streaming usage (`stream_options.include_usage`) and the max tokens field name (`max_tokens` / `max_completion_tokens`); for Anthropic, the `anthropic-version` and the authentication header.
- From version `2026-10-21` the official Anthropic API rejects temperature / top_p; with that version the workbench leaves them out and tells you. The default version `2023-06-01` still accepts them.
- When a server rejects `stream_options`, the request is retried without it; when it rejects streaming, the request is retried as a single response, with a one-time notice.

### Common errors

| Message | Usual cause | What to do |
|---|---|---|
| Key invalid, expired or missing (401) | Key copied partly; key from another provider; some providers bind keys to regions | Copy the key again; make sure the base URL and key belong to the same provider and region |
| Access denied (403) | No access to that model; account restricted; region / IP blocked | Check model access in the provider console |
| Address or model not found (404) | `/v1` missing or doubled; wrong model name | Compare with [docs/providers.en.md](docs/providers.en.md); use "Fetch model list" |
| Too many requests (429) / quota or balance (429, 402) | Too many requests; balance used up | Retry later; check your balance |
| Request rejected (400 / 422) | A parameter is unsupported or max tokens is too high | Clear the chat or API parameters and retry |
| Cannot reach the server | Wrong address, service down, no network, or the provider blocks browser calls (CORS) | See [About CORS](#about-cors); this project provides no proxy |
| Blocked by the page security policy | An `http://` address on your network or elsewhere | Use https or localhost / 127.0.0.1, or edit the CSP as described in [LAN addresses](#lan-addresses) |
| Timed out | Model cold start or slow network | Raise the timeout under the API's Advanced settings |
| Response format not recognized | Wrong API type (for example an Anthropic API set as OpenAI compatible) | Change the API type |

## Config file (config.example.json)

Besides filling in the form, you can import APIs and prompt presets from a config file:

1. Copy `config.example.json` to `config.local.json` (the repository's `.gitignore` ignores `config.local.*`, so it is never committed).
2. Edit it: API names, types, base URLs, models, headers, default parameters, enabled flags and key storage; optionally shared prompt presets and a workbench name.
3. Use Settings → APIs → "Import config file". Importing only **adds** APIs and presets and never overwrites existing settings.

Keys in the example are placeholders (`your-...`, `<...>`) and are ignored on import; fill them in on the page afterwards. You may put real keys in the file (they are stored according to `keyPersist`), but **never commit or share a file that contains real keys**. "Export config file" produces a file without keys, secret headers or internal IDs that is safe to share.

## Security

- **Where keys live**: only in your browser. "Save on this device" uses localStorage (plain text, survives restarts); "This session only" uses sessionStorage (cleared when the tab closes). Anyone who can use this computer and browser can read localStorage, so **do not save keys on shared computers**.
- **Where keys go**: only to the address you entered for that API, sent directly by the browser with no proxy, no cookies and no referrer.
- **Where keys never appear**: the interface always masks them; keys echoed back in server errors are masked; Markdown / HTML exports contain no keys; JSON backups contain keys only if you tick "Include keys" and confirm.
- **How to remove them**: Settings → APIs → "Clear all keys" removes keys and secret headers; Settings → Data → "Clear all data" removes everything this workbench stored in this browser; your browser's site data settings work too.
- **Model output is untrusted**: everything is escaped before display; links must be http(s) or mailto and open in a new window (`rel="noopener noreferrer"`); external images are never loaded; the page's Content Security Policy blocks inline and external scripts.
- **Risk of calling APIs from a browser**: the key's safety depends on this computer and browser. If your provider supports spending limits or restricted keys, create a separate one for this tool.

## About CORS

Whether a request from a web page goes through depends on whether the provider allows browser (CORS) calls. **The provider decides**; this project cannot work around it and **provides no proxy**. A blocked request only shows up as "request failed" in the page, so the workbench says "Cannot reach the server" and lists the possible causes.

- **Local Ollama**: Ollama allows cross-origin requests from `127.0.0.1` and `0.0.0.0` by default. A double-clicked page comes from `file://` (the browser sends `Origin: null`), which is not included. Two options:
  1. Recommended: run `npm run serve` in `ai-chat-workbench/` and open the printed `http://127.0.0.1:5178/`.
  2. Set `OLLAMA_ORIGINS` before starting Ollama (for example `*` to allow every origin; note that any web page you visit could then call your local Ollama, so consider reverting it afterwards). See the [Ollama FAQ](https://docs.ollama.com/faq).
- **LM Studio**: turn on "Enable CORS" in the server settings.
- **Cloud providers**: test it yourself; this project did not check each provider (see [docs/providers.en.md](docs/providers.en.md)). If a provider blocks browser calls, use another provider or the provider's own official clients; this project will not add a proxy.

<a id="lan-addresses"></a>**LAN addresses**: the page's CSP only allows https addresses plus `http://localhost` and `http://127.0.0.1`, so an address such as `http://192.168.1.10:11434` is blocked ("Blocked by the page security policy"). If you need one, open `index.html` in a text editor, add your address before the semicolon that ends the `connect-src` list (for example `http://192.168.1.10:11434`), save and reload. CSP does not support IPv6 literals, so write `localhost` or `127.0.0.1` rather than `[::1]`.

## Data and backups

- Chats and comparisons are stored in the browser's IndexedDB; API settings, prompts and preferences in localStorage; keys in localStorage or sessionStorage as you choose. The sidebar footer and Settings → Data show which storage is in use. Without IndexedDB the workbench falls back to localStorage (about 5 MB); without any storage it keeps data in memory and shows a clear warning.
- Browsers separate data by origin: a double-clicked page (`file://`) and `npm run serve` (`http://127.0.0.1:5178`) have separate data, and so does another port. Export a backup before switching.
- **Back up**: Settings → Data → "Export JSON backup" writes one file with every chat, comparison, API setting and prompt. Keys are left out by default.
- **Restore**: "Import backup" validates the file first, then lets you merge (keep local data; when a record exists in both, the more recently updated one wins) or replace (clear and use the backup; asks twice). Nothing changes if validation fails.
- Damaged data is never overwritten: unreadable records are skipped with a notice and stay in storage; damaged settings are copied to `aiwb.settings.broken` before defaults are used.

## Keyboard shortcuts

| Key | Action |
|---|---|
| Enter | Send (on touch devices: new line; tap the button to send) |
| Shift + Enter | New line |
| Ctrl / ⌘ + K | Search chats and comparisons |
| Esc | Stop generating in the current view; close menus and dialogs |
| Arrow keys (on a column divider) | Resize comparison columns; Home resets |

## FAQ

**Do I need a server or anything installed?**
No. Double-click `index.html`. `npm run serve` and `npm run fake-server` are optional helpers that use Node built-ins only.

**Does it cost money? Does it use my Mini Program Growth Plan quota?**
The provider you configure bills you under its own terms. This workbench has nothing to do with the Growth Plan and cannot and will not use its quota.

**Why no proxy? What if a provider blocks browser calls?**
A proxy would route your key and conversations through a third-party server, which this project will not do. Use a provider that allows browser calls, or its official client.

**Are my keys safe?**
They stay in your browser and go only to the address you entered. localStorage is plain text, so on shared computers choose "This session only" and use "Clear all keys" afterwards. See [Security](#security).

**How do I know whether a reply is real?**
In demo mode there is a "Demo mode" badge, every reply has a "Demo" tag and model names start with "Demo ·". Once a usable API exists the badge goes away and new chats use a real model.

**I added an API. Why do demo models still show up?**
So that old demo chats keep working. Turn off "Keep demo models in the model list when APIs are configured" in Settings → General.

**"Fetch model list" fails but chatting works?**
Some providers have no `/models` endpoint. Type the model names manually; "Test connection" then confirms with a tiny chat request instead.

**Why is usage marked "≈"?**
When the API returns no usage (or none while streaming), the workbench estimates it from the text and marks it "≈". For OpenAI-compatible APIs you can turn on "Request usage while streaming" under Advanced.

**Is my history uploaded? How do I move it?**
It is never uploaded and stays in this browser. Export a JSON backup and import it in the new browser or computer.

**What happens if I close the page while a reply is generating?**
What arrived so far is saved and marked "Interrupted". While something is generating, the browser asks before leaving.

**Why can't I reach Ollama on another computer in my network?**
The page security policy blocks LAN http addresses by default. Add your address to the CSP as described in [LAN addresses](#lan-addresses).

**Can I use it commercially or modify it?**
Yes, the code is MIT licensed. Each model provider's own terms still apply to its service.

## Roadmap

- Lightweight syntax highlighting for code blocks without external dependencies.
- Image / file input for multimodal models.
- Bulk export of comparisons and per-model statistics.
- Tags and folders for chats.
- Optional passphrase-encrypted key storage.
- More interface languages.

## Known issues

- Markdown does not support Setext headings, indented code blocks, reference links, footnotes or math (formulas show as text); code blocks are not syntax highlighted; link text or emphasis longer than 1000 characters is shown as plain text (so unusual output cannot slow the page down).
- Token counts are estimates and may differ from provider billing; the usage returned by the provider is authoritative.
- With two tabs editing the same chat in one browser, the later save wins.
- LAN http addresses require a manual CSP edit; the IPv6 loopback `[::1]` cannot be used directly.
- Browsers cannot tell "blocked by CORS" from "network unreachable", so both show the same kind of message.
- Browser access (CORS) was not tested against each cloud provider (see [Test status](#test-status)).

## Test status

| Verified (actually run) | Simulated (fake environment) | Not verified (no means to test) |
|---|---|---|
| `npm test`: 10 test files, 131 cases, all passing (Node 24 and Node 22; about 4 seconds, no internet access) | All three API types (OpenAI compatible, Anthropic Messages, Ollama native): streaming, single response, fallbacks, stop, timeout, 401 / 429 / 500 errors; unit tests use a fake fetch, the e2e and loopback tests use the local fake server | Real cloud providers (OpenAI, Anthropic, DeepSeek, Kimi, Zhipu, Qwen): no accounts or keys, never called |
| `npm run test:e2e`: headless Chromium on the `file://` page runs 31 steps: demo chat → stop → regenerate → parameters → edit and resend → chat Markdown export (file checked) → three-model comparison → rating / best → copy code → column resize → comparison Markdown / HTML export → dark / phone / English UI → API settings (wrong key gives 401, model fetch, connection test) → real streaming chats with OpenAI-compatible, Anthropic (key kept in sessionStorage only) and Ollama APIs → HTTP 500 message and retry → backup export (no keys) / bad file rejected → merging an older backup keeps newer local chats (checked after reload) → 150-message chat in segments → chat menu → prompts → search → offline notice → data survives reload → clear all keys; no console errors or uncaught exceptions, about 30 seconds | Request headers sent by the browser: no cookies or referrer, `Origin: null` from a `file://` page, Anthropic requests carry `x-api-key` / `anthropic-version` / the direct-browser-access header (recorded by the fake server) | Whether each provider allows browser (CORS) calls |
| 12 screenshots: Chinese and English, light and dark, desktop 1280×800 and phone 390×844 (above and in the Chinese README) | Fallbacks for full storage and missing IndexedDB (code paths exist; storage was not filled up in a browser) | Real Ollama / LM Studio, and `npm run serve` with Ollama's default origins |
| No horizontal overflow in the chat, comparison and settings views at 360 / 390 / 768 / 1920 px (checked by script) | | Browsers other than Chromium (Firefox, Safari, Edge), real phones and touch, CJK input method composition |
| ESLint, Prettier and the repository's sanitization scan (with the private deny list) pass | | Screen reader output; thousands of chats |

## Development

Node.js 22.13+ is needed for development and tests only, not for using the tool.

```bash
cd ai-chat-workbench
npm test              # unit tests (node:test, no dependencies, no internet)
npm run test:e2e      # browser smoke test + screenshots (needs Playwright, see below)
npm run fake-server   # local fake API with fixed content; add --key any-string to require auth
npm run serve         # local static server at http://127.0.0.1:5178/; add --port to change
```

`npm run test:e2e` looks for Playwright in this order: the `PLAYWRIGHT_CORE_PATH` environment variable → `require('playwright-core')` → `require('playwright')`. If none is found it prints install instructions and skips (exit code 0). To install: `npm install --no-save playwright-core && npx playwright install chromium`. It starts two local fake APIs that listen on 127.0.0.1 with system-assigned ports (no internet access), runs 31 steps and writes 12 screenshots to `docs/screenshots/`; its console output is bilingual (Chinese / English).

`npm test` relies on the glob form of `node --test`, which needs Node 22 or later (the repository requires 22.13+).

From the repository root, `npm run check` runs lint, formatting, the sanitization scan and all unit tests. Design notes are in [docs/design.en.md](docs/design.en.md) and template sources in [docs/providers.en.md](docs/providers.en.md).

## Third-party libraries

None. The Markdown renderer, SSE parser and icons are written for this project; at runtime nothing third-party is loaded, and there are no CDNs, web fonts or analytics. ESLint and Prettier are development dependencies at the repository root; Playwright for browser tests is not shipped and must be installed separately (Apache-2.0).

## License

[MIT](../LICENSE) © 2026 Xiaoding Studio
