# Shift Scheduler

[简体中文](README.md) | English

A local web page plus command-line tool for teams that work in shifts (property, security, cleaning, customer service, shops): enter people, shifts and rules, and get a roster that **satisfies every hard constraint and is as fair as possible**. When no roster exists, it **names the constraints that conflict and suggests the smallest relaxation**, which you can apply and re-solve in one click. Export to Excel or CSV, or print. Double-click `index.html`; it works offline and keeps data on your computer. Chinese / English UI, light and dark themes.

## Features

- **Input**: period (7–62 days, holidays can be marked); people (skill tags, min / max shifts, max consecutive working days, max nights, leave dates, preferred / avoided shifts or dates, day-only); shift types (start / end, may cross midnight; duration and night detection are automatic); daily demand (weekday / weekend / holiday defaults, per-day overrides, "at least one person with skill X per shift"). Everything is saved automatically.
- **Rules (hard constraints)**: one shift per day (or two, if enabled), minimum rest of N hours between shifts, max consecutive days, per-person night limit, shift bounds, no shifts on leave, skill coverage, no overstaffing; each can be switched and tuned.
- **Goals (soft constraints, weighted)**: fair totals, fair nights, fair weekends, preferences, no fragmented "on-off-on" patterns, days off kept together.
- **Solving**: runs in a Web Worker (falls back to time-sliced main-thread work on `file://`), with progress, a stop button and a time limit; a seed makes results reproducible.
- **Infeasibility diagnosis**: necessary-condition checks give plain reasons first; otherwise a **minimal conflict set** is computed and verified member by member; each item comes with a smallest-relaxation suggestion that is verified before you can apply it.
- **Results**: calendar matrix (colored shifts, weekends and holidays highlighted, first column fixed); per-person and per-day statistics; soft-constraint score breakdown; manual edits highlight broken hard constraints immediately; lock cells and re-solve the rest; keep the last 5 plans for comparison.
- **Export**: Excel (roster, statistics, and rules / conflicts sheets with shift colors), CSV, A4 landscape printing, JSON project import / export.
- **CLI**: `node cli.js project.json --out result.json [--xlsx out.xlsx] [--seed 42]` reuses the same pure logic.
- **Samples**: "Sample security team · 12 people · 31 days" (solvable), "Understaffed · 8 people" and "Rest conflict · 3 people" (deliberately infeasible to show the diagnosis).

## Screenshots

| Results · light | Results · dark | Phone |
|---|---|---|
| ![Results](docs/screenshots/desktop-results-light.png) | ![Results dark](docs/screenshots/desktop-results-dark.png) | ![Results on a phone](docs/screenshots/mobile-results-light.png) |
| ![Diagnosis](docs/screenshots/desktop-diagnosis-light.png) | ![Minimal conflict set](docs/screenshots/desktop-conflict-set-light.png) | ![People on a phone, dark](docs/screenshots/mobile-people-dark.png) |

More: [welcome](docs/screenshots/desktop-welcome-light.png) · [violation highlight](docs/screenshots/desktop-violation-light.png) · [people (dark)](docs/screenshots/desktop-people-dark.png) · [daily demand (English)](docs/screenshots/desktop-demand-light-en.png) · [rules (dark, English)](docs/screenshots/desktop-rules-dark-en.png). Screenshots come from headless Chromium.

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark; values at the top of `css/style.css`). Text and button labels all have at least 4.5:1 contrast.

## Quick start

1. Download the repository, open `shift-scheduler/` and **double-click `index.html`** (recent Chrome, Edge, Firefox or Safari).
2. On the start page choose "Load sample · security team, 12 people" → "Solve"; results appear within seconds. Then load the "Understaffed" sample, read the conflict explanation and click "Apply suggestion".
3. For real use: create a project, fill in People → Shifts → Daily demand → Rules, click Solve, then export to Excel or print.

Command line (Node 22.13+, nothing to install):

```bash
node cli.js --sample security-12 --out result.json --xlsx result.xlsx --seed 42
node cli.js my-project.json --out result.json
```

## Configuration

| Where | What |
|---|---|
| People | Skills, shift bounds, consecutive-day limit, night limit, leave, preferences, day-only |
| Shifts | Name, color, times (night shifts across midnight are detected) |
| Daily demand | Default head counts for weekdays / weekends / holidays, per-day overrides, skill coverage |
| Rules | Every hard constraint can be switched and tuned; soft-constraint weights 0–10 |
| Solver | Random seed, time limit |

## Algorithm

- **Model**: each day's shift is a "group" that needs a number of people; hard constraints must all hold and soft constraints add weighted penalties. Fair targets are proportional to each person's available days (water filling).
- **Feasibility**: binary-branching depth-first search (person joins group / is excluded), MRV picks the tightest group, forward checking and propagation (rest, consecutive days, bounds, skills), Luby restarts; an exhausted search tree proves infeasibility.
- **Optimization**: simulated annealing on a feasible roster (same-day transfers and swaps, block swaps between two people, adding / removing people), accepting only states that keep all hard constraints, with incremental penalties.
- **Diagnosis**: necessary-condition checks → QuickXplain minimal conflict set (minimality verified member by member) → binary search for the smallest relaxation, verified on the full project.
- **Reproducibility**: fixed iteration counts and a seeded PRNG; results cut short by the time limit are marked.

Details in [docs/algorithm.en.md](docs/algorithm.en.md).

## Self-test cases

| Case | Input | Expected | Actual |
|---|---|---|---|
| Feasible month | Sample security team, 12 people, 31 days | Solved; an independent validator confirms every hard constraint | Pass (≈0.1 s, 0 violations) |
| Leave + full demand | Zhang San on leave on day 12, everyone needed that day | Conflict reported; the set contains both | Pass |
| Night limit | Night demand exceeds the sum of night limits | Necessary-condition check names it | Pass |
| Rest hours (necessary) | No morning shift after a night shift; two days lack people | Rest-rule conflict named | Pass |
| Rest hours (hidden) | Every check passes but no roster exists | Minimal conflict set; removing any member makes it solvable | Pass |
| Skill coverage | Only certified person on leave; two shifts need the one certified person | Skill-coverage conflict | Pass |
| Consecutive days | Consecutive-day rule creates periodic gaps | Gap dates named | Pass |
| Locked cells | Re-solve with locks; lock on a leave day / night lock for a day-only person | Locks unchanged; conflicts reported with reasons | Pass |
| Midnight-crossing shift | 22:00–06:00 night shift then ≥12 h rest | No morning shift next day | Pass |
| Reproducible | Same project and seed twice | Identical results | Pass |
| Performance | 20 people × 31 days × 3 shifts | Under 5 seconds | Pass |
| One-click relaxation | Apply the first suggestion on the understaffed sample | Solvable after re-solving | Pass |

## Data and backup

Projects and the last 5 plans live in browser localStorage; Project → Export JSON saves a file and Import validates structure and version first. Use exported files to move to another computer or browser.

## FAQ

**Is the result the same every time?** Yes for the same project and seed; another seed gives another valid roster.

**What does "proven infeasible" mean?** The search tree was exhausted: no roster satisfies all hard constraints under the current rules. See the conflict set and suggestions.

**"Not proven within the time limit"?** Large cases may hit the limit during search or diagnosis; raise the limit or relax obviously tight rules first.

**Can I edit the result by hand?** Yes. Click a cell to change it; cells breaking hard constraints turn red. Lock cells and Solve again to re-plan the rest.

**Why can't someone work the morning after a night shift?** The "minimum rest of N hours" rule; change the hours or switch it off in Rules.

**Does the Excel file open in WPS?** Yes. Tests read it back with SheetJS cell by cell and cross-check with Python openpyxl.

**Is any data uploaded?** No. The page's CSP forbids network requests; data stays local.

## Roadmap

- Import people and shifts from the Property Office Desk module and send rosters back.
- Weekly templates and multi-team scheduling.
- Finer preferences (preferred partners, people to avoid).

## Known issues

- The conflict set is *a* minimal set, not necessarily the one with the fewest members.
- Very large cases (for example 60+ people with intertwined skills) may hit the time limit.
- Some browsers forbid Web Workers on `file://`; the solver then runs in main-thread slices and is a bit slower.

## Self-test results

| Category | Details |
|---|---|
| **Verified** | `npm test`: 122 tests (time and midnight crossing, a validator per hard constraint, solver results checked by an independent validator, incremental penalties matching full recomputation, necessary-condition checks, minimal conflict sets verified member by member, relaxation suggestions, import / export, Excel write and read-back, storage migration, language-pack parity, static checks). `npm run test:e2e`: 56 checks pass in Chromium (sample → solve → manual edit shows a violation → Excel export → infeasible sample → explanation → apply suggestion → solvable, stop button, light / dark and zh / en screenshots, CSP blocks network requests, the local server rejects path traversal, no console errors). CLI sample run |
| **Simulated** | Fallback when localStorage is unavailable (fake storage) |
| **Not verified** | Actual rendering in Safari and Firefox; physical printing; opening exports in Excel / WPS |

Run tests: `npm test` (no dependencies); `npm run test:e2e` (needs Chromium; see the top of `test/e2e/e2e.js`); `npm run serve` for a local static server.

## Third-party libraries

| Name | Version | Purpose | License | Source |
|---|---|---|---|---|
| SheetJS Community Edition (`lib/xlsx.full.min.js`) | 0.20.3 | Excel export | Apache-2.0 (`lib/SheetJS.LICENSE.txt`) | `https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js` |

## License

[MIT](../LICENSE) © 2026 Xiaoding Studio.
