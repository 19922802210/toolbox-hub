# Design

[简体中文](design.md) | English

## Structure

- `js/core/`: pure logic in UMD form. In the browser it hangs off the global `BrandStudio`; in Node it is `require`d and unit-tested directly.
  `util` (escaping, seeded random numbers, file names), `color` (color spaces, WCAG), `palette` (schemes, shades, exports), `fonts` (system font stacks, text layout), `path` (SVG path parsing and transforms), `geometry` (bounding boxes, resize handles, alignment, snapping), `icons` (60 icons), `doc` (document model), `svg` (serialization), `history` (undo stack), `zip` (ZIP writer / reader), `templates` (layouts and templates), `generator` (Generate), `project` (project files and migration), `store-core` (storage logic), `brand-guide` (brand guide page), `i18n`.
- `js/ui/`: the interface. `app` (state, action registry, commit / undo, autosave, shortcuts, project lifecycle), `canvas` (canvas rendering and pointer interaction), `panels` (layers, properties, insert, templates), `palette-view`, `projects-view`, `export`, `generate`, `tour` (tour, shortcuts, settings, about), `dialogs`, `dom` (safe HTML templates, icons, downloads), `platform` (IndexedDB, text measuring, SVG rasterizing).
- `js/i18n/zh.js` and `en.js`: flat-key language packs with matching keys and placeholders (checked by `test/i18n.test.js`).
- Every button carries `data-action`; the global click dispatcher in `app.js` finds its handler. `test/ui-actions.test.js` checks this statically and the e2e test checks it again in the page, so there are no dead buttons.
- The CSP does not allow inline `style` attributes, so dynamic colors are written as `data-bg` / `data-fg` and applied through the CSSOM after rendering. User content always goes through the escaping `html` tagged template.

## Document model

```text
doc = { width, height, background: '#RRGGBB' | null, elements: [...], nextId }
element = { id, type, name, x, y, w, h, rotation, opacity, locked, hidden,
            fill: { type: 'none' | 'solid' | 'linear', color, color2, angle },
            stroke: { color, width, dash: 'solid' | 'dashed' | 'dotted' },
            shadow: { enabled, color, opacity, blur, dx, dy }, ...type-specific fields }
```

- **Types**: `rect` (`radius`), `ellipse`, `polygon` (`sides` 3–12), `star` (`points` 3–24, `innerRatio`), `line` (a horizontal segment whose `h` equals the stroke width; slanted lines are rotated), `path` (`d`, the icon's source box `src` on the 24 grid, `iconId`, `fillRule`), `text` (`text: {content, family, size, weight, letterSpacing, lineHeight, align}`), `arctext` (text on a circle, `w = h`, `arc.position` top / bottom) and `group` (`children`). Template text has a `role` (`brand` / `slogan` / `initials`), which is how one-click replacement finds it.
- **Element tree**: array order is stacking order; a higher index is drawn on top, and the layers panel shows the list reversed. A group is only a container: its children keep canvas coordinates, and the group's own box is the union of the children's bounding boxes (maintained bottom-up by `refreshGroups`); its rotation is always 0. At most 2000 elements and 8 levels of nesting.
- **Coordinate system**: canvas pixels, origin at the top left, y pointing down. Every element is an unrotated box `{x, y, w, h}` plus a clockwise rotation in degrees around the box center. The axis-aligned bounding box comes from the four rotated corners; a group's bounding box is the union of its children.
- **Transforms**:
  - resizing one element: `Geom.resizeBox` moves the dragged edge or corner in the element's own rotated frame while the opposite edge or corner stays put (Shift keeps the ratio, Alt anchors the center);
  - multi-selections and groups: `scaleAbout` moves each child's center proportionally and scales its box, optionally scaling strokes, corner radii and shadows too; rotated elements are sized approximately under non-uniform scaling (exact for uniform scaling and multiples of 90°);
  - rotation: one element just changes its angle; multi-selections and groups use `rotateAbout`, which turns each child's center around the selection center and adds to its own angle;
  - text: the box size follows the content (`fitText`), dragging a corner scales the font size, and after an edit the left, center or right edge stays fixed according to the alignment;
  - icons: path data is normalized to absolute M / L / C / Z (arcs and quadratic curves become cubic Béziers) and mapped from the 24-grid source box to the element box with `fitMatrix`, so any scaling is exact and bounding boxes use the exact extrema of the cubic curves.
- **Text measuring**: in the browser, canvas `measureText` measures once at 100 px, then scales linearly and caches; Node tests use a width table estimated by character class. Letter spacing is added after each character, and centered / right-aligned text compensates for the last spacing so the visible glyphs fit the bounding box.
- **Canvas interaction**: the document layer and the export share `Svg.renderContent` (editor mode wraps each element in `<g data-id>` and adds transparent hit areas to thin lines, text and hollow shapes). Selection outlines and handles are drawn in an overlay in screen coordinates, so their line width does not change with zoom. While dragging, every pointer move recomputes from the snapshot taken when the drag started, so errors do not accumulate, and one undo step is committed on release. The canvas captures the pointer on press, after which the browser dispatches click / dblclick to the canvas container, so double-click (edit text, enter a group) looks the element up again by coordinates (`elementFromPoint`).
- **Validation**: on import and when reading storage, `normalizeDoc` repairs invalid values one by one (out-of-range numbers are clamped, invalid colors replaced with defaults, duplicate ids reassigned, broken paths and empty groups dropped) and records a warning for each; structural errors (not an object, no `elements`, nested too deep, too many elements) are rejected.

## Undo stack

- Snapshot based: every commit serializes `{doc, palette, meta, selection}` into a JSON string and pushes it. A logo document is usually a few KB, so 200 steps take one or two MB; in return the code is simple and no operation can break undo by missing its inverse.
- A snapshot identical to the current one is not recorded; a new action drops the redo branch; beyond 200 steps the oldest are dropped.
- Coalescing: consecutive commits with the same `key` within 800 ms merge into one step (arrow-key nudges, slider drags, typing numbers). Changing the selection calls `seal`, so the next nudge starts a new step.
- During drags, slider moves and color-picker moves the app only does live redraws (at most once per frame) without pushing; it commits on release or on `change`.
- The palette is part of the snapshot, so "edit the palette and let the logo follow" undoes in one step.

## Export pipeline

1. **SVG**: `Svg.toSvg(doc, opts)` serializes in export mode. The root carries `xmlns`, `width`, `height` and `viewBox`, plus an optional `<title>` and background rectangle. Gradients go into `<defs>` (in `objectBoundingBox` units, so they rotate with the element). Shadows are a filter built from `feGaussianBlur + feOffset + feFlood + feComposite + feMerge` with the filter region in canvas coordinates, so thin lines are not clipped. Text becomes `<text>` (system font stack, `xml:space="preserve"`, `<tspan>` per line); arc text is written character by character, each rotated around the circle center. Numbers keep at most two decimals, and text has XML-invalid control characters removed before escaping. Export mode writes no `data-*`, hit areas or hidden elements.
2. **Scope**: whole canvas, content bounds or selection. The latter two compute the `viewBox` from the bounding box and add a margin for the widest stroke and shadow so nothing is clipped.
3. **PNG**: the same SVG with `width` / `height` set to the target pixels → data URL → `<img>` → canvas `drawImage` → `toBlob('image/png')`. The browser rasterizes the vectors directly, so edges stay sharp. At most 8192 px per side and 40 megapixels in total; larger scales cannot be selected. The background color is drawn as a rectangle inside the SVG.
4. **Square icons**: `squareViewBox` fits the content box into a square with proportional padding; each size is rasterized separately, plus `icon.svg` and a readme.
5. **Brand kit**: logo SVG + the available 1× / 2× / 4× PNGs + six icon sizes + the palette card (an SVG from `Palette.cardSvg`, rasterized at 2× for the PNG) + `tokens.json` / `colors.css` / Tailwind snippets + `brand-guide.html` + `README.txt`, all inside `<brand>-brand-kit/`, written into one ZIP with a progress bar.
6. **brand-guide.html**: a single HTML page assembled by `BrandGuide.build`, with the logo embedded as a data URL. It carries its own CSP (`default-src 'none'; style-src 'unsafe-inline'; img-src data:`), has no scripts, and opens offline and prints. The text follows the current UI language.
7. **Palette files**: CSS variables (`--brand-<id>` and `--brand-<id>-50…900`), Design Tokens (W3C DTCG format, colors as `{colorSpace: 'srgb', components, hex}`), and Tailwind v4 `@theme` and v3 `tailwind.config.js` snippets; the font stacks in use are included.

## Palette algorithms

- **Color spaces**: conversions between HEX / RGB / HSL; OKLab / OKLCH with Björn Ottosson's (2020) matrices; out-of-gamut colors keep lightness and hue while the chroma is bisected down (the CSS Color 4 approach). Color difference is the OKLab Euclidean distance ×100 (ΔE_OK).
- **Schemes**: secondary, accent and neutral are derived from the base color in OKLCH (complementary: accent hue +180°, secondary same hue at another lightness; analogous ±30°; triadic +120° / +240°; split complementary +150° / +210°; monochrome changes only lightness and chroma; neutral at lightness 0.42, chroma ≤ 0.025 with the base hue). A non-zero seed adds a reproducible variation within ±10° hue, ±0.05 lightness and ±15% chroma.
- **Locking**: regenerating changes only unlocked core colors; locked and custom colors stay; editing the secondary, accent or neutral by hand locks it; editing the primary means a new base and recomputes the unlocked colors.
- **Shades**: ten target lightness values (50 = 0.975, 100 = 0.94, 200 = 0.885, 300 = 0.81, 400 = 0.715, 500 = 0.63, 600 = 0.55, 700 = 0.47, 800 = 0.39, 900 = 0.31). The base color sits unchanged at the closest step; the others interpolate piecewise linearly toward both ends; chroma is multiplied by `1 − 0.6·t^1.25` toward the light end and `1 − 0.25·t` toward the dark end; finally every shade is mapped into gamut, with strictly monotonic lightness.
- **Logo follows the palette**: comparing the old and new palette yields an "old HEX → new HEX" table (including each color's ten shades), which replaces exact matches in fills, gradients, strokes, shadows and the background.
- **Contrast**: WCAG 2.x relative luminance (sRGB decoding threshold 0.04045) and `(L1 + 0.05) / (L2 + 0.05)`; pass / fail without rounding, the display truncates to two decimals. The nearest passing color keeps the OKLCH hue and chroma, scans 120 steps in each lightness direction for the first passing point, bisects 30 times toward the boundary, corrects any drop caused by 8-bit quantization, and takes the direction with the smaller ΔE; when neither direction passes it returns black or white with `reachable = false`.

## Generate

- Input: brand name, slogan, industry, style keywords (free text or style ids; Chinese and English synonyms both work) and a seed.
- Randomness: `gen|name|industry|styles|seed` is hashed with a 32-bit variant of cyrb53 and fed to mulberry32, so results are fully reproducible (checked by the unit and e2e tests).
- Rules: layouts are drawn by style weight without replacement (so the six usually differ); icons come from the shuffled pool for the industry's tags; font, weight and scheme come from the sets the styles allow; the base hue comes from the industry's (or style's) hue ranges, lightness and chroma from the style's ranges; then the same layout builders as the starter templates lay it out, shrinking long brand names automatically.

## ZIP writer and CRC32

- Follows PKWARE APPNOTE 6.3.x with the "stored" method only (method 0): each file gets a local file header (30 bytes + name) followed by the raw data, then the central directory (46 bytes + name per entry) and the end-of-central-directory record (22 bytes). CRC and sizes go straight into the local header, so no data descriptor is needed.
- General-purpose flag bit 11 is set and names are UTF-8; times are MS-DOS format (local time, 2-second precision, years 1980–2107); version needed to extract is 2.0.
- "Version made by" in the central directory is Unix (high byte 3) and the external attributes hold regular-file permissions `0644`. With MS-DOS there, Info-ZIP unzip on Linux converts the UTF-8 names through a DOS code page again and Chinese names come out garbled; with Unix but no permissions, extracted files have no read or write permission at all.
- Names are normalized to forward slashes with leading `/`, `.` and `..` removed, so nothing can extract outside the target folder; duplicate names are an error.
- No ZIP64: each file and the total must stay under 4 GB with fewer than 65535 entries, otherwise it throws (a brand kit is far below that).
- CRC-32 is the table-driven IEEE 802.3 polynomial `0xEDB88320` (shared by ZIP, PNG and gzip), with the table built on first use; unit tests compare it with known values (for example `"123456789"` → `0xCBF43926`).
- The same file has a reader for stored entries that the unit tests use to parse the output back and check signatures, offsets, sizes, CRCs and that local headers match the central directory. The e2e test additionally checks the ZIPs actually downloaded in the browser with independent parsing code, Python's `zipfile.testzip()` and Info-ZIP `unzip -t` / `unzip -Z1` (to compare the Chinese file names).

## Storage and migration

- `StoreCore` depends only on two injected interfaces: `kv` (same signature as localStorage) and an optional `blobs` (a get / put / del / clear wrapper around IndexedDB in `platform.js`), so all of its logic can be tested in Node with fake objects.
- Keys: `brand-studio:meta` (settings, whether the tour is done, the last opened project), `brand-studio:index` (the project list: name, times, location, size, element count), `brand-studio:project:<id>`, `brand-studio:thumb:<id>` and `brand-studio:backup:<what>:<time>`. The IndexedDB database `brand-studio` has two stores, `projects` and `thumbs`.
- Placement: project data goes to localStorage first; above about 400K characters, or when localStorage is full, it goes to IndexedDB and the index records where. Thumbnails (240 px PNG data URLs) go to IndexedDB when available, otherwise to localStorage only if smaller than 60 KB; the Projects page redraws missing thumbnails one by one.
- Versions: the storage layout is v1. Metadata v0 (settings flat at the root) → v1; index v0 (a bare array) → v1 (`{v: 1, items}`). Project files (`.brand.json`) are v1 (`format: 'brand-studio-project'`); v0 is a minimal hand-written format without `format` / `version` (`width`, `height`, `elements`, optional `colors` array) and is migrated to v1 on import. Backups are `format: 'brand-studio-backup'` with several projects; broken projects are skipped with a warning. Files newer than the current version are rejected.
- Damage: damaged metadata or a damaged index is first copied to a backup key, then defaults are used or the index is rebuilt from the project keys, with a notice at the top of the page (the raw data can be downloaded). A damaged project is never deleted automatically; a dialog offers to export the raw text or delete it.
- Degradation: without localStorage the app runs in memory mode (a permanent notice asks you to "Export JSON" before closing); without IndexedDB it uses localStorage only; when storage is full it throws a `quota` error and the UI offers "Retry" and "Export JSON".
- Autosave: a 700 ms debounce after each commit, thumbnails after 2 seconds; it also saves immediately when the page is hidden (`visibilitychange`) and before unload (`beforeunload`), and the browser asks for confirmation if changes are still unsaved.

## Trade-offs

- **System fonts only**: no web fonts are loaded or bundled, so the module stays small and fully offline. The cost is that SVG text depends on the viewer's fonts, which the export explains together with alternatives (PNG, outlines, font names in the brand guide).
- **Snapshot undo** instead of a command pattern: documents are small, snapshots are simple and reliable, and the palette undoes together with the document.
- **Stored ZIP only**: PNGs are already compressed and SVG / JSON files are small, so skipping Deflate means less code and a format that is easy to verify.
- **OKLCH instead of HSL** for palettes: colors in a scheme have consistent lightness and the shades are more even; the cost is gamut mapping.
- **Toolbar collapses duplicate toggles by column width** (container queries): canvas size, grid, snapping, safe margin and circle crop are all in the Properties panel too, so narrow layouts hide them from the toolbar to keep the zoom buttons visible; at the narrowest width the toolbar wraps to two rows.
