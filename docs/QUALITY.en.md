# Quality baseline and review checklist

[简体中文](QUALITY.md) | English

[docs/CONVENTIONS.en.md](CONVENTIONS.en.md) says **how** to write a module. This document says **what counts as good enough, and how to verify it**. The core-quality line (the `core-quality` branch) checks each module against this document item by item and writes the results to [docs/reviews/](reviews/README.en.md). Module authors can also use it to check their own work before they open a PR.

Every item must be verifiable, either by an automatic check or by a unit test. "It looks fine" does not count as a pass.

## 1. Automatic checks (must pass in CI)

| Check | Local command | Notes |
|---|---|---|
| ESLint | `npm run lint` | 0 errors, 0 warnings (`--max-warnings=0`); always uses the config at the repository root (`--config eslint.config.js`), so a module's own config cannot relax the checks |
| Formatting | `npm run format:check` | Prettier |
| Sanitization scan (working tree) | `npm run sanitize` | Rules: `node scripts/sanitize-scan.js --list-rules` |
| Sanitization scan (git history) | `npm run sanitize -- --history` | Every file version in every commit, and the commit messages; warns when an author email is not a noreply address |
| gitleaks | CI only | A second secret scan; its rule set covers token formats from more providers |
| Module conventions | `npm run check:modules` | The rules in CONVENTIONS that a machine can check; see the header of `scripts/check-modules.js` |
| Unit tests | `npm test` | Unit tests of the repository scripts + each module's `npm test`; fails when coverage of the repository scripts (`scripts/*.js`) is below 90% lines, 80% branches or 85% functions |

`npm run check` runs all checks on the working tree in one go (the git history scan and gitleaks run only in CI; to check history locally, run `npm run sanitize -- --history`). Before the repository goes public, the owner runs `npm run sanitize:history -- --deny-file <private word list>` once more on their own machine (it scans all branches and adds private words such as the real environment IDs).

## 2. Data layer, backup and restore

| # | Requirement | How to verify |
|---|---|---|
| D1 | Stored structures carry a version number; when the stored version is **newer than the code**, nothing is written back and the user is asked to upgrade | Unit test: feed data with a higher version and assert that nothing is written |
| D2 | Migrations are chained one version at a time (v1→v2→v3), one pure function per step | One unit test per step, plus one that upgrades v1 straight to the latest version |
| D3 | Corrupt data (JSON that fails to parse, a wrong structure) never overwrites the original; keep a copy and tell the user | Unit test: after reading corrupt data, the original value is still there |
| D4 | Write failures (quota full, private mode, storage unavailable) are caught and reported; in the fallback memory mode, the UI says clearly "data will not be saved" | Unit test: make `setItem` throw |
| D5 | Exported backups carry a format marker, a version number, the export time and the module name | Unit test: check the export structure |
| D6 | Round trip: export → import → export again; the data parts of the two exports are identical | Round-trip unit test with Chinese text, emoji, empty values and boundary dates in the data |
| D7 | Import validates everything first (format marker, version, the fields and types of every record, unique IDs, existing references) and writes only when every check passes; if any step fails, existing data stays **byte-for-byte unchanged** | Unit test: compare the stored content before and after importing a bad file |
| D8 | An overwriting import asks for confirmation and first exports or keeps a copy of the current data automatically | UI test or manual check, recorded in the README self-test results |
| D9 | Where merge imports are supported, document how ID conflicts are handled | Unit tests cover every way a conflict can be handled |
| D10 | Date arithmetic does not depend on the time zone: do not pass `YYYY-MM-DD` strings to `new Date()` (they are parsed as midnight UTC, so time zones west of UTC, such as Los Angeles, show the previous day) | Unit test: the same results under `TZ=America/Los_Angeles` and `TZ=Asia/Shanghai` |

## 3. Algorithm correctness (shift-scheduling solvers and similar)

| # | Requirement | How to verify |
|---|---|---|
| A1 | There is an **independent validator** that checks, constraint by constraint, that a solution meets every hard constraint; it does not reuse the solver's internal code | Unit tests for the validator itself: one violating example per constraint |
| A2 | The solver checks its result with the validator before returning it; returning a result that violates a hard constraint is a severe defect | Unit test |
| A3 | Compare against brute force on small cases: generate small random instances (for example up to 4 people and up to 6 shifts) and enumerate every possible roster | When brute force finds a solution, the solver must not report that none exists; the solver's solution must pass the validator; when the solver claims an optimum, its objective value equals the brute-force optimum |
| A4 | When there is no solution, say why: which day, which shift, how many people of which role are missing, or which constraints conflict | One unit test per kind of reason |
| A5 | Results are reproducible: the same input (including the random seed) gives the same result; `Date.now` and `Math.random` are injected | Unit test: two runs on the same input give the same result |
| A6 | Edge cases: shifts that cross midnight, month end / year end / Feb 29 in leap years, no staff, no shifts, zero demand, everyone on leave, manually locked assignments that conflict with each other | One unit test per kind of edge case |
| A7 | There are size and search limits: a timing test at the agreed maximum size (for example 30 people × 31 days); beyond the limit, return "not found" or a partial result, and the page must not freeze | Performance unit test (loose threshold) + the limits stated in the README |
| A8 | Money is computed in integer cents; floating-point comparisons use a tolerance; the rounding rule is documented | Unit test |

## 4. Error handling

| # | Requirement |
|---|---|
| E1 | Never swallow errors: a `catch` either handles the error and tells the user, or rethrows it with context; where an error really can be ignored, a comment says why |
| E2 | Throw only `Error` objects (ESLint `no-throw-literal`); error messages say which input is wrong, why, and what to do |
| E3 | Users see messages they can act on; stack traces and other technical details go to the console only |
| E4 | Every Promise is handled (`await` inside `try`, or `.catch`); pages have an `unhandledrejection` fallback message |
| E5 | External input (imported files, URL parameters, API responses, data read from local storage) is always validated before use |
| E6 | Command-line scripts report wrong arguments and exit with code 2; they must never "do nothing and report success" |

## 5. Tests

| # | Requirement |
|---|---|
| T1 | All pure logic has `node:test` unit tests; to fix a bug, first write a test that reproduces it |
| T2 | Line coverage of pure-logic files is at least 90% (check with `node --test --experimental-test-coverage "test/*.test.js"`) |
| T3 | Tests do not depend on the network, the real time, execution order or the local time zone; code that uses time gets an injected clock |
| T4 | Sensitive samples in tests (keys, phone numbers, ID card numbers) are assembled at runtime, never written as complete literals |
| T5 | Tests use temporary directories, clean up at the end and leave no files in the repository |

## 6. Sanitization

| # | Requirement |
|---|---|
| S1 | Scans of the working tree and the git history report 0 hits; for a confirmed false positive, write `sanitize-allow: <reason>` on the same line or add an entry to `.sanitize-allow.json` |
| S2 | Before going public, a scan of all branches with the private word list (real environment IDs, original IDs, AppIDs, names, phone numbers, emails) reports 0 hits |
| S3 | New commits use a GitHub noreply address as the author email; the owner decides whether to deal with personal emails already in the history (see [repo-settings.en.md](repo-settings.en.md)) |
| S4 | Screenshots, sample data and test samples are all fictional |

## 7. Review process

1. When a module branch is pushed, simulate the CI merge result (`main` + the module branch + `core-quality`) in a scratch clone and run every check in section 1.
2. Read the code against sections 2–6 item by item; where a problem can be written as a test, reproduce it with a test first.
3. Fixes go on this line's own branches (`core-quality` or `core-quality-<subject>-fixes`) with a PR into the other line's branch, or into `main` once that branch has been merged (Q-26). Each fix has a regression test, and other sessions' branches are never pushed to.
4. Write the results to `docs/reviews/` in Chinese and English (index: `docs/reviews/README.en.md`): what was found, how to reproduce it, how it was fixed, and what is left for the owner to decide.

## 8. Decision log of the core-quality line

| # | Decision | Reason |
|---|---|---|
| Q-01 | `core-quality` branches off `hub/00-foundation`; its PR targets `main` and merges after #1 | This line fixes the scripts and CI that #1 introduced; `main` only had a README |
| Q-02 | Keep the foundation's technical conventions: plain JavaScript, `node:test`, zero runtime dependencies; no separate TypeScript core package | The foundation already settled D-01 and D-05, and modules never reference each other; a second stack would duplicate the main-build line, and the modules could not use it anyway |
| Q-03 | The main-build line implements the shift-scheduling solver and each module's storage (B8 and others); this line verifies them: independent validators, brute-force comparison, edge-case and round-trip tests | No duplicate work; a correctness check only means something when it is written separately from the implementation |
| Q-04 | Do not change the foundation's existing test files; new tests go into new files | Fewer conflicts with later commits from the main-build line |
| Q-05 | By default the history scan looks only at the current branch (in CI, that is the content about to be merged); `--all-refs` scans all branches | CI does not fail because of someone else's unmerged branch; the self-check before going public uses `--all-refs` |
| Q-06 | A commit author email that is not a noreply address is only a warning, not a failure | The first commit was created on the GitHub website, and rewriting history is irreversible, so the owner decides (consistent with D-04) |
| Q-07 | CI stays one job (following D-07) and only gains steps: the history scan, gitleaks and the module conventions check; Actions are pinned to commit SHAs, and Dependabot upgrades them monthly in one combined PR | No parallel jobs, so fewer Actions minutes on the private repository; pinned SHAs prevent a tag from being moved to other code |
| Q-08 | gitleaks runs from the official release binary with a SHA256 check, not through gitleaks-action | Needs no license and no extra token permissions |
| Q-09 | Lint warnings also fail, and a set of rules is added that only catches real bugs, with almost no false positives; `no-promise-executor-return` was tried, but it flagged 5 places in the UI line's code, all harmless patterns like `new Promise((r) => setTimeout(r, ms))`, so it is not enabled | "Zero lint problems" has to be enforced by CI, not left to discipline; a rule's false-positive rate is tried on the existing code first |
| Q-10 | The module conventions check counts as errors only rules that the conventions state and a machine can check; complete README sections, license files and screenshot sizes are warnings, and errors only with `--strict`; things the conventions do not say (for example that the package.json name must match the folder name) are not checked | Avoid hurting modules that are still in development; the check must not be stricter than the conventions |
| Q-11 | The module conventions check does not flag network images in mini program `.wxss` files | Background images in mini program styles cannot use local paths, only network images or base64 |
| Q-12 | A private word list hit reports only the item number and shows no character of the word | The list holds real environment IDs and similar values; showing even the first and last few characters leaks part of them |
| Q-13 | Sanitization rule regexes may not use unbounded quantifiers; a unit test enforces this | Backtracking time grows with the square of the line length, so a minified one-line file can stall CI; a bound inside the regex is more direct than limiting line length afterwards |
| Q-14 | Coverage thresholds for the repository scripts are part of `npm test` (Node's built-in `--test-coverage-*`, no c8 / nyc): 90% lines as in T2, 80% branches, 85% functions | The thresholds are below the figures at the time (about 99% / 91% / 97%; 97.4% / 90.0% / 92.7% at wrap-up), which leaves room for new small scripts while still blocking "added a script, wrote no tests" |
| Q-15 | The account name in the title that GitHub generates for web merges, `Merge pull request #N from <account>/<branch>`, is treated as account info: a rule hit is only a warning (masked), not a failure. Only real merge commits (two or more parents) with exactly this format qualify; the branch name in the title, the PR title and the body are still scanned; the private word list still checks the original text | After PR #1 was merged on 2026-12-30, the merge commit title that GitHub generated contained an account name that looks like a phone number, and from then on CI failed on every PR (from 04fb32b on). The title only appears after the merge, so no PR can change it; the only remedies are the repository settings (repo-settings.en.md) or rewriting history (D-04), the same kind of problem as author emails (Q-06). Without the downgrade to a warning, CI would stay red for good and stop being useful; the scan scope and the rules themselves were not relaxed |
| Q-16 | CI checks never skip each other: when one step fails, the other checks still run and the job still fails | On 04fb32b only the sanitization scan result was visible; gitleaks, the module conventions check and the unit tests were all skipped, so there was no way to tell whether they had problems too |
| Q-17 | The phone number rule does not treat a run of digits inside a long hex string (a commit SHA, a file hash) as a phone number: a hit is excluded when it is all digits and forms at least 32 characters together with the hex characters around it | Measured: about 0.19% of random SHA-1s contain digits that look like a phone number, so the message of the CI merge ref, `Merge <SHA> into <SHA>`, and Action SHAs updated by Dependabot would make CI fail at random; a number surrounded by Chinese text, spaces, ordinary words or a very short hex string is still a hit |
| Q-18 | Binary files are no longer skipped as a whole: the rules check the text runs inside them (at least 16 characters for images, fonts, audio, video and PDF; at least 8 for databases and other structured files), and an email hit needs an all-lowercase top-level domain; the private word list checks the whole content as UTF-8, UTF-16, latin1 and GB18030 | Reproduced by the independent review: phone numbers in databases, old-style xls files and UTF-16 CSV files without a BOM were missed entirely. Measured on 610 image, font and audio files (52MB): 0 false positives from the other rules and 12 from the email rule, all in the compressed data of font files, with mixed-case top-level domains; with this requirement only 1 is left, in a GIF, and it is a real-looking address |
| Q-19 | Zip-style archives (including xlsx / docx) and gzip are unpacked and scanned, capped at 64MB in total, 10,000 entries and 3 levels of nesting; formats that cannot be opened and encrypted entries are listed as "skipped" | Property Office Desk and other modules export Excel files; committing an export with real phone numbers by mistake is the most likely leak in this project; the caps guard against zip bombs |
| Q-20 | File paths, author and committer names and emails, annotated tag messages, and branch and tag names are all scanned. A private word list hit is a hit; a rule hit in account info is only a warning (consistent with Q-06), but in a path or a tag message it is a hit | Reproduced in review: a phone number in a file name and a private word in the domain of an author email both passed, and paths were printed to the log as they were |
| Q-21 | When the scan cannot finish (git fails, the repository is damaged, a partial clone is missing objects), it exits with code 2 and prints a one-line reason; the scanner calls git with a fixed output encoding, ignores git replace and never fetches missing objects over the network | "Did not finish" must be distinguishable from "finished with hits"; local git settings must not change the scan result |
| Q-22 | The CSP check looks at the values: default-src may only be `'self'` or `'none'`; directives that load resources, such as script-src, style-src, img-src and font-src, may not allow network sources; connect-src is not restricted (the conventions allow calls to external endpoints). Several CSPs are judged together, and one written in `<body>` does not count | Reproduced in review: even `default-src *` passed, which meant there was no check at all |
| Q-23 | HTML is read the way browsers tokenize it (the different ways a comment can end, raw text in script / style / textarea / title, unquoted attribute values) | Reproduced in review: `<!-->`, `--!>` and quotes inside inline scripts all made the checker miss real CDN scripts later in the page |
| Q-24 | `run-tests.js` gives each subproject a 300-second timeout by default; on timeout, or when the subproject ends, the processes it started (the whole process group) end with it; npm's own errors (a broken package.json, a missing test script) are shown as usual | One stuck test would use up CI's 15 minutes without showing why; ending only the direct child is not enough, because leftover processes hold the output pipe and the outer process still hangs (C-13) |
| Q-25 | Before each review round ends, a reviewer without this round's context reviews this line's own code independently; only reproducible problems count | Reviewing your own code is biased by the ideas you already have; done this way, round 3 reproduced 26 problems, while all of this line's own tests were passing before the fixes |
| Q-26 | Fixes to another line's code: fix on this line's own branch and open a PR into that line's branch; when that branch is already merged into `main`, go straight into `main`. Never push to the other line's branch | The other line can review and merge, and is not bypassed (#8 → `ui-polish`); once its branch is merged into `main`, the patch is not left stranded (#18, #19) |
| Q-27 | The previewer's storage emulation follows the limits in the official docs: 1 MB per key, 10 MB in total, `Date` values keep their type; the logic lives in the unit-testable `runtime/storage.js`, the persisted format is `{v:2, items}`, and the old format still loads | "Storage full" is the most error-prone path in the data layer and must be testable in the previewer (W-17, W-18) |
| Q-28 | `formatNumber` shows missing values as `--`; rounding shifts the decimal exponent and rounds half away from zero | Missing data must not show as 0; binary error in values such as `1.005` makes an amount one cent short (round-4 UI review D-01, D-02) |
| Q-29 | Without Prettier, `build --check` compares normalized content | Modules must not require `npm install` (CONVENTIONS §8), and the check must not be skipped either (round-4 UI review D-06) |
| Q-30 | `sync` only reports components that were deleted upstream; it never deletes them | Deleting a user's files needs a person to confirm (round-4 UI review D-07) |
| Q-31 | The root `npm run lint` always uses the root config (`eslint . --config eslint.config.js`); a module's own ESLint config is only for after the module is split into its own repository | ESLint v10 picks the nearest config for each file, and A2's own config silently switched off 23 rules in this repository (A2-L01) |
| Q-32 | Display-name regression check: `scripts/test/display-names.test.js` scans every tracked text file and fails when an old display name appears; only the repository URL is allowed | The owner asked that display names not start with a personal name; three lines develop in parallel, and people cannot keep track of this by memory. The repository URL changes only after the owner confirms |
| Q-33 | Run only one sub-agent (independent reviewer) at a time, spaced out | In round 4, 3 ran in parallel, and 2 of them were rate-limited and produced no result |
| Q-34 | The CLI output of the three repository scripts is bilingual: Chinese first, then English, separated by " / ", with paths and lists after the English; help text has a Chinese block followed by an English block. Rule IDs, options, exit codes, JSON fields and masks are unchanged | CONVENTIONS §0 requires bilingual CLI messages; keeping the original Chinese text means that existing tests asserting on Chinese text and the sample output in the docs stay valid |
| Q-35 | The shift-scheduling solver is verified as Q-03 says: the rules are first written down in words from the docs, then checked with an independent validator and brute force; a fixed-seed cross-check stays in the module's unit tests (`shift-scheduler/test/r4-quality.test.js`) | The solver's own tests could not find B8-01: before the fix, 66 of 321 solvable random projects were reported as infeasible. The cross-check keeps guarding the solver from now on |
| Q-36 | Performance tests compare how much the time grows when the input doubles (about 2× for linear, about 4× for quadratic) instead of using absolute milliseconds; dependency checks include cloud functions without lockfiles (generate a temporary lockfile during the review, then run `npm audit`) | Absolute limits fail falsely under coverage instrumentation and on slow machines (FA-01); cloud-function dependencies are installed in the cloud and stay invisible unless checked (FA-04) |
| Q-37 | After `npm test`, CI runs the subproject tests again with `TZ=America/Los_Angeles` and `TZ=Pacific/Kiritimati` (UTC−8 and UTC+14, #46). When a test needs a fixed moment, it builds it in local time (`new Date(2026, 0, 15, 9, 30)`) instead of comparing UTC-based values such as `0` or `Date.UTC` with locally formatted output | GitHub machines run in UTC, so time-zone bugs in tests only show up elsewhere: the knowledge base export test expected `1970-01-01` for timestamp 0 and failed in Los Angeles (the Muse cloud computer), where it shows `1969-12-31` |
