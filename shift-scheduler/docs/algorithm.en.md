# Algorithm

[简体中文](algorithm.md) | English

## 1 Model

- **Project**: the JSON shared by the UI, storage, import / export and the CLI: period, people (skills, min / max shifts, max consecutive working days, max nights, leave dates, preferences, day-only…), shift types (start / end times, may cross midnight), daily demand (weekday / weekend / holiday defaults, per-day overrides, skill-coverage requirements), hard-constraint switches and parameters, soft-constraint weights.
- **Instance**: `model.compile()` turns a project into a compact numeric structure for the solver, validator and diagnosis. The variables are "who covers the k-th slot of shift s on day d"; equivalently each "group" (a day's shift) needs a number of people.
- **Hard constraints** (always 100% satisfied; switchable with parameters): demand coverage (no overstaffing by default); at most one shift per day (or two, if enabled); minimum rest of N hours between shifts (which is what stops a morning shift right after a night shift); max consecutive working days; max nights per person; per-person shift bounds; no shifts on leave days; skill coverage (at least one certified person on a shift); locked cells stay unchanged.
- **Soft constraints** (weighted penalties, lower is better): fairness of total shifts, nights and weekends, personal preferences, avoiding "on one day, off one day" fragmentation, keeping days off together. Each raw penalty is roughly "one unhappy instance", so weights are directly comparable. Fair targets are proportional to available days (water filling: find λ with Σ clamp(λ·avail_p, lo_p, hi_p) = total), so people with more leave or with bounds are not forced to the average.

## 2 Feasibility search

Binary-branching depth-first search: each step picks a group and a person and branches on "this person joins this group" vs "exclude this person".

- **MRV**: the tightest group (fewest candidates) first.
- **Forward checking and propagation**: after every assignment, rest, consecutive days, shift bounds, night limits, skills and forced assignments are updated; an empty candidate set backtracks immediately.
- **Luby restarts**: per-round backtrack budgets follow the Luby sequence to escape bad early choices.
- Exhausting the search tree proves infeasibility; running out of budget returns "unknown" and hands over to diagnosis.

## 3 Optimization

Simulated annealing on a feasible schedule with these moves: same-day transfer / swap between two people, swapping consecutive blocks of days between two people, adding or removing a person (when overstaffing is allowed). Only states that keep every hard constraint are accepted; penalties are computed incrementally (tests check they match a full recomputation). The iteration count is fixed and all randomness comes from a seeded PRNG.

## 4 Diagnosing infeasibility

1. **Necessary-condition checks** (tens of milliseconds): daily demand vs available people, skill demand vs available certified people, total demand vs the sum of shift maxima, night demand vs the sum of night limits, the sum of minimum shifts vs demand, periodic gaps caused by consecutive-day and rest rules, a person's minimum shifts vs their workable days, locked cells conflicting with leave / skills / rest. A hit produces a readable explanation (for example "the night shift on Dec 24 needs 3 people but only Zhang San and Li Si are available and under their night limit; Wang Wu is on leave") plus suggestions.
2. **Minimal conflict set**: when every check passes but the solver proves infeasibility, constraints are grouped (each rule, each person's leave, each day's demand…) and QuickXplain finds a minimal conflict set (removing any member makes the schedule solvable); minimality is verified member by member.
3. **Relaxation suggestions**: for each kind of constraint in the set, a binary search finds the smallest relaxation, which is then verified on the full project; the UI can apply a suggestion and re-solve in one click.
4. Everything runs under a time limit; on timeout the known part is returned honestly (`timedOut` / `minimal`). Results carry only structured codes and parameters; the UI renders the text in the current language.

## 5 Execution

All solver functions are generators that yield progress after each small chunk of work: in the browser they run in a Web Worker (falling back to time-sliced main-thread execution when workers are restricted on `file://`), and the CLI iterates them directly. Passing `stop` ends early with the best valid schedule so far.

## 6 Reproducibility

Same project + same seed → same result (fixed iteration count). Exception: when the time limit cuts optimization short, the result depends on machine speed, and both the UI and the CLI say so.

## 7 Scale and limits

- 20 people × 31 days × 3 shifts finishes within 5 seconds on an ordinary computer (covered by a performance test; the 12-person sample takes about 0.1 s).
- Much larger cases (for example 60+ people with intertwined skills) may hit the time limit, and results are then marked as not proven within the limit.
- Soft constraints are optimized heuristically, not to a guaranteed global optimum; the conflict set is *a* minimal set, not necessarily the smallest one.
