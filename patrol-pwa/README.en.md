# Patrol PWA

[简体中文](README.md) | English

An offline patrol tool for security and maintenance staff in malls, office buildings and residential communities: walk a route in a basement or plant room with no signal, check in at each point, tick each check item, photograph problems and turn them into work orders; supervisors read the statistics on a computer. All data lives in the device's IndexedDB; no server is needed. Installable to the home screen and usable offline. Chinese / English UI, light and dark themes, large-text mode.

## Features

- **Master data**: areas; points (name, location, area, point code, check-item list); check-item templates reusable by point type; routes (ordered points, schedule by day or weekday and time, allowed deviation); inspectors.
- **Patrolling** (phone-first): today's tasks are generated from schedules (to do / in progress / done / late / missed); check in by scanning the point's QR code (when the browser supports `BarcodeDetector`), typing the point code, or picking from a list; out-of-order check-ins warn but continue; each item is normal / abnormal / not applicable, abnormal needs a note and may get photos (compressed to 1280 px on the long side, JPEG); every step is saved immediately, so a reload loses nothing; a summary at the end (duration, completion, issues).
- **Work orders**: one tap turns an abnormal item into a work order, or create one manually; title, description, location, photos, priority, assignee, due date; states open → processing → review → closed (with reject and send-back), each transition logged with time, person, note and after photos as a timeline; overdue highlighting, filters by status / priority / area / overdue, sorting and search.
- **Statistics** (hand-drawn SVG charts): completion trend, missed and late patrols, issues by point / item / area, work orders opened vs closed, average resolution time, overdue rate, priority mix, an hourly issue heat map; date range; charts export to PNG and data to CSV / Excel.
- **QR labels**: A4 label sheets with point names and codes.
- **Offline and PWA**: precached app shell, versioned caches, old-cache cleanup, an update prompt; online / offline indicator.
- **Data**: versioned IndexedDB with migrations; JSON backup export (photos optional) and import (merge or overwrite, validated first); storage estimate and a "request persistent storage" button; cleanup of photos from closed work orders older than N days.
- **Demo data**: "Sample Plaza" with 3 areas, 12 points, 2 routes and 30 days of patrols and work orders (inspectors Zhang San, Li Si, Wang Wu), so the statistics page is populated right away.

## Screenshots

| Today · phone | Check-in · phone | Work order · phone | Today · dark |
|---|---|---|---|
| ![Today](docs/screenshots/mobile-today-light.png) | ![Check-in](docs/screenshots/mobile-checkin-light.png) | ![Work order](docs/screenshots/mobile-ticket-light.png) | ![Today dark](docs/screenshots/mobile-today-dark.png) |

| Statistics · desktop | Statistics · dark | Work orders · dark | QR labels |
|---|---|---|---|
| ![Statistics](docs/screenshots/desktop-stats-light.png) | ![Statistics dark](docs/screenshots/desktop-stats-dark.png) | ![Work orders dark](docs/screenshots/desktop-tickets-dark.png) | ![Labels](docs/screenshots/desktop-labels-light.png) |

Screenshots come from headless Chromium.

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark; values at the top of `css/app.css`). The app icons and `theme-color` also use the design system's brand orange. Text and buttons all have at least 4.5:1 contrast.

## Quick start

**Just look around (double-click)**: download the repository, double-click `patrol-pwa/index.html` and choose "Load demo data" on the welcome page. Every business feature works this way; only offline caching and "install" are unavailable, because browsers register Service Workers only on `http(s)` pages.

**Install as an app and use offline**:

```bash
cd patrol-pwa
npm run serve        # Node built-ins only, listens on 127.0.0.1 and prints the address
```

Open the printed address in a desktop browser and use the install button in the address bar. To install on a phone, the phone must reach the app over `https` or `localhost`: opening the computer's LAN IP gives plain `http`, where browsers refuse Service Workers, so use a static host with https (your responsibility) or forward `localhost` on the phone. Once installed it opens offline.

## Configuration

| Where | What |
|---|---|
| Master data → areas / points | Point codes are used for scanning and typed check-ins; check items can be copied from templates |
| Master data → routes | Point order, schedule (daily or by weekday), allowed deviation (for late / missed) |
| People | Just a list of names; pick the current inspector in the top bar |
| Settings | Language, theme, large text, photo quality, storage usage, persistent storage, photo cleanup, backup |

## Data and backup

- Data lives in the browser's IndexedDB on the device (photos as Blobs); UI preferences in localStorage.
- Settings → Backup exports JSON, optionally with photos (as base64, making the file larger); import validates structure and version first and can merge or overwrite.
- Use "Request persistent storage" in settings to make it less likely that the browser evicts data when space runs low.
- New phone or browser: export a backup, then import it on the new device.

## FAQ

**Why can't I install it after double-clicking?** Service Workers need an `http(s)` page; open it through `npm run serve`.

**Where is the scan button?** It hides itself when the browser lacks `BarcodeDetector` (for example some iOS versions); type the point code or pick from the list instead.

**Do photos take much space?** Each is a JPEG with a 1280 px long side, usually 100–300 KB; old photos of closed work orders can be cleaned up in settings.

**Is patrol data lost without a network?** No. Every step is written to IndexedDB immediately, and nothing needs uploading (there is no server).

**Can data from several phones be combined?** Yes. Export a backup on each and import them on the supervisor's computer with "merge"; records are not duplicated.

**How do I print point QR codes?** Pick points on the Labels page, print on A4 and stick them on site.

**Is data sent anywhere?** No. The page's CSP forbids external network access; data stays on the device.

## Roadmap

- Exchange with the night checks of the Property Office Desk module (issues to work orders).
- PDF reports for work orders.
- NFC check-ins where Web NFC is available.

## Known issues

- iOS Safari limits PWA storage and may clear it; export backups regularly for long-term use.
- Scanning depends on `BarcodeDetector`, which not every browser supports.
- Opening the app via a LAN IP is plain `http`, so phones cannot install it (browser restriction).

## Self-test results

| Category | Details |
|---|---|
| **Verified** | `npm test`: 129 tests (task generation and late / missed rules, the work-order state machine with legal and illegal transitions, statistic definitions, chart scales and coordinates, photo resize math, CSV escaping, backup validation and migration, the storage contract on the in-memory store, QR encoding that decodes back, the Service Worker fingerprint, language-pack parity, debounced saving). `npm run test:e2e`: 20 steps pass in Chromium — `file://` launch and demo data, Service Worker registration and shell cache, the IndexedDB store passing the same contract tests as the in-memory store, a full patrol (code check-in, issue with photo compression and work order, reload mid-way without loss, out-of-order check-in, summary), a work order through to closed, 8 statistics charts, CSV / Excel / PNG export, merging a backup with photos without duplicates, reloading and working offline, phone and desktop × light / dark screenshots |
| **Simulated** | Going offline (Playwright network emulation) |
| **Not verified** | Scanning on a real phone (`BarcodeDetector` is unavailable in headless browsers); installation and storage behaviour on iOS Safari; real camera photos |

Run tests: `npm test` (no dependencies); `npm run test:e2e` (needs Chromium; see the top of `scripts/e2e.js`). After changing shell files, run `npm run stamp` to update the Service Worker fingerprint.

## Third-party libraries

| Name | Purpose | License | Source |
|---|---|---|---|
| SheetJS Community Edition 0.20.3 (`lib/xlsx.full.min.js`) | Excel export | Apache-2.0 (`lib/SheetJS.LICENSE.txt`) | `https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js` |
| qrcode-generator (`lib/qrcode.js`) | Point QR codes | MIT (`lib/qrcode-generator.LICENSE.txt`) | `https://github.com/kazuhikoarase/qrcode-generator` |

## License

[MIT](../LICENSE) © 2026 Xiaoding Studio.
