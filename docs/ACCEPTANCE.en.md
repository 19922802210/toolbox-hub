# Wrap-up acceptance report

[简体中文](ACCEPTANCE.md) | English

> The final acceptance test (2026-12-31, after every PR was merged) is reported in [ACCEPTANCE-TEST.en.md](ACCEPTANCE-TEST.en.md).

Date: 2026-12-30 (evening, UTC+8). Scope: A1–A3, B8, B10–B14, C and D, which this session owns. Tasks 3–7 belong to another session and task 9 was not assigned here. The repository stays private, no Release was published and nothing was deployed.

## 1. What is done

| # | Item | Folder | PR | Status |
|---|---|---|---|---|
| 0 | Open-source foundation (license, bilingual READMEs, contributing guide, code of conduct, security policy, templates, CI, sanitization scan) | root | #1 | Merged |
| A1 | All-in-One Toolbox (mature version): AI chat / images / Copy Studio, 19 local tools, industry template packs, home personalization | `miniapp-toolbox/` | #7 | Merged |
| A2 | CloudBase AI Starter 0.2.0: dated model list, input-length guard, tourist-mode demo | `cloudbase-miniapp-ai-starter/` | #10 | Merged |
| A3 | Property Office Desk v2: rosters, attendance, archive boxes, night checks, Excel export and A4 printing | `property-office-desk/` | #11 | Merged |
| B8 | Shift Scheduler: constraint search plus annealing, minimal conflict sets and relaxations, CLI | `shift-scheduler/` | #13 | Merged |
| B10 | Brand Studio: logo SVG editor, brand palette, icon ZIP and brand kit | `brand-studio/` | #30 | In review |
| B11 | AI Chat Workbench: bring-your-own endpoints, side-by-side comparison, demo mode, no proxy of any kind | `ai-chat-workbench/` | #12 | Merged |
| B12 | Patrol PWA: offline check-ins, work orders, statistics charts, QR labels | `patrol-pwa/` | #15 | Merged |
| B13 | Knowledge Base: Markdown, wiki links, graph, full-text search, import / export | `knowledge-base/` | #22 | Merged |
| B14 | Mall Tycoon: 36-month management game, 27 events, public formulas, balance tool | `mall-tycoon/` | #31 | In review |
| C | Mini program phase 2: design docs, three cloud functions (`wx-server-sdk` ^4.0.3, AI as the calling user), client cloud sync (experimental, off by default) | `miniapp-toolbox/` | #27 | In review (**not deployed**) |
| D | Wrap-up: README overview and statuses, supporting tools, compliance correction, draft release notes, final sanitization scan, this report | root | #34 | In review |

Two other lines work in the same repository: the quality line (`core-quality*`: sanitization scan and module checks, review round 4 fixes, the rename in #25) and the UI line (`ui/*`: design system, mini program previewer, module palettes and refreshed screenshots). Where their changes are already in `main`, this line's modules build on them without overwriting anything.

**Rename** (the owner's request of 12-30): display names are now 「工具箱中枢 / Toolbox Hub」 for the repository, 「综合工具箱 / All-in-One Toolbox」 for the mini program and tool set, and 「物业办公工具台」 (Property Office Desk) for the office desk. The quality line's #25 does the repository-wide replacement and adds a regression test; the modules this line added (B10, B14, C) use the new names from the start, and B13's backup id is now the neutral `knowledge-base`. This PR merges #25, so the statuses in README, PROGRESS and CHANGELOG match the renamed text.

## 2. Test results

On the evening of 12-30 the owner merged #21–#25, #28, #29, #32 and #33. The remaining #27 → #30 → #31 → #34 are stacked: the latest `main` was merged into each of them in turn (git reported no textual conflicts), and each branch passed its own self-test. On this PR's merge result (= `main` after every PR is merged), `npm run check` **exits 0**, the display-name regression test passes and the private word list scan finds 0 hits; the table shows that result.

| Check | Result |
|---|---|
| ESLint (`--max-warnings=0`) | 0 errors, 0 warnings |
| Prettier | all files pass |
| Sanitization scan (files + private word list) | 1479 files, 0 hits |
| Module checks | 10 modules, 0 errors, 0 warnings |
| Root script tests | 148 pass (with coverage thresholds) |

| Module | Unit tests | Browser e2e (headless Chromium) |
|---|---|---|
| All-in-One Toolbox `miniapp-toolbox/` | 552 (99 for phase 2) | n/a: page flows run against a fake `wx` inside the unit tests; screenshots are approximate renderings by `tools/wx-preview` |
| CloudBase AI Starter `cloudbase-miniapp-ai-starter/` | 350 | same |
| Property Office Desk `property-office-desk/` | 106 | 25 steps pass (four Excel exports checked cell by cell, A4 landscape PDF) |
| Shift Scheduler `shift-scheduler/` | 131 | 56 checks pass |
| Brand Studio `brand-studio/` | 136 | 32 steps pass (ZIPs verified three ways) |
| AI Chat Workbench `ai-chat-workbench/` | 133 | 31 steps pass (local fake SSE server) |
| Patrol PWA `patrol-pwa/` | 129 | 20 steps pass |
| Knowledge Base `knowledge-base/` | 92 | 31 checks pass (including graph frame times with 1000 notes) |
| Mall Tycoon `mall-tycoon/` | 107 | 19 steps pass (save / load byte-identical) |
| Design system `design-system/` (UI line) | 69 | smoke test passes |
| Mini program previewer `tools/wx-preview/` (UI line) | 62 | — |
| **Total** | **2015** | all 8 suites pass |

Environment: Node 24, Linux, headless Chromium. No WeChat DevTools and no real devices.

## 3. Final sanitization check

- **File contents**: the 1462 files that would be committed have **0 hits** with the rules and the private word list. Demo data only uses fictional people and places; negative key-like samples in tests are built at runtime.
- **git history** (`npm run sanitize:history`, all refs, 119 commits and 1863 file versions): 0 hits in file versions. The only hits are in **commit metadata generated by GitHub**: the titles of 18 web "Merge" commits contain the account name (which looks like a phone number), and the author / committer fields of those 18 merges and of the very first commit hold the account name and email. They are not in any file and a PR cannot change them; you decide how to handle them (section 5 and the pre-publication checklist in [repo-settings.en.md](repo-settings.en.md)).
- Per-PR scan records are in [sanitization-report.md](sanitization-report.md).

## 4. Unfinished and degraded items

| Item | Reason / state |
|---|---|
| **Mini program phase 2 is not deployed** | As requested, only the deployment guide was written, waiting for your confirmation. The cloud functions have never run in a real environment; `miniapp-toolbox/docs/phase2/test-plan.en.md` §4 lists 20 points that need one (actual `SOURCE` values, whether calls made as the user count against the Growth Plan quota, atomic conditional updates, callFunction size limits, real resource point use, ...) |
| **Neither mini program was checked in WeChat DevTools or on a device** | Not available here. Page flows run against a fake `wx`; README screenshots are approximate renderings by `tools/wx-preview` and are labeled as such |
| **Phase-3 image model needs checking** | The official Growth Plan page lists only `hy-image-v3.5` for phase 3, while both mini programs and the cloud functions call `hy-image-v3.5-preview`. `docs/COMPLIANCE.en.md` used to list both for phase 3; it is corrected and explained. Whether `-preview` keeps the free quota in phase 3 and how to call `hy-image-v3.5` depend on the official docs being updated |
| Phase 2 does not sync countdowns | Phase 2 was designed on the starter's base; countdowns are data the toolbox added. Listed under known issues and the roadmap |
| Web modules were tested in Chromium only | No Safari, Firefox or real phones; phone layouts are Chromium touch emulation |
| Two small Property Office Desk issues | After an archive-box search, the filter note in the print header does not refresh; the status dropdown and the stat cards are not linked. Both are in the module's known issues |
| Knowledge Base e2e split into sections | Headless Chromium here crashes a renderer after about 5 minutes on one page, so the e2e continues on fresh pages; the root cause was not chased before the deadline (known issue) |
| Brand Studio | Replacing the brand name does not shrink the font; rounded and brush fonts depend on the system |
| Mall Tycoon | No separate technical design doc (algorithms and save format are in `docs/game-design.en.md` §16); the sound was not checked by ear |
| Mini program self-check output | `scripts/check.js` prints Chinese only (inherited from the base); root scripts and the newly written scripts print both languages |
| Repository slug unchanged | As requested, only suggestions; see section 6 |

No half-finished branch is left: every branch belongs to a self-tested PR.

## 5. What you need to do next

1. **Merge the remaining 4 PRs in order**: #27 → #30 → #31 → #34. All four branches have the latest `main` merged in and pass every check; merging a later PR first also brings the earlier stacked commits into `main`. Also, #29 (UI line: knowledge-base palette and refreshed screenshots) targeted `hub/b13-knowledge-base` and was merged after #22, so those 11 files are not in `main` yet; `ui/knowledge-base` merges into `main` without conflicts, so the UI line (or you) can open one more PR from it.
2. (If planned) the Muse review: the PR descriptions and this report can serve as review material.
3. **Deploy phase 2**: read `miniapp-toolbox/docs/phase2/deploy.en.md` and `resource-estimate.en.md` first, then deploy by hand (Cloud Functions V1, classic document database) and check `test-plan.en.md` §4 item by item on a trial version. **Do not turn on pay-as-you-go overage, auto-renewal or plan deductions.**
4. **Before 2027-01-01, check the phase-3 image model** (section 4 and `docs/COMPLIANCE.en.md` §3). Then change `IMAGE_MODEL` and the `check.js` allow-list in both mini programs and the phase-2 cloud function model list together.
5. **Walk through both mini programs in WeChat DevTools and on a device** (individual entities can only use AI features in a trial version) and open issues for what you find.
6. **Decide whether to go public**: follow the checklist in [repo-settings.en.md](repo-settings.en.md) for the account name and email in git history (turn on "Keep my email addresses private", use the PR title for merge commits; rewriting history or starting a clean repository is your call and irreversible), and decide whether the account name is fine to show publicly.
7. **Repository settings**: About description and Topics (suggested in repo-settings); replace the social preview with `design-system/docs/social-preview.png` regenerated by #25.
8. **Release**: once everything is merged, publish v0.1.0 by hand from the draft in [RELEASE-v0.1.0.md](RELEASE-v0.1.0.md) (the project never publishes on its own).
9. Optional: delete merged branches (including `hub/00-foundation`, whose extra commit is already in `main` as 0029bcd).

## 6. Rename suggestions (waiting for your confirmation)

| Item | Now | Suggestion |
|---|---|---|
| Repository slug | `dinglaoban-hub` | `toolbox-hub`. GitHub redirects the old URL; in the same commit, update the clone commands in the READMEs, the root `package.json` `name`, and the slug allowed by the regression test |
| GitHub description | the old hub name | "工具箱中枢 / Toolbox Hub: WeChat mini program AI templates and offline office web tools" |
| Copyright holder | `Xiaoding Studio` | A copyright holder, not a display name, so unchanged; tell me if it should change |
| Code prefixes | component prefix `dl-`, mini program storage prefix `dl:`, the knowledge base's local database `dlb-knowledge-base` and preference key `dlb-kb:prefs` | Keep: they are code identifiers, and renaming them would orphan existing local data unless a migration is written |

## 7. PR list

- This line: [#1](../../../pull/1), [#7](../../../pull/7), [#10](../../../pull/10), [#11](../../../pull/11), [#12](../../../pull/12), [#13](../../../pull/13), [#15](../../../pull/15), [#22](../../../pull/22) (merged); [#27](../../../pull/27), [#30](../../../pull/30), [#31](../../../pull/31) and [#34](../../../pull/34) (in review).
- Other lines (merged on 12-30): #21, #23, #24, #28, #29 (UI line; #29 went into `hub/b13-knowledge-base`, see section 5 item 1), #25 (rename), #32 (8 shift scheduler fixes) and #33 (quality-line wrap-up).
