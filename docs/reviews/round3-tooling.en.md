# Review, round 3 · Self-review of the repository tooling (independent reviewers)

[简体中文](round3-tooling.md) | English

- Scope: this line's own `scripts/sanitize-scan.js`, `scripts/check-modules.js`, `scripts/run-tests.js` and `.github/workflows/ci.yml` (the versions on `main` at `7909c5f`).
- Method: two reviewers without this round's context reviewed the sanitization scan and the other tools separately; only problems actually reproduced in a temporary directory count (decision Q-25). This line confirmed each one with the reproduction scripts and, after the fix, turned every reproduction into a regression test.
- Result: the independent reviewers reproduced 26 problems; 25 are fixed and 1 is recorded as a known limitation. One more (C-13) showed up in CI while fixing them, and it is fixed too. Before the fixes, all 86 of this line's own tests were passing; every one of these problems was outside what the tests covered.

## Sanitization scan (14 findings)

| # | Severity | Problem | Fix | Regression test |
|---|---|---|---|---|
| S-01 | high | Binary files (containing NUL or with a binary extension) skip the rules entirely and are not even counted as "skipped": phone numbers in databases, old-style xls files and UTF-16 CSV files without a BOM are all missed; the private word list also does not recognize GBK text or UTF-16 strings inside binary files | Detect UTF-16 without a BOM; check the text runs in binary files against the rules (Q-18); check the private word list in several encodings | `content`: UTF-16, GBK, database / xls, no false positives on random bytes |
| S-02 | high | The private word list is read blindly as UTF-8: a UTF-16 list written with PowerShell `>`, a GBK list and an empty file all "stop working silently", while the output still says "private word list enabled" | Recognize the BOM; other encodings, empty files, comment-only files and folders exit with code 2 | `content`: two private word list groups |
| S-03 | high | File paths and author / committer names and emails are not scanned, and paths and email domains go into the log unchanged | Check paths and author and committer info; mask the matching parts of paths and emails in the output (Q-20) | `content`: file names; `git`: author and committer info |
| S-04 | medium | Snippets from other rules can show the first and last characters of a private word (contradicting Q-12) | When a hit overlaps a private word, the snippet is always `***` | `content`: overlap masking |
| S-05 | medium | Each file version in the history is scanned under one path only: after `.env` is renamed and then deleted, the config-file rules do not apply; paths that contain a newline are cut off | Use `git log --raw -z -m` to collect every path each version appeared under, and scan grouped by path | `git`: renames, paths with newlines |
| S-06 | medium | `--all-refs` does not scan annotated tag messages | Scan tag messages, taggers, and branch and tag names | `git`: `--all-refs` |
| S-07 | medium | The history scan crashes when a commit message contains a 0x1E byte | Parse the fields of `git log -z` output | `git`: control characters |
| S-08 | medium | Common forms are missed: docker-compose lists, `DB_PASS`, nodemailer's `pass`, `apiV3Key` / `mch_key`, passwords with `?;,()\|`, PHP's `=>`, PGP private key blocks, escaped Windows paths in JSON, Google Keys that end in `-`, Alibaba Cloud AccessKeys, Dockerfile / .sh / .envrc / .pypirc | Rules added for each, together with "must not report" samples (bypass, URLs, relative paths, regexes) | `content`: five groups of missed forms |
| S-09 | medium | File names that are not valid UTF-8 are silently dropped; an ignored file that is named explicitly scans 0 files | Read files by their raw bytes; files named explicitly are scanned anyway, with a note when every file in a folder is ignored | `content`: GBK file names, explicit paths |
| S-10 | low | Crashes on broken links, link cycles and a `--deny-file` that points to a folder; follows symbolic links to files outside the repository or to `/dev/zero`; when git fails, its standard output (the file list) goes into the log | Read only the symbolic link itself; unexpected errors exit with code 2 and print one line (Q-21) | `content`: symbolic links; `git`: damaged repository |
| S-11 | low | When HEAD has no commits yet, `--all-refs` scans nothing | Check whether there are any refs at all instead; a damaged repository is an error, not 0 commits | `git`: HEAD without commits, damaged repository |
| S-12 | low | In a one-line file, one `sanitize-allow:` allows the whole file; a file with CR-only line breaks is treated as one line | Allow only the hits before the comment; CR also counts as a line break | `content`: inline allow |
| S-13 | low | A local `i18n.logOutputEncoding=gbk` or `git replace` changes the scan result | Call git with a fixed output encoding, ignore replace, never fetch missing objects over the network | `git`: encoding, replace, partial clone |
| S-14 | low | `git log --find-object` runs once per hit: 10,000 commits with 1,000 hits take 78 seconds; the jwt rule takes 3.8 seconds / MB on crafted long lines | Cache per blob and per path; lower the jwt header bound from 4096 to 512 (now 0.45 seconds / MB) | `git`: performance |

Known limitation: `password <value>` in `.netrc` (separated by a space, no `=`) is not recognized. Such files almost never end up in a repository; support can be added when one does.

## Module conventions check and test runner (13 findings; C-13 was found while fixing)

| # | Severity | Problem | Fix | Regression test |
|---|---|---|---|---|
| C-01 | high | The CSP check only looks for `default-src`, so even `default-src *` passes | Check the values, and also the other directives that load resources (Q-22) | `html`: five CSP groups |
| C-02 | medium | A `<base href>` that points to the network is not reported | Report it as `remote-resource` | `html`: base |
| C-03 | medium | `@import"..."` (without a space), `image-set()` and `&quot;` inside attributes are missed | Added | `html`: CSS |
| C-04 | medium | With a wrong glob in `scripts.test` (for example `tests/`), `node --test` finds no files and still exits with code 0, so both the check and CI pass | Check that the files and globs in `scripts.test` match real files | `html`: scripts.test |
| C-05 | medium | Line numbers are computed in quadratic time: a 1.7MB page takes 89 seconds | A table of line starts + binary search (now 0.1 seconds) | `html`: performance |
| C-06 | medium | `run-tests.js` has no timeout, so one stuck test uses up CI's 15 minutes | 300 seconds per subproject (Q-24) | `run-tests.args`: timeout |
| C-07 | low | With several CSPs, only the last one counts; one written in `<body>` counts too | Judge them together; only those in `<head>` count | `html`: several CSPs, body |
| C-08 | low | SVG `<image href>`, `<link imagesrcset>` and `<body background>` are missed | Added; tags inside `<noscript>` are checked too | `html`: SVG and others |
| C-09 | low | Comments that end in `<!-->` / `--!>`, `<!--` inside `<style>`, `</style >` and quotes inside inline scripts make the checker miss real CDN scripts later in the page | Rewritten to tokenize the way browsers do (Q-23) | `html`: three tokenizer groups |
| C-10 | low | False positives: `@namespace`, `<link rel="privacy-policy">`, sample code inside a textarea, a package.json with a BOM | Fixed | `html`: not remote resources, BOM |
| C-11 | low | Pages reached through a symbolic link are not checked, a module that is a link to a folder is not found, a README.md that is a folder causes a crash, and UTF-16 pages cannot be read | Follow links (with cycle protection); broken links are reported as `check-error` | `html`: symbolic links, folders, UTF-16 |
| C-12 | low | `run-tests.js` swallows npm's own errors with `--silent`; when `--only` is given twice, only the last one counts | Use `--loglevel=error` instead; `--only` values add up | `run-tests.args` |
| C-13 | high | The first fix for C-06 hung for 15 minutes in CI (the first run of PR #5): the timeout ended only npm, while the processes the subproject had started kept running and held the output pipe, so the outer `node --test` waited forever. Locally, a subproject that starts a grandchild process reproduced the same hang. The original local tests did not hang, most likely because `/bin/sh` differs (Ubuntu's dash in CI, bash locally) and so does the process tree; this was not verified separately in CI | Run each subproject in its own process group, and end the whole group on timeout or when the subproject finishes; forward Ctrl+C to the child process group | `run-tests.args`: grandchild process |

Parts the reviewers confirmed have no problems: batched parsing in `readBlobs` (the same result with the batch size forced to 37 bytes), shallow clone detection, the handling of account names in merge commits, the mask functions, allow list validation, glob, and the CI workflow (actionlint + shellcheck, the pinned SHAs match the official versions, the gitleaks checksum matches the official one, `if: !cancelled()` is written correctly).

## Verification

- All 142 unit tests pass; coverage is 98% lines / 89% branches / 94% functions.
- The reproduction scripts from both reviews were re-run one by one on the fixed code, and every result is now as expected.
- After merging the UI line's `ui-polish`, all checks were run: lint, formatting, the history scan, the module conventions check (including `--strict`) and both lines' unit tests all pass, with no new false positives.
- False positives of the binary scan were measured on 610 image, font and audio files; the results are in Q-18.
