# Knowledge Base

[简体中文](README.md) | English

Write notes in Markdown, connect them with `[[wiki links]]`, and see the whole picture in a link graph. Data stays in your browser (IndexedDB) and can be exported as plain `.md` files at any time; the link syntax is compatible with tools such as Obsidian. Double-click `index.html`; it works offline. Chinese / English UI, light and dark themes.

## Features

- **Notes**: create, rename, delete to the trash (restore or delete permanently), pin; nested folders and "Move to…"; `#tags` including `#parent/child`; sort by updated, title or created; daily notes (open today's note in one click, configurable template).
- **Editor**: Markdown source with live preview (side by side / editor only / preview only); toolbar and shortcuts; autosave with status; typing `[[` opens fuzzy note-name completion (or creates a note); pasted images become attachments.
- **Markdown rendering** (own parser, XSS-safe): headings, paragraphs, emphasis, inline code, fenced code (language label, copy button), ordered / unordered / task lists (ticking in the preview writes back to the source), quotes, tables, rules, links, images, footnotes, `[[Note]]`, `[[Note|text]]`, `[[Note#Heading]]`, `![[Note]]` embeds (cycle-safe).
- **Backlinks**: backlinks with context snippets; "unlinked mentions" can be turned into links in one click; links to missing notes are dashed and create the note when clicked; **renaming rewrites every reference** (affected notes are listed first; text inside code blocks is never touched).
- **Link graph**: global graph (force-directed layout on Canvas, zoom, pan, drag, neighbour highlighting, click to open, colour and filter by tag or folder, orphans toggle), with a median frame time of about 16.7 ms at 1000 notes; a local graph shows the current note's neighbours.
- **Search**: full text (title boost, n-grams for Chinese, words for English) with highlighted snippets; `tag:`, `folder:` and `"exact phrase"`; quick switcher (Ctrl/Cmd+P).
- **Import / export**: import several `.md` files or a whole folder (structure kept, YAML front matter recognized, duplicate titles skipped / overwritten / renamed, images as attachments) and JSON backups; export a single note as `.md` or HTML, all notes as a ZIP (folder structure, attachments in `attachments/`, links kept as `[[ ]]`), or a full JSON backup with attachments.
- **Data**: IndexedDB (notes, folders, attachments, history, indexes and metadata stored separately) with versions and migrations; the last 20 versions of each note with diffs and restore; a warning when storage fails.
- **Demo data**: about 20 interlinked sample notes ("Sample Co. onboarding guide", "Patrol procedures", reading notes, a project retrospective…), so the graph looks good right away.
- Adjustable editor font size, focus mode, single-column layout on small screens.

## Screenshots

| Editor + preview | Link graph | Dark |
|---|---|---|
| ![Editor and preview](docs/screenshots/desktop-editor-light.png) | ![Link graph](docs/screenshots/desktop-graph-light.png) | ![Dark theme](docs/screenshots/desktop-dark.png) |

| Search · English | Graph · dark English | Phone · light | Phone · dark |
|---|---|---|---|
| ![English search](docs/screenshots/desktop-search-en.png) | ![English graph](docs/screenshots/desktop-graph-dark-en.png) | ![Note on a phone](docs/screenshots/mobile-note-light.png) | ![List on a phone](docs/screenshots/mobile-list-dark.png) |

Screenshots come from headless Chromium.

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark; values at the top of `css/app.css`), and the icon uses the design system's brand orange. Text and buttons all have at least 4.5:1 contrast; syntax colors and the search highlight are unchanged.

## Quick start

1. Download the repository and double-click `knowledge-base/index.html` (recent Chrome, Edge, Firefox or Safari).
2. On the welcome page choose "Load sample knowledge base", open a few notes to see their backlinks, then open the link graph.
3. For real use: create notes and type `[[` to link them; bring existing `.md` files or folders in through Import.

## Markdown and link syntax

| Syntax | Result |
|---|---|
| `[[Note]]` | Link to a note; dashed when missing, click to create |
| `[[Note\|text]]` | Custom link text |
| `[[Note#Heading]]` | Link to a heading inside a note |
| `![[Note]]` | Embed another note (cycle-safe) |
| `#tag`, `#parent/child` | Tags and nested tags |
| `- [ ] todo` | Task list, tickable in the preview |

## Data and backup

- Data lives in the browser's IndexedDB; UI preferences in localStorage.
- Export → Full JSON backup includes every note and attachment; Export → ZIP gives a plain Markdown folder that tools like Obsidian open directly.
- New computer or browser: export a JSON backup and import it there.

## FAQ

**Is anything uploaded?** No. The page's CSP forbids external network access; data stays local.

**Does it work with Obsidian?** Yes. The ZIP export is plain Markdown with `[[ ]]` links and relative attachment paths; Markdown folders exported from Obsidian can be imported.

**Will renaming break links?** No. Affected notes are listed before renaming and rewritten together; text in code blocks is left alone.

**I deleted something by mistake.** Deleted notes go to the trash and can be restored; edits can be compared and restored from version history.

**Does it slow down with many notes?** The graph is drawn on Canvas with acceleration (about 16.7 ms median frame time at 1000 notes in tests) and search uses an incremental index.

**What if I clear browser data?** The notes are removed with it. Export JSON backups regularly.

## Roadmap

- A note-template library and more daily-note variables.
- Replaying the graph's growth over time.
- Working with the AI Chat Workbench: save exported conversations straight into notes.

## Known issues

- In this environment's headless Chromium, the end-to-end test's single page crashes its renderer after about five minutes of intensive use, regardless of the action; the test now continues in fresh pages. It has not been reproduced in a normal browser and the cause is still open.
- Folder import relies on the browser's `webkitdirectory`; where it is missing, select multiple files instead.
- No multi-device sync (there is no server).

## Self-test results

| Category | Details |
|---|---|
| **Verified** | `npm test`: 92 tests (every Markdown construct and XSS cases, wiki-link parsing with aliases, heading anchors and escapes, incremental forward / backward link indexes, unlinked mentions, rename rewriting that leaves code blocks alone, search in Chinese and English with syntax and ranking, front matter, duplicate handling on import, ZIP writing parsed back with CRC checks, version history and diffs, numerical stability of the force layout, storage migration, language-pack parity). `npm run test:e2e`: 31 checks pass in Chromium (sample data, editing with `[[` completion, preview, backlinks, rename rewriting, graph click-through, search, quick switcher, daily notes, ZIP / JSON / single-note export, importing `.md` with attachments, trash and restore, backup validation, settings, dark and English UI, phone layout, frame time with 1000 notes, no console errors) |
| **Simulated** | None |
| **Not verified** | Actual rendering in Safari and Firefox; opening the exported ZIP in Obsidian itself (format-checked only); memory behaviour over long sessions (see Known issues) |

Run tests: `npm test` (no dependencies); `npm run test:e2e` (needs Chromium; see the top of `test/e2e/smoke.js`).

## Third-party libraries

None. The Markdown parser, force layout, ZIP writer and search index are implemented in this module.

## License

[MIT](../LICENSE) © 2026 Xiaoding Studio.
