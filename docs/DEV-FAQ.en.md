# Developer FAQ

[简体中文](DEV-FAQ.md) | English

For people who work on the code. Questions about using the tools are answered in the [README FAQ](../README.en.md#faq); the pass criteria are in [QUALITY.en.md](QUALITY.en.md).

## Checks and CI

**What does `npm run check` check?**
In this order: ESLint (0 errors, 0 warnings) → Prettier formatting → sanitization scan (working tree) → module conventions check → unit tests of the repository scripts + each module's `npm test`. It stops at the first step that fails, and the last few lines of output give the reason. CI adds two more steps: a scan of the git history about to be merged, and gitleaks.

**What do the scripts' exit codes mean?**
The same for `sanitize-scan.js`, `check-modules.js` and `run-tests.js`: `0` passed; `1` problems found (hits, convention errors, failed or timed-out tests); `2` a usage or configuration error (a misspelled argument, a path that does not exist, a malformed allow list or word list), or the scan did not finish (a git command failed, the repository is damaged, a partial clone is missing objects). When you see `2`, read the error line first.

**A module's tests hang?**
`run-tests.js` gives each subproject 300 seconds; a timeout counts as a failure, and the remaining subprojects still run. If you really need longer, use `node scripts/run-tests.js --timeout 600`.

**How do I run the tests of one module only?**
`node scripts/run-tests.js --only shift-scheduler` (separate several names with commas; a misspelled name is an error), or run `npm test` in the module folder.

**How do I see test coverage?**
Run `node --test --experimental-test-coverage "test/*.test.js"` in the module folder. The line coverage required for pure-logic files is T2 in QUALITY.en.md.

**`npm test` reports `line coverage does not meet threshold`?**
Coverage of `scripts/*.js` at the repository root is below the threshold (90% lines, 80% branches, 85% functions). Add tests for the new script in `scripts/test/`; the last column of the report table lists the line numbers that are not covered.

**Can I turn off a rule that ESLint reports?**
Do not turn rules off just to pass the check. When it really is a false positive, give the reason on the line above:

```js
// eslint-disable-next-line no-template-curly-in-string -- ${name} is shown to the user as written here
const hint = 'You can write ${name} in a template';
```

**Which Node version do I use?**
22, as written in `.nvmrc` (22.13 at minimum). With nvm installed, run `nvm use` at the repository root. CI reads the same file.

**Why are the Actions in CI written as long SHAs? How do I upgrade them?**
A tag can be moved to other code; a commit SHA cannot. Pinning the SHA keeps a tampered Action from running in CI. The comment after it is the matching version. `.github/dependabot.yml` opens one PR a month that upgrades them together; to upgrade by hand, look up the commit SHA with `gh api repos/<owner>/<action>/git/ref/tags/<version>` and change both the SHA and the comment.

## Sanitization scan

**What if the scan reports a false positive?**
First make sure it really is a false positive. Then do one of these:

1. Write the comment `sanitize-allow: <reason>` **after** the hit (the reason must be at least 4 characters). It allows only the hits on the same line before the comment; whatever comes after the comment is still checked (so a minified one-line file is not allowed as a whole). Private word list hits cannot be allowed.
2. Add an entry to `.sanitize-allow.json` at the repository root:

   ```json
   {
     "allow": [{ "file": "docs/guide.md", "rule": "email", "text": "service@", "reason": "official public support email" }]
   }
   ```

   `file` (a path or glob) and `reason` are required, plus at least one of `rule` (the rule id; see `--list-rules`) and `text` (part of the hit). A wrong field or an unknown rule name makes the scan stop with an error. When an entry is no longer used, the scan suggests removing it.

To skip the rules for whole third-party files (minified libraries and the like), list them in `skipPatternRules`; these files are still checked against the private word list.

**Why doesn't the output show the full content?**
Every hit is masked, so complete sensitive values never appear in CI logs. Use the "file:line" in the output to look at the original. A private word list hit is reported only as "hits item N of the private word list"; when a private word or a rule hit appears in a file path or in author info, the matching part of the path or name in the output is masked too. Hits with line number `0` come from the file path itself, from a binary file or from author and committer info.

**How does the scanner handle archives, Excel files and binary files?**
- Zip-style archives (including xlsx, docx and pptx) and gzip are unpacked and scanned entry by entry, shown in the output as `file!entry`. The total unpacked size, the number of entries and the nesting depth are capped.
- Content that cannot be opened, such as 7z, rar and encrypted entries, is listed under "skipped or not fully checked". Only the private word list was checked there, so a person needs to look at it.
- Other binary files (databases, images, PDFs and so on): the rules check only the text runs inside them; the private word list checks the whole content in several encodings.
- For a symbolic link, only the link itself is checked (git commits exactly that path text); the target file is not read.

**Which encoding should the private word list use?**
UTF-8, or UTF-16 with a BOM (what PowerShell writes by default with `>` redirection). GBK and other encodings, empty files and files with only comments are rejected with an error, so the list never stops working silently.

**How do I write fake keys or phone numbers in tests?**
Build them at runtime so the source never contains a complete literal, for example `['139', '1234', '5678'].join('')`. See `scripts/test/sanitize-scan.test.js`.

**CI says the history has sensitive content, but I already deleted it in a later commit?**
Deleting it only changes the latest version; anyone can still see that commit in the history.

1. If it is a real key or token, **revoke or rotate it on its platform first**. Rewriting history does not invalidate a value that has already leaked.
2. Rewrite your branch's history so that the commit disappears, for example by squashing the branch into one commit: `git reset --soft origin/main && git commit`, then, once you have checked the result, `git push --force-with-lease`. Only rewrite your own feature branch, never `main`.
3. In the output, the value after `@` is the commit that first introduced the content; look at it with `git show <commit>`.

**How do I check with a private word list?**
Put the real environment IDs, mini program original IDs, AppIDs, names, phone numbers and emails into a text file, one per line; lines that start with `#` are comments. Keep the file **outside the repository**. Then:

```bash
npm run sanitize:history -- --deny-file ../my-deny.txt   # working tree + history of all branches
```

You can also set the `SANITIZE_DENY_FILE` environment variable.

**CI warns "the author email is not a noreply address"?**
The author email of a commit becomes public with the repository. On GitHub, go to Settings → Emails and tick Keep my email addresses private, then set your local `git config user.email` to the `<ID>+<username>@users.noreply.github.com` address shown on that page. Commits that are already pushed can only be changed by rewriting history; this item is only a warning and does not fail CI.

**The history scan fails in CI but passes locally?**
CI scans the history "after this PR is merged into the latest `main`" (`refs/pull/<number>/merge`); locally, the scan covers your branch by default. The two differ when `main` has new commits (for example, another PR was just merged). To reproduce CI locally:

```bash
git fetch origin main
git checkout --detach origin/main && git merge --no-edit <your-branch>
npm run sanitize -- --history
git checkout -   # back to your branch
```

**The history scan warns "the account name hits the rule … in N GitHub merge commit titles"?**
When you click "Merge pull request" on the GitHub website, GitHub writes the title as `Merge pull request #N from <account>/<branch>`. When the account name looks like a phone number, a rule hits it. But the title only appears after the merge and no PR can change it, so it is only a warning and does not fail CI (Q-15 in QUALITY.en.md). The branch name in the title, the PR title and the body are still scanned as usual. To avoid it in future, set the default merge commit message to "Pull request title" in the repository settings (see [repo-settings.en.md](repo-settings.en.md)).

**The history scan reports "this is a shallow clone"?**
A shallow clone cannot see the full history, so the result cannot be trusted, and the scan fails by default. Run `git fetch --unshallow` and scan again; in CI, give `actions/checkout` `fetch-depth: 0`. If you really only want to scan the downloaded part, add `--allow-shallow`.

## Module conventions check

**What do I do when `check-modules` reports an error?**
Each error maps to one rule in [CONVENTIONS.en.md](CONVENTIONS.en.md); the rule ids and sections are listed in the header of `scripts/check-modules.js`. The common ones:

| Rule | How to fix |
|---|---|
| `remote-resource` | Download the scripts, styles, fonts and images from the CDN into the module's `lib/` or `assets/` and use relative paths |
| `module-script` | Switch to a classic `<script src="...">` and expose a global variable with the UMD pattern (CONVENTIONS §3 has a template) |
| `csp` | Add `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:">` to `<head>` and open up more only as needed |
| `test-script` | `"test": "node --test \"test/*.test.js\""`; do not use a test framework that needs `npm install` first |

**Do warnings matter?**
Missing README sections, license files and screenshot sizes are only warnings and do not fail CI; it is best to fix them before merging. `node scripts/check-modules.js --strict` treats warnings as errors too.
