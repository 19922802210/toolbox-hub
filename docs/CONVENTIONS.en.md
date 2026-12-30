# Engineering conventions

[简体中文](CONVENTIONS.md) | English

These rules apply to every module in the repository. Goals: a stranger can get any module running within 10 minutes by following its README; the code contains no keys or real personal data; every visible feature actually works.

## 0. Bilingual by default

- **Docs**: every README and document exists in Chinese and English, either as two files (`README.md` + `README.en.md`, `docs/x.md` + `docs/x.en.md`, linked to each other) or side by side in one file for short documents.
- **UI**: user-facing text has a Chinese / English switch (language packs in separate files with identical keys, covered by a test). Where a switch is impossible (exported spreadsheet headers, print titles), follow the current UI language or label both languages.
- **CLI output**: user-facing messages are bilingual (for example `通过 / passed`) or follow the `LANG` environment variable.
- Code comments are mainly in Chinese.

## 1. Layout

Each module is a self-contained folder at the repository root, named in lowercase kebab case (for example `shift-scheduler`). At minimum:

```
<module>/
├── README.md          Chinese docs (required)
├── README.en.md       English docs (required)
├── package.json       name, version, private: true, license: MIT, scripts.test
├── index.html         entry point of a web module (mini programs have none)
├── js/ css/ assets/   web module sources and static files
├── lib/               vendored third-party code + license files (only if needed)
├── docs/              design notes, screenshots (docs/screenshots/)
└── test/              node:test unit tests (*.test.js)
```

Modules never reference each other's files; copying a single folder must be enough to run it.

## 2. How modules run

- **Web modules** are plain static files and **work by double-clicking `index.html`**. Therefore:
  - use classic `<script>` tags, not `type="module"` (browsers block ES modules on `file://`);
  - load nothing from CDNs, no external fonts, no analytics; everything works offline;
  - no build step and no `npm install` needed to run.
- Modules that need a Service Worker (PWA) also ship `npm run serve`, a static server written with Node built-ins only, listening on `127.0.0.1`.
- **Mini program modules** are imported straight into WeChat DevTools and have no npm runtime dependencies.

## 3. Code organization

- Pure logic (calculation, validation, parsing, import/export formats, solvers) lives in its own files, never touches the DOM, and uses the UMD pattern so it works both as a browser global and with Node `require`:

  ```js
  (function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.ShiftCore = factory();
  })(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    // ...
    return { solve };
  });
  ```

- UI code (DOM, events) is separate and calls the pure logic through a global namespace.
- Comments explain *why*; key functions have JSDoc (parameters, return value, errors).
- Escape user input before display (`textContent` or a shared `escapeHtml`); never concatenate unescaped HTML.
- Pages set a Content-Security-Policy (`<meta http-equiv="Content-Security-Policy">`), at least `default-src 'self'`; images may also allow `data:` and `blob:`. Modules that call external endpoints (such as the AI Chat Workbench) explain their `connect-src` choice.
- No `eval` / `new Function` (developer tools excepted, with a note at the top of the file).

## 4. User interface

- Chinese by default, with an English switch.
- Light and dark themes, following the system by default, switchable and remembered.
- Works from 360px phones to 1920px desktops; content is width-limited and centered on large screens; tables scroll horizontally on small screens.
- Every asynchronous or list area has empty, loading and error states (with a retry).
- Buttons that write data, export or send requests are protected against double clicks (disabled while busy).
- **No dead buttons**: everything clickable does something real. If a feature is not ready, do not show it.
- Accessibility: buttons and inputs have readable labels (`aria-label`), main features work with the keyboard, focus is visible, `prefers-reduced-motion` is respected.
- Destructive actions (clear, delete, overwrite on import) ask for confirmation.

## 5. Data

- Stored locally: small data in localStorage, large data or files (photos) in IndexedDB; mini programs use `wx.setStorageSync` and friends behind one storage module.
- Stored structures carry a version number, with migration functions and tests. Corrupt data is never silently overwritten: tell the user and keep the original.
- When storage is unavailable or full, say so clearly and fall back to memory mode.
- JSON backup export / import: validate structure and version before importing; leave existing data untouched if validation fails; confirm before overwriting.

## 6. Configuration, keys and demo mode

- **No real keys, AppIDs, environment IDs, accounts or passwords in the repository.**
- Modules that need configuration commit `config.example.*` (placeholders only, with comments on where to get each value) and git-ignore the real `config.*`, or let users enter values in an in-app settings page stored locally.
- Without configuration the module starts in **demo mode**: a clear "demo mode" notice with a link to setup instructions; demo replies, images and data come from local files and no network request is made.
- Real calls happen only after configuration; the README explains how to switch modes and how to tell which one is active.

## 7. Sample data

- Names: 张三, 李四, 王五, 赵六 (Zhang San, Li Si, …) and similar placeholder names.
- Organizations: 示例公司 / Sample Co., 示例广场 / Sample Plaza, 示例物业 / Sample Property; address: 示例路 1 号 / 1 Sample Road.
- Phone numbers masked like `138****0001`; email only `@example.com`; no ID numbers, licence plates or real shop names.

## 8. Tests and acceptance

- Pure logic: `node:test` unit tests using Node built-ins only, runnable with `npm test` in the module folder (`"test": "node --test \"test/*.test.js\""`).
- Web modules also have browser smoke tests (Playwright or similar) covering that main pages open, main actions work and the console stays clean. They run with `npm run test:e2e`, not in the default `npm test`, and the README explains how to run them.
- Screenshots go to `docs/screenshots/` as PNG, 1280 wide (desktop) or 390 wide (phone), ideally under 300KB each.
- The README "self-test results" section has three honest columns: **verified** (actually run), **simulated** (run against a fake environment) and **not verified** (no way to check here, for example a real phone, a specific browser or a physical printer).

## 9. Documentation

Each module README includes at least: overview, features, screenshots, quick start (running within 10 minutes), configuration, data and backup, FAQ, roadmap, known issues, self-test results, third-party libraries (name, version, purpose, license, source) and license.

## 10. Style and checks

- The root ESLint (`eslint.config.js`) and Prettier (`.prettierrc.json`) configs apply to the whole repository; `npm run check` must pass.
- Do not switch rules off to get around a failure; if a rule truly does not fit, explain why next to the code.
- Commit messages follow Conventional Commits; see [CONTRIBUTING.md](../CONTRIBUTING.md).

## 11. Compliance

- No API gateways, reverse proxies or access-token forwarding, and no repackaging of mini program quota as an external API.
- Mini program AI goes only through `wx.cloud.extend.AI`, or through cloud functions invoked by the mini program that call AI with the user's identity.
- See [COMPLIANCE.en.md](COMPLIANCE.en.md).
