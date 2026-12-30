# Design notes

[简体中文](design.md) | English

This document covers the code layout, data structures, stream parsing, how side-by-side comparisons are scheduled, the Markdown rendering and escaping strategy, and a few trade-offs. It is meant for developers who want to change the code or track down a problem. Where the API templates come from is described in [providers.en.md](providers.en.md).

## 1. Layout

```
ai-chat-workbench/
├── index.html              Entry point: CSP, static shell, classic scripts loaded in order (no ES modules, so double-clicking works)
├── css/app.css             Design tokens (colors, radii, shadows, spacing, type sizes) + components + views + responsive rules
├── js/core/                Pure logic (UMD: AIWBCore in the browser, require() in Node); never touches the DOM or browser storage
│   ├── util.js             Escaping, IDs, formatting, key masking, CSP allow-list checks
│   ├── sse.js              Incremental SSE / NDJSON parsing
│   ├── providers.js        API types, templates, base URL normalization, request building, response and stream decoding
│   ├── errors.js           Error classification (HTTP, network, in-stream errors)
│   ├── tokens.js           Rough token estimates, context trimming
│   ├── markdown.js         Safe Markdown renderer
│   ├── storage.js          Data structures, schema migrations, backup / config file validation, key splitting
│   ├── compare.js          Data operations and statistics for comparisons
│   ├── exporter.js         Markdown / HTML export
│   ├── demo.js             Demo models and simulated streaming
│   └── client.js           Direct browser calls: stream reading, timeouts, stop, fallbacks, connection test
├── js/i18n/                zh-CN.js and en.js language packs (keys match one to one)
├── js/ui/                  UI: boot (theme before first paint), icons, i18n runtime, persist (storage I/O), dom (delegation / dialogs / menus),
│                           app (state / top bar / sidebar / startup), runner (generation scheduling), chat, compare, settings
├── scripts/                e2e.js (browser smoke test), fake-server.js (local fake API), serve.js (local static server)
└── test/                   node:test unit tests
```

UI code shares state through `window.AIWB`. Every clickable element declares `data-action`, and its handler is registered with `AIWB.act()`; form controls use `data-change` / `data-input`, forms use `data-submit`. That way "every button really does something" is checked both statically (`test/static.test.js`) and at runtime (the e2e test walks the DOM on every screen).

## 2. Data structures (schema v1)

| Storage | Key | Content |
|---|---|---|
| localStorage | `aiwb.prefs` | `{v, theme: system/light/dark, lang: zh-CN/en, sidebarTab}`, read synchronously at startup so the theme does not flash |
| localStorage | `aiwb.settings` | `{v, providers[], presets[], defaults, ui}`, **without keys** |
| localStorage / sessionStorage | `aiwb.secrets` | `{[providerId]: {key, headers: {name: value}}}`, split by each API's "where to keep the key" choice |
| IndexedDB `ai-chat-workbench` / `records` | `conv:<id>`, `cmp:<id>` | One entry per chat and per comparison; falls back to `aiwb.rec.*` in localStorage without IndexedDB, then to memory only |

API (provider): `id, name, type(openai|anthropic|ollama), baseUrl, models[], enabled, keyPersist(local|session), headers[{name,value}], timeoutSec, params{temperature,topP,maxTokens}, stream, streamUsage, maxTokensField, anthropicVersion, authScheme(x-api-key|bearer), templateId, createdAt, updatedAt`. The runtime object carries `key`; `splitSecrets()` removes it before saving. Values of headers whose names contain key / token / auth / secret and similar words are split out the same way.

Chat: `id, title, pinned, createdAt, updatedAt, modelKey(providerId::model), params, presetId('' = none | 'custom' | preset ID), systemPrompt (when custom), contextLimit, contextTokenLimit, messages[]`.

Message: `id, role(user|assistant), content, createdAt`; assistant messages also have `status(done|stopped|error|streaming), reasoning, model{providerId,providerName,model,type}, params, systemPrompt (snapshot at send time), stats{ttftMs,totalMs,chars,usage{input,output,total},usageEstimated,finishReason,streamed,fellBack}, error{kind,status,detail}, demo, interrupted`.

Comparison: `id, title, pinned, createdAt, updatedAt, presetId, systemPrompt, contextLimit, columns[]`; each column has `id, modelKey, params, messages[], rating(0–5), best, width(fr)`. Every column has its own message thread, so following up with one column does not disturb the others.

Preset: `id, builtin('general'|...|''), name, content`. When a built-in preset has an empty name / content, the text comes from the language pack, so built-in presets follow the interface language; once a user edits one, the edited text is stored.

### Versions and migrations

- Every structure carries `v`. `migrateSettings()` upgrades step by step; today there is only v0 → v1 (v0 = hand-written data or config files without a version: `baseURL` / `base_url`, `apiKey` / `api_key`, comma-separated `models` and similar spellings are recognized).
- Data from a **newer version** (`v` above the current one) is never parsed as if it were current and never overwritten: settings go through the "keep a copy + use defaults" path below; individual chats / comparisons are skipped and counted as unreadable, and the original stays in storage (normalizing them to the current version and writing them back would drop the newer fields).
- When settings are damaged or come from a newer version, the raw string is copied to `aiwb.settings.broken` (with a timestamp suffix if that key exists), defaults are used, and a banner explains what happened.
- Chats / comparisons are validated one by one; broken ones are skipped and counted, and **the original data is left in storage**. Only "Clear all data" removes them.
- A message that was still generating when the page closed is marked "Interrupted" the next time it is read.

### Writes

`persist.js` throttles record writes: when the same record changes many times per second (streaming), changes are merged and written at most every 800 ms; pending writes are flushed when the page is hidden or closed. If a write fails (for example storage is full), the batch goes back into the queue, a "storage full" banner appears, and the write is retried on the next change; data in memory is not affected.

### Backups and config files

- Backup (`kind: ai-chat-workbench-backup`): `{schemaVersion, appVersion, exportedAt, includesKeys, data: {settings, prefs, conversations, compares, secrets?}}`. By default `includesKeys: false` and there is no `secrets`; keys are only added after the user ticks the option and confirms.
- `validateBackup()` checks the kind, version and the shape of every part before importing; when it fails, no data is returned and nothing changes. Keys smuggled into a backup that says it has none are ignored with a notice.
- Merge: APIs and presets merge by ID (the backup wins for configuration; local keys are kept when the backup has none); chats and comparisons merge by ID, keeping the version with the later `updatedAt`. `mergeImport()` also returns `changed` (the records that were added or updated) and the UI writes only those to storage. Backup records that are older than the local ones are not written; otherwise they would replace the newer local version after a reload (covered by a unit test and an e2e regression step). Replace: everything is replaced, again keeping local keys for APIs with the same ID.
- Config file (`kind: ai-chat-workbench-config`, see `config.example.json`) contains only APIs, presets, the workbench name and context defaults; it is meant for sharing or bulk-adding API settings. Imported APIs always get new IDs; placeholder keys such as `your-...`, `<...>`, `xxx` or `sk-...` count as empty. Exported config files contain no keys, secret headers or IDs.

## 3. Stream parsing

### SSE (`sse.js`)

An incremental parser following the WHATWG HTML "interpreting an event stream" rules:

- Line endings `\r\n`, `\n` and `\r` are supported. When a chunk boundary falls right after `\r`, the parser waits for the next chunk to see whether it is `\r\n`, so no extra blank line appears.
- A leading BOM is removed; comment lines starting with a colon are ignored (providers often send them as keep-alives); the first space after the field name is removed; multiple `data` lines are joined with `\n`; a blank line dispatches the event; `id` is updated when it contains no NUL; `retry` accepts digits only.
- The scan position is remembered, so a very long line arriving in many chunks is not rescanned (a unit test parses a 200 KB line split into 200 chunks in milliseconds).
- The only deviation from the spec: when the stream ends with an event that was not terminated by a blank line, that event is still dispatched (some servers omit the final blank line).

Bytes become text through `TextDecoder('utf-8')` in `stream: true` mode, so a multi-byte character split across chunks is joined correctly.

### Unified deltas (`providers.createStreamDecoder`)

Events from all three API types become the same set of deltas: `text`, `reasoning`, `usage`, `finish`, `model`, `done`, `error`, `invalid`.

- OpenAI compatible: `choices[0].delta.content` inside `data: {...}` (array-shaped content works too), `reasoning_content` / `reasoning` (the thinking output of DeepSeek and others), `finish_reason`, a separate `usage` chunk, `data: [DONE]`, `{"error": ...}` or `event: error`.
- Anthropic: `message_start` (input usage), `content_block_start` / `content_block_delta` (`text_delta`, `thinking_delta`; `signature_delta` and the like are ignored), `message_delta` (cumulative output usage, `stop_reason`), `message_stop`, `error`; `ping` and event types added in the future are ignored, as the official docs recommend.
- Ollama native: NDJSON with one object per line, `message.content` / `message.thinking`, and a last line with `done: true`, `prompt_eval_count` and `eval_count`.

### Client (`client.js`)

- The browser calls the address the user entered with `fetch`, using `credentials: 'omit'` (no cookies), `referrerPolicy: 'no-referrer'` and `cache: 'no-store'`.
- **The timeout is an idle timeout**: the longest wait for the response headers, and between two chunks while streaming. Long replies are not cut off because their total time exceeds the setting.
- **Stop**: the user's AbortSignal and the timeout share one AbortController; when the user stops, the part received so far is returned (`stopped: true`) and is not treated as an error.
- **Fallbacks**:
  1. 400 / 422 and the error mentions `stream_options` / `include_usage` → retry without `stream_options` (still streaming);
  2. 400 / 422 and the error mentions `stream` → retry as a single response;
  3. streaming was requested but the response is a single JSON document → parse it as such;
  4. no `Content-Type` → look at the first characters to tell SSE from JSON;
  5. no readable stream on the response (old browsers) → read the whole text, then parse.
- **Connection test**: first request the free model list; if it works and contains the configured models, the test passes. Only if the list endpoint does not exist (404 and similar) or a configured model is missing is one tiny request sent with that model (`max tokens 16`, not streamed, content `ping`). Clear failures such as authentication or network errors are reported right away without further requests.
- Every error message passes through `maskSecrets()`: the current API's key, secret header values, `Bearer xxx` and `sk-xxx` shapes are replaced with masks, so a key echoed back by the server never shows up in full.

### Error classification (`errors.js`)

| Situation | kind |
|---|---|
| 401 | auth |
| 402 / 400 mentioning insufficient balance | payment |
| 403 | forbidden |
| 404 / 405 | not_found |
| 408 / 504 / idle timeout | timeout |
| 413 / 400 mentioning context too long | too_large |
| 429 mentioning quota / balance | quota, otherwise rate_limit |
| 529 / 503 mentioning overload | overloaded |
| other 5xx | server |
| other 400 / 422 | bad_request |
| fetch throws and `navigator.onLine === false` | offline |
| fetch throws and the address is outside the CSP allow-list, or a `securitypolicyviolation` was just recorded | csp |
| fetch throws (anything else) | network |
| error event inside the stream | stream |
| unrecognized response | parse |
| empty reply | empty |

For security reasons browsers do not tell a page whether a request was blocked by CORS or the network is down: both surface as `TypeError: Failed to fetch`. The network message therefore lists the possible causes, and for local addresses (localhost / 127.0.0.1) it also mentions Ollama's `OLLAMA_ORIGINS` and LM Studio's CORS switch.

## 4. Scheduling side-by-side comparisons

- Default selection for a new comparison: in demo mode the 3 demo models are ticked; with real APIs the first model of each API is ticked first, then the list is topped up in order until there are 2 (comparing providers is the most common use, and every extra column is another billed request, so only 2 are ticked by default).
- Each column is an independent job with the key `cmp:<comparison ID>:<column ID>`, registered in the `running` table in `runner.js` with its own AbortController. Sending to "All models" starts every job at once with `Promise.all`, none waits for another, and an error in one column does not affect the others.
- Stop: stopping a column aborts only that job; Esc / "Stop all" aborts every job of that comparison (matched by key prefix).
- Each column's context comes only from its own thread. The system prompt and context limit are set per comparison; temperature and the other parameters can be set per column.
- Statistics use each column's latest reply: first-token time, total time, output length, usage (an estimate marked "≈" when the API returns none) and speed (characters ÷ (total time − first-token time)). Once at least two columns have finished, the fastest first token and the shortest total time are highlighted.
- Ratings are 1–5 stars; clicking the same number again clears it. "Best" is exclusive within a comparison.
- Column widths are CSS Grid fr values stored on each column's `width`. Dragging a divider only changes the two neighboring columns, keeps their sum constant and never makes a column narrower than 240 px; dividers also respond to the left / right arrow keys, and Home / double-click resets equal widths. Below 760 px the columns become tabs and one is shown at a time.
- Streaming repaints are batched per animation frame (requestAnimationFrame) and only redraw the message that is generating; when generation ends, the whole column is redrawn once with its statistics and buttons.

## 5. Markdown rendering and escaping

Model output is always treated as untrusted. The renderer is written for this project (`markdown.js`) rather than taken from a third-party library, so that the output is limited to an allow-list of tags, half-finished streamed content renders correctly, and it runs with zero dependencies under `file://`.

- **Escape first, then add our own tags.** Block parsing (headings, paragraphs, lists, quotes, fenced code, GFM tables, rules) works line by line. Inline parsing first swaps code spans, links, autolinks and escaped characters for placeholders (private-use characters U+E000 / U+E001; such characters in the input are removed first, so placeholders cannot be forged), then escapes the remaining text, applies emphasis and finally restores the placeholders.
- **Only allow-listed tags are produced**: p, h1–h6, ul / ol / li, blockquote, pre / code, the table family, a, strong / em / del, hr, br, span, div and button (the copy button on code blocks). Raw HTML is always shown as text.
- **Links**: after removing control characters and whitespace, only `http://`, `https://` and `mailto:` are allowed. `javascript:` (including mixed case, inserted tabs, HTML entities and other variants), `data:`, `vbscript:`, `file:` and protocol-relative addresses are shown as plain text. Every link gets `target="_blank" rel="noopener noreferrer nofollow"`.
- **Images are never loaded**; they become links to the original image, so external images cannot leak your IP address or track you. The page CSP's `img-src` does not allow external images either.
- **Code blocks**: the content is escaped as a whole; the language label keeps only `[a-z0-9_+#.-]`, at most 24 characters; an unclosed fence (while streaming) shows the rest as code. HTML exports contain no copy buttons.
- **Length limits**: link text and emphasis span at most 1000 characters; longer ones are shown as plain text (nothing is lost). This keeps tens of thousands of unmatched `[`, `*`, `_` or `~~` from making parsing quadratic, which matters because the whole message is re-rendered on every frame while streaming; in the unit test, 50,000 `[` went from about 3.8 s to about 0.15 s.
- No `style` or `on*` attributes are ever produced. Unit tests check every tag and attribute of the output against the allow-list and cover `<script>`, event attributes, `javascript:` variants and attribute breakouts, as well as "every prefix of the input renders safely".
- The page CSP (`script-src 'self'`) is the second line of defense: even if the renderer had a bug, inline scripts and event attributes would not run.

Performance: rendered HTML of finished messages is cached by content hash; long chats render only the last 60 messages until "Show earlier messages" is clicked; while streaming only the generating message is redrawn, batched per frame. 100 KB of Markdown renders in a few dozen milliseconds in the unit test.

## 6. Token estimates and context

A browser is not a good place for a tokenizer table of several MB, so the workbench only estimates: about 1 token per CJK character; a run of letters and digits (one word) counts as characters / 4 (rounded, at least 1); every other visible symbol about 1; plus about 4 per message. The estimate is used for two things: the "sends N messages · about X tokens" hint under the input box, and trimming by the context token limit. The interface always says "about"; when the API returns real usage, the real numbers are shown.

Context selection: only user messages and assistant messages with content are used (an assistant message that failed without content is not sent; the partial text of a stopped one is); the most recent N messages are taken first, then the oldest are dropped until the token limit fits, and the current question is always kept; the result never starts with an assistant message. For the Anthropic format, adjacent messages with the same role are merged as well.

## 7. Security

- **CSP**: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'` and so on. `connect-src` allows any https address plus local http addresses because the user enters the API address in the settings and the provider is not known in advance; local Ollama / LM Studio normally use http. CSP source expressions cannot contain IPv6 literals, so `http://[::1]` is not allowed. LAN http addresses are blocked by default; users who need one add it to the CSP in `index.html` themselves (see the README).
- **Keys**: only in the storage the user chose (localStorage in plain text / sessionStorage); settings data and backups contain no keys by default; the interface masks them; error messages and exports go through masking; requests carry no cookies and no referrer.
- **No proxy**: every request goes from the browser straight to the address the user entered. The project has no server side; `scripts/fake-server.js` only returns fixed content, listens on 127.0.0.1 only and forwards nothing.
- All user input and model output pass through `escapeHtml` or the safe renderer before they reach HTML; there is no `eval` / `new Function` / inline event handler / inline style (a static test checks this).

## 8. Trade-offs

| Question | Choice | Why |
|---|---|---|
| Where chats live | IndexedDB first, localStorage and memory as fallbacks | Chat history keeps growing; localStorage holds only about 5 MB, and under `file://` all local pages share one quota |
| Where settings and keys live | localStorage (keys optionally in sessionStorage) | Small, needed synchronously at startup; matches the requirement "localStorage in plain text, optionally session only" |
| Markdown / code highlighting | A safe renderer written in-house, no syntax highlighting | Third-party libraries are large and need their own XSS audit; highlighting does not affect readability and is on the roadmap |
| Long chats | Segmented rendering (last 60) + render cache | Simpler and more reliable than a virtual list; the scroll position never jumps because of estimated heights |
| Timeout | Idle timeout | Long replies often take a minute or two; a total-time limit would cut them off |
| Enter on touch devices | New line; tap the button to send | The enter key on phone keyboards is easy to hit by accident |
| Demo models | Still listed after an API is configured (can be turned off) | Old demo chats do not become "model unavailable"; replies and model names are labelled "Demo" |
| LAN http addresses | Blocked by the CSP by default | Allowing `http:` would let the page reach any plain-text address; users who need one edit a single CSP line |
| Title length | Cut by display width (full-width characters count 2, others 1) | About 24 Chinese characters, or about 48 Latin letters, so English titles are not cut in half |

## 9. Tests

- `npm test`: `node:test` unit tests covering SSE parsing (chunking, CRLF across chunks, blank lines, comments, BOM, `[DONE]`, error events, performance), request building and response parsing for all three API types, fallbacks, stop, timeouts, error classification and masking, token estimates, Markdown and XSS, export formats, backup validation and "no keys by default", merge import (only changed records are written), skipping records from newer versions, config files, key masking, storage migration, language pack consistency and static checks (no dead buttons, CSP, no external resources, script references), plus a loopback integration test that only listens on 127.0.0.1 (real chunked HTTP).
- `npm run test:e2e`: Chromium opens the `file://` page, walks a 31-step flow and produces 12 screenshots (Chinese and English, light and dark, desktop and phone). The real-API part uses two local fake servers (the OpenAI-compatible one requires a key; the Anthropic / Ollama one does not) and covers all three API types, HTTP 500, the merge-import regression and clearing keys. Console output is bilingual. See "Test status" in the README.
