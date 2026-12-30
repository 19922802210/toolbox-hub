# Design (v2)

[简体中文](design.md) | English

## 1 Technology

A static web page: classic `<script>` tags in the UMD style (browser globals, `require`-able in Node for unit tests), no ES modules, no build step, no external resources; double-click `index.html` to run. Excel I/O uses SheetJS Community Edition 0.20.3 (`lib/`). CSP is `default-src 'self'`; code never sets the `style` attribute (blocked by the CSP) and uses CSSOM instead.

## 2 Layout

```
index.html            entry point and CSP
css/style.css         design tokens (colors, spacing, radii, shadows), layout, light / dark themes
css/print.css         print styles (A4 landscape, hidden navigation and buttons, white paper in dark theme, repeated headers)
i18n/zh-CN.js en.js   language packs (identical keys, covered by a test)
js/core.js            dates, shift statistics, attendance adjustments, copy last month, rotation fill
js/boxes.js           archive-box validation, import parsing (header matching, number formats, date cells), borrow history, limits
js/data.js            v2 data structure, empty data, presets, backup validation and v1 → v2 migration
js/presets.js         4 presets (mall security, office building, residential, cleaning)
js/store.js           localStorage access, memory-mode fallback, legacy-key migration
js/xlsx-io.js         Excel export (frozen panes, A4 landscape, fit to width, print titles, page numbers) and import (encoding detection)
js/ui.js editors.js   shared UI: toast, confirm dialog, menus, form editors
js/page-*.js          pages; js/wizard.js first-run wizard; js/app.js routing, theme, language
lib/                  SheetJS original, license, source notes (SOURCE.md holds the checksum)
test/*.test.js        node:test unit tests; test/e2e/run.js browser end-to-end test
```

## 3 Data model

- Storage keys: `property-office-desk:data` (all business data as one JSON) and `property-office-desk:prefs` (theme, language). All local pages opened from `file://` share one storage origin, so keys carry the module name.
- Structure (v2): `settings` (organization, department, title, print header, signature lines, check slots and points…), `staff` (with an `archived` flag), `shifts`, `schedule[yearMonth][personId][day] = shiftId`, `adjustments[yearMonth][personId]` (adjustments and notes), `holidays`, `fill` (rotation parameters), `boxes` (status codes `in / out / pending / fixed`, `history` of borrows), `inspections[date]` (rows with `result`), `meta` (`rev`, `setupDone`, `demo`).
- Migration: data under the old key `pm_toolbox_v1` (v1) is converted to v2 (Chinese status names become codes, new fields are added); the old key is removed only after the new key is written and verified. Corrupt data is never overwritten; the user is asked to export or clear it.

## 4 Key logic

- **Statistics**: each shift has a category (day / night / rest / leave), so renaming never changes statistics; attendance = day + night; night count = night-category days.
- **Attendance adjustments**: add or subtract days per item, a note is required; final values never go below 0 and the total never exceeds the days in the month.
- **Copy last month**: by day number; extra days are dropped when the target month is shorter; asks first if the target month has data.
- **Rotation fill**: a cycle (for example "day, day, night, rest") staggered per person, continuing from the previous month's position.
- **Archive-box import**: columns matched by header name (tolerating asterisks, brackets, a title row above, an index column), fixed order without a header; numbers trimmed with leading zeros kept; statuses in Chinese or English; text dates and Excel date cells; duplicates skipped or overwritten; limits of 5 MB, 5000 rows, 1 million pasted characters and 20,000 boxes.
- **Excel export**: after SheetJS writes the file, `XLSX.CFB` edits the XML inside the zip to add what the community edition does not write: frozen panes, A4 landscape, fit to width, print title rows and page numbers. Headers follow the UI language.

## 5 Printing

`css/print.css`: A4 landscape; navigation, buttons and hints hidden; black on white even in the dark theme; fixed column widths so 31 roster days fit on one page; rows never split across pages; `thead` repeats on every page; page numbers in the footer. The e2e test uses Chromium's `page.pdf()` to check page counts and text positions and renders PNGs into `docs/screenshots/`.

## 6 UI and accessibility

Design tokens are CSS variables in `css/style.css` (ready to be swapped for the repository's design system); themes follow the system by default; buttons are protected against double clicks; destructive actions ask for confirmation; roster cells work with the keyboard (arrows, Enter, number keys, Delete); on phones a long press opens the shift menu and navigation moves to the bottom; contrast is covered by a test.

## 7 Fallbacks

When localStorage is unavailable or full, the tool warns and switches to memory mode; if SheetJS fails to load, export and import buttons report an error while everything else keeps working.
