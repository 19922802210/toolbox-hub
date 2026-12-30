# Design

[简体中文](design.md) | English

## 1 Structure

- `js/core/`: pure logic (UMD, unit-tested in Node): `schedule.js` task generation and status rules, `workorder.js` work-order state machine, `stats.js` statistic definitions, `chart-math.js` chart scales, `image-math.js` resize math, `csv.js`, `backup.js`, `service.js` business services (every write goes through one mutex queue), `store.js` storage interface plus the in-memory implementation.
- `js/idb-store.js`: the IndexedDB implementation, run against the same contract tests as the in-memory store (`test/contract/`).
- `js/ui/`: views and shared UI; `js/charts.js` hand-drawn SVG charts; `sw.js` the Service Worker.

## 2 Data model (IndexedDB)

- Master data: `areas`, `items` (check items), `templates`, `points` (with codes and items), `routes` (ordered points, schedule, allowed deviation), `people` (inspectors).
- Records: `runs` (one patrol), `checkins` (point check-ins with per-item results), `tickets` (work orders with their timeline); photos are stored separately as Blobs and referenced by id.
- The database is versioned with migrations; read failures or corrupt data raise a warning and never overwrite the original.

## 3 Tasks and statuses

Daily tasks come from route schedules (every day, or certain weekdays at certain times). Starting within the allowed deviation is on time, later is late, and not started by the end of the day is missed. Everything uses the device's local time; a schedule crossing midnight belongs to the day it starts.

## 4 Work-order state machine

| Action | From | To | Note required |
|---|---|---|---|
| start | open | processing | No |
| submit | processing | review | No |
| close | review | closed | No |
| reject | review | processing | Yes |
| sendBack | processing | open | Yes |

Every transition records time, person, note and optional after photos; illegal transitions are rejected in the service layer.

## 5 Service Worker

The app shell is precached under a cache name carrying a build fingerprint (`npm run stamp` derives it from the shell files); activating a new version deletes old caches; navigation is offline-first and the page offers "reload to update" when a new version is waiting. Nothing is registered on `file://`.

## 6 Statistic definitions

Completion = completed tasks / scheduled tasks; late and missed follow section 3; issues count abnormal item results; average resolution time = mean of (closed − created); overdue rate = share of work orders closed after their due date or currently past due; the heat map groups issues by hour of occurrence.
