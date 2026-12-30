# Review, round 4 · Shift Scheduler (B8)

[简体中文](round4-b8.md) | English

- Scope: `shift-scheduler/` on `main` at `7d91fe2`: the solver, infeasibility diagnosis, validator, import / export and the CLI.
- Focus: whether every roster the solver returns really meets all hard rules; whether it always finds a roster when one exists, and says honestly where it stopped when it does not; whether minimal conflict sets really conflict and are really minimal; whether relaxation suggestions really work.
- Method: the rules were first written down in plain words from the README and `docs/algorithm.md` only. From that text we wrote an independent validator (it does not use the module's `validator.js`, `compile()` or the solver's propagation) and a brute-force search, and compared the solver, the diagnosis and the suggestions with them on 1,700 seeded random tiny projects. Every finding was reproduced by running the code on Node 22, and also on a 7-day project (the shortest period the UI allows). Boundary inputs, the CLI, determinism and performance, and import / export round trips were checked as well. The unfinished lock patch from the interrupted first attempt was kept only after reproducing, on the original code, the bug it fixes.
- Result: 9 findings (1 high, 1 medium, 7 low). 8 are fixed; 1 is a design trade-off left open. The fixes are on the `core-quality-b8-fixes` branch, PR #32 into `main`. The patch changes 6 files under `shift-scheduler/` and adds one test file, `test/r4-quality.test.js`, with 9 tests. The 8 bug tests fail before their fixes and pass after them; reverting any single fix makes its test fail. The 9th test is a fixed-seed cross-check that keeps guarding the solver.
- After the fixes: 131 unit tests (was 122), all passing; ESLint reports 0 problems; Prettier passes on the changed files; `node scripts/check-modules.js` reports 0 errors in 7 modules; `node scripts/sanitize-scan.js` reports 0 hits.

## Findings

| # | Severity | Problem | Status |
|---|---|---|---|
| B8-01 | high | When propagation has already assigned a locked cell, the solver reports "proven infeasible" (`proof: 'root'`) for a project that has a roster. `solver.js` first propagates at the root (a shift with exactly as many candidates as it needs gets them all), then assigns each locked cell; assigning an already assigned cell fails. The diagnosis uses the same search, so it shows a minimal conflict set marked "verified one by one" that is not a conflict, and the suggestion checks go wrong with it. Repro: 2 people, 7 days, one early shift needing 1 person a day; Zhang San is on leave on Mar 3 and Li Si is locked to the early shift on Mar 3 (the normal "lock cells and re-solve" flow). The original code reports infeasible with the conflict set "Li Si's lock + Zhang San's leave + that day's demand"; brute force finds a roster. On random projects the original solver called 66 of 321 solvable projects infeasible | Fixed: the first attempt's patch is kept; a locked shift that propagation already assigned is skipped. Test: `solver: a locked cell already forced by propagation still solves` |
| B8-02 | medium | The night-total check assumes each person works at most one night shift a day. With "up to 2 shifts a day" on and two night shifts that fit in one day (first half 22:00–02:00, second half 02:00–06:00, minimum rest off), one person can legally work both every night, yet the check reports "night shifts need 14 assignments, at most 7". `diagnose()` returns "conflict" as soon as a check fires and does not confirm that the full problem is infeasible. The UI runs the diagnosis automatically after a time-limit stop, and "Diagnose again" after an edit also gets here | Fixed: each person's night capacity is days × min(per-day limit, number of night shift types); the "raise night limits" suggestion uses the same cap. Test: `diagnosis: two night shifts a day for one person are not reported as a night shortage` |
| B8-03 | low | The "related constraints" listed by the total (`totalShort`), night-total (`nightShort`) and consecutive-day window (`windowShort`) checks do not conflict on their own: they leave out the constraints that actually limit capacity, namely leave, locked days off, shift maxima, the consecutive-day limit and the per-day limit. With only the listed constraints active, brute force finds a roster. This held for 40 of 881 checks on seeds 1–300 of the first generator (total 19, night 17, window 4). The personal-cap check (`personCap`) also left out the per-day rule when it is 2 or 3 and there are more shift types. The night text said "the night limits ... add up to only N" even when nobody had a night limit (leave or shift maxima were the real cap) | Fixed: the missing groups are listed; the per-day rule is listed whenever it is lower than the number of shift types; the night text (zh and en) now names night limits, shift limits, leave and consecutive-day limits. After the fix, 0 of 5,905 checks fail. Test: `diagnosis: the constraints listed by total, night, window and personal-cap checks conflict on their own` |
| B8-04 | low | When two skill rules require the same skill on a shift (one for all shifts and one for the early shift), the suggestion "Drop the skill requirement for this shift on this date" exempts only the strictest rule. After applying it, the requirement and the same check are still there, while the badge says "Fixes this conflict, but others remain". This held for 28 of 1,198 such labels on seeds 1–300 of the first generator and 139 on seeds 1–300 of the second | Fixed: the suggestion adds the exception date to every rule for that skill on that date and shift. Test: `diagnosis: "drop the skill requirement" covers every rule for that skill` |
| B8-05 | low | Two suggestions were offered even when they cannot close the gap, and were labelled "Fixes this conflict, but others remain": "allow day-only people to work nights" when their capacity is too small, and "lower a shift from 1 to 0" when the day is short by more than that shift's demand. After applying either, the same shortage remains. 23 cases on seeds 1–300 of the first generator, 40 on seeds 1–300 of the second | Fixed: they are offered only when they close the gap, as the existing "raise night limits" suggestion already was. Test: `diagnosis: suggestions that cannot close the gap are not offered (allow nights, lower one shift)` |
| B8-06 | low | When an output file cannot be written (missing directory, the path is a directory, no permission), the CLI prints a Node stack trace, after the solve has already run. `--out`, `--xlsx` and `--csv` all behave this way | Fixed: one bilingual line `error: 无法写入输出文件 / cannot write output file …` and exit code 1. Test: `cli: an unwritable output gives a clear error, exit 1 and no stack trace` |
| B8-07 | low | After a time-limit stop (`unknown`), the CLI summary is the single line `UNKNOWN  Why no roster exists`. It does not say whether the diagnosis found a roster or could not prove infeasibility either, so it reads like "proven impossible" | Fixed: the summary adds the diagnosis status sentence (existing zh / en strings). Test: `cli: a time-limit stop is summarized with its real status` |
| B8-08 | low | Import accepts prototype names and numbers as IDs. With a person ID `__proto__`, the solver's `rows` has no row for that person (`rows['__proto__'] = …` sets the prototype), so the row is lost when a plan is saved; with a shift ID `__proto__`, its demand is dropped silently; with a numeric person ID 5, lock keys are strings, so the locks are dropped. `Object.prototype` itself is not polluted | Fixed: IDs are normalized to strings, and names such as `__proto__`, `constructor` and `toString` are dropped like other invalid IDs. Test: `import: prototype names and numbers are not accepted as ids, no row is lost` |
| B8-09 | low | Each feasibility check in the diagnosis has a fixed budget of 4,000 failures, independent of the time limit. Repro: 6 people, 31 days; the night shift needs 1 of 2 team leads every night and each lead may work at most 15 nights (31 needed); every necessary-condition check passes. The solver stops at its time limit with `unknown` (correct). The diagnosis, given 20 s, returns `unknown` after 19 ms with `timedOut` false. The UI then says no roster was found within the time limit and suggests a longer limit, which does not change the diagnosis. The same budget can also mark a single suggestion "Could not verify in time" within milliseconds (1 of 8,999 suggestions in the random runs; the whole diagnosis took 58 ms) | Not fixed: the result is honest (never reported as impossible); how to budget the checks is a design question, see below |

## How the verification was done, in numbers

- **Independent validator**: implemented from the README and `docs/algorithm.md` text. It checks every pair of a person's shifts in real time (across days and midnight) and covers demand, no overstaffing, the per-day limit, overlap, minimum rest, consecutive days, night limits, shift bounds, leave, day-only, skills and locks. Its group IDs match the diagnosis, so any subset of constraints can be switched on.
- **Brute force**: lists every person-to-shift combination day by day, prunes only where it is certainly safe, and re-checks every roster it finds with the independent validator. The largest search space of a single project (the product of per-day options) was 779,760. The node limit was 2×10⁷ for the first generator and 10⁶ for the second; projects beyond it were skipped and counted.
- **Random projects**: two generators with their own seeded xorshift PRNG. The first comes from the first attempt (locks in 35% of projects, plus leave, skills, no overstaffing, midnight-crossing shifts, rest, night and consecutive-day limits). The second is heavier on the same features: locks in 60%, the "forced locked cell" shape in 30%, two rules for one skill, 24-hour shifts, `24:00` ends, half-night shifts, a per-day limit of 2 in 40%, minimum rest from 0 to 24 hours.

| Run | Generator | Seeds | People | Days | Shift types | Used / generated | Solvable | Infeasible |
|---|---|---|---|---|---|---|---|---|
| G1 | first | 1–300 | 1–4 | 2–5 | 1–2 | 297 / 300 | 69 | 228 |
| G2 | first | 301–600 | 1–4 | 2–5 | 1–2 | 298 / 300 | 71 | 227 |
| H1 | second | 1–300 | 1–4 | 2–5 | 1–3 | 297 / 300 | 56 | 241 |
| H2 | second | 301–600 | 1–4 | 2–5 | 1–3 | 298 / 300 | 49 | 249 |
| W7 | second | 1–200 | 2–4 | 7 | 1–2 | 183 / 200 | 36 | 147 |
| W7S3 | second | 1–200 | 2–3 | 7 | 1–3 | 196 / 200 | 23 | 173 |
| L5 | second | 1–100 | 3–5 | 3–5 | 2–3 | 94 / 100 | 17 | 77 |
| Total | | | | | | 1,663 / 1,700 | 321 | 1,342 |

Periods shorter than 7 days are below the UI minimum; the harness relaxes that limit for these runs only. W7 and W7S3 use 7 days.

Results with the fixes:

| Check | Result |
|---|---|
| Solver and brute force agree on feasibility | 1,663 / 1,663, no `unknown` |
| Solver rosters pass the independent validator | 321 / 321 |
| Soft score equals the brute-force optimum | 294 / 306 (documented as heuristic; largest gap 16) |
| Necessary-condition checks firing on solvable projects | 0 / 321 |
| Minimal conflict sets really conflict | 111 / 112 (1 could not be decided within the node limit) |
| Minimal conflict sets are minimal (removing any member makes them solvable) | 112 / 112 |
| Suggestion labels are right (re-checked by brute force) | 8,998 / 8,999: all 616 "solvable after applying" are solvable and all 8,382 "others remain" stay infeasible; the remaining one is marked "Could not verify in time" by the diagnosis itself (see B8-09) |
| Constraints listed by a necessary-condition check conflict on their own | 5,878 / 5,905; 27 could not be decided, 0 do not conflict |
| `validator.js` vs the independent validator | 6,973 rosters (solver output plus random edits): same valid / invalid verdict on all; same set of broken rules on 6,969 |

Before and after the fixes (same seeds):

| Finding | Before | After |
|---|---|---|
| B8-01 solvable projects reported "proven infeasible" | 66 / 321 (first generator 11 / 140, second 55 / 181) | 0 / 321 |
| B8-03 listed constraints that do not conflict on their own (G1) | 40 / 881 | 0 / 879 |
| B8-04, B8-05 check suggestions whose "fixes this conflict" is false: first generator, seeds 1–300 | 51 / 1,198 | 0 / 1,135 |
| Same, second generator, seeds 1–300 | 179 / 1,734 | 2 / 1,659 |
| Same, second generator, 7 days, seeds 1–200 | 84 / 854 | 0 / 828 |

The cross-check in the new test file runs 60 seeded 7-day projects (12 solvable, 48 infeasible, 373 suggestions) in about 0.5 s.

**What the two numbers from the first attempt mean:**

- `stillOk` (1,218 suggestions): suggestions the diagnosis itself labels "still infeasible" (UI text "Fixes this conflict, but others remain") for which brute force confirms that the whole project stays infeasible after applying them. These are correct labels, not failed suggestions: tiny random projects usually have several conflicts at once, so one change rarely suffices. The first attempt did not check the first half of the label, "fixes this conflict"; checking it led to B8-04 and B8-05. For minimal-conflict-set suggestions that half always held.
- The 40 unconfirmed groups: in 40 of 881 necessary-condition checks, the listed constraints can be met on their own (total 19, night 17, window 4). 3 more could not be decided within the node limit and were counted as confirmed (838 + 3 = 841). The checks themselves were right, since those projects are infeasible, but their lists left out the constraints that limit capacity: that is B8-03. None of them was a wrong feasibility verdict.

## Not fixed: reasons

- **B8-09, the diagnosis budget**: the fixed budget keeps every QuickXplain step cheap. The first check, "is the full problem infeasible", could use the remaining time instead, or the result could tell "out of time" apart from "out of budget" and the UI could word its hint accordingly. This changes how long the diagnosis runs on large projects, so it should be decided on its own.
- **The 2 remaining B8-05 cases**: when several groups of shifts on the same day are short, "lower demand" picks the shift with the largest demand, which is not always in the group that is short (2 of 1,659 on seeds 1–300 of the second generator). Fixing it needs a different rule for choosing the shift, which is a heuristic design choice.
- **Skill exceptions for rules that cover all shifts**: the exception date goes on the whole rule, so "drop the requirement for the early shift on this date" on a rule with `shiftId: '*'` drops it for every shift that day, more than the text says. The data model has no per-shift exception; changing that is a data-format decision.
- **Duplicate IDs**: when two people in an imported file share an ID, only the first is kept, without a message; the import confirmation shows the count after de-duplication. Rejecting such a file or de-duplicating it is a product decision.

## Checked, no problem found

- **Solver output**: all 321 rosters pass both the independent validator and `validator.js`; `rows` match the bit masks.
- **Dates and times**: dates are computed in UTC; periods starting on the leap day 2028-02-29, crossing a month end or a year end are correct; 24-hour shifts, `24:00` ends, midnight-crossing shifts and rest across midnight use real time; holidays take precedence over weekends.
- **Boundary inputs**: 0 people or 0 shift types return `noPeople` / `noShifts` (CLI exit code 1, no stack trace); demand 0 everywhere gives an empty, valid roster; demand 0 with a minimum number of shifts reports `minOverDemand`; everyone on leave all month reports a shortage per shift; 7 and 62 days both solve; 6, 63, NaN, −1, 10⁹ and 7.5 days are rejected on import with `badDays`; 2027-02-29 is rejected with `badStart`; negative, huge and NaN numbers are clamped; missing fields get defaults; fields of the wrong type are ignored.
- **CLI**: 20 bad arguments and inputs (missing file, malformed JSON, an array, null, an empty file, a directory, the wrong format, 6 or NaN days, a start date that does not exist, people as an object, no people, no shifts, `--time-limit` 0 or not a number, a bad `--effort` or `--lang`, an unknown option, a missing value, an unknown sample) each give one line (`error: …`, or `ERROR noPeople` and the like in the summary), exit code 1 and no stack trace. Write failures are B8-06.
- **Determinism**: 40 people × 31 days × 3 shifts at quick, standard and thorough effort give identical rows and scores when re-run with the same seed, and different rosters with another seed; every solvable random project whose seed is a multiple of 5 was solved twice with identical results.
- **Performance and time limits**: 40 people × 31 days × 3 shifts takes 0.14 / 0.52 / 1.69 s (quick / standard / thorough) with 0 violations. 100 people × 62 days × 12 shifts (the maximum size) takes 0.67 s; a tighter version stops at its 3 s limit and is marked as stopped by the time limit. Two hard infeasible projects (40 people × 31 days and 6 people × 31 days) stop at their limits (2.0 s, 5.0 s, 50 ms) with `unknown`, never "infeasible". In a 40-person project with two overlapping shifts locked in one cell, the diagnosis finds the one-member conflict set in 34–42 ms.
- **Import / export round trips**: 206 projects (3 samples in both languages, plus 200 random projects with a plan) come back identical after export → import and after save → load; normalization is idempotent.
- **Hostile and malformed input**: 150,000 people (only the first 100 are kept, the built-in limit), 160,000 leave dates, 120,000 lock keys, 300,000 skill references and 150,000 holidays import in 39–337 ms and solve in under 0.1 s; files over 5 MB are rejected (`tooLarge`); `__proto__` keys in the root object, the period, a shift, a person, demand defaults, per-day overrides and locks are all ignored, and `Object.prototype` is not polluted. A failed import leaves the current project unchanged: reading `js/ui/app.js` shows that the UI replaces the project only after a successful parse and the user's confirmation.
- **Validator category differences**: 4 of 6,973 rosters list different broken rules: when one shift overlaps two others, `validator.js` reports the two overlaps but not the rest violation between the other two. The valid / invalid verdict is the same and the same cells are highlighted.

## Sanitization check

The changed and new files use only fictional names (Zhang San, Li Si, Wang Wu and so on, written in Chinese in the code) and made-up IDs (p1, s1, k1); there are no keys, phone numbers, ID numbers or e-mail addresses. `node scripts/sanitize-scan.js` reports 0 hits in the 1,194 files of the worktree, and scanning the two report files and the patch file by path also reports 0 hits. `scripts/test/display-names.test.js` does not exist yet at `7d91fe2` (it was added to `main` later); the later version finds 0 old display names in the files changed or added here, and its other hits are pre-existing in `7d91fe2`, outside this change.
