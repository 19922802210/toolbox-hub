# Design

[简体中文](design.md) | English

- **Structure**: `js/core/` (pure logic, UMD, unit-tested in Node): `kb-markdown` parsing and rendering, `kb-links` wiki-link parsing and rewriting, `kb-index` forward / backward link indexes, `kb-search` the search index, `kb-graph` force layout, `kb-zip` ZIP writer, `kb-io` import / export, `kb-frontmatter`, `kb-history` versions and diffs (`kb-diff`), `kb-migrate` data migrations, `kb-notes` note and folder operations; `js/ui/` holds the UI and the IndexedDB store (`store.js`).
- **Data model**: six IndexedDB stores: notes (title, body, folder, tags, pinned, trash flag, times), folders, attachments (Blob plus metadata), history (snapshots), index (link and search indexes) and meta; UI preferences in localStorage. The database is versioned and upgrades go through `kb-migrate`.
- **Link index**: each note is parsed into the set of titles it links to; saving recomputes only that note and updates the backward index (title → notes that reference it). Missing titles stay as dangling links for dashed rendering and click-to-create.
- **Rename rewriting**: `[[old]]`, `[[old|…]]`, `[[old#…]]` and `![[old]]` are located in the source while skipping inline code and code blocks; the affected list is shown first, then everything is written in one batch and the index refreshed.
- **Search**: titles and bodies are indexed separately, Chinese by single characters plus adjacent-character bigrams, English by words, with a title boost; `tag:`, `folder:` and quoted phrases are supported; results come with highlighted snippets.
- **Force layout**: repulsion (approximated with a Barnes–Hut quadtree to avoid O(n²)) + springs + gravity + damping; the animation stops once energy settles; tests check for NaN and decreasing energy.
- **ZIP writer**: store-only (no compression) with a hand-written CRC32, local headers, central directory and end record; tests parse the result back by format.
- **Safety**: user content is escaped when rendering, links pass a protocol allow-list (`javascript:` and similar are blocked), and exported HTML carries a `default-src 'none'` CSP and no scripts.
