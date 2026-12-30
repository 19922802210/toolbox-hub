# Toolbox Hub Design System (design-system)

[中文](README.md)

The shared UI foundation for every web module and mini program module in this repository: one set of design tokens (color, spacing, radius, shadow, type, motion) that builds into web and WeChat mini program outputs, plus a set of ready-made components. Warm orange theme, light and dark, following the system setting by default.

## Features

- **Design tokens**: `tokens.js` is the single source of truth. The build checks 36 text contrast pairs (AAA for body text, AA for secondary text and tags, at least 3:1 for white text on the primary button).
- **Web components** (classic scripts, work when you double-click `index.html`, no external resources): app shell (sidebar / top bar / mobile bottom tab bar), buttons, forms, cards, stats with sparklines, lists, tables, tags, tabs, empty / loading / error states, skeletons, toasts, confirm dialogs, bottom sheets, demo-mode banner, theme switching, built-in strings in Chinese and English.
- **Mini program kit**: 19 `dl-*` components (buttons, list rows, segmented control, search, state container, skeletons, toast, confirm dialog, action menu, bottom sheet, custom navigation bar, floating tab bar, demo-mode banner and more), a sparkline helper that needs no canvas, a theme behavior with `page-meta` injection, API-compatible with the earlier All-in-One Toolbox components, plus a bilingual demo app you can import into WeChat DevTools; see [`miniprogram/README.en.md`](miniprogram/README.en.md).
- **Icons**: 230 Phosphor icons (regular / fill / duotone) rendered as CSS masks that follow the text color.
- **Gallery**: [`gallery/index.html`](gallery/index.html). Double-click to open; switch between 中文 and English in one click (it follows the browser language until you pick one), and every button does something.

## Screenshots

| Desktop · light | Desktop · dark |
|---|---|
| ![Gallery, desktop, light](docs/screenshots/gallery-desktop-light-en.png) | ![Gallery, desktop, dark](docs/screenshots/gallery-desktop-dark-en.png) |

| Mobile · light | Mobile · dark |
|---|---|
| ![Gallery, mobile, light](docs/screenshots/gallery-mobile-light-en.png) | ![Gallery, mobile, dark](docs/screenshots/gallery-mobile-dark-en.png) |

Mini program demo in English (rendered with [wx-preview](../tools/wx-preview/README.en.md); switch the language under Me → Language, or it follows WeChat's language):

| Home · light | Home · dark | States · error | Detail |
|---|---|---|---|
| ![Mini program home, light](docs/screenshots/mp-en-overview-light.png) | ![Mini program home, dark](docs/screenshots/mp-en-overview-dark.png) | ![Mini program error state](docs/screenshots/mp-en-states-error-dark.png) | ![Mini program detail](docs/screenshots/mp-en-detail-light.png) |

## Quick start

### See it

Double-click `design-system/gallery/index.html`. Use the controls at the top right to switch System / Light / Dark and 中文 / English.

### Use it in a web module

1. Copy the outputs into the module's `vendor/dl-ui/`:

   ```bash
   node design-system/scripts/sync.js web <module-dir>          # copies dl-tokens.css, dl-ui.css, dl-icons.css, dl-ui.js, license, VERSION
   node design-system/scripts/sync.js web <module-dir> --check  # only verify they are current (can go into the module's npm test)
   ```
2. In `index.html`, load the design system first, then the module's own styles:

   ```html
   <link rel="stylesheet" href="vendor/dl-ui/dl-tokens.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-ui.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-icons.css" />
   <link rel="stylesheet" href="css/style.css" />
   <script src="vendor/dl-ui/dl-ui.js"></script>
   ```

3. Call `DlUI.theme.init()` once on startup, then use what you need:

   ```js
   DlUI.toast('Saved', { type: 'success' });
   const ok = await DlUI.confirm({ title: 'Clear all records?', message: 'This cannot be undone', danger: true });
   DlUI.state(listEl, { status: 'empty', title: 'No shifts yet', actionText: 'New shift', onAction: create });
   await DlUI.busy(saveButton, () => save());
   ```

4. Point the module's existing CSS variables at the design tokens (for example `--c-primary`, `--c-bg-card`), or reference the tokens directly.

All base styles are wrapped in `:where()` (zero specificity), so module styles override them without `!important`.

### Integration doctor

```bash
node design-system/scripts/doctor.js <module-dir> --lang en   # lists what is still missing for a module to use the design system; read-only
```

The rules and the steps behind each item are in the [integration guide](docs/INTEGRATION.en.md).

### Use it in a mini program

```bash
node design-system/scripts/sync.js mp <mini-program-root>                               # all components
node design-system/scripts/sync.js mp <mini-program-root> --components dl-empty,dl-toast  # some components (dependencies included)
```

Then import the two stylesheets in `app.wxss` and add `behaviors: [dlTheme]` plus `<page-meta page-style="{{dlThemeStyle}}" />` to each page; see [`miniprogram/README.en.md`](miniprogram/README.en.md). `theme.json` is not overwritten unless you pass `--theme-json`.

### Browser smoke test

```bash
cd tools/wx-preview && npm install && cd ../..   # once: installs playwright-core
npm --prefix design-system run test:e2e
```

Opens the gallery over `file://`, clicks every button at 1280 and 360 wide, and asserts no errors, no horizontal overflow and a visible reaction for every button; then audits the demo mini program with `audit.js`. Not part of the default `npm test` (it needs a browser).

### Change the tokens

```bash
node design-system/scripts/build.js          # regenerate web/, miniprogram/ outputs and docs/tokens.md / tokens.en.md
node design-system/scripts/build.js --check  # only verify outputs are fresh and contrast passes (run by npm test)
```

### Screenshots and social preview

```bash
npm --prefix design-system run shots   # 4 gallery shots, 12 mini program shots and the social preview, about a minute
```

Like the smoke test, it needs `npm install` in `tools/wx-preview` first (playwright-core). The dark gallery shots scroll to section selectors (`#lists`, `#cards`), so they survive content changes; the mini program shot list lives in `docs/shots.config.js`.

The 1280×640 social preview required by `docs/repo-settings.md`: [`docs/social-preview.png`](docs/social-preview.png) (source: `social/index.html`, built from the design tokens and the demo screenshots). Upload it under Settings → Social preview before making the repository public.

## Layout

```
design-system/
├── tokens.js            design tokens (the single source)
├── icons.js             icon source (Phosphor subset, generated by scripts/icons-pick.js)
├── scripts/             build.js builds, sync.js copies into modules, doctor.js checks a module, shots.js screenshots, icons-pick.js picks icons
├── web/                 web outputs: dl-tokens.css, dl-icons.css (generated), dl-ui.css, dl-ui.js, dl-adapter.css (hand-written)
├── miniprogram/         mini program component kit + demo app (imports straight into DevTools)
├── gallery/             component gallery
├── social/              source of the social preview image
├── docs/                guidelines, token table, decisions, integration guide, device checklist (each in Chinese and English), screenshots
├── licenses/            third-party license texts
└── test/                node:test unit tests
```

## Documentation

Every document has a Chinese version (`X.md`) and an English version (`X.en.md`).

- [Guidelines](docs/DESIGN-SYSTEM.en.md): color, type, spacing, motion, icons, states, tab bar, responsive layout, no dead buttons, demo mode, accessibility.
- [Integration guide](docs/INTEGRATION.en.md): how a module adopts the design system, and how the UI line handles branches and PRs.
- [Token table and contrast report](docs/tokens.en.md) (generated).
- [Decision log](docs/DECISIONS.en.md).
- [Real-device and DevTools checklist](docs/DEVICE-CHECKLIST.en.md) (to do, does not block merging).
- [Mini program kit and demo app](miniprogram/README.en.md).

## FAQ

**Why copy files instead of linking to `design-system/web/`?** The repository conventions require every module to run on its own after being copied out, so outputs are vendored into each module's `vendor/dl-ui/`.

**Can I use only the color variables?** Yes. Load `dl-tokens.css` only.

**Why CSS masks for icons?** No font files and no JS; the color follows `color`, so dark mode just works. The page's CSP must allow `data:` in `img-src` (the conventions already do).

**Copy fails under `file://`?** Browsers do not expose the Clipboard API on `file://`. The gallery falls back to `execCommand('copy')`, and if that fails it shows the text in a toast.

**How do I make interface text bilingual?** Built-in component labels (OK / Cancel / Retry …) switch with `DlUI.setLocale('en')` (web) or `require('utils/dl-ui').setLocale('en')` (mini program). For your own page text, follow the demo app's `data/i18n.js` and the gallery's string table: both languages have matching keys, checked by tests.

## Roadmap

- Bring each module onto the design system, with screenshots and a dead-button audit.

## Known issues

- White text on the dark-theme primary button is 3.02:1 (danger button 3.37:1), which meets the 3:1 bar for UI components and large text only (see [D-02](docs/DECISIONS.en.md)).
- `dl-icons.css` is about 150 KB (230 icons). Size-sensitive modules can drop unused icon classes.

## Test results

| Verified | Simulated | Not verified |
|---|---|---|
| `npm test`, 69 tests: outputs match the tokens, all 36 contrast pairs pass, icon paths are structurally valid, every icon name used in code exists, `dl-ui.js` pure functions, mini program pages and components are complete, page strings have matching Chinese / English keys with no untranslated Chinese in English and no hard-coded Chinese in page or component WXML, every document has an English version linked both ways, every event binding has a handler, every component event is triggered, component styles use class selectors only, every component animation has a reduced-motion override, old component APIs stay compatible, the tab bar falls back to the outline icon when no fill icon exists, when the theme behavior calls `onDlThemeChange`, the sparkline helper (coordinates, base64, color and size filtering), the sync script (copy, `--check`, dependency closure, component name validation, exit code 2 on bad arguments), web and mini program sparklines draw the same line, every gallery string has an English translation, the screenshot script covers every screenshot the README uses, the integration doctor (not integrated / fully integrated / adapter mode / bad arguments / English output); ESLint, Prettier and the sanitization scan pass; headless Chromium opened the gallery over `file://` at 1280 and 390 wide, light and dark, with no console errors | `npm run test:e2e`: 55 gallery buttons clicked at 1280 and 360 wide (the 200+ icon tiles behave the same, so the first 6 are sampled), 0 without a reaction, 0 errors; demo mini program's 6 pages audited (116 tappable elements), 0 missing handlers, 0 exceptions; wx-preview screenshots in light / dark, Chinese and English | WeChat DevTools and real devices; Safari, Firefox and real mobile browsers; screen reader output (item-by-item list in [DEVICE-CHECKLIST.en.md](docs/DEVICE-CHECKLIST.en.md)) |

## Third-party

| Name | Version | Purpose | License | Source |
|---|---|---|---|---|
| Phosphor Icons (`@phosphor-icons/core`) | 2.1.1 | Icon SVG sources (inlined at build time, no runtime dependency) | MIT, see [`licenses/phosphor-icons.txt`](licenses/phosphor-icons.txt) | https://phosphoricons.com |

## License

MIT, see [LICENSE](../LICENSE) at the repository root.
