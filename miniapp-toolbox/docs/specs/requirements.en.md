# Requirements (All-in-one Toolbox)

[简体中文](requirements.md) | English

## Background

All-in-one Toolbox is the end-user mini program ("install and use"). It shares its base with the open-source template `cloudbase-miniapp-ai-starter` (AI chat, image generation, copy studio, 11 local tools, demo mode, Chinese / English UI, dated model list, single-request input guard). This module adds the toolbox-only features; base fixes are kept in sync with the starter.

## Scope

| # | Requirement | Acceptance |
|---|---|---|
| R1 | Branding: display name "综合工具箱 / All-in-one Toolbox" (app.json, language packs, About, Me); `projectname` `miniapp-toolbox`, `appid` `touristappid`; `package.json` name `miniapp-toolbox`, version 0.1.0, no dev dependencies or lint scripts; no split-out open-source files | "Branding" cases in `tb-pages.test.js` |
| R2 | 8 local tools: rmb, loan, countdown, diff, radix, color, regex, random — each with page files, pure `logic.js`, zh / en copy, registration in `config/tools.js` and `app.json`, unit tests; one-tap copy of results; validated input with clear errors | `tb-<tool>.test.js`, `tb-tool-pages.test.js`, static checks of all tools in the base `c4-pages.test.js` |
| R2.1 | RMB in words: down to fen, zero rules, "整", negatives, maximum; thousands separators | Official examples and edge cases |
| R2.2 | Loan: equal installments and equal principal; periods, annual rate, first-N-period schedule, total interest | 0% rate, 1, 360 and 600 periods |
| R2.3 | Countdown: local CRUD, days left / passed, yearly repeat, pin to home | Feb 29, pin limit 3, corrupt data kept aside |
| R2.4 | Text diff: line-based LCS / Myers, highlighting, changed-line counts, input limits | Minimal edits checked against an LCS DP, limits and fallback |
| R2.5 | Radix: 2 / 8 / 10 / 16 / 36, BigInt, invalid-input hints | BigInt and digit-wise paths agree, 1024-bit limit |
| R2.6 | Color: HEX / RGB / HSL, preview, WCAG contrast against black and white | Known contrast values, grades on raw values |
| R2.7 | Regex: pattern + flags + text, matches and groups; text and match limits; catastrophic-backtracking guard; invalid-pattern hints | Every risky shape in the list rejected, safe patterns accepted |
| R2.8 | Random: draws without repetition, random numbers (range, count, repeats), dice; `wx.getRandomValues` preferred with a fallback notice | No repeats, more picks than names, fallback notice |
| R3 | Template packs in `config/template-packs.js`: general (12, always on) + property security (6), e-commerce (4), media (4); fill-in fields, fictional placeholders, zh / en prompts | `tb-packs.test.js` |
| R3.1 | Presets grouped by pack: "information security review" lives in the property-security pack (reason in design) | `tb-packs.test.js` |
| R3.2 | "Template packs" in settings: switch optional packs (only general by default); copy studio groups by pack and hides disabled packs; home entries follow; included in backups, old backups use defaults | `tb-pages.test.js`, `tb-prefs.test.js` |
| R4 | Home personalization: up to 8 pinned tools or templates (reorder / remove in settings) with sensible defaults; optional nickname in the greeting; pinned countdowns as home cards; all stored locally and backed up | `tb-pages.test.js`, `tb-prefs.test.js` |
| R5 | Tests: `node --test` and all `scripts/check.js` rules pass | README "Self-test results" |
| R6 | Docs: zh / en READMEs (positioning, features, quick start, configuration, packs, backup, FAQ, roadmap incl. phase-2 cloud sync, compliance, three-column self-test), screenshots | README.md, README.en.md |
| R7 | Engineering: repository ESLint, Prettier, sanitization scan and module checks pass | PR description |

## Non-goals

- No cloud functions or server code here (phase 2 is a separate item); no API gateway, reverse proxy or token forwarding.
- No changes to unrelated base logic (model list, AI service, error codes, storage internals, existing page styles).
- No new third-party libraries.
