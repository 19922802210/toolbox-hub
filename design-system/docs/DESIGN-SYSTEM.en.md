# Toolbox Hub Design · Guidelines

[中文](DESIGN-SYSTEM.md)

For every web module and mini program module in this repository. Exact values live in [`tokens.en.md`](tokens.en.md) (generated); this page explains how to use them.

## 1. Principles

1. **Orange is an accent, not a background.** Pages use a warm grey background with white cards. Orange is reserved for the primary action, selected states, key numbers and the hero card. At most one large orange area per screen.
2. **Hierarchy at a glance.** Page title 24 → section title 17 → body 15 → caption 12. Each level uses one size and one weight.
3. **Every state has a design.** Lists and async areas are designed for four states at once: data, empty, loading and error. Loading uses skeletons; errors give the cause, an error code and a retry.
4. **Anything tappable reacts.** Pressing scales or tints the element, busy buttons spin and disable themselves, and results are confirmed with a toast. Entries without a working feature are left out (see §12).
5. **Motion is short and light.** 160–360 ms, using only translate, opacity and scale (sparklines are the exception: they draw from left to right). The system "reduce motion" setting is respected.

## 2. Themes

| Platform | Default | Follows the system | Set by hand |
|---|---|---|---|
| Web | Light variables on `:root` | `@media (prefers-color-scheme: dark)` | `<html data-theme="light\|dark">`, written by `DlUI.theme.set()` and saved in `localStorage['dl-theme']` |
| Mini program | Light variables on `page` | Media query works once `app.json` sets `"darkmode": true` | `<page-meta page-style="{{dlThemeStyle}}">` as the first node injects the whole variable set; or put `.theme-light` / `.theme-dark` on a node |

- Pages and components only use semantic variables (`var(--c-text-2)`), **never raw color values**. Where only a color value works (charts, canvas, the navigation bar), mini programs get it from `color(name, theme)` in `utils/dl-ui.js` and regenerate it in the page's `onDlThemeChange(theme)` (sparklines: `utils/dl-chart.js`); web pages read it with `getComputedStyle`.
- Dark is not an inverted light theme: cards are one step lighter than the page (`--c-bg-card`), overlays one more step (`--c-bg-elevated`), and shadows become a thin highlight edge (`--shadow-edge`).
- QR codes and ID photos keep a white background in dark mode.

## 3. Using color

| Purpose | Variable |
|---|---|
| Page / card / overlay / input inside a card | `--c-bg-page` / `--c-bg-card` / `--c-bg-elevated` / `--c-bg-sunken` |
| Body / secondary / caption / placeholder | `--c-text-1` / `--c-text-2` / `--c-text-3` / `--c-text-4` (placeholder is decorative only and carries no information) |
| Primary button fill, selected fill | `--c-primary` (pressed: `--c-primary-pressed`) |
| Orange text, links | `--c-primary-text` |
| Icons, progress, accents | `--c-primary-vivid` |
| Selected chips, icon backgrounds, notice bars | `--c-primary-soft` (border: `--c-primary-soft-2`) |
| Success / warning / error / info | `--c-success` and friends; tags use the `-soft` background with `-text` text |
| Module accents (grid icon backgrounds, chart series) | `--c-accent-{orange,amber,green,teal,blue,violet,pink,slate}` and the matching `-soft` |

Contrast is checked automatically at build time; see the report in [`tokens.en.md`](tokens.en.md#contrast-report). The trade-off for white text on the primary button is in [DECISIONS.en.md D-02](DECISIONS.en.md).

## 4. Type

| Level | Variable | Where |
|---|---|---|
| hero 36 / display 30 | `--fs-hero` / `--fs-display` | Amounts and key metrics in the hero card |
| title1 24 | `--fs-title1` | Page title (one per page) |
| title2 20 / title3 17 | `--fs-title2` / `--fs-title3` | Section title / card title |
| body 15 / sub 14 | `--fs-body` / `--fs-sub` | Body text / secondary list lines, buttons |
| footnote 13 / caption 12 / micro 10 | … | Timestamps, tags, tab bar labels |

- Numbers use `.dl-num` (web) or `font-family: var(--font-num)` + `font-variant-numeric: tabular-nums`, so columns line up and values don't jump. iOS ships DIN Alternate; Android falls back to Roboto.
- Chinese text gets no letter spacing; only all-caps English labels get `letter-spacing: 0.04em`.
- Keep lines to about 36 Chinese characters; split or collapse longer descriptions.
- English copy uses straight quotes and apostrophes (`'` and `"`): Chinese fonts render curly quotes as full-width characters.

## 5. Spacing, radius, shadow

- Spacing follows a 4px grid: 8 / 12 inside components, 16 card padding, 12 / 16 between cards, 24 between sections. Page side margin is `--page-x` (16).
- Radius: buttons and inputs 12, cards 16, large cards 20, hero card and floating tab bar 24, top edge of bottom sheets 32, pills 999. **When nesting, inner radius = outer radius − padding**: a block with 4px padding inside a 16 card uses 12.
- Three shadow levels cover almost everything: cards `--shadow-sm`, popovers and dropdowns `--shadow-md`, floating tab bar and toasts `--shadow-lg`; the primary button adds `--shadow-primary`. Don't stack custom shadows.

## 6. Motion

| Case | Duration | Curve | How |
|---|---|---|---|
| Press | 90 ms | standard | `scale(0.97)` |
| Color and background changes | 160 ms | standard | `transition` |
| Page / list entrance | 360 ms | out | 8px translate + fade; list items 40 ms apart, at most 12 items |
| Dialog | 240 ms | out | 8px translate + scale 0.97 |
| Bottom sheet | 360 ms | out | Slides up from the bottom |
| Toast | 240 ms | spring | Pops in from the top |
| Skeleton | 1.4 s loop | standard | Shimmer from left to right |
| Tab bar selection | 240 ms | spring | Icon switches to filled and grows slightly; the pill background pops in |
| Sparkline entrance | 520 ms | out | Drawn left to right with `clip-path`, 240 ms delay so its card arrives first |

With `prefers-reduced-motion: reduce`, every animation and transition is cut to 1 ms with no loops and no stagger, and the skeleton shimmer is turned off. On the web a universal rule in `dl-ui.css` handles it. In mini programs, tag selectors in `dl-base.wxss` cover page-level animations (including animations a module writes itself); component styles are isolated, so each component overrides its own animations, and `npm test` checks that none were missed.

## 7. Icons

- Outline icons are for actions; `-fill` icons are for selected states (tab bar, star, like); `-duo` two-tone icons are for module grids and empty-state illustrations.
- Sizes: inline 16–18, buttons 18, lists 20, tab bar 24, grids 24–30, empty states 40.
- Icon-only buttons must have an `aria-label` (web) or visible text nearby (mini program).
- All icons and their names are in the "Icons" section of the component gallery. To add icons, edit `scripts/icons-pick.js` and regenerate.

## 8. Components

### Web (`web/dl-ui.css` + `web/dl-ui.js`)

| Group | Classes / functions |
|---|---|
| Shell | `.dl-app` (`--sidebar` for the desktop sidebar), `.dl-topbar`, `.dl-sidebar`, `.dl-nav-item`, `.dl-tabbar` (mobile bottom tabs), `.dl-container`, `.dl-page-head`, `.dl-section-title` |
| Buttons | `.dl-btn` + `--primary` `--soft` `--ghost` `--danger` `--danger-soft` `--sm` `--lg` `--block` `--icon` `--pill`; busy state with `DlUI.busy()` |
| Forms | `.dl-field` `.dl-label` `.dl-hint` `.dl-input` `.dl-select` `.dl-textarea` `.dl-input-group` `.dl-search` `.dl-check` `.dl-switch` `.dl-segmented` |
| Display | `.dl-card` (`--hover` `--hero` `--flat`), `.dl-stat`, `.dl-trend`, sparklines with `DlUI.sparkline()` (`.dl-spark--success` and friends change the color), `.dl-list` / `.dl-list-item`, `.dl-tile` (8 accent colors), `.dl-table-wrap` / `.dl-table`, `.dl-tag`, `.dl-badge`, `.dl-avatar`, `.dl-progress`, `.dl-tabs`, `.dl-kbd`, `.dl-callout` |
| States | `DlUI.state()` (empty / loading / error / offline), `DlUI.skeleton()` (list / cards / table / detail), `.dl-spinner` |
| Overlays | `DlUI.toast()`, `DlUI.confirm()` / `DlUI.alert()`, `DlUI.sheet()` (with `<dialog class="dl-sheet">`) |
| Other | `DlUI.theme`, `DlUI.demoBanner()`, `DlUI.reveal()`, `DlUI.countUp()`, `DlUI.tabs()`, `DlUI.segmented()`, `DlUI.setLocale()` |

### Mini program (`miniprogram/`)

See [`../miniprogram/README.en.md`](../miniprogram/README.en.md).

## 9. Empty / loading / error

- **Empty**: say why it is empty and what to do next, with one primary button. Never just "No data". Example: title "No shifts yet", description "Create the first shift plan, or import last month's", button "New shift".
- **Loading**: first paint and lists use skeletons that match the real layout; work inside a button uses a spinner; after 10 seconds, explain that it is still working.
- **Error**: the title states the outcome ("Couldn't load the patrol log"), the description gives the cause and the fix ("Storage on this device is full. Export a backup, then delete old photos."), add the error code and a "Retry" button. Being offline gets its own offline style.
- All three states must be reachable from the UI for testing (an empty list and an action that fails in the demo data), with a screenshot of each.

## 10. Custom tab bar

- Web: `.dl-tabbar` is a floating pill, hidden automatically on wide screens (≥900px) that have a sidebar. Add `.dl-has-tabbar` to the main area to reserve bottom space; mark the current item with `aria-current="page"`.
- Mini program: `custom-tab-bar/` + the `dl-tabbar` component, a floating pill whose selected item shows a filled icon and a pill background. Tab pages reserve bottom space with `--tabbar-space`.
- At most 5 tabs, labels of 2–4 Chinese characters (one or two short English words); badges carry only numbers or a dot, never text.

## 11. Mobile and large screens

| Width | Layout |
|---|---|
| 360–479 | One column, full-width cards, tables scroll sideways, dialog buttons split the width |
| 480–899 | One column with a max content width, bottom tabs |
| ≥900 | Sidebar + main area, bottom tabs hidden |
| ≥1200 | Wide container `.dl-container--wide`, grids add columns automatically |

- Tap targets are at least 44×44 (`--tap-min`).
- Top bars and tabs use `env(safe-area-inset-*)` to stay clear of the notch and the home indicator.
- Mini programs on iPad / PC limit content to 680px and center it; we recommend `"resizable": true` in `app.json`.
- The mini program grid `.dl-grid` has 4 columns on phones and 6 on wide screens (≥560px); `dl-grid--2` / `dl-grid--3` keep their column count; with exactly 8 entries add `dl-grid--8` so wide screens show one row with no half-empty row.

## 12. No dead buttons

Check every page (results go into each module's `docs/ui-audit.md`):

1. Every tappable element has a handler, and the handler produces a visible result (navigation, dialog, toast, data change).
2. Features that can't be done yet have no entry at all; no "coming soon".
3. Disabled states explain why (hint text nearby or a toast).
4. Dangerous actions ask for confirmation, with focus on "Cancel" by default.
5. Buttons that write data, export or send requests are protected against double taps.

For mini programs, `tools/wx-preview/audit.js` taps every element bound to tap and lists the ones with no effect; web modules add a browser smoke test.

## 13. Demo mode and screenshots

- The demo-mode bar sits at the top of the page content: one sentence plus a "How to set up" link. It stays visible in screenshot mode (`shot=1`) so readers know the data is sample data.
- Sample data follows `docs/CONVENTIONS.md` §7: Zhang San, Li Si, Example Co., `138****0001`.
- Screenshots use a fixed clock (09:41) and fixed data, one light and one dark set; 390 wide for phones, 1280 for desktop, each under 300KB. English screenshots (`-en`) are made the same way for the English READMEs.

## 14. Accessibility

- Text contrast: body ≥7:1, captions ≥4.5:1 (checked at build time).
- Visible focus: `:focus-visible` shows a consistent orange outline or ring.
- Tabs and segmented controls support arrow keys; dialogs close with Esc, take focus when they open, and dangerous actions focus "Cancel" by default.
- State blocks use `role="status"` / `role="alert"`; the toast region is `aria-live="polite"`.
- Interface text comes in Chinese and English, including `aria-label` and `placeholder` text.
