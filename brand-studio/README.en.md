# Brand Studio

[简体中文](README.md) | English

A logo and brand color tool for small shops, clubs, solo studios and property teams that have no designer: make a decent logo and a brand palette in half an hour, then send the files to a print shop or use them on a website, a WeChat account or a mini program. Everything happens in your browser: no network, no uploads, no sign-up. Double-click `index.html` to start; Chinese / English UI, light and dark themes.

It is one module (the `brand-studio/` folder) of the Toolbox Hub repository.

## Features

- **Logo editor**: canvas presets (square 512, wide 1200×400, avatar 512 with a circle crop preview, article cover 900×383, portrait 600×800, business card 1050×600, app icon 1024, or any custom size from 16 to 4096), grid and snapping (grid, canvas edges, center lines, other elements), zoom and pan, safe-margin guides.
- **Elements**: text (system font stacks: Hei / Song / Yuan / Kai CJK families, sans-serif, serif, geometric, monospace; size, weight, letter spacing, line height, alignment), arc text, rectangles (corner radius), circles / ellipses, polygons and stars (sides, inner ratio), lines, built-in icons (paths) and groups.
- **Built-in icon library**: 60 line and solid icons drawn for this project (building, shopping bag, key, shield, leaf, coffee, wrench, chat bubble, lightning, heart, star, landmark, house, car, tree, mountain, wave, gear and more). The source is plain SVG path data; search by Chinese or English name and keywords.
- **Editing**: click, marquee and Shift multi-select, drag, 8 resize handles (Shift keeps the ratio, Alt resizes from the center), rotation (Shift snaps to 15°), arrow-key nudging (Shift for 10 px), align left / center / right / top / middle / bottom and distribute evenly, forward / backward / to front / to back, lock, hide, copy and paste, Alt-drag to duplicate, delete, undo / redo (200 steps).
- **Style**: fill (solid or linear gradient), stroke (color, width, solid / dashed / dotted), opacity, shadow. Every color field in the Properties panel has swatches from the current palette; one click applies a brand color.
- **Layers panel** (drag to reorder, double-click or F2 to rename, lock, show / hide, expand groups) and **Properties panel** (numeric fields, synced both ways with the canvas).
- **10 starter templates**: badge, wordmark, icon + text, round seal, monogram, shield emblem, stacked, pill tag, gradient app icon, minimal frame. All brand names are fictional ("Sample Coffee", "Sample Property"…) and can be replaced with yours in one click.
- **Generate**: enter a brand name, an industry (15) and style keywords (10 styles, Chinese and English synonyms both work). Rules combine a layout, an icon, a font and a color scheme into 6 candidates; pick one and keep editing. It is local rules plus a random seed: the same input and seed always give the same result. No AI is involved.
- **Brand palette**: from one base color build a complementary, analogous, triadic, split-complementary or monochrome scheme; every color gets 10 shades from 50 to 900; click to copy HEX / RGB / HSL; lock a color and regenerate the others; up to 8 colors; colors used in the logo can follow palette changes.
- **Contrast check**: pick any text and background color (palette colors, shades or any HEX / RGB / HSL), get the WCAG 2.x ratio and pass / fail for AA and AAA (normal and large text) and 3:1 for UI components, plus the nearest passing color (apply it or add it to the palette in one click). A table shows white and dark text on every palette color.
- **Export**: SVG; PNG at 1× / 2× / 4× (transparent, canvas background or a color of your choice); square icons at 16, 32, 48, 180, 192 and 512 px as a ZIP; a brand kit ZIP (logo, PNG sizes, icons, palette, tokens, CSS, Tailwind, brand-guide.html); the palette on its own as PNG / SVG / CSS variables / Design Tokens JSON / Tailwind v4 `@theme` / Tailwind v3 config. The export scope can be the whole canvas, the content bounds or the selection. The ZIP writer is written for this module (store only, with CRC32).
- **Projects**: several projects stored locally (list with thumbnails): create, open, rename, duplicate, delete; export / import a single project as `.brand.json`; export a backup of all projects; files are validated before import and older formats are migrated.
- **Experience**: light and dark themes (follows the system, can be switched and is remembered), Chinese and English UI, `?` opens the shortcut panel, a first-run tour, an autosave notice (the top bar shows "Autosaved hh:mm:ss"), a warning when you leave with unsaved changes, layouts from phones to large screens, keyboard support, and reduced motion is respected.

## Screenshots

| Editor (light) | Dark · English | Generate |
|---|---|---|
| ![Editor](docs/screenshots/desktop-editor-light.png) | ![Dark English UI](docs/screenshots/desktop-editor-dark-en.png) | ![Six generated candidates](docs/screenshots/desktop-generate.png) |

| Brand palette | Contrast check | Brand kit export |
|---|---|---|
| ![Brand palette](docs/screenshots/desktop-palette.png) | ![Contrast check](docs/screenshots/desktop-contrast.png) | ![Brand kit export](docs/screenshots/desktop-export-kit.png) |

| Projects | Phone · editor | Phone · dark palette |
|---|---|---|
| ![Project list](docs/screenshots/desktop-projects.png) | ![Editor on a phone](docs/screenshots/mobile-editor.png) | ![Dark palette on a phone](docs/screenshots/mobile-palette-dark.png) |

The screenshots are produced by `npm run test:e2e` in headless Chromium (desktop 1280×800, phone 390×844). The demo content is in Chinese except the dark English one.

## Quick start

1. Download or clone this repository, open the `brand-studio` folder and double-click `index.html` (a recent Chrome or Edge; for Firefox and Safari see "Self-test results"). Nothing to install, no network needed.
2. On first open you get a sample project and a 30-second tour.
3. Start your own logo in one of three ways:
   - "Generate" in the top bar: enter the brand name, choose an industry and styles, click "Generate 6 designs" and then "Use this design";
   - the "Templates" tab on the left: type your brand name and slogan at the top, then click a template;
   - "Projects" → "New project": choose a canvas size and a template.
4. Double-click text on the canvas to edit it in place. Select an element to change its color (click a swatch to use a brand color), font and size in the Properties panel.
5. Open "Palette" to adjust the base color and scheme, and use the contrast check to make sure text is readable.
6. "Export" in the top bar: download the brand kit ZIP for a print shop or designer, or the icon set ZIP for website icons.

Press `?` at any time for all shortcuts. The common ones: `Ctrl+Z` / `Ctrl+Shift+Z` undo and redo, `Ctrl+D` duplicate, `Delete`, arrow keys to nudge, `Ctrl+S` save now, `Ctrl+E` export (⌘ on a Mac).

## Export notes

- **SVG and fonts**: the SVG has a `viewBox` and none of the editor's internal attributes (`data-*`, hit areas and so on). Use it on websites and mini programs, or keep editing it in Illustrator, Figma or Inkscape. Text in an SVG stores font names (system font stacks); a device without those fonts substitutes others, which changes letter shapes and widths. When it must look identical everywhere: export PNG (the text becomes pixels); or convert the text to outlines in a design tool before sending it to a print shop; or send `brand-guide.html` from the brand kit, which lists the font names. This tool does not convert text to paths, because glyph data is not available offline.
- **PNG resolution**: the scale applies to the canvas size, so 2× of a 512×512 canvas is 1024×1024. 2× is sharp enough for screens; use 4× or the SVG for posters and large prints. A PNG can be at most 8192 px on a side and 40 megapixels; scales beyond that are disabled. The background can be transparent, the canvas background or a color you pick.
- **Icon set ZIP**: the content is fitted into a square (adjustable padding, 8% by default): `icon-16.png` (favicon), `icon-32.png`, `icon-48.png`, `icon-180.png` (apple-touch-icon), `icon-192.png`, `icon-512.png` (Android / PWA), the vector `icon.svg` and a `README.txt` explaining their uses.
- **Brand kit ZIP** (root folder `<brand>-brand-kit/`):
  - `logo/`: the logo as SVG and as 1× / 2× / 4× PNG (transparent background);
  - `icons/`: the six square icon sizes above and `icon.svg`;
  - `colors/`: the palette card as PNG / SVG, `tokens.json` (W3C Design Tokens format), `colors.css` (CSS variables), `tailwind-theme.css` (Tailwind v4) and `tailwind.config.js` (Tailwind v3);
  - `brand-guide.html`: a one-page brand guide (brand name, the logo on light / gray / brand / dark backgrounds, usage rules and don'ts, colors and values, font suggestions, a contrast table, the file list). It has no scripts or external resources; open it in a browser or print it;
  - `README.txt`: what each file is.
- **ZIP format**: stored without compression (PNGs are already compressed), UTF-8 file names, CRC32. The unzip tools built into Windows and macOS, `unzip` and Python's `zipfile` all open it, and Chinese file names stay intact.

## Palette algorithm

Colors are computed in OKLCH (the polar form of OKLab: lightness L, chroma C, hue h). Unlike HSL, rotating the hue keeps the perceived lightness, so the colors of one scheme look equally bright.

| Scheme | Secondary | Accent |
|---|---|---|
| Complementary | Same hue, lightness moved 0.16 toward the roomier side, chroma ×0.85 | Hue +180° |
| Analogous | Hue +30° | Hue −30° |
| Triadic | Hue +120° | Hue +240° |
| Split complementary | Hue +150° | Hue +210° |
| Monochrome | Same hue, lightness ±0.2, chroma ×0.75 | Same hue, lightness 0.16 the other way, chroma ×0.55 |

- Neutral: a gray at lightness 0.42 with a hint of the base hue (chroma at most 0.025).
- "Regenerate" uses a new seed and applies a reproducible variation within ±10° hue, ±0.05 lightness and ±15% chroma; locked and custom colors stay as they are. A color you edit by hand is locked automatically.
- **Shades 50–900**: each step has a target lightness (50 = 0.975 … 900 = 0.31). The base color sits unchanged at the step closest to its lightness; the other steps interpolate linearly toward both ends, with less chroma toward the light end (up to 60% less) and slightly less toward the dark end.
- Every result is mapped into the sRGB gamut by keeping lightness and hue and bisecting the chroma (the approach recommended by CSS Color 4), so every shade is a valid HEX color.

## Contrast standard

- The ratio follows WCAG 2.x: decode sRGB to linear values, compute the relative luminance `L = 0.2126 R + 0.7152 G + 0.0722 B`, then `(L1 + 0.05) / (L2 + 0.05)`, which ranges from 1 to 21 (black on white is 21:1).
- Thresholds: normal text AA ≥ 4.5, large text AA ≥ 3, normal text AAA ≥ 7, large text AAA ≥ 4.5, graphics and UI components ≥ 3 (WCAG 1.4.11). Large text means 24 px and up, or bold at 18.66 px and up. As the standard requires, values are not rounded up; the display truncates to two decimals, so you never see "4.50" on a failing pair.
- **Nearest passing color**: keep the hue and chroma, move only the lightness darker and lighter until the pair just passes, and take the option closer to the original (smaller OKLab ΔE). When neither direction can reach the target (for example 7:1 on a mid-gray), it suggests black or white and says the target is out of reach. You get one suggestion for the text color and one for the background; apply it or add it to the palette.

## Data and privacy

- Everything stays in your browser: project data in localStorage (keys start with `brand-studio:`), thumbnails and very large projects (over about 400K characters, or when localStorage is full) in IndexedDB (database `brand-studio`). No network, no analytics; exported files download straight to your device.
- Autosave runs about 0.7 s after a change and the top bar shows "Autosaved" with the time; `Ctrl+S` saves immediately.
- If storage is unavailable (for example in private mode) the app switches to a temporary mode with a clear warning; use "Export JSON" to keep your work. Damaged data is never overwritten: the original text is copied to a backup key first and can be downloaded.
- To move to another computer or browser: "Projects" → "Export backup", then "Import JSON" there. Imports are validated for structure and version first, and nothing changes if validation fails; when a project with the same id exists you choose "Import as copy" or "Overwrite".
- Clearing browser data deletes these projects, so export a backup regularly.

## Compliance

- No AI or network service is called. "Generate" is a local computation with rules and a random seed; the button says "Generate" but no model is involved.
- The page CSP is `default-src 'self'` with `connect-src 'none'`: no CDN, web fonts or analytics are loaded and no network request can be made.
- There is no API gateway, reverse proxy or token forwarding, and no service quota is wrapped as an API.
- The built-in icons and templates were drawn for this project and are provided under MIT; the logos you make are yours. Whether a mark can be registered or resembles someone else's is for you to check.

## FAQ

**Is anything uploaded?** No. The page CSP blocks network access; projects stay in your browser and exports download directly.

**The text in my SVG looks different on another computer.** SVG text depends on the fonts installed on that device. Use the PNG, or convert the text to outlines in a design tool, when it must be identical (see "Export notes").

**Which files does a print shop need?** The brand kit ZIP: it has the SVG (vector, scales to any size) and a 4× PNG, and `brand-guide.html` lists the colors and fonts.

**Is "Generate" AI?** No. It picks icons and a hue range by industry, and fonts, weights, layouts and color schemes by style, then combines them with a reproducible random seed. Note the seed and the same input gives you the same batch again.

**Printed colors differ from the screen.** Screens use RGB and print uses CMYK, so colors shift. This tool only outputs sRGB values; when color matters, ask the print shop for a physical proof.

**Why did my logo change when I edited the palette?** With "Update the logo with the palette" on, colors from the old palette (including shades) used in the logo are replaced with the new ones. Turn it off first if you don't want that; undo works if you change something by mistake.

**My colors don't have enough contrast.** Select the pair in the contrast check and use the suggested color ("Use" or "Add to palette"). Suggestions change only the lightness, not the hue.

**My projects are gone after clearing browser data.** Projects live in the browser and are deleted with it. Export a backup from "Projects" regularly.

**Where are the grid, snapping and canvas size buttons?** On narrower windows they are hidden from the toolbar. Click an empty part of the canvas to deselect; the Properties panel shows "Canvas size" and "Grid and guides" with the same options.

## Known issues

- Fully tested only in Chromium (headless); not tested in Safari, Firefox or on real phones (see "Self-test results").
- Replacing the brand name in one click does not shrink the font: a much longer name can overflow a badge, so reduce the font size in the Properties panel. Creating from a template or with "Generate" fits the name to the layout automatically.
- The Yuan (rounded) and Kai (brush) families only show when the system has them (YouYuan / KaiTi on Windows, Yuanti SC / Kaiti SC on macOS); other systems fall back to Hei or Song. The test environment has none of them either, so the screenshots show the fallback.
- Non-uniform scaling of a multi-selection or group that contains rotated elements sizes those elements approximately (exact for uniform scaling and multiples of 90°).
- Closing the page less than a second after an edit triggers the browser's "Leave site?" prompt. The change has usually been written to localStorage before the page closes (only very large projects stored in IndexedDB may miss it), so the prompt errs on the safe side.
- Older browsers without container queries (before Chrome 105, Safari 16, Firefox 110) scroll the toolbar sideways on narrow screens instead of moving the duplicate toggles into the Properties panel.

## Roadmap

- Text to outlines: needs glyph data from a bundled open-source font; not done yet.
- Radial gradients and multi-stop gradients.
- Importing external SVG or bitmap images as elements.
- Fitting the font size to the layout when the brand name is replaced.
- More templates and icons; testing in Safari, Firefox and on real devices.

## Self-test results

Tested on 2026-12-30.

| Category | Details |
|---|---|
| **Verified** | `npm test`: all 136 tests pass (color-space round trips, OKLCH gamut mapping, WCAG known values (black / white 21:1) and thresholds, nearest passing color, the 5 schemes, monotonic 50–900 shades, regenerate with locked colors, CSS / tokens / Tailwind export, bounding boxes and rotation, 8 resize handles, align and distribute, snapping, undo / redo (≥ 100 steps, coalescing, dropped redo branch), SVG serialization (strict XML parsing, no internal attributes, escaping), path parsing and arc-to-Bézier, ZIP writing (CRC32 against known values, parsed back by format), project JSON validation and v0→v1 migration, storage migration and damage recovery, deterministic generation, template checks, language-pack parity, every button bound to a handler). `npm run test:e2e`: 32 steps pass in Chromium 151 (headless): first-run tour, `?` shortcut panel, new project, template, one-click name replacement and on-canvas text editing, autosave notice, dragging, picking a palette color, undo / redo, palette and locking, contrast and suggested color, the 6 palette exports, deterministic generation, SVG (XML parser + DOMParser), PNG (signature, pixel size, transparent / white pixels), icon ZIP and brand kit ZIP (central directory parsed in Node with CRC32, Python 3.11 `zipfile.testzip()`, Info-ZIP `unzip -t` and the Chinese file names), project JSON export and re-import, rejected invalid file, unsaved-leave warning, dark and English UI, no console errors throughout |
| **Simulated** | Phone layout: a 390×844 viewport with touch emulation in Chromium. localStorage full → IndexedDB, both full, storage unavailable (memory mode), damaged index or project: verified in unit tests with simulated storage objects |
| **Not verified** | Rendering in Safari and Firefox and IndexedDB under `file://` there; real phones and tablets; font rendering on Windows / macOS (the test environment only has Noto Sans SC); opening the exported SVG in Illustrator / Figma / Inkscape; printing `brand-guide.html` |

## Development and checks

```bash
cd brand-studio
npm test                 # unit tests, no dependencies
npm run test:e2e         # browser smoke test; also regenerates docs/screenshots/

The colors come from the repository design system, [`design-system`](../design-system/README.en.md) (warm grey background with orange accents, light and dark; values at the top of `css/app.css`), and the icon uses the design system's brand orange. Text and buttons all have at least 4.5:1 contrast.
```

`test:e2e` needs Chromium and Playwright (for testing only, not a dependency). It looks for `PLAYWRIGHT_CORE_PATH`, then `playwright-core`, then `playwright`, and prints install instructions and skips when none is found (`npm install --no-save playwright-core && npx playwright-core install chromium`). `E2E_HEADFUL=1` shows the browser window and `E2E_NO_SCREENSHOTS=1` skips writing screenshots. Downloads go to the system temp folder and are deleted afterwards; when `python3` and `unzip` are available they cross-check the ZIPs.

From the repository root:

```bash
npx eslint brand-studio --max-warnings=0
npx prettier --check brand-studio
node scripts/check-modules.js brand-studio
node scripts/sanitize-scan.js brand-studio
```

Design notes: [docs/design.en.md](docs/design.en.md).

## Third-party libraries

None. Color spaces and contrast, palettes, SVG path parsing, the ZIP writer (with CRC32), the icons and the templates are all part of this module. The tests use only Node built-ins (the e2e test additionally needs Playwright, which is not bundled).

## License

[MIT](../LICENSE), Copyright (c) 2026 Xiaoding Studio.
