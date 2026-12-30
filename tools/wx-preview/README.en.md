# wx-preview: preview native WeChat mini programs in a browser

[中文](README.md)

A development tool; it never ships inside a mini program package. It compiles a native WeChat mini program (WXML / WXSS / JS) into code a browser can run and renders pages in headless Chromium, so you can:

- take screenshots for mini program READMEs (light / dark, several devices);
- see roughly what a page looks like without WeChat DevTools;
- click every tappable element and list the ones that do nothing ("dead buttons", `audit.js`).

**This is not WeChat's renderer.** Layout and styling go through Chromium, which is close to the WebView used on devices, but fonts, native components (anything beyond `canvas` 2d), performance and some API behavior differ. Screenshots are fine for READMEs; on-device appearance should still be listed as "not verified".

## What it supports

- WXML: `{{}}` expressions, `wx:if / elif / else`, `wx:for` (with `wx:key`, `wx:for-item`, `wx:for-index`), `block`, `template` (`name` / `is` / `data`), `import` / `include`, `wxs` (inline and `src`), `slot` (including named slots), `bind` / `catch` / `capture-*` / `mut-bind` events, `data-*`, `mark:`, `hover-class`.
- WXSS: `@import`, `rpx` scaled to the device width, `env(safe-area-inset-*)`, `vh` scaled to the page viewport, `prefers-color-scheme` following the preview theme, selectors on built-in tags (`view`, `page`, …).
- Custom components: `properties` (type coercion, `observer`), `data`, `observers` (including `**`), `lifetimes`, `pageLifetimes`, `behaviors`, `triggerEvent` (`bubbles` / `composed`), `selectComponent`, `externalClasses`, style isolation (`isolated` / `apply-shared` / `shared`, implemented with Shadow DOM), `virtualHost`, `export`.
- Pages: `Page()` and `Component()`-based pages, full lifecycle, a page stack (up to 10), `switchTab` keeping tab pages alive, `onPageScroll` / `onReachBottom`, `page-meta`, `navigation-bar`, custom tab bars (`getTabBar()`).
- Shell: status bar, navigation bar (back / home buttons, `navigationStyle: custom`), the capsule button, WeChat-style toast / loading / modal / actionSheet / picker.
- `wx` APIs: routing, UI, storage (kept for the session; follows the documented 1MB-per-key and 10MB-total limits, so `setStorageSync` throws when they are exceeded, a stored Date comes back as a Date, and a missing key reads as an empty string, see `runtime/storage.js`), device-based system info, clipboard, selector queries, intersection observers, theme changes and more. `wx.request`, `wx.cloud.*`, login and media pickers always fail, which is exactly what you want for checking demo mode and error states. Unmocked APIs log a warning instead of crashing the page.
- Devices: `iphone14` (default), `iphonese`, `iphone15promax`, `android`, `ipad`.

## Quick start

Requires Node 22+.

```bash
cd tools/wx-preview
npm install                           # installs playwright-core only (for screenshots); unit tests need nothing
npx playwright-core install chromium  # or point WXP_CHROMIUM at an existing Chromium
node setup-fonts.js                   # downloads Noto Sans SC into .cache/ so Chinese text renders in screenshots
```

### Browse

```bash
node tools/wx-preview/serve.js <mini-program-root>
# open http://127.0.0.1:5178/?page=pages/home/index&theme=dark&device=iphone14
```

It listens on `127.0.0.1` only. Query parameters:

| Parameter | Meaning |
|---|---|
| `page` | Page to open; defaults to the first page in `app.json` |
| `q` | Page query, URL-encoded, e.g. `q=id%3D1` |
| `theme` | `light` / `dark` |
| `device` | See above |
| `shot=1` | Screenshot mode: hides the toolbar, disables transitions and autoplay |
| `now` | Fixed clock, e.g. `2026-12-30T09:41:00+08:00` |
| `fresh=1` | Clears the simulated storage |
| `storage` | Seeds the simulated storage, JSON |
| `lang` | Simulated WeChat language, `zh_CN` (default) or `en`: sets `wx.getAppBaseInfo().language`, and native dialog buttons, action sheets, the copy toast and so on switch to English too |

The toolbar switches theme, device and 中文 / English.

### Batch screenshots

```bash
node tools/wx-preview/shoot.js --config <config-file>
node tools/wx-preview/shoot.js --config <config-file> --only home,chat   # only shots whose name contains one of these parts
```

If `--only` matches nothing, it exits with code 2 and lists the available names; if any shot has errors (page exceptions, failed actions) it exits with code 1 and still saves the screenshots. Add `lang: 'en'` to the whole config or to a single shot for English screenshots.

Example config (keep it inside the module, e.g. `miniapp-toolbox/docs/shots.config.js`):

```js
module.exports = {
  root: __dirname + '/..',
  out: __dirname + '/screenshots',
  now: '2026-12-30T09:41:00+08:00',
  scale: 1,
  shots: [
    { name: 'home', page: 'pages/home/index' },
    { name: 'chat', page: 'pages/chat/index', themes: ['light'] },
    { name: 'tools-search', page: 'pages/tools/index', actions: [{ tap: '.search' }, { wait: 300 }] }
  ]
};
```

`actions` supports `tap` (a selector, searched through component shadow roots), `wait`, `scroll`, `navigate` and `eval`.

### Dead-button audit

```bash
node tools/wx-preview/audit.js <mini-program-root> --out <module>/docs/ui-audit.md [--notes notes.md] [--query "pages/detail/index=id=1"]
```

Opens every page, finds every element bound to tap / longpress (including inside custom components), reloads the page before each click, clicks one and records whether anything visible happened: `setData`, navigation, toast / modal / menu, clipboard, storage, vibration, open capabilities, page scroll. Results: ✓ had an effect, ⚠ the handler ran but nothing visible happened (check by hand), ✗ missing handler or exception (exit code 1), · not visible so not clicked. Placeholder text such as 「敬请期待」 is flagged too. `--notes` appends a hand-written note to the report so it survives regeneration. The report's title, legend, table headers and summary are in Chinese and English.

### Web module screenshots

```bash
node tools/wx-preview/web-shot.js <module>/index.html --out <module>/docs/screenshots/home-dark.png --width 390 --height 844 --theme dark
```

The page opens over `file://`, exactly like double-clicking it. `--theme` sets both the system color scheme and `localStorage['dl-theme']`. `--locale en-US` sets the browser language (pages that follow it show English). `--scroll` takes pixels or a selector (e.g. `--scroll "#lists"` scrolls that element to the top), so the command survives content changes. Reduced motion is emulated by default, so you capture the end state of animations; add `--motion` to see them mid-flight.

## How it works

1. `lib/bundle.js` walks the mini program: JS files become modules, WXML is compiled into render functions by `lib/wxml.js`, and WXSS goes through `lib/wxss.js`, which inlines `@import` and prefixes built-in tags with `wx-`.
2. In the browser, `runtime/core.js` implements the module system, component instances, `setData` / observers and a small virtual DOM. Each custom component is a host element with a Shadow DOM, so style isolation and `slot` use native browser features.
3. `runtime/builtins.js` implements the look and events of built-ins such as `image`, `button`, `input`, `scroll-view`, `swiper` and `switch`; `runtime/shell.js` implements the shell, the page stack and the `wx` API.

Compiled templates use `with` and `new Function`. That is limited to this dev tool (allowed by the repository conventions, §3) and does not affect mini program code.

## Known differences

- Text renders with Noto Sans SC; devices use PingFang or the system font, so glyph widths differ slightly.
- Native components such as `video`, `map`, `camera` and `web-view` render as placeholders.
- `wx.createAnimation`, `movable-view` dragging and the pull-to-refresh gesture are not implemented.
- Selector query sizes come from the preview layout; the `>>>` cross-component combinator is treated as a descendant combinator.

## Test results

| Verified | Simulated | Not verified |
|---|---|---|
| `npm test`, 62 tests: WXML parsing and rendering (for / if / template / wxs / events), WXSS transforms (prefixing, @import, @media, import cycles), bundling and running the bundle in an isolated context, local server security regressions (path traversal, bad encoding, directory requests, Host check), the rich-text link and image URL allowlist (20 bypass forms with tabs, newlines and control characters), audit classification and report, the `--only` filter for batch screenshots, the Chinese and English READMEs staying in step; rendered the earlier All-in-One Toolbox mini program template's home, tools and chat pages and checked the screenshots against the page structure; audited 116 tappable elements on the design-system demo app's 6 pages, 0 missing handlers, 0 exceptions | — | Pixel comparison with WeChat DevTools or real devices |

## Third-party

| Name | Purpose | License | Required |
|---|---|---|---|
| playwright-core | Launch headless Chromium for screenshots | Apache-2.0 | Only for screenshots; unit tests and the local server do not need it |
| Noto Sans SC (downloaded by `setup-fonts.js`, not committed) | Chinese font in screenshots | SIL OFL 1.1 | For screenshots |

## License

MIT, see [LICENSE](../../LICENSE) at the repository root.
