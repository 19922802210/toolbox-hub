# Mall Tycoon

[简体中文](README.md) | English

A turn-based, month-by-month management sim: you take over Sample Plaza and run it for 36 months. The gameplay follows real property management work: leasing and rent setting, renewals, footfall, staffing, equipment maintenance, marketing, security and fire inspections, incidents, cash flow and loans. Every formula and number is public, so it also works as a playful primer on how a shopping mall is run. Double-click `index.html` to play; it works offline with nothing to install. Chinese / English UI, light and dark themes.

It is one module of the "Toolbox Hub" repository (folder `mall-tycoon/`).

## How to play

- **Start**: pick a difficulty (easy / standard / hard), starting cash (tight / normal / generous) and catchment footfall (quiet / average / busy), and optionally a random seed. Same seed + same decisions = same result.
- **Each month**: handle the events drawn at the last settlement, make your decisions, then click "End month" and read the settlement report.
- **Ending**: after month 36, or earlier on bankruptcy or a major accident ruled as negligence. You get an S / A / B / C / D / F grade with a comment and a review of the cash, footfall and satisfaction curves. Passing needs a score ≥ 60 and no cumulative loss over the 36 months.

## Features

- **Units and leasing**: 24 units on 4 floors (different areas, floors and location factors) and 6 formats (anchor, dining, retail, entertainment, services, pop-up). Prospects have quality, resilience, a preferred term and a fit-out time; you offer rent, term, rent-free months and a turnover rate, and the UI shows the chance of a deal, deposit, expected sales and rent-to-sales ratio live. Leases have deposits, rent-free periods, fit-out, renewals with a rent change, early move-outs and owner terminations; vacant units can be refurbished or fitted with a kitchen exhaust.
- **Footfall**: the product of season, catchment, open stores, tenant mix, anchors, tenant quality, reputation, marketing, cleanliness, sense of safety, equipment, competition and events; the dashboard lists every factor. Too much footfall means crowding and more pressure on safety.
- **Operations**: headcount for security, cleaning, engineering and customer service (hiring costs half a month of salary, severance one month) and training; condition, wear, routine maintenance / defer / overhaul for five equipment groups; energy and an energy retrofit; three insurance tiers.
- **Marketing**: online ads, themed events and member promotions with diminishing returns and fatigue; the UI draws each channel's diminishing-returns curve.
- **Safety and compliance**: quarterly fire inspections (fines, rectification deadlines, partial closures when overdue), fire self-checks, and rare but severe major accidents (negligence ends the game).
- **Finance**: monthly P&L, a simple balance sheet (cash, loan, deposits, net assets), loans with a limit and a rate (drawn automatically when cash goes negative), and four hand-drawn SVG charts.
- **Random events**: 27 kinds (rainstorm leaks, elevator breakdowns, influencer buzz, holiday rush, vanished tenants, parking disputes, HVAC failures, media exposure, a competitor opening nearby, subsidies, campaign crowd surges and more), each with a trigger condition, a chance and 2–3 options with different costs and consequences; the effects are written next to each option.
- **Saves**: 3 manual slots plus an autosave after every month, showing time, month, cash and score; load, delete (with confirmation), export / import save JSON (with a format version and a checksum; files are fully validated before import, and a damaged file is rejected with a reason).
- **Experience**: settlement dialog (counting numbers, highlighted key points), event dialog, a 7-step tour on the first game, Help page (rules, formulas, parameter and event tables, scoring, all read from the balance data), ending screen, light / dark theme (follows the system, manual switch remembered), Chinese / English UI (remembered), keyboard shortcuts, optional sound (synthesised with Web Audio, off by default), no animations under `prefers-reduced-motion`, responsive from phones to large screens.

## Screenshots

| Dashboard (light) | Floor plan | Staff & operations |
|---|---|---|
| ![Dashboard](docs/screenshots/desktop-dashboard-light-zh.png) | ![Floor plan](docs/screenshots/desktop-floor-plan.png) | ![Staff and operations](docs/screenshots/desktop-operations.png) |

| Settlement | Event | Help |
|---|---|---|
| ![Settlement dialog](docs/screenshots/desktop-settlement.png) | ![Event dialog](docs/screenshots/desktop-event.png) | ![Help page](docs/screenshots/desktop-help.png) |

| Finance charts | Dark · English | Dark · floor plan |
|---|---|---|
| ![Finance reports and charts](docs/screenshots/desktop-finance-charts.png) | ![Dark English dashboard](docs/screenshots/desktop-dashboard-dark-en.png) | ![Dark English floor plan](docs/screenshots/desktop-floor-plan-dark-en.png) |

| Phone · dashboard | Phone · floor plan |
|---|---|
| ![Phone dashboard](docs/screenshots/mobile-dashboard.png) | ![Phone floor plan](docs/screenshots/mobile-floor-plan.png) |

Screenshots are produced by `npm run test:e2e` in headless Chromium (desktop 1280×800, phone 390×844).

## Quick start

1. Download or clone the repository, open the `mall-tycoon` folder and double-click `index.html` (a recent Chrome or Edge). Nothing to install, no network needed.
2. In the welcome dialog click "Start a new game", choose "Standard" for a first game and click "Start". A 7-step tour runs the first time.
3. Open "Floor plan", click a hatched vacant unit, choose a prospect, adjust the rent and rent-free months while watching the chance of a deal, and click "Make the offer".
4. In "Staff & operations" check each department's coverage (add staff below 100%) and keep equipment on "Routine maintenance".
5. Click "End month" at the top right (or press Space / Enter), read the settlement report, then handle next month's events.
6. Save to one of the 3 slots under "Saves" at any time, or export a save file.

## Controls and shortcuts

| Key | Action |
|---|---|
| Space / Enter | End the month (when focus is not on a button or input) |
| ? | Shortcut panel |
| 1 – 6 | Switch pages: Dashboard, Floor plan, Staff & operations, Marketing, Finance, Log |
| S | Open saves |
| H | Open help and rules |
| T | Switch theme (system → light → dark) |
| L | Switch Chinese / English |
| Esc | Close the dialog |

Every button can be reached with Tab and triggered with Enter / Space; focus stays inside open dialogs.

## Where the numbers are explained

- In the game: "Help" at the top right → How to play, Formulas, Parameters, Events, Score and endings. The numbers are read directly from the balance data.
- Documentation: [docs/game-design.en.md](docs/game-design.en.md) ([简体中文](docs/game-design.md)) lists every formula, parameter tables (defaults and suggested ranges), the event table (conditions, chances, option effects), the score formula, the balance approach and the results of 200-game simulations. Its tables are generated by `node tools/docs.js --write` from the same data, and a unit test checks they are up to date.
- All parameters live in the `BALANCE` object in `js/core/balance.js`; changing a number needs no code change.

## Saves

- 3 manual slots and 1 autosave (saved after every month's settlement), stored in the browser's localStorage (keys start with `mall-tycoon:`). Opening the page offers "Continue the last game".
- Save files are JSON: `app`, `kind`, `version` (save format version), `savedAt`, `summary`, `checksum` (a hash of the state) and `state`. Import checks, in order, the JSON format, the file type, the version (newer than the game supports is rejected), the fields (missing, wrong type, out of range, inconsistent) and the checksum; any failure explains the reason and the field, and the current game is left untouched. Older formats are migrated automatically.
- A damaged save is never overwritten automatically: the slot list marks it "Damaged" with the reason, and it is deleted only after you confirm.
- When browser storage is unavailable (for example in private mode) a banner says saves only last while the page is open; use "Export current game" to keep a file. A full storage shows a write failure.

## Privacy

All data stays in your browser: no network, no analytics, no uploads. Exported save files are downloaded straight to your device. Clearing browser data deletes the saves, so export anything important.

## Compliance

- The page CSP is `default-src 'self'` with `connect-src 'none'`: no CDN, web fonts or analytics scripts are loaded, and no network request can be made.
- No AI or network API is called; events and tenants come from local rules and a seedable random number generator.
- No API gateway, reverse proxy or token forwarding; no service quota is repackaged as an API.
- The mall, tenants and people in the game are fictional: the mall is "Sample Plaza", and the only person names are Zhang San, Li Si, Wang Wu, Zhao Liu, Qian Qi and Sun Ba.

## FAQ

**Is any data uploaded?** No. The page CSP blocks all network access; saves stay in your browser.

**Why do I lose money at the start?** Part of the mall is vacant at the start (about 58% leased by area on standard), while the owner lease fee, salaries and utilities are fixed costs. Lease the vacant units first, especially the large ones.

**How do I get a better chance of a deal?** Offer a lower rent, a term close to the prospect's preferred term, and at least as many rent-free months as the fit-out time. Better footfall and reputation raise what tenants are willing to pay. See "Formulas" in Help.

**Is more marketing always better?** No. Every channel has diminishing returns, sustained heavy spend builds fatigue, and too much footfall causes crowding, which makes burglaries, disputes and accidents likelier. Themed events on holidays pay off best.

**My score is decent, why didn't I pass?** Passing needs both a score ≥ 60 and no cumulative net loss over the 36 months. With a cumulative loss the grade is capped at C.

**Why does the same seed give different results?** Results only repeat when the decisions are identical too. Negotiations, event choices and staffing all change what comes next.

**Import says "checksum mismatch"?** The file was edited or damaged. Saves carry a checksum so that a damaged file cannot break the game; import the file exactly as it was exported.

**Where do I turn sound on?** The speaker button in the top bar; it is off by default. Sounds are synthesised by the browser, with no audio files.

## Known issues

- Fully tested only in Chromium (headless); Safari, Firefox and real phones were not tested (see "Self-test results").
- The balance was tuned with four simple simulated strategies; human players are more flexible, so standard difficulty may feel easy for experienced players.
- On a phone in portrait the tab bar must be scrolled sideways to reach "Marketing", "Finance" and "Log".
- The floor plan is a schematic layout; the gaps between units are corridors and do not reflect real circulation or area proportions.
- Tenant names are built from a fixed word list; when the combinations run out, names get a number such as "#2".

## Roadmap

- More layouts and mall sizes to choose from.
- Interactions between tenants (direct competition, dining pulling retail).
- Yearly budgets and targets, board events.
- Save comparison and replay (same seed, different decisions).
- Testing on Safari, Firefox and real devices.

## Self-test results

Test date: 2026-12-30.

| Category | Details |
|---|---|
| **Verified** | `npm test`: all 107 tests pass (PRNG determinism and ranges; deal chance, market rent, sales elasticity, staff needs and index curves, crowding, equipment wear and breakdowns, marketing diminishing returns and fatigue, the footfall product, energy, fire inspections, accident risk, renewal chance and scoring each recomputed independently from the parameters; 8 games × 36 months checked month by month for the cash identity, non-negative accounts, ratios within 0–100 and no NaN / Infinity in the state; same seed and decisions give byte-identical results and decision order does not matter; structure, conditions (multi-game statistics), option effects, chance branches, forced options and follow-ups of the 27 events; leasing, rent-free periods, renewals, early move-outs, terminations, renovations, headcount and training; completion, bankruptcy, emergency loans, negligent and non-negligent accidents, fire closure and reopening; save round trips, v0→v1 migration, 21 kinds of import errors each with a reason, 400 random file corruptions without a crash; storage fallback, full storage, damaged saves kept, preferences; long runs for 3 difficulties × 2 strategies; balance claims regression; 1,002 language keys matching on both sides, no empty values, no Chinese in English; no dead buttons; doc tables up to date). `npm run test:e2e`: 19 steps pass in headless Chromium, covering a new game, the 7-step tour, signing a lease, adjusting staff, ending the month with Space, the settlement dialog, handling an event, finance charts, saving, reloading and loading with a byte-for-byte state comparison, exporting a save and validating it in Node, rejecting damaged / too-new imports, the 5 Help sections, shortcuts, delete confirmation, dark theme and English kept after a reload, the phone layout without horizontal overflow, and no console errors throughout. `node tools/balance.js --games 200`: 200 games for each of 4 strategies, results in docs/game-design.en.md |
| **Simulated** | Phone layout: Chromium with a 390×844 viewport and touch emulation; `prefers-reduced-motion`: Chromium's reducedMotion emulation in the e2e test; unavailable, full and damaged storage: mocked storage objects in unit tests |
| **Not verified** | Actual rendering in Safari and Firefox; real phones and tablets; how the sound actually sounds (sound is off in the e2e test and was not listened to on a device with audio); actual screen reader output |

## Development and checks

```bash
cd mall-tycoon
npm test                          # unit tests, zero dependencies (about 2 s)
npm run test:e2e                  # browser smoke test; regenerates docs/screenshots/

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark; values at the top of `css/app.css`), and the icon uses the design system's brand orange. Text and buttons all have at least 4.5:1 contrast.
node tools/balance.js --games 200 # balance simulation: 4 strategies × 200 games (about 5 s)
node tools/docs.js --write        # regenerate the doc tables after changing numbers
```

`test:e2e` needs Chromium and Playwright (test-only, not a dependency): it looks for `PLAYWRIGHT_CORE_PATH`, then `playwright-core`, then `playwright`, and skips with install instructions if none is found (`npm install --no-save playwright-core && npx playwright-core install chromium`). `E2E_HEADFUL=1` shows the browser window, `E2E_NO_SCREENSHOTS=1` skips screenshots.

From the repository root:

```bash
npx eslint mall-tycoon --max-warnings=0
npx prettier --check mall-tycoon
node scripts/check-modules.js mall-tycoon
node scripts/sanitize-scan.js mall-tycoon
```

Code layout: `js/core/` is pure logic (random numbers, balance data, events, engine, saves, storage, i18n, formatting, rule texts) without DOM access, usable from Node with `require`; `js/ui/` is the interface; `js/i18n/` holds the language packs; `tools/` holds the balance simulation and the doc generator.

## Third-party libraries

None. The random number generator, charts, sound and save validation are implemented in this module; tests use only Node built-ins (the e2e test additionally needs Playwright, which is not bundled).

## License

[MIT](../LICENSE), Copyright (c) 2026 Xiaoding Studio.
