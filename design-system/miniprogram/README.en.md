# Mini program component kit and demo app

[中文](README.md)

This folder is both a **component kit** (`components/`, `styles/`, `utils/`, `behaviors/`) and a **demo app you can import straight into WeChat DevTools** (`app.json`, `pages/`, `custom-tab-bar/`). The demo uses local sample data only and never calls CloudBase.

The demo pages double as templates for common screens: home (greeting, hero metrics with a sparkline, feature grid, to-dos), AI chat (typewriter output, stop, copy / regenerate / star, quick prompts, model picker), list states with pull to refresh, settings, and a detail page with a transparent navigation bar.

Every page is in Chinese and English: Me → Language switches page text and built-in button labels and remembers the choice; until you pick one, the demo follows WeChat's language. Page strings live in `data/i18n.js`, and the English sample data is in `data/demo.js`.

## Screenshots

English interface, light theme ([wx-preview](../../tools/wx-preview/README.en.md) rendering, iPhone 14 size, 390 wide):

| Home | Components | States & feedback | AI assistant | Me | Detail |
|---|---|---|---|---|---|
| ![Home, light](../docs/screenshots/mp-en-overview-light.png) | ![Components, light](../docs/screenshots/mp-en-components-light.png) | ![States, light](../docs/screenshots/mp-en-states-light.png) | ![Chat, light](../docs/screenshots/mp-en-chat-light.png) | ![Me, light](../docs/screenshots/mp-en-mine-light.png) | ![Detail, light](../docs/screenshots/mp-en-detail-light.png) |

Dark theme:

| Home | Error state |
|---|---|
| ![Home, dark](../docs/screenshots/mp-en-overview-dark.png) | ![Error state, dark](../docs/screenshots/mp-en-states-error-dark.png) |

Chinese screenshots of every page in both themes are in the [Chinese README](README.md).

## Quick start

1. WeChat DevTools → Import project → choose `design-system/miniprogram/`; use your own AppID or pick "Test account".
2. Pick base library 3.x (`project.config.json` says 3.7.0; the minimum is 2.9.2 for Page behaviors and `page-meta`).
3. After compiling you get a custom tab bar: Home / Kit / States / Me. Me → Appearance switches between System / Light / Dark, and Me → Language between 中文 / English.

## Using it in your own mini program

Copy these into your project, keeping the folder layout:

```
styles/dl-tokens.wxss   design tokens (generated)
styles/dl-base.wxss     page base styles and common classes (.dl-page, .dl-card, .dl-tile, .dl-tag, .dl-list …)
utils/dl-tokens.js      the tokens as JS (generated)
utils/dl-ui.js          theme, built-in labels, toast / confirm helpers, selectTab
utils/dl-chart.js       sparklines (SVG data URIs for <image>; pure functions, optional)
behaviors/dl-theme.js   theme behavior for pages and components
components/dl-*/        components
theme.json              light / dark colors for the native navigation bar, window and tab bar (generated)
```

Or let the script do it: `node design-system/scripts/sync.js mp <mini-program-root>` (see the [integration guide](../docs/INTEGRATION.en.md)). `behaviors/demo-lang.js` and `data/` belong to the demo and are not copied.

Then:

1. Import at the top of `app.wxss`:

   ```css
   @import "./styles/dl-tokens.wxss";
   @import "./styles/dl-base.wxss";
   ```

2. In `app.json` turn on `"darkmode": true` and `"themeLocation": "theme.json"`, write window colors as variables such as `@navBg` (see this folder's `app.json`), and register the components you use in `usingComponents`.
3. On every page:

   ```js
   const dlTheme = require('../../behaviors/dl-theme');
   Page({ behaviors: [dlTheme], /* … */ });
   ```

   ```xml
   <page-meta page-style="{{dlThemeStyle}}" />
   <view class="dl-page">…</view>
   ```

   Tab pages add `dl-page--tab` to leave room for the floating tab bar and call `require('../../utils/dl-ui').selectTab(this, index)` in `onShow`.

Existing pages that use the earlier All-in-One Toolbox variable names (`--bg`, `--card`, `--text`, `--primary` …) get the new palette without code changes, thanks to the aliases in `dl-tokens.wxss`.

## Components

| Component | Purpose | Main properties / methods | Events |
|---|---|---|---|
| `dl-icon` | Icon (mask, follows the text color) | `name`, `size` (`"24px"`; a bare number means rpx), `color` (token name or color), `spin` | — |
| `dl-button` | Button (guards against double taps) | `type` (primary / secondary / soft / ghost / danger / danger-soft), `size`, `block`, `round`, `icon`, `loading`, `disabled`, `throttle`, `open-type`, `custom-class` | `tap`; open-capability events are passed through |
| `dl-cell` / `dl-cell-group` | List row / group | `icon`, `tone`, `title`, `desc`, `value`, `arrow`, `url`, `danger`; slot `right` | `tap` |
| `dl-section` | Section title | `title`, `desc`, `more`, `url`; slot `extra` | `more` |
| `dl-segmented` | Segmented control (sliding thumb) | `items`, `value`, `block`, `size` | `change {value, index}` |
| `dl-search` | Search box | `value`, `placeholder`, `focus` | `input`, `confirm`, `clear` |
| `dl-state` | Three-state container | `status` (loading / empty / error / offline / ready), `skeleton`, `empty-*`, `error-*` | `action`, `retry` |
| `dl-empty` | Empty state | `icon`, `title`, `desc`, `action-text`, `compact` | `action` |
| `dl-error` | Error / offline | `type`, `title`, `desc`, `code`, `retry-text`, `show-retry` | `retry` |
| `dl-skeleton` | Skeleton | `preset` (text / list / card / grid / detail / chat), `rows`, `count`, `image`, `ratio` | — |
| `dl-loading` | Loading (inline / overlay) | `show`, `text`, `mode`; methods `open(text)`, `close()` | — |
| `dl-toast` | Toast | methods `show({ text, type, duration })`, `hide()`; type includes loading | — |
| `dl-dialog` | Confirm dialog | method `open({ title, content, danger, alert, confirmText, cancelText })` → `Promise<boolean>` | — |
| `dl-menu` | Bottom action menu | method `open({ title, items })` → `Promise<key \| null>` | `select`, `close` |
| `dl-sheet` | Bottom sheet | `show`, `title`, `closable`, `mask-closable`; slot `footer` | `close` |
| `dl-navbar` | Custom navigation bar | `title`, `back`, `home-url`, `background` (page / card / glass / transparent), `scroll-top`, `fade-at`, `placeholder` | `back` |
| `dl-tabbar` | Floating bottom tabs (for `custom-tab-bar`) | `list`, `selected` | `change`, `reselect` |
| `dl-demo-banner` | Demo-mode bar | `show` (reads `globalData.demo` by default), `text`, `url`, `action-text` | `action` |

`dl-empty`, `dl-error`, `dl-loading`, `dl-toast`, `dl-skeleton`, `dl-menu` and `dl-icon` keep the property, method and event names of the earlier All-in-One Toolbox components, so they can be swapped in directly. Built-in labels (OK / Cancel / Retry …) switch language with `require('utils/dl-ui').setLocale('en' | 'zh')`.

## Sparklines

`utils/dl-chart.js` turns a list of numbers into a smooth trend line and outputs an SVG data URI that an `<image>` can show: no canvas and no chart library.

```js
const chart = require('../../utils/dl-chart');
const ui = require('../../utils/dl-ui');

Page({
  behaviors: [dlTheme],
  // Only color values work here. The dl-theme behavior calls this on the first sync and on every theme change
  onDlThemeChange(theme) {
    this.setData({ spark: chart.sparklineUri([38, 42, 40, 47, 51, 49, 59], { color: ui.color('primary', theme), stretch: true }) });
  }
});
```

```xml
<image class="spark" src="{{spark}}" mode="scaleToFill" aria-hidden="true" />
```

| Option | Default | Notes |
|---|---|---|
| `width` / `height` | 120 / 36 | Canvas size; sharpest when it matches the `<image>` display size |
| `color` | `#FF7A24` | Accepts only `#rgb`, `#rrggbb`, `rgb()` and `rgba()`; anything else falls back to the default |
| `strokeWidth` | 2 | Line width |
| `fill` | `true` | Gradient fill under the line |
| `dot` | `true` (`false` with `stretch`) | Dot at the end of the line |
| `stretch` | `false` | Turn on when the image width isn't fixed (`width: 100%`): the line stretches to full width with a constant stroke |

The overview hero card and the "Data cards" on the components page are two working examples.

## Notes

- Component styles are isolated and component WXSS uses class selectors only (WeChat doesn't support tag selectors inside components); all colors come from CSS variables on the page, so components don't need a `theme` property (kept only for compatibility).
- When the system "reduce motion" setting is on (iOS Reduce Motion, Android Remove animations), page and component animations and transitions are cut to 1 ms. `dl-base.wxss` handles page-level animations; when you write your own component, add a `@media (prefers-reduced-motion: reduce)` override to its styles (copy it from any `dl-*` component).
- `dl-button` uses `virtualHost`, so pass width and margins through `custom-class` or `custom-style`.
- `toast(page, …)` / `confirm(page, …)` in `utils/dl-ui.js` use `<dl-toast id="dl-toast" />` / `<dl-dialog id="dl-dialog" />` when the page has them and fall back to `wx.showToast` / `wx.showModal` otherwise.

## Test results

| Verified | Simulated | Not verified |
|---|---|---|
| `npm test`: all 6 pages and component files exist; Chinese and English page strings have matching keys and the English text has no untranslated Chinese; page and component WXML has no hard-coded Chinese (built-in labels such as Back / Close / Clear / Loading follow setLocale); `usingComponents` paths exist; every WXML event binding has a handler; every component event is triggered with `triggerEvent`; component WXSS has no tag selectors; every component animation has a reduced-motion override; legacy component APIs stay compatible; the theme behavior calls `onDlThemeChange` at the right times; sparkline coordinates, base64, color and size filtering | wx-preview screenshots of all 6 pages in light and dark; the audit clicked every tappable element with 0 missing handlers and 0 errors; state switching, toasts, confirm, menu, sheet, overlay loading and tab transitions were tapped by hand in the previewer; switching to dark at runtime recolors the data-card sparklines and the switch; with reduced motion simulated, staggered entrances and component transitions drop to 1 ms; English screenshots were taken with simulated English WeChat (`lang=en`), with pages, tab bar and native dialogs in English | Rendering in WeChat DevTools and on real devices; how `<image>` shows SVG data URIs (gradients, `vector-effect`) on real devices; `page-meta` variable injection under the Skyline renderer; `backdrop-filter` on older Android; whether `prefers-reduced-motion` works on real devices (item-by-item list in [DEVICE-CHECKLIST.en.md](../docs/DEVICE-CHECKLIST.en.md)) |
