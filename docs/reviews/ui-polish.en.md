# Review · UI line (`ui-polish`, PR #2)

[简体中文](ui-polish.md) | English

- Scope: commit `1082604` (`design-system/` and `tools/wx-preview/`, 64 files).
- Method: merge `ui-polish` into a temporary copy of `core-quality` and run all checks (lint, formatting, the history sanitization scan, the module conventions check, both lines' unit tests); then read the high-risk code (local server, storage, HTML assembly, external downloads) and reproduce every problem that can be reproduced, with the original code, in a temporary directory.
- Fixes: this line does not change the UI line's branch. The patch for `tools/wx-preview/serve.js` is posted in a comment on PR #2 and was verified on the original branch (ESLint, Prettier and the folder's 23 unit tests pass; every reproduction case now returns 403 / 404 / 400). The rest are suggestions.

## Merge check

| Check | Result |
|---|---|
| ESLint (including this line's new rules) | 0 errors, 0 warnings. `no-promise-executor-return`, which this line first tried to add, flagged 5 harmless patterns here and has been removed (decision Q-09) |
| Prettier | Pass |
| Sanitization scan (working tree + history) | 0 hits |
| Module conventions check | `design-system`: 0 errors, 0 warnings |
| Unit tests | `design-system` 16, `tools/wx-preview` 23, repository scripts 75; all pass |

## Findings and fixes

| # | Severity | Problem | Reproduction | Fix |
|---|---|---|---|---|
| U-01 | high | `safeJoin` in `serve.js` only compares string prefixes: when the preview root is `…/mini`, `/__mp/..%2fmini-private%2fconfig.js` reads files from the neighboring `mini-private` folder | The original returns 200 and the file content | Patch: include the path separator in the comparison |
| U-02 | high | `decodeURIComponent` is outside the `try`: a request with a bad encoding such as `/__mp/%E0%A4%A` throws an uncaught exception, and the preview server exits | The original process crashes | Patch: move decoding into the `try`; bad encodings return 400 |
| U-03 | medium | A request for a subfolder under `/__wxp/fonts/` leaves the read stream's `EISDIR` error unhandled, and the process crashes; a request for `/__wxp/` returns 500 with the full stack trace | The original process crashes / 500 | Patch: send regular files only, and end the response when the read stream fails |
| U-04 | medium | `Host` is not checked. The server listens only on 127.0.0.1, but if you visit a malicious page while the preview is running, the page can use DNS rebinding to read any file in the preview folder, including the real local `config.js` (AppID, environment ID) | The original returns 200 for a request with `Host: evil.example` | Patch: accept only `127.0.0.1`, `localhost` and `[::1]`; return 403 for anything else |
| U-05 | low | A 500 response sends the full stack trace to the browser, including local absolute paths (which often contain the user name); these easily end up in screenshots | See U-03 | Patch: the browser gets only the error message, with the local path prefix removed; the stack trace is printed in the terminal |
| U-06 | low | `richNodes` in `builtins.js` keeps `on*` event attributes and `javascript:` links. The real mini program rich-text does not support events; when external content such as an AI reply is previewed, these attributes run in the preview page (same origin as the previewed files) | Confirmed by reading the code | Suggestion: allow only listed attribute names (class, style, src, alt, width, height and so on), and drop `on*` and `javascript:` |
| U-07 | low | `runtime/core.js` runs inline WXS with `new Function`. There is an inline eslint comment, but no note at the top of the file (CONVENTIONS §3 says "developer tools excepted, with a note at the top of the file") | Confirmed by reading the code | Suggestion: add a one-line note at the top of the file |
| U-08 | low | Running plain `node --test` (without arguments) in `tools/wx-preview` treats `test/fixtures/mini/*.js` as test files and reports 3 failures; `npm test` passes a glob and is not affected | Reproduced with the original | Suggestion: move the sample mini program out of `test/`, or say in the README to use `npm test` |
| U-09 | low | `parseColor` in `scripts/build.js` only understands `#rrggbb` and `rgb()/rgba()`; for a token written as `#fff`, `#rrggbbaa` or `hsl()` it returns `null`, and `flatten` then throws a `TypeError` that does not say which token is wrong | Confirmed by reading the code | Suggestion: fail right away on a format it does not understand, and include the token name |
| U-10 | low | `setup-fonts.js` downloads fonts from GitHub's `raw/main` without checking a hash, and redirects may go to any host | Confirmed by reading the code | Suggestion: pin the URL to a commit and check the SHA-256 after downloading |

## What is done well

- `dl-ui.js` builds the UI with `textContent` / `createElement` throughout and has `escapeHtml` where HTML has to be assembled; reading and writing the theme preference is wrapped in `try`, so disabled storage causes no error.
- The contrast check uses the WCAG 2.1 formula (sRGB linearization, weights 0.2126 / 0.7152 / 0.0722, (L1+0.05)/(L2+0.05)); translucent colors are first composited onto the background; the 32 rules run as part of `npm test`.
- The preview server listens only on 127.0.0.1 and sends `Cache-Control: no-store`.

## Round 2 re-check (2026-12-30, `ui-polish` at `e7b90fb`)

In `77a6b0e` the UI line fixed U-01 to U-08 and U-10 as this report describes, and added 7 regression tests in `serve.test.js`. This round read the fixed code item by item and, the way CI does it, built a local merge ref of "`main` `7909c5f` + `e7b90fb`" to run all checks: lint, formatting, the history scan, gitleaks, the module conventions check, and the design-system and wx-preview unit tests all pass.

| # | Re-check result |
|---|---|
| U-01 to U-05 | Fixed; the code matches this line's patch. On the new code, the original reproduction cases return 404 / 400 / 404 / 403 / an error message without the local path, respectively |
| U-06 | Now only listed tags and attributes are allowed, and string content is first parsed into an inert document with `DOMParser`. The URL check can still be bypassed, though; see U-11 |
| U-07, U-08, U-10 | Fixed |
| U-09 | Fixed: `#rgb` and `#rrggbbaa` parse; any other form makes `tokenColor` fail with the token name |

New findings:

| # | Severity | Problem | Reproduction | Suggestion |
|---|---|---|---|---|
| U-11 | medium | rich-text's `safeUrl` decides the protocol with the regex `/^\s*(javascript\|vbscript\|data:text\/html)/i`. When browsers parse a URL, they first remove tabs and newlines in it and ignore leading control characters, so `java\tscript:`, `java\nscript:` and `javascript:` with a leading `\u0001` all get through, and they run in the preview page (same origin as the previewed files) when clicked | Parsing each sample with the WHATWG URL parser (the same rules browsers use): 6 of 11 samples are let through, although browsers actually treat them as `javascript:` / `data:` | Do not match protocols by hand; use `new URL(v, location.href)` and let only `http:` and `https:` through, plus `data:image/(png\|jpeg\|gif\|webp)` for `src`. This line verified this approach: all 28 bypass samples are blocked, and relative URLs, external links and image data URLs pass as usual |
| U-12 | low | `design-system/scripts/sync.js` puts `--components` names straight into paths. Names like `../xxx` currently fail with an error because no `index.json` is found, so nothing outside is read or written, but only by luck | `--components ../../../../etc` → "no such component"; nothing is written to the target folder | Validate the name against `/^dl-[a-z0-9-]+$/` first, then build the path |

The suggested code and the reproduction for U-11 are posted in a comment on PR #2.

## Round 3 re-check (`ui-polish` at `4713293`)

| # | Re-check result |
|---|---|
| U-11 | Fixed (`41f6df4`): the new `runtime/safe-url.js` decides the protocol with the URL parser. This line tested it with the same 28 bypass samples, and all are blocked; relative URLs, external links and image data URLs pass as usual |
| U-12 | Fixed (`84b230a`): component names are validated against `/^dl-[a-z0-9-]+$/` before the path is built |

## Status

U-01 to U-12 are all fixed and passed the re-check. After the UI line merged into `main` through #6 and #9, this line ran all checks again on the merged code (`7d91fe2` on `main` plus the rename commit from #25): lint, format, sanitization scan including history, module conventions check, and the unit tests of the root and all 8 subprojects all pass (2026-12-30).
