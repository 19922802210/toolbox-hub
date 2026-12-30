# Review 0 · Open-source foundation of the repository (`hub/00-foundation`, PR #1)

[简体中文](00-foundation.md) | English

- Scope: commit `cac0f01`, 32 files. The focus is on the scripts and config that decide whether the sanitization can be trusted and whether CI really stops problems: `scripts/sanitize-scan.js`, `scripts/run-tests.js`, `.github/workflows/ci.yml`, `eslint.config.js` and `package.json`.
- Method: read the code and list the suspect spots first, then reproduce each one with the **original scripts** in a temporary repository. Everything that reproduced became a regression test (`scripts/test/*.hardening.test.js`, `run-tests.args.test.js`), and the tests pass after the fixes. A second pass stress-tested the scanner with long lines (F-21).
- Fixes: on the `core-quality` branch. `hub/00-foundation` was not changed.

## Conclusion

The foundation's direction and coverage are right: the rules cover mini program original IDs, AppIDs, environment IDs, common keys and personal data, the output is masked, and CI has read-only permissions. The problems are mostly **silent failures**: several common mistakes make the scan check nothing and still report a pass, and neither CI nor a local self-check can tell. Also, the git history was not scanned at all, while D-03 requires that "a real ID must never appear in the git history, not even once".

## Findings and fixes

Severity: **high** = lets a leak through without any warning; **medium** = misses one kind of leak, or false positives get in the way of normal use; **low** = usability, information exposure, robustness.

| # | Severity | Problem | Reproduction (original) | Fix |
|---|---|---|---|---|
| F-01 | high | A misspelled argument (such as `--histroy`) is taken as a path, `git ls-files` returns nothing, and the result is "0 files, 0 hits" with exit code 0 | Add a file that contains an original ID and run `node scripts/sanitize-scan.js --histroy` → exit code 0 | Unknown arguments and paths that do not exist are always errors, exit code 2 |
| F-02 | high | One entry in `.sanitize-allow.json` that says only `{"file": "**"}` allows every rule hit in the whole repository; entries are not validated | As above, plus this entry → exit code 0 | Validate on load: `file` and `reason` are required, plus at least one of `rule` or `text`; `rule` must be a known rule; private word list hits cannot be allowed; a malformed file exits with code 2. Entries that are no longer used are flagged for cleanup |
| F-03 | high | The git history is not scanned: a key that was committed and then deleted, or a phone number in a commit message, is never found | Commit a leak → delete it in the next commit → the scan exits with code 0 | New `--history`: scans every file version in every commit of the current branch (content identical to the working tree is not reported twice) and the commit messages, and gives a masked warning for author / committer emails that are not noreply addresses; `--all-refs` scans all branches. A shallow clone is an error by default, so the scan never covers only part of the history. CI now uses `fetch-depth: 0` and runs it |
| F-04 | high | In `glob`, `**/` matches part of a folder name: `**/lib/*.min.js` matches `mylib/x.min.js`, and `**/vendor/**` matches `src/notvendor/a.js`. Such paths are treated as third-party files and skip the rule scan | `globToRegExp('**/lib/*.min.js').test('mylib/x.min.js') === true` | `**/` matches only whole path segments |
| F-05 | medium | When the path after `--deny-file` is missing, the private word list is silently ignored | `node scripts/sanitize-scan.js --deny-file` | Error with exit code 2; relative paths resolve against the working directory; `--deny-file=<path>` is supported |
| F-06 | medium | Phone numbers with a `+86` / `0086` prefix, or split by spaces or hyphens, are missed | `+86` followed by an 11-digit number; a number split 3-4-4 by spaces or hyphens | The rule accepts these forms; millisecond timestamps, longer digit strings and masked numbers still pass |
| F-07 | medium | Unquoted secrets in config files (`.env`, YAML, INI) are missed, and so are commented-out ones | `APP_SECRET=` followed by 32 hex characters in `.env.example` | New rule `secret-assign-unquoted`, for config files only (`token = getToken()` is too common in code); placeholders, empty values and `${VAR}` / `${{ secrets.X }}` references do not count |
| F-08 | medium | Passwords with symbols such as `@ ! #` are missed | `password: '...@...!...'` | Wider character set |
| F-09 | medium | `mongodb://user:password@host` is reported as an "email", while the real problem (a password in the URL) has no rule | See left | New rule `url-credentials`; the email rule no longer hits such addresses |
| F-10 | medium | WeCom / DingTalk / Feishu / Slack group bot webhooks and npm tokens are missed. Anyone with a webhook URL can post messages to the group | See left | New rules `chat-webhook` and `npm-token`; all-zero placeholders in docs do not count |
| F-11 | low | On a private word list hit, the output shows the first and last 3 characters of the word (for example the prefix and the end of an environment ID). More people may be able to read CI logs | Put an environment ID in the word list and look at the output | Report only "item N" and show no characters |
| F-12 | low | The phone number mask shows 6 digits (the first 3 and the last 3) | See left | Values of up to 12 characters show only the first and the last character |
| F-13 | low | `git@github.com:owner/repo.git` is reported as an email | See left | SSH remotes are excluded |
| F-14 | low | UTF-16 text with a BOM (CSV / TXT saved from Excel or Notepad) is treated as binary and only checked against the private word list | See left | Decode it as UTF-16, then scan it normally |
| F-15 | low | Running the script from a subfolder scans only that subfolder and cannot read the root `.sanitize-allow.json` | `cd docs && node ../scripts/sanitize-scan.js` | Always work from the git repository root |
| F-16 | high | When `run-tests.js --only` gets a misspelled folder name, "not a single test runs" and the exit code is 0 | `node scripts/run-tests.js --only nope` | An error that lists the existing subprojects, exit code 2; when `npm` fails to start or is stopped by a signal, the reason is printed |
| F-17 | medium | `npm run lint` still exits with code 0 when there are warnings, so "zero lint problems" depends on someone reading the output | ESLint's default behavior | `--max-warnings=0`; plus a set of rules that only catch real bugs (`no-throw-literal`, `no-template-curly-in-string`, `array-callback-return`, `no-unmodified-loop-condition` and others; the full list is in `eslint.config.js`) |
| F-18 | medium | CI uses mutable tags for Actions (`@v7`); `actions/checkout` writes the token into `.git/config` by default | See `ci.yml` | Pin to commit SHAs (with the version in a comment), `persist-credentials: false`, Node version from `.nvmrc`; new `.github/dependabot.yml` for combined monthly upgrades |
| F-19 | medium | There is only one scan, with home-made rules, and no second check that covers token formats from more providers | — | CI adds gitleaks (official binary, SHA256 checked, scans the full history about to be merged) |
| F-20 | medium | The rules in CONVENTIONS that a machine can check (README, package.json fields, unit tests, no CDN, no `type="module"`, CSP) have no automatic check, so problems are found by hand only after a module is merged | — | New `scripts/check-modules.js` (`npm run check:modules`), wired into `npm run check` and CI; the rules and their severities are in the file header |
| F-21 | medium | Rule regexes use unbounded quantifiers (`+`, `*`, `{n,}`). When a match fails, they backtrack from every starting point to the end of the line, so the time grows with the square of the line length: on a minified file with a 40,000-character line, the email rule alone takes 1.1 seconds; a minified one-line library of a few MB (if `lib/*.min.js` is not registered as skipped) can stall the scan for a long time | Second-pass stress test: line length 20,000 → 40,000, email rule 296ms → 1105ms | Every variable-length part has a bound (emails use the RFC 5321 lengths), and the "keyword + assignment" rules now take the whole identifier first and then check the keyword. An 80,000-character line now takes at most 25ms, and the time grows linearly with the line length; two new tests prevent regressions (fail if a rule contains an unbounded quantifier; a single 200,000-character line must be scanned within 5 seconds) |

## Full-repository sanitization check (2026-12-30)

| Item | Result |
|---|---|
| Rule scan of the working tree | 0 hits |
| git history (all branches, `--history --all-refs`) | 0 hits |
| gitleaks 8.30.1 (history of all branches) | 0 hits |
| Commit metadata | 1 warning: the author email of the first commit (`28cd013`, created on the GitHub website) is a personal email; the output is masked. Consistent with D-04, history is not rewritten; the owner decides |

The private word list scan needs the real environment IDs and similar data, so only the owner can run it, on their own machine: `npm run sanitize:history -- --deny-file <word list file outside the repository>`.

## Not changed (left to the owner or the main-build line)

- The repository owner's user name looks like a phone number. The badges and links in the README already use relative paths (`../../actions/...`), and the user name does not appear in any file content; suggestions for handling it before going public are in [repo-settings.en.md](../repo-settings.en.md).
- The model list and the phase dates in `docs/COMPLIANCE.md` come from the official docs. They are business content that the main-build line maintains; this line checked only the format and the links, not the content.
