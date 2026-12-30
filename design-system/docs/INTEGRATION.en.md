# Adopting the design system in a module

[中文](INTEGRATION.md)

A checklist for module authors (and for the UI line itself). Every step can be committed and reverted on its own.

Run the doctor first to see which steps are missing (read-only; it exits with 1 when there is an "✗", so it can go into a module's check script):

```bash
node design-system/scripts/doctor.js <module-dir> --lang en
```

For mini programs it checks that the component library is synced and current, that `app.wxss` imports `dl-tokens.wxss`, `darkmode`, the native navigation bar and window colors, and the custom tab bar. For web modules it checks that `vendor/dl-ui/` is current, the stylesheet order, where the adapter sits, `dl-ui.js` with `DlUI.theme.init()`, and whether the CSP `img-src` allows `data:` (icons need it). Hard-coded colors and pages without the theme behavior are listed as hints. Without `--lang en` the report is in Chinese; `--json` includes both languages.

## Mini program modules (the earlier All-in-One Toolbox family as the example)

Walked through end to end on local copies of the earlier All-in-One Toolbox mini program templates (see "Verification" below).

1. **Sync the component library**

   ```bash
   node design-system/scripts/sync.js mp <mini-program-root>
   ```

   This overwrites the same-named `components/dl-empty`, `dl-error`, `dl-icon`, `dl-loading`, `dl-menu`, `dl-skeleton` and `dl-toast` (API-compatible, pages need no changes) and adds the other `dl-*` components, `styles/dl-*.wxss`, `utils/dl-ui.js`, `utils/dl-tokens.js`, `utils/dl-chart.js` and `behaviors/dl-theme.js`. The module's own `dl-markdown`, `demo-banner` and so on are left alone.

2. **Switch the palette**: replace the module's theme file (for example `styles/theme.wxss`) with a single line:

   ```css
   @import "./dl-tokens.wxss";
   ```

   Legacy variable names such as `--bg`, `--card`, `--text`, `--primary`, `--code-bg` and `--bubble-user` have aliases in every theme block of `dl-tokens.wxss`, so page styles need no changes. Hard-coded colors like `page { background: #… }` in `app.wxss` become `var(--c-bg-page)`.

   **The native navigation bar and window need new colors too**, or a strip of the old background stays at the top:
   - `sync.js mp <dir> --theme-json` copies `theme.json`; add `"themeLocation": "theme.json"` to `app.json`, write the `window` colors as `@navBg`, `@navText`, `@bg`, `@bgText`, and the `tabBar` `color` / `selectedColor` as `@tabColor` / `@tabSelected` (copy the demo app's `app.json`).
   - Code that hard-codes the navigation bar color (for example `BG = { light: '#FFF7EE', … }` and `wx.setNavigationBarColor` in `utils/theme.js`) should call `require('./dl-ui').applyWindow(theme)` instead.

3. **Custom tab bar**: replace `custom-tab-bar/index.wxml` with

   ```xml
   <dl-tabbar list="{{list}}" selected="{{selected}}" bind:change="onChange" bind:reselect="onReselect" />
   ```

   Each `list` item is `{ pagePath, text, icon }` (`icon` is a design system icon name; the selected state uses `-fill` automatically and falls back to the outline icon when no filled version exists). `onChange` calls `wx.switchTab(e.detail.item.pagePath)`. Tab pages reserve bottom space with `--tabbar-space`.

   If the module switches themes with a `.theme-dark` class on the page root (instead of `page-meta`), the tab bar is outside that root and doesn't get the dark variables: wrap it in `<view class="theme-{{theme}}">` inside `custom-tab-bar/index.wxml`, keep only `@import "../styles/theme.wxss";` in `index.wxss`, and keep using the module's existing theme listener for `theme`.

4. **Demo-mode bar**: point `demo-banner` in `usingComponents` to `/components/dl-demo-banner/index` and add `url="/pages/setup/index"` (the setup guide page) on the page.

5. **Language**: when the module switches the interface language, call `require('/utils/dl-ui').setLocale(lang)` once; built-in labels such as OK / Cancel / Retry follow. For page text, see `data/i18n.js` in the demo app (Chinese and English keys match one to one, and a test checks it).

6. **Theme (optional, recommended)**: add `behaviors: [require('../../behaviors/dl-theme')]` and a first line `<page-meta page-style="{{dlThemeStyle}}" />` to each page, so the light / dark choice from settings applies to the whole page (including overlays and the tab bar); preferences written by `setThemePref()` sync to every page automatically.

7. **Check**: take light / dark screenshots with `node tools/wx-preview/shoot.js` and run the dead-button audit with `node tools/wx-preview/audit.js`; the report goes into the module's `docs/ui-audit.md`.

### Verification

- A local copy of the earlier All-in-One Toolbox mini program template (`cloudbase-miniapp-ai-starter`), steps 1 and 2: home, chat, toolbox and me render correctly in wx-preview, light and dark both switched to the new palette, and chat bubbles, code blocks and the demo bar picked it up through the legacy aliases with no page changes.
- A local copy of the earlier All-in-One Toolbox mini program (the source of A1 `miniapp-toolbox`), steps 1–3: its pages use 24 CSS variables; the 21 color and shadow variables all have aliases, and the other 3 motion variables are defined in the module's own `app.wxss` and unaffected. After switching the native navigation bar colors and the tab bar as described above, home, chat, toolbox, me, settings, the JSON tool and the copy page look right in light and dark, and an audit of 52 tappable elements on the three tab pages found 0 missing handlers and 0 errors. This rehearsal found that the `image` and `toolbox` tab icons had no filled versions (added to the icon set, and `dl-tabbar` now falls back to the outline icon) and that the navigation bar color needs its own change (now in step 2).
- Neither copy enters the repository, and none of their config files were copied.

## Web modules

1. **Sync**: `node design-system/scripts/sync.js web <module-dir>` puts the outputs in `<module>/vendor/dl-ui/` (the root ESLint, Prettier and sanitization scan already exclude `vendor/`).

2. **Include** them before the module's own styles:

   ```html
   <link rel="stylesheet" href="vendor/dl-ui/dl-tokens.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-ui.css" />
   <link rel="stylesheet" href="vendor/dl-ui/dl-icons.css" />
   <script src="vendor/dl-ui/dl-ui.js"></script>
   ```

   The CSP needs `img-src 'self' data:` (icons are data-URI masks); `'unsafe-inline'` is not needed.

3. **Put the adapter on pages that already exist** (fastest): `sync.js web <module> --adapter` also copies `dl-adapter.css`, which goes **after** the module's styles. It maps common class names (`.topbar .nav .btn .btn-primary .card .input .state .modal .toast .tbl .notice`) and variables (`--bg --card --text --muted --border --primary`) onto the design system with no HTML or JS changes: frosted top bar, pill navigation, orange primary buttons, card title accents, empty states with a halo, rounded dialogs, pill toasts, and a floating bottom nav on phones. When class names differ, copy it to the module's `css/ui-polish.css` and edit.

   Verified on a copy of the earlier Property Office Desk (物业办公工具台): the home page and the shift table look right at 1280 wide (desktop) and 390 wide (phone, dark).

4. **Map variables**: point the module's own color variables at the tokens, for example

   ```css
   :root {
     --brand: var(--c-primary);
     --surface: var(--c-bg-card);
     --ink: var(--c-text-1);
   }
   ```

   Dark mode is handled by `dl-tokens.css` (follows the system + `<html data-theme>`), so the module's own dark variables can go.

5. **Theme switching**: call `DlUI.theme.init()` at startup and `DlUI.theme.set('system' | 'light' | 'dark')` from settings. If the module has its own theme switch, make its callback call `DlUI.theme.set` so there is only one storage key (`dl-theme`).

6. **States and feedback**: list areas use `DlUI.state()`, buttons use `DlUI.busy()` against double taps, dangerous actions use `DlUI.confirm({ danger: true })`, and results use `DlUI.toast()`.

7. **Mobile bottom tabs**: below 900px the main navigation uses `.dl-tabbar`, above it `.dl-sidebar` (the `.dl-app--sidebar` layout switches automatically).

8. **Check**: `node tools/wx-preview/web-shot.js <module>/index.html --out <module>/docs/screenshots/<name>.png --width 390 --height 844 --theme dark`, plus one 1280-wide desktop shot. Add `--locale en-US` for the English screenshots if the page follows the browser language.

## Branches and PRs (how the UI line works on main-build modules)

The rules are in [D-25](DECISIONS.en.md):

1. Module already merged into `main`: branch `ui/<module-folder>` (for example `ui/miniapp-toolbox`) from `main`, with the PR into `main`.
2. Module not merged yet: branch from the matching `hub/*` branch and set that `hub/*` branch as the PR base, so the PR shows only UI changes; the PR description says "do not merge into `hub/*`", and the base is switched to `main` once the module is merged.
3. The UI line never pushes commits to any `hub/*` branch and does not change module features; anything that needs a feature change is listed in the PR for the main build.
4. Each module PR includes: the synced `vendor/dl-ui/` (web) or `dl-*` components (mini program), page style adjustments, light / dark screenshots in `docs/screenshots/` (plus an English set for README.en.md when the module has an English interface), the `docs/ui-audit.md` report, and updated screenshot tables in README / README.en. PR descriptions are in Chinese and English.
5. If the `hub/*` branch a PR targets has already been merged into `main` before the PR merges, its changes never reach `main`: branch from `main`, cherry-pick the same commit and reopen the PR ([D-32](DECISIONS.en.md)).

### Integration record (wrap-up)

At wrap-up every module changed its palette only, per [D-29](DECISIONS.en.md); web modules use `primary-text` as their primary, per [D-30](DECISIONS.en.md). Each module ran its own unit tests, its end-to-end test (web) or the `tools/wx-preview` audit (mini programs), and re-shot its README screenshots.

| Module | PR | What changed | UI checks |
|---|---|---|---|
| A1 All-in-One Toolbox `miniapp-toolbox` | #14 (reached `main` with #7) | `styles/theme.wxss`, the `dl-icon` color table, window and tab bar colors; fixed the English screenshot | 34 pages, 310 tappable elements audited, 0 missing handlers, 0 errors, 8 ⚠ checked by hand |
| A2 CloudBase AI Starter `cloudbase-miniapp-ai-starter` | #21 (follows #16) | Same as A1 | 24 pages, 205 tappable elements audited, 0 missing handlers, 0 errors, 6 ⚠ checked by hand |
| A3 Property Office Desk (物业办公工具台) `property-office-desk` | #17 | The three token blocks; the module's own contrast test passes | 25 end-to-end steps, button check on 37 views |
| B11 AI Chat Workbench `ai-chat-workbench` | #20 | Token blocks, hard-coded code-block and toast colors, orange logo | 31 end-to-end steps, including no dead buttons on settings pages |
| B8 Shift Scheduler `shift-scheduler` | #23 | Token blocks, 7 hard-coded colors, orange logo | 56 end-to-end checks |
| B12 Patrol PWA `patrol-pwa` | #24 | Token blocks, large-text overrides, app icons, `theme-color`; Service Worker fingerprint updated | 20 end-to-end steps |

To run the web modules' end-to-end tests in this repository, point `PLAYWRIGHT_CORE_PATH` at `tools/wx-preview/node_modules/playwright-core` and use `FONTCONFIG_FILE=tools/wx-preview/.cache/fonts.conf` for Chinese fonts (downloaded by `tools/wx-preview`); without it, Chinese text is blank in screenshots.
