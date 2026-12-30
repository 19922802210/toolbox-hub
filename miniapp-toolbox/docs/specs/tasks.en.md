# Tasks (All-in-one Toolbox)

[简体中文](tasks.md) | English · Requirements: [requirements.en.md](requirements.en.md) · Design: [design.en.md](design.en.md)

- [x] T1 Branding: app.json, brand name in language packs, About brand card, Me title, project.config, package.json; remove the module's LICENSE, CONTRIBUTING, `.github/`, ESLint config, lock file and release draft (R1)
- [x] T2 Copy extension layer `locales/merge.js` and `toolbox-*.js`; new icons `utils/icons-toolbox.js`
- [x] T3 Pure functions and tests for rmb, loan, countdown, diff, radix, color, regex, random (R2)
- [x] T4 The 8 tool pages, registered in `config/tools.js` and `app.json`; page flow tests (R2)
- [x] T5 `config/template-packs.js`: 14 industry templates, 3 industry presets, zh / en copy, demo outputs (R3, R3.1)
- [x] T6 Copy studio grouped by pack, presets filtered by pack, home entries follow packs (R3.2)
- [x] T7 `utils/prefs.js`; packs page, personalization page; "Personalize" card in settings (R3.2, R4)
- [x] T8 Home: nickname greeting, countdown cards, pinned-tools grid (R4)
- [x] T9 Backup extensions: countdowns, personalization validation, compatibility with old and starter backups (R3.2, R4)
- [x] T10 Base tests updated for the new counts (tools 11 → 19, project name, backup id); `node --test` and `scripts/check.js` pass (R5)
- [x] T11 zh / en READMEs, CHANGELOG, docs/specs (R6)
- [x] T12 Repository ESLint, Prettier, sanitization scan and module checks pass (R7)
- [x] T13 Regression fixes from the preview review: demo messages get ids, full-width buttons under style v2, readable disabled buttons, `check.js` skips `.tmp/`, home grid without the duplicate "Me" entry
- [ ] T14 Verify in WeChat DevTools and on a real device (needs DevTools; screenshots in the README are approximate renderings)
