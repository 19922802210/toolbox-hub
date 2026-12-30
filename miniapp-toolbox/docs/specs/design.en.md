# Design (All-in-One Toolbox)

[简体中文](design.md) | English

How the toolbox layers on top of the shared base, then data structures, key algorithms and trade-offs. The base itself (configuration, demo mode, bilingual UI, AI service) is designed exactly like the open-source starter; a summary is at the end.

## 1. Layering: add files, touch the base as little as possible

Toolbox-only features live in new files; base files only get small hook-ups so the two mini programs can be merged three-way.

| New | Purpose |
|---|---|
| `pages/tools/{rmb,loan,countdown,diff,radix,color,regex,random}/` | 8 tools, each the usual `index.*` files plus pure functions in `logic.js` |
| `pages/packs/`, `pages/personalize/` | Template-pack switches and home personalization |
| `config/template-packs.js` | Packs, industry templates, preset grouping |
| `config/demo-packs.js` | Demo outputs for the industry templates (zh / en) |
| `utils/prefs.js` | Personalization settings (packs, pins, nickname): read, normalize, edit, validate |
| `utils/backup-ext.js` | Backup additions: countdowns, settings validation, app identifier |
| `utils/icons-toolbox.js` | New icons |
| `locales/merge.js`, `locales/{zh,en}/toolbox-*.js` | Copy extension layer: new sections plus a few overrides of base keys |

Hook-ups in base files: `locales/zh.js` / `en.js` merge the extension layer; `utils/icons.js` merges new icons; `utils/backup.js` calls `backup-ext`; `config/tools.js` appends 8 tools; `config/copy-templates.js` exports `build`; `services/demo.js` looks up industry demo outputs; `pages/home|copy|chat|settings|about|mine|backup` use packs and personalization.

## 2. Copy extension layer

`locales/zh.js` = the base's 8 files merged with `Object.assign`, then `mergeLocale` layers `toolbox-tools`, `toolbox-packs` and `toolbox-ui` on top. Plain objects merge recursively with the extension winning; arrays and strings are replaced whole; inputs are never mutated.

- New sections: `tool_<id>`, `packs`, `packsPage`, `personalize`.
- Extended sections: `tools` (8 names), `tpl` (14 industry templates), `presets` (3 industry presets), `home`, `settings`, `copy`, `backup`, `backupCheck`, `about`.
- Overrides: `common.appName`, `home.toolsTitle`, `home.recentEmptyDesc`, `backup.exportHint`, `about.limitNote`, `about.privacy1`.
- zh / en key parity is checked on the merged result by the base i18n tests and rule 11 of `scripts/check.js`; `tb-i18n.test.js` also checks the extension files themselves.

Trade-off: base language files stay identical to the starter and the toolbox differences sit in three files; the cost is that overridden values are not visible in the base files, hence the list above.

## 3. Template packs

```
PACKS = [
  { id: 'general',   always: true,  templateIds: the base 12, presetIds: the base 5 },
  { id: 'property',  templateIds: [safety, schedule, patrol, repair, drill, tenant], presetIds: [infosec] },
  { id: 'ecommerce', templateIds: [selling, cs, review, promo],                     presetIds: [ecom] },
  { id: 'media',     templateIds: [xhs, mptitle, live, channels],                    presetIds: [creator] }
]
```

- Industry templates share the base template structure and are built with the base `build()`; copy lives in `tpl.<id>`, so cross-language select values, demo mode, favorites and recents all work unchanged. Template ids are globally unique.
- Switches live in `settings.packs` (enabled optional pack ids). `normalizePackIds` keeps known ids, removes duplicates and fixes the order; a missing field (old data) means only the general pack.
- Active packs = `['general'].concat(packs)`. `templatesFor` / `presetsFor` filter by active packs; `getAnyTemplate` ignores the switches so existing drafts and favorites still open.
- Copy studio: `filterTemplates` keeps the base category and keyword filters, `groupRows` groups by pack and hides empty groups; `?pack=<id>` shows one enabled pack.
- Chat presets: `promptList` / `resolvePromptId` / `systemPromptText` accept `packIds` (default: general only, same as the base). When a pack is switched off, sessions using its preset fall back to the general assistant, but the stored `promptId` is kept and returns when the pack is switched back on.
- Home entries: each enabled optional pack adds an entry to `/pages/copy/index?pack=<id>`.
- "Information security review" lives in the property-security pack: that job often handles residents' phone numbers, ID numbers and licence plates, so checking notices and spreadsheets before sending is most useful there. The general pack keeps the starter's presets (the starter has "Proofreading" in that slot). Every optional pack has one preset, so the mechanism is the same for all three.

## 4. Personalization (`utils/prefs.js`)

| Field | Shape | Default | Normalization |
|---|---|---|---|
| `settings.packs` | `string[]` | `[]` | Known optional pack ids only, deduplicated, fixed order |
| `settings.pins` | `string[]`, `tool:<id>` or `copy:<template id>` | 7 defaults | Missing field → defaults; empty array means the user removed everything; unknown and duplicate entries dropped; at most 8 |
| `settings.nickname` | `string` | `''` | No line breaks or surrounding spaces, at most 12 characters (Unicode code points); too long is reported on save, never silently cut |

- Pins of templates whose pack is off stay in `pins` but are hidden on the home page (`visiblePins`); the personalization page marks them "hidden for now".
- Default pins: RMB in words, loan calculator, countdown, random draw, QR code, unit converter, weekly report — seven plus an "add" cell make exactly two rows.
- All three are written through `storage.patchSettings`, so the storage module is unchanged and backups already include them via `settings`.

## 5. Countdown data

```
storage key 'countdowns' = { v: 1, items: [ { id: 'cd_xxx', title, date: 'YYYY-MM-DD', repeat: 'none'|'yearly', pinned, createdAt, updatedAt } ] }
```

- Limits: 50 items; at most 3 pinned (home cards); titles up to 20 characters; years 1900–2100.
- `normalize`: empty or malformed → empty list; early array-only data migrates to `{v, items}`; invalid entries and duplicate ids are dropped; excess pins are unpinned.
- Corrupt data (a stored value that fails validation): the page shows what it can read and warns; before the next save the original value is copied to `countdowns:broken` instead of being overwritten.
- Day counts use UTC date arithmetic on local calendar dates (like the date-difference tool, avoiding DST); yearly items use the next occurrence on or after today; Feb 29 maps to Feb 28 in common years; `nth` is the anniversary number.
- Order: today → upcoming (nearest first) → past (most recent first).

## 6. Backup extensions (`utils/backup-ext.js`)

- Export: `data.countdowns` (`null` when empty); personalization is already in `data.settings`. `app` becomes `miniapp-toolbox`; file name `toolbox-backup-<time>.json`.
- Import validation: `prefs.validateSettings` (types and lengths of the three fields) + `countdown.validateStore`; `app` accepts `miniapp-toolbox` and `cloudbase-miniapp-ai-starter` (a starter backup is a subset). Missing fields (old backups) are valid and use defaults.
- Overwrite import: keys missing from the backup are cleared (same "overwrite" meaning as the base); a failure part-way uses the base rollback.
- The summary gains a "N countdowns" line (hidden when N is 0, so old backups show the base summary).

## 7. Key algorithms of the 8 tools

**RMB in words (rmb)**: string processing only, never floating point. The integer part is scanned in groups of four digits; a `zero` flag remembers unwritten zeros and emits one "零" before the next non-zero digit; "万" / "亿" are written only for groups with a non-zero digit. Decimals: "整" when the amount stops at yuan, nothing when it stops at jiao; "零" after yuan when jiao is 0 but fen is not. Where the standard allows two spellings (1680.32, 107000.53) the shorter one is used. At most 12 integer digits; beyond that only thousands separators are shown. More than two decimals are accepted only if the extra digits are zeros.

**Loan (loan)**: integer arithmetic in fen. Equal installments `M = P·r·(1+r)^n / ((1+r)^n − 1)` rounded to fen, interest per period `round(balance × r)`, principal = M − interest, the last period clears the balance; equal principal uses `round(P / n)` with the last period absorbing the remainder. Rows therefore add up exactly; the total interest differs from the shortcut `M × n − P` by about 1 yuan, which the page explains in a "last period (incl. rounding)" row. Limits: 1 billion yuan, 600 periods, 36% annual rate.

**Text diff (diff)**: strip the common prefix and suffix, then run Myers O((N+M)·D) on the middle, saving the V array for `k ∈ [-d, d]` at each step for backtracking (O(D²) memory). Above D = 1000 it falls back to "delete all + insert all" (still correct, less granular) and says so. Limits: 3000 lines or 60000 characters per side; at most 1500 rendered lines. Lines map to integer keys first (after the optional trim / case-insensitive normalization) for faster comparison.

**Radix (radix)**: with `BigInt`, accumulate and `toString(base)`; without it, long division digit by digit (O(L²)). Randomized tests compare both paths. No `10n` literals, so the DevTools ES6→ES5 transform never chokes. The value limit is 1024 binary digits, so any result can be pasted back; inputs also have a coarse 1100-character limit.

**Color (color)**: WCAG 2.1 relative luminance (linearized sRGB, weighted) and contrast `(L1 + 0.05) / (L2 + 0.05)`. Levels are judged on the raw value (4.499 is not AA) and displayed rounded down to two decimals, so "4.50" never shows next to a failing grade. HSL is shown rounded, so round trips with RGB may differ by a few units.

**Regex (regex)**: JavaScript regexes have no timeout and a stuck `exec` cannot be interrupted, so patterns are checked statically before running. The pattern is parsed into atoms / groups / assertions, character sets are approximated with a 0–127 bitmap plus a "non-ASCII" flag, and three risky shapes are rejected:

1. Nested quantifiers: a repeated group (`*`, `+`, `{n,}` or an upper bound ≥ 10) that starts or ends with a variable-length element able to consume the neighbouring iteration's first / last character, e.g. `(a+)+`, `(\w+\s?)*`, `(.*a){20}`; `(\.[\w-]+)+` starts every iteration with "." and is allowed.
2. Alternatives inside a repeated group that can match the same character: all-atom alternatives overlapping (`(a|a)*`, `(\w|\d)+`, `(a|aa)+`), or an alternative that is a repetition of other single-atom alternatives (`(a|b|ab)*`).
3. Adjacent unbounded atoms (separated only by optional atoms) that can match the same character: `\d+\d+`, `.*.*`, `\d+\s?\d+`.

Runtime guards: 10000-character text, at most 200 listed matches, a 300 ms budget checked between global matches; empty matches advance one position (skipping surrogate pairs in `u` mode). The check is heuristic; tests list shapes that must be rejected and common safe patterns that must not be.

**Random (random)**: the page awaits `wx.getRandomValues` for enough bytes and the pure functions only consume bytes. For `[0, n)` each draw reads 4 bytes as an unsigned 32-bit value and rejects values `≥ 2^32 − 2^32 mod n` to remove modulo bias. Draws use a partial Fisher–Yates shuffle; unique random numbers shuffle when the range is ≤ 10000 and use set rejection otherwise; when bytes run out the user is asked to tap again.

## 8. Page states and accessibility

- Pages with asynchronous or failing reads (countdown, packs, personalization) have loading, empty and error (with retry) states; pure calculators have no asynchronous source and only show empty hints and error messages.
- Double-click protection: save, delete, copy and generate go through `$lock`; destructive actions (delete a countdown, restore default pins) ask for confirmation.
- Inputs and icon buttons have `aria-label`; toggle chips have `aria-role` / `aria-checked`.
- Styles only use theme variables; sample text on the color tool's swatches is fixed white and black (the contrast is computed against those), and diff highlight colors are given per theme.
- WeChat style v2 gives `<button>` a default width of 184px; `app.wxss` restores full-width `.btn` buttons with a higher-specificity rule, and new pages keep buttons inside the `.acts` flex container.

## 9. Base design summary (same as the starter)

- Configuration: `config.example.js` (placeholders) → copied by the user to `config.js` (ignored via `/config.js`); `utils/config.js` reads it and falls back to the example file, which means demo mode.
- Demo mode: `services/ai.js` does not call CloudBase; chat and copy return replies chosen by `services/demo.js` (industry templates use `config/demo-packs.js`), images are local placeholders.
- Bilingual UI: `t()`, `dict()` and `localized()` in `utils/i18n.js`; pages use `createPage({ i18n: [sections] })`; the language preference is `settings.lang`.
- Not verified: WXML rendering and device APIs (see "Self-test results" in the README).
