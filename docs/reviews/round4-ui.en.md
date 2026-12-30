# Review, round 4 · UI line: mini program previewer and design system

[简体中文](round4-ui.md) | English

- Scope: `tools/wx-preview/` (WXML / WXSS parsing, bundling, runtime, storage emulation, CLI) and `design-system/` (number formatting, sparklines, throttling, the `build` / `sync` scripts) on the `ui-polish` branch at `4713293`.
- Method: a reviewer without this round's context reviewed the previewer's parsers and runtime on their own (decision Q-25), and this line reproduced every finding. This line reviewed the storage emulation, the design system and the CLI. Only problems reproduced in Node 22 or headless Chromium count. Expected behavior comes from the official WeChat docs and the glass-easel source.
- Result: 25 problems, all fixed, with 30 new regression tests (12 + 9 in the previewer, 9 in the design system). The fixes were made on the `core-quality-ui-fixes` branch, merged into `ui-polish` through #8, and reached `main` with the UI line's #9.
- After the fixes: 62 previewer and 68 design-system unit tests pass; the demo mini program audit finds 0 ✗ in 116 tappable elements; the browser smoke test passes.

## Previewer: parsers and runtime (W-01 to W-15)

| # | Severity | Problem | Fix | Regression test |
|---|---|---|---|---|
| W-01 | high | A `<!` that is not `<!--` (`<!DOCTYPE>`, a `<!- typo -->`) loops the parser forever and hangs the preview server | Stop only at `<!--` and always move forward | `parse must not loop forever on <!DOCTYPE> or <!- typo -->` |
| W-02 | high | Every parent `setData` treats object / array properties as changed, so child observers re-run; when an observer calls `triggerEvent`, the main thread never returns | Compare object properties by a JSON snapshot (an approximation of WeChat's path tracking) | browser only |
| W-03 | high | Member access in `{{ }}` is not optional-chained: with `user` undefined, `{{user.name \|\| "guest"}}` gives an empty string and `wx:if="{{!user.vip}}"` renders nothing | Rewrite `.`, `[` and `(` after an operand into optional chaining at compile time | `member access is auto optional-chained` |
| W-04 | high | One malformed expression (`{{ count + }}`) makes the whole bundle a syntax error: every page is blank and `__wx.errors` stays empty | Check expressions at compile time and warn in Chinese and English with file and line; check each file's syntax when bundling, so a broken file only loses itself | `one malformed WXML expression does not break the whole bundle` |
| W-05 | high | A property `observer` does not fire for the initial value or when the component's own `setData` changes the property | Fire it when the initial value differs from the default, and on `setData` of a property | `property observer fires for initial values and this.setData` |
| W-06 | medium | Removing or switching a `wx:if` sibling recreates the components after it and loses their state | Implicit keys for each if-branch; implicit keys in lists include the index | browser only |
| W-07 | medium | Object properties share a reference with the parent: the child's `setData({'todo.done':true})` changes the parent page's data | Deep-copy on the way in | `object properties are passed by value` |
| W-08 | medium | rpx / vh conversion rewrites selectors, `url()` and strings (`.h-100vh` drops the whole rule); the regex is cubic, 12.9 s for 4,000 digits | Convert numbers in values only, skip strings and `url()`; linear regex | `rpx and vh are converted only in values` |
| W-09 | medium | Directories named `test` / `tests` / `__tests__` are skipped at every depth, so `pages/test/index` is blank with no warning | Skip them only at the mini program root | `pages inside a directory named test are bundled` |
| W-10 | medium | Exceptions inside `{{ }}` (for example a failing WXS function) are swallowed: the UI shows an empty string and nothing is reported | Report through `reportError`, once per message | `errors thrown in WXS functions are reported, not swallowed` |
| W-11 | low | `mut-bind` is not mutually exclusive: in the official example, tapping the inner view calls three handlers | Skip later `mut-bind` handlers after the first one ran | browser only |
| W-12 | low | Observers without `**` fire on deeper writes | Only `.**` watches sub-fields | `observers without ** do not fire for deeper writes` |
| W-13 | low | `parse` is quadratic: 930 KB of WXML takes 17.7 s | Count lines incrementally; 930 KB now takes 51 ms | `line numbers stay linear-time on large files` |
| W-14 | low | `event.mark` stops at the current target and misses ancestors' marks | Merge marks along the whole composed path | browser only |
| W-15 | low | `@import`: a file imported by two sibling files is inlined only once; a final `@import` without `;` is dropped | Cut only real cycles; inline the final `@import` | `a file imported by two siblings is inlined at both places`, `@import at end of file without a semicolon is still inlined` |

The four "browser only" items depend on real DOM events and the component tree. They were reproduced, and the fixes confirmed, with probe pages in headless Chromium, not as Node unit tests.

## Previewer: storage emulation and CLI (W-16 to W-18)

| # | Severity | Problem | Fix | Regression test |
|---|---|---|---|---|
| W-16 | medium | `audit.js` does not exit when the browser fails to launch: the preview server stays open and CI hangs until its timeout | Close the server, then exit | `audit.js exits when the browser cannot launch` |
| W-17 | medium | Storage emulation has no size limits: the official 1 MB per key and 10 MB total do not apply, so "storage full" paths cannot be tested in the previewer | New `runtime/storage.js`: `setStorageSync` throws over the limit and keeps the old value; overwrites count the difference | `a key over 1MB fails and keeps the old value`, `total over 10MB fails; overwrites count the difference` |
| W-18 | medium | Storage turns `Date` into a string; errors for unsupported types, circular values and empty keys are unclear; failures to persist to the browser are silent | Keep `Date` values; clear error messages; warn once when persisting fails while data stays usable in memory; persisted format `{v:2, items}`, the old format still loads | `top-level Date stays a Date`, `clear errors for unsupported values and keys`, `persistence failure warns once, data stays in memory` and 3 more |

## Design system (D-01 to D-07)

| # | Severity | Problem | Fix | Regression test |
|---|---|---|---|---|
| D-01 | medium | `formatNumber(null)`, `''` and `false` show `0`, so missing data looks like a real zero | Missing values show `--` | `missing values show "--" instead of "0"` |
| D-02 | medium | Rounding suffers from binary error (`1.005` → `1.00`); `-0.0`; `toFixed` throws RangeError for decimals outside 0–20 | Decimal rounding (half away from zero) by shifting the exponent; negative zero shows as 0; decimals clamped | `decimal rounding is not affected by binary error`, `negative zero, out-of-range decimals, huge and tiny values` |
| D-03 | low | `throttle(fn, 0)` still throttles; after the system clock moves backwards, taps are ignored for a long time | 0 disables throttling; a clock moved backwards restarts the timer | `throttle: 0 disables it; a clock moved backwards resets` |
| D-04 | medium | Sparklines draw `null` and `''` as 0, so missing points look like a crash to the bottom | Missing values become gaps | `chart: null, "" and booleans are gaps, not zeros` |
| D-05 | low | `Math.min.apply` overflows the call stack at 200,000 points | Find min / max with a loop | `chart: large arrays do not overflow the call stack` |
| D-06 | medium | In a standalone copy of `design-system` (without the repository root's Prettier), `build --check` always fails | Without Prettier, compare normalized content; real content changes still fail | `build --check ignores formatting only`, `standalone copy` |
| D-07 | low | `sync --components` with an empty value exits 0 and does nothing; `--check` misses components that were deleted from the design system | Empty value is a usage error; deleted components are listed by `--check` (reported, never deleted) | `sync: empty --components, removed components` |

## Not covered in this round

- Event payloads of built-in components, lifecycle order of pages and components, encoding of page query strings, argument checks in `shoot.js` / `web-shot.js`: the third reviewer was rate-limited and did not finish.
- Commits after `4713293` (`doctor.js`, the `lang=en` English emulation).

## Decisions in this round

- Fixes to another line's code are made on this line's own branch, with a PR into that line's branch (#8 → `ui-polish`). This line does not push to other lines' branches or bypass them with a PR straight into `main` (Q-26).
- Storage emulation follows the limits in the official docs, with the logic in the testable `runtime/storage.js` (Q-27).
- `formatNumber` shows missing values as `--` and rounds in decimal (Q-28).
- Without Prettier, `build --check` compares normalized content instead of requiring `npm install` in the module (Q-29).
- `sync` only reports components deleted upstream; it never deletes them (Q-30).

## Sanitization check

The fixes and new tests contain no real IDs, keys, phone numbers or e-mail addresses. `npm run sanitize -- --history` reports 0 hits, and gitleaks finds nothing.
