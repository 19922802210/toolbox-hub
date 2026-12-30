# Requirements: Property Office Desk

[简体中文](requirements.md) | English

A local web page that runs by double-clicking `index.html`, works offline, stores data in localStorage with JSON backup import / export, and exports Excel through the local SheetJS copy.

## General

- R0.1 Fictional sample data only (Zhang San, Li Si, Sample Co.); no real personal data or keys.
- R0.2 Chinese UI by default with an English switch; code comments in Chinese.
- R0.3 Light and dark themes (manual or follow the system); phones and large screens.
- R0.4 Empty, loading and error states on every page.
- R0.5 Double-click protection on every button that writes or exports.
- R0.6 No dead buttons.
- R0.7 No external resources; works offline.

## R1 Roster

Monthly calendar (people × days with weekdays); add, delete, rename and reorder people; custom shift names, colors and statistic categories with day / night / rest / leave presets; click to cycle shifts; right-click or long-press shift menu; per-person counts and night shifts; copy last month by day number with confirmation; Excel export with statistic columns; A4 landscape print styles in `css/print.css`.

## R2 Attendance

Totals from the roster (attendance = day + night shifts, nights, rest, leave); manual adjustments per item with a required note, shown next to the original values and removable; Excel export with automatic, adjusted and final values plus notes.

## R3 Archive boxes

Fields: number, name, location, status (in / out / pending fix / fixed), borrower, borrow date, notes; CRUD, keyword search and status filter; unique numbers, borrower and date required when out; bulk import by paste or Excel / CSV with preview, error rows and skip / overwrite for duplicates; export of the current filter; colored status tags.

## R4 Night checks

A sheet per date with maintainable time slots × check points; condition / action / inspector per row, saved to that day; point edits never change history; history by date with open and delete; Excel export and A4 printing.

## R5 Home

Month overview, today's duty grouped by shift, archive-box status counts, last five check days with completed points.

## R6 Data safety

Backup reminder after 7 days with changes; import validates format and version, leaves data untouched on failure and confirms before overwriting; clearing everything requires typing a confirmation word; memory-mode fallback with a warning when storage fails.

## v2 additions

- R7 Generalization: organization, department, title, print header, signature lines, default shifts, check slots and points are configurable; 4 presets; first-run wizard.
- R8 Bilingual: UI, export headers and print titles follow the UI language; language-pack parity tested; README and docs in both languages.
- R9 Security: SheetJS 0.20.3 (fixes known parser vulnerabilities); limits on import size, rows and pasted characters.
- R10 Completion: deactivating people, rotation fill, borrow history and overdue warnings, issue summary, holidays, keyboard operation.
- R11 Verification: all four Excel exports checked in real Chromium (cross-read with SheetJS and openpyxl) and A4 landscape printing checked through rendered PDFs.
