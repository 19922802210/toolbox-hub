# Incident review · 2026-12-30 CI history scan failure

[简体中文](incident-2026-12-30-ci.md) | English

## Symptoms

Starting with commit `04fb32b` (run 52659502893), CI failed at the `npm run sanitize -- --history` step after 12 seconds; the later steps (gitleaks, the module conventions check, the unit tests) were all skipped. Soon after, CI on `main` (`3d453c6`) and on the UI line's PR #2 (`9e77474`) failed for the same reason. Locally, `npm run check` passed completely.

The hit in the log:

```
commit message 4f5f76e2bdbb:1  [cn-mobile] Chinese mainland phone number  1*********0
```

## Timeline (UTC)

| Time | Event |
|---|---|
| 01:48–01:57 | The first three CI runs of `core-quality` passed (`bbe9ad1`, `7373dde`, `c6e8e8b`) |
| 02:00:13 | PR #1 was merged on the website; GitHub created the merge commit `4f5f76e` with the title `Merge pull request #1 from <account>/hub/00-foundation` |
| 02:02:44 | CI failed on `04fb32b`: by then the PR's merge ref already included `4f5f76e` |
| 02:05:04 | PR #3 was merged, creating `3d453c6` (a title in the same format), and CI failed on `main` |
| 02:05:41 | CI failed on the UI line's PR #2 (its merge ref also included both merge commits) |

## Root cause

1. The repository owner's GitHub account name is 11 digits, the same shape as a phone number.
2. When you click "Merge pull request" on the website, GitHub writes the title as `Merge pull request #N from <account>/<branch>` by default. That is how the account name got into the commit message.
3. The history scan checks every commit message, and the `cn-mobile` rule hit the account name.
4. GitHub creates this commit only **after the merge**, so no later PR can change it, and CI would keep failing on every PR.

**Why it passed locally but failed in CI**: CI scans the history after the PR is merged into the latest `main` (`refs/pull/<number>/merge`). Before PR #1 was merged, the local branch and CI saw the same history; after PR #1 was merged, CI's history also contained `4f5f76e`, and the local branch did not. The gitleaks download and the module conventions check had nothing to do with it: both steps ran normally in the three earlier CI runs, and this time they were skipped, not run.

## Fixes

| Change | Details |
|---|---|
| The account name in GitHub merge commit titles is treated as account info (Q-15) | A rule hit gives a masked warning, not a failure, the same as author emails (Q-06). Only real merge commits with two or more parents and exactly this format qualify; the branch name in the title, the PR title and the body are still scanned; the private word list still checks the original text |
| Digits inside long hex strings such as commit SHAs are not phone numbers (Q-17) | Measured during the investigation: about 0.19% of random 40-character SHA-1s contain digits that look like a phone number. The message of the CI merge ref is `Merge <SHA> into <SHA>`, so each run had about a 0.38% chance of failing at random; Dependabot updates of the pinned Action SHAs in `ci.yml` could hit it too. A hit is excluded only when it is all digits and forms at least 32 characters together with the hex characters around it |
| CI checks no longer skip each other (Q-16) | When one step fails, the other checks still run, and the job still fails |
| Repository settings suggestions | `docs/repo-settings.md`: set the default merge commit message to "Pull request title", and turn on Keep my email addresses private |

The rules themselves, the scan scope and the coverage thresholds were not relaxed. 8 new tests were added: 5 of them fail on the scanner from before the fix and pass after it; the others confirm that the same number in file content, in an ordinary commit message, or in the branch name or body of a merge commit **still** counts as a hit.

## Prevention

- The DEV-FAQ explains how to reproduce CI's merge ref locally.
- The history scan's regression tests build GitHub-style merge commits directly, so a later change to the scanner that breaks this fails in the tests first.
- The titles of the two existing merge commits (`4f5f76e`, `3d453c6`) still contain the account name, and every history scan warns about them. Whether to rewrite history is for the owner to decide before the repository goes public (D-04).
