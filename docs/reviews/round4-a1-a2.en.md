# Review, round 4 · All-in-One Toolbox (A1) and CloudBase AI Starter (A2)

[简体中文](round4-a1-a2.md) | English

- Scope: `miniapp-toolbox/` and `cloudbase-miniapp-ai-starter/` on the `hub/a2-miniapp-ai-starter` branch at `ede30e4` (which includes A1 commit `972c595`).
- Focus: algorithm correctness, the data layer (backup import and export, storage limits) and error handling.
- Method: a reviewer without this round's context reviewed the code on their own (decision Q-25), and every finding was reproduced by running the code on Node 22. This line spot-checked the reproductions and reviewed the patches. The date tools were run under five time zones: `Asia/Shanghai`, `America/Los_Angeles`, `Pacific/Kiritimati` (UTC+14), `Pacific/Pago_Pago` (UTC−11) and `UTC`.
- Result: 10 problems in A1 and 10 in A2, 8 of which are the same bugs in code the two modules share. 17 are fixed, A1-04 is partly fixed, and 2 are product decisions left open. The fixes reached `main` through #18 and #19 with 20 new regression tests; each fails before its fix and passes after it.
- After the fixes: A1 has 453 unit tests (was 442) and A2 has 350 (was 341), all passing; `scripts/check.js` passes all 12 rules in both modules; linting both modules with the repository root's ESLint config reports 0 problems.

## A1: All-in-One Toolbox (`miniapp-toolbox/`)

| # | Severity | Problem | Status |
|---|---|---|---|
| A1-01 | high | After clearing chat history in Settings, or importing a backup, the Chat tab still shows the old conversation; the next question and reply each show "会话不存在" (session not found) and neither is saved (`onShow` in `pages/chat/index.js` never re-reads storage) | Fixed: on show, the page checks that the current session still exists and has the same message count, and reloads otherwise. Tests: `chat: after clearing chat history in Settings, new messages are saved`, `chat: after importing a backup from another phone, new messages are saved` |
| A1-02 | medium | A backup whose gallery id is `constructor`, `toString` or `__proto__` imports "successfully" but stores null or {}; from then on the backup page, the image page and clearing images all fail, and the user cannot recover in the app (`utils/backup.js` looks ids up in a plain object) | Fixed: lookup through a `Map`. Test: `backup import: gallery ids such as "constructor" do not corrupt the gallery` |
| A1-03 | medium | The JSON tool silently changes numbers: `12345678901234567890` → `12345678901234567000`, `1e400` → `null`, 2^53+1 loses its last digit | Fixed: numbers whose value would change are written back as typed when formatting or minifying. Test: `json: numbers beyond JS precision are kept as written` |
| A1-04 | medium | The regex tool's freeze guard lets through patterns that hang the page for 4–5 s or more, such as `^(.*?,){9}P`, `(a+){2,9}$` and `(\w+)\s*(\w+)$` | Partly fixed: nested quantifiers whose outer group repeats 2 or more times, and adjacent quantifiers wrapped in groups, are now blocked. `.*,.*;`, `.*a.*a.*b` and `\d+.\d+%` still freeze; see below. Tests: `regex: nested quantifiers with a small fixed outer count are blocked`, `regex: adjacent quantifiers wrapped in groups are blocked` |
| A1-05 | medium | The AI input guard counts emoji, Thai, Cyrillic and CJK Extension B characters at a third of a token or less: 84,000 Thai characters pass as 28,000 tokens (`utils/token.js`) | Fixed: every non-ASCII character counts at least 1 token and ASCII still counts 1 per 3 characters; estimates for Chinese and English are unchanged. Test: `input guard: emoji, Thai and CJK Ext-B count at least 1 token each` |
| A1-06 | low | When storage is full, changing the model, prompt, rounds or temperature on the chat page updates the screen but saves nothing, with no message | Fixed: a failed save shows the storage-full message. Test: `chat: changing model, rounds or temperature shows an error when storage is full` |
| A1-07 | low | Every "share as file" backup export creates a new file of up to 5 MB that is never deleted, using the 200 MB of local file space shared with generated images | Fixed: the local file has one fixed path and is overwritten; the shared file name still carries the time. Test: `backup export: one local file is reused, the shared name keeps the time` |
| A1-08 | low | The case tool's Title Case turns `École` into `école` | Fixed: the first character after a separator is capitalized, not only a–z. Test: `case: title case capitalizes non-ASCII initials` |
| A1-09 | low | A JSON error at an emoji shows half the character, "�" | Fixed: the whole code point is shown. Test: `json: the error message shows the whole emoji` |
| A1-10 | low | An overwrite import drops local image records that are not in the backup but leaves their files on disk, using space and unreachable | Not fixed: deleting those files after a successful import, or keeping local images, is a product decision |

## A2: CloudBase AI Starter (`cloudbase-miniapp-ai-starter/`)

| # | Severity | Problem | Status |
|---|---|---|---|
| A2-L01 | low | The module's own `eslint.config.js` made the root `npm run lint` apply only lenient rules to this folder (ESLint v10 picks the nearest config per file, so 23 rules such as `eqeqeq`, `prefer-const` and `no-eval` did not apply). Under the root config there were 4 `prefer-const` errors | Fixed the 4 errors; the root lint now always uses the root config (Q-31) |
| A2-01 to A2-08 | high to low | The same as A1-01, A1-02, A1-03, A1-05, A1-06, A1-07, A1-08 and A1-09, in A2's copies of the shared code | Fixed the same way; 9 regression tests with the same titles as in A1 |
| A2-09 | low | The same as A1-10 | Not fixed, for the same reason |
| A2-L02 | low | The template's own CI (for the split-out repository) pins actions by tag (`actions/checkout@v7`), while the root CI pins commit SHAs (Q-07) | Suggestion, not changed: tags are easier to read in a template; main-build decides |

Apart from A2-L01, no bug was fixed in one copy but left in the other. After the fixes, A2's JSON tool, token estimate, case tool and `services/ai.js` are byte-identical to A1's again.

## Not fixed: reasons and suggestions

- **The remaining A1-04 patterns**: in these, a required separator can be matched by either of the two neighbouring quantifiers. A static rule that blocks them would also block everyday patterns like `.*foo.*`. Real protection means running the user's pattern in a Worker (`wx.createWorker`) and calling `terminate()` after 300 ms. That needs a worker script, an `app.json` change and a new page flow, so it fits the next version.
- **A1-10 / A2-09**: an overwrite import could delete the files of dropped records after it succeeds (never before, because a failed import rolls back), or it could keep local images. Deleting user files does not belong in a review patch.
- **Duplicate JSON keys**: `{"a":1,"a":2}` becomes `{"a":2}`, following `JSON.parse`; keeping them needs a token-level formatter.

## Checked, no problem found

- Backup import (both modules): empty text, malformed JSON, another app's backup, a wrong or future version, wrong types (`favs: "oops"`, `sessions: [null]`, session id `../x`) are rejected and leave data unchanged. A storage-full failure in the middle of an import, and a session over the soft limit, both roll back to byte-identical data. Input over 5 MB is rejected.
- Export → import round trip: all 11 keys (A1) and 10 keys (A2) come back identical, including template packs, pinned tools, nickname, language, countdowns, drafts and usage. No `Date` objects are stored; all times are numbers.
- `__proto__` / `constructor` keys in the backup root, `data`, settings, messages and drafts do not pollute `Object.prototype`.
- RMB uppercase: 1001, 10010, 100000001, 0.05, 10.05, 20000000001.01, negatives, full-width digits, `¥1,234.56` and the maximum 999,999,999,999.99 are correct; `1e21`, `12abc`, `0.1+0.2`, an empty string and more than two decimals are rejected.
- Loans: for equal installments and equal principal, the principal sums to the loan amount exactly in cents and the interest sums match the total interest; a 0% rate works; out-of-range months and rates are rejected.
- Countdowns, date differences and timestamps: identical results in the 5 time zones for 8 "today" values, including 00:05, 23:55 and the Los Angeles DST days; Feb 29 anniversaries, month ends and crossing midnight are correct; local times that do not exist are rejected.
- Radix conversion: on 300 random numbers of up to 300 digits, the big-number path and the digit-division path agree; 2^53+1 is exact.
- Random draws and passwords: drawing 1–7 70,000 times gives chi-square 5.33 (6 degrees of freedom); positions in a draw are uniform; bounds are inclusive; asking for more than the range is rejected. Passwords use `wx.getRandomValues` and fall back to `Math.random` with a visible note.
- Text diff: 3,000 random small cases match an LCS reference with 0 differences; 3000 × 3000 lines take at most 15 ms; more than 3,000 lines shows a message.
- Base64, URL encoding, colors, units, word count: quick checks pass.

## Sanitization check

The patches and new tests contain no real IDs, keys, phone numbers or e-mail addresses; samples are built at runtime. `npm run sanitize -- --history` reports 0 hits, and gitleaks finds nothing.
