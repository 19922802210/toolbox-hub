# Review reports

[简体中文](README.md) | English

Review results from the core-quality line (the `core-quality` branch). Methods and pass criteria are in [QUALITY.en.md](../QUALITY.en.md).

| ID | Subject | Branch / PR | Report | Status |
|---|---|---|---|---|
| 0 | Open-source foundation of the repository | `hub/00-foundation` / #1 | [00-foundation.en.md](00-foundation.en.md) | Reviewed; fixes on `core-quality` |
| UI | UI line: design system and mini program previewer | `ui-polish` / #2 | [ui-polish.en.md](ui-polish.en.md) | Three rounds: U-01 to U-12 all fixed and re-checked |
| 3 | Self-review of the repository tooling (independent reviewers) | `core-quality` | [round3-tooling.en.md](round3-tooling.en.md) | 27 findings (26 from the independent reviewers, 1 found in CI): 26 fixed, 1 known limitation |
| 4-UI | UI line, round 4: previewer parsers and runtime, storage emulation, design system | `ui-polish` / #8 → #9 | [round4-ui.en.md](round4-ui.en.md) | All 25 fixed, 30 regression tests |
| 4-A | All-in-One Toolbox (A1) and CloudBase AI Starter (A2) | `hub/a1…`, `hub/a2…` / #18, #19 | [round4-a1-a2.en.md](round4-a1-a2.en.md) | 20 findings: 17 fixed, 1 partly fixed, 2 left for product decisions |
| 4-B8 | Shift Scheduler (B8): independent validator and brute-force cross-check | `shift-scheduler/` on `main` / #32 | [round4-b8.en.md](round4-b8.en.md) | 9 findings: 8 fixed, 1 design trade-off; the solver agrees with brute force on all 1,663 checkable projects |
| Final | Final core-test audit: all unit tests, coverage, lint, history sanitization scan, dependency security | `32779fb` on `main` | [final-audit.en.md](final-audit.en.md) | All gates pass; of 4 problems, 3 fixed and 1 is an upstream dependency risk |

## Incident reviews

| Date | Event | Report |
|---|---|---|
| 2026-12-30 | CI history scan failed: an account name in GitHub merge-commit titles looks like a phone number | [incident-2026-12-30-ci.en.md](incident-2026-12-30-ci.en.md) |

Each report covers the scope and method, the findings (severity, how to reproduce, what was done), the sanitization check, and items left for the owner to decide.
