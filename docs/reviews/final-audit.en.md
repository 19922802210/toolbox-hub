# Final audit · core tests

[简体中文](final-audit.md) | English

- Subject: `main` at `32779fb` (after #1 to #34 were merged): 11 subprojects plus the repository scripts.
- Environment: Node 22.24.0, npm 11.4.2; `npm ci` at the repository root first.
- Scope: all unit tests, coverage, lint, formatting, module conventions, sanitization scan (working tree plus the history of every branch and tag), gitleaks, CI workflow checks, and dependency security (npm audit, registry signatures, versions of the third-party libraries shipped in the repository).
- Result: every gate passes. 4 problems were found: 3 are fixed (FA-01 to FA-03) and 1 is an upstream dependency issue, recorded with its risk and recommendations (FA-04). FA-05 is a note on coverage.

## Results

| Check | Command | Result |
|---|---|---|
| Repository script tests | `npm test` (first step) | 148 pass; coverage 97.40% lines, 90.04% branches, 92.72% functions (gate 90 / 80 / 85) |
| Subproject tests | `npm test` (second step, `scripts/run-tests.js`) | All 11 subprojects pass, 1,867 tests in total; 1,868 after the fixes |
| ESLint | `npm run lint` (root config forced) | 0 errors, 0 warnings |
| Prettier | `npm run format:check` | pass |
| Module conventions | `npm run check:modules` | 10 modules, 0 errors, 0 warnings |
| Sanitization: working tree | `node scripts/sanitize-scan.js` | 1,479 files, 0 hits |
| Sanitization: history | `node scripts/sanitize-scan.js --history --all-refs` | all remote branches: 147 commits, 1,965 file versions, 0 hits |
| gitleaks | `gitleaks git --log-opts="--all"` | 13.39 MB, no leaks found |
| CI workflows | `actionlint` (with shellcheck) | 0 problems in the root workflow and the template's own workflow |
| Vulnerabilities: root | `npm audit` | 80 packages, 0 vulnerabilities |
| Signatures: root | `npm audit signatures` | all registry signatures verified, 24 packages with provenance attestations |
| Vulnerabilities: A2 template | `npm audit --package-lock-only` | 79 packages, 0 vulnerabilities |
| Vulnerabilities: phase-2 cloud functions | see FA-04 | 102 packages, 7 advisories (5 high, 2 moderate), all transitive through `wx-server-sdk` |
| Third-party libraries in the repository | version check | SheetJS 0.20.3 (3 copies; includes the fixes for the prototype pollution CVE-2023-30533 and the ReDoS CVE-2024-22363); qrcode-generator 1.4.4 (3 copies, no known advisories) |

The history scan still shows two known warnings that only the owner can resolve: 31 web merge-commit titles contain an account name that looks like a phone number, and 32 commits have an author e-mail that is not a noreply address (masked in the output). See [repo-settings.en.md](../repo-settings.en.md).

## Coverage per subproject

`node --test --experimental-test-coverage`, excluding `test/`, `lib/` (third-party) and `node_modules/`. Only files loaded by the tests are counted.

| Subproject | Tests | Lines % | Branches % | Functions % | Lowest line coverage |
|---|---|---|---|---|---|
| ai-chat-workbench | 133 | 96.33 | 81.57 | 95.00 | `serve.js` 54.95 (local dev server) |
| brand-studio | 136 | 97.67 | 84.99 | 96.18 | `store-core.js` 85.42 |
| cloudbase-miniapp-ai-starter | 350 | 90.45 | 88.70 | 90.68 | `utils/qrcode.js` 61.04 (third-party original) |
| design-system | 69 | 85.91 | 80.51 | 69.08 | `dl-ui.js` 50–54 (UI interaction) |
| knowledge-base | 92 | 98.00 | 86.10 | 95.67 | `kb-graph.js` 94.18 |
| mall-tycoon | 107 | 97.21 | 89.69 | 92.42 | `js/core/balance.js` 60.83 (numeric configuration) |
| miniapp-toolbox | 552 → 553 | 92.80 | 87.85 | 91.10 | the three copies of the cloud functions' `shared/validate.js`, 47–86 (see FA-05) |
| patrol-pwa | 129 | 98.06 | 85.42 | 95.28 | `scripts/stamp-sw.js` 72.22 |
| property-office-desk | 106 | 98.75 | 86.14 | 98.85 | `store.js` 94.72 |
| shift-scheduler | 131 | 97.74 | 88.90 | 96.04 | `describe.js` 81.25 |
| tools/wx-preview | 62 | 65.55 | 79.89 | 67.19 | `shoot.js` 38.27, `audit.js` 51.57 (browser scripts) |

## Findings

| # | Severity | Problem | Status |
|---|---|---|---|
| FA-01 | low | The AI Chat Workbench performance test "malicious output does not make rendering quadratic" used an absolute limit of 1,000 ms. With coverage on it always failed (brackets: 1,859 ms); without coverage it passed. Rendering itself is linear: 12.5k / 25k / 50k / 100k `[` take 33 / 65 / 111 / 220 ms. A slower CI machine would hit the same false failure | Fixed: the test now compares how much the time grows when the input doubles (about 2× for linear, about 4× for quadratic; the limit is 3× plus 30 ms). The old quadratic implementation is still caught; the test passed 3 out of 3 runs with and without coverage |
| FA-02 | low | `utf8Bytes` in the phase-2 cloud functions' shared validator treated a high surrogate followed by anything other than a low surrogate as a pair: it counted 4 bytes and skipped the next character, so it undercounted. 12,498 of 20,000 random strings with lone surrogates disagreed with `Buffer.byteLength`. The only caller today (the `hub-sync` size check) passes `JSON.stringify` output, where lone surrogates are escaped, so it is not reachable now; a future caller checking raw strings could exceed the size limit by about a third | Fixed: a pair is counted only when a low surrogate follows. The change is in the authoritative `scripts/cloud-shared/validate.js` and was copied into the three cloud functions with `sync-cloud-shared.js`. Test: `utf8Bytes matches Buffer.byteLength, lone surrogates included` (fails before the fix) |
| FA-03 | low | Outdated test counts in docs: the template README said 341 (actual 350), the shift scheduler README said 122 (actual 131), and the CHANGELOG's A1, A2 and B8 bullets still had the counts from delivery | Fixed: 350 and 131; the CHANGELOG A1 bullet now says 453 (the phase-2 bullet lists its 99 new tests separately; the total of 553 includes the 1 test added here) |
| FA-04 | medium (upstream) | The phase-2 cloud functions `hub-ai`, `hub-sync` and `hub-usage` depend on `wx-server-sdk` ^4.0.3. With today's resolution, `@cloudbase/node-sdk` 4.3.0 brings axios 0.27.2 (CSRF; SSRF and credential leakage via absolute URLs), `@cloudbase/database` uses `lodash.set` / `lodash.unset` (prototype pollution), and `fast-xml-parser` has a quadratic-time ReDoS. `wx-server-sdk` 4.0.3 and `@cloudbase/node-sdk` 4.3.0 are already the latest releases; npm's suggested "fix" is a downgrade to 2.5.3, which is not an option | Not changed; risk recorded. Client data is stored as JSON text and every database field path is fixed on the server, so the `lodash.set` path pollution cannot be reached from the client. The SDK calls fixed Tencent Cloud endpoints, so user input cannot choose the URL. The XML parser reads responses from Tencent Cloud services. The cloud functions are not deployed (phase 2 is off by default). Recommendations: run `npm audit` again in the cloud function folders before deploying, watch for `wx-server-sdk` updates, and consider committing lockfiles so cloud installs are reproducible |
| FA-05 | note | Some files are below T2's 90%: UI and browser scripts (`shoot.js` / `audit.js` in `tools/wx-preview`, the design system's `dl-ui.js`, the modules' local dev servers), third-party originals and numeric configuration. They are covered by end-to-end tests and manual checks. The three copies of the cloud functions' `shared/validate.js` are the same code (a test enforces this); together they reach about 92% line coverage | Not changed: no new UI tests during wrap-up. All pure-logic files meet T2 |

## Not done here

- Private word-list scan: the list lives outside the repository; only the owner can run `npm run sanitize:history -- --deny-file <list>`.
- Account name and personal e-mail in git history: rewriting history is the owner's decision.
- Deploying the cloud functions and installing their dependencies in the cloud: deployment is out of bounds.

## Sanitization check

The surrogate samples in the new test are built at runtime; there are no real IDs, keys, phone numbers or e-mail addresses. The sanitization scan and gitleaks were re-run after the changes with 0 hits.
