# Property Office Desk

[简体中文](README.md) | English

An offline web tool for property-management offices: **rosters, attendance, an archive-box ledger and night checks**, with Excel export and A4 landscape printing. Double-click `index.html` and it works without a network; nothing is loaded from external sites and data stays in your own browser. Chinese / English UI, dark and light themes.

Built for mall security teams, office-building and residential property offices, cleaning crews and any team with shifts and ledgers. Organization name, department, print headers, shift types and check points are all set in Settings; first launch shows a setup wizard with 4 presets.

## Features

- **Home**: this month's roster overview, who is on duty today, archive-box status counts, recent checks and issues; a reminder when data changed and no backup was made for 7 days.
- **Roster**: monthly calendar (people × days, weekends and holidays highlighted, first column fixed); click a cell to cycle shifts, right-click or long-press for a shift menu, arrow keys and number keys on the keyboard; add, rename, reorder and deactivate people (past months keep them); custom shift names, colors and statistic categories; rotation fill (staggered, continues across months); copy last month by day number (asks before overwriting); per-person counts, attendance and night shifts; Excel export; A4 landscape printing with all 31 days on one page.
- **Attendance**: totals from the roster (attendance, nights, rest, leave); manual adjustments **require a note**; Excel export with automatic, adjusted and final values plus notes.
- **Archive boxes**: number, name, location, status (in / out / pending fix / fixed), borrower, borrow date, due date, notes; search and status filter; borrow / return history with overdue warnings; bulk import by pasting a table or picking xlsx / xls / csv (preview, error rows listed, skip or overwrite duplicate numbers, GBK-encoded CSV recognized); export the current filter.
- **Night checks**: a "time slot × check point" sheet per date; condition, action and inspector are filled in and saved automatically; slots and points are editable without changing history; history and an issue summary; Excel export; multi-page printing repeats the header and adds page numbers.
- **Settings and data**: organization, department, page title, print header, signature lines, default shifts, check slots and points; 4 presets (mall security, office building, residential, cleaning); theme and language; JSON backup export / import with validation; demo data; clear everything after typing a confirmation word.
- **Everywhere**: empty / loading / error states, double-click protection, confirmations for destructive actions, keyboard support, a CSP that blocks external resources; memory mode with a warning when storage is unavailable.

## Screenshots

| Desktop · light | Desktop · dark | Phone |
|---|---|---|
| ![Home](docs/screenshots/home-desktop-light.png) | ![Home dark](docs/screenshots/home-desktop-dark.png) | ![Home on a phone](docs/screenshots/home-mobile-light.png) |
| ![Roster](docs/screenshots/schedule-desktop-light.png) | ![Roster dark](docs/screenshots/schedule-desktop-dark.png) | ![Roster on a phone](docs/screenshots/schedule-mobile-light.png) |
| ![Archive boxes](docs/screenshots/boxes-desktop-light.png) | ![Archive boxes dark](docs/screenshots/boxes-desktop-dark.png) | ![Archive boxes on a phone](docs/screenshots/boxes-mobile-light.png) |
| ![Night checks](docs/screenshots/inspection-desktop-light.png) | ![Attendance](docs/screenshots/attendance-desktop-light.png) | ![Night checks dark](docs/screenshots/inspection-mobile-dark.png) |

Printing (renders of the A4 landscape PDF): [roster](docs/screenshots/print-schedule-a4.png) · [night checks](docs/screenshots/print-inspection-a4.png) · [print preview](docs/screenshots/print-preview-schedule.png); also [setup wizard](docs/screenshots/wizard-desktop-light.png) · [settings](docs/screenshots/settings-desktop-light.png) · [English UI](docs/screenshots/schedule-desktop-en.png). Screenshots come from headless Chromium.

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark). This module requires 4.5:1 contrast for all text (`test/contrast.test.js`), so the primary color is the design system's text-safe orange. `npm run test:e2e` checks that every button on 37 views has a click handler, so there are no dead buttons.

## Quick start

1. Download the repository (`git clone`, or **Code → Download ZIP** on GitHub) and open `property-office-desk/`.
2. **Double-click `index.html`** in a recent Chrome, Edge, Firefox or Safari. Nothing to install, no network needed.
3. The setup wizard appears on first launch: pick a preset (for example "mall security") and enter your organization and department; click "Demo data" in the top bar to explore first.
4. Before real use, clear the demo data under Settings → Data, then enter your own people and shifts.

## Configuration

Everything is set on the Settings page and stored in your browser:

| Item | Notes |
|---|---|
| Organization / department / page title | Shown in the top bar, navigation and print headers |
| Signature lines | Prepared by / reviewed by lines at the bottom of printouts |
| Shifts | Name, color and statistic category (day / night / rest / leave); renaming does not change statistics |
| Check slots and points | Used to generate night-check sheets; changes never alter saved history |
| Holidays | Highlighted in the roster |
| Language / theme | Chinese / English; system / light / dark |

## Excel import format

Archive-box import columns: number, name, location, status, borrower, borrow date, notes. With a header row, columns are matched by name (any order; asterisks and brackets in headers are fine); without one, the order above is used. Status may be Chinese or English (`in`, `out`, `pending`, `fixed`). Limits: 5 MB and 5000 rows per file, 1 million characters when pasting.

## Printing

Choose **A4, landscape**, default margins, and enable **background graphics** so shift colors print. Print styles live in `css/print.css`: navigation and buttons are hidden, dark theme prints as black on white, headers never split across pages, and multi-page tables repeat their header.

## Data and backup

- Data lives in browser localStorage (key `property-office-desk:data`, preferences in `property-office-desk:prefs`) on this computer and browser only; clearing browser data or switching computers loses it.
- Settings → Data → Export backup saves a JSON file; Import backup validates structure and version first, leaves existing data untouched if validation fails, and asks before overwriting.
- Version 1 data migrates to version 2 automatically; the old key is removed only after the migration succeeds.
- Opening the file directly (`file://`) and opening it through a web address use separate storage; move data between them with a backup file.

## FAQ

**Printouts have no colors?** Enable "background graphics" in the print dialog.

**The 31-day roster gets cut off when printing?** Use A4 landscape with default scaling; the layout is designed for it and the tests check that 31 days fit on one page.

**Will WPS or Excel show garbled text?** No. Exports are standard UTF-8 xlsx files, checked in tests with both SheetJS and Python openpyxl.

**Chinese CSV imports look garbled?** UTF-8 and GBK are both recognized; if it still fails, save as xlsx and import that.

**How do I move data to another computer?** Export a backup on the old one and import it on the new one.

**Can several people edit at once?** No. Data stays in one browser; there is no server sync.

**Can I use my organization's name and shifts?** Yes, everything is on the Settings page and print headers follow.

**Does it work in private browsing?** If the browser blocks storage, the tool switches to memory mode and warns you; data is lost on refresh, so export a backup.

## Roadmap

- Roster: weekly templates and more rotation rules; import / export with the Shift Scheduler module.
- Archive boxes: photo attachments and printable labels.
- Night checks: photo attachments and issue-to-work-order (together with the Patrol PWA module).
- Scheduled automatic backup downloads.

## Known issues

- Data is local to one browser; no multi-user sync.
- The browser's month picker (`<input type="month">`) follows the browser language rather than the tool's UI language.
- No pagination for very large archive-box lists or check histories (history lists the last 60 days).
- Printing was verified through Chromium's PDF output; other browsers and physical printers were not tested one by one.
- Two small archive-box issues remain: after a search, the "filter" line in the print header does not refresh until the filter is chosen again; the status dropdown and the summary cards do not keep their selection in sync.

## Self-test results

| Category | Details |
|---|---|
| **Verified** | `npm test`: 106 tests pass (dates and leap years, shift statistics, attendance adjustments, copy last month, rotation fill, archive-box validation and import parsing, borrow history, check rows, backup validation and migration, storage fallback, presets, contrast, zh / en key parity, Excel write and read-back, static checks). `npm run test:e2e`: 25 steps pass in Chromium — first-run wizard; roster clicks, keyboard and context menu; deactivated people; copy last month; leap-year rotation fill; all four exports checked cell by cell with SheetJS and openpyxl; print preview and A4 landscape PDF (31 days on one page, buttons hidden, headers intact, dark theme printing black on white, an 80-row check sheet repeating headers with page numbers); required attendance notes; archive-box search, borrow / return, paste and xlsx import, GBK CSV, size-limit warnings, filtered export and re-import; night checks surviving a reload; settings driving print headers; backup and clear; every button has a handler; no Chinese left in the English UI; phone long-press; desktop / phone × light / dark × zh / en screenshots |
| **Simulated** | Full localStorage and unavailable storage (fake storage objects) |
| **Not verified** | Actual rendering in Safari and Firefox; printing on a physical printer; opening exports in Excel or WPS (read only with SheetJS and openpyxl); long-press on a real touch device |

Run tests: `npm test` (no dependencies); `npm run test:e2e` (needs Chromium; environment variables are described at the top of `test/e2e/run.js`; skipped when no browser is found).

## Third-party libraries

| Name | Version | Purpose | License | Source |
|---|---|---|---|---|
| SheetJS Community Edition (`lib/xlsx.full.min.js`) | 0.20.3 | Excel / CSV export and import | Apache-2.0 (`lib/SheetJS.LICENSE.txt`) | `https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js`, checksum in `lib/SOURCE.md` |

The previous version used the npm package xlsx 0.18.5, which has known vulnerabilities (prototype pollution when parsing crafted files, CVE-2023-30533; ReDoS, CVE-2024-22363). Because this tool reads user-supplied files, it now uses the official 0.20.3 build.

## License

[MIT](../LICENSE) © 2026 Xiaoding Studio.
